package env

import (
	"fmt"
	"os"
	"strings"
	"time"
)

// lookup reads key, or the file named by key_FILE when key is empty. Self-hosted
// installs share generated secrets between containers as files.
func lookup(key string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}

	path := strings.TrimSpace(os.Getenv(key + "_FILE"))
	if path == "" {
		return ""
	}

	contents, err := os.ReadFile(path)
	if err != nil {
		panic(fmt.Sprintf("environment variable %q: %v", key+"_FILE", err))
	}

	return strings.TrimSpace(string(contents))
}

func GetString(key string, fallback string) string {
	value := lookup(key)
	if value == "" {
		return fallback
	}

	return value
}

func MustString(key string) string {
	value := lookup(key)
	if value == "" {
		panic(fmt.Sprintf("required environment variable %q is missing", key))
	}

	return value
}

func GetDuration(key string, fallback time.Duration) time.Duration {
	value := lookup(key)
	if value == "" {
		return fallback
	}

	parsed, err := time.ParseDuration(value)
	if err != nil {
		return fallback
	}

	return parsed
}
