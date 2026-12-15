package main

import (
	"strings"
	"testing"
)

func TestScrapeCuotasGetnet(t *testing.T) {
	c, err := scrapeCuotas(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	if c.Term != "2 días hábiles" {
		t.Errorf("term %q", c.Term)
	}
	want := map[int]float64{2: 6.61, 3: 8.78, 6: 14.86, 9: 21.8, 12: 27.1}
	if len(c.Plans) != len(want) {
		t.Fatalf("plans %v", c.Plans)
	}
	for _, p := range c.Plans {
		if p.Financing != want[p.Cuotas] || p.Arancel != 2 {
			t.Errorf("%+v, want financing %.2f and arancel 2", p, want[p.Cuotas])
		}
	}
	if notes := strings.Join(c.Notes, "|"); !strings.Contains(notes, "3,06 %") {
		t.Errorf("notes %q", notes)
	}
}

func TestScrapeCuotasGetnetFailures(t *testing.T) {
	for name, edit := range map[string][2]string{
		"row gone":               {">6</td>", ">seis</td>"},
		"term changed":           {"(2 días hábiles)", "(4 días hábiles)"},
		"financing now included": {"no contemplan el Costo Financiero", "contemplan el Costo Financiero"},
	} {
		page := strings.Replace(fixture(t), edit[0], edit[1], 1)
		if page == fixture(t) {
			t.Fatalf("%s: fixture has no %q", name, edit[0])
		}
		if _, err := scrapeCuotas(page); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
