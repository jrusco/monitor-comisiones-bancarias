package main

import (
	"os"
	"regexp"
	"testing"
)

func TestPatternsCompileUnderRE2(t *testing.T) {
	for _, mapping := range feeMappings {
		for _, pat := range mapping.ratePatterns {
			if _, err := regexp.Compile(pat); err != nil {
				t.Fatalf("pattern %q: %v. Go regexp is RE2 and has no lookahead. Rewrite the pattern without (?! or ?=", pat, err)
			}
		}
	}
	if extra := os.Getenv("RE2_EXTRA_PATTERN"); extra != "" {
		if _, err := regexp.Compile(extra); err != nil {
			t.Fatalf("pattern %q: %v. Go regexp is RE2 and has no lookahead. Rewrite the pattern without (?! or ?=", extra, err)
		}
	}
}
