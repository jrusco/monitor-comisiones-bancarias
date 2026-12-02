// BNA Fee Updater
//
// Banco Nación's acquiring rates are the BCRA caps (0.8% debit, 1.8% credit).
// The old Fiserv tariff site (aranceles.fiservargentina.com and
// m-aranceles.fiservargentina.com) returns HTTP 404, and fiserv.com.ar sits
// behind a bot wall. The scraper tries those hosts first, then the BCRA note
// that states the legal caps. It does not invent a rate when every source fails.
package main

import (
	"fmt"
	"math"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const bnaID = "bna"

const (
	fiservFeeURL = "https://aranceles.fiservargentina.com/"
	fiservAltURL = "https://m-aranceles.fiservargentina.com/"
	bcraFeeURL   = "https://www.bcra.gob.ar/noticias/sobre-la-reduccion-de-plazos-para-la-liquidacion-de-ventas-con-tarjeta-de-credito/"
)

type scrapedFee struct {
	paymentType string
	fee         string
	term        string
}

type feeMapping struct {
	jsonConcept     string
	jsonTerm        string
	pagePaymentType string
	staticRate      string
}

var feeMappings = []feeMapping{
	{jsonConcept: "Débito", jsonTerm: "24 hs", pagePaymentType: "Débito"},
	{jsonConcept: "Crédito", jsonTerm: "8-10 días hábiles", pagePaymentType: "Crédito"},
	{jsonConcept: "Mantenimiento Terminal", jsonTerm: "Mensual", staticRate: "Bonificado o Variable"},
}

func scrapeFiservFees(htmlContent string) []scrapedFee {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlContent))
	if err != nil {
		return nil
	}

	text := doc.Text()
	percentRe := regexp.MustCompile(`(\d+[,.]?\d*)\s*%`)
	percentMatches := percentRe.FindAllStringSubmatchIndex(text, -1)

	if len(percentMatches) == 0 {
		return nil
	}

	// Find positions of Débito and Crédito labels
	debitoRe := regexp.MustCompile(`(?i)[Dd](?:Ã©|é)bito|[Dd]ebito`)
	creditoRe := regexp.MustCompile(`(?i)[Cc](?:rÃ©|ré)dito|[Cc]redito`)

	debitoPos := debitoRe.FindStringIndex(text)
	creditoPos := creditoRe.FindStringIndex(text)

	var fees []scrapedFee

	// Find percentage closest to Débito (< 1.0%)
	if debitoPos != nil {
		bestDist := math.MaxFloat64
		bestFee := ""
		for _, m := range percentMatches {
			dist := math.Abs(float64(m[0] - debitoPos[0]))
			if dist < 300 && dist < bestDist {
				numStr := strings.ReplaceAll(text[m[2]:m[3]], ",", ".")
				var v float64
				fmt.Sscanf(numStr, "%f", &v)
				if v < 1.0 {
					bestFee = text[m[2]:m[3]]
					bestDist = dist
				}
			}
		}
		if bestFee != "" {
			fees = append(fees, scrapedFee{paymentType: "Débito", fee: bestFee + "%", term: "24 horas hábiles"})
		}
	}

	// Find percentage closest to Crédito (> 1.0%)
	if creditoPos != nil {
		bestDist := math.MaxFloat64
		bestFee := ""
		for _, m := range percentMatches {
			dist := math.Abs(float64(m[0] - creditoPos[0]))
			if dist < 300 && dist < bestDist {
				numStr := strings.ReplaceAll(text[m[2]:m[3]], ",", ".")
				var v float64
				fmt.Sscanf(numStr, "%f", &v)
				if v > 1.0 {
					bestFee = text[m[2]:m[3]]
					bestDist = dist
				}
			}
		}
		if bestFee != "" {
			fees = append(fees, scrapedFee{paymentType: "Crédito", fee: bestFee + "%", term: "8-10 días hábiles"})
		}
	}

	return fees
}

func scrapeBCRACaps(htmlContent string) []scrapedFee {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlContent))
	if err != nil {
		return nil
	}
	text := strings.Join(strings.Fields(doc.Text()), " ")

	var fees []scrapedFee
	debitoRe := regexp.MustCompile(`(?i)d[ée]bito[^%]{0,40}(\d+[,.]\d+)\s*%`)
	creditoRe := regexp.MustCompile(`(?i)cr[ée]dito[^%]{0,80}(\d+[,.]\d+)\s*%`)
	if m := debitoRe.FindStringSubmatch(text); m != nil {
		fees = append(fees, scrapedFee{paymentType: "Débito", fee: m[1] + "%", term: "24 horas hábiles"})
	}
	if m := creditoRe.FindStringSubmatch(text); m != nil {
		fees = append(fees, scrapedFee{paymentType: "Crédito", fee: m[1] + "%", term: "8-10 días hábiles"})
	}
	return fees
}

func findScrapedFeeByType(fees []scrapedFee, paymentType string) string {
	pt := strings.ToLower(paymentType)
	for _, f := range fees {
		if strings.Contains(strings.ToLower(f.paymentType), pt) {
			return common.NormalizeDecimalSeparator(f.fee + " + IVA")
		}
	}
	return ""
}

