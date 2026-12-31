package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProberAuth(t *testing.T) {
	ok := http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) { writer.WriteHeader(http.StatusNoContent) })

	cases := []struct {
		name   string
		token  string
		header string
		want   int
	}{
		{"accepts the configured token", "one", "Bearer one", http.StatusNoContent},
		{"rejects an unknown token", "one", "Bearer nope", http.StatusUnauthorized},
		{"rejects a missing token", "one", "", http.StatusUnauthorized},
		{"rejects a non-bearer scheme", "one", "Basic one", http.StatusUnauthorized},
		{"is disabled without a token", " ", "Bearer anything", http.StatusNotFound},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/v1/uptime/targets", nil)
			if testCase.header != "" {
				request.Header.Set("Authorization", testCase.header)
			}
			response := httptest.NewRecorder()
			NewProberAuth(testCase.token)(ok).ServeHTTP(response, request)
			if response.Code != testCase.want {
				t.Fatalf("got %d, want %d", response.Code, testCase.want)
			}
		})
	}
}
