package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// manualOnly rejects a Banco Nación updater that fetches or writes rates.
// The command must leave data.json alone: the Fiserv tariff hosts 404, and
// the 29 Jun 2021 BCRA note is not a tariff after DNU 70/2023 art. 19.
func manualOnly(src string) error {
	banned := []string{
		"FetchPage",
		"SaveData",
		"LoadData",
		"fiservargentina.com",
		"bcra.gob.ar",
	}
	for _, needle := range banned {
		if strings.Contains(src, needle) {
			return &bannedSource{needle: needle}
		}
	}
	return nil
}

type bannedSource struct{ needle string }

func (e *bannedSource) Error() string {
	return "cmd/update-bna references " + e.needle + ". Banco Nación has no current public tariff. Do not fetch Fiserv or the repealed BCRA caps, and do not call LoadData or SaveData. Leave the stored rates and lastUpdated unchanged (issue #44)."
}

func TestUpdaterStaysManual(t *testing.T) {
	path := "main.go"
	if env := os.Getenv("BNA_SOURCE"); env != "" {
		path = env
	}
	src, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("reading %s: %v", path, err)
	}
	if err := manualOnly(string(src)); err != nil {
		t.Fatal(err)
	}
}

func TestRunningUpdaterDoesNotWriteDataJSON(t *testing.T) {
	dir := t.TempDir()
	original := []byte("{\"id\":\"bna\",\"lastUpdated\":\"2026-02-14T12:00:00Z\"}\n")
	if err := os.WriteFile(filepath.Join(dir, "data.json"), original, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	main()
	got, err := os.ReadFile("data.json")
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(original) {
		t.Fatalf("Banco Nación updater wrote data.json\nbefore: %s\nafter:  %s", original, got)
	}
}
