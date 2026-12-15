package main

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

func fixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/clover-app.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeCloverApp(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	want := rates{
		debit: 1, credit: 1.8, qr: 0.8, qrFreeDays: 90,
		creditDaysSmall: 8, creditDaysMedium: 10, creditDaysLarge: 18,
		monoDebit: 0, monoCredit: 1.8, monoFreeDays: 90,
		posnetMonths: 12, flexMonths: 12,
	}
	r.cuotas = nil // checked in cuotas_test.go
	if r != want {
		t.Fatalf("got %+v\nwant %+v", r, want)
	}
	if err := r.validate(); err != nil {
		t.Fatal(err)
	}
}

func TestApplyWritesRowsAndNotes(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	e := &common.Entity{ID: cloverID, RatesAreMaximum: true}
	for _, v := range r.values() {
		e.Fees = append(e.Fees, common.Fee{Concept: v.Concept, Term: v.Term, Rate: "old"})
	}
	if _, err := apply(e, r); err != nil {
		t.Fatal(err)
	}
	if e.RatesAreMaximum {
		t.Error("Clover publishes exact rates; ratesAreMaximum must be cleared")
	}
	got := []string{e.Fees[0].Rate, e.Fees[1].Rate, e.Fees[2].Rate}
	if strings.Join(got, "|") != "1% + IVA|1.8% + IVA|0.8% + IVA" {
		t.Errorf("fees %+v", e.Fees)
	}
	if e.Fees[1].Term != "8 días hábiles (persona física o pequeña empresa)" {
		t.Errorf("credit term %q", e.Fees[1].Term)
	}
	notes := strings.Join(e.Notes, " ")
	for _, want := range []string{"sin costo los primeros 90 días corridos", "Monotributistas: 0\u00a0% en débito", "10 días hábiles para medianas empresas y 18", "bonificada por 12 meses"} {
		if !strings.Contains(notes, want) {
			t.Errorf("notes %q lack %q", e.Notes, want)
		}
	}
}

func TestMissingTableFails(t *testing.T) {
	page := fixture(t)
	i := strings.Index(page, `<div class="pricing-table"><table`)
	j := strings.Index(page[i:], "</table>") + i + len("</table>")
	if _, err := scrape(page[:i] + page[j:]); err == nil || !strings.Contains(err.Error(), "rate tables") {
		t.Fatalf("a missing tab must fail, got %v", err)
	}
}

func TestSwappedTabsFail(t *testing.T) {
	page := strings.Replace(fixture(t), `class="active">Soy Monotributista</button> <button type="button">No soy Monotributista`, `class="active">No soy Monotributista</button> <button type="button">Soy Monotributista`, 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "tabs") {
		t.Fatalf("reordered tabs must fail, got %v", err)
	}
}

func TestMissingDebitRowFails(t *testing.T) {
	page := strings.Replace(fixture(t), `<tr><td>Débito</td><td>1 día hábil</td><td>1%</td>`, `<tr><td>Débito Maestro</td><td>1 día hábil</td><td>1%</td>`, 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "débito") {
		t.Fatalf("a missing débito row must fail, got %v", err)
	}
}

func TestChangedCreditTermFails(t *testing.T) {
	page := strings.Replace(fixture(t), "pequeña empresa 8 DH", "pequeña empresa 5 DH", 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "term") {
		t.Fatalf("a credit term the table does not show must fail, got %v", err)
	}
}

func TestColumnsFoundByHeader(t *testing.T) {
	page := strings.ReplaceAll(fixture(t), `<th scope="col">Arancel</th>`, `<th scope="col">Comisión</th>`)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "arancel") {
		t.Fatalf("a renamed Arancel column must fail, got %v", err)
	}
}

func TestQRNoLongerFreeFails(t *testing.T) {
	page := strings.Replace(fixture(t), `<tr><td>QR (PCT)**</td><td>Inmediato</td><td>0%</td>`, `<tr><td>QR (PCT)**</td><td>Inmediato</td><td>0,6%</td>`, 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "QR") {
		t.Fatalf("a non-zero QR cell must fail, got %v", err)
	}
}

func TestMissingIVAFootnoteFails(t *testing.T) {
	page := strings.ReplaceAll(fixture(t), "No incluye IVA", "")
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "IVA") {
		t.Fatalf("rates without the IVA footnote must fail, got %v", err)
	}
}

func TestMissingRowInDataJSONFails(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	e := &common.Entity{ID: cloverID, Fees: []common.Fee{{Concept: "Débito", Term: debitTerm, Rate: "1% + IVA"}}}
	if _, err := apply(e, r); err == nil {
		t.Fatal("apply must fail when data.json lacks a scraped row")
	}
}

// generalModal returns the page with old replaced only inside the second
// (general) terms modal.
func generalModal(t *testing.T, old, new string) string {
	t.Helper()
	page := fixture(t)
	first := strings.Index(page, `<div class="pricing-modal">`)
	second := strings.Index(page[first+1:], `<div class="pricing-modal">`) + first + 1
	if !strings.Contains(page[second:], old) {
		t.Fatalf("fixture's general modal lacks %q", old)
	}
	return page[:second] + strings.Replace(page[second:], old, new, 1)
}

