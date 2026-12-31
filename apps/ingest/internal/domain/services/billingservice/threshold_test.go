package billingservice

import "testing"

func TestReachedThreshold(t *testing.T) {
	for _, test := range []struct {
		used, limit int64
		want        int
	}{
		{0, 100, 0},
		{69, 100, 0},
		{70, 100, 70},
		{84, 100, 70},
		{85, 100, 85},
		{99, 100, 85},
		{100, 100, 100},
		{250, 100, 100},
		{10, 0, 0},
	} {
		if got := reachedThreshold(test.used, test.limit); got != test.want {
			t.Errorf("reachedThreshold(%d, %d) = %d, want %d", test.used, test.limit, got, test.want)
		}
	}
}
