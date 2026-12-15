package main

import (
	"fmt"
	"math"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const mpID = "mercadopago"

const (
	pointFeeURL = "https://www.mercadopago.com.ar/ayuda/2779"
	qrFeeURL    = "https://www.mercadopago.com.ar/ayuda/3605"
	cuotasURL   = "https://www.mercadopago.com.ar/ayuda/3299"
)

// defaultProvince is the jurisdiction whose rates stay in the top-level
// fees. The guide, the FAQ, the JSON-LD and the no-JavaScript page read
// those, so they keep showing Buenos Aires.
const defaultProvince = "Buenos Aires"

// jurisdictions are the 24 names exactly as Mercado Pago's group headings
// spell them. Each page must name every one exactly once, or the scraper
// fails: a missing province would otherwise keep a stale rate.
var jurisdictions = []string{
	"Buenos Aires", "Catamarca", "Chaco", "Chubut", "Ciudad de Buenos Aires",
	"Corrientes", "Córdoba", "Entre Ríos", "Formosa", "Jujuy", "La Pampa",
	"La Rioja", "Mendoza", "Misiones", "Neuquén", "Río Negro", "Salta",
	"San Juan", "San Luis", "Santa Cruz", "Santa Fe", "Santiago del Estero",
	"Tierra del Fuego", "Tucumán",
}

type scrapedFee struct {
	paymentType string
	fee         string
	term        string
}

// feeGroup is one table on a Mercado Pago page and the provinces its
// heading names.
type feeGroup struct {
	provinces []string
	fees      []scrapedFee
}

type feeMapping struct {
	source          string // "point" or "qr"
	jsonConcept     string
	jsonTerm        string
	pagePaymentType string
	pageTerm        string
	parseAsRange    bool
	// Expected band for the scraped rate. For a range, the band applies to
	// both ends. A value outside it means the scraper read the wrong cell.
	min, max float64
}

// feeMappings are the rows stored for every province. The pages also
// publish débito at 2 días and crédito at 5 días; they are not stored
// (decided Dec 11, issue #92). La Rioja's Point débito at 2 días is 3,84 %,
// higher than its instant 3,09 % while every other group is lower at 2 días.
// It is published by Mercado Pago that way and is likely a typo on their
// page. Do not correct it: if that row is ever mapped, store it as
// published (TestLaRiojaDebitTwoDaysKeptAsPublished pins the parse).
var feeMappings = []feeMapping{
	{source: "point", jsonConcept: "Point - Débito", jsonTerm: "En el momento", pagePaymentType: "Tarjeta de débito", pageTerm: "Al instante", min: 1, max: 6},
	{source: "point", jsonConcept: "Point - Crédito", jsonTerm: "En el momento", pagePaymentType: "Tarjeta de crédito", pageTerm: "Al instante", min: 3, max: 10},
	{source: "point", jsonConcept: "Point - Crédito", jsonTerm: "10 días", pagePaymentType: "Tarjeta de crédito", pageTerm: "10 días", min: 2, max: 8},
	{source: "qr", jsonConcept: "QR", jsonTerm: "En el momento", parseAsRange: true, min: 0.3, max: 10},
}

// unescapeJS decodes the JS string escapes Mercado Pago embeds in a
// hydration script (\u003c, \n, \"). The fee tables are not in the DOM.
func unescapeJS(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] != '\\' || i+1 >= len(s) {
			b.WriteByte(s[i])
			continue
		}
		switch s[i+1] {
		case 'n':
			b.WriteByte('\n')
			i++
		case 'r':
			b.WriteByte('\r')
			i++
		case 't':
			b.WriteByte('\t')
			i++
		case '"', '\\', '/':
			b.WriteByte(s[i+1])
			i++
		case 'u':
			if i+5 < len(s) {
				if r, err := strconv.ParseUint(s[i+2:i+6], 16, 16); err == nil {
					b.WriteRune(rune(r))
					i += 5
					continue
				}
			}
			b.WriteByte(s[i])
		default:
			b.WriteByte(s[i])
		}
	}
	return b.String()
}

// feeHeader matches the first header cell of a fee table once its tags and
// quotes are real HTML: a backslash inside the tag means the quotes are
// still escaped and another pass is needed.
var feeHeader = regexp.MustCompile(`<th(?:\s[^>\\]*)?>\s*Si te pagan con\s*</th>`)

