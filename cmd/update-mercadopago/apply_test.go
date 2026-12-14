package main

import (
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/jrusco/monitor-comisiones-bancarias/internal/common"
)

// The fixtures are the fee sections of the live pages, read on 2026-12-14,
// still escaped the way Mercado Pago embeds them in a hydration script.
func readFixture(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatalf("reading fixture: %v", err)
	}
	return string(raw)
}

func fixtureRates(t *testing.T) map[string][]common.Fee {
	t.Helper()
	rates, err := scrapePages(readFixture(t, "point-2779.html"), readFixture(t, "qr-3605.html"))
	if err != nil {
		t.Fatalf("scrapePages: %v", err)
	}
	return rates
}

func mercadoPagoFixture() *common.Entity {
	return &common.Entity{
		ID:          mpID,
		LastUpdated: "2026-02-14T12:00:00Z",
		Fees: []common.Fee{
			{Concept: "Point - Débito", Term: "En el momento", Rate: "3.14% + IVA"},
			{Concept: "Point - Crédito", Term: "En el momento", Rate: "6.29% + IVA"},
			{Concept: "Point - Crédito", Term: "10 días", Rate: "4.40% + IVA"},
			{Concept: "QR", Term: "En el momento", Rate: "0.80% - 6.29% + IVA (según medio)"},
		},
	}
}

func rowsOf(debit, credit, credit10, qr string) []common.Fee {
	return []common.Fee{
		{Concept: "Point - Débito", Term: "En el momento", Rate: debit},
		{Concept: "Point - Crédito", Term: "En el momento", Rate: credit},
		{Concept: "Point - Crédito", Term: "10 días", Rate: credit10},
		{Concept: "QR", Term: "En el momento", Rate: qr},
	}
}

func TestEveryJurisdictionHasRows(t *testing.T) {
	rates := fixtureRates(t)
	if len(rates) != 24 {
		t.Fatalf("got %d jurisdictions, want 24", len(rates))
	}
	for _, j := range jurisdictions {
		if len(rates[j]) != len(feeMappings) {
			t.Errorf("%s: %d rows, want %d", j, len(rates[j]), len(feeMappings))
		}
	}
}

// The live pages carry the fee sections inside an inline script, which an
// HTML parser reads as raw text. The fixtures are only the fee sections, so
// wrap them the way the live page does and check nothing changes.
func livePageShell(section string) string {
	return `<!DOCTYPE html><html><head>` +
		`<script nonce="a">window.x = 1 < 2;</script>` +
		`</head><body><div id="root"><p>Costos</p></div>` +
		`<table class="layout"><tr><td>menú</td></tr></table>` +
		`<script nonce="b">_n.ctx.s["nr"].q("{\"pageProps\":{\"body\":\"` + section + `\"}}")</script>` +
		`<script nonce="c">var y = "\u003Cscript\u003E";</script>` +
		`</body></html>`
}

