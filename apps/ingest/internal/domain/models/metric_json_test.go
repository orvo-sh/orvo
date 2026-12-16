package models

import (
	"encoding/json"
	"math"
	"testing"
)

func TestMetricJSONPreservesNonFiniteFields(t *testing.T) {
	nan, positive, negative := math.NaN(), math.Inf(1), math.Inf(-1)
	input := MetricPoint{MetricName: "IEEE metric", ValueDouble: &nan, HistogramSum: &positive, HistogramMin: &negative, HistogramMax: &nan, HistogramExplicitBounds: []float64{1.25, positive, negative, nan}, Exemplars: []MetricExemplar{{Value: positive}, {Value: nan}}}
	data, err := json.Marshal(input)
	if err != nil {
		t.Fatal(err)
	}
	var actual MetricPoint
	if err := json.Unmarshal(data, &actual); err != nil {
		t.Fatal(err)
	}
	if actual.MetricName != input.MetricName || actual.ValueDouble == nil || !math.IsNaN(*actual.ValueDouble) || actual.HistogramSum == nil || !math.IsInf(*actual.HistogramSum, 1) || actual.HistogramMin == nil || !math.IsInf(*actual.HistogramMin, -1) || actual.HistogramMax == nil || !math.IsNaN(*actual.HistogramMax) {
		t.Fatal("special scalar fields changed in transport")
	}
	if len(actual.HistogramExplicitBounds) != 4 || actual.HistogramExplicitBounds[0] != 1.25 || !math.IsInf(actual.HistogramExplicitBounds[1], 1) || !math.IsInf(actual.HistogramExplicitBounds[2], -1) || !math.IsNaN(actual.HistogramExplicitBounds[3]) {
		t.Fatal("histogram bounds changed in transport")
	}
	if len(actual.Exemplars) != 2 || !math.IsInf(actual.Exemplars[0].Value, 1) || !math.IsNaN(actual.Exemplars[1].Value) {
		t.Fatal("exemplars changed in transport")
	}
}
