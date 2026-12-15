// Command update-clover refreshes the Clover row in data.json from the
// "Tasas claras, sin sorpresas" section of ar.clover.com/clover-app/. Clover
// (Fiserv Argentina) publishes two tables there: one for monotributistas and
// one for everyone else. data.json ranks the general table, like the Payway
// row, and the scraper writes the monotributo terms into the notes.
//
// Clover publishes exact rates, not "hasta" ceilings, so the row is not
// marked ratesAreMaximum.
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
	cloverID = "clover"
	feeURL   = "https://ar.clover.com/clover-app/"

	debitTerm = "1 día hábil"
	qrTerm    = "Inmediato"
	nextDay   = "1 día hábil"
)

// The two tabs, in page order.
var wantTabs = []string{"soy monotributista", "no soy monotributista"}

// Columns the scraper reads, found by header text.
const (
	colLabel = "cuotas"
	colTerm  = "plazo"
	colFee   = "arancel"
	colFinal = "precio final"
	// Financing cost. The "precio final" column is not used for cuotas: its
	// 9-cuota cell does not add up (19,24 instead of 3,2 + 14,46).
	colFinancing = "tasa directa"
)

var (
	noIVARE     = regexp.MustCompile(`(?i)No incluye IVA`)
	qrFreeRE    = regexp.MustCompile(`(?i)PCT: tramo gratuito por (\d+) d[íi]as corridos desde el alta\. Vencido el tramo gratuito aplica arancel del (\d+(?:[.,]\d+)?)\s*% \+ IVA`)
	contadoRE   = regexp.MustCompile(`(?i)Contado: acreditaci[óo]n en 1 d[íi]a h[áa]bil sin costo financiero los primeros (\d+) d[íi]as corridos`)
	termsRE     = regexp.MustCompile(`(?i)Contado: plazo de pago persona f[íi]sica o peque[ñn]a empresa (\d+) DH,\s*medianas empresas (\d+) DH y grandes contribuyentes (\d+) DH`)
	posnetRE    = regexp.MustCompile(`(?i)Terminal Posnet bonificada por (\d+) meses`)
	flexRE      = regexp.MustCompile(`(?i)Clover Flex bonificada por (\d+) meses`)
	asterisksRE = regexp.MustCompile(`\*+$`)
)

// table is one tab: row label (lowercase, footnote asterisks removed) to the
// cells the scraper reads.
type table map[string]map[string]string

func parseTable(t *goquery.Selection) (table, error) {
	trs := t.Find("tr")
	var cols []string
	trs.First().Find("th").Each(func(_ int, th *goquery.Selection) {
		cols = append(cols, strings.ToLower(strings.TrimRight(common.CleanText(th.Text()), "*")))
	})
	for _, want := range []string{colLabel, colTerm, colFee, colFinancing, colFinal} {
		found := false
		for _, c := range cols {
			if c == want {
				found = true
			}
		}
		if !found {
			return nil, fmt.Errorf("rate table has no %q column (headers %q)", want, cols)
		}
	}
	out := table{}
	var rowErr error
	trs.Slice(1, goquery.ToEnd).EachWithBreak(func(i int, tr *goquery.Selection) bool {
		tds := tr.Find("td")
		if tds.Length() != len(cols) {
			rowErr = fmt.Errorf("rate table row %d has %d cells, the header has %d columns", i+1, tds.Length(), len(cols))
			return false
		}
		cells := map[string]string{}
		tds.Each(func(i int, td *goquery.Selection) {
			cells[cols[i]] = common.CleanText(td.Text())
		})
		label := strings.ToLower(asterisksRE.ReplaceAllString(cells[colLabel], ""))
		if _, dup := out[label]; dup {
			rowErr = fmt.Errorf("rate table has two %q rows", label)
			return false
		}
		out[label] = cells
		return true
	})
	if rowErr != nil {
		return nil, rowErr
	}
	return out, nil
}

func (t table) row(label string) (map[string]string, error) {
	r, ok := t[label]
	if !ok {
		return nil, fmt.Errorf("no %q row", label)
	}
	return r, nil
}

// fee reads the Arancel cell of a row and checks its Plazo cell.
func (t table) fee(tab, label, term string) (float64, error) {
	r, err := t.row(label)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", tab, err)
	}
	if term != "" && !strings.EqualFold(r[colTerm], term) {
		return 0, fmt.Errorf("%s %s: term is no longer %q (cell %q)", tab, label, term, r[colTerm])
	}
	v, err := common.ParseRate(r[colFee])
	if err != nil {
		return 0, fmt.Errorf("%s %s: %w", tab, label, err)
	}
	return v, nil
}