func TestTablesInsideHydrationScriptAreRead(t *testing.T) {
	want := fixtureRates(t)
	got, err := scrapePages(
		livePageShell(readFixture(t, "point-2779.html")),
		livePageShell(readFixture(t, "qr-3605.html")),
	)
	if err != nil {
		t.Fatalf("scrapePages on a full page: %v", err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("full page rates differ from the fee-section rates")
	}
}

// Buenos Aires must stay exactly what the scraper wrote before issue #92.
func TestBuenosAiresUnchanged(t *testing.T) {
	rates := fixtureRates(t)
	want := mercadoPagoFixture().Fees
	if got := rates["Buenos Aires"]; !reflect.DeepEqual(got, want) {
		t.Fatalf("Buenos Aires rows changed\ngot:  %v\nwant: %v", got, want)
	}
}

// One province per Point group, plus Córdoba and Jujuy, which share a Point
// group with others but have their own QR table.
func TestProvinceGroupsReadFromTheirOwnTables(t *testing.T) {
	rates := fixtureRates(t)
	cases := map[string][]common.Fee{
		"Catamarca":              rowsOf("3.07% + IVA", "6.15% + IVA", "4.30% + IVA", "0.80% - 6.15% + IVA (según medio)"),
		"Chaco":                  rowsOf("2.94% + IVA", "5.90% + IVA", "4.13% + IVA", "0.80% - 5.90% + IVA (según medio)"),
		"Ciudad de Buenos Aires": rowsOf("2.99% + IVA", "5.99% + IVA", "4.19% + IVA", "0.80% - 5.99% + IVA (según medio)"),
		"La Rioja":               rowsOf("3.09% + IVA", "6.18% + IVA", "4.33% + IVA", "0.80% - 6.18% + IVA (según medio)"),
		"Río Negro":              rowsOf("3.04% + IVA", "6.09% + IVA", "4.26% + IVA", "0.80% - 6.09% + IVA (según medio)"),
		"Santa Fe":               rowsOf("3.05% + IVA", "6.12% + IVA", "4.28% + IVA", "0.80% - 6.12% + IVA (según medio)"),
		"Córdoba":                rowsOf("3.14% + IVA", "6.29% + IVA", "4.40% + IVA", "0.80% - 6.29% + IVA (según medio)"),
		"Jujuy":                  rowsOf("2.99% + IVA", "5.99% + IVA", "4.19% + IVA", "0.80% - 5.99% + IVA (según medio)"),
	}
	for province, want := range cases {
		if got := rates[province]; !reflect.DeepEqual(got, want) {
			t.Errorf("%s\ngot:  %v\nwant: %v", province, got, want)
		}
	}
}

// La Rioja's Point débito at 2 días is 3,84 %, above its instant rate. It is
// published that way by Mercado Pago (likely a typo on their page). The
// parser must read it as published, not skip or correct it.
func TestLaRiojaDebitTwoDaysKeptAsPublished(t *testing.T) {
	groups, err := parseGroups(readFixture(t, "point-2779.html"))
	if err != nil {
		t.Fatal(err)
	}
	point, err := byProvince("Point", groups)
	if err != nil {
		t.Fatal(err)
	}
	if got := findScrapedFee(point["La Rioja"], "Tarjeta de débito", "2 días"); got != "3.84% + IVA" {
		t.Fatalf("La Rioja débito 2 días = %q, want 3.84%% + IVA as published", got)
	}
}

func TestMissingJurisdictionFails(t *testing.T) {
	point := strings.Replace(readFixture(t, "point-2779.html"), "Santa Fe:", "Santa Fé:", 1)
	if _, err := scrapePages(point, readFixture(t, "qr-3605.html")); err == nil || !strings.Contains(err.Error(), `"Santa Fe" is missing`) {
		t.Fatalf("want a missing Santa Fe error, got %v", err)
	}
}

func TestDuplicatedJurisdictionFails(t *testing.T) {
	qr := strings.Replace(readFixture(t, "qr-3605.html"), "Jujuy:", "Salta:", 1)
	_, err := scrapePages(readFixture(t, "point-2779.html"), qr)
	if err == nil || !strings.Contains(err.Error(), `"Salta" appears more than once`) {
		t.Fatalf("want a duplicate Salta error, got %v", err)
	}
}

func TestOutOfBandRateFails(t *testing.T) {
	point := strings.Replace(readFixture(t, "point-2779.html"), "3,05%", "30,5%", 1)
	_, err := scrapePages(point, readFixture(t, "qr-3605.html"))
	if err == nil || !strings.Contains(err.Error(), "Santa Fe") || !strings.Contains(err.Error(), "outside") {
		t.Fatalf("want an out-of-band Santa Fe error, got %v", err)
	}
}

func TestApplyWritesBuenosAiresAndProvinces(t *testing.T) {
	entity := mercadoPagoFixture()
	rates := fixtureRates(t)
	updated, err := applyProvinceRates(entity, rates)
	if err != nil {
		t.Fatal(err)
	}
	if !updated {
		t.Fatal("adding ratesByProvince should count as an update")
	}
	if !reflect.DeepEqual(entity.Fees, mercadoPagoFixture().Fees) {
		t.Fatalf("top-level fees changed: %v", entity.Fees)
	}
	if len(entity.RatesByProvince) != 24 {
		t.Fatalf("ratesByProvince has %d keys", len(entity.RatesByProvince))
	}
	updated, err = applyProvinceRates(entity, fixtureRates(t))
	if err != nil || updated {
		t.Fatalf("second identical apply: updated=%v err=%v", updated, err)
	}
}

func TestMissingMappedRateDoesNotMarkVerified(t *testing.T) {
	entity := mercadoPagoFixture()
	before := entity.LastUpdated
	rates := fixtureRates(t)
	delete(rates, "Tucumán")

	_, err := applyProvinceRates(entity, rates)
	if err == nil {
		t.Fatal("expected an error when a province is missing")
	}
	if !strings.Contains(err.Error(), "not marked verified") {
		t.Fatalf("error should say the entity was not marked verified, got %v", err)
	}
	if entity.LastUpdated != before {
		t.Fatalf("lastUpdated changed from %s to %s", before, entity.LastUpdated)
	}
	if !reflect.DeepEqual(entity.Fees, mercadoPagoFixture().Fees) || entity.RatesByProvince != nil {
		t.Fatal("entity changed even though a province was missing")
	}
}

// Another real table, or the text "<table" in another script, must not
// stop decoding before the fee tables are HTML.
func TestOtherTablesDoNotStopDecoding(t *testing.T) {
	decoded := decodeFeeHTML(`<table class="layout"></table>` + readFixture(t, "point-2779.html"))
	if !feeHeader.MatchString(decoded) {
		t.Fatal("fee tables were not decoded")
	}
}

func TestQRRangeUsesInstantRowsOnly(t *testing.T) {
	fees := []scrapedFee{
		{paymentType: "Dinero en cuenta", fee: "0,80%", term: "Al instante"},
		{paymentType: "Tarjeta de débito", fee: "0,50%", term: "2 días"},
		{paymentType: "Tarjeta de crédito *", fee: "6,29%", term: "Al instante"},
		{paymentType: "Tarjeta de crédito *", fee: "9,00%", term: "10 días"},
	}
	if got := constructQRFeeRange(fees); got != "0.80% - 6.29% + IVA (según medio)" {
		t.Fatalf("got %q", got)
	}
}
