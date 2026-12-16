package policycache

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestExpiredAuthorizationFailsClosedAndConcurrentMissesShareLookup(t *testing.T) {
	c := New[string](time.Hour, 2)
	var calls atomic.Int32
	started, release := make(chan struct{}), make(chan struct{})
	load := func(context.Context) (string, error) {
		if calls.Add(1) == 1 {
			close(started)
		}
		<-release
		return "authorized", nil
	}
	var wg sync.WaitGroup
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			value, err := c.Get(context.Background(), "fingerprint", load)
			if err != nil || value != "authorized" {
				t.Errorf("lookup: %q %v", value, err)
			}
		}()
	}
	<-started
	close(release)
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatalf("lookups=%d", calls.Load())
	}
	c.mu.Lock()
	e := c.entries["fingerprint"]
	e.expires = time.Now().Add(-time.Second)
	c.entries["fingerprint"] = e
	c.mu.Unlock()
	unavailable := errors.New("database unavailable")
	if _, err := c.Get(context.Background(), "fingerprint", func(context.Context) (string, error) { return "", unavailable }); !errors.Is(err, unavailable) {
		t.Fatalf("expired authorization must not be served: %v", err)
	}
	for _, key := range []string{"second", "third", "fourth"} {
		if _, err := c.Get(context.Background(), key, func(context.Context) (string, error) { return "allowed", nil }); err != nil {
			t.Fatal(err)
		}
	}
	if len(c.entries) > 2 {
		t.Fatalf("unbounded cache: %d", len(c.entries))
	}
}
