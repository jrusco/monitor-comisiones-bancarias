package main

import (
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
	bnaID        = "bna"
	paywayFeeURL = "https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones"
	cuotasURL    = "https://ayuda.payway.com.ar/cobros/cuotas/cuotas-payway"
	captureTerm  = "Terminal / QR / Débito Automático / Vta Telef"
)

var pctRE = regexp.MustCompile(`^(\d+(?:[,.]\d+)?)%$`)

type arancelRow struct {
	medio, marca, metodo, arancel string
}

type paywayRates struct {
	debitVisa, debitMC, credit, qr float64
	// Conditions from the same page, shown as notes on the Payway card.
	amex            float64 // American Express credit, all capture methods
	monotributoDeb  float64 // footnote: débito tariff for monotributistas
	monotributoSeen bool    // the footnote was found; 0 % alone can't tell
	creditTerms     []string
}

var (
	// "*Puede variar ... Para Monotributistas, el arancel percibido para productos de débito es 0%"
	monotributoRE = regexp.MustCompile(`(?i)monotributistas[^.]*?d[ée]bito\s+es\s+(\d+(?:[,.]\d+)?)\s*%`)
	// Credit settlement cell "5, 8, 10 o 18 dias hábiles (*)".
	creditTermsRE = regexp.MustCompile(`(\d+(?:\s*,\s*\d+)*\s+o\s+\d+)\s+d[ií]as\s+h[áa]biles\s*\(\*\)`)
	// The footnote that ties the 8-day term to micro and small merchants.
	microTermRE = regexp.MustCompile(`(?i)\b8\s+d[ií]as\s+h[áa]biles\s*:\s*comercios\s+peque[ñn]os\s+y\s+micro`)
	termNumRE   = regexp.MustCompile(`\d+`)
)

var feeMapping = []struct {
	concept, term string
}{
	{concept: "Débito (Terminal/QR)", term: "1 día hábil"},
	{concept: "Crédito (Terminal/QR)", term: "8 días hábiles (micro/pequeña)"},
	{concept: "QR (Transferencias)", term: "Inmediato"},
}

func cellText(s string) string {
	return strings.Join(strings.Fields(strings.NewReplacer("\u00a0", " ", "\u202f", " ").Replace(s)), " ")
}

func parseArancelTables(html string) ([]arancelRow, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}

	var rows []arancelRow
	doc.Find("table").Each(func(_ int, table *goquery.Selection) {
		if !strings.Contains(cellText(table.Find("tr").First().Text()), "Arancel Máximo") {
			return
		}
		medio, marca := "", ""
		table.Find("tbody tr").Each(func(_ int, tr *goquery.Selection) {
			var cells []string
			tr.Find("td").Each(func(_ int, td *goquery.Selection) {
				if v := cellText(td.Text()); v != "" {
					cells = append(cells, v)
				}
			})
			if len(cells) < 2 {
				return
			}
			arancel := cells[len(cells)-1]
			if !pctRE.MatchString(arancel) {
				return
			}
			metodo := cells[len(cells)-2]
			for _, c := range cells[:len(cells)-2] {
				lower := strings.ToLower(c)
				switch {
				case strings.Contains(lower, "tarjeta de"), strings.Contains(lower, "pagos con transferencias"):
					medio = c
				case strings.Contains(lower, "nacional e internacional"):
				default:
					marca = c
				}
			}
			rows = append(rows, arancelRow{medio, marca, metodo, arancel})
		})
	})
	if len(rows) == 0 {
		return nil, fmt.Errorf("no arancel máximo rows found in Payway page")
	}
	return rows, nil
}

func rateFloat(arancel string) (float64, error) {
	m := pctRE.FindStringSubmatch(arancel)
	if m == nil {
		return 0, fmt.Errorf("unparseable rate %q", arancel)
	}
	n := common.NormalizeDecimalSeparator(m[1])
	v, err := strconv.ParseFloat(n, 64)
	if err != nil {
		return 0, fmt.Errorf("rate %q: %w", arancel, err)
	}
	return v, nil
}