type rates struct {
	// General table ("No soy Monotributista").
	debit, credit float64
	// After the free period; the table shows 0 % for the first qrFreeDays.
	qr         float64
	qrFreeDays int
	// Crédito en 1 pago settlement by company size, in business days.
	creditDaysSmall, creditDaysMedium, creditDaysLarge int
	// Monotributista table.
	monoDebit, monoCredit float64
	monoFreeDays          int
	// Free terminal months: Posnet (monotributo tab), Clover Flex (general).
	posnetMonths, flexMonths int
	cuotas                   *common.Cuotas
}

var monoCuotasRE = regexp.MustCompile(`(?i)2 y 3 cuotas: acreditaci[óo]n en 1 d[íi]a h[áa]bil sin costo financiero por (\d+) d[íi]as corridos desde el alta`)

// scrapeCuotas reads the general table. Each count has its own arancel, and
// the monotributo promotion goes into a note.
func scrapeCuotas(general table, monoText string) (*common.Cuotas, error) {
	counts := []int{3, 6, 9, 12}
	financing := map[int]float64{}
	aranceles := map[int]float64{}
	for _, n := range counts {
		label := fmt.Sprintf("crédito %d cuotas", n)
		arancel, err := general.fee("general", label, nextDay)
		if err != nil {
			return nil, err
		}
		if err := common.CheckRange("arancel en "+label, arancel, 1, 6); err != nil {
			return nil, err
		}
		aranceles[n] = arancel
		if financing[n], err = common.ParseRate(general[label][colFinancing]); err != nil {
			return nil, fmt.Errorf("general %s: %w", label, err)
		}
	}
	plans, err := common.CuotasPlans(financing, counts, 0)
	if err != nil {
		return nil, err
	}
	for i := range plans {
		plans[i].Arancel = aranceles[plans[i].Cuotas]
	}
	m := monoCuotasRE.FindStringSubmatch(monoText)
	if m == nil {
		return nil, fmt.Errorf("footnote on monotributo 2 and 3 cuotas without financing cost not found")
	}
	return &common.Cuotas{
		URL:   feeURL,
		Term:  nextDay,
		Notes: []string{"Monotributistas: 2 y 3 cuotas sin costo financiero los primeros " + m[1] + " días corridos desde el alta."},
		Plans: plans,
	}, nil
}

func atoi(s string) int {
	n, _ := strconv.Atoi(s)
	return n
}

