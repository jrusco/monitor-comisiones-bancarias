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

const ualaID = "uala"

const (
	readersURL = "https://www.ualabis.com.ar/lectores"
	posMiniURL = "https://www.ualabis.com.ar/pos-mini"
	linkURL    = "https://www.ualabis.com.ar/link-de-pago"
	cuotasURL  = "https://www.ualabis.com.ar/cft"
	// Kept so a restored legacy page can still be read. It 404s today.
	legacyURL = "https://mpos.ualabis.com.ar/productos/mpos/"
)

type ualaMapping struct {
	jsonConcept  string
	jsonTerm     string
	pageKeywords []string
}

var feeMappings = []ualaMapping{
	{jsonConcept: "mPOS - Débito", jsonTerm: "En el momento", pageKeywords: []string{"débito", "debito"}},
	{jsonConcept: "mPOS - Crédito", jsonTerm: "En el momento", pageKeywords: []string{"crédito", "credito"}},
	{jsonConcept: "Link de Pago", jsonTerm: "En el momento", pageKeywords: []string{"link", "pago"}},
}

var debitRatePatterns = []string{
	`(\d+[,.]\d+)\s*%[^.]{0,50}(?:con\s+)?(?:tarjeta\s+de\s+)?d[ée]bito`,
	`(?i)d[ée]bito\s*:?\s*(\d+[,.]\d+)\s*%`,
	`(?i)["']?d[ée]bito["']?\s*:\s*["']?(\d+[,.]\d+)\s*%?["']?`,
}

var creditRatePatterns = []string{
	`(\d+[,.]\d+)\s*%[^.]{0,50}(?:con\s+)?(?:tarjeta\s+de\s+)?cr[ée]dito`,
	`(?i)cr[ée]dito\s*:?\s*(\d+[,.]\d+)\s*%`,
	`(?i)cr[ée]dito\s+(?:en\s+(?:1|un)\s+pago|en\s+el\s+momento)[^.]{0,30}(\d+[,.]\d+)\s*%`,
	`(?i)["']?cr[ée]dito["']?\s*:\s*["']?(\d+[,.]\d+)\s*%?["']?`,
}

var linkRatePatterns = []string{
	`(?i)link\s+de\s+pago[^.]{0,30}(\d+[,.]\d+)\s*%`,
	`(?i)(?:pago\s+online|e-commerce|ecommerce)[^.]{0,30}(\d+[,.]\d+)\s*%`,
	`(?i)["']?link[_\s]?(?:de[_\s])?pago["']?\s*:\s*["']?(\d+[,.]\d+)\s*%?["']?`,
}

var linkPagePatterns = []string{
	`(?i)(\d+[,.]\d+)\s*%\s*\+\s*IVA\s+en\s+tarjetas`,
	`(?i)link\s+de\s+pago[^%]{0,120}(\d+[,.]\d+)\s*%`,
}

type scrapedFee struct {
	paymentType string
	fee         string
}

func scrapeLinkFee(htmlContent string) string {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlContent))
	if err != nil {
		return ""
	}
	text := strings.Join(strings.Fields(doc.Text()), " ")
	patterns := linkPagePatterns
	for _, pat := range patterns {
		if m := regexp.MustCompile(pat).FindStringSubmatch(text); m != nil {
			return normalizeFeeString(m[1])
		}
	}
	return ""
}

var cuotasCommissionRE = regexp.MustCompile(`(?i)al costo financiero se le suma la comisi[óo]n por venta \+ IVA`)

// scrapeCuotas reads the table of financing costs the seller absorbs. The
// page says the sale commission is added on top, which is how the calculator
// adds them up.
func scrapeCuotas(html string) (*common.Cuotas, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}
	financing, err := common.CuotasTable(doc, "plazo", "CFT absorbido por el vendedor")
	if err != nil {
		return nil, err
	}
	plans, err := common.CuotasPlans(financing, []int{2, 3, 6, 9, 12}, 0)
	if err != nil {
		return nil, err
	}
	if !cuotasCommissionRE.MatchString(common.CleanText(doc.Text())) {
		return nil, fmt.Errorf("sentence that adds the sale commission to the financing cost not found")
	}
	return &common.Cuotas{URL: cuotasURL, Plans: plans}, nil
}

