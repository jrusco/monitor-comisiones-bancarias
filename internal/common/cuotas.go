package common

import (
	"fmt"
	"math"
	"reflect"
	"regexp"
	"strconv"
	"strings"

	"github.com/PuerkitoBio/goquery"
)

// Cuotas is what a seller pays to offer interest-free installments ("cuotas
// sin interés"), as the provider publishes it. All rates exclude IVA.
type Cuotas struct {
	// URL is the page the financing costs were read from.
	URL string `json:"url"`
	// Term is the payout term of a sale in cuotas. Without it, the term is
	// that of the credit row the commission comes from (Mercado Pago).
	Term string `json:"term,omitempty"`
	// ValidUntil is the last day of the offer, "2006-01-02", counted
	// through 23:59:59 in Argentina (UTC-3). After it the plans are not
	// offered (scripts/fees/factory.js). Empty when the offer has no end.
	ValidUntil string       `json:"validUntil,omitempty"`
	Notes      []string     `json:"notes,omitempty"`
	Plans      []CuotasPlan `json:"plans"`
}

// CuotasPlan is the cost of one number of cuotas. The seller pays the
// commission (arancel) plus Financing. Without an Arancel of its own, the
// commission is the provider's credit rate (scripts/fees/factory.js).
type CuotasPlan struct {
	Cuotas    int     `json:"cuotas"`
	Financing float64 `json:"financing"`
	Arancel   float64 `json:"arancel,omitempty"`
}

// "3", "3 cuotas", "3 cuotas*".
var cuotasCountRE = regexp.MustCompile(`(?i)^(\d{1,2})(?:\s+cuotas)?\s*\**$`)

// CuotasTable reads the one table whose first column is titled countHeader
// and that has a column titled rateHeader. It returns the rate per number of
// cuotas.
func CuotasTable(doc *goquery.Document, countHeader, rateHeader string) (map[int]float64, error) {
	var found *goquery.Selection
	col, matches := -1, 0
	doc.Find("table").Each(func(_ int, table *goquery.Selection) {
		head := table.Find("tr").First().Find("th, td")
		if !strings.EqualFold(CleanText(head.First().Text()), countHeader) {
			return
		}
		head.Each(func(i int, cell *goquery.Selection) {
			if strings.EqualFold(CleanText(cell.Text()), rateHeader) {
				found, col = table, i
				matches++
			}
		})
	})
	if matches != 1 {
		return nil, fmt.Errorf("%d tables with columns %q and %q, want 1", matches, countHeader, rateHeader)
	}
	out := map[int]float64{}
	var rowErr error
	found.Find("tr").Slice(1, goquery.ToEnd).EachWithBreak(func(_ int, tr *goquery.Selection) bool {
		cells := tr.Find("th, td")
		m := cuotasCountRE.FindStringSubmatch(CleanText(cells.First().Text()))
		if m == nil {
			return true
		}
		n, _ := strconv.Atoi(m[1])
		if _, dup := out[n]; dup {
			rowErr = fmt.Errorf("two rows for %d cuotas", n)
			return false
		}
		out[n], rowErr = ParseRate(CleanText(cells.Eq(col).Text()))
		if rowErr != nil {
			rowErr = fmt.Errorf("%d cuotas: %w", n, rowErr)
		}
		return rowErr == nil
	})
	if rowErr != nil {
		return nil, rowErr
	}
	return out, nil
}

// CuotasPlans returns the plans for the mapped counts, in order. A missing
// count is an error, and so is a rate outside its band or one that does not
// rise with the number of cuotas: both mean the scraper read another column.
func CuotasPlans(financing map[int]float64, counts []int, arancel float64) ([]CuotasPlan, error) {
	var plans []CuotasPlan
	last := 0.0
	for _, n := range counts {
		v, ok := financing[n]
		if !ok {
			return nil, fmt.Errorf("no financing cost for %d cuotas", n)
		}
		name := fmt.Sprintf("costo financiero en %d cuotas", n)
		if err := CheckRange(name, v, 0.5*float64(n), math.Min(10*float64(n), 80)); err != nil {
			return nil, err
		}
		if v <= last {
			return nil, fmt.Errorf("%s: %.2f%% is not above the cost of fewer cuotas (%.2f%%)", name, v, last)
		}
		last = v
		plans = append(plans, CuotasPlan{Cuotas: n, Financing: v, Arancel: arancel})
	}
	return plans, nil
}

// SetCuotas writes c into the entity and reports whether it changed.
func SetCuotas(entity *Entity, c *Cuotas) bool {
	if reflect.DeepEqual(entity.Cuotas, c) {
		fmt.Println("  Cuotas already current")
		return false
	}
	fmt.Printf("  Updating %s cuotas: %+v\n", entity.ID, c.Plans)
	entity.Cuotas = c
	return true
}
