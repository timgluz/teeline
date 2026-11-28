#!/usr/bin/env python3
"""Check a Tier A benchmark run against the pre-change baseline.

The gate is asymmetric: quality must improve, while CPU and wall time may regress inside the
published budget. Used by the `improve-tabu-search` change, but the thresholds are arguments so
the same checker can guard any solver rewrite.

Inputs:
  --baseline  JSONL run rows (with a `solver` field) or a medians-only JSON summary.
  --candidate JSONL run rows from a fresh benchmark sweep.
  --optima    Optional JSON map, `bench/optima.json`, or a published algorithm shard.
              Without it, gap and 5-point checks are skipped; CPU/memory/status still run.

The candidate must contain exactly `--runs` `ok` rows per instance. A timeout, error, missing
row, wall time at or above the limit, peak RSS above the absolute limit, or peak RSS more than
the allowed increase over the baseline is a hard failure.
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
from pathlib import Path

DEFAULT_LARGE = (
    "berlin52",
    "eil76",
    "kroA100",
    "gr120",
    "ch150",
    "a280",
    "dsj1000",
)


def read_json_or_jsonl(path: Path) -> object:
    text = path.read_text()
    stripped = text.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            pass
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))
    return rows


def median(values: list[float]) -> float | None:
    return statistics.median(values) if values else None


def summarise_rows(rows: list[dict], optima: dict[str, float]) -> dict[str, dict]:
    grouped: dict[str, list[dict]] = {}
    for row in rows:
        grouped.setdefault(str(row["dataset"]), []).append(row)
    out: dict[str, dict] = {}
    for instance, runs in grouped.items():
        ok_runs = [run for run in runs if str(run.get("status", "")) == "ok"]
        costs = [
            float(run["tour_cost"])
            for run in ok_runs
            if run.get("tour_cost") is not None
        ]
        walls = [
            float(run["wall_s"]) for run in ok_runs if run.get("wall_s") is not None
        ]
        rss = [
            float(run["peak_rss_kb"])
            for run in ok_runs
            if run.get("peak_rss_kb") is not None
        ]
        median_cost = median(costs)
        opt = optima.get(instance)
        out[instance] = {
            "runs": len(runs),
            "rows": runs,
            "run_ids": [run.get("run") for run in runs],
            "statuses": [str(run.get("status", "")) for run in runs],
            "tour_cost": median_cost,
            "gap_pct": ((median_cost - opt) / opt * 100.0) if opt and median_cost else None,
            "wall_s": median(walls),
            "peak_rss_kb": median(rss),
            "walls": walls,
            "rss": rss,
        }
    return out


def baseline_summary(
    raw: object, solver: str, optima: dict[str, float], config: str
) -> dict[str, dict]:
    if isinstance(raw, dict):
        instances = raw.get("instances") if isinstance(raw.get("instances"), dict) else raw
        out: dict[str, dict] = {}
        for instance, entry in instances.items():
            if not isinstance(entry, dict):
                continue
            out[str(instance)] = {
                "gap_pct": entry.get("gap_pct"),
                "wall_s": entry.get("wall_s"),
                "peak_rss_kb": entry.get("peak_rss_kb"),
                "tour_cost": entry.get("tour_cost"),
            }
        if out:
            return out
    rows = raw if isinstance(raw, list) else []
    rows = [
        row
        for row in rows
        if str(row.get("solver", "")) == solver
        and str(row.get("config", "default")) == config
    ]
    return summarise_rows(rows, optima)


def load_optima(path: Path | None) -> dict[str, float]:
    if path is None:
        return {}
    raw = json.loads(path.read_text())
    if isinstance(raw, dict) and "results" in raw:
        out = {}
        for instance, entry in raw["results"].items():
            cost = entry.get("optimal_cost")
            if cost is not None:
                out[str(instance)] = float(cost)
        return out
    if isinstance(raw, dict) and "optima" in raw:
        return {
            str(instance): float(entry["cost"])
            for instance, entry in raw["optima"].items()
            if isinstance(entry, dict) and "cost" in entry
        }
    if isinstance(raw, dict):
        return {str(k): float(v) for k, v in raw.items() if isinstance(v, (int, float))}
    raise SystemExit(f"unsupported optima format: {path}")


def validate_ok_rows(rows: list[dict], label: str, failures: list[str]) -> None:
    for run in rows:
        if str(run.get("status", "")) != "ok":
            continue
        for key in ("tour_cost", "wall_s", "peak_rss_kb"):
            value = run.get(key)
            if not isinstance(value, (int, float)) or not math.isfinite(value):
                failures.append(f"{label} run={run.get('run')} has invalid {key}")
                break


def validate_baseline(
    baseline: dict[str, dict], optima: dict[str, float], failures: list[str]
) -> None:
    for instance, entry in baseline.items():
        if optima:
            gap = entry.get("gap_pct")
            if not isinstance(gap, (int, float)) or not math.isfinite(gap):
                failures.append(f"baseline {instance} has invalid gap_pct")
        rss = entry.get("peak_rss_kb")
        if not isinstance(rss, (int, float)) or not math.isfinite(rss):
            failures.append(f"baseline {instance} has invalid peak_rss_kb")


def fmt(value: float | None, suffix: str = "") -> str:
    return "—" if value is None else f"{value:.2f}{suffix}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--optima", type=Path)
    parser.add_argument("--solver", default="tabu")
    parser.add_argument("--config", default="budget")
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument("--large-instances", default=",".join(DEFAULT_LARGE))
    parser.add_argument("--max-gap-regression", type=float, default=0.1)
    parser.add_argument("--min-large-improvement", type=float, default=5.0)
    parser.add_argument("--max-wall", type=float, default=300.0)
    parser.add_argument("--max-rss-mb", type=float, default=512.0)
    parser.add_argument("--max-rss-increase-mb", type=float, default=256.0)
    args = parser.parse_args()

    large = {name.strip() for name in args.large_instances.split(",") if name.strip()}
    optima = load_optima(args.optima)
    baseline_raw = read_json_or_jsonl(args.baseline)
    baseline = baseline_summary(baseline_raw, args.solver, optima, args.config)
    candidate_raw = read_json_or_jsonl(args.candidate)
    if not isinstance(candidate_raw, list):
        raise SystemExit("the candidate must be JSONL run rows")
    candidate_rows = [
        row
        for row in candidate_raw
        if str(row.get("solver", "")) == args.solver
        and str(row.get("config", "default")) == args.config
    ]
    candidate = summarise_rows(candidate_rows, optima)

    failures: list[str] = []
    validate_baseline(baseline, optima, failures)
    validate_ok_rows(candidate_rows, "candidate", failures)
    if isinstance(baseline_raw, list):
        baseline_rows = [
            row
            for row in baseline_raw
            if str(row.get("solver", "")) == args.solver
            and str(row.get("config", "default")) == args.config
        ]
        validate_ok_rows(baseline_rows, "baseline", failures)
    print(
        f"{'instance':10} {'runs':>4} {'base gap':>9} {'new gap':>8} {'delta':>7} "
        f"{'wall':>7} {'rss MB':>7}  result"
    )
    for instance in sorted(candidate):
        runs = candidate[instance]
        base = baseline.get(instance)
        problems: list[str] = []

        if runs["runs"] != args.runs:
            problems.append(f"expected {args.runs} rows, got {runs['runs']}")
        run_ids = runs["run_ids"]
        if any(run_id is None for run_id in run_ids):
            problems.append("missing run id")
        if len(set(run_ids)) != len(run_ids):
            problems.append("duplicate run ids")
        bad_status = [s for s in runs["statuses"] if s != "ok"]
        if bad_status:
            problems.append(f"non-ok rows: {','.join(sorted(set(bad_status)))}")

        for wall in runs["walls"]:
            if wall >= args.max_wall:
                problems.append(f"wall {wall:.1f}s >= {args.max_wall:.0f}s")
                break

        for rss in runs["rss"]:
            if rss > args.max_rss_mb * 1024.0:
                problems.append(f"rss {rss / 1024:.1f} MB > {args.max_rss_mb:.0f} MB")
                break

        if base is None:
            problems.append("no baseline entry")
        else:
            base_rss = base.get("peak_rss_kb")
            if base_rss is not None:
                for rss in runs["rss"]:
                    increase = (rss - base_rss) / 1024.0
                    if increase > args.max_rss_increase_mb:
                        problems.append(
                            f"rss increase {increase:.1f} MB > {args.max_rss_increase_mb:.0f} MB"
                        )
                        break

            base_gap = base.get("gap_pct")
            new_gap = runs["gap_pct"]
            if base_gap is not None and new_gap is not None:
                if new_gap > base_gap + args.max_gap_regression:
                    problems.append(
                        f"gap regressed {base_gap:.2f}% -> {new_gap:.2f}%"
                    )
                if instance in large and base_gap - new_gap < args.min_large_improvement:
                    problems.append(
                        f"large-instance improvement {base_gap - new_gap:.2f} points "
                        f"< {args.min_large_improvement:.1f}"
                    )

        base_gap = base.get("gap_pct") if base else None
        new_gap = runs["gap_pct"]
        delta = (
            f"{base_gap - new_gap:+.2f}"
            if base_gap is not None and new_gap is not None
            else "—"
        )
        print(
            f"{instance:10} {runs['runs']:4} {fmt(base_gap, '%'):>9} {fmt(new_gap, '%'):>8} "
            f"{delta:>7} {fmt(runs['wall_s'], 's'):>7} {fmt((runs['peak_rss_kb'] or 0) / 1024):>7}  "
            f"{'OK' if not problems else 'FAIL: ' + '; '.join(problems)}"
        )
        failures.extend(f"{instance}: {problem}" for problem in problems)

    if not candidate:
        failures.append(
            f"no candidate rows for solver {args.solver!r} config {args.config!r}"
        )
    if not baseline:
        failures.append(
            f"no baseline entries for solver {args.solver!r} config {args.config!r}"
        )

    missing = sorted(set(baseline) - set(candidate))
    if missing:
        failures.append(f"candidate is missing baseline instances: {', '.join(missing)}")

    if failures:
        print("\nFAIL")
        for failure in failures:
            print(f"  - {failure}")
        return 1
    print("\nPASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
