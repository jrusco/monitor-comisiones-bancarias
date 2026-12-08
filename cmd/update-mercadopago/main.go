// Mercado Pago Fee Updater
//
// Scrapes the official Mercado Pago fees pages for Buenos Aires province
// and updates the corresponding entries in data.json.
//
// Sources:
//   - Point fees: https://www.mercadopago.com.ar/ayuda/2779
//   - QR fees: https://www.mercadopago.com.ar/ayuda/3605
package main

import (
	"fmt"
	"math"
	"os"
	"regexp"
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
)

type scrapedFee struct {
	paymentType string
	fee         string
	term        string
}

type feeMapping struct {
	source          string // "point" or "qr"
	jsonConcept     string
	jsonTerm        string
	pagePaymentType string
	pageTerm        string
	parseAsRange    bool
}

var feeMappings = []feeMapping{
	{source: "point", jsonConcept: "Point - Débito", jsonTerm: "En el momento", pagePaymentType: "Tarjeta de débito", pageTerm: "Al instante"},
	{source: "point", jsonConcept: "Point - Crédito", jsonTerm: "En el momento", pagePaymentType: "Tarjeta de crédito", pageTerm: "Al instante"},
	{source: "point", jsonConcept: "Point - Crédito", jsonTerm: "10 días", pagePaymentType: "Tarjeta de crédito", pageTerm: "10 días"},
	{source: "qr", jsonConcept: "QR", jsonTerm: "En el momento", parseAsRange: true},
}

// unescapeJS decodes the JS string escapes Mercado Pago embeds in a
// hydration script (\u003C, \n, \"). The fee tables are not in the DOM.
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