func scrape(html string) (rates, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return rates{}, fmt.Errorf("parsing HTML: %w", err)
	}

	var tabs []string
	doc.Find(".pricing-tabs-buttons button").Each(func(_ int, b *goquery.Selection) {
		tabs = append(tabs, strings.ToLower(common.CleanText(b.Text())))
	})
	if strings.Join(tabs, "|") != strings.Join(wantTabs, "|") {
		return rates{}, fmt.Errorf("tabs are %q, want %q in that order", tabs, wantTabs)
	}
	sel := doc.Find("div.pricing-table-list > div.pricing-table table")
	if sel.Length() != len(wantTabs) {
		return rates{}, fmt.Errorf("found %d rate tables, want %d (monotributista, general)", sel.Length(), len(wantTabs))
	}
	mono, err := parseTable(sel.Eq(0))
	if err != nil {
		return rates{}, err
	}
	general, err := parseTable(sel.Eq(1))
	if err != nil {
		return rates{}, err
	}

	// Each tab has its own terms modal, in tab order. Footnotes are read
	// from the modal of the table they qualify, never from both at once.
	modals := doc.Find(".pricing-terms .pricing-modal")
	if modals.Length() != len(wantTabs) {
		return rates{}, fmt.Errorf("found %d terms modals, want %d (monotributista, general)", modals.Length(), len(wantTabs))
	}
	monoText := common.CleanText(modals.Eq(0).Text())
	text := common.CleanText(modals.Eq(1).Text())
	for name, t := range map[string]string{"general": text, "monotributo": monoText} {
		if !noIVARE.MatchString(t) {
			return rates{}, fmt.Errorf("%s terms: footnote \"No incluye IVA\" not found; data.json shows Clover's rates + IVA", name)
		}
	}
	// The monotributo table is the one with 2-cuota credit at no financing
	// cost; the general table has no such row. This keeps the tabs apart
	// even if both debit rates become equal.
	if _, ok := mono["crédito 2 cuotas"]; !ok {
		return rates{}, fmt.Errorf("monotributo table has no \"Crédito 2 cuotas\" row; the tabs may have changed")
	}
	if _, ok := general["crédito 2 cuotas"]; ok {
		return rates{}, fmt.Errorf("general table now has a \"Crédito 2 cuotas\" row; the tabs may have changed")
	}

	var r rates
	if r.debit, err = general.fee("general", "débito", debitTerm); err != nil {
		return rates{}, err
	}
	if r.monoDebit, err = mono.fee("monotributo", "débito", debitTerm); err != nil {
		return rates{}, err
	}
	if r.monoCredit, err = mono.fee("monotributo", "contado", nextDay); err != nil {
		return rates{}, err
	}

	// General contado: the Plazo cell lists the three terms; the footnote
	// says which one applies to whom.
	m := termsRE.FindStringSubmatch(text)
	if m == nil {
		return rates{}, fmt.Errorf("footnote on contado terms by company size not found")
	}
	r.creditDaysSmall, r.creditDaysMedium, r.creditDaysLarge = atoi(m[1]), atoi(m[2]), atoi(m[3])
	cell := fmt.Sprintf("%d,%d o %d días hábiles", r.creditDaysSmall, r.creditDaysMedium, r.creditDaysLarge)
	if r.credit, err = general.fee("general", "contado", cell); err != nil {
		return rates{}, err
	}
	// Exact rate with no financing cost: the final price must equal the fee.
	contado, _ := general.row("contado")
	if final, err := common.ParseRate(contado[colFinal]); err != nil || final != r.credit {
		return rates{}, fmt.Errorf("general contado: final price %q is not the arancel %.2f%%", contado[colFinal], r.credit)
	}

	// QR: the table shows the free period (0 %); the footnote has the rate
	// that applies after it, which is what data.json ranks.
	for name, t := range map[string]table{"general": general, "monotributo": mono} {
		v, err := t.fee(name, "qr (pct)", qrTerm)
		if err != nil {
			return rates{}, err
		}
		if v != 0 {
			return rates{}, fmt.Errorf("%s QR (PCT) is %.2f%%, no longer the free period this scraper expects; revisit the QR row", name, v)
		}
	}
	m = qrFreeRE.FindStringSubmatch(text)
	if m == nil {
		return rates{}, fmt.Errorf("general terms: footnote on the QR free period and its later rate not found")
	}
	if mm := qrFreeRE.FindStringSubmatch(monoText); mm == nil || mm[1] != m[1] || mm[2] != m[2] {
		return rates{}, fmt.Errorf("monotributo terms: QR footnote differs from the general one (%q vs %q); data.json has one QR row", mm, m)
	}
	r.qrFreeDays = atoi(m[1])
	if r.qr, err = common.ParseRate(m[2] + "%"); err != nil {
		return rates{}, err
	}

	m = contadoRE.FindStringSubmatch(monoText)
	if m == nil {
		return rates{}, fmt.Errorf("footnote on monotributo contado without financing cost not found")
	}
	r.monoFreeDays = atoi(m[1])

	if m = posnetRE.FindStringSubmatch(monoText); m == nil {
		return rates{}, fmt.Errorf("footnote on the free Posnet terminal not found")
	}
	r.posnetMonths = atoi(m[1])
	if m = flexRE.FindStringSubmatch(text); m == nil {
		return rates{}, fmt.Errorf("footnote on the free Clover Flex not found")
	}
	r.flexMonths = atoi(m[1])
	if r.cuotas, err = scrapeCuotas(general, monoText); err != nil {
		return rates{}, fmt.Errorf("cuotas: %w", err)
	}
	return r, nil
}

func (r rates) validate() error {
	for _, err := range []error{
		common.CheckRange("débito", r.debit, 0.3, 3),
		common.CheckRange("crédito en 1 pago", r.credit, 1, 5),
		common.CheckRange("QR con transferencias", r.qr, 0.3, 1.5),
		common.CheckRange("débito monotributo", r.monoDebit, 0, 3),
		common.CheckRange("crédito en 1 pago monotributo", r.monoCredit, 1, 5),
	} {
		if err != nil {
			return err
		}
	}
	if !(1 <= r.creditDaysSmall && r.creditDaysSmall <= r.creditDaysMedium && r.creditDaysMedium <= r.creditDaysLarge && r.creditDaysLarge <= 30) {
		return fmt.Errorf("crédito en 1 pago: terms %d/%d/%d business days are out of order or outside 1-30", r.creditDaysSmall, r.creditDaysMedium, r.creditDaysLarge)
	}
	for name, v := range map[string]int{"QR free period": r.qrFreeDays, "monotributo contado free period": r.monoFreeDays} {
		if v < 1 || v > 365 {
			return fmt.Errorf("%s: %d days is outside 1-365", name, v)
		}
	}
	for name, v := range map[string]int{"Posnet": r.posnetMonths, "Clover Flex": r.flexMonths} {
		if v < 1 || v > 60 {
			return fmt.Errorf("free %s: %d months is outside 1-60", name, v)
		}
	}
	return nil
}

