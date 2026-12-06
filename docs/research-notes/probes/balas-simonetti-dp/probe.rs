//! Probe for the `balas-simonetti-dp` research note.
//!
//! Implements the shipped POPMUSIC window splice and two window schedules over the same
//! Held-Karp path DP, so the schedule is the only thing that varies between runs.
//!
//! See `docs/research-notes/balas-simonetti-dp.md` for the decision and the result tables.
//!
//! # Usage
//!
//! ```text
//! probe <instance.tsp> <window> <stride> <max_passes> [seed_tour_file]
//! ```
//!
//! `stride >= window` selects the shipped two-offset tiling; a smaller stride selects the
//! slide. `seed_tour_file` is a `teeline solve` text output; the last line is read as a
//! space-separated 1-based city list. Omit it to start from nearest neighbour.
//!
//! # Reproducing the note
//!
//! ```bash
//! rustc -O -o /tmp/probe probe.rs
//!
//! # Anchor: must print 8098, 23498, 3064 for the three instances below.
//! for i in berlin52 kroA100 a280; do
//!   /tmp/probe data/tsplib/$i.tsp 14 99 4
//! done
//!
//! # Standalone table.
//! /tmp/probe data/tsplib/dsj1000.tsp 14 99 4
//! /tmp/probe data/tsplib/dsj1000.tsp 14 1 6
//!
//! # 2opt-seeded table.
//! teeline solve 2opt -i data/tsplib/dsj1000.tsp | tail -1 > /tmp/seed2opt_dsj1000.txt
//! /tmp/probe data/tsplib/dsj1000.tsp 16 99 6 /tmp/seed2opt_dsj1000.txt
//! /tmp/probe data/tsplib/dsj1000.tsp 16 1 6 /tmp/seed2opt_dsj1000.txt
//!
//! # Ceiling table.
//! teeline solve vns -i data/tsplib/dsj1000.tsp | tail -1 > /tmp/seedvns_dsj1000.txt
//! /tmp/probe data/tsplib/dsj1000.tsp 20 99 4 /tmp/seedvns_dsj1000.txt
//! ```

use std::env;
use std::fs;
use std::time::Instant;

/// Matches the shipped solver's acceptance tolerance, so an unchanged interior order
/// compares identically instead of trading rounding ulps between overlapping windows.
const IMPROVEMENT_EPS: f64 = 1e-6;

/// TSPLIB `EUC_2D` rounds to the nearest integer.
fn nint(x: f64) -> f64 {
    (x + 0.5).floor()
}

fn parse_tsplib(path: &str) -> Vec<(f64, f64)> {
    let text = fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e:?}", path));
    let mut coords = Vec::new();
    let mut in_section = false;
    for line in text.lines() {
        let t = line.trim();
        if t.starts_with("NODE_COORD_SECTION") {
            in_section = true;
            continue;
        }
        if !in_section {
            continue;
        }
        if t.is_empty() || t.starts_with("EOF") {
            break;
        }
        let f: Vec<&str> = t.split_whitespace().collect();
        if f.len() < 3 {
            continue;
        }
        let x: f64 = f[1].parse().expect("x");
        let y: f64 = f[2].parse().expect("y");
        coords.push((x, y));
    }
    coords
}

fn matrix(coords: &[(f64, f64)]) -> Vec<f64> {
    let n = coords.len();
    let mut d = vec![0.0; n * n];
    for i in 0..n {
        for j in 0..n {
            if i == j {
                continue;
            }
            let dx = coords[i].0 - coords[j].0;
            let dy = coords[i].1 - coords[j].1;
            d[i * n + j] = nint((dx * dx + dy * dy).sqrt());
        }
    }
    d
}

fn tour_len(tour: &[usize], d: &[f64], n: usize) -> f64 {
    let mut total = 0.0;
    for i in 0..tour.len() {
        total += d[tour[i] * n + tour[(i + 1) % tour.len()]];
    }
    total
}

/// Nearest neighbour from city 0, lowest index on ties.
fn nearest_neighbor(d: &[f64], n: usize) -> Vec<usize> {
    let mut visited = vec![false; n];
    let mut tour = Vec::with_capacity(n);
    let mut cur = 0usize;
    visited[0] = true;
    tour.push(0);
    for _ in 1..n {
        let mut best = usize::MAX;
        let mut best_d = f64::INFINITY;
        for j in 0..n {
            if visited[j] {
                continue;
            }
            let dij = d[cur * n + j];
            if dij < best_d {
                best_d = dij;
                best = j;
            }
        }
        visited[best] = true;
        tour.push(best);
        cur = best;
    }
    tour
}