// buenosAiresTable returns the fee table under the Buenos Aires heading.
// Point uses id grupo-ba-ch-er-tu; QR uses id ba-ch-er-tu. Other provinces
// on the same page have different rates and must not be mixed in.
func buenosAiresTable(pageHTML string) (string, error) {
	// The fee table is a JSON string inside a JS string, so tags and quotes
	// are escaped more than once. Unescape until the Buenos Aires id is real
	// HTML, and stop there so a later pass cannot rewrite the table.
	decoded := pageHTML
	for pass := 0; pass < 4; pass++ {
		if strings.Contains(decoded, `id="grupo-ba-ch-er-tu"`) || strings.Contains(decoded, `id="ba-ch-er-tu"`) {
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
	anchors := []string{
		`id="grupo-ba-ch-er-tu"`,
		`id="ba-ch-er-tu"`,
	}
	idx := -1
	for _, anchor := range anchors {
		if i := strings.Index(decoded, anchor); i >= 0 {
			idx = i
			break
		}
	}
	if idx < 0 {
		return "", fmt.Errorf("Buenos Aires fee section not found")
	}
	rel := strings.Index(decoded[idx:], "<table")
	if rel < 0 {
		return "", fmt.Errorf("no table after the Buenos Aires heading")
	}
	start := idx + rel
	relEnd := strings.Index(decoded[start:], "</table>")
	if relEnd < 0 {
		return "", fmt.Errorf("unterminated Buenos Aires fee table")
	}
	return decoded[start : start+relEnd+len("</table>")], nil
}

func scrapeFeesFromPage(htmlContent string) []scrapedFee {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlContent))
	if err != nil {
		fmt.Println("WARN: Could not parse HTML")
		return nil
	}

	var table *goquery.Selection
	tableDiv := doc.Find("div#tabla1")
	if tableDiv.Length() > 0 {
		table = tableDiv.Find("table")
		if table.Length() == 0 {
			fmt.Println("WARN: Found the table div but no table inside")
			return nil
		}
	} else {
		table = doc.Find("table").First()
		if table.Length() == 0 {
			fmt.Println("WARN: Could not find a fees table")
			return nil
		}
	}

	var fees []scrapedFee
	var currentPaymentType string

	table.Find("tbody tr").Each(func(_ int, row *goquery.Selection) {
		cells := row.Find("td")
		var fee, term string

		switch cells.Length() {
		case 3:
			currentPaymentType = strings.TrimSpace(cells.Eq(0).Text())
			fee = strings.TrimSpace(cells.Eq(1).Text())
			term = strings.TrimSpace(cells.Eq(2).Text())
		case 2:
			fee = strings.TrimSpace(cells.Eq(0).Text())
			term = strings.TrimSpace(cells.Eq(1).Text())
		default:
			return
		}

		if currentPaymentType != "" && strings.Contains(fee, "%") {
			fees = append(fees, scrapedFee{
				paymentType: currentPaymentType,
				fee:         fee,
				term:        term,
			})
		}
	})

	return fees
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

func constructQRFeeRange(fees []scrapedFee) string {
	if len(fees) == 0 {
		return ""
	}

	re := regexp.MustCompile(`(\d+[,.]?\d*)\s*%`)
	type feeVal struct {
		value float64
		text  string
	}
	var values []feeVal

	for _, f := range fees {
		m := re.FindStringSubmatch(f.fee)
		if m != nil {
			numStr := common.NormalizeDecimalSeparator(m[1])
			var v float64
			fmt.Sscanf(numStr, "%f", &v)
			values = append(values, feeVal{v, f.fee})
		}
	}

	if len(values) == 0 {
		return ""
	}

	minFee := values[0]
	maxFee := values[0]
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

// fetchAndScrapeFees fetches a page and extracts fee data from it.
// Returns the scraped fees and any fetch error.
func fetchAndScrapeFees(name, url string) ([]scrapedFee, error) {
	html, err := common.FetchPage(url)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch %s URL: %w", name, err)
	}

	tableHTML, tableErr := buenosAiresTable(html)
	var fees []scrapedFee
	if tableErr == nil {
		fees = scrapeFeesFromPage(tableHTML)
	} else {
		fmt.Printf("WARNING: %s: %v. Trying the legacy #tabla1 markup.\n", name, tableErr)
		fees = scrapeFeesFromPage(html)
	}
	if len(fees) == 0 {
		if tableErr != nil {
			return nil, fmt.Errorf("could not extract any %s fees: %w", name, tableErr)
		}
		return nil, fmt.Errorf("could not extract any %s fees from the Buenos Aires table", name)
	}
	fmt.Printf("Successfully scraped %d %s fee entries\n", len(fees), name)
	for _, f := range fees {
		fmt.Printf("   - %s | %s | %s\n", f.paymentType, f.fee, f.term)
	}
	return fees, nil
}

// getRateForMapping looks up the rate for a fee mapping from scraped data.
func getRateForMapping(m feeMapping, pointFees, qrFees []scrapedFee) string {
	var scraped []scrapedFee
	if m.source == "qr" {
		scraped = qrFees
	} else {
		scraped = pointFees
	}

	if m.parseAsRange {
		return constructQRFeeRange(scraped)
	}
	return findScrapedFee(scraped, m.pagePaymentType, m.pageTerm)
}

// processFeeMapping processes a single fee mapping and returns whether an update occurred.
func processFeeMapping(m feeMapping, mp *common.Entity, pointFees, qrFees []scrapedFee) bool {
	newRate := getRateForMapping(m, pointFees, qrFees)
	if newRate == "" {
		if m.parseAsRange {
			fmt.Println("WARN: Could not construct QR fee range from scraped data. Skipping.")
		} else {
			fmt.Printf("WARN: Could not find a matching scraped fee for %s - %s. Skipping.\n", m.jsonConcept, m.jsonTerm)
		}
		return false
	}

	fee := common.FindFee(mp.Fees, m.jsonConcept, m.jsonTerm)
	if fee == nil {
		fmt.Printf("WARN: Could not find fee in data.json for '%s' (%s)\n", m.jsonConcept, m.jsonTerm)
		return false
	}

	return common.UpdateFee(fee, newRate)
}

// saveIfUpdated saves data.json if updates were made, otherwise reports no changes.
func saveIfUpdated(data []common.Entity, updated bool) error {
	if updated {
		if err := common.SaveData(data); err != nil {
			return err
		}
		fmt.Printf("\n%s has been successfully updated.\n", common.DataFile)
	} else {
		fmt.Printf("\nNo fee changes detected. %s remains unchanged.\n", common.DataFile)
	}
	return nil
}

func main() {
	fmt.Println("Starting Mercado Pago fee update...")
	fmt.Println(strings.Repeat("=", 70))

	// 1. Scrape Point fees
	fmt.Printf("\n1. Fetching Point fees from: %s\n", pointFeeURL)
	pointFees, err := fetchAndScrapeFees("Point", pointFeeURL)
	if err != nil {
		fmt.Printf("\nERROR: %v\n", err)
		os.Exit(1)
	}

	// 2. Scrape QR fees
	fmt.Printf("\n2. Fetching QR fees from: %s\n", qrFeeURL)
	qrFees, err := fetchAndScrapeFees("QR", qrFeeURL)
	if err != nil {
		fmt.Printf("\nERROR: %v\n", err)
		os.Exit(1)
	}

	if len(pointFees) == 0 && len(qrFees) == 0 {
		fmt.Println("\nERROR: Could not extract any fees from either page. No changes were made.")
		os.Exit(1)
	}

	// 3. Load and update data.json
	fmt.Printf("\n3. Updating %s...\n", common.DataFile)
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

	updated := false
	for _, m := range feeMappings {
		if processFeeMapping(m, mp, pointFees, qrFees) {
			updated = true
		}
	}

	// Update lastUpdated timestamp (even if fees unchanged - shows "last verified")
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
