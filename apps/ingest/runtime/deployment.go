package runtime

import "fmt"

func selfHostedDeployment(value string) (bool, error) {
	switch value {
	case "", "cloud":
		return false, nil
	case "self-hosted":
		return true, nil
	default:
		return false, fmt.Errorf("ORVO_DEPLOYMENT must be cloud or self-hosted")
	}
}