func findArancel(rows []arancelRow, medio, marca, metodo string) (float64, error) {
	medio = strings.ToLower(medio)
	marca = strings.ToLower(marca)
	for _, row := range rows {
		if !strings.Contains(strings.ToLower(row.medio), medio) {
			continue
		}
		if marca != "" && !strings.Contains(strings.ToLower(row.marca), marca) {
			continue
		}
		if metodo != "" && row.metodo != metodo {
			continue
		}
		return rateFloat(row.arancel)
	}
	return 0, fmt.Errorf("no row for medio %q marca %q método %q", medio, marca, metodo)
}

func scrapePaywayRates(html string) (paywayRates, error) {
	rows, err := parseArancelTables(html)
	if err != nil {
		return paywayRates{}, err
	}
	visa, err := findArancel(rows, "debito", "visa", captureTerm)
	if err != nil {
		return paywayRates{}, fmt.Errorf("débito Visa/Cabal/Discover terminal: %w", err)
	}
	mc, err := findArancel(rows, "debito", "mastercard", captureTerm)
	if err != nil {
		return paywayRates{}, fmt.Errorf("débito Mastercard terminal: %w", err)
	}
	credit, err := findArancel(rows, "credito", "visa", captureTerm)
	if err != nil {
		return paywayRates{}, fmt.Errorf("crédito terminal: %w", err)
	}
	qr, err := findArancel(rows, "transferencias", "", "QR")
	if err != nil {
		return paywayRates{}, fmt.Errorf("QR transferencias: %w", err)
	}
	amex, err := findArancel(rows, "credito", "american express", "")
	if err != nil {
		return paywayRates{}, fmt.Errorf("crédito American Express: %w", err)
	}
	r := paywayRates{debitVisa: visa, debitMC: mc, credit: credit, qr: qr, amex: amex}
	text, err := pageText(html)
	if err != nil {
		return paywayRates{}, err
	}
	if r.monotributoDeb, err = scrapeMonotributo(text); err != nil {
		return paywayRates{}, err
	}
	r.monotributoSeen = true
	if r.creditTerms, err = scrapeCreditTerms(text); err != nil {
		return paywayRates{}, err
	}
	return r, r.validate()
}

func pageText(html string) (string, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return "", fmt.Errorf("parsing HTML: %w", err)
	}
	return cellText(doc.Text()), nil
}

func scrapeMonotributo(text string) (float64, error) {
	m := monotributoRE.FindStringSubmatch(text)
	if m == nil {
		return 0, fmt.Errorf("monotributo débito footnote not found")
	}
	return rateFloat(m[1] + "%")
}

// scrapeCreditTerms returns the credit settlement terms in business days,
// e.g. ["5", "8", "10", "18"], and checks that 8 days is still the term for
// micro and small merchants, which data.json shows as the credit term.
func scrapeCreditTerms(text string) ([]string, error) {
	m := creditTermsRE.FindStringSubmatch(text)
	if m == nil {
		return nil, fmt.Errorf("credit settlement terms (\"5, 8, 10 o 18 dias hábiles (*)\") not found")
	}
	terms := termNumRE.FindAllString(m[1], -1)
	if !hasTerm(terms, "8") {
		return nil, fmt.Errorf("credit settlement terms %q no longer include 8 días hábiles", m[1])
	}
	if !microTermRE.MatchString(text) {
		return nil, fmt.Errorf("footnote \"8 días hábiles: Comercios pequeños y micro\" not found")
	}
	return terms, nil
}

func hasTerm(terms []string, want string) bool {
	for _, t := range terms {
		if t == want {
			return true
		}
	}
	return false
}

func (r paywayRates) validate() error {
	for _, c := range []struct {
		name      string
		got, want float64
	}{
		{"débito Visa/Cabal terminal", r.debitVisa, 1.4},
		{"débito Mastercard terminal", r.debitMC, 1.6},
		{"crédito terminal", r.credit, 2},
		{"QR transferencias", r.qr, 0.8},
		{"crédito American Express", r.amex, 2.8},
		{"débito monotributistas", r.monotributoDeb, 0},
	} {
		if c.got != c.want {
			return fmt.Errorf("%s: got %.2f%%, expected %.1f%%", c.name, c.got, c.want)
		}
	}
	if !r.monotributoSeen {
		return fmt.Errorf("monotributo débito footnote was not scraped")
	}
	if !hasTerm(r.creditTerms, "8") {
		return fmt.Errorf("credit settlement terms %q were not scraped or lack 8 días hábiles", r.creditTerms)
	}
	return nil
}