// decodeFeeHTML unescapes the page until its fee tables are real HTML.
// The tables are a JSON string inside a JS string, so tags and quotes are
// escaped more than once. It stops as soon as a fee table header appears,
// so a later pass cannot rewrite the table text. Another real <table> on
// the page does not stop it.
func decodeFeeHTML(pageHTML string) string {
	return decodeUntil(pageHTML, feeHeader)
}

func decodeUntil(pageHTML string, header *regexp.Regexp) string {
	decoded := pageHTML
	for pass := 0; pass < 4; pass++ {
		if header.MatchString(decoded) {
			break
		}
		if !strings.Contains(decoded, `\u003`) && !strings.Contains(decoded, `\"`) {
			break
		}
		next := unescapeJS(decoded)
		if next == decoded {
			break
		}
		decoded = next
	}
	return decoded
}

var (
	// The cuotas table has no <th>: its header row is bold <td> cells.
	cuotasHeader  = regexp.MustCompile(`<td(?:\s[^>\\]*)?>\s*<strong>\s*Cuotas(?:\s|&nbsp;)*</strong>`)
	cuotasNoIVARE = regexp.MustCompile(`(?i)Estos costos no incluyen IVA`)
	cuotasSinceRE = regexp.MustCompile(`(?i)Costos vigentes a partir del (\d{1,2} de \p{L}+ de \d{4})`)
	planZRE       = regexp.MustCompile(`(?i)Al activar las 3 cuotas sin inter[ée]s ofrec[ée]s Plan Z de Naranja X`)
)

// scrapeCuotas reads the cost of offering cuotas sin interés. It is one
// table for the whole country, charged on top of the "costo por cobro": the
// credit rate of the seller's province.
func scrapeCuotas(pageHTML string) (*common.Cuotas, error) {
	decoded := decodeUntil(feeRegion(pageHTML), cuotasHeader)
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(decoded))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}
	financing, err := common.CuotasTable(doc, "cuotas", "costo")
	if err != nil {
		return nil, err
	}
	plans, err := common.CuotasPlans(financing, []int{2, 3, 6, 9, 12}, 0)
	if err != nil {
		return nil, err
	}
	text := common.CleanText(doc.Text())
	if !cuotasNoIVARE.MatchString(text) {
		return nil, fmt.Errorf("note \"Estos costos no incluyen IVA\" not found")
	}
	since := cuotasSinceRE.FindStringSubmatch(text)
	if since == nil {
		return nil, fmt.Errorf("start date of the cuotas costs not found")
	}
	notes := []string{"Costos de cuotas vigentes desde el " + since[1] + "."}
	if planZRE.MatchString(text) {
		notes = append(notes, "Al activar 3 cuotas sin interés también ofrecés Plan Z de Naranja X.")
	}
	return &common.Cuotas{URL: cuotasURL, Notes: notes, Plans: plans}, nil
}

// feeRegion returns the body of the inline script that carries the fee
// tables. An HTML parser reads script content as raw text, so the tables
// must be cut out of the script before they are parsed. Search the raw page:
// there, "<script" and "</script>" can only be real tags, because the
// embedded HTML is escaped. A page whose tables are not in a script is
// returned unchanged.
func feeRegion(page string) string {
	// Look for an escaped table first: a real <table> elsewhere on the page
	// (navigation, cookie banner) is not the fee section.
	table := firstIndex(page, `\u003Ctable`, `\u003ctable`)
	if table < 0 {
		return page
	}
	open := strings.LastIndex(page[:table], "<script")
	if open < 0 {
		return page
	}
	tagEnd := strings.Index(page[open:table], ">")
	if tagEnd < 0 {
		return page
	}
	start := open + tagEnd + 1
	if strings.Contains(page[start:table], "</script>") {
		return page
	}
	end := strings.Index(page[start:], "</script>")
	if end < 0 {
		return page[start:]
	}
	return page[start : start+end]
}

// firstIndex returns the lowest index of any of subs in s, or -1.
func firstIndex(s string, subs ...string) int {
	first := -1
	for _, sub := range subs {
		if i := strings.Index(s, sub); i >= 0 && (first < 0 || i < first) {
			first = i
		}
	}
	return first
}

