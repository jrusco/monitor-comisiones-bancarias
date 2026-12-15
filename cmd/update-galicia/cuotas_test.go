package main

import (
	"os"
	"strings"
	"testing"
)

func cuotasFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/ofrece-cuotas.model.json")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeCuotasNave(t *testing.T) {
	c, err := scrapeCuotas([]byte(fixture(t)), []byte(cuotasFixture(t)))
	if err != nil {
		t.Fatal(err)
	}
	if c.URL != cuotasPageURL || c.Term != "Hasta 7 días hábiles" {
		t.Errorf("url %q, term %q", c.URL, c.Term)
	}
	// The seller-paid table, not the buyer-paid one beside it (7,64 and 13,89).
	if len(c.Plans) != 2 || c.Plans[0].Financing != 5.76 || c.Plans[1].Financing != 9.9 || c.Plans[0].Arancel != 0 {
		t.Fatalf("plans %+v", c.Plans)
	}
	if c.ValidUntil != "2026-12-31" {
		t.Errorf("validUntil %q, want 2026-12-31", c.ValidUntil)
	}
	notes := strings.Join(c.Notes, "|")
	for _, want := range []string{"Visa o Mastercard", "16/6/2026", "31/12/2026"} {
		if !strings.Contains(notes, want) {
			t.Errorf("notes %q lack %q", notes, want)
		}
	}
}

func TestScrapeCuotasNaveFailures(t *testing.T) {
	for name, edit := range map[string][2]string{
		"seller table gone":   {"(si lo asumís vos)", "(consultanos)"},
		"rate gone":           {"9.90% + IVA", "Consultar"},
		"IVA no longer added": {"5.76% + IVA", "5.76%"},
		"validity dates gone": {"desde el 16/6/2026 al 31/12/2026", "por tiempo limitado"},
		"card brands changed": {"Visa o Mastercard", "habilitadas"},
	} {
		page := strings.Replace(cuotasFixture(t), edit[0], edit[1], 1)
		if page == cuotasFixture(t) {
			t.Fatalf("%s: fixture has no %q", name, edit[0])
		}
		if _, err := scrapeCuotas([]byte(fixture(t)), []byte(page)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
	fees := strings.Replace(fixture(t), "en 3 y 6 cuotas", "en 3 cuotas", 1)
	if _, err := scrapeCuotas([]byte(fees), []byte(cuotasFixture(t))); err == nil {
		t.Error("a changed payout term for 3 and 6 cuotas must fail")
	}
}
