// BNA Fee Updater
//
// Banco Nación has no current public tariff. The Fiserv hosts 404, and the
// 29 Jun 2021 BCRA cap note is not a source: DNU 70/2023 art. 19 repealed
// those caps. This command does not read or write data.json. The stored
// rates (0.8% + IVA débito, 1.8% + IVA crédito) and lastUpdated
// (2026-02-14T12:00:00Z) stay as last manually verified.
package main

import "fmt"

func main() {
	fmt.Println("BNA Fee Updater")
	fmt.Println("No current public tariff. Skipping Banco Nación.")
	fmt.Println("Leaving the manually verified rates and lastUpdated 2026-02-14T12:00:00Z unchanged.")
	fmt.Println("::warning title=BNA has no source::Banco Nación is manual. Rates and lastUpdated were not modified.")
}