func pctLabel(v float64) string {
	s := strconv.FormatFloat(v, 'f', -1, 64)
	return common.NormalizeDecimalSeparator(s + "% + IVA")
}

func (r paywayRates) feeStrings() (debit, credit, qr string) {
	if r.debitVisa == r.debitMC {
		debit = pctLabel(r.debitVisa)
	} else {
		lo := strconv.FormatFloat(r.debitVisa, 'f', -1, 64)
		hi := strconv.FormatFloat(r.debitMC, 'f', -1, 64)
		debit = common.NormalizeDecimalSeparator(lo + "% - " + hi + "% + IVA (según marca)")
	}
	return debit, pctLabel(r.credit), pctLabel(r.qr)
}

// pctES formats a rate for Spanish prose like scripts/fees.js does:
// 2.8 -> "2,8 %", with a no-break space before the sign.
func pctES(v float64) string {
	return strings.ReplaceAll(strconv.FormatFloat(v, 'f', -1, 64), ".", ",") + "\u00a0%"
}

// joinES joins ["5", "10", "18"] as "5, 10 o 18".
func joinES(items []string) string {
	if len(items) < 2 {
		return strings.Join(items, "")
	}
	return strings.Join(items[:len(items)-1], ", ") + " o " + items[len(items)-1]
}

// notes are the Payway conditions shown under its fee table. They are rebuilt
// from the scrape on every run, so they never outlive the source.
func (r paywayRates) notes() []string {
	var others []string
	for _, t := range r.creditTerms {
		if t != "8" {
			others = append(others, t)
		}
	}
	// "These are maximums" is not a note: prerender.js writes it from
	// ratesAreMaximum, which applyScrapedRates sets.
	notes := []string{
		"Crédito con American Express: hasta " + pctES(r.amex) + " + IVA.",
		"Monotributistas: " + pctES(r.monotributoDeb) + " en débito.",
		"Crédito en 1 pago: 8 días hábiles para comercios micro y pequeños.",
	}
	if len(others) > 0 {
		notes[2] += " Según el tamaño y el rubro del comercio, puede ser " + joinES(others) + " días hábiles."
	}
	return notes
}

var (
	cuotasTermRE  = regexp.MustCompile(`(?i)se liquidan en 1 pago a las 24 h h[áa]biles`)
	cuotasIVARE   = regexp.MustCompile(`(?i)IVA: 21% que se aplica sobre el costo financiero`)
	cuotasSinceRE = regexp.MustCompile(`(?i)Vigencia: desde el (\d{1,2}/\d{1,2}/\d{2,4})`)
)

