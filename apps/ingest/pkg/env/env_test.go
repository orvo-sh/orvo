package env

import (
	"os"
	"path/filepath"
	"testing"
)

func TestReadsSecretsFromFiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "secret")
	if err := os.WriteFile(path, []byte("from-file\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ORVO_TEST_SECRET_FILE", path)

	if got := MustString("ORVO_TEST_SECRET"); got != "from-file" {
		t.Fatalf("expected the file's trimmed contents, got %q", got)
	}

	t.Setenv("ORVO_TEST_SECRET", "from-env")
	if got := MustString("ORVO_TEST_SECRET"); got != "from-env" {
		t.Fatalf("expected the variable to win over its file, got %q", got)
	}
}

func TestUnreadableSecretFileFailsStartup(t *testing.T) {
	t.Setenv("ORVO_TEST_SECRET_FILE", filepath.Join(t.TempDir(), "missing"))
	defer func() {
		if recover() == nil {
			t.Fatal("expected a missing secret file to panic instead of using the fallback")
		}
	}()
	GetString("ORVO_TEST_SECRET", "fallback")
}