// parseGroups returns every fee table on the page with the provinces named
// in the heading right before it ("Catamarca | Formosa | Mendoza:"). The
// HTML ids are not used: they do not match the visible lists.
func parseGroups(pageHTML string) ([]feeGroup, error) {
	decoded := decodeFeeHTML(feeRegion(pageHTML))
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(decoded))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}
	var groups []feeGroup
	var parseErr error
	doc.Find("table").EachWithBreak(func(i int, table *goquery.Selection) bool {
		heading := table.Prev()
		if !heading.Is("p") {
			parseErr = fmt.Errorf("table %d has no province heading right before it", i+1)
			return false
		}
		provinces := splitProvinces(heading.Text())
		if len(provinces) == 0 {
			parseErr = fmt.Errorf("table %d heading %q names no province", i+1, common.CleanText(heading.Text()))
			return false
		}
		fees := scrapeTable(table)
		if len(fees) == 0 {
			parseErr = fmt.Errorf("table %d (%s) has no rates", i+1, strings.Join(provinces, ", "))
			return false
		}
		groups = append(groups, feeGroup{provinces: provinces, fees: fees})
		return true
	})
	if parseErr != nil {
		return nil, parseErr
	}
	if len(groups) == 0 {
		return nil, fmt.Errorf("no fee tables found")
	}
	return groups, nil
}

func splitProvinces(heading string) []string {
	text := strings.TrimSuffix(common.CleanText(heading), ":")
	var out []string
	for _, part := range strings.Split(text, "|") {
		name := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(part), ":"))
		if name != "" {
			out = append(out, name)
		}
	}
	return out
}

// scrapeTable reads rows of "payment type | rate | term". A payment type
// cell spans several rows, so 2-cell rows reuse the last type.
func scrapeTable(table *goquery.Selection) []scrapedFee {
	var fees []scrapedFee
	var currentPaymentType string
	table.Find("tbody tr").Each(func(_ int, row *goquery.Selection) {
		cells := row.Find("td")
		var fee, term string
		switch cells.Length() {
		case 3:
			currentPaymentType = common.CleanText(cells.Eq(0).Text())
			fee = common.CleanText(cells.Eq(1).Text())
			term = common.CleanText(cells.Eq(2).Text())
		case 2:
			fee = common.CleanText(cells.Eq(0).Text())
			term = common.CleanText(cells.Eq(1).Text())
		default:
			return
		}
		if currentPaymentType != "" && strings.Contains(fee, "%") {
			fees = append(fees, scrapedFee{paymentType: currentPaymentType, fee: fee, term: term})
		}
	})
	return fees
}

// byProvince checks that every jurisdiction appears exactly once on the
// page and returns each one's table.
func byProvince(page string, groups []feeGroup) (map[string][]scrapedFee, error) {
	known := map[string]bool{}
	for _, j := range jurisdictions {
		known[j] = true
	}
	out := map[string][]scrapedFee{}
	var problems []string
	for _, g := range groups {
		for _, p := range g.provinces {
			if !known[p] {
				problems = append(problems, fmt.Sprintf("unknown jurisdiction %q", p))
				continue
			}
			if _, dup := out[p]; dup {
				problems = append(problems, fmt.Sprintf("%q appears more than once", p))
				continue
			}
			out[p] = g.fees
		}
	}
	for _, j := range jurisdictions {
		if _, ok := out[j]; !ok {
			problems = append(problems, fmt.Sprintf("%q is missing", j))
		}
	}
	if len(problems) > 0 {
		sort.Strings(problems)
		return nil, fmt.Errorf("%s page: %s", page, strings.Join(problems, "; "))
	}
	return out, nil
}

func findScrapedFee(fees []scrapedFee, paymentType, term string) string {
	for _, f := range fees {
		if strings.Contains(f.paymentType, paymentType) && f.term == term {
			rate := f.fee + " + IVA"
			return common.NormalizeDecimalSeparator(rate)
		}
	}
	return ""
}

var pctRE = regexp.MustCompile(`(\d+[,.]?\d*)\s*%`)

