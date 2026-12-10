package helpers

import (
	"bytes"
	"compress/gzip"
	"net/http/httptest"
	"testing"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
)

func TestReadOTLPBodyLimitsWireAndDecodedBytes(t *testing.T) {
	const limit = 512
	body := bytes.Repeat([]byte("x"), limit)
	largeBody := bytes.Repeat([]byte("x"), limit+1)
	zip := func(payload []byte) []byte {
		var out bytes.Buffer
		writer := gzip.NewWriter(&out)
		if _, err := writer.Write(payload); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		return out.Bytes()
	}
	for _, tc := range []struct {
		name     string
		encoding string
		wire     []byte
		want     apperr.Error
	}{
		{name: "identity at limit", encoding: "identity", wire: body},
		{name: "identity over limit", encoding: "identity", wire: largeBody, want: errs.ErrPayloadTooLarge},
		{name: "gzip at limit", encoding: "gzip", wire: zip(body)},
		{name: "gzip decoded over limit", encoding: "gzip", wire: zip(largeBody), want: errs.ErrPayloadTooLarge},
		{name: "nested gzip decoded over limit", encoding: "gzip, gzip", wire: zip(zip(largeBody)), want: errs.ErrPayloadTooLarge},
		{name: "malformed gzip", encoding: "gzip", wire: []byte("not gzip"), want: errs.ErrMalformedPayload},
		{name: "unsupported encoding", encoding: "br", wire: body, want: errs.ErrUnsupportedContentEncoding},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest("POST", "/", bytes.NewReader(tc.wire))
			request.Header.Set("Content-Encoding", tc.encoding)
			got, appErr := readOTLPBody(httptest.NewRecorder(), request, limit)
			if tc.want == nil {
				if appErr != nil || !bytes.Equal(got, body) {
					t.Fatalf("got %d bytes, error %v; want %d bytes", len(got), appErr, len(body))
				}
			} else if got != nil || !apperr.Is(appErr, tc.want) {
				t.Fatalf("got %d bytes, error %v; want %v", len(got), appErr, tc.want)
			}
		})
	}
}
