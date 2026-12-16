package runtime

import (
	"net"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/pkg/env"
)

// Healthcheck reads only this service's listener setting, never its database,
// broker, or exporter configuration. The probe is always local to the container.
func Healthcheck(service string) bool {
	if len(os.Args) != 2 || os.Args[1] != "healthcheck" {
		return false
	}
	var port string
	switch service {
	case "ingest":
		port = env.GetString("INGEST_HTTP_PORT", "4318")
	case "telemetry-writer":
		_, p, err := net.SplitHostPort(env.GetString("WRITER_HTTP_ADDR", "0.0.0.0:4319"))
		if err != nil {
			os.Exit(1)
		}
		port = p
	default:
		os.Exit(1)
	}
	numeric, err := strconv.Atoi(port)
	if err != nil || numeric < 1 || numeric > 65535 {
		os.Exit(1)
	}
	client := http.Client{Timeout: 3 * time.Second}
	response, err := client.Get("http://" + net.JoinHostPort("127.0.0.1", port) + "/ready")
	if err != nil {
		os.Exit(1)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		os.Exit(1)
	}
	return true
}
