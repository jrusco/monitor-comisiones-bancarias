package main

import (
	"strings"
	"testing"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

func mercadoPagoFixture() *common.Entity {
	return &common.Entity{
		ID:          mpID,
		LastUpdated: "2026-02-14T12:00:00Z",
		Fees: []common.Fee{
			{Concept: "Point - Débito", Term: "En el momento", Rate: "2.99% + IVA"},
			{Concept: "Point - Crédito", Term: "En el momento", Rate: "5.99% + IVA"},
			{Concept: "Point - Crédito", Term: "10 días", Rate: "4.19% + IVA"},
			{Concept: "QR", Term: "En el momento", Rate: "0.80% - 6.29% + IVA (según medio)"},
		},
	}
}

func TestMissingMappedRateDoesNotMarkVerified(t *testing.T) {
	entity := mercadoPagoFixture()
	before := entity.LastUpdated
	rates := make([]string, len(entity.Fees))
	for i, fee := range entity.Fees {
		rates[i] = fee.Rate
	}

	_, err := applyMappedFees(entity, nil, nil)
	if err == nil {
		t.Fatal("expected an error when a mapped fee is missing from the page")
	}
	if !strings.Contains(err.Error(), "not marked verified") {
		t.Fatalf("error should say the entity was not marked verified, got %v", err)
	}
	if entity.LastUpdated != before {
		t.Fatalf("lastUpdated changed from %s to %s. A missed row must not refresh the verification date.", before, entity.LastUpdated)
	}
	for i, fee := range entity.Fees {
		if fee.Rate != rates[i] {
			t.Fatalf("rate %q changed to %q even though a mapped fee was missing", rates[i], fee.Rate)
		}
	}
}
