// Command update-getnet refreshes the Getnet row in data.json from the
// public tariff table at getnet.net/ar/aranceles. Getnet publishes most rates
// as "Hasta X %", so the row is marked ratesAreMaximum.
package main

import (
	"fmt"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const (
	getnetID  = "getnet"
	feeURL    = "https://www.getnet.net/ar/aranceles"
	instant   = "Inmediata (cuenta Santander)"
	debitStd  = "1 día hábil"
	creditStd = "8 días hábiles"
	cuotasStd = "2 días hábiles"
)

// Column order in the table header.
const (
	colInstant = iota
	colAdvance
	colStandard
)

type row struct {
	label string
	cells []string // inmediata, anticipada 24 h, plazo estándar
}

var (
	intlRE      = regexp.MustCompile(`(?i)Visa y Mastercard internacionales se adicionar[áa] un arancel de (\d+(?:[,.]\d+)?)\s*%`)
	hastaRE     = regexp.MustCompile(`(?i)^hasta\s`)
	santanderRE = regexp.MustCompile(`(?i)Disponible [úu]nicamente para acreditaciones en cuenta Santander`)
)

// parseTable reads the table whose header row has "MEDIOS DE PAGO" and the
// three settlement columns, and checks the columns are still in that order.
func parseTable(doc *goquery.Document) ([]row, error) {
	var rows []row
	found := false
	doc.Find("table").EachWithBreak(func(_ int, table *goquery.Selection) bool {
		trs := table.Find("tr")
		head := strings.ToUpper(common.CleanText(trs.First().Text()))
		if !strings.Contains(head, "MEDIOS DE PAGO") {
			return true
		}
		found = true
		var cols []string
		trs.First().Find("th").Each(func(_ int, th *goquery.Selection) {
			cols = append(cols, strings.ToUpper(common.CleanText(th.Text())))
		})
		if len(cols) != 4 || !strings.Contains(cols[1], "INMEDIATA") || !strings.Contains(cols[2], "24 HORAS") || !strings.Contains(cols[3], "ESTÁNDAR") {
			rows = nil
			return false
		}
		trs.Slice(1, goquery.ToEnd).Each(func(_ int, tr *goquery.Selection) {
			var cells []string
			tr.Find("td").Each(func(_ int, td *goquery.Selection) {
				cells = append(cells, common.CleanText(td.Text()))
			})
			if len(cells) == 3 {
				rows = append(rows, row{label: strings.ToLower(common.CleanText(tr.Find("th").Text())), cells: cells})
			}
		})
		return false
	})
	if !found {
		return nil, fmt.Errorf("no \"MEDIOS DE PAGO\" table found")
	}
	if len(rows) == 0 {
		return nil, fmt.Errorf("the tariff table no longer has the columns inmediata / 24 horas / estándar")
	}
	return rows, nil
}

func findRow(rows []row, test func(string) bool, name string) (row, error) {
	for _, r := range rows {
		if test(r.label) {
			return r, nil
		}
	}
	return row{}, fmt.Errorf("no %s row", name)
}

type rates struct {
	qr                                 float64
	debitInstant, debitAdvance, debit  float64
	creditInstant, creditAdvance, cred float64
	intlExtra                          float64
}

func rate(r row, col int, name string) (float64, error) {
	v, err := common.ParseRate(r.cells[col])
	if err != nil {
		return 0, fmt.Errorf("%s: %w", name, err)
	}
	return v, nil
}

// standardRate reads the standard-term cell and checks its term in brackets,
// "Hasta 1% + IVA (1 día hábil)", against the term data.json shows.
func standardRate(r row, term, name string) (float64, error) {
	cell := r.cells[colStandard]
	if !strings.Contains(cell, "("+term+")") {
		return 0, fmt.Errorf("%s: standard term is no longer %q (cell %q)", name, term, cell)
	}
	return rate(r, colStandard, name)
}

func scrape(html string) (rates, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return rates{}, fmt.Errorf("parsing HTML: %w", err)
	}
	rows, err := parseTable(doc)
	if err != nil {
		return rates{}, err
	}
	qrRow, err := findRow(rows, func(l string) bool { return strings.Contains(l, "qr") && strings.Contains(l, "dinero en cuenta") }, "QR dinero en cuenta")
	if err != nil {
		return rates{}, err
	}
	debitRow, err := findRow(rows, func(l string) bool { return strings.Contains(l, "débito") }, "tarjetas de débito")
	if err != nil {
		return rates{}, err
	}
	creditRow, err := findRow(rows, func(l string) bool { return strings.Contains(l, "crédito") && strings.Contains(l, "1 pago") }, "tarjetas de crédito en 1 pago")
	if err != nil {
		return rates{}, err
	}

	var r rates
	steps := []struct {
		dst *float64
		f   func() (float64, error)
	}{
		{&r.qr, func() (float64, error) { return rate(qrRow, colInstant, "QR dinero en cuenta") }},
		{&r.debitInstant, func() (float64, error) { return rate(debitRow, colInstant, "débito inmediata") }},
		{&r.debitAdvance, func() (float64, error) { return rate(debitRow, colAdvance, "débito 24 h") }},
		{&r.debit, func() (float64, error) { return standardRate(debitRow, debitStd, "débito estándar") }},
		{&r.creditInstant, func() (float64, error) { return rate(creditRow, colInstant, "crédito inmediata") }},
		{&r.creditAdvance, func() (float64, error) { return rate(creditRow, colAdvance, "crédito 24 h") }},
		{&r.cred, func() (float64, error) { return standardRate(creditRow, creditStd, "crédito estándar") }},
	}
	for _, s := range steps {
		if *s.dst, err = s.f(); err != nil {
			return rates{}, err
		}
	}

	// Every card cell is published as "Hasta X %", which is why the row is
	// marked ratesAreMaximum. If that changes, the label must be revisited.
	for _, rw := range []row{debitRow, creditRow} {
		for _, cell := range rw.cells {
			if !hastaRE.MatchString(cell) {
				return rates{}, fmt.Errorf("%s cell %q no longer starts with \"Hasta\"; data.json labels Getnet's rates as maximums", rw.label, cell)
			}
		}
	}

	text := common.CleanText(doc.Text())
	if !santanderRE.MatchString(text) {
		return rates{}, fmt.Errorf("footnote \"Disponible únicamente para acreditaciones en cuenta Santander\" not found; data.json labels instant settlement as Santander-only")
	}
	m := intlRE.FindStringSubmatch(text)
	if m == nil {
		return rates{}, fmt.Errorf("footnote on international Visa/Mastercard surcharge not found")
	}
	if r.intlExtra, err = common.ParseRate(m[1] + "%"); err != nil {
		return rates{}, err
	}
	return r, nil
}

