package main

import (
	"os"
	"strings"
	"testing"
)

func fixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/nave.model.json")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeNaveModel(t *testing.T) {
	r, err := scrape([]byte(fixture(t)))
	if err != nil {
		t.Fatal(err)
	}
	want := rates{account: 0.8, debit: 1.6, credit: 5.8, debitLater: 0.8, creditLater: 1.8}
	if r != want {
		t.Fatalf("got %+v, want %+v", r, want)
	}
	if err := r.validate(); err != nil {
		t.Fatal(err)
	}
	v := r.values()
	if v[1].Rate != "0.8% + IVA (máximo publicado)" || v[3].Term != "Hasta 18 días hábiles" {
		t.Errorf("values %+v", v)
	}
}

func TestChangedCreditTermFails(t *testing.T) {
	page := strings.Replace(fixture(t), "Hasta <b>18 días hábiles", "Hasta <b>10 días hábiles", 1)
	if _, err := scrape([]byte(page)); err == nil || !strings.Contains(err.Error(), "18 días") {
		t.Fatalf("a new credit term must fail until data.json is updated, got %v", err)
	}
}

func TestMissingRowFails(t *testing.T) {
	page := strings.Replace(fixture(t), "Tarjeta de débito</b>", "Débito</b>", 1)
	if _, err := scrape([]byte(page)); err == nil {
		t.Fatal("a renamed debit row must fail")
	}
}

func TestCeilingWithoutHastaFails(t *testing.T) {
	page := strings.Replace(fixture(t), "<b>Hasta 1,8% + IVA</b>", "<b>1,8% + IVA</b>", 1)
	if _, err := scrape([]byte(page)); err == nil || !strings.Contains(err.Error(), "Hasta") {
		t.Fatalf("a ceiling cell that loses \"Hasta\" must fail, got %v", err)
	}
}

func TestDuplicateTableFails(t *testing.T) {
	page := strings.Replace(fixture(t), `"comparativetable_cop": {`, `"comparativetable_dup": {":type": "galicia/components/comparativetable", "comparativeTable": {"description": "<h5>Acreditación inmediata</h5>", "features": {"itemFeature": [{"feature": "<p>9% + IVA</p>"}]}}}, "comparativetable_cop": {`, 1)
	if page == fixture(t) {
		t.Fatal("fixture layout changed; update the test")
	}
	if _, err := scrape([]byte(page)); err == nil || !strings.Contains(err.Error(), "columns titled") {
		t.Fatalf("two tables with the same header must fail, got %v", err)
	}
}

func TestNotJSONFails(t *testing.T) {
	if _, err := scrape([]byte("<html>blocked</html>")); err == nil {
		t.Fatal("an HTML block page must fail")
	}
}
