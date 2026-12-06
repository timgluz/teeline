# Research probes

Re-runnable probes for algorithm research. A probe answers one quality question end to end
before anything is written into `src/`, which is the rule in
[`../lessons.md`](../lessons.md) lesson 1.

Each probe is a single-file Rust program with no crate dependencies. Nothing here is part of
the build, the CLI, or the benchmark harness: `cargo` does not see these files, and the
pre-commit hook does not compile them.

Run one with:

```bash
rustc -O -o /tmp/probe <probe>/probe.rs
/tmp/probe --help
```

Each probe's module doc comment records the exact commands that produced the numbers in its
research note, so a reader can re-check a declined decision instead of trusting it.

A probe is kept after the session ends even when the candidate is declined. The note records
the decision, the probe records how it was reached.
