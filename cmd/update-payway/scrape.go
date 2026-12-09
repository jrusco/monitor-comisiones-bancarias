package main

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const paywayFeeURL = "https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones"

const (
	captureTerminal = "Terminal / QR / Débito Automático / Vta Telef"
)

type arancelRow struct {
	medio   string
	marca   string
	metodo  string
	arancel string
}

var pctRateRE = regexp.MustCompile(`^(\d+(?:[,.]\d+)?)%$`)

func normalizeCellText(s string) string {
	return strings.Join(strings.Fields(strings.NewReplacer("\u00a0", " ", "\u202f", " ").Replace(s)), " ")
}

func tableHasArancelMaximo(table *goquery.Selection) bool {
	header := normalizeCellText(table.Find("tr").First().Text())
	return strings.Contains(header, "Arancel Máximo")
}

func parseArancelTables(html string) ([]arancelRow, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}

	var rows []arancelRow
	doc.Find("table").Each(func(_ int, table *goquery.Selection) {
		if !tableHasArancelMaximo(table) {
			return
		}
		medio, marca := "", ""
		table.Find("tbody tr").Each(func(_ int, tr *goquery.Selection) {
			var cells []string
			tr.Find("td").Each(func(_ int, td *goquery.Selection) {
				if v := normalizeCellText(td.Text()); v != "" {
					cells = append(cells, v)
				}
			})
			if len(cells) < 2 {
				return
			}
			arancel := cells[len(cells)-1]
			if !pctRateRE.MatchString(arancel) {
				return
			}
			metodo := cells[len(cells)-2]
			for _, cell := range cells[:len(cells)-2] {
				lower := strings.ToLower(cell)
				switch {
				case strings.Contains(lower, "tarjeta de"), strings.Contains(lower, "pagos con transferencias"):
					medio = cell
				case strings.Contains(lower, "nacional e internacional"):
					continue
				case cell != "":
					marca = cell
				}
			}

			rows = append(rows, arancelRow{
				medio:   medio,
				marca:   marca,
				metodo:  metodo,
				arancel: arancel,
			})
		})
	})

	if len(rows) == 0 {
		return nil, fmt.Errorf("no arancel máximo rows found in Payway page")
	}
	return rows, nil
}

func parseRatePercent(arancel string) (float64, error) {
	m := pctRateRE.FindStringSubmatch(arancel)
	if m == nil {
		return 0, fmt.Errorf("unparseable rate %q", arancel)
	}
	num := common.NormalizeDecimalSeparator(m[1])
	var v float64
	if _, err := fmt.Sscanf(num, "%f", &v); err != nil {
		return 0, fmt.Errorf("rate %q: %w", arancel, err)
	}
	return v, nil
}

func findArancel(rows []arancelRow, medioContains, marcaContains, metodo string) (float64, error) {
	for _, row := range rows {
		if !strings.Contains(strings.ToLower(row.medio), strings.ToLower(medioContains)) {
			continue
		}
		if marcaContains != "" && !strings.Contains(strings.ToLower(row.marca), strings.ToLower(marcaContains)) {
			continue
		}
		if metodo != "" && row.metodo != metodo {
			continue
		}
		return parseRatePercent(row.arancel)
	}
	return 0, fmt.Errorf("no row for medio %q marca %q método %q", medioContains, marcaContains, metodo)
}

type scrapedRates struct {
	debitVisaTerminal float64
	debitMCTerminal   float64
	creditTerminal    float64
	qrTransfer        float64
}

func scrapePaywayRates(html string) (scrapedRates, error) {
	rows, err := parseArancelTables(html)
	if err != nil {
		return scrapedRates{}, err
	}

	visa, err := findArancel(rows, "debito", "visa", captureTerminal)
	if err != nil {
		return scrapedRates{}, fmt.Errorf("débito Visa/Cabal/Discover terminal: %w", err)
	}
	mc, err := findArancel(rows, "debito", "mastercard", captureTerminal)
	if err != nil {
		return scrapedRates{}, fmt.Errorf("débito Mastercard terminal: %w", err)
	}
	credit, err := findArancel(rows, "credito", "visa", captureTerminal)
	if err != nil {
		return scrapedRates{}, fmt.Errorf("crédito terminal: %w", err)
	}
	qr, err := findArancel(rows, "transferencias", "", "QR")
	if err != nil {
		return scrapedRates{}, fmt.Errorf("QR transferencias: %w", err)
	}

	rates := scrapedRates{
		debitVisaTerminal: visa,
		debitMCTerminal:   mc,
		creditTerminal:    credit,
		qrTransfer:        qr,
	}
	if err := rates.validate(); err != nil {
		return scrapedRates{}, err
	}
	return rates, nil
}

func (r scrapedRates) validate() error {
	checks := []struct {
		name string
		got  float64
		want float64
	}{
		{"débito Visa/Cabal terminal", r.debitVisaTerminal, 1.4},
		{"débito Mastercard terminal", r.debitMCTerminal, 1.6},
		{"crédito terminal", r.creditTerminal, 2.0},
		{"QR transferencias", r.qrTransfer, 0.8},
	}
	for _, c := range checks {
		if math.Abs(c.got-c.want) > 0.001 {
			return fmt.Errorf("%s: got %.2f%%, expected %.1f%%", c.name, c.got, c.want)
		}
	}
	return nil
}

func formatDebitTerminalRate(r scrapedRates) string {
	low := strconv.FormatFloat(r.debitVisaTerminal, 'f', 1, 64)
	high := strconv.FormatFloat(r.debitMCTerminal, 'f', 1, 64)
	low = strings.TrimSuffix(low, ".0")
	high = strings.TrimSuffix(high, ".0")
	if low == high {
		return common.NormalizeDecimalSeparator(low + "% + IVA")
	}
	return common.NormalizeDecimalSeparator(low + "% - " + high + "% + IVA (según marca)")
}

func formatPercentRate(v float64) string {
	s := strconv.FormatFloat(v, 'f', 1, 64)
	s = strings.TrimSuffix(s, ".0")
	return common.NormalizeDecimalSeparator(s + "% + IVA")
}

func ratesForJSON(r scrapedRates) (debit, credit, qr string) {
	return formatDebitTerminalRate(r), formatPercentRate(r.creditTerminal), formatPercentRate(r.qrTransfer)
}