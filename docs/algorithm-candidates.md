# Algorithm candidates

A shared research backlog for solvers we might add to Teeline. Check this table before
researching a new algorithm, and update the row when a decision is made — the point is to
avoid investigating the same idea twice.

This is not a roadmap: `proposed` means worth a look, not scheduled work.

Jump to: [accepted](#accepted) · [proposed](#proposed) · [hold](#hold) · [declined](#declined) · [implemented](#implemented).

## States

| State | Meaning |
| --- | --- |
| `accepted` | Approved for implementation; `comments` names the issue/PR. |
| `proposed` | Worth investigating; no decision yet. |
| `hold` | Not now; `comments` records what would unblock it. |
| `declined` | Investigated and rejected; `comments` records why. |
| `implemented` | Shipped; `comments` records the merged PRs and the solver docs. |

## Candidates

### Accepted

| algorithm_id | algo family | state | short description | references | comments |
| --- | --- | --- | --- | --- | --- |
| `softassign-sinkhorn` | relaxation | accepted | Successor-form softassign: Sinkhorn-anneal the doubly stochastic permutation matrix, round it to a cycle cover, then patch the subtours. | [Gold & Rangarajan 1996](https://proceedings.neurips.cc/paper_files/paper/1995/file/b1563a78ec59337587f6ab6397699afc-Paper.pdf), [Rangarajan et al. 1996](https://doi.org/10.1162/neco.1996.8.5.1041) | Accepted 2026-12-06 after probing both formulations with a brute-force-checked Hungarian. Education-oriented, and the weakest non-`nn` solver in the catalogue: beats `nn` on 4 of 4 at gaps of 16.3% / 12.6% / 19.4% / 16.5%, in 8.5 s on dsj1000. The published position-encoded form is declined: raw tours of 22,205 / 191,387 / 2,808 / 557,633,555. Implementation plan: [plans/softassign-sinkhorn.md](research-notes/plans/softassign-sinkhorn.md). Research: [research-notes/softassign-sinkhorn.md](research-notes/softassign-sinkhorn.md). |

### Proposed

| algorithm_id | algo family | state | short description | references | comments |
| --- | --- | --- | --- | --- | --- |
| `attention-model` | learned | proposed | Kool et al. attention encoder–decoder; autoregressive construction with one greedy rollout. | [paper](https://arxiv.org/abs/1803.08475), [repo](https://github.com/wouterkool/attention-learn-to-route) | Simplest first learned-family candidate: 2.8 MB TSP100 checkpoint, MIT. Gate on ONNX + `tract` (or a Python sidecar) before committing to the family. |
| `pomo` | learned | proposed | Multi-start policy optimization: many greedy rollouts from different starts, keep the best. | [paper](https://arxiv.org/abs/2010.16011), [repo](https://github.com/yd-kwon/POMO) | Stronger than `attention-model` (~1% TSP100 greedy, ~0.14% with 8× augmentation) but multi-start decoding is extra work. Try after the first learned baseline. |
| `cpsat-tsp` | exact | proposed | OR-Tools CP-SAT circuit/MTZ formulation. | [OR-Tools](https://github.com/google/or-tools), [CP-SAT](https://developers.google.com/optimization/cp/cp_solver) | Best non-ML exact addition, but needs a Python/C++ sidecar or FFI and an ADR for the dependency. |
| `improve-lk` | meta/local | proposed | Add or-opt to `lk`'s local search, raise the default `n_nearest`, and fix the CLI default and `--plateau_epochs 0`. | [lk research](research-notes/ils-double-bridge.md), [vns research](research-notes/vns.md) | Proposed 2026-12-05 as an `lk` improvement, not a new solver. `lk --n_nearest 10` reaches kroA100 21,353, a280 2,631, dsj1000 18,967,292; `lk --n_nearest 20` times out on dsj1000. The CLI default is 3 from `HeuristicOptions::default()`, not `LKOptions`'s 5 or `MIN_CANDIDATE_K`'s 16. Measure an or-opt `lk_pass` variant against `vns` at equal time before changing the solver. |

### Hold

| algorithm_id | algo family | state | short description | references | comments |
| --- | --- | --- | --- | --- | --- |
| `bq-nco` | learned | hold | Bisimulation-quotiented MDP policy; each decision solves the remaining tail subproblem. | [paper](https://arxiv.org/abs/2301.03313), [repo](https://github.com/naver/bq-nco) | Strong out-of-distribution generalization with one greedy rollout, but the BQ-MDP decoder runs the model at every step, so inference is pricier. License needs checking (repo reports NOASSERTION). |
| `rlor-tsp` | learned | hold | PPO-trained attention model hosted on Hugging Face. | [HF](https://huggingface.co/cpwan/RLOR-TSP), [paper](https://arxiv.org/abs/2303.13117) | TSP50-only and its demo Space is broken; useful only as a quick HF plumbing proof, not a final family member. |
| `dimes` | learned | hold | Differentiable meta-solver: continuous solution distribution + MAML initialization + active search. | [paper](https://arxiv.org/abs/2210.04123), [repo](https://github.com/DIMESTeam/DIMES) | Scales to 10k nodes but heavy (PyTorch Geometric, custom CUDA sampler); no lightweight/WASM path. |
| `maskco` | learned | hold | Masked-generation self-supervised solver with mask-and-reconstruct inference. | [paper](https://openreview.net/forum?id=psUjNnLhl9) | Current SOTA on TSP/CVRP/MIS, but requires training and no ready checkpoint was found. |
| `floydnet` | learned | hold | Pairwise relational network for Euclidean TSP; Hugging Face checkpoint. | [HF](https://huggingface.co/ocxlabs/FloydNet_TSP_euc), [paper](https://arxiv.org/abs/2601.19094) | 851 MB and O(N³); API/GPU-only, not for WASM. |
| `difusco` | learned | hold | Diffusion over edge heatmaps; decode a tour from the denoised adjacency. | [repo](https://github.com/yikai-wu/DIFUSCO), [paper](https://arxiv.org/abs/2302.08224) | Strong TSP100 quality but heavy iterative inference; MIT checkpoints via Google Drive. API-only. |
| `fast-t2t` | learned | hold | Training-to-testing diffusion solver with consistency acceleration. | [repo](https://github.com/Thinklab-SJTU/Fast-T2T), [paper](https://arxiv.org/abs/2406.19705) | Strong TSPLIB quality and MIT, but heavy; checkpoints via the project link. |
| `lehd` | learned | hold | Light encoder / heavy decoder built for large-scale generalization. | [repo](https://github.com/CIAM-Group/NCO_code/tree/main/single_objective/LEHD), [paper](https://arxiv.org/abs/2310.07985) | TSP1000 greedy ~3.2%, RRC ~1.2%; pretrained availability unclear and inference is heavy. |
| `glop` | learned | hold | Hierarchical partition + local construction for very large TSP. | [repo](https://github.com/henry-yeh/GLOP), [paper](https://arxiv.org/abs/2312.08224) | Scales to TSP100k, but no license file found and heavy PyTorch Geometric dependencies. |
| `goal` | learned | hold | Generalist multi-task CO agent with a shared backbone. | [ICLR 2025 slides](https://www.iclr.cc/media/iclr-2025/Slides/27692.pdf) | Not TSP-specific; a later direction if a generalist model is ever wanted. |
| `neurolkh` | learned/local | hold | Learned edge scores and node penalties guiding LKH. | [repo](https://github.com/liangxinedu/NeuroLKH), [paper](https://arxiv.org/abs/2110.07983) | Repo has no license and requires the LKH C code; do not integrate until licensed. |
| `vitsp` | learned (VLM) | hold | Pretrained vision-language model selects subproblems; an exact solver finishes them. | [paper](https://mlanthology.org/iclr/2026/yin2026iclr-vitsp/) | Proprietary VLM API + exact solver; 0.24% on 1k–88k TSPLIB but not locally benchmarkable. |
| `milp-mtz` | exact | hold | Pure-Rust MILP (for example `microlp`) with MTZ/DFJ. | [good_lp](https://github.com/rust-or/good_lp), [microlp](https://github.com/rust-or/microlp) | Dependency-free but likely weak beyond small n; benchmark against BHK and `branch_bound` first. |
| `held-karp-bound` | exact (diagnostic) | hold | Standalone 1-tree Lagrangian lower bound. | [Held–Karp 1971](https://doi.org/10.1007/BF01584070), [Valenzuela–Jones 1997](https://homes.di.unimi.it/righini/Didattica/OttimizzazioneDiscreta/MaterialeOD/1997%20Valenzuela%20Jones%20-%20HK%20lower%20bound.pdf) | Same insight as `astar-1tree` without the search tree; revisit as a benchmark gap metric, not a solver. |
| `gpx-lk` | meta/local | hold | Deterministic partition crossover (GPX/GPX2) over LK-optimized parent tours. | [Whitley et al. 2009](https://doi.org/10.1145/1569901.1569987), [Tinós et al. 2020](https://doi.org/10.1162/evco_a_00254) | O(n), no population tuning, but conceptually close to `eax`; benchmark GPX against `eax` first. GPX2's extra fusion steps add complexity, so start with plain GPX. |
| `portfolio` | strategy | hold | Run a small portfolio under one budget and return the best. | [Algorithm selection](https://en.wikipedia.org/wiki/Algorithm_selection) | Not a published algorithm; needs a fairness/budget ADR before it belongs in the benchmark. |
| `si-tsp` | matheuristic | hold | Spatially informed MIP: Voronoi-based variable pruning before a MILP. | [paper](https://www.tandfonline.com/doi/full/10.1080/00330124.2025.2565474) | Niche hybrid exact/heuristic; no obvious pure-Rust path. |

### Declined

| algorithm_id | algo family | state | short description | references | comments |
| --- | --- | --- | --- | --- | --- |
| `llm-end-to-end` | learned | declined | Ask an LLM to emit a tour directly. | [ViTSP](https://mlanthology.org/iclr/2026/yin2026iclr-vitsp/) | Expensive, slow, non-reproducible and poor TSP quality; ViTSP's decomposition use is the interesting version. |
| `balas-simonetti-dp` | local/exact | declined | Sliding-window bitmask DP: finds the best tour where each city moves at most k positions. | [Balas & Simonetti 2001](https://doi.org/10.1287/ijoc.13.1.56.9748) | Declined 2026-12-06 after a schedule/radius probe on the shipped `popmusic` DP. A stride-1 slide is the better schedule (standalone 0.4%-1.8% at 7x-9x the runtime), but not at `popmusic`'s 0.5 s budget, and on a `vns` tour windows 14 to 20 add 0.03%-0.05% and windows 16, 18 and 20 reach the identical tour, so the neighborhood radius is not the bottleneck. A `popmusic` stride option was declined too: from a `2opt` seed kroA100 21,562 vs 21,834 at 6.7x the time, 2 units on a280, 0.03% on dsj1000, berlin52 unchanged. See [research-notes/balas-simonetti-dp.md](research-notes/balas-simonetti-dp.md). |
| `concorde` | exact | declined | Branch-and-cut reference solver. | [Concorde](https://www.math.uwaterloo.ca/tsp/concorde.html) | External C code, license/distribution constraints, not pure Rust. |
| `astar-1tree` | exact | declined | A*/best-first B&B over edge decisions with the Held–Karp 1-tree bound. | [Held–Karp 1970](https://doi.org/10.1287/opre.18.6.1138), [Volgenant–Jonker 1982](https://doi.org/10.1016/0377-2217(82)90015-7), [Valenzuela–Jones 1997](https://homes.di.unimi.it/righini/Didattica/OttimizzazioneDiscreta/MaterialeOD/1997%20Valenzuela%20Jones%20-%20HK%20lower%20bound.pdf) | Rejected 2026-11: per-node subgradient tuning and brittle forced-edge handling, and the 14–17 city exact benchmark would not show its advantage. |
| `lkh-3` | local | declined | Reference Lin–Kernighan–Helsgaun implementation. | [LKH-3](http://akira.ruc.dk/~keld/research/LKH-3/) | External C + license terms; `lk` remains the pure-Rust representative. |
| `karp-partitioning` | decomposition | declined | Recursive k-d median partition with exact BHK leaves and cross-tour 2-opt stitching. | [Karp 1977](https://doi.org/10.1287/moor.2.3.209) | Declined 2026-12-05 after the b1 prototype: loses to `nn` on a280 (3,174 vs 3,157) and beats `popmusic` on only 1/4 core 2D instances. It also loses to `savings`, `insertion`, and `greedy_edge` on the large instances; the all-pairs merge is O(n^2), not O(n log n); `pipeline(karp,2opt)` splits 3-3 with `pipeline(nn,2opt)`. The k-d cut-tree explainer is worth a teaching page, not a solver. Revisit only if a partition-and-patch variant beats `savings` and `insertion` on at least 3/4 core instances under 2 s on dsj1000, or if the cut-tree visual is wanted as an explainer. See [research-notes/karp-partitioning.md](research-notes/karp-partitioning.md). Record PR: [#850](https://github.com/timgluz/teeline/pull/850). |
| `dynasearch` | local | declined | Dynamic-programming local search over independent 2-opt reversals. | [Potts & van de Velde 1995](https://research.utwente.nl/en/publications/dynasearch-interative-local-improvement-by-dynamic-programming-pa), [Congram et al. 2002](https://doi.org/10.1287/ijoc.14.1.52.7712) | Declined 2026-12-05: the DP is correct (700/700 brute force), but the batch adds no quality over a corrected single-move 2-opt. The apparent win was a `two_opt` bug: the closing edge never moves. A corrected full-scan 2-opt matches or beats dynasearch on every core instance. Fix the `two_opt` closing-edge omission as a bug, not a new solver. See [research-notes/dynasearch.md](research-notes/dynasearch.md). Follow-up: [#852](https://github.com/timgluz/teeline/issues/852). Record PR: [#853](https://github.com/timgluz/teeline/pull/853). |
| `ils-double-bridge` | meta | declined | Iterated local search with a non-sequential 4-opt double-bridge kick over 2-opt or LK. | [Martin, Otto & Felten 1991](https://www.complex-systems.com/abstracts/v05_i03_a03/), [Lourenço et al. 2003](https://doi.org/10.1007/0-306-48056-5_11) | Declined 2026-12-05: already shipped as `lk`. `lk` is double-bridge ILS, `lk --max-depth=1` is 2-opt + ILS, and the `lk` explainer already animates the kick. A separate solver would duplicate the loop and trail default `lk` (berlin52 depth-1 0-3.7% vs 0.0% at depth 5). See [research-notes/ils-double-bridge.md](research-notes/ils-double-bridge.md). Record PR: [#847](https://github.com/timgluz/teeline/pull/847). |
| `cross-entropy` | meta | declined | Transition-matrix cross-entropy: sample tours from `P_ij`, keep the elite quantile, update `P` by smoothed MLE. | [Rubinstein 1999](https://doi.org/10.1023/A:1010091220143), [De Boer et al. 2005](https://doi.org/10.1007/s10479-005-5724-z) | Declined 2026-12-05 after dense and candidate-list prototypes: both lose to `nn` on kroA100 (+11.7% candidate-list), a280 (+30.5%), and dsj1000 (+100.9%); dense is worse. Candidate lists close the gap but not enough. The issue's O(epochs × N × n) is really O(epochs × N × n^2), and a persistent distance term turns CEM into `aco`. 2-opt hybrids are dominated by `pipeline(nn,2opt)` and `memetic_eax`. See [research-notes/cross-entropy.md](research-notes/cross-entropy.md). Record PR: [#848](https://github.com/timgluz/teeline/pull/848). |
| `spectral-fiedler` | constructive | declined | Fiedler-circle ordering: symmetrized kNN graph with self-tuning affinity, 2D embedding from the two smallest non-trivial eigenvectors of `L_sym`, polar-angle tour. | [#646](https://github.com/timgluz/teeline/issues/646), [Fiedler vector](https://en.wikipedia.org/wiki/Algebraic_connectivity), [Zelnik-Manor & Perona 2004](https://papers.nips.cc/paper_files/paper/2004/file/40173ea48d9567f1f393b20c855bb40b-Paper.pdf) | Declined 2026-11 after a dense-eigenvector quality probe: the polar readout is a radial sweep in disguise (low Laplacian modes approximate Neumann modes), giving +68% vs `nn` +19% on berlin52, +367% vs +22% on a280, and worse at larger n. Works only on thin annuli (circular seriation). The sparse eigensolver and option surface are not worth building for tours behind `nn`/`sfc`. Reusable eigensolver findings and the full probe are in [research-notes/spectral-fiedler.md](research-notes/spectral-fiedler.md). |

### Implemented

| algorithm_id | algo family | state | short description | references | comments |
| --- | --- | --- | --- | --- | --- |
| `insertion-heuristics` | constructive | implemented | Nearest/farthest/cheapest insertion constructors. | [Rosenkrantz et al. 1977](https://doi.org/10.1137/0206041) | Shipped 2026-11 in [#794](https://github.com/timgluz/teeline/pull/794); docs [insertion](algorithms/insertion.md); tracking issue [#771](https://github.com/timgluz/teeline/issues/771) closed. One `insertion` solver with `--strategy` (default `farthest`) and three benchmark configs; deterministic, O(n²) for nearest/farthest, works on symmetric EXPLICIT matrices. |
| `popmusic` | decomposition | implemented | Re-optimize short contiguous tour stretches of R cities with fixed endpoints until no stretch improves. | [Taillard & Helsgaun 2019](https://doi.org/10.1016/j.ejor.2018.06.039), [Taillard 2019](https://arodes.hes-so.ch/nanna/record/8174/files/Published%20version.pdf) | Shipped 2026-11: shared Held–Karp path DP in [#795](https://github.com/timgluz/teeline/pull/795), solver in [#796](https://github.com/timgluz/teeline/pull/796); docs [popmusic](algorithms/popmusic.md), explainer [#803](https://github.com/timgluz/teeline/pull/803); tracking issue [#770](https://github.com/timgluz/teeline/issues/770) closed. Tier A: 60/60 ok, max 0.51 s; berlin52 8,098 vs nn 8,980; a280 3,064 vs nn 3,157. |
| `guided-local-search` | meta | implemented | Penalize frequently used edges to escape local optima. | [GLS](https://en.wikipedia.org/wiki/Guided_local_search) | Shipped 2026-11 in [#817](https://github.com/timgluz/teeline/pull/817); docs [guided-local-search](algorithms/guided-local-search.md); research [guided-local-search.md](research-notes/guided-local-search.md); explainer follow-up [#818](https://github.com/timgluz/teeline/issues/818). Tier A: 60/60 ok, 0 timeouts; berlin52 7,542 (0.00%), kroA100 +0.18%, a280 +1.86%, dsj1000 +4.95%. |
| `vns` | meta | implemented | General variable neighborhood search over candidate-list 2-opt and or-opt, with escalating shakes and a double-bridge at k_max. | [Mladenović & Hansen 1997](https://doi.org/10.1016/S0305-0548(97)00031-2), [Hansen & Mladenović 2001](https://doi.org/10.1016/S0377-2217(00)00100-4) | Shipped 2026-12 in [#862](https://github.com/timgluz/teeline/pull/862); docs [variable-neighborhood-search](algorithms/variable-neighborhood-search.md); research [vns.md](research-notes/vns.md); plan [plans/vns.md](research-notes/plans/vns.md). Tier A: 60/60 ok, 0 timeouts; berlin52 7,542 (0.00%), kroA100 21,282 (0.00%), a280 2,579 (0.00%), dsj1000 18,792,288 (+0.71%). Same-machine medians beat `lk --n_nearest 10` and `gls`; seeded determinism recorded; default `n_nearest = 10` from the width sweep. |

## Notes

- **`learned` is not an existing Teeline family.** Adding it requires a constitution/ADR
  update; the table lists it because the pretrained-model route is the only genuinely new
  family currently on the table.
- **`strategy` and `matheuristic` are candidate families**, not current site categories.
  `decomposition` is live (`popmusic`) and `relaxation` is live (`softassign`, ADR-015).
- **Keep IDs stable and kebab-case.** They are the handle for issues, PRs and future
  benchmark metadata.
- **Do not delete declined rows.** The record of why an idea was rejected is the reason this
  file exists.
- **Implemented rows stay as a short record.** The
  [README solver table](../README.md#algorithms) is authoritative for what ships today; this
  list keeps the decision and the merged PRs.
- **Further reading:** the [NCO survey](https://arxiv.org/abs/2406.00415) and the
  [NCO tutorial](https://doi.org/10.1016/j.cor.2025.107102) cover the learning-to-optimize
  landscape; start there before adding another neural candidate.
