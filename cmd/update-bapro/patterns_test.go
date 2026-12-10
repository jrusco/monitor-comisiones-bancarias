package main

import (
	"os"
	"regexp"
	"testing"
)

func TestPatternsCompileUnderRE2(t *testing.T) {
	for _, mapping := range feeMappings {
		for _, pat := range mapping.ratePatterns {
			if _, err := regexp.Compile(pat); err != nil {
				t.Fatalf("pattern %q: %v. Go regexp is RE2 and has no lookahead. Rewrite the pattern without (?! or ?=", pat, err)
			}
		}
	}
	if extra := os.Getenv("RE2_EXTRA_PATTERN"); extra != "" {
		if _, err := regexp.Compile(extra); err != nil {
			t.Fatalf("pattern %q: %v. Go regexp is RE2 and has no lookahead. Rewrite the pattern without (?! or ?=", extra, err)
		}
	}
}

func TestIVAIsStoredOnlyWhenThePageShowsIt(t *testing.T) {
	html := `<html><body><p>Clave DNI: 0,6% y acreditación inmediata.QR a través de dinero en cuenta: 0,8% + IVA y acreditación inmediata.` +
		`Tarjetas de débito:Fiserv: 0,8% + IVA y acreditación en 24 horas hábiles` +
		`Tarjetas de crédito en un pago:Fiserv: 1,8% + IVA y acreditación en 8, 10 o 18 días hábiles</p></body></html>`
	want := map[string]string{
		"Débito":               "0,8% + IVA",
		"Crédito":              "1,8% + IVA",
		"Clave DNI (Token)":    "0,6%",
		"QR (Saldo en Cuenta)": "0,8% + IVA",
	}
	got := map[string]string{}
	for _, f := range scrapeBaproFees(html) {
		got[f.paymentType] = f.fee
	}
	for concept, rate := range want {
		if got[concept] != rate {
			t.Errorf("%s: got %q, want %q", concept, got[concept], rate)
		}
	}
}
