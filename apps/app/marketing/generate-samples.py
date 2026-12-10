"""Regenerate deterministic synthetic telemetry, never production data.

Requires numpy: python -m pip install numpy
Count noise uses numpy.random.Generator.negative_binomial:
https://numpy.org/doc/stable/reference/random/generated/numpy.random.Generator.negative_binomial.html
"""
import json
from pathlib import Path
import numpy as np

rng = np.random.default_rng(472680)
size = 121  # 30-second buckets, one hour including both endpoints
samples = {}


def counts(total, mean, dispersion):
    raw = rng.negative_binomial(dispersion, dispersion / (dispersion + mean))
    # Allocate exact totals without putting a rounding artifact in the last bucket.
    scaled = raw / raw.sum() * total
    values = np.floor(scaled).astype(int)
    remainder = total - values.sum()
    values[np.argsort(-(scaled - values))[:remainder]] += 1
    return values.tolist()


for index, (name, total) in enumerate([
    ('gpt-4.1-mini', 27200000), ('gpt-4.1', 22100000),
    ('claude-sonnet-4-5', 16700000), ('gemini-2.5-flash', 7800000),
]):
    activity = np.ones(size)
    activity *= np.linspace(.7, 1.4, size) if index == 0 else np.linspace(1.3, .75, size)
    if index == 2:
        activity[54:67] *= 1.7
    if index == 3:
        activity[78:] *= 1.9
    samples[name] = counts(total, activity * 100, 22)

for index, (name, total) in enumerate([('ERROR', 1284), ('WARN', 8436)]):
    activity = np.full(size, 2.5 if index == 0 else 43.)
    # Partial failure, retries, intermittent recovery, then sustained recovery.
    if index == 0:
        activity[60:67] = 11
        activity[67:76] = 40
        activity[76:79] = 8
        activity[79:87] = 53
        activity[87:95] = 16
        activity[95:] = 3
    else:
        activity[55:68] = 83
        activity[68:81] = 170
        activity[81:90] = 115
        activity[90:101] = 68
    samples[name] = counts(total, activity, 3.5 if index == 0 else 9)

for name, level, volatility in [('api-01',28.6,3.4),('worker-01',46.8,5.7),('db-01',37.2,2.2),('edge-01',14.6*1024**2,1.5*1024**2),('edge-02',10.2*1024**2,1.2*1024**2)]:
    values = []
    state = level
    for i in range(size):
        target = level
        if name == 'worker-01' and 63 <= i < 89:
            target += 23
        if name == 'db-01' and i >= 70:
            target += 9
        state = .55 * state + .45 * target + rng.normal(0, volatility)
        if rng.random() < .045:
            state += rng.uniform(4, 13) if 'edge' not in name else rng.uniform(2, 5)*1024**2
        values.append(round(max(0, min(99, state)) if 'edge' not in name else max(0, state), 2))
    samples[name] = values

Path(__file__).with_name('samples.json').write_text(json.dumps(samples, separators=(',', ':')) + '\n')
