package runtime

import (
	"context"
	"strings"
	"testing"
)

func TestInvalidDeploymentFailsBeforeConnecting(t *testing.T) {
	for _, config := range []Config{
		{Deployment: "selfhost"},
		{Deployment: "self-hosted", RetentionDays: 0},
		{Deployment: "self-hosted", RetentionDays: 3651},
	} {
		err := Run(context.Background(), config)
		if err == nil || (!strings.Contains(err.Error(), "ORVO_DEPLOYMENT") && !strings.Contains(err.Error(), "SELF_HOSTED_RETENTION_DAYS")) {
			t.Fatalf("expected configuration error, got %v", err)
		}
	}
}
