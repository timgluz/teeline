#!/usr/bin/env bats
# End-to-end CLI tests for the `solve` subcommand.
# Run: ./tests/bats/bin/bats tests/e2e/solve.bats
# Requires the debug binary to be built first: cargo build

setup() {
    REPO_ROOT="$( cd "$( dirname "$BATS_TEST_FILENAME" )/../.." >/dev/null 2>&1 && pwd )"
    BIN="$REPO_ROOT/target/debug/teeline"
    GR17="$REPO_ROOT/tests/fixtures/gr17.tsp"
    BERLIN52="$REPO_ROOT/tests/fixtures/berlin52.tsp"
}

# ---------------------------------------------------------------------------
# Happy path — solver produces valid output
# ---------------------------------------------------------------------------

@test "solve nn exits 0 and prints cost on first line" {
    # Redirect stderr so tracing logs don't mix into $output.
    run bash -c "\"$BIN\" solve nn -i \"$GR17\" 2>/dev/null"
    [ "$status" -eq 0 ]
    # First line: "<float> <0|1>"
    echo "$output" | head -1 | grep -E '^[0-9]+\.[0-9]+ [01]$'
}

@test "solve 2opt exits 0 (auto-expands to nn → 2opt)" {
    run "$BIN" solve 2opt -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve gls exits 0 (auto-expands to nn → gls)" {
    run "$BIN" solve gls -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve gls --no-seed exits 0" {
    run "$BIN" solve gls --no-seed -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve guided_local_search exits 0" {
    run "$BIN" solve guided_local_search -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve gls rejects out-of-range alpha" {
    run "$BIN" solve gls --alpha 2.0 -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "alpha"
}

@test "solve gls accepts --gls_max_cities override" {
    run "$BIN" solve gls --gls_max_cities 1000 -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve gls rejects --gls_max_cities 0" {
    run "$BIN" solve gls --gls_max_cities 0 -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "max_cities"
}

@test "solve vns exits 0 (auto-expands to nn → vns)" {
    run "$BIN" solve vns --epochs 50 -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve vns --no-seed exits 0" {
    run "$BIN" solve vns --no-seed --epochs 50 -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve variable_neighborhood_search exits 0" {
    run "$BIN" solve variable_neighborhood_search --epochs 50 -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve vns --seed is reproducible" {
    first=$(bash -c "\"$BIN\" solve vns --seed 7 --epochs 50 -i \"$BERLIN52\" 2>/dev/null")
    second=$(bash -c "\"$BIN\" solve vns --seed 7 --epochs 50 -i \"$BERLIN52\" 2>/dev/null")
    [ "$first" = "$second" ]
}

@test "solve vns rejects --n_nearest 0" {
    run "$BIN" solve vns --n_nearest 0 -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "n_nearest"
}

@test "solve ruin_recreate exits 0 (auto-expands to nn → ruin_recreate)" {
    run bash -c "\"$BIN\" solve ruin_recreate --epochs 2000 -i \"$GR17\" 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | head -1 | grep -E '^[0-9]+\.[0-9]+ [01]$'
}

@test "solve rr --no-seed exits 0" {
    run bash -c "\"$BIN\" solve rr --no-seed --epochs 2000 -i \"$BERLIN52\" 2>/dev/null"
    [ "$status" -eq 0 ]
}

@test "solve RR is case-insensitive" {
    run bash -c "\"$BIN\" solve RR --epochs 2000 -i \"$GR17\" 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | head -1 | grep -E '^[0-9]+\.[0-9]+ [01]$'
}

@test "solve ruin_recreate --seed is reproducible" {
    first=$(bash -c "\"$BIN\" solve ruin_recreate --seed 7 --epochs 2000 -i \"$BERLIN52\" 2>/dev/null")
    second=$(bash -c "\"$BIN\" solve ruin_recreate --seed 7 --epochs 2000 -i \"$BERLIN52\" 2>/dev/null")
    [ "$first" = "$second" ]
}

@test "solve ruin_recreate rejects --epochs 0" {
    run "$BIN" solve ruin_recreate --epochs 0 -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "epochs"
}

@test "solve softassign exits 0 (constructive, no auto prefix)" {
    run bash -c "\"$BIN\" solve softassign -i \"$GR17\" 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | head -1 | grep -E '^[0-9]+\.[0-9]+ [01]$'
}

@test "solve softassign --no-seed exits 0" {
    run "$BIN" solve softassign --no-seed -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve sinkhorn exits 0" {
    run "$BIN" solve sinkhorn -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve softassign rejects --tau_steps 0" {
    run "$BIN" solve softassign --tau_steps 0 -i "$GR17"
    [ "$status" -ne 0 ]
    [[ "$output" == *"tau_steps"* ]]
}

