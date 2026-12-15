// Command update-galicia refreshes the Banco Galicia row in data.json. Galicia
// sells merchant collection through Nave. Its Nave page builds the fee table
// in the browser from an Adobe Experience Manager model, so the scraper reads
// that JSON (nave.model.json) instead of the HTML.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const (
	galiciaID = "galicia"
	pageURL   = "https://www.galicia.ar/empresas/tarjetas-y-cuentas/cuenta-comercio/nave"
	modelURL  = pageURL + ".model.json"

	cuotasPageURL  = "https://navenegocios.ar/home/ofrece-cuotas"
	cuotasModelURL = cuotasPageURL + ".model.json"

	instant     = "Inmediata"
	debitLater  = "1 día"
	creditLater = "Hasta 18 días hábiles"
	// Rates in the "En otros plazos" column read "Hasta X %".
	ceilingNote = " (máximo publicado)"
)

// column is one comparativetable component: a header and one cell per row.
type column struct {
	header string
	cells  []string
}

func htmlText(s string) string {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(s))
	if err != nil {
		return common.CleanText(s)
	}
	return common.CleanText(doc.Text())
}

// columns walks the model and returns every comparativetable as text.
func columns(model []byte) ([]column, error) {
	var root any
	if err := json.Unmarshal(model, &root); err != nil {
		return nil, fmt.Errorf("parsing model JSON: %w", err)
	}
	var cols []column
	var walk func(any)
	walk = func(v any) {
		switch n := v.(type) {
		case map[string]any:
			if n[":type"] == "galicia/components/comparativetable" {
				if col, ok := readColumn(n); ok {
					cols = append(cols, col)
				}
			}
			for _, child := range n {
				walk(child)
			}
		case []any:
			for _, child := range n {
				walk(child)
			}
		}
	}
	walk(root)
	return cols, nil
}

func readColumn(n map[string]any) (column, bool) {
	table, _ := n["comparativeTable"].(map[string]any)
	desc, _ := table["description"].(string)
	features, _ := table["features"].(map[string]any)
	items, _ := features["itemFeature"].([]any)
	if desc == "" || len(items) == 0 {
		return column{}, false
	}
	col := column{header: htmlText(desc)}
	for _, it := range items {
		m, _ := it.(map[string]any)
		f, _ := m["feature"].(string)
		col.cells = append(col.cells, htmlText(f))
	}
	return col, true
}

// findColumn returns the one column with this header. The model is walked
// in random map order, so a second table with the same header would make the
// result change between runs: that is an error, not a guess.
func findColumn(cols []column, header string) (column, error) {
	var found []column
	for _, c := range cols {
		if strings.EqualFold(c.header, header) {
			found = append(found, c)
		}
	}
	switch len(found) {
	case 0:
		return column{}, fmt.Errorf("no %q column in the Nave fee table", header)
	case 1:
		return found[0], nil
	default:
		return column{}, fmt.Errorf("%d columns titled %q in the Nave model; the scraper cannot tell which fee table is current", len(found), header)
	}
}

type rates struct {
	account, debit, credit  float64 // immediate settlement
	debitLater, creditLater float64 // "Hasta X %" in other terms
}

// Row labels as the page writes them. The international card rows are not
// shown on the site.
var rowLabels = map[string]*regexp.Regexp{
	"account": regexp.MustCompile(`(?i)^dinero en cuenta$`),
	"debit":   regexp.MustCompile(`(?i)^tarjeta de d[ée]bito$`),
	"credit":  regexp.MustCompile(`(?i)^tarjeta de cr[ée]dito / prepaga$`),
}

var hasta = regexp.MustCompile(`(?i)^hasta\s`)

var creditTermRE = regexp.MustCompile(`(?i)Hasta (\d+) d[ií]as h[áa]biles en 1 pago`)

