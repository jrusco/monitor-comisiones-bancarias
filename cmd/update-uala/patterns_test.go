package main

import (
	"regexp"
	"testing"
)

func TestPatternsCompileUnderRE2(t *testing.T) {
	groups := []struct {
		name    string
		prefix  string
		patterns []string
	}{
		{name: "debit", prefix: "(?i)", patterns: debitRatePatterns},
		{name: "credit", prefix: "(?i)", patterns: creditRatePatterns},
		{name: "link", patterns: linkRatePatterns},
		{name: "link page", patterns: linkPagePatterns},
	}
	for _, group := range groups {
		for _, pat := range group.patterns {
			if _, err := regexp.Compile(group.prefix + pat); err != nil {
				t.Fatalf("%s pattern %q: %v. Go regexp is RE2 and has no lookahead. Rewrite the pattern without (?! or ?=", group.name, pat, err)
			}
		}
	}
}
