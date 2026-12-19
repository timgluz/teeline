// Metadata registry for the 26 interactive explainer pages. Only metadata
// lives here, the components themselves must be statically imported
// directly in [id]/explainer/index.astro, because Astro's client:* hydration
// directives require the compiler to see a literal top-level `import`
// statement for whatever component gets hydrated; a dynamic import() hidden
// behind a loader function (the first approach tried here) compiles fine but
// fails at render time with "NoMatchingImport" since Astro can't statically
// resolve which client bundle to ship.
export interface ExplainerMeta {
  title: string
  description: string
  backLabel: string
}

export const EXPLAINER_META: Record<string, ExplainerMeta> = {
  pso: {
    title: 'Particle Swarm Optimisation: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Particle Swarm Optimisation: watch a swarm of tours evolve via velocity-capped swap sequences with decaying inertia.',
    backLabel: 'PSO',
  },
  gsa: {
    title: 'Gravitational Search Algorithm: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Gravitational Search Algorithm: watch agents (tours) attract each other by mass (fitness), apply swap-move velocities, and converge as G decays.',
    backLabel: 'GSA',
  },
  tabu: {
    title: 'Tabu Search: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Tabu Search: watch a tour evolve via best-admissible 2-opt moves, forbidden moves age off the tabu list, and aspiration overrides unlock new global bests.',
    backLabel: 'Tabu Search',
  },
  ga: {
    title: 'Genetic Algorithm: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Genetic Algorithm: watch selection, ordered crossover, and mutation evolve a population of tours generation by generation.',
    backLabel: 'GA',
  },
  cs: {
    title: 'Cuckoo Search: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Cuckoo Search: watch nests evolve via Lévy-flight 2-opt reversals, host competition, and Bernoulli nest abandonment.',
    backLabel: 'CS',
  },
  fpa: {
    title: 'Flower Pollination: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Flower Pollination Algorithm: watch a population of tours evolve via Lévy-flight global pollination and ε-scaled local cross-pollination.',
    backLabel: 'FPA',
  },
  lk: {
    title: 'Lin-Kernighan ILS: Interactive Explainer | Teeline',
    description:
      'Step through one sequential LK chain search on a pinned tour, then watch double-bridge ILS escape local optima.',
    backLabel: 'LK',
  },
  sa: {
    title: 'Simulated Annealing: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Simulated Annealing: watch temperature cooling drive the shift from broad exploration to fine exploitation via Metropolis acceptance.',
    backLabel: 'SA',
  },
  som: {
    title: 'Kohonen SOM: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Kohonen Self-Organizing Map: watch the neuron ring expand, order itself around cities, and extract a tour.',
    backLabel: 'SOM',
  },
  fourier: {
    title: 'Fourier Solver: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Fourier-basis constructive TSP solver: watch gradient descent shape a closed curve into a valid tour.',
    backLabel: 'Fourier',
  },
  greedy_edge: {
    title: 'Greedy Edge Construction: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Greedy Edge Construction: watch every pairwise edge scan shortest-first, accepted unless it would create degree 3+ or a premature sub-cycle, with union-find components merging until one Hamiltonian cycle remains.',
    backLabel: 'Greedy Edge',
  },
  savings: {
    title: 'Savings Construction: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Savings Construction: watch every pairwise edge scan highest-savings-first, ranked by the Clarke-Wright savings formula s(i,j) = d(hub,i) + d(hub,j) − d(i,j), with a centroid-nearest hub city bias and the same Kruskal-style accept/reject guards as Greedy Edge.',
    backLabel: 'Savings',
  },
  space_filling_curve: {
    title: 'Space-Filling Curve: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Space-Filling Curve construction: project cities onto a 2^p × 2^p grid, watch the curve assign 1D indices, sort the cities, and connect them into a tour. See the seam and preview the 2-opt fix.',
    backLabel: 'SFC',
  },
  aco: {
    title: 'Ant Colony Optimization: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Ant Colony Optimization: watch a colony of ants construct tours probabilistically, biased by a shared pheromone matrix that strengthens on short edges and decays over epochs. Adjust α (pheromone influence), β (heuristic weight), evaporation rate, and colony size.',
    backLabel: 'ACO',
  },
  stochastic_hill: {
    title: 'Stochastic Hill Climbing: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Stochastic Hill Climbing: watch random 2-opt candidates get accepted only when they beat the best tour so far, with random restarts when the search goes stale.',
    backLabel: 'Stochastic Hill Climbing',
  },
  or_opt: {
    title: 'Or-opt: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Or-opt: watch segments of 1–3 consecutive cities get cut from one part of the tour and pasted into a better position, with reversed insertions for Or-2/Or-3 and best-improvement passes running to a local optimum.',
    backLabel: 'Or-opt',
  },
  '3opt': {
    title: '3-opt: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the 3-opt local-search algorithm: watch three edges get removed and the three segments reconnected in one of seven ways, with the chosen reconnection pattern highlighted in a case diagram.',
    backLabel: '3-opt',
  },
  christofides: {
    title: 'Christofides: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Christofides ≤1.5× approximation: grow the MST, patch the odd-degree vertices with a matching, walk the Eulerian circuit, and shortcut it into a tour, with the proof made visible.',
    backLabel: 'Christofides',
  },
  branch_bound: {
    title: 'Branch & Bound: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Branch & Bound exact TSP solver: watch the search tree grow as partial tours branch, with the MST lower bound pruning any branch that cannot beat the best tour found so far.',
    backLabel: 'Branch & Bound',
  },
  bhk: {
    title: 'Bellman-Held-Karp: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Bellman-Held-Karp dynamic program: watch the subset-cost table fill cell by cell (dp[mask][i] built from one smaller subset plus one edge), then read the optimal route back through the recorded predecessors.',
    backLabel: 'BHK',
  },
  '2opt': {
    title: '2-opt: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the 2-opt local-search algorithm: watch edge swaps eliminate crossings one pass at a time, with removed edges highlighted red and new edges green. Step through best-improvement scans until the tour reaches a local optimum.',
    backLabel: '2-opt',
  },
  nn: {
    title: 'Nearest Neighbor: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of the Nearest Neighbor constructive TSP heuristic: watch the tour grow one city at a time as the algorithm greedily picks the closest unvisited city. Step through each decision and see how early choices shape the final tour.',
    backLabel: 'NN',
  },
  eax: {
    title: 'Memetic EAX: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Memetic Edge Assembly Crossover: watch two tours decompose into alternating AB-cycles, apply an edge-set exchange, and patch the resulting subtours into a child that beats both parents.',
    backLabel: 'EAX',
  },
  popmusic: {
    title: 'POPMUSIC: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of POPMUSIC: watch a cyclic tour cut into fixed-endpoint windows, re-optimized exactly by a Held–Karp path DP, and see why a second, half-shifted scan is needed to repair seam crossings.',
    backLabel: 'POPMUSIC',
  },
  gls: {
    title: 'Guided Local Search: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Guided Local Search: watch an edge-keyed penalty field raise the augmented cost h so deterministic 2-opt accepts a worse true-cost move, while the best tour is tracked separately and returned after an unpenalized polish.',
    backLabel: 'GLS',
  },
  softassign: {
    title: 'Softassign: Interactive Explainer | Teeline',
    description:
      'Interactive walkthrough of Softassign: watch annealed Sinkhorn normalization relax a permutation matrix into a doubly stochastic one, round it to a cycle cover with an exact assignment, and patch the subtours with successor swaps that never reverse a cycle.',
    backLabel: 'Softassign',
  },
}

export const EXPLAINER_IDS = Object.keys(EXPLAINER_META)