var cuotasExtraRE = regexp.MustCompile(`(?i)en cuotas no contemplan el Costo Financiero`)

// scrapeCuotas reads the financing table and the arancel of the "Tarjetas de
// crédito en cuotas" row, which the page says does not include that cost.
func scrapeCuotas(html string) (*common.Cuotas, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}
	rows, err := parseTable(doc)
	if err != nil {
		return nil, err
	}
	creditRow, err := findRow(rows, func(l string) bool { return strings.Contains(l, "crédito") && strings.Contains(l, "en cuotas") }, "tarjetas de crédito en cuotas")
	if err != nil {
		return nil, err
	}
	for _, cell := range creditRow.cells {
		if !hastaRE.MatchString(cell) {
			return nil, fmt.Errorf("crédito en cuotas cell %q no longer starts with \"Hasta\"; data.json labels Getnet's rates as maximums", cell)
		}
	}
	arancel, err := standardRate(creditRow, cuotasStd, "crédito en cuotas")
	if err != nil {
		return nil, err
	}
	now, err := rate(creditRow, colInstant, "crédito en cuotas inmediata")
	if err != nil {
		return nil, err
	}
	for _, err := range []error{
		common.CheckRange("crédito en cuotas", arancel, 1, 5),
		common.CheckRange("crédito en cuotas inmediata", now, 1, 12),
	} {
		if err != nil {
			return nil, err
		}
	}
	if !cuotasExtraRE.MatchString(common.CleanText(doc.Text())) {
		return nil, fmt.Errorf("footnote that the cuotas arancel excludes the financing cost not found")
	}
	financing, err := common.CuotasTable(doc, "cuotas", "tasa directa")
	if err != nil {
		return nil, err
	}
	plans, err := common.CuotasPlans(financing, []int{2, 3, 6, 9, 12}, arancel)
	if err != nil {
		return nil, err
	}
	return &common.Cuotas{
		URL:   feeURL,
		Term:  cuotasStd,
		Notes: []string{"Cuotas con acreditación inmediata en cuenta Santander: la comisión es de hasta " + common.PctES(now) + " + IVA."},
		Plans: plans,
	}, nil
}

