package main

import (
	"os"
	"strings"
	"testing"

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
	for _, want := range []string{"sin costo los primeros 90 días", "Monotributistas: 0\u00a0% en débito", "10 días hábiles para medianas empresas y 18", "bonificada por 12 meses"} {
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
