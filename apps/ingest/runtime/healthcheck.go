package runtime

import (
	"net/http"
	"os"
	"time"
)

// Healthcheck supports distroless Docker images without a shell or curl.
func Healthcheck(port string) bool {
	if len(os.Args) != 2 || os.Args[1] != "healthcheck" {
		return false
	}
	client := http.Client{Timeout: 3 * time.Second}
	response, err := client.Get("http://127.0.0.1:" + port + "/ready")
	if err != nil {
		os.Exit(1)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		os.Exit(1)
	}
	return true
}
