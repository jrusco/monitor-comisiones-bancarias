package main

import (
	"os"
	"strings"
	"testing"
)

func cuotasFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/cuotas-payway.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeCuotasPayway(t *testing.T) {
	c, err := scrapeCuotas(cuotasFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	if c.URL != cuotasURL || c.Term != "1 día hábil" {
		t.Errorf("url %q, term %q", c.URL, c.Term)
	}
	want := map[int]float64{2: 11.08, 3: 14.47, 6: 23.61, 9: 32.54, 12: 39.36}
	if len(c.Plans) != len(want) {
		t.Fatalf("plans %v", c.Plans)
	}
	for _, p := range c.Plans {
		if p.Financing != want[p.Cuotas] || p.Arancel != 0 {
			t.Errorf("%d cuotas: %+v, want financing %.2f and no own arancel", p.Cuotas, p, want[p.Cuotas])
		}
	}
	if notes := strings.Join(c.Notes, "|"); !strings.Contains(notes, "30 de mar de 2026") || !strings.Contains(notes, "Cuotas MiPyME") {
		t.Errorf("notes %q", notes)
	}
}

func TestScrapeCuotasPaywayFailures(t *testing.T) {
	for name, edit := range map[string][2]string{
		"12 cuotas row gone": {">12<", ">doce<"},
		"column renamed":     {">Tasa Directa<", ">Costo<"},
		"payout term gone":   {"24 h hábiles", "48 h hábiles"},
		"IVA note gone":      {"21% que se aplica", "10% que se aplica"},
	} {
		page := strings.Replace(cuotasFixture(t), edit[0], edit[1], 1)
		if page == cuotasFixture(t) {
			t.Fatalf("%s: fixture has no %q", name, edit[0])
		}
		if _, err := scrapeCuotas(page); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
