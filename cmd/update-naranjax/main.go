// Command update-naranjax refreshes the Naranja X row in data.json from the
// fee tables on naranjax.com. Naranja X publishes one table per product:
// the QR page lists money in account, debit and credit; the Tap page lists
// debit and credit. data.json shows debit and credit as one "Tap/QR" row, so
// the scraper fails if the two pages ever disagree.
package main

import (
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

const (
	naranjaxID = "naranjax"
	qrURL      = "https://www.naranjax.com/codigo-qr-comercios"
	tapURL     = "https://www.naranjax.com/cobro-tap-comercios"
	term       = "Inmediata"
)

type feeRow struct {
	medio, plazo string
	rate         float64
}

// parseFeeTable reads the "Medio de pago / Plazo de acreditación / Comisión
// por venta" table. Cells carry data-label attributes, so column order on the
// page does not matter.
func parseFeeTable(html string) ([]feeRow, error) {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(html))
	if err != nil {
		return nil, fmt.Errorf("parsing HTML: %w", err)
	}
	var rows []feeRow
	var rowErr error
	doc.Find("table tr").Each(func(_ int, tr *goquery.Selection) {
		cell := func(label string) string {
			return common.CleanText(tr.Find(`td[data-label="` + label + `"]`).Text())
		}
		medio, plazo, comision := cell("Medio de pago"), cell("Plazo de acreditación"), cell("Comisión por venta")
		if medio == "" || comision == "" {
			return
		}
		rate, err := common.ParseRate(comision)
		if err != nil && rowErr == nil {
			rowErr = fmt.Errorf("%s: %w", medio, err)
		}
		rows = append(rows, feeRow{medio: medio, plazo: plazo, rate: rate})
	})
	if rowErr != nil {
		return nil, rowErr
	}
	if len(rows) == 0 {
		return nil, fmt.Errorf("no \"Comisión por venta\" table found")
	}
	return rows, nil
}

// findRate returns the immediate-settlement rate for the row whose payment
// method contains medio ("débito", "crédito", "dinero en cuenta").
func findRate(rows []feeRow, medio string) (float64, error) {
	for _, r := range rows {
		if !strings.Contains(strings.ToLower(r.medio), medio) {
			continue
		}
		if !strings.EqualFold(r.plazo, term) {
			return 0, fmt.Errorf("%s settles %q, but data.json shows %q", r.medio, r.plazo, term)
		}
		return r.rate, nil
	}
	return 0, fmt.Errorf("no %q row", medio)
}

type rates struct {
	debit, credit, account float64
}

func scrapeQR(html string) (rates, error) {
	rows, err := parseFeeTable(html)
	if err != nil {
		return rates{}, fmt.Errorf("QR page: %w", err)
	}
	var r rates
	if r.account, err = findRate(rows, "dinero en cuenta"); err != nil {
		return rates{}, fmt.Errorf("QR page: %w", err)
	}
	if r.debit, err = findRate(rows, "débito"); err != nil {
		return rates{}, fmt.Errorf("QR page: %w", err)
	}
	if r.credit, err = findRate(rows, "crédito"); err != nil {
		return rates{}, fmt.Errorf("QR page: %w", err)
	}
	return r, nil
}

// checkTap compares the Tap page with the QR page's card rates.
func checkTap(html string, qr rates) error {
	rows, err := parseFeeTable(html)
	if err != nil {
		return fmt.Errorf("Tap page: %w", err)
	}
	for _, c := range []struct {
		medio string
		want  float64
	}{{"débito", qr.debit}, {"crédito", qr.credit}} {
		got, err := findRate(rows, c.medio)
		if err != nil {
			return fmt.Errorf("Tap page: %w", err)
		}
		if got != c.want {
			return fmt.Errorf("Tap charges %.2f%% for %s and QR %.2f%%; data.json shows them as one Tap/QR row. Split the row", got, c.medio, c.want)
		}
	}
	return nil
}

func (r rates) validate() error {
	for _, err := range []error{
		common.CheckRange("débito", r.debit, 0.3, 3),
		common.CheckRange("crédito", r.credit, 1, 9),
		common.CheckRange("QR dinero en cuenta", r.account, 0.3, 1.5),
	} {
		if err != nil {
			return err
		}
	}
	return nil
}

func (r rates) values() []common.FeeValue {
	return []common.FeeValue{
		{Concept: "Débito (Tap/QR)", Term: term, Rate: common.RateLabel(r.debit)},
		{Concept: "Crédito (Tap/QR)", Term: term, Rate: common.RateLabel(r.credit)},
		{Concept: "QR (Dinero en cuenta)", Term: term, Rate: common.RateLabel(r.account)},
	}
}

// notes are rebuilt on every run, so they never outlive the source.
var notes = []string{
	"Cobros con Tap (el celular como terminal) y QR desde la app Naranja X. La plata se acredita en la cuenta Naranja X.",
	"Naranja X cobra con Nave, la plataforma de Banco Galicia, pero publica tasas propias.",
}

func run() error {
	fmt.Printf("Fetching Naranja X QR fees from %s\n", qrURL)
	qrHTML, err := common.FetchPage(qrURL)
	if err != nil {
		return err
	}
	scraped, err := scrapeQR(qrHTML)
	if err != nil {
		return err
	}
	fmt.Printf("Fetching Naranja X Tap fees from %s\n", tapURL)
	tapHTML, err := common.FetchPage(tapURL)
	if err != nil {
		return err
	}
	if err := checkTap(tapHTML, scraped); err != nil {
		return err
	}
	if err := scraped.validate(); err != nil {
		return err
	}
	fmt.Printf("  Débito %.2f%%, crédito %.2f%%, QR dinero en cuenta %.2f%%\n", scraped.debit, scraped.credit, scraped.account)

	data, err := common.LoadData()
	if err != nil {
		return err
	}
	entity := common.FindEntityByID(data, naranjaxID)
	if entity == nil {
		return fmt.Errorf("entity %q not found in %s", naranjaxID, common.DataFile)
	}
	updated, err := common.ApplyFees(entity, scraped.values(), notes)
	if err != nil {
		return err
	}
	entity.LastUpdated = time.Now().UTC().Format(time.RFC3339)
	if err := common.SaveData(data); err != nil {
		return err
	}
	if updated {
		fmt.Println("Naranja X rates updated in data.json.")
	} else {
		fmt.Println("Rates unchanged; lastUpdated refreshed.")
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Printf("ERROR: %v. Naranja X was not marked verified.\n", err)
		os.Exit(1)
	}
}
