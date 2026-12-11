package main

import (
	"os"
	"strings"
	"testing"
)

func fixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/codigo-qr-comercios.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeQRPage(t *testing.T) {
	r, err := scrapeQR(fixture(t))
	if err != nil {
		t.Fatal(err)
	}
	if r != (rates{debit: 1.2, credit: 4.5, account: 0.8}) {
		t.Fatalf("got %+v", r)
	}
	if err := r.validate(); err != nil {
		t.Fatal(err)
	}
	want := []string{"1.2% + IVA", "4.5% + IVA", "0.8% + IVA"}
	for i, v := range r.values() {
		if v.Rate != want[i] {
			t.Errorf("%s = %q, want %q", v.Concept, v.Rate, want[i])
		}
	}
}

func TestTapPageMustMatchQR(t *testing.T) {
	qr := rates{debit: 1.2, credit: 4.5, account: 0.8}
	// The Tap table is the QR table without the money-in-account row.
	tap := fixture(t)
	if err := checkTap(tap, qr); err != nil {
		t.Fatalf("matching pages: %v", err)
	}
	cheaper := strings.Replace(tap, "4,5 % + IVA", "3,9 % + IVA", 1)
	if err := checkTap(cheaper, qr); err == nil || !strings.Contains(err.Error(), "Split the row") {
		t.Fatalf("a Tap rate that differs from QR must fail, got %v", err)
	}
}

func TestNonImmediateTermFails(t *testing.T) {
	page := strings.Replace(fixture(t), `<span style="text-align: end;">Inmediata</span></td><td data-label="Comisión por venta"><span style="text-align: end;">1,2`, `<span style="text-align: end;">A 2 días</span></td><td data-label="Comisión por venta"><span style="text-align: end;">1,2`, 1)
	if _, err := scrapeQR(page); err == nil {
		t.Fatal("a debit row that no longer settles immediately must fail")
	}
}

func TestMissingTableFails(t *testing.T) {
	if _, err := scrapeQR("<html><body><p>Cobrá con QR</p></body></html>"); err == nil {
		t.Fatal("a page without the fee table must fail")
	}
}
