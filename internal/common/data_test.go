package common

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
)

// fixtureJSON is a stand-in for data.json that includes every key the file
// actually uses (entity fields, including logoUrl and optional apiDocs, and
// every fee field). SaveData must write it back unchanged. A struct field
// that is missing drops that key on the round-trip and fails this test.
const fixtureJSON = `[
    {
        "id": "mercadopago",
        "name": "Mercado Pago",
        "type": "Agregador (Fintech)",
        "color": "bg-mercadopago-primary",
        "textColor": "text-mercadopago-primary",
        "logo": "MP",
        "logoUrl": "assets/logos/mercadopago.svg",
        "feeUrl": "https://www.mercadopago.com.ar/ayuda/2779#tabla1",
        "apiUrl": "https://api.mercadopago.com/v1/payment_methods",
        "apiDocs": "https://www.mercadopago.com.ar/developers/es/docs/your-integrations",
        "hasApi": true,
        "lastUpdated": "2026-02-14T12:00:00Z",
        "fees": [
            {
                "concept": "Point - Débito",
                "term": "En el momento",
                "rate": "3.25% + IVA"
            },
            {
                "concept": "QR",
                "term": "En el momento",
                "rate": "0.80% - 6.29% + IVA (según medio)"
            }
        ],
        "ratesByProvince": {
            "Buenos Aires": [
                {
                    "concept": "Point - Débito",
                    "term": "En el momento",
                    "rate": "3.25% + IVA"
                }
            ],
            "Santa Fe": [
                {
                    "concept": "Point - Débito",
                    "term": "En el momento",
                    "rate": "3.05% + IVA"
                }
            ]
        }
    },
    {
        "id": "bna",
        "name": "Payway (vía BNA)",
        "type": "Procesador · arancel máximo publicado",
        "ratesAreMaximum": true,
        "color": "bg-bna-primary",
        "textColor": "text-bna-primary",
        "logo": "BNA",
        "logoUrl": "assets/logos/bna.svg",
        "feeUrl": "https://ayuda.payway.com.ar/cobros/plazos-acreditacion-y-comisiones",
        "apiUrl": "N/A — BNA ofrece terminales Payway",
        "hasApi": false,
        "lastUpdated": "2026-02-14T12:00:00Z",
        "notes": [
            "Crédito con American Express: hasta 2,8 % + IVA."
        ],
        "fees": [
            {
                "concept": "Débito (Terminal/QR)",
                "term": "1 día hábil",
                "rate": "1.4% + IVA"
            }
        ],
        "cuotas": {
            "url": "https://ayuda.payway.com.ar/cobros/cuotas/cuotas-payway",
            "term": "1 día hábil",
            "notes": [
                "Costos de cuotas vigentes desde el 30 de mar de 2026."
            ],
            "plans": [
                {
                    "cuotas": 3,
                    "financing": 14.47,
                    "arancel": 2
                },
                {
                    "cuotas": 6,
                    "financing": 23.61
                }
            ]
        }
    }
]
`

func TestRatesUseDotDecimal(t *testing.T) {
	raw := readRepoDataJSON(t)
	if path := os.Getenv("RATES_JSON"); path != "" {
		var err error
		raw, err = os.ReadFile(path)
		if err != nil {
			t.Fatalf("reading %s: %v", path, err)
		}
	}
	var entities []Entity
	if err := json.Unmarshal(raw, &entities); err != nil {
		t.Fatalf("parsing rates: %v", err)
	}
	for _, entity := range entities {
		for _, fee := range entity.Fees {
			if strings.Contains(fee.Rate, ",") {
				t.Errorf("%s %q rate %q uses a comma. Call common.NormalizeDecimalSeparator and write 3.25%%, not 3,25%%.", entity.ID, fee.Concept, fee.Rate)
			}
		}
	}
}

