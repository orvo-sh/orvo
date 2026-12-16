package policycache

import (
	"context"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

// A bounded, demand-refreshed cache. Expiry never slides on reads or failures.
// A cold/expired cache fails closed when its authoritative lookup fails.
type Cache[T any] struct {
	mu      sync.Mutex
	entries map[string]entry[T]
	flight  singleflight.Group
	TTL     time.Duration
	Limit   int
}
type entry[T any] struct {
	value   T
	expires time.Time
}

func New[T any](ttl time.Duration, limit int) *Cache[T] {
	return &Cache[T]{entries: make(map[string]entry[T]), TTL: ttl, Limit: limit}
}

func (c *Cache[T]) Get(ctx context.Context, key string, load func(context.Context) (T, error)) (T, error) {
	if c.TTL <= 0 {
		return load(ctx)
	}
	c.mu.Lock()
	e, ok := c.entries[key]
	c.mu.Unlock()
	if ok && time.Now().Before(e.expires) {
		return e.value, nil
	}
	result := c.flight.DoChan(key, func() (any, error) {
		c.mu.Lock()
		e, ok := c.entries[key]
		c.mu.Unlock()
		if ok && time.Now().Before(e.expires) {
			return e.value, nil
		}
		// The first caller may disconnect; bound lookup independently while other
		// callers still await the same result.
		loadCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		value, err := load(loadCtx)
		if err != nil {
			return value, err
		}
		c.mu.Lock()
		defer c.mu.Unlock()
		if len(c.entries) >= c.Limit {
			for k := range c.entries {
				delete(c.entries, k)
				break
			}
		}
		c.entries[key] = entry[T]{value: value, expires: time.Now().Add(c.TTL)}
		return value, nil
	})
	select {
	case <-ctx.Done():
		var zero T
		return zero, ctx.Err()
	case r := <-result:
		if r.Err != nil {
			var zero T
			return zero, r.Err
		}
		return r.Val.(T), nil
	}
}
