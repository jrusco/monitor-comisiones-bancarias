package common

import (
	"fmt"
	"io"
	"net/http"
	"time"
)

// browserUserAgent is a current desktop Chrome UA. Mercado Pago's help pages
// omit the fee tables when the client only sends "Mozilla/5.0".
const browserUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

var httpClient = &http.Client{Timeout: 45 * time.Second}

// maxPageBytes caps how much of a response FetchPage reads. The largest fee
// page today is about 160 KB, so 10 MiB leaves room while stopping a runaway
// or hostile response from filling memory. A variable so tests can lower it.
var maxPageBytes int64 = 10 << 20

func FetchPage(url string) (string, error) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return "", fmt.Errorf("creating request: %w", err)
	}
	req.Header.Set("User-Agent", browserUserAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", "es-AR,es;q=0.9,en;q=0.8")
	// Provider pages are always read fresh: ask caches to revalidate.
	req.Header.Set("Cache-Control", "no-cache")
	req.Header.Set("Pragma", "no-cache")

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("fetching %s: %w", url, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("HTTP %d from %s", resp.StatusCode, url)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxPageBytes+1))
	if err != nil {
		return "", fmt.Errorf("reading response: %w", err)
	}
	if int64(len(body)) > maxPageBytes {
		return "", fmt.Errorf("response from %s exceeds %d bytes", url, maxPageBytes)
	}
	return string(body), nil
}