/// Cheapest open path from `start` through exactly the `m` interior nodes, ending at
/// `end`. Local index layout matches `src/tsp/held_karp.rs`: `0..m` interior, `m` start,
/// `m + 1` end.
fn held_karp_path(matrix: &[f64], m: usize) -> Option<(f64, Vec<usize>)> {
    let stride = m + 2;
    let d = |a: usize, b: usize| matrix[a * stride + b];
    if m == 0 {
        return Some((d(0, 1), Vec::new()));
    }
    let states = 1usize << m;
    let mut dp = vec![f64::INFINITY; states * m];
    for i in 0..m {
        dp[(1 << i) * m + i] = d(m, i);
    }
    for mask in 1..states {
        for last in 0..m {
            let cur = dp[mask * m + last];
            if !cur.is_finite() || mask & (1 << last) == 0 {
                continue;
            }
            for next in 0..m {
                if mask & (1 << next) != 0 {
                    continue;
                }
                let cand = cur + d(last, next);
                let slot = (mask | (1 << next)) * m + next;
                if cand < dp[slot] {
                    dp[slot] = cand;
                }
            }
        }
    }
    let full = states - 1;
    let mut best = f64::INFINITY;
    let mut best_last = usize::MAX;
    for last in 0..m {
        let cand = dp[full * m + last] + d(last, m + 1);
        if cand < best {
            best = cand;
            best_last = last;
        }
    }
    if !best.is_finite() {
        return None;
    }

    // Walk the equality chain backwards. Integer distances make the 1e-9 tolerance exact
    // in practice; it exists because the recurrence sums were widened to f64.
    let mut order = vec![0usize; m];
    let mut mask = full;
    let mut last = best_last;
    for slot in (0..m).rev() {
        order[slot] = last;
        let target = dp[mask * m + last];
        let prev_mask = mask ^ (1 << last);
        if prev_mask == 0 {
            break;
        }
        let mut found = None;
        for prev in 0..m {
            if prev_mask & (1 << prev) == 0 {
                continue;
            }
            if (dp[prev_mask * m + prev] + d(prev, last) - target).abs() < 1e-9 {
                found = Some(prev);
                break;
            }
        }
        match found {
            Some(p) => {
                mask = prev_mask;
                last = p;
            }
            None => break,
        }
    }
    Some((best, order))
}

/// Re-optimizes one window in place. Mirrors the shipped `optimize_window`.
fn optimize_window(tour: &mut [usize], d: &[f64], n: usize, start: usize, window: usize) -> bool {
    let interior_len = window - 2;
    let stride = window;
    let mut positions = Vec::with_capacity(window);
    for k in 0..window {
        positions.push(tour[(start + k) % n]);
    }
    let mut local = vec![0usize; stride];
    for a in 0..stride {
        local[a] = if a < interior_len {
            positions[a + 1]
        } else if a == interior_len {
            positions[0]
        } else {
            positions[positions.len() - 1]
        };
    }
    let mut m = vec![0.0; stride * stride];
    for a in 0..stride {
        for b in 0..stride {
            m[a * stride + b] = if local[a] == local[b] {
                0.0
            } else {
                d[local[a] * n + local[b]]
            };
        }
    }

    // Current open path, summed left to right in the same f64 order as the DP so an
    // unchanged interior order compares bit-identically.
    let mut current = m[interior_len * stride];
    for i in 1..interior_len {
        current += m[(i - 1) * stride + i];
    }
    current += m[(interior_len - 1) * stride + (interior_len + 1)];

    let Some((candidate, order)) = held_karp_path(&m, interior_len) else {
        return false;
    };
    if order.iter().enumerate().all(|(i, &p)| p == i) {
        return false;
    }
    let epsilon = IMPROVEMENT_EPS * current.abs().max(1.0);
    if candidate >= current - epsilon {
        return false;
    }
    for (offset, &p) in order.iter().enumerate() {
        tour[(start + 1 + offset) % n] = positions[1 + p];
    }
    true
}

/// Window start positions visited in one pass.
fn schedule(n: usize, window: usize, stride: usize) -> Vec<usize> {
    let mut starts = Vec::new();
    if stride >= window {
        // Shipped POPMUSIC: offset 0 for the non-overlapping windows, `window / 2` for the
        // overlapping halves.
        let per_offset = n.div_ceil(window);
        for offset in [0, window / 2] {
            for k in 0..per_offset {
                starts.push((offset + k * window) % n);
            }
        }
    } else {
        let mut s = 0;
        while s < n {
            starts.push(s);
            s += stride;
        }
    }
    starts
}

fn sweep(
    tour: &mut [usize],
    d: &[f64],
    n: usize,
    window: usize,
    stride: usize,
    max_passes: usize,
) -> usize {
    let starts = schedule(n, window, stride);
    let mut passes = 0;
    for _ in 0..max_passes {
        passes += 1;
        let mut improved = false;
        for &start in &starts {
            if optimize_window(tour, d, n, start, window) {
                improved = true;
            }
        }
        if !improved {
            break;
        }
    }
    passes
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 5 {
        eprintln!("usage: probe <instance.tsp> <window> <stride> <max_passes> [seed_tour]");
        std::process::exit(2);
    }
    let path = &args[1];
    let window: usize = args[2].parse().expect("window");
    let stride: usize = args[3].parse().expect("stride");
    let max_passes: usize = args[4].parse().expect("max_passes");

    let coords = parse_tsplib(path);
    let n = coords.len();
    let d = matrix(&coords);

    let mut tour = match args.get(5) {
        None => nearest_neighbor(&d, n),
        Some(seed_path) => {
            let raw = fs::read_to_string(seed_path).expect("seed tour");
            let last = raw.lines().last().expect("seed tour line");
            last.split_whitespace()
                .map(|t| t.parse::<usize>().expect("city id") - 1)
                .collect::<Vec<usize>>()
        }
    };
    assert_eq!(tour.len(), n, "seed tour length mismatch");
    let seed_len = tour_len(&tour, &d, n);

    let started = Instant::now();
    let passes = sweep(&mut tour, &d, n, window, stride, max_passes);
    let elapsed = started.elapsed().as_secs_f64();
    let len = tour_len(&tour, &d, n);

    // FNV-1a over the tour, so a determinism check compares the tour and not just its cost.
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for &c in &tour {
        hash ^= c as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }

    println!(
        "{:<14} n={:<5} seed={:<10.0} result={:<12.0} gain={:>6.2}%  time={:>6.3}s passes={}",
        path.rsplit('/').next().unwrap_or(path),
        n,
        seed_len,
        len,
        (len / seed_len - 1.0) * 100.0,
        elapsed,
        passes
    );
    println!("    tour_hash={hash:016x}");
}
