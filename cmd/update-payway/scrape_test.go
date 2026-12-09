package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFixtureScrapesExpectedPaywayRates(t *testing.T) {
	path := filepath.Join("testdata", "plazos-acreditacion.html")
	if env := os.Getenv("PAYWAY_FIXTURE"); env != "" {
		path = env
	}
	html, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}

	scraped, err := scrapePaywayRates(string(html))
	if err != nil {
		t.Fatal(err)
	}
	debit, credit, qr := ratesForJSON(scraped)
	if !strings.Contains(debit, "1.4%") || !strings.Contains(debit, "1.6%") {
		t.Fatalf("debit rate %q should span 1.4%% and 1.6%%", debit)
	}
	if credit != "2.0% + IVA" && credit != "2% + IVA" {
		t.Fatalf("credit rate %q, want 2%% + IVA", credit)
	}
	if qr != "0.8% + IVA" {
		t.Fatalf("qr rate %q, want 0.8%% + IVA", qr)
	}
}

func TestBrokenFixtureFails(t *testing.T) {
	_, err := scrapePaywayRates("<html><body><p>No tables here</p></body></html>")
	if err == nil {
		t.Fatal("expected error when aranceles table is missing")
	}
}