package main

import (
	"os"
	"strings"
	"testing"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

func fixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/aranceles.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeAranceles(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	want := rates{qr: 0.8, debitInstant: 1.53, debitAdvance: 1, debit: 1, creditInstant: 7.28, creditAdvance: 6.75, cred: 2, intlExtra: 0.7}
	if r != want {
		t.Fatalf("got %+v\nwant %+v", r, want)
	}
	if err := r.validate(); err != nil {
		t.Fatal(err)
	}
}

func TestApplySetsMaximumFlagAndNotes(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	e := &common.Entity{ID: getnetID}
	for _, v := range r.values() {
		e.Fees = append(e.Fees, common.Fee{Concept: v.Concept, Term: v.Term, Rate: "old"})
	}
	if _, err := apply(e, r); err != nil {
		t.Fatal(err)
	}
	if !e.RatesAreMaximum {
		t.Error("Getnet publishes ceilings; ratesAreMaximum must be set")
	}
	if e.Fees[0].Rate != "1% + IVA" || e.Fees[3].Rate != "7.28% + IVA" {
		t.Errorf("fees %+v", e.Fees)
	}
	if !strings.Contains(strings.Join(e.Notes, " "), "6,75 % + IVA en crédito") {
		t.Errorf("notes %q", e.Notes)
	}
}

func TestChangedStandardTermFails(t *testing.T) {
	page := strings.Replace(fixture(t), "(8 días hábiles)", "(10 días hábiles)", 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "8 días hábiles") {
		t.Fatalf("a new credit term must fail until data.json is updated, got %v", err)
	}
}

func TestReorderedColumnsFail(t *testing.T) {
	page := strings.Replace(fixture(t), "ACREDITACIÓN ANTICIPADA", "PLAZO X", 1)
	page = strings.Replace(page, "(24 HORAS HÁBILES)", "", 1)
	if _, err := scrape(page); err == nil {
		t.Fatal("unknown column headers must fail")
	}
}

func TestCellWithoutHastaFails(t *testing.T) {
	page := strings.Replace(fixture(t), "<b>Hasta 7,28%&nbsp;</b>", "<b>7,28%&nbsp;</b>", 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "Hasta") {
		t.Fatalf("a card rate without \"Hasta\" must fail, got %v", err)
	}
}

func TestMissingSantanderFootnoteFails(t *testing.T) {
	page := strings.Replace(fixture(t), "Disponible únicamente para acreditaciones en cuenta Santander.", "", 1)
	if _, err := scrape(page); err == nil {
		t.Fatal("instant settlement is labelled Santander-only; the footnote must be there")
	}
}
