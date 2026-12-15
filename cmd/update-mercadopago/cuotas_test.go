package main

import (
	"os"
	"strings"
	"testing"
)

func cuotasFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/cuotas-3299.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeCuotasMercadoPago(t *testing.T) {
	c, err := scrapeCuotas(cuotasFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	// No term: the payout follows the credit row the commission comes from.
	if c.URL != cuotasURL || c.Term != "" {
		t.Errorf("url %q, term %q", c.URL, c.Term)
	}
	want := map[int]float64{2: 7.79, 3: 10.49, 6: 18.69, 9: 26.49, 12: 32.29}
	if len(c.Plans) != len(want) {
		t.Fatalf("plans %v", c.Plans)
	}
	for _, p := range c.Plans {
		if p.Financing != want[p.Cuotas] || p.Arancel != 0 {
			t.Errorf("%+v, want financing %.2f and no own arancel", p, want[p.Cuotas])
		}
	}
	if notes := strings.Join(c.Notes, "|"); !strings.Contains(notes, "10 de febrero de 2026") || !strings.Contains(notes, "Plan Z") {
		t.Errorf("notes %q", notes)
	}
}

func TestScrapeCuotasMercadoPagoFailures(t *testing.T) {
	for name, edit := range map[string][2]string{
		"row gone":      {"12 cuotas", "doce cuotas"},
		"no date":       {"vigentes a partir", "nuevos"},
		"IVA note gone": {"no incluyen IVA", "incluyen IVA"},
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
