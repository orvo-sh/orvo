package ingesthttp

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestAdmissionWaitsForASlotThenAsksForARetry(t *testing.T) {
	entered := make(chan struct{})
	release := make(chan struct{})
	blocking := http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		entered <- struct{}{}
		<-release
		writer.WriteHeader(http.StatusOK)
	})
	serve := func(handler http.Handler) <-chan *httptest.ResponseRecorder {
		done := make(chan *httptest.ResponseRecorder, 1)
		go func() {
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/v1/logs", nil))
			done <- recorder
		}()
		return done
	}

	// With every slot taken for longer than the wait, the client is told to retry.
	impatient := newAdmission(1, 10*time.Millisecond).limit(blocking)
	first := serve(impatient)
	<-entered
	rejected := <-serve(impatient)
	if rejected.Code != http.StatusServiceUnavailable || rejected.Header().Get("Retry-After") == "" {
		t.Fatalf("expected a retryable 503, got %d", rejected.Code)
	}
	release <- struct{}{}
	if response := <-first; response.Code != http.StatusOK {
		t.Fatalf("admitted request: got %d", response.Code)
	}

	// A request that arrives while every slot is taken runs once one frees up.
	patient := newAdmission(1, time.Minute).limit(blocking)
	first = serve(patient)
	<-entered
	second := serve(patient)
	release <- struct{}{}
	<-entered
	release <- struct{}{}
	if a, b := <-first, <-second; a.Code != http.StatusOK || b.Code != http.StatusOK {
		t.Fatalf("expected both requests to succeed, got %d and %d", a.Code, b.Code)
	}
}