func (r rates) validate() error {
	for _, err := range []error{
		common.CheckRange("QR dinero en cuenta", r.qr, 0.3, 1.5),
		common.CheckRange("débito estándar", r.debit, 0.3, 3),
		common.CheckRange("débito inmediata", r.debitInstant, 0.3, 4),
		common.CheckRange("débito 24 h", r.debitAdvance, 0.3, 4),
		common.CheckRange("crédito estándar", r.cred, 1, 5),
		common.CheckRange("crédito inmediata", r.creditInstant, 1, 12),
		common.CheckRange("crédito 24 h", r.creditAdvance, 1, 12),
		common.CheckRange("recargo tarjetas internacionales", r.intlExtra, 0, 3),
	} {
		if err != nil {
			return err
		}
	}
	return nil
}

func (r rates) values() []common.FeeValue {
	return []common.FeeValue{
		{Concept: "Débito", Term: debitStd, Rate: common.RateLabel(r.debit)},
		{Concept: "Débito", Term: instant, Rate: common.RateLabel(r.debitInstant)},
		{Concept: "Crédito", Term: creditStd, Rate: common.RateLabel(r.cred)},
		{Concept: "Crédito", Term: instant, Rate: common.RateLabel(r.creditInstant)},
		{Concept: "QR (Dinero en cuenta)", Term: "Inmediata", Rate: common.RateLabel(r.qr)},
	}
}

// notes are rebuilt from the scrape on every run. "These are maximums" is
// not a note: prerender.js writes it from ratesAreMaximum.
func (r rates) notes() []string {
	return []string{
		"La acreditación inmediata es solo para cuentas en Santander.",
		"Acreditación anticipada a 24 horas hábiles: hasta " + common.PctES(r.debitAdvance) + " + IVA en débito y " + common.PctES(r.creditAdvance) + " + IVA en crédito.",
		"Crédito con Visa o Mastercard internacionales: " + common.PctES(r.intlExtra) + " adicional.",
	}
}

func apply(entity *common.Entity, r rates) (bool, error) {
	if err := r.validate(); err != nil {
		return false, err
	}
	updated, err := common.ApplyFees(entity, r.values(), r.notes())
	if err != nil {
		return false, err
	}
	// Getnet publishes "Hasta X %": keep the flag tied to the source.
	if !entity.RatesAreMaximum {
		entity.RatesAreMaximum = true
		updated = true
	}
	return updated, nil
}

func run() error {
	fmt.Printf("Fetching Getnet fees from %s\n", feeURL)
	html, err := common.FetchPage(feeURL)
	if err != nil {
		return err
	}
	scraped, err := scrape(html)
	if err != nil {
		return err
	}
	cuotas, err := scrapeCuotas(html)
	if err != nil {
		return fmt.Errorf("cuotas: %w", err)
	}
	fmt.Printf("  Débito %.2f%% (estándar) / %.2f%% (inmediata); crédito %.2f%% / %.2f%%; QR %.2f%%\n",
		scraped.debit, scraped.debitInstant, scraped.cred, scraped.creditInstant, scraped.qr)

	data, err := common.LoadData()
	if err != nil {
		return err
	}
	entity := common.FindEntityByID(data, getnetID)
	if entity == nil {
		return fmt.Errorf("entity %q not found in %s", getnetID, common.DataFile)
	}
	updated, err := apply(entity, scraped)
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
		fmt.Println("Getnet rates updated in data.json.")
	} else {
		fmt.Println("Rates unchanged; lastUpdated refreshed.")
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Printf("ERROR: %v. Getnet was not marked verified.\n", err)
		os.Exit(1)
	}
}
