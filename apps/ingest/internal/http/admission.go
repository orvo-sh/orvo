package ingesthttp

import (
	"net/http"
	"time"
)

const (
	defaultMaxConcurrentRequests = 16
	// Long enough to smooth a burst, short enough to stay well inside the
	// server's read timeout.
	admissionWait = time.Second
)

// admission bounds how many requests are handled at once, and with them the
// decoded payloads held in memory. A request that finds every slot taken waits
// briefly before it is told to retry; its body is not read while it waits.
type admission struct {
	slots chan struct{}
	wait  time.Duration
}

func newAdmission(limit int, wait time.Duration) admission {
	return admission{slots: make(chan struct{}, limit), wait: wait}
}

func (a admission) limit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		timeout := time.NewTimer(a.wait)
		defer timeout.Stop()

		select {
		case a.slots <- struct{}{}:
			defer func() { <-a.slots }()
			next.ServeHTTP(writer, request)
		case <-timeout.C:
			writer.Header().Set("Retry-After", "1")
			writer.WriteHeader(http.StatusServiceUnavailable)
		case <-request.Context().Done():
		}
	})
}
