package middleware

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	httphelpers "github.com/orvo-sh/orvo/apps/ingest/internal/http/helpers"
)

// NewProberAuth admits requests carrying the uptime prober token as a bearer
// token. Without a token configured, uptime endpoints answer 404, so a
// deployment without a prober exposes nothing.
func NewProberAuth(token string) func(http.Handler) http.Handler {
	token = strings.TrimSpace(token)
	expected := sha256.Sum256([]byte(token))

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
			if token == "" {
				httphelpers.WriteAppErr(writer, errs.ErrUptimeNotConfigured)
				return
			}
			presented, found := strings.CutPrefix(request.Header.Get("Authorization"), "Bearer ")
			digest := sha256.Sum256([]byte(presented))
			if !found || presented == "" || subtle.ConstantTimeCompare(digest[:], expected[:]) != 1 {
				httphelpers.WriteAppErr(writer, errs.ErrInvalidProberToken)
				return
			}
			next.ServeHTTP(writer, request)
		})
	}
}
