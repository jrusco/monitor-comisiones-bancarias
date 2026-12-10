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
	debit, credit, qr := scraped.feeStrings()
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

func TestFixtureScrapesPaywayConditions(t *testing.T) {
	html, err := os.ReadFile(filepath.Join("testdata", "plazos-acreditacion.html"))
	if err != nil {
		t.Fatal(err)
	}
	scraped, err := scrapePaywayRates(string(html))
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"Crédito con American Express: hasta 2,8\u00a0% + IVA.",
		"Monotributistas: 0\u00a0% en débito.",
		"Crédito en 1 pago: 8 días hábiles para comercios micro y pequeños. Según el tamaño y el rubro del comercio, puede ser 5, 10 o 18 días hábiles.",
	}
	got := scraped.notes()
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("notes:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func TestMissingConditionsFail(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("testdata", "plazos-acreditacion.html"))
	if err != nil {
		t.Fatal(err)
	}
	html := string(raw)
	for name, broken := range map[string]string{
		"amex":        strings.Replace(html, "American Express</td>\n<td>Todos", "Otra</td>\n<td>Todos", 1),
		"monotributo": strings.Replace(html, "Para Monotributistas", "Para otros", 1),
		"terms":       strings.Replace(html, "5, 8, 10 o 18 dias hábiles (*)", "Consultar", 1),
		"micro term":  strings.Replace(html, "Comercios pequeños y micro", "Comercios medianos", 1),
		"no 8 days":   strings.Replace(html, "5, 8, 10 o 18 dias hábiles (*)", "5, 10 o 18 dias hábiles (*)", 1),
		"amex 3%":     strings.Replace(html, "<td>Todos</td>\n<td>2.8%</td>", "<td>Todos</td>\n<td>3%</td>", 1),
		"mono 0,5%":   strings.Replace(html, "productos de débito es 0%", "productos de débito es 0,5%", 1),
	} {
		if broken == html {
			t.Fatalf("%s: fixture edit did not apply", name)
		}
		if _, err := scrapePaywayRates(broken); err == nil {
			t.Errorf("%s: expected an error when the condition is missing", name)
		}
	}
}