@test "solve softassign rejects --sinkhorn_sweeps 0" {
    run "$BIN" solve softassign --sinkhorn_sweeps 0 -i "$GR17"
    [ "$status" -ne 0 ]
    [[ "$output" == *"sinkhorn_sweeps"* ]]
}

@test "pipeline --config runs a softassign stage" {
    run bash -c "\"$BIN\" pipeline --config \"$REPO_ROOT/tests/fixtures/pipeline_softassign.toml\" -i \"$BERLIN52\" 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | head -1 | grep -E '^[0-9]+\.[0-9]+ [01]$'
}

@test "solve classic preset exits 0" {
    run "$BIN" solve classic -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve fast preset exits 0" {
    run "$BIN" solve fast -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve nn --no-seed exits 0" {
    run "$BIN" solve nn --no-seed -i "$GR17"
    [ "$status" -eq 0 ]
}

@test "solve nn reads from stdin when -i is omitted" {
    run bash -c "\"$BIN\" solve nn < \"$GR17\""
    [ "$status" -eq 0 ]
}

# ---------------------------------------------------------------------------
# Error cases
# ---------------------------------------------------------------------------

@test "solve unknown solver exits non-0" {
    run "$BIN" solve bogus -i "$GR17"
    [ "$status" -ne 0 ]
}

@test "solve rejects --config flag" {
    run "$BIN" solve nn "--config=foo.toml" -i "$GR17"
    [ "$status" -ne 0 ]
}

@test "solve sa rejects out-of-range cooling_rate" {
    run "$BIN" solve sa --cooling_rate 5.0 -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "cooling_rate"
}

@test "solve sa rejects non-numeric cooling_rate" {
    run "$BIN" solve sa --cooling_rate abc -i "$GR17"
    [ "$status" -ne 0 ]
}

@test "solve nn rejects n_nearest=0" {
    run "$BIN" solve nn --n_nearest 0 -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "n_nearest"
}

# ---------------------------------------------------------------------------
# --output-format=json
# ---------------------------------------------------------------------------

@test "solve nn --output-format=json exits 0" {
    run bash -c "\"$BIN\" solve nn -i \"$GR17\" --output-format=json 2>/dev/null"
    [ "$status" -eq 0 ]
}

@test "solve nn --output-format=json outputs valid JSON with cost and route" {
    run bash -c "\"$BIN\" solve nn -i \"$GR17\" --output-format=json 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | python3 -c "import sys,json; d=json.load(sys.stdin); assert 'cost' in d and 'route' in d"
}

@test "solve nn --output-format=json route is an array of integers" {
    run bash -c "\"$BIN\" solve nn -i \"$GR17\" --output-format=json 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | python3 -c "import sys,json; d=json.load(sys.stdin); assert all(isinstance(x,int) for x in d['route'])"
}

@test "solve --output-format=json does not regress text default" {
    run bash -c "\"$BIN\" solve nn -i \"$GR17\" 2>/dev/null"
    [ "$status" -eq 0 ]
    echo "$output" | head -1 | grep -E '^[0-9]+\.[0-9]+ [01]$'
}

# ---------------------------------------------------------------------------
# Shared RNG seed
# ---------------------------------------------------------------------------

@test "solve pso --seed is reproducible" {
    first=$(bash -c "\"$BIN\" solve pso --seed 7 --epochs 20 -i \"$BERLIN52\" 2>/dev/null")
    second=$(bash -c "\"$BIN\" solve pso --seed 7 --epochs 20 -i \"$BERLIN52\" 2>/dev/null")
    [ "$first" = "$second" ]
}

@test "solve nn --seed is a valid no-op" {
    without=$(bash -c "\"$BIN\" solve nn -i \"$GR17\" 2>/dev/null")
    with=$(bash -c "\"$BIN\" solve nn --seed 7 -i \"$GR17\" 2>/dev/null")
    [ "$without" = "$with" ]
}

@test "solve gls rejects an invalid seed" {
    run "$BIN" solve gls --seed nope -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "seed"
}

@test "solve sfc rejects an invalid seed" {
    run "$BIN" solve sfc --seed nope -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "seed"
}

@test "solve insertion rejects an invalid seed" {
    run "$BIN" solve insertion --seed nope -i "$GR17"
    [ "$status" -ne 0 ]
    echo "$output" | grep -i "seed"
}

@test "solve sa and ga --seed are reproducible through the shuffle prefix" {
    for solver in sa ga; do
        first=$(bash -c "\"$BIN\" solve $solver --seed 7 --epochs 20 -i \"$BERLIN52\" 2>/dev/null")
        second=$(bash -c "\"$BIN\" solve $solver --seed 7 --epochs 20 -i \"$BERLIN52\" 2>/dev/null")
        [ "$first" = "$second" ] || return 1
    done
}
