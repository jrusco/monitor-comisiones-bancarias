package main

import (
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const (
	bnaID        = "bna"
	paywayFeeURL = "https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones"
	captureTerm  = "Terminal / QR / Débito Automático / Vta Telef"
)

var pctRE = regexp.MustCompile(`^(\d+(?:[,.]\d+)?)%$`)

type arancelRow struct {
	medio, marca, metodo, arancel string
}

type paywayRates struct {
	debitVisa, debitMC, credit, qr float64
}

var feeMapping = []struct {
	concept, term string
}{
	{concept: "Débito (Terminal/QR)", term: "1 día hábil"},
	{concept: "Crédito (Terminal/QR)", term: "8 días hábiles (micro/pequeña)"},
	{concept: "QR (Transferencias)", term: "Inmediato"},
}

func cellText(s string) string {
	return strings.Join(strings.Fields(strings.NewReplacer("\u00a0", " ", "\u202f", " ").Replace(s)), " ")
}

func parseArancelTables(html string) ([]arancelRow, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}

	var rows []arancelRow
	doc.Find("table").Each(func(_ int, table *goquery.Selection) {
		if !strings.Contains(cellText(table.Find("tr").First().Text()), "Arancel Máximo") {
			return
		}
		medio, marca := "", ""
		table.Find("tbody tr").Each(func(_ int, tr *goquery.Selection) {
			var cells []string
			tr.Find("td").Each(func(_ int, td *goquery.Selection) {
				if v := cellText(td.Text()); v != "" {
					cells = append(cells, v)
				}
			})
			if len(cells) < 2 {
				return
			}
			arancel := cells[len(cells)-1]
			if !pctRE.MatchString(arancel) {
				return
			}
			metodo := cells[len(cells)-2]
			for _, c := range cells[:len(cells)-2] {
				lower := strings.ToLower(c)
				switch {
				case strings.Contains(lower, "tarjeta de"), strings.Contains(lower, "pagos con transferencias"):
					medio = c
				case strings.Contains(lower, "nacional e internacional"):
				default:
					marca = c
				}
			}
			rows = append(rows, arancelRow{medio, marca, metodo, arancel})
		})
	})
	if len(rows) == 0 {
		return nil, fmt.Errorf("no arancel máximo rows found in Payway page")
	}
	return rows, nil
}

func rateFloat(arancel string) (float64, error) {
	m := pctRE.FindStringSubmatch(arancel)
	if m == nil {
		return 0, fmt.Errorf("unparseable rate %q", arancel)
	}
	n := common.NormalizeDecimalSeparator(m[1])
	v, err := strconv.ParseFloat(n, 64)
	if err != nil {
		return 0, fmt.Errorf("rate %q: %w", arancel, err)
	}
	return v, nil
}

func findArancel(rows []arancelRow, medio, marca, metodo string) (float64, error) {
	medio = strings.ToLower(medio)
	marca = strings.ToLower(marca)
	for _, row := range rows {
		if !strings.Contains(strings.ToLower(row.medio), medio) {
			continue
		}
		if marca != "" && !strings.Contains(strings.ToLower(row.marca), marca) {
			continue
		}
		if metodo != "" && row.metodo != metodo {
			continue
		}
		return rateFloat(row.arancel)
	}
	return 0, fmt.Errorf("no row for medio %q marca %q método %q", medio, marca, metodo)
}

func scrapePaywayRates(html string) (paywayRates, error) {
	rows, err := parseArancelTables(html)
	if err != nil {
		return paywayRates{}, err
	}
	visa, err := findArancel(rows, "debito", "visa", captureTerm)
	if err != nil {
		return paywayRates{}, fmt.Errorf("débito Visa/Cabal/Discover terminal: %w", err)
	}
	mc, err := findArancel(rows, "debito", "mastercard", captureTerm)
	if err != nil {
		return paywayRates{}, fmt.Errorf("débito Mastercard terminal: %w", err)
	}
	credit, err := findArancel(rows, "credito", "visa", captureTerm)
	if err != nil {
		return paywayRates{}, fmt.Errorf("crédito terminal: %w", err)
	}
	qr, err := findArancel(rows, "transferencias", "", "QR")
	if err != nil {
		return paywayRates{}, fmt.Errorf("QR transferencias: %w", err)
	}
	r := paywayRates{debitVisa: visa, debitMC: mc, credit: credit, qr: qr}
	return r, r.validate()
}

func (r paywayRates) validate() error {
	for _, c := range []struct {
		name      string
		got, want float64
	}{
		{"débito Visa/Cabal terminal", r.debitVisa, 1.4},
		{"débito Mastercard terminal", r.debitMC, 1.6},
		{"crédito terminal", r.credit, 2},
		{"QR transferencias", r.qr, 0.8},
	} {
		if c.got != c.want {
			return fmt.Errorf("%s: got %.2f%%, expected %.1f%%", c.name, c.got, c.want)
		}
	}
	return nil
}

func pctLabel(v float64) string {
	s := strconv.FormatFloat(v, 'f', -1, 64)
	return common.NormalizeDecimalSeparator(s + "% + IVA")
}

func (r paywayRates) feeStrings() (debit, credit, qr string) {
	if r.debitVisa == r.debitMC {
		debit = pctLabel(r.debitVisa)
	} else {
		lo := strconv.FormatFloat(r.debitVisa, 'f', -1, 64)
		hi := strconv.FormatFloat(r.debitMC, 'f', -1, 64)
		debit = common.NormalizeDecimalSeparator(lo + "% - " + hi + "% + IVA (según marca)")
	}
	return debit, pctLabel(r.credit), pctLabel(r.qr)
}

func applyScrapedRates(entity *common.Entity, scraped paywayRates) (bool, error) {
	if err := scraped.validate(); err != nil {
		return false, fmt.Errorf("%v. Payway was not marked verified", err)
	}
	debit, credit, qr := scraped.feeStrings()
	values := []string{debit, credit, qr}

	updated := false
	for i, m := range feeMapping {
		fee := common.FindFee(entity.Fees, m.concept, m.term)
		if fee == nil {
			return false, fmt.Errorf("data.json has no fee %q (%s). Payway was not marked verified", m.concept, m.term)
		}
		if common.UpdateFee(fee, values[i]) {
			updated = true
		}
	}
	return updated, nil
}

func main() {
	fmt.Println(strings.Repeat("=", 70))
	fmt.Println("Payway public rates updater (BNA row)")
	fmt.Println(strings.Repeat("=", 70))

	fmt.Printf("\n1. Fetching Payway fees from:\n   %s\n", paywayFeeURL)
	html, err := common.FetchPage(paywayFeeURL)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	scraped, err := scrapePaywayRates(html)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	debit, credit, qr := scraped.feeStrings()
	fmt.Printf("   Débito: %s\n   Crédito: %s\n   QR: %s\n", debit, credit, qr)

	data, err := common.LoadData()
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	entity := common.FindEntityByID(data, bnaID)
	if entity == nil {
		fmt.Printf("ERROR: Entity '%s' not found\n", bnaID)
		os.Exit(1)
	}

	updated, err := applyScrapedRates(entity, scraped)
	if err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}

	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	if err := common.SaveData(data); err != nil {
		fmt.Printf("ERROR: %v\n", err)
		os.Exit(1)
	}
	if updated {
		fmt.Println("\nPayway rates updated in data.json.")
	} else {
		fmt.Println("\nRates unchanged; lastUpdated refreshed.")
	}
}