package billingservice

// reachedThreshold returns the highest usage notification threshold, in percent
// of the included bytes, that usedBytes has reached, or 0 for none.
func reachedThreshold(usedBytes int64, limitBytes int64) int {
	if limitBytes <= 0 {
		return 0
	}
	used := float64(usedBytes) / float64(limitBytes)
	switch {
	case used >= 1:
		return 100
	case used >= 0.85:
		return 85
	case used >= 0.70:
		return 70
	default:
		return 0
	}
}
