package common

import (
	"reflect"
	"strings"
	"testing"

	"github.com/PuerkitoBio/goquery"
)

const cuotasHTML = `<table><tr><th>Cuotas</th><th>TNA</th><th>Tasa Directa</th></tr>
<tr><td>2</td><td>103%</td><td>11,08%</td></tr>
<tr><td>3 cuotas*</td><td>103%</td><td>14,47%</td></tr>
<tr><td>12</td><td>115%</td><td>39,36%</td></tr></table>`

func cuotasDoc(t *testing.T, html string) *goquery.Document {
	t.Helper()
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		t.Fatal(err)
	}
	return doc
}

func TestCuotasTableReadsTheNamedColumn(t *testing.T) {
	got, err := CuotasTable(cuotasDoc(t, cuotasHTML), "cuotas", "tasa directa")
	if err != nil {
		t.Fatal(err)
	}
	want := map[int]float64{2: 11.08, 3: 14.47, 12: 39.36}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestCuotasTableFailures(t *testing.T) {
	for name, html := range map[string]string{
		"no table":       `<p>nada</p>`,
		"renamed column": strings.Replace(cuotasHTML, "Tasa Directa", "Coeficiente", 1),
		"two tables":     cuotasHTML + cuotasHTML,
		"repeated count": strings.Replace(cuotasHTML, "<td>12</td>", "<td>3</td>", 1),
		"no percentage":  strings.Replace(cuotasHTML, "14,47%", "consultar", 1),
	} {
		if got, err := CuotasTable(cuotasDoc(t, html), "cuotas", "tasa directa"); err == nil {
			t.Errorf("%s: want an error, got %v", name, got)
		}
	}
}

func TestPlansKeepsOnlyTheMappedCounts(t *testing.T) {
	got, err := CuotasPlans(map[int]float64{2: 7.4, 3: 10, 4: 12, 6: 18}, []int{2, 3, 6}, 0)
	if err != nil {
		t.Fatal(err)
	}
	want := []CuotasPlan{{Cuotas: 2, Financing: 7.4}, {Cuotas: 3, Financing: 10}, {Cuotas: 6, Financing: 18}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestPlansRejectsMissingAndImplausibleRates(t *testing.T) {
	for name, table := range map[string]map[int]float64{
		"missing count":          {2: 7.4, 6: 18},
		"rate above the band":    {2: 7.4, 3: 103, 6: 110},
		"rate near zero":         {2: 7.4, 3: 0, 6: 18},
		"not rising with counts": {2: 7.4, 3: 12, 6: 12},
	} {
		if got, err := CuotasPlans(table, []int{2, 3, 6}, 0); err == nil {
			t.Errorf("%s: want an error, got %v", name, got)
		}
	}
}

func TestSetCuotasReportsChanges(t *testing.T) {
	entity := &Entity{ID: "x"}
	c := &Cuotas{URL: "https://example.com", Plans: []CuotasPlan{{Cuotas: 3, Financing: 10}}}
	if !SetCuotas(entity, c) {
		t.Fatal("first write must count as a change")
	}
	same := *c
	if SetCuotas(entity, &same) {
		t.Fatal("equal cuotas must not count as a change")
	}
	if !SetCuotas(entity, &Cuotas{URL: c.URL, Plans: []CuotasPlan{{Cuotas: 3, Financing: 11}}}) || entity.Cuotas.Plans[0].Financing != 11 {
		t.Fatal("a new rate must be written and count as a change")
	}
}