func TestGeneralQRFootnoteIsTheOneRead(t *testing.T) {
	page := generalModal(t, "arancel del 0.8% + IVA", "arancel del 1.2% + IVA")
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "QR") {
		t.Fatalf("a general QR rate that differs from the monotributo one must fail, got %v", err)
	}
}

func TestGeneralIVAFootnoteIsChecked(t *testing.T) {
	page := generalModal(t, "No incluye IVA", "Incluye IVA")
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "general terms") {
		t.Fatalf("the general tab's IVA footnote must be checked on its own, got %v", err)
	}
}

func TestDuplicateRowFails(t *testing.T) {
	row := `<tr><td>Débito</td><td>1 día hábil</td><td>1%</td><td>N/C</td><td>No aplica</td><td>1,00%</td></tr>`
	page := strings.Replace(fixture(t), row, row+`<tr><td>Débito</td><td>1 día hábil</td><td>2,5%</td><td>N/C</td><td>No aplica</td><td>2,50%</td></tr>`, 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "two") {
		t.Fatalf("a second débito row must fail, got %v", err)
	}
}

func TestShortRowFails(t *testing.T) {
	page := strings.Replace(fixture(t), `<tr><td>Débito</td><td>1 día hábil</td><td>1%</td><td>N/C</td><td>No aplica</td><td>1,00%</td></tr>`, `<tr><td>Débito</td><td>1 día hábil</td><td>1%</td></tr>`, 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "cells") {
		t.Fatalf("a row with fewer cells than headers must fail, got %v", err)
	}
}

func TestSwappedTablesFail(t *testing.T) {
	page := strings.Replace(fixture(t), "<td>Crédito 2 cuotas****</td>", "<td>Crédito 4 cuotas****</td>", 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "2 cuotas") {
		t.Fatalf("a monotributo table without its 2-cuota row must fail, got %v", err)
	}
}

func TestContadoWithFinancingFails(t *testing.T) {
	page := strings.Replace(fixture(t), `<td>8,10 o 18 días hábiles</td><td>1,8%</td><td>N/C</td><td>No aplica</td><td>1,80%</td>`, `<td>8,10 o 18 días hábiles</td><td>1,8%</td><td>N/C</td><td>No aplica</td><td>2,40%</td>`, 1)
	if _, err := scrape(page); err == nil || !strings.Contains(err.Error(), "final price") {
		t.Fatalf("a general contado with financing cost must fail, got %v", err)
	}
}

func TestOutOfRangeFieldsFail(t *testing.T) {
	r, err := scrape(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	for name, mut := range map[string]func(*rates){
		"zero QR free days":    func(r *rates) { r.qrFreeDays = 0 },
		"zero mono free days":  func(r *rates) { r.monoFreeDays = 0 },
		"medium before small":  func(r *rates) { r.creditDaysMedium = 5 },
		"large over 30":        func(r *rates) { r.creditDaysLarge = 45 },
		"zero terminal months": func(r *rates) { r.flexMonths = 0 },
	} {
		bad := r
		mut(&bad)
		if bad.validate() == nil {
			t.Errorf("%s: validate passed", name)
		}
	}
}

func TestFailedScrapeKeepsLastUpdated(t *testing.T) {
	row := func() []common.Entity {
		r, _ := scrape(fixture(t))
		e := common.Entity{ID: cloverID, LastUpdated: "2026-01-01T00:00:00Z"}
		for _, v := range r.values() {
			e.Fees = append(e.Fees, common.Fee{Concept: v.Concept, Term: v.Term, Rate: "old"})
		}
		return []common.Entity{e}
	}
	now := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)

	data := row()
	bad := strings.Replace(fixture(t), "<td>Débito</td><td>1 día hábil</td><td>1%</td>", "<td>Débito Maestro</td><td>1 día hábil</td><td>1%</td>", 1)
	if _, err := update(data, bad, now); err == nil {
		t.Fatal("update must fail on a page without the débito row")
	}
	if data[0].LastUpdated != "2026-01-01T00:00:00Z" || data[0].Fees[0].Rate != "old" {
		t.Fatalf("a failed scrape changed the row: %+v", data[0])
	}

	data = row()
	data[0].Fees = data[0].Fees[:1] // data.json lacks a row the page has
	if _, err := update(data, fixture(t), now); err == nil {
		t.Fatal("update must fail when data.json lacks a scraped row")
	}
	if data[0].LastUpdated != "2026-01-01T00:00:00Z" || data[0].Fees[0].Rate != "old" {
		t.Fatalf("a failed apply changed the row: %+v", data[0])
	}

	data = row()
	if _, err := update(data, fixture(t), now); err != nil {
		t.Fatal(err)
	}
	if data[0].LastUpdated != "2026-12-15T12:00:00Z" {
		t.Fatalf("lastUpdated %q", data[0].LastUpdated)
	}
}
