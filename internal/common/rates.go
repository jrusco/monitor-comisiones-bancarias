package common

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var rateRE = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*%`)

// CleanText collapses whitespace, including no-break spaces, to single spaces.
func CleanText(s string) string {
	return strings.Join(strings.Fields(strings.NewReplacer(" ", " ", " ", " ").Replace(s)), " ")
}

// ParseRate returns the first percentage in text: "Hasta 1,53% + IVA" -> 1.53.
func ParseRate(text string) (float64, error) {
	m := rateRE.FindStringSubmatch(text)
	if m == nil {
		return 0, fmt.Errorf("no rate in %q", text)
	}
	v, err := strconv.ParseFloat(NormalizeDecimalSeparator(m[1]), 64)
	if err != nil {
		return 0, fmt.Errorf("rate %q: %w", text, err)
	}
	return v, nil
}

// RateLabel is the data.json form of a rate: 1.53 -> "1.53% + IVA".
func RateLabel(v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64) + "% + IVA"
}

// PctES formats a rate for Spanish prose like scripts/fees.js does:
// 6.75 -> "6,75 %", with a no-break space before the sign.
func PctES(v float64) string {
	return strings.ReplaceAll(strconv.FormatFloat(v, 'f', -1, 64), ".", ",") + " %"
}

// CheckRange rejects a scraped rate outside [min, max]. A rate far from the
// expected band usually means the scraper read the wrong cell.
func CheckRange(name string, v, min, max float64) error {
	if v < min || v > max {
		return fmt.Errorf("%s: scraped %.2f%%, outside the expected %.1f-%.1f%% band", name, v, min, max)
	}
	return nil
}

// FeeValue is one data.json fee row a scraper refreshes.
type FeeValue struct {
	Concept, Term, Rate string
}

// ApplyFees writes each value into the existing data.json fee with the same
// concept and term, and replaces the entity notes. A missing row is an error:
// the scraper must not invent rows or leave a stale one marked verified.
func ApplyFees(entity *Entity, values []FeeValue, notes []string) (bool, error) {
	updated := false
	for _, v := range values {
		fee := FindFee(entity.Fees, v.Concept, v.Term)
		if fee == nil {
			return false, fmt.Errorf("data.json %s has no fee %q (%s)", entity.ID, v.Concept, v.Term)
		}
		if UpdateFee(fee, v.Rate) {
			updated = true
		}
	}
	if strings.Join(entity.Notes, "\n") != strings.Join(notes, "\n") {
		fmt.Printf("  Updating %s notes\n", entity.ID)
		entity.Notes = notes
		updated = true
	}
	return updated, nil
}