func scrape(model []byte) (rates, error) {
	cols, err := columns(model)
	if err != nil {
		return rates{}, err
	}
	medio, err := findColumn(cols, "Medio de pago")
	if err != nil {
		return rates{}, err
	}
	now, err := findColumn(cols, "Acreditación inmediata")
	if err != nil {
		return rates{}, err
	}
	later, err := findColumn(cols, "En otros plazos")
	if err != nil {
		return rates{}, err
	}
	if len(now.cells) != len(medio.cells) || len(later.cells) != len(medio.cells) {
		return rates{}, fmt.Errorf("Nave fee table columns have %d, %d and %d rows", len(medio.cells), len(now.cells), len(later.cells))
	}
	idx := map[string]int{}
	for key, re := range rowLabels {
		n := 0
		for i, label := range medio.cells {
			if re.MatchString(label) {
				idx[key] = i
				n++
			}
		}
		if n != 1 {
			return rates{}, fmt.Errorf("%d rows match %q in the Nave fee table (rows: %q)", n, re.String(), medio.cells)
		}
	}

	var r rates
	for _, s := range []struct {
		dst  *float64
		cell string
		name string
	}{
		{&r.account, now.cells[idx["account"]], "dinero en cuenta inmediata"},
		{&r.debit, now.cells[idx["debit"]], "débito inmediata"},
		{&r.credit, now.cells[idx["credit"]], "crédito inmediata"},
		{&r.debitLater, later.cells[idx["debit"]], "débito en otros plazos"},
		{&r.creditLater, later.cells[idx["credit"]], "crédito en otros plazos"},
	} {
		if *s.dst, err = common.ParseRate(s.cell); err != nil {
			return rates{}, fmt.Errorf("%s: %w", s.name, err)
		}
	}

	// data.json labels the "otros plazos" rates as ceilings.
	for _, cell := range []string{later.cells[idx["debit"]], later.cells[idx["credit"]]} {
		if !hasta.MatchString(cell) {
			return rates{}, fmt.Errorf("\"En otros plazos\" cell %q no longer starts with \"Hasta\"; data.json labels it a published maximum", cell)
		}
	}

	// data.json keys these rows by term, so a new term must fail until the
	// row is renamed there.
	if d := later.cells[idx["debit"]]; !strings.Contains(d, "("+debitLater+")") {
		return rates{}, fmt.Errorf("débito en otros plazos: term is no longer %q (cell %q)", debitLater, d)
	}
	c := later.cells[idx["credit"]]
	m := creditTermRE.FindStringSubmatch(c)
	if m == nil || "Hasta "+m[1]+" días hábiles" != creditLater {
		return rates{}, fmt.Errorf("crédito en otros plazos: 1-pago term is no longer %q (cell %q)", creditLater, c)
	}
	return r, nil
}

var (
	cuotasTermRE = regexp.MustCompile(`(?i)Hasta (\d+) d[ií]as h[áa]biles en 3 y 6 cuotas`)
	// The seller-paid cost. The page shows the buyer-paid one ("cuotas
	// fijas", higher) in a column of its own beside it.
	cuotasHeader   = "Costo en cuotas sin interés (si lo asumís vos)"
	cuotasCellRE   = regexp.MustCompile(`(?i)^(\d{1,2}) cuotas (\d+(?:[.,]\d+)?\s*%) \+ IVA$`)
	cuotasDatesRE  = regexp.MustCompile(`desde el (\d{1,2}/\d{1,2}/\d{4}) al (\d{1,2}/\d{1,2}/\d{4})`)
	cuotasBrandsRE = regexp.MustCompile(`(?i)exclusivamente con tarjetas de cr[ée]dito Visa o Mastercard`)
)

// scrapeCuotas reads the seller-paid cost of 3 and 6 cuotas, the only counts
// Nave publishes, from the Nave site, and their payout term from the fee
// table of the main model.
func scrapeCuotas(feeModel, cuotasModel []byte) (*common.Cuotas, error) {
	feeCols, err := columns(feeModel)
	if err != nil {
		return nil, err
	}
	later, err := findColumn(feeCols, "En otros plazos")
	if err != nil {
		return nil, err
	}
	term := cuotasTermRE.FindStringSubmatch(strings.Join(later.cells, " "))
	if term == nil {
		return nil, fmt.Errorf("payout term for 3 and 6 cuotas not found")
	}
	cols, err := columns(cuotasModel)
	if err != nil {
		return nil, err
	}
	col, err := findColumn(cols, cuotasHeader)
	if err != nil {
		return nil, err
	}
	financing := map[int]float64{}
	for _, cell := range col.cells {
		m := cuotasCellRE.FindStringSubmatch(cell)
		if m == nil {
			return nil, fmt.Errorf("cuotas cell %q is not \"N cuotas X%% + IVA\"", cell)
		}
		n, _ := strconv.Atoi(m[1])
		if _, dup := financing[n]; dup {
			return nil, fmt.Errorf("two cells for %d cuotas", n)
		}
		if financing[n], err = common.ParseRate(m[2]); err != nil {
			return nil, err
		}
	}
	plans, err := common.CuotasPlans(financing, []int{3, 6}, 0)
	if err != nil {
		return nil, err
	}
	text := htmlText(strings.Join(texts(cuotasModel), " "))
	dates := cuotasDatesRE.FindStringSubmatch(text)
	if dates == nil {
		return nil, fmt.Errorf("validity dates of the cuotas benefit not found")
	}
	if !cuotasBrandsRE.MatchString(text) {
		return nil, fmt.Errorf("condition \"exclusivamente con tarjetas de crédito Visa o Mastercard\" not found")
	}
	end, err := time.Parse("2/1/2006", dates[2])
	if err != nil {
		return nil, fmt.Errorf("end date %q of the cuotas benefit: %w", dates[2], err)
	}
	return &common.Cuotas{
		URL:        cuotasPageURL,
		Term:       "Hasta " + term[1] + " días hábiles",
		ValidUntil: end.Format("2006-01-02"),
		Notes:      []string{"Cuotas sin interés de Nave: solo 3 y 6 cuotas, con tarjetas Visa o Mastercard, del " + dates[1] + " al " + dates[2] + "."},
		Plans:      plans,
	}, nil
}