func normalizeFeeString(s string) string {
	s = regexp.MustCompile(`(?i)^desde\s+`).ReplaceAllString(strings.TrimSpace(s), "")
	s = common.NormalizeDecimalSeparator(s)
	s = strings.ReplaceAll(s, "%", "")
	return strings.TrimSpace(s)
}

func scrapeFeesFromPage(htmlContent string) []scrapedFee {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlContent))
	if err != nil {
		return nil
	}

	fullText := doc.Text()
	scriptText := ""
	doc.Find("script").Each(func(_ int, s *goquery.Selection) {
		scriptText += " " + s.Text()
	})
	searchable := fullText + " " + scriptText

	var fees []scrapedFee

	debitPatterns := debitRatePatterns
	for i, pat := range debitPatterns {
		re := regexp.MustCompile("(?i)" + pat)
		if m := re.FindStringSubmatch(searchable); m != nil {
			fee := normalizeFeeString(m[1])
			fees = append(fees, scrapedFee{paymentType: "débito", fee: fee})
			fmt.Printf("  Found débito fee: %s%% (pattern %d)\n", fee, i+1)
			break
		}
	}

	creditPatterns := creditRatePatterns
	for i, pat := range creditPatterns {
		re := regexp.MustCompile("(?i)" + pat)
		if m := re.FindStringSubmatch(searchable); m != nil {
			fee := normalizeFeeString(m[1])
			fees = append(fees, scrapedFee{paymentType: "crédito", fee: fee})
			fmt.Printf("  Found crédito fee: %s%% (pattern %d)\n", fee, i+1)
			break
		}
	}

	linkPatterns := linkRatePatterns
	for i, pat := range linkPatterns {
		re := regexp.MustCompile(pat)
		if m := re.FindStringSubmatch(searchable); m != nil {
			fee := normalizeFeeString(m[1])
			fees = append(fees, scrapedFee{paymentType: "link", fee: fee})
			fmt.Printf("  Found link de pago fee: %s%% (pattern %d)\n", fee, i+1)
			break
		}
	}

	return fees
}

func mergeFees(dst, src []scrapedFee) []scrapedFee {
	for _, sf := range src {
		found := false
		for _, existing := range dst {
			if existing.paymentType == sf.paymentType {
				found = true
				break
			}
		}
		if !found {
			dst = append(dst, sf)
		}
	}
	return dst
}

func fetchFees(url string) ([]scrapedFee, error) {
	html, err := common.FetchPage(url)
	if err != nil {
		return nil, err
	}
	return scrapeFeesFromPage(html), nil
}

