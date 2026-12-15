package main

import (
	"os"
	"strings"
	"testing"
)

func cuotasFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/cft.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeCuotasUala(t *testing.T) {
	c, err := scrapeCuotas(cuotasFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	want := map[int]float64{2: 7.4, 3: 10, 6: 18, 9: 25.7, 12: 32}
	if len(c.Plans) != len(want) {
		t.Fatalf("plans %v", c.Plans)
	}
	for _, p := range c.Plans {
		if p.Financing != want[p.Cuotas] || p.Arancel != 0 {
			t.Errorf("%+v, want financing %.2f and no own arancel", p, want[p.Cuotas])
		}
	}
}

func TestScrapeCuotasUalaFailures(t *testing.T) {
	for name, edit := range map[string][2]string{
		"row gone":                    {"6 cuotas", "seis cuotas"},
		"buyer pays instead":          {"absorbido por el vendedor", "a cargo del cliente"},
		"commission sentence is gone": {"se le suma la comisión por venta + IVA", "no se le suma nada"},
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
