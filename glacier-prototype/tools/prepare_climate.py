#!/usr/bin/env python3
"""MeteoSwiss Swiss area-mean temperature -> summer (JJA) series for the web (standard library only).

Reads  data/climate/climate-data-swissmean_regSwiss_1.4.txt   MeteoSwiss CHTM 1.4, tab separated,
                                                             'NA' = no value. Never modified.
Writes data-web/temperature_ch_summer.json   [year, anomaly °C, JJA mean °C] for 1915-2026
       data-web/climate.json                 lists the series file

Column 'time' = year, column 'jja' = mean temperature June-August of that year.
Anomaly = jja minus the mean jja of 1961-1990 (all 30 years must be present).
Missing values stay null; nothing is filled in.

Run in glacier-prototype/:  python3 tools/prepare_climate.py
"""
import hashlib, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'climate', 'climate-data-swissmean_regSwiss_1.4.txt')
OUT = os.path.join(ROOT, 'data-web')
Y0, Y1 = 1915, 2026
R0, R1 = 1961, 1990


def main():
    before = hashlib.md5(open(SRC, 'rb').read()).hexdigest()
    lines = open(SRC, encoding='utf-8').read().splitlines()
    head = next(i for i, l in enumerate(lines) if l.startswith('time\t'))
    cols = lines[head].split('\t')
    it, ij = cols.index('time'), cols.index('jja')
    created = next((l.split(':', 1)[1].strip() for l in lines[:head] if l.startswith('Creation date')), '')
    jja = {}
    for l in lines[head + 1:]:
        f = l.split('\t')
        if len(f) < len(cols) or not f[it].strip().isdigit():
            continue
        v = f[ij].strip()
        jja[int(f[it])] = None if v in ('NA', '') else float(v)

    ref = [jja.get(y) for y in range(R0, R1 + 1)]
    assert all(v is not None for v in ref), 'reference period 1961-1990 incomplete'
    mean = sum(ref) / len(ref)

    values, missing = [], []
    for y in range(Y0, Y1 + 1):
        t = jja.get(y)
        if t is None:
            missing.append(y)
        values.append([y, None if t is None else round(t - mean, 2), t])

    ser = dict(
        id='ch_summer', label='Switzerland summer temperature', unit='°C', kind='anomaly',
        reference='1961–1990', reference_mean_c=round(mean, 3),
        source='MeteoSwiss, Swiss area-mean temperature (JJA), CHTM 1.4',
        doi='10.18751/Climate/Timeseries/CHTM/1.4', source_created=created,
        columns=['year', 'anomaly_c', 'jja_c'],
        method='jja = mean temperature June-August, area mean of Switzerland (MeteoSwiss); '
               'anomaly = jja minus the 1961-1990 mean of jja; missing values stay null',
        missing_years=missing, values=values)
    with open(os.path.join(OUT, 'temperature_ch_summer.json'), 'w', encoding='utf-8') as f:
        json.dump(ser, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, 'climate.json'), 'w', encoding='utf-8') as f:
        json.dump(dict(note='Temperature series for the timeline and the Climate mode (built by tools/prepare_climate.py).',
                       series=['temperature_ch_summer.json']), f, ensure_ascii=False, indent=2)
    assert hashlib.md5(open(SRC, 'rb').read()).hexdigest() == before, 'source changed'
    print(f'reference 1961-1990 JJA mean {mean:.3f} °C; {len(values)} years, missing {missing or "none"}')
    print('latest', values[-1])


if __name__ == '__main__':
    main()