var paywayMonthShort = []string{"", "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}

// formatPaywayCuotasSince turns the source "30/3/26" into site copy "30 de mar de 2026".
func formatPaywayCuotasSince(raw string) (string, error) {
	parts := strings.Split(raw, "/")
	if len(parts) != 3 {
		return "", fmt.Errorf("unexpected cuotas vigencia date %q", raw)
	}
	day, err := strconv.Atoi(parts[0])
	if err != nil || day < 1 || day > 31 {
		return "", fmt.Errorf("unexpected cuotas vigencia day in %q", raw)
	}
	month, err := strconv.Atoi(parts[1])
	if err != nil || month < 1 || month > 12 {
		return "", fmt.Errorf("unexpected cuotas vigencia month in %q", raw)
	}
	year, err := strconv.Atoi(parts[2])
	if err != nil {
		return "", fmt.Errorf("unexpected cuotas vigencia year in %q", raw)
	}
	if year < 100 {
		year += 2000
	}
	return fmt.Sprintf("%d de %s de %d", day, paywayMonthShort[month], year), nil
}

// scrapeCuotas reads the "Cuotas Payway" table: what the merchant pays on top
// of the credit arancel to be paid in full the next business day. Cuotas
// MiPyME is another plan whose rates are only published as an image.
func scrapeCuotas(html string) (*common.Cuotas, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}
	financing, err := common.CuotasTable(doc, "cuotas", "tasa directa")
	if err != nil {
		return nil, err
	}
	plans, err := common.CuotasPlans(financing, []int{2, 3, 6, 9, 12}, 0)
	if err != nil {
		return nil, err
	}
	text := cellText(doc.Text())
	if !cuotasTermRE.MatchString(text) {
		return nil, fmt.Errorf("payout term \"24 h hábiles\" not found")
	}
	if !cuotasIVARE.MatchString(text) {
		return nil, fmt.Errorf("note on IVA over the financing cost not found")
	}
	since := cuotasSinceRE.FindStringSubmatch(text)
	if since == nil {
		return nil, fmt.Errorf("start date of the cuotas rates not found")
	}
	formatted, err := formatPaywayCuotasSince(since[1])
	if err != nil {
		return nil, err
	}
	notes := []string{"Costos de cuotas vigentes desde el " + formatted + "."}
	if strings.Contains(text, "Cuotas MiPyME") {
		notes = append(notes, "Payway también ofrece el programa Cuotas MiPyME, con otro costo.")
	}
	return &common.Cuotas{URL: cuotasURL, Term: "1 día hábil", Notes: notes, Plans: plans}, nil
}

func applyScrapedRates(entity *common.Entity, scraped paywayRates) (bool, error) {
	if err := scraped.validate(); err != nil {
		return false, fmt.Errorf("%v. Payway was not marked verified", err)
	}
	debit, credit, qr := scraped.feeStrings()
	values := []string{debit, credit, qr}

	updated := false
	for i, m := range feeMapping {
		fee := common.FindFee(entity.Fees, m.concept, m.term)
		if fee == nil {
			return false, fmt.Errorf("data.json has no fee %q (%s). Payway was not marked verified", m.concept, m.term)
		}
		if common.UpdateFee(fee, values[i]) {
			updated = true
		}
	}
	// The scrape only matched rows under an "Arancel Máximo" header, so
	// these are ceilings: keep the flag tied to the source, not to a hand edit.
	if !entity.RatesAreMaximum {
		entity.RatesAreMaximum = true
		updated = true
	}
	notes := scraped.notes()
	if strings.Join(entity.Notes, "\n") != strings.Join(notes, "\n") {
		fmt.Println("  Updating Payway notes")
		entity.Notes = notes
		updated = true
	}
	return updated, nil
}

func main() {
	fmt.Println(strings.Repeat("=", 70))
	fmt.Println("Payway public rates updater (BNA row)")
	fmt.Println(strings.Repeat("=", 70))

	fmt.Printf("\n1. Fetching Payway fees from:\n   %s\n", paywayFeeURL)
	html, err := common.FetchPage(paywayFeeURL)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	scraped, err := scrapePaywayRates(html)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	debit, credit, qr := scraped.feeStrings()
	fmt.Printf("   Débito: %s\n   Crédito: %s\n   QR: %s\n", debit, credit, qr)

	fmt.Printf("\n2. Fetching cuotas from:\n   %s\n", cuotasURL)
	cuotasHTML, err := common.FetchPage(cuotasURL)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	cuotas, err := scrapeCuotas(cuotasHTML)
	if err != nil {
		fmt.Printf("ERROR: cuotas: %v. Payway was not marked verified\n", err)
		os.Exit(1)
	}

	data, err := common.LoadData()
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	entity := common.FindEntityByID(data, bnaID)
	if entity == nil {
		fmt.Printf("ERROR: Entity '%s' not found\n", bnaID)
		os.Exit(1)
	}

	updated, err := applyScrapedRates(entity, scraped)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	if common.SetCuotas(entity, cuotas) {
		updated = true
	}

	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	if err := common.SaveData(data); err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	if updated {
		fmt.Println("\nPayway rates updated in data.json.")
	} else {
		fmt.Println("\nRates unchanged; lastUpdated refreshed.")
	}
}
