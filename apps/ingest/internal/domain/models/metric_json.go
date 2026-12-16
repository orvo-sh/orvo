package models

import (
	"encoding/json"
	"math"
	"strconv"
)

// OTLP doubles can be NaN or infinities. Keep them lossless through the durable
// JSON envelope using string tokens; ordinary samples stay JSON numbers.
type queueFloat float64

func (f queueFloat) MarshalJSON() ([]byte, error) {
	value := float64(f)
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return json.Marshal(strconv.FormatFloat(value, 'g', -1, 64))
	}
	return json.Marshal(value)
}
func (f *queueFloat) UnmarshalJSON(data []byte) error {
	var value float64
	if len(data) > 0 && data[0] == '"' {
		var text string
		if err := json.Unmarshal(data, &text); err != nil {
			return err
		}
		parsed, err := strconv.ParseFloat(text, 64)
		if err != nil {
			return err
		}
		value = parsed
	} else if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	*f = queueFloat(value)
	return nil
}

type metricPointAlias MetricPoint
type metricPointJSON struct {
	*metricPointAlias
	ValueDouble             *queueFloat
	HistogramSum            *queueFloat
	HistogramMin            *queueFloat
	HistogramMax            *queueFloat
	HistogramExplicitBounds []queueFloat
}

func metricPointWire(p *MetricPoint) metricPointJSON {
	var bounds []queueFloat
	if p.HistogramExplicitBounds != nil {
		bounds = make([]queueFloat, len(p.HistogramExplicitBounds))
		for i, value := range p.HistogramExplicitBounds {
			bounds[i] = queueFloat(value)
		}
	}
	return metricPointJSON{(*metricPointAlias)(p), (*queueFloat)(p.ValueDouble), (*queueFloat)(p.HistogramSum), (*queueFloat)(p.HistogramMin), (*queueFloat)(p.HistogramMax), bounds}
}
func (p MetricPoint) MarshalJSON() ([]byte, error) { return json.Marshal(metricPointWire(&p)) }
func (p *MetricPoint) UnmarshalJSON(data []byte) error {
	wire := metricPointWire(p)
	if err := json.Unmarshal(data, &wire); err != nil {
		return err
	}
	p.ValueDouble = (*float64)(wire.ValueDouble)
	p.HistogramSum = (*float64)(wire.HistogramSum)
	p.HistogramMin = (*float64)(wire.HistogramMin)
	p.HistogramMax = (*float64)(wire.HistogramMax)
	p.HistogramExplicitBounds = nil
	if wire.HistogramExplicitBounds != nil {
		p.HistogramExplicitBounds = make([]float64, len(wire.HistogramExplicitBounds))
		for i, value := range wire.HistogramExplicitBounds {
			p.HistogramExplicitBounds[i] = float64(value)
		}
	}
	return nil
}

type metricExemplarAlias MetricExemplar
type metricExemplarJSON struct {
	*metricExemplarAlias
	Value queueFloat
}

func (e MetricExemplar) MarshalJSON() ([]byte, error) {
	return json.Marshal(metricExemplarJSON{(*metricExemplarAlias)(&e), queueFloat(e.Value)})
}
func (e *MetricExemplar) UnmarshalJSON(data []byte) error {
	wire := metricExemplarJSON{(*metricExemplarAlias)(e), queueFloat(e.Value)}
	if err := json.Unmarshal(data, &wire); err != nil {
		return err
	}
	e.Value = float64(wire.Value)
	return nil
}
