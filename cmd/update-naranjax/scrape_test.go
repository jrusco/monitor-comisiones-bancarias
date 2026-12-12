package main

import (
	"os"
	"strings"
	"testing"
)

func qrFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/codigo-qr-comercios.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func tapFixture(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("testdata/cobro-tap-comercios.html")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestScrapeQRPage(t *testing.T) {
	r, err := scrapeQR(qrFixture(t))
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
	tap := tapFixture(t)
	if err := checkTap(tap, qr); err != nil {
		t.Fatalf("matching pages: %v", err)
	}
	cheaper := strings.Replace(tap, "4,5 % + IVA", "3,9 % + IVA", 1)
	if err := checkTap(cheaper, qr); err == nil || !strings.Contains(err.Error(), "Split the row") {
		t.Fatalf("a Tap rate that differs from QR must fail, got %v", err)
	}
}

func TestNonImmediateTermFails(t *testing.T) {
	page := strings.Replace(qrFixture(t), `>Inmediata</span></td><td _ngcontent-ng-c2574560053 data-label="Comisión por venta"><span _ngcontent-ng-c2574560053 style="text-align: end;">1,2`, `>A 2 días</span></td><td _ngcontent-ng-c2574560053 data-label="Comisión por venta"><span _ngcontent-ng-c2574560053 style="text-align: end;">1,2`, 1)
	if page == qrFixture(t) {
		t.Fatal("fixture layout changed; update the test")
	}
	if _, err := scrapeQR(page); err == nil {
		t.Fatal("a debit row that no longer settles immediately must fail")
	}
}

func TestRateOutsideRangeFails(t *testing.T) {
	high := rates{debit: 1.2, credit: 4.5, account: 0.8}
	high.debit = 5
	if err := high.validate(); err == nil || !strings.Contains(err.Error(), "débito") {
		t.Fatalf("débito above 3%% must fail, got %v", err)
	}
	lowQR := rates{debit: 1.2, credit: 4.5, account: 0.2}
	if err := lowQR.validate(); err == nil || !strings.Contains(err.Error(), "dinero en cuenta") {
		t.Fatalf("QR dinero en cuenta below 0.3%% must fail, got %v", err)
	}
}

func TestMissingTableFails(t *testing.T) {
	if _, err := scrapeQR("<html><body><p>Cobrá con QR</p></body></html>"); err == nil {
		t.Fatal("a page without the fee table must fail")
	}
}

func TestMissingPaymentRowFails(t *testing.T) {
	page := strings.Replace(qrFixture(t), `data-label="Medio de pago"><span _ngcontent-ng-c2574560053 style="text-align: end;">Dinero en cuenta</span>`, `data-label="Medio de pago"><span _ngcontent-ng-c2574560053 style="text-align: end;">Saldo digital</span>`, 1)
	if page == qrFixture(t) {
		t.Fatal("fixture layout changed; update the test")
	}
	if _, err := scrapeQR(page); err == nil || !strings.Contains(err.Error(), "dinero en cuenta") {
		t.Fatalf("a renamed money-in-account row must fail, got %v", err)
	}
}