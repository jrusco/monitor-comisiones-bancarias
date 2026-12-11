package main

import (
	"strings"
	"testing"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

func naranjaxFixture() *common.Entity {
	return &common.Entity{
		ID:          naranjaxID,
		LastUpdated: "2026-02-14T12:00:00Z",
		Fees: []common.Fee{
			{Concept: "Débito (Tap/QR)", Term: "Inmediata", Rate: "1.2% + IVA"},
			{Concept: "Crédito (Tap/QR)", Term: "Inmediata", Rate: "4.5% + IVA"},
			{Concept: "QR (Dinero en cuenta)", Term: "Inmediata", Rate: "0.8% + IVA"},
		},
	}
}

func TestMissingMappedFeeDoesNotMarkVerified(t *testing.T) {
	entity := naranjaxFixture()
	entity.Fees = entity.Fees[:2] // data.json row lacks QR (Dinero en cuenta)
	before := entity.LastUpdated
	beforeRates := make([]string, len(entity.Fees))
	for i, f := range entity.Fees {
		beforeRates[i] = f.Rate
	}

	scraped := rates{debit: 1.2, credit: 4.5, account: 0.8}
	_, err := common.ApplyFees(entity, scraped.values(), notes)
	if err == nil {
		t.Fatal("expected error when data.json lacks a mapped fee row")
	}
	if !strings.Contains(err.Error(), `no fee "QR (Dinero en cuenta)"`) {
		t.Fatalf("unexpected error: %v", err)
	}
	if entity.LastUpdated != before {
		t.Fatalf("lastUpdated changed from %s to %s without a successful scrape", before, entity.LastUpdated)
	}
	for i, f := range entity.Fees {
		if f.Rate != beforeRates[i] {
			t.Fatalf("rate changed from %q to %q on failure", beforeRates[i], f.Rate)
		}
	}
}