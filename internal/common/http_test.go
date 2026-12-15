package common

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestFetchPageRejectsBodyOverLimit(t *testing.T) {
	old := maxPageBytes
	maxPageBytes = 16
	t.Cleanup(func() { maxPageBytes = old })

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(strings.Repeat("a", 17)))
	}))
	defer srv.Close()

	if _, err := FetchPage(srv.URL); err == nil || !strings.Contains(err.Error(), "exceeds 16 bytes") {
		t.Fatalf("FetchPage error = %v, want a size-limit error", err)
	}
}

func TestFetchPageReturnsBodyAtLimit(t *testing.T) {
	old := maxPageBytes
	maxPageBytes = 16
	t.Cleanup(func() { maxPageBytes = old })

	want := strings.Repeat("a", 16)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(want))
	}))
	defer srv.Close()

	got, err := FetchPage(srv.URL)
	if err != nil {
		t.Fatalf("FetchPage: %v", err)
	}
	if got != want {
		t.Fatalf("FetchPage = %q, want %q", got, want)
	}
}