// constructQRFeeRange is the lowest to the highest rate in a QR table,
// "según medio" (the customer's payment method sets the rate).
func constructQRFeeRange(fees []scrapedFee) string {
	type feeVal struct {
		value float64
		text  string
	}
	var values []feeVal
	for _, f := range fees {
		// Stored as "En el momento": rows paid out later (débito at 2 días,
		// crédito at 10 días) are not part of the instant range.
		if f.term != "Al instante" {
			continue
		}
		m := pctRE.FindStringSubmatch(f.fee)
		if m == nil {
			continue
		}
		v, err := strconv.ParseFloat(common.NormalizeDecimalSeparator(m[1]), 64)
		if err != nil {
			continue
		}
		values = append(values, feeVal{v, f.fee})
	}
	if len(values) == 0 {
		return ""
	}
	minFee, maxFee := values[0], values[0]
	for _, v := range values[1:] {
		if v.value < minFee.value {
			minFee = v
		}
		if v.value > maxFee.value {
			maxFee = v
		}
	}
	var result string
	if math.Abs(minFee.value-maxFee.value) < 0.001 {
		result = minFee.text + " + IVA"
	} else {
		result = minFee.text + " - " + maxFee.text + " + IVA (según medio)"
	}
	return common.NormalizeDecimalSeparator(result)
}

func rateForMapping(m feeMapping, point, qr []scrapedFee) string {
	if m.source == "qr" {
		if m.parseAsRange {
			return constructQRFeeRange(qr)
		}
		return findScrapedFee(qr, m.pagePaymentType, m.pageTerm)
	}
	if m.parseAsRange {
		return constructQRFeeRange(point)
	}
	return findScrapedFee(point, m.pagePaymentType, m.pageTerm)
}

// checkRateRange rejects a rate (or both ends of a range) outside the
// mapping's band.
func checkRateRange(name string, m feeMapping, rate string) error {
	ends := pctRE.FindAllStringSubmatch(rate, -1)
	if len(ends) == 0 {
		return fmt.Errorf("%s: no percentage in %q", name, rate)
	}
	for _, end := range ends {
		v, err := strconv.ParseFloat(end[1], 64)
		if err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		if err := common.CheckRange(name, v, m.min, m.max); err != nil {
			return err
		}
	}
	return nil
}

// provinceRates builds the stored rows for every jurisdiction from both
// pages. Any missing or out-of-band rate is an error.
func provinceRates(point, qr map[string][]scrapedFee) (map[string][]common.Fee, error) {
	out := map[string][]common.Fee{}
	for _, province := range jurisdictions {
		var rows []common.Fee
		for _, m := range feeMappings {
			rate := rateForMapping(m, point[province], qr[province])
			label := fmt.Sprintf("%s %q (%s)", province, m.jsonConcept, m.jsonTerm)
			if rate == "" {
				return nil, fmt.Errorf("no scraped rate for %s. Mercado Pago was not marked verified. Fix the mapping or the page; do not keep the old rate and refresh lastUpdated", label)
			}
			if err := checkRateRange(label, m, rate); err != nil {
				return nil, fmt.Errorf("%w. Mercado Pago was not marked verified", err)
			}
			rows = append(rows, common.Fee{Concept: m.jsonConcept, Term: m.jsonTerm, Rate: rate})
		}
		out[province] = rows
	}
	return out, nil
}

// applyProvinceRates writes the default province's rows into the top-level
// fees and replaces ratesByProvince. A missing row is an error and leaves
// the entity unchanged, including lastUpdated.
func applyProvinceRates(entity *common.Entity, rates map[string][]common.Fee) (bool, error) {
	base, ok := rates[defaultProvince]
	if !ok {
		return false, fmt.Errorf("no %s rates. Mercado Pago was not marked verified", defaultProvince)
	}
	for _, j := range jurisdictions {
		if len(rates[j]) != len(feeMappings) {
			return false, fmt.Errorf("%s has %d rows, want %d. Mercado Pago was not marked verified", j, len(rates[j]), len(feeMappings))
		}
	}
	targets := make([]*common.Fee, len(base))
	for i, row := range base {
		fee := common.FindFee(entity.Fees, row.Concept, row.Term)
		if fee == nil {
			return false, fmt.Errorf("data.json has no fee %q (%s). Mercado Pago was not marked verified", row.Concept, row.Term)
		}
		targets[i] = fee
	}

	updated := false
	for i, row := range base {
		if common.UpdateFee(targets[i], row.Rate) {
			updated = true
		}
	}
	if !sameProvinceRates(entity.RatesByProvince, rates) {
		updated = true
		for _, j := range jurisdictions {
			before := entity.RatesByProvince[j]
			for i, row := range rates[j] {
				if i >= len(before) || before[i] != row {
					fmt.Printf("  %s: '%s' (%s) -> '%s'\n", j, row.Concept, row.Term, row.Rate)
				}
			}
		}
	}
	entity.RatesByProvince = rates
	return updated, nil
}

