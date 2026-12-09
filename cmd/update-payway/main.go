package main

import (
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const bnaID = "bna"

type feeWrite struct {
	concept string
	term    string
	rate    string
}

func applyScrapedRates(entity *common.Entity, scraped scrapedRates) (bool, error) {
	if err := scraped.validate(); err != nil {
		return false, fmt.Errorf("%v. Payway was not marked verified", err)
	}
	debit, credit, qr := ratesForJSON(scraped)
	rates := []feeWrite{
		{concept: "Débito (Terminal/QR)", term: "1 día hábil", rate: debit},
		{concept: "Crédito (Terminal/QR)", term: "8 días hábiles (micro/pequeña)", rate: credit},
		{concept: "QR (Transferencias)", term: "Inmediato", rate: qr},
	}

	updated := false
	for _, m := range rates {
		fee := common.FindFee(entity.Fees, m.concept, m.term)
		if fee == nil {
			return false, fmt.Errorf("data.json has no fee %q (%s). Payway was not marked verified", m.concept, m.term)
		}
		if m.rate == "" {
			return false, fmt.Errorf("empty scraped rate for %q (%s)", m.concept, m.term)
		}
		if common.UpdateFee(fee, m.rate) {
			updated = true
		}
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
	fmt.Println("   Successfully fetched page")

	fmt.Println("\n2. Parsing aranceles table...")
	scraped, err := scrapePaywayRates(html)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	debit, credit, qr := ratesForJSON(scraped)
	fmt.Printf("   Débito terminal: %s\n", debit)
	fmt.Printf("   Crédito terminal: %s\n", credit)
	fmt.Printf("   QR transferencias: %s\n", qr)

	fmt.Printf("\n3. Updating %s...\n", common.DataFile)
	fmt.Println(strings.Repeat("-", 70))

	data, err := common.LoadData()
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	entity := common.FindEntityByID(data, bnaID)
	if entity == nil {
		fmt.Printf("ERROR: Entity '%s' not found in %s\n", bnaID, common.DataFile)
		os.Exit(1)
	}

	updated, err := applyScrapedRates(entity, scraped)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	fmt.Printf("  Updated lastUpdated timestamp: %s\n", entity.LastUpdated)

	if err := common.SaveData(data); err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	fmt.Println(strings.Repeat("-", 70))
	if updated {
		fmt.Printf("\n%s has been successfully updated with Payway public rates.\n", common.DataFile)
	} else {
		fmt.Printf("\nNo fee changes detected, but lastUpdated timestamp refreshed.\n")
	}
	fmt.Println("\n" + strings.Repeat("=", 70))
	fmt.Println("Script finished successfully.")
}