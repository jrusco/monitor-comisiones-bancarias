package main

import (
	"strings"
	"testing"
)

func TestScrapeCuotasClover(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	c := r.cuotas
	if c == nil || c.Term != "1 día hábil" || c.URL != feeURL {
		t.Fatalf("cuotas %+v", c)
	}
	type pair struct{ arancel, financing float64 }
	want := map[int]pair{3: {2.7, 6.1}, 6: {2.8, 10.42}, 9: {3.2, 14.46}, 12: {3.2, 18.25}}
	if len(c.Plans) != len(want) {
		t.Fatalf("plans %+v", c.Plans)
	}
	for _, p := range c.Plans {
		if (pair{p.Arancel, p.Financing}) != want[p.Cuotas] {
			t.Errorf("%+v, want %+v", p, want[p.Cuotas])
		}
	}
	if notes := strings.Join(c.Notes, "|"); !strings.Contains(notes, "Monotributistas") || !strings.Contains(notes, "90 días") {
		t.Errorf("notes %q", notes)
	}
}

func TestScrapeCuotasCloverFailures(t *testing.T) {
	for name, edit := range map[string][2]string{
		"general 3-cuota financing gone": {"<td>6,10%</td>", "<td>N/C</td>"},
		"monotributo footnote gone":      {"****2 y 3 cuotas: acreditación", "****Cuotas: acreditación"},
	} {
		page := strings.Replace(fixture(t), edit[0], edit[1], 1)
		if page == fixture(t) {
			t.Fatalf("%s: fixture has no %q", name, edit[0])
		}
		if _, err := scrape(page); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