// texts returns the HTML of every text component. The model was parsed
// before, so an error here cannot happen.
func texts(model []byte) []string {
	var root any
	_ = json.Unmarshal(model, &root)
	var out []string
	var walk func(any)
	walk = func(v any) {
		switch n := v.(type) {
		case map[string]any:
			if s, ok := n["text"].(string); ok && n[":type"] == "galicia/components/text" {
				out = append(out, s)
			}
			for _, child := range n {
				walk(child)
			}
		case []any:
			for _, child := range n {
				walk(child)
			}
		}
	}
	walk(root)
	return out
}

func (r rates) validate() error {
	for _, err := range []error{
		common.CheckRange("dinero en cuenta", r.account, 0.3, 1.5),
		common.CheckRange("débito inmediata", r.debit, 0.3, 4),
		common.CheckRange("crédito inmediata", r.credit, 1, 12),
		common.CheckRange("débito en otros plazos", r.debitLater, 0.3, 3),
		common.CheckRange("crédito en otros plazos", r.creditLater, 1, 5),
	} {
		if err != nil {
			return err
		}
	}
	return nil
}

func (r rates) values() []common.FeeValue {
	return []common.FeeValue{
		{Concept: "Débito", Term: instant, Rate: common.RateLabel(r.debit)},
		{Concept: "Débito", Term: debitLater, Rate: common.RateLabel(r.debitLater) + ceilingNote},
		{Concept: "Crédito", Term: instant, Rate: common.RateLabel(r.credit)},
		{Concept: "Crédito", Term: creditLater, Rate: common.RateLabel(r.creditLater) + ceilingNote},
		{Concept: "QR (Dinero en cuenta)", Term: instant, Rate: common.RateLabel(r.account)},
	}
}

var notes = []string{
	"Para cobrar con Nave necesitás una cuenta en Banco Galicia.",
}

func run() error {
	fmt.Printf("Fetching Galicia Nave fees from %s\n", modelURL)
	model, err := common.FetchPage(modelURL)
	if err != nil {
		return err
	}
	scraped, err := scrape([]byte(model))
	if err != nil {
		return err
	}
	if err := scraped.validate(); err != nil {
		return err
	}
	fmt.Printf("Fetching Nave cuotas from %s\n", cuotasModelURL)
	cuotasModel, err := common.FetchPage(cuotasModelURL)
	if err != nil {
		return err
	}
	cuotas, err := scrapeCuotas([]byte(model), []byte(cuotasModel))
	if err != nil {
		return fmt.Errorf("cuotas: %w", err)
	}
	fmt.Printf("  Inmediata: débito %.2f%%, crédito %.2f%%, dinero en cuenta %.2f%%. Otros plazos: débito %.2f%%, crédito %.2f%%\n",
		scraped.debit, scraped.credit, scraped.account, scraped.debitLater, scraped.creditLater)

	data, err := common.LoadData()
	if err != nil {
		return err
	}
	entity := common.FindEntityByID(data, galiciaID)
	if entity == nil {
		return fmt.Errorf("entity %q not found in %s", galiciaID, common.DataFile)
	}
	updated, err := common.ApplyFees(entity, scraped.values(), notes)
	if err != nil {
		return err
	}
	if common.SetCuotas(entity, cuotas) {
		updated = true
	}
	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	if err := common.SaveData(data); err != nil {
		return err
	}
	if updated {
		fmt.Println("Galicia rates updated in data.json.")
	} else {
		fmt.Println("Rates unchanged; lastUpdated refreshed.")
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Printf("ERROR: %v. Galicia was not marked verified.\n", err)
		os.Exit(1)
	}
}