func sameProvinceRates(a, b map[string][]common.Fee) bool {
	if len(a) != len(b) {
		return false
	}
	for k, rows := range a {
		other, ok := b[k]
		if !ok || len(other) != len(rows) {
			return false
		}
		for i := range rows {
			if rows[i] != other[i] {
				return false
			}
		}
	}
	return true
}

// scrapePages parses both pages into stored rows per jurisdiction.
func scrapePages(pointHTML, qrHTML string) (map[string][]common.Fee, error) {
	pointGroups, err := parseGroups(pointHTML)
	if err != nil {
		return nil, fmt.Errorf("Point page: %w", err)
	}
	qrGroups, err := parseGroups(qrHTML)
	if err != nil {
		return nil, fmt.Errorf("QR page: %w", err)
	}
	point, err := byProvince("Point", pointGroups)
	if err != nil {
		return nil, err
	}
	qr, err := byProvince("QR", qrGroups)
	if err != nil {
		return nil, err
	}
	for _, list := range [][]feeGroup{pointGroups, qrGroups} {
		for _, g := range list {
			fmt.Printf("   %s\n", strings.Join(g.provinces, " | "))
			for _, f := range g.fees {
				fmt.Printf("     - %s | %s | %s\n", f.paymentType, f.fee, f.term)
			}
		}
	}
	return provinceRates(point, qr)
}

func main() {
	fmt.Println("Starting Mercado Pago fee update...")
	fmt.Println(strings.Repeat("=", 70))

	fmt.Printf("\n1. Fetching Point fees from: %s\n", pointFeeURL)
	pointHTML, err := common.FetchPage(pointFeeURL)
	if err != nil {
		fmt.Printf("\nERROR: Point: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("\n2. Fetching QR fees from: %s\n", qrFeeURL)
	qrHTML, err := common.FetchPage(qrFeeURL)
	if err != nil {
		fmt.Printf("\nERROR: QR: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("\n   Fetching cuotas from: %s\n", cuotasURL)
	cuotasHTML, err := common.FetchPage(cuotasURL)
	if err != nil {
		fmt.Printf("\nERROR: cuotas: %v\n", err)
		os.Exit(1)
	}
	cuotas, err := scrapeCuotas(cuotasHTML)
	if err != nil {
		fmt.Printf("\nERROR: cuotas: %v. Mercado Pago was not marked verified\n", err)
		os.Exit(1)
	}

	fmt.Println("\n3. Reading every province group")
	rates, err := scrapePages(pointHTML, qrHTML)
	if err != nil {
		fmt.Printf("\nERROR: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("\n4. Updating %s...\n", common.DataFile)
	fmt.Println(strings.Repeat("-", 70))

	data, err := common.LoadData()
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	mp := common.FindEntityByID(data, mpID)
	if mp == nil {
		fmt.Printf("ERROR: Entity '%s' not found in %s\n", mpID, common.DataFile)
		os.Exit(1)
	}

	updated, err := applyProvinceRates(mp, rates)
	if err != nil {
		fmt.Printf("\nERROR: %v\n", err)
		os.Exit(1)
	}

	if common.SetCuotas(mp, cuotas) {
		updated = true
	}

	mp.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	fmt.Printf("  Updated lastUpdated timestamp: %s\n", mp.LastUpdated)

	fmt.Println(strings.Repeat("-", 70))

	if err := common.SaveData(data); err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	if updated {
		fmt.Printf("\n%s has been successfully updated with new fee data.\n", common.DataFile)
	} else {
		fmt.Printf("\nNo fee changes detected, but lastUpdated timestamp refreshed.\n")
	}

	fmt.Println("\n" + strings.Repeat("=", 70))
	fmt.Println("Script finished successfully.")
}