func (r rates) creditTerm() string {
	return fmt.Sprintf("%d días hábiles (persona física o pequeña empresa)", r.creditDaysSmall)
}

func (r rates) values() []common.FeeValue {
	return []common.FeeValue{
		{Concept: "Débito", Term: debitTerm, Rate: common.RateLabel(r.debit)},
		{Concept: "Crédito", Term: r.creditTerm(), Rate: common.RateLabel(r.credit)},
		{Concept: "QR (Transferencias)", Term: qrTerm, Rate: common.RateLabel(r.qr)},
	}
}

// notes are rebuilt from the scrape on every run.
func (r rates) notes() []string {
	mono := "Monotributistas: " + common.PctES(r.monoDebit) + " en débito"
	if r.monoCredit == r.credit {
		mono += fmt.Sprintf(", y el crédito en 1 pago se acredita en 1 día hábil sin costo financiero los primeros %d días corridos desde el alta. Después se suma el costo financiero (TNA vigente).", r.monoFreeDays)
	} else {
		mono += fmt.Sprintf(" y %s + IVA en crédito en 1 pago, acreditado en 1 día hábil sin costo financiero los primeros %d días corridos desde el alta. Después se suma el costo financiero (TNA vigente).", common.PctES(r.monoCredit), r.monoFreeDays)
	}
	return []string{
		fmt.Sprintf("QR con transferencias: sin costo los primeros %d días corridos desde el alta.", r.qrFreeDays),
		mono,
		fmt.Sprintf("Crédito en 1 pago: %d días hábiles para medianas empresas y %d para grandes contribuyentes.", r.creditDaysMedium, r.creditDaysLarge),
		fmt.Sprintf("Terminal bonificada por %d meses: Posnet para monotributistas y Clover Flex para el resto.", r.flexMonths),
	}
}

func apply(entity *common.Entity, r rates) (bool, error) {
	if err := r.validate(); err != nil {
		return false, err
	}
	if r.posnetMonths != r.flexMonths {
		return false, fmt.Errorf("Posnet is free for %d months and Clover Flex for %d; the terminal note assumes one period", r.posnetMonths, r.flexMonths)
	}
	updated, err := common.ApplyFees(entity, r.values(), r.notes())
	if err != nil {
		return false, err
	}
	if common.SetCuotas(entity, r.cuotas) {
		updated = true
	}
	// Exact published rates: "Menor costo" can apply.
	if entity.RatesAreMaximum {
		entity.RatesAreMaximum = false
		updated = true
	}
	return updated, nil
}

// update scrapes html into the Clover row of data and stamps lastUpdated.
// Any error leaves the row, lastUpdated included, as it was.
func update(data []common.Entity, html string, now time.Time) (bool, error) {
	scraped, err := scrape(html)
	if err != nil {
		return false, err
	}
	fmt.Printf("  Débito %.2f%%; crédito en 1 pago %.2f%% (%d días hábiles); QR %.2f%% (gratis %d días)\n",
		scraped.debit, scraped.credit, scraped.creditDaysSmall, scraped.qr, scraped.qrFreeDays)
	entity := common.FindEntityByID(data, cloverID)
	if entity == nil {
		return false, fmt.Errorf("entity %q not found in %s", cloverID, common.DataFile)
	}
	trial := *entity
	trial.Fees = append([]common.Fee(nil), entity.Fees...)
	updated, err := apply(&trial, scraped)
	if err != nil {
		return false, err
	}
	trial.LastUpdated = now.UTC().Format(time.RFC3339)
	*entity = trial
	return updated, nil
}

func run() error {
	// A cache-busting query string on top of FetchPage's no-cache headers:
	// the CDN caches the page for 5 minutes.
	url := fmt.Sprintf("%s?cb=%d", feeURL, time.Now().Unix())
	fmt.Printf("Fetching Clover fees from %s\n", url)
	html, err := common.FetchPage(url)
	if err != nil {
		return err
	}
	data, err := common.LoadData()
	if err != nil {
		return err
	}
	updated, err := update(data, html, time.Now())
	if err != nil {
		return err
	}
	if err := common.SaveData(data); err != nil {
		return err
	}
	if updated {
		fmt.Println("Clover rates updated in data.json.")
	} else {
		fmt.Println("Rates unchanged; lastUpdated refreshed.")
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Printf("ERROR: %v. Clover was not marked verified.\n", err)
		os.Exit(1)
	}
}