func main() {
	fmt.Println(strings.Repeat("=", 60))
	fmt.Println("Ualá Bis Fee Update Script")
	fmt.Println(strings.Repeat("=", 60))
	fmt.Println()

	var scraped []scrapedFee
	readerSource := ""
	for _, url := range []string{readersURL, posMiniURL, legacyURL} {
		fmt.Printf("Fetching reader fees from: %s\n", url)
		fees, err := fetchFees(url)
		if err != nil {
			fmt.Printf("  ERROR: %v\n", err)
			continue
		}
		scraped = mergeFees(scraped, fees)
		if readerSource == "" && len(fees) > 0 {
			readerSource = url
		}
		hasDebit, hasCredit := false, false
		for _, sf := range scraped {
			switch sf.paymentType {
			case "débito":
				hasDebit = true
			case "crédito":
				hasCredit = true
			}
		}
		if hasDebit && hasCredit {
			break
		}
	}

	fmt.Printf("\nFetching link de pago fees from: %s\n", linkURL)
	if linkHTML, err := common.FetchPage(linkURL); err != nil {
		fmt.Printf("  ERROR: %v\n", err)
	} else if linkFee := scrapeLinkFee(linkHTML); linkFee != "" {
		scraped = mergeFees(scraped, []scrapedFee{{paymentType: "link", fee: linkFee}})
		fmt.Printf("  Found link de pago fee: %s%%\n", linkFee)
	} else {
		fmt.Println("  ERROR: link de pago page did not include a rate")
	}

	fmt.Println()
	fmt.Println(strings.Repeat("-", 60))
	if len(scraped) > 0 {
		fmt.Printf("Scraping complete: %d fee(s) found\n", len(scraped))
		for _, f := range scraped {
			fmt.Printf("  - %s: %s%%\n", f.paymentType, f.fee)
		}
	} else {
		fmt.Println("ERROR: No fees scraped from Ualá Bis pages.")
	}
	fmt.Println(strings.Repeat("-", 60))
	fmt.Println()

	fmt.Printf("Fetching cuotas from: %s\n", cuotasURL)
	cuotasHTML, err := common.FetchPage(cuotasURL)
	if err != nil {
		fmt.Printf("ERROR: cuotas: %v. No changes were made.\n", err)
		os.Exit(1)
	}
	cuotas, err := scrapeCuotas(cuotasHTML)
	if err != nil {
		fmt.Printf("ERROR: cuotas: %v. No changes were made.\n", err)
		os.Exit(1)
	}

	data, err := common.LoadData()
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("Updating fees in data.json...")
	fmt.Println()

	entity := common.FindEntityByID(data, ualaID)
	if entity == nil {
		fmt.Printf("ERROR: Entity '%s' not found in %s\n", ualaID, common.DataFile)
		os.Exit(1)
	}

	updated := false
	scrapedCount := 0

	for _, m := range feeMappings {
		var newRate string

		for _, sf := range scraped {
			for _, kw := range m.pageKeywords {
				if strings.Contains(strings.ToLower(sf.paymentType), kw) {
					newRate = sf.fee + "% + IVA"
					scrapedCount++
					goto found
				}
			}
		}
		fmt.Printf("ERROR: Could not scrape '%s'. No changes were made.\n", m.jsonConcept)
		os.Exit(1)

	found:
		valRe := regexp.MustCompile(`(\d+\.?\d*)`)
		if vm := valRe.FindStringSubmatch(newRate); vm != nil {
			var v float64
			fmt.Sscanf(vm[1], "%f", &v)
			if v < 2.0 || v > 6.0 {
				fmt.Printf("ERROR: Rate %.1f%% for '%s' is outside 2-6%%. No changes were made.\n", v, m.jsonConcept)
				os.Exit(1)
			}
		}

		fee := common.FindFee(entity.Fees, m.jsonConcept, m.jsonTerm)
		if fee == nil {
			fmt.Printf("ERROR: Could not find fee in data.json for '%s' (%s). No changes were made.\n", m.jsonConcept, m.jsonTerm)
			os.Exit(1)
		}

		if common.UpdateFee(fee, newRate) {
			updated = true
		} else {
			fmt.Printf("  '%s' (%s): '%s' (source: scraped)\n", fee.Concept, fee.Term, fee.Rate)
		}
	}

	if common.SetCuotas(entity, cuotas) {
		updated = true
	}

	fmt.Printf("\nSummary: %d fee(s) scraped\n", scrapedCount)
	if readerSource != "" {
		fmt.Printf("Reader source: %s\n", readerSource)
	}

	newFeeURL := readersURL
	urlUpdated := false
	if entity.FeeURL != newFeeURL {
		fmt.Printf("Updating feeUrl: '%s' -> '%s'\n", entity.FeeURL, newFeeURL)
		entity.FeeURL = newFeeURL
		urlUpdated = true
	}

	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	fmt.Printf("\nUpdated lastUpdated timestamp: %s\n", entity.LastUpdated)

	fmt.Println()
	fmt.Println(strings.Repeat("=", 60))

	if err := common.SaveData(data); err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	if updated || urlUpdated {
		fmt.Println("data.json has been successfully updated with new fee data")
	} else {
		fmt.Println("No fee changes detected, but lastUpdated timestamp refreshed")
	}

	fmt.Println(strings.Repeat("=", 60))
	fmt.Println()
	fmt.Println("Update complete!")
}