func main() {
	fmt.Println(strings.Repeat("=", 70))
	fmt.Println("BNA Fee Updater")
	fmt.Println(strings.Repeat("=", 70))
	fmt.Println()

	// Load data
	fmt.Printf("1. Loading %s...\n", common.DataFile)
	data, err := common.LoadData()
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("   Successfully loaded %s\n\n", common.DataFile)

	// Fetch a source that actually publishes both rates. The Fiserv hosts are
	// tried first so a restored tariff page wins over the BCRA legal-cap note.
	type source struct {
		name string
		url  string
		kind string
	}
	sources := []source{
		{"Fiserv aranceles", fiservFeeURL, "fiserv"},
		{"Fiserv aranceles (móvil)", fiservAltURL, "fiserv"},
		{"BCRA tope legal", bcraFeeURL, "bcra"},
	}

	var scraped []scrapedFee
	var used source
	fmt.Println("2. Fetching a page that publishes the debit and credit caps...")
	for _, src := range sources {
		fmt.Printf("   Trying %s: %s\n", src.name, src.url)
		html, fetchErr := common.FetchPage(src.url)
		if fetchErr != nil {
			fmt.Printf("   ERROR: %v\n", fetchErr)
			continue
		}
		var parsed []scrapedFee
		if src.kind == "bcra" {
			parsed = scrapeBCRACaps(html)
		} else {
			parsed = scrapeFiservFees(html)
		}
		if len(parsed) < 2 {
			fmt.Printf("   ERROR: %s did not include both Débito and Crédito rates\n", src.name)
			continue
		}
		scraped = parsed
		used = src
		fmt.Printf("   Using %s\n", src.name)
		break
	}
	if len(scraped) == 0 {
		fmt.Println("ERROR: Could not extract Débito and Crédito rates from any source. No changes were made.")
		os.Exit(1)
	}
	fmt.Printf("   Scraped %d fee entries from %s:\n", len(scraped), used.name)
	for _, f := range scraped {
		fmt.Printf("      - %s: %s (Settlement: %s)\n", f.paymentType, f.fee, f.term)
	}
	fmt.Println()

	// Update data.json
	fmt.Printf("3. Updating %s with scraped values...\n", common.DataFile)
	fmt.Println(strings.Repeat("-", 70))

	entity := common.FindEntityByID(data, bnaID)
	if entity == nil {
		fmt.Printf("ERROR: Entity '%s' not found in %s\n", bnaID, common.DataFile)
		os.Exit(1)
	}

	updated := false
	for _, m := range feeMappings {
		var newRate string

		if m.staticRate != "" {
			newRate = m.staticRate
			fmt.Printf("  Using static rate for %s: %s\n", m.jsonConcept, newRate)
		} else {
			newRate = findScrapedFeeByType(scraped, m.pagePaymentType)
			if newRate == "" {
				fmt.Printf("ERROR: Could not find %s rate from %s. No changes were made.\n", m.jsonConcept, used.name)
				os.Exit(1)
			}

			valRe := regexp.MustCompile(`(\d+\.?\d*)`)
			if vm := valRe.FindStringSubmatch(newRate); vm != nil {
				var v float64
				fmt.Sscanf(vm[1], "%f", &v)
				outOfRange := (m.jsonConcept == "Débito" && (v < 0.5 || v > 1.1)) ||
					(m.jsonConcept == "Crédito" && (v < 1.5 || v > 2.1))
				if outOfRange {
					fmt.Printf("ERROR: %s rate %.2f%% is outside the regulated range. No changes were made.\n", m.jsonConcept, v)
					os.Exit(1)
				}
			}
		}

		fee := common.FindFee(entity.Fees, m.jsonConcept, m.jsonTerm)
		if fee == nil {
			fmt.Printf("ERROR: Fee entry not found for '%s' (%s) in data.json. No changes were made.\n", m.jsonConcept, m.jsonTerm)
			os.Exit(1)
		}

		if common.UpdateFee(fee, newRate) {
			updated = true
		}
	}

	if entity.FeeURL != used.url {
		fmt.Printf("  Updating feeUrl: '%s' -> '%s'\n", entity.FeeURL, used.url)
		entity.FeeURL = used.url
		updated = true
	}

	fmt.Println(strings.Repeat("-", 70))
	fmt.Println()

	// Update lastUpdated timestamp (even if fees unchanged - shows "last verified")
	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	fmt.Printf("  Updated lastUpdated timestamp: %s\n", entity.LastUpdated)

	if err := common.SaveData(data); err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	if updated {
		fmt.Printf("\n%s has been successfully updated with new fee data.\n", common.DataFile)
	} else {
		fmt.Printf("\nNo fee changes detected, but lastUpdated timestamp refreshed.\n")
	}

	fmt.Println()
	fmt.Println(strings.Repeat("=", 70))
	fmt.Println("Script finished successfully.")
}