func TestSaveDataRoundTripPreservesEveryField(t *testing.T) {
	repoRaw := readRepoDataJSON(t)
	assertFixtureCoversDataJSON(t, repoRaw, []byte(fixtureJSON))

	dir := t.TempDir()
	t.Chdir(dir)
	if err := os.WriteFile(DataFile, []byte(fixtureJSON), 0o644); err != nil {
		t.Fatalf("writing fixture: %v", err)
	}

	data, err := LoadData()
	if err != nil {
		t.Fatalf("LoadData: %v", err)
	}
	if err := SaveData(data); err != nil {
		t.Fatalf("SaveData: %v", err)
	}

	saved, err := os.ReadFile(DataFile)
	if err != nil {
		t.Fatalf("reading saved data: %v", err)
	}

	want := decodeJSON(t, []byte(fixtureJSON))
	got := decodeJSON(t, saved)

	if dropped := droppedFields("$", want, got); len(dropped) > 0 {
		t.Fatalf("SaveData dropped fields: %s", strings.Join(dropped, ", "))
	}
	if !reflect.DeepEqual(want, got) {
		t.Fatalf("SaveData changed the fixture\nwant: %s\ngot:  %s", fixtureJSON, saved)
	}
}

// assertFixtureCoversDataJSON fails when data.json grows a key the fixture
// does not round-trip. That key would otherwise be dropped by SaveData with
// no test coverage.
func assertFixtureCoversDataJSON(t *testing.T, repoRaw, fixtureRaw []byte) {
	t.Helper()
	repoEntity, repoFee := collectKeys(t, repoRaw)
	fixEntity, fixFee := collectKeys(t, fixtureRaw)

	var missing []string
	for _, key := range sortedKeys(repoEntity) {
		if !fixEntity[key] {
			missing = append(missing, "entity."+key)
		}
	}
	for _, key := range sortedKeys(repoFee) {
		if !fixFee[key] {
			missing = append(missing, "fee."+key)
		}
	}
	if len(missing) > 0 {
		t.Fatalf("fixture is missing data.json fields: %s", strings.Join(missing, ", "))
	}
}

func readRepoDataJSON(t *testing.T) []byte {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			raw, err := os.ReadFile(filepath.Join(dir, "data.json"))
			if err != nil {
				t.Fatalf("reading data.json: %v", err)
			}
			return raw
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatal("could not find repo data.json (no go.mod above the test)")
		}
		dir = parent
	}
}

func collectKeys(t *testing.T, raw []byte) (entity, fee map[string]bool) {
	t.Helper()
	var docs []map[string]any
	if err := json.Unmarshal(raw, &docs); err != nil {
		t.Fatalf("parsing json: %v", err)
	}
	entity = map[string]bool{}
	fee = map[string]bool{}
	for _, doc := range docs {
		for key := range doc {
			entity[key] = true
		}
		fees, ok := doc["fees"].([]any)
		if !ok {
			continue
		}
		for _, item := range fees {
			fields, ok := item.(map[string]any)
			if !ok {
				t.Fatalf("fee entry is %T, want object", item)
			}
			for key := range fields {
				fee[key] = true
			}
		}
	}
	return entity, fee
}

func droppedFields(path string, want, got any) []string {
	var dropped []string
	switch expected := want.(type) {
	case map[string]any:
		actual, ok := got.(map[string]any)
		if !ok {
			return []string{path + " (value is no longer an object)"}
		}
		for _, key := range sortedKeys(expected) {
			child := path + "." + key
			value, exists := actual[key]
			if !exists {
				dropped = append(dropped, child)
				continue
			}
			dropped = append(dropped, droppedFields(child, expected[key], value)...)
		}
	case []any:
		actual, ok := got.([]any)
		if !ok {
			return []string{path + " (value is no longer an array)"}
		}
		if len(actual) != len(expected) {
			return []string{fmt.Sprintf("%s (len %d, want %d)", path, len(actual), len(expected))}
		}
		for i := range expected {
			dropped = append(dropped, droppedFields(fmt.Sprintf("%s[%d]", path, i), expected[i], actual[i])...)
		}
	}
	return dropped
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for key := range m {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func decodeJSON(t *testing.T, raw []byte) any {
	t.Helper()
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatalf("parsing json: %v", err)
	}
	return v
}
