package main

import (
	"strings"
	"testing"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

func paywayEntityFixture() *common.Entity {
	return &common.Entity{
		ID:          bnaID,
		LastUpdated: "2026-02-14T12:00:00Z",
		Fees: []common.Fee{
			{Concept: "Débito (Terminal/QR)", Term: "1 día hábil", Rate: "0.8% + IVA"},
			{Concept: "Crédito (Terminal/QR)", Term: "8 días hábiles (micro/pequeña)", Rate: "1.8% + IVA"},
			{Concept: "QR (Transferencias)", Term: "Inmediato", Rate: "0.8% + IVA"},
		},
	}
}

func TestMissingMappedFeeDoesNotUpdateRates(t *testing.T) {
	entity := paywayEntityFixture()
	before := entity.LastUpdated
	rates := make([]string, len(entity.Fees))
	for i, f := range entity.Fees {
		rates[i] = f.Rate
	}

	_, err := applyScrapedRates(entity, paywayRates{})
	if err == nil {
		t.Fatal("expected error when scraped rates are empty")
	}
	if !strings.Contains(err.Error(), "not marked verified") && !strings.Contains(err.Error(), "empty scraped") {
		t.Fatalf("unexpected error: %v", err)
	}
	if entity.LastUpdated != before {
		t.Fatalf("lastUpdated changed without a successful scrape")
	}
	for i, f := range entity.Fees {
		if f.Rate != rates[i] {
			t.Fatalf("rate changed from %q to %q on failure", rates[i], f.Rate)
		}
	}
}

func TestApplyWritesNotes(t *testing.T) {
	entity := paywayEntityFixture()
	scraped := paywayRates{debitVisa: 1.4, debitMC: 1.6, credit: 2, qr: 0.8, amex: 2.8, monotributoSeen: true, creditTerms: []string{"5", "8", "10", "18"}}
	if _, err := applyScrapedRates(entity, scraped); err != nil {
		t.Fatal(err)
	}
	if len(entity.Notes) != 3 || !strings.Contains(entity.Notes[0], "American Express: hasta 2,8\u00a0%") {
		t.Fatalf("notes not written: %q", entity.Notes)
	}
	if !entity.RatesAreMaximum {
		t.Fatal("ratesAreMaximum not set from the Arancel Máximo scrape")
	}
}

func TestUnscrapedConditionsAreNotWritten(t *testing.T) {
	full := paywayRates{debitVisa: 1.4, debitMC: 1.6, credit: 2, qr: 0.8, amex: 2.8, monotributoSeen: true, creditTerms: []string{"5", "8", "10", "18"}}
	noFootnote := full
	noFootnote.monotributoSeen = false
	noTerms := full
	noTerms.creditTerms = nil
	for name, r := range map[string]paywayRates{"footnote": noFootnote, "terms": noTerms} {
		entity := paywayEntityFixture()
		if _, err := applyScrapedRates(entity, r); err == nil {
			t.Errorf("%s: expected an error", name)
		}
		if entity.Notes != nil {
			t.Errorf("%s: notes written for an unscraped condition: %q", name, entity.Notes)
		}
	}
}
