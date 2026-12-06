---
id: "stochastic_hill"
name: "Stochastic Hill Climbing"
version: "1.0.1"
typeBadge: "Heuristic — local search"
description: "Iterative improvement with random restarts. Each step applies a random perturbation to the current tour; the new tour is accepted if it is better."
hasExplainer: true
---

# Stochastic Hill Climbing

<!-- The #benchmarks anchor is rendered by AlgorithmBenchmarks, not by a heading in this file. -->
<!-- markdownlint-disable MD051 -->
| | |
| --- | --- |
| **Alias** | `stochastic_hill` |
| **Type** | Heuristic — local search |
| **Complexity** | O(epochs · n) |
| **Auto-seeds from** | `shuffle` (random tour) |
| **Benchmarks** | [published results ↓](#benchmarks) |

## Description

Iterative improvement with random restarts. Each step applies a random perturbation to the current tour; the new tour is accepted if it is better. When no improvement is found for `platoo_epochs` consecutive steps, the solver restarts from a fresh random tour. The best tour seen across all restarts is returned.

Auto-expands to `pipeline(shuffle, stochastic_hill)`.

## Options

| Flag              | Description                              | Default |
|-------------------|------------------------------------------|---------|
| `--epochs`        | Maximum iterations total (0 = unlimited) | 0       |
| `--platoo_epochs` | Steps without improvement before restart | —       |
| `--seed`          | Fixed RNG seed for reproducible runs      | system entropy |

## Usage

```bash
teeline solve stochastic_hill -i ./data/tsplib/berlin52.tsp
teeline solve stochastic_hill -i ./data/tsplib/berlin52.tsp --epochs=1000
teeline solve stochastic_hill -i ./data/tsplib/berlin52.tsp --platoo_epochs=50
teeline solve stochastic_hill -i ./data/tsplib/berlin52.tsp --seed 7
```

## References

- *AIMA*, Chapter 4.1 — Local Search and Optimization Problems
- [Hill climbing (Wikipedia)](https://en.wikipedia.org/wiki/Hill_climbing)

## Changelog

| Version | Date | Change |
| --- | --- | --- |
| 1.0.1 | 6&nbsp;Dec&nbsp;2026 | Added the shared RNG `--seed` option for reproducible runs. |
