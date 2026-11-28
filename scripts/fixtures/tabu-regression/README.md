# Tabu regression-check fixtures

Synthetic run rows for `scripts/check-benchmark-regression.py`. The baseline is 20% on
`large1` and 1% on `small1`; `candidate-ok` is 10% and 1%. The other candidates each break
one gate: gap regression, wall time, absolute peak RSS, peak-RSS increase, non-ok status, and
a missing row.

Run the self-check with `--min-large-improvement 0` for baseline-vs-baseline, and with the
default 5 for the candidate fixtures.
