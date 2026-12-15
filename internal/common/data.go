package common

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
)

const (
	DataFile  = "data.json"
	IndexFile = "index.html"
)

type Fee struct {
	Concept string `json:"concept"`
	Term    string `json:"term"`
	Rate    string `json:"rate"`
}

type Entity struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
	// RatesAreMaximum marks published ceilings (Payway's "Arancel Máximo"),
	// not the fee every merchant pays. The page labels them as such.
	RatesAreMaximum bool   `json:"ratesAreMaximum,omitempty"`
	Color           string `json:"color"`
	TextColor       string `json:"textColor"`
	Logo            string `json:"logo"`
	LogoURL         string `json:"logoUrl,omitempty"`
	FeeURL          string `json:"feeUrl,omitempty"`
	APIURL          string `json:"apiUrl"`
	APIDocs         string `json:"apiDocs,omitempty"`
	HasAPI          bool   `json:"hasApi"`
	LastUpdated     string `json:"lastUpdated,omitempty"`
	// Notes are short source conditions shown under the provider's fee
	// table. A scraper that writes them must rebuild them on every run.
	Notes []string `json:"notes,omitempty"`
	Fees  []Fee    `json:"fees"`
	// RatesByProvince holds Mercado Pago's rows for each of the 24
	// jurisdictions, keyed by the name its fee pages use. Fees stay equal
	// to the Buenos Aires rows so every other consumer keeps working.
	RatesByProvince map[string][]Fee `json:"ratesByProvince,omitempty"`
	// Cuotas is absent when the provider does not publish its financing cost.
	Cuotas *Cuotas `json:"cuotas,omitempty"`
}

func LoadData() ([]Entity, error) {
	raw, err := os.ReadFile(DataFile)
	if err != nil {
		return nil, fmt.Errorf("reading %s: %w", DataFile, err)
	}
	var data []Entity
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, fmt.Errorf("parsing %s: %w", DataFile, err)
	}
	return data, nil
}

func SaveData(data []Entity) error {
	raw, err := json.MarshalIndent(data, "", "    ")
	if err != nil {
		return fmt.Errorf("marshalling data: %w", err)
	}
	// Unescape HTML entities that json.Marshal escapes (e.g. & < >)
	output := strings.ReplaceAll(string(raw), "\\u0026", "&")
	output = strings.ReplaceAll(output, "\\u003c", "<")
	output = strings.ReplaceAll(output, "\\u003e", ">")
	if err := os.WriteFile(DataFile, []byte(output+"\n"), 0644); err != nil {
		return fmt.Errorf("writing %s: %w", DataFile, err)
	}
	return nil
}

func FindEntityByID(data []Entity, id string) *Entity {
	for i := range data {
		if data[i].ID == id {
			return &data[i]
		}
	}
	return nil
}

func FindFee(fees []Fee, concept, term string) *Fee {
	for i := range fees {
		if fees[i].Concept == concept && fees[i].Term == term {
			return &fees[i]
		}
	}
	return nil
}

func UpdateFee(fee *Fee, newRate string) bool {
	if fee.Rate != newRate {
		fmt.Printf("  Updating '%s' (%s): '%s' -> '%s'\n", fee.Concept, fee.Term, fee.Rate, newRate)
		fee.Rate = newRate
		return true
	}
	fmt.Printf("  Fee '%s' (%s) already current: '%s'\n", fee.Concept, fee.Term, fee.Rate)
	return false
}

func NormalizeDecimalSeparator(s string) string {
	return strings.ReplaceAll(s, ",", ".")
}
