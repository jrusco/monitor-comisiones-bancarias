package common

import "testing"

func TestParseRate(t *testing.T) {
	for in, want := range map[string]float64{
		"Hasta 1,53% + IVA":               1.53,
		"1,2 % + IVA":                     1.2,
		"0.80% + IVA":                     0.8,
		"Hasta 2% + IVA (8 días hábiles)": 2,
	} {
		got, err := ParseRate(in)
		if err != nil || got != want {
			t.Errorf("ParseRate(%q) = %v, %v; want %v", in, got, err, want)
		}
	}
	if _, err := ParseRate("-"); err == nil {
		t.Error("ParseRate(\"-\") should fail")
	}
}

func TestApplyFeesFailsOnMissingRow(t *testing.T) {
	e := &Entity{ID: "x", Fees: []Fee{{Concept: "Débito", Term: "Inmediata", Rate: "1% + IVA"}}}
	if _, err := ApplyFees(e, []FeeValue{{"Crédito", "Inmediata", "2% + IVA"}}, nil); err == nil {
		t.Fatal("ApplyFees should fail when data.json lacks the row")
	}
	updated, err := ApplyFees(e, []FeeValue{{"Débito", "Inmediata", "1.2% + IVA"}}, []string{"nota"})
	if err != nil || !updated || e.Fees[0].Rate != "1.2% + IVA" || len(e.Notes) != 1 {
		t.Fatalf("ApplyFees = %v, %v; entity %+v", updated, err, e)
	}
}
