#[allow(warnings)]
mod bindings;

use bindings::Guest;
use bindings::teeline::solver::types::{
    AlgorithmInfo, City, CompareResult, ComparisonStats, ParamSpec, ParsedProblem, Solution,
    SolveOptions,
};
use teeline::tsp::comparison;
use teeline::tsp::{
    AcoOptions, AppOptions, CSOptions, DistanceBackend, DistanceType, EaxStrategy, FPAOptions,
    FourierOptions, GAOptions, GlsOptions, HeuristicOptions, InsertionOptions, InsertionStrategy,
    MemeticEaxOptions, RuinRecreateOptions, SAOptions, SfcOptions, SoftassignOptions, Solvers,
    TabuOptions, TspProblem, VnsOptions, kdtree::KDPoint,
};

struct Component;

fn build_opts(solver: Solvers, o: &SolveOptions) -> Result<AppOptions, String> {
    let heuristic = HeuristicOptions {
        // Browsers use system entropy; the CLI and API expose the seed.
        seed: None,
        epochs: o.epochs as usize,
        // Not exposed through the WASM interface yet; 0 keeps the plateau stop off, matching the
        // option's default.
        stagnation_epochs: 0,
        platoo_epochs: o.platoo_epochs as usize,
        n_nearest: o.n_nearest as usize,
        verbose: false,
    };
    let eax_strategy = match (solver, o.eax_strategy) {
        (Solvers::MemeticEax, 0) => EaxStrategy::SingleAb,
        (Solvers::MemeticEax, 1) => EaxStrategy::Rand,
        (Solvers::MemeticEax, 2) => EaxStrategy::Hybrid,
        (Solvers::MemeticEax, other) => {
            return Err(format!("eaxStrategy must be 0, 1, or 2 (got {other})"));
        }
        _ => EaxStrategy::Hybrid,
    };

    Ok(match solver {
        Solvers::SimulatedAnnealing => AppOptions {
            sa: Some(SAOptions {
                heuristic,
                cooling_rate: o.cooling_rate,
                max_temperature: o.max_temperature,
                min_temperature: o.min_temperature,
            }),
            ..AppOptions::default()
        },
        Solvers::GeneticAlgorithm => AppOptions {
            ga: Some(GAOptions {
                heuristic,
                mutation_probability: o.mutation_probability,
                n_elite: o.n_elite as usize,
            }),
            ..AppOptions::default()
        },
        Solvers::CuckooSearch => AppOptions {
            cs: Some(CSOptions {
                heuristic,
                mutation_probability: o.mutation_probability,
            }),
            ..AppOptions::default()
        },
        Solvers::FlowerPollination => AppOptions {
            fpa: Some(FPAOptions {
                heuristic,
                mutation_probability: o.mutation_probability,
            }),
            ..AppOptions::default()
        },
        Solvers::Fourier => AppOptions {
            fourier: Some(FourierOptions {
                epochs: o.epochs as usize,
                ..FourierOptions::default()
            }),
            ..AppOptions::default()
        },
        Solvers::SpaceFillingCurve => AppOptions {
            sfc: Some(SfcOptions {
                // Saturate rather than truncate: a host value like 272 must fail
                // `SfcOptions::validate()`, not wrap into a different valid config.
                order: u8::try_from(o.sfc_order).unwrap_or(u8::MAX),
                rotation: u16::try_from(o.sfc_rotation).unwrap_or(u16::MAX),
                mirror: o.sfc_mirror != 0,
                multi_orientation: u8::try_from(o.sfc_multi_orientation).unwrap_or(u8::MAX),
                ..SfcOptions::default()
            }),
            ..AppOptions::default()
        },
        Solvers::Insertion => AppOptions {
            insertion: Some(InsertionOptions {
                strategy: match o.insertion_strategy {
                    0 => InsertionStrategy::Nearest,
                    1 => InsertionStrategy::Farthest,
                    2 => InsertionStrategy::Cheapest,
                    other => {
                        return Err(format!(
                            "insertionStrategy must be 0, 1, or 2 (got {other})"
                        ));
                    }
                },
            }),
            ..AppOptions::default()
        },
        Solvers::KohonenSom => AppOptions {
            som: Some(teeline::tsp::SOMOptions {
                epochs: o.epochs as usize,
                ..teeline::tsp::SOMOptions::default()
            }),
            ..AppOptions::default()
        },
        Solvers::AntColony => AppOptions {
            aco: Some(AcoOptions {
                heuristic,
                alpha: o.alpha,
                beta: o.beta,
                evaporation_rate: o.evaporation_rate,
                num_ants: o.num_ants as usize,
            }),
            ..AppOptions::default()
        },
        Solvers::MemeticEax => AppOptions {
            memetic_eax: Some(MemeticEaxOptions {
                epochs: heuristic.epochs,
                pop_size: o.eax_pop_size as usize,
                children_per_pair: o.eax_children_per_pair as usize,
                strategy: eax_strategy,
                stall_epochs: o.eax_stall_epochs as usize,
                candidate_k: o.eax_candidate_k as usize,
                // Browsers use system entropy; the CLI/API expose `seed` for benchmarks.
                seed: None,
            }),
            ..AppOptions::default()
        },
        Solvers::GuidedLocalSearch => AppOptions {
            // WASM v1 uses the solver defaults, as POPMUSIC shipped with no parameters.
            // The shared `alpha` field belongs to ACO, so it must not become GLS's alpha.
            gls: Some(GlsOptions::default()),
            ..AppOptions::default()
        },
        Solvers::VariableNeighborhoodSearch => AppOptions {
            // Like GLS: the browser gets the measured defaults and no solver-specific knobs.
            vns: Some(VnsOptions::default()),
            ..AppOptions::default()
        },
        Solvers::RuinRecreate => AppOptions {
            // Like VNS and GLS: the browser gets the measured 300,000-iteration defaults and
            // system entropy (seed `None`). No WIT change for this version.
            ruin_recreate: Some(RuinRecreateOptions::default()),
            ..AppOptions::default()
        },
        Solvers::Softassign => AppOptions {
            // WASM v1 uses the measured two-knob schedule defaults.
            softassign: Some(SoftassignOptions::default()),
            ..AppOptions::default()
        },
        Solvers::TabuSearch => {
            let mut tabu = TabuOptions::default();
            tabu.heuristic.epochs = o.epochs as usize;
            // A browser solve must not block for the 280 s benchmark budget.
            tabu.max_seconds = 5.0;
            AppOptions {
                tabu: Some(tabu),
                ..AppOptions::default()
            }
        }
        _ => AppOptions {
            heuristic: Some(heuristic),
            ..AppOptions::default()
        },
    })
}

fn kd_to_city(c: &KDPoint) -> City {
    City {
        id: c.id as u32,
        x: c.x(),
        y: c.y(),
    }
}

fn parse_to_tsp_problem(input: &str) -> Result<TspProblem, String> {
    if input.trim_start().starts_with('[') {
        let kd_cities = teeline::tsp::tsplib::parse_json_cities(input)?;
        TspProblem::from_points(kd_cities, DistanceType::Euc2D, DistanceBackend::Auto)
    } else {
        let data = teeline::tsp::tsplib::read_from_str(input)?;
        data.into_problem(DistanceBackend::Auto)
    }
}

fn recommendation_for(info: &teeline::tsp::SolverInfo) -> String {
    if info.exact {
        return format!("⚠️ Only for ≤20 cities — {}", info.complexity);
    }
    match info.alias {
        "nn"              => "Fastest; good first look on any dataset size",
        "2opt"            => "Best quality/speed tradeoff for most datasets",
        "3opt"            => "Higher quality than 2-opt; good for <500 cities",
        "sa"              => "Good for escaping local optima; tune cooling-rate",
        "ga"              => "Strong on large instances; tune mutation-probability and n-elite",
        "gsa"             => "Physics-inspired swarm; good exploration on medium datasets",
        "pso"             => "Good convergence on medium datasets; NN-seeded for fast start",
        "cs"              => "Good exploration; slower convergence than SA",
        "fpa"             => "Balanced global/local search; tune mutation-probability",
        "stochastic_hill" => "Simple baseline; fast on small datasets",
        "tabu_search"     => "Avoids cycling; good for medium-sized datasets",
        "shuffle"         => "Baseline only; never produces good tours on its own",
        "christofides"    => "Only solver with a proven \u{2264}1.5\u{00d7} bound; ideal warm-start for pipeline(christofides,lk)",
        "fourier"         => "Constructive Fourier-basis solver; best as warm-start: pipeline(fourier,2opt)",
        "sfc"             => "Space-filling curve construction; fast O(n log n) warm-start: pipeline(sfc,2opt) or pipeline(sfc,lk)",
        "som"             => "Topology-preserving constructive solver; best piped: pipeline(som,2opt) or pipeline(som,sa)",
        "gec"             => "Deterministic edge-by-edge construction; usually beats nn as a warm-start: pipeline(greedy_edge,2opt) or pipeline(greedy_edge,lk)",
        "sav"             => "Savings-based construction; strong warm-start: pipeline(savings,2opt) or pipeline(savings,lk)",
        "eax"             => "Memetic EAX: population crossover + local search; strong quality on small/medium instances, heavier per epoch than lk or 2opt",
        "aco"             => "Pheromone-trail metaheuristic; tune beta (heuristic weight) and evaporation-rate. Slow per epoch — lower epochs on large datasets",
        "popmusic"        => "Exact window re-optimization; best piped: pipeline(nn,popmusic) or pipeline(sfc,popmusic)",
        "gls"             => "Deterministic penalty-guided metaheuristic; strong and reproducible, best with an NN start",
        "vns"             => "GVNS: escalating-shake 2-opt and or-opt descent; strong on large instances, best with an NN start",
        "rr"              => "String ruin and recreate: teaching-tier ruin-and-recreate solver; below vns, gls and eax",
        "softassign"      => "Sinkhorn relaxation rounded to a cycle cover and patched; education-oriented, best as a pipeline seed",
        _                 => info.category,
    }
    .to_string()
}

fn kind_for(solver: Solvers) -> String {
    match solver {
        Solvers::BellmanKarp | Solvers::BranchBound => "exact",
        Solvers::NearestNeighbor
        | Solvers::Christofides
        | Solvers::Savings
        | Solvers::Insertion
        | Solvers::Fourier
        | Solvers::KohonenSom
        | Solvers::GreedyEdge
        | Solvers::SpaceFillingCurve => "constructive",
        Solvers::TwoOpt | Solvers::ThreeOpt => "local-search",
        Solvers::Softassign => "relaxation",
        Solvers::RandomShuffle => "utility",
        _ => "metaheuristic",
    }
    .to_string()
}

fn pf(key: &str, label: &str, min: f32, max: f32, step: f32) -> ParamSpec {
    ParamSpec {
        key: key.to_string(),
        label: label.to_string(),
        value_type: "float".to_string(),
        min: Some(min),
        max: Some(max),
        step: Some(step),
        description: String::new(),
    }
}

fn pf_min(key: &str, label: &str, min: f32, step: f32) -> ParamSpec {
    ParamSpec {
        key: key.to_string(),
        label: label.to_string(),
        value_type: "float".to_string(),
        min: Some(min),
        max: None,
        step: Some(step),
        description: String::new(),
    }
}

fn pi(key: &str, label: &str, min: f32) -> ParamSpec {
    ParamSpec {
        key: key.to_string(),
        label: label.to_string(),
        value_type: "int".to_string(),
        min: Some(min),
        max: None,
        step: None,
        description: String::new(),
    }
}

fn pi_max(key: &str, label: &str, min: f32, max: f32) -> ParamSpec {
    pi_step(key, label, min, max, 1.0)
}

fn pi_step(key: &str, label: &str, min: f32, max: f32, step: f32) -> ParamSpec {
    ParamSpec {
        key: key.to_string(),
        label: label.to_string(),
        value_type: "int".to_string(),
        min: Some(min),
        max: Some(max),
        step: Some(step),
        description: String::new(),
    }
}

fn shared_heuristic_params() -> Vec<ParamSpec> {
    vec![
        pi("epochs", "Epochs", 1.0),
        pi("platooEpochs", "Plateau epochs", 0.0),
        pi("nNearest", "Nearest neighbours", 1.0),
    ]
}

fn mutation_param() -> ParamSpec {
    pf(
        "mutationProbability",
        "Mutation probability",
        0.0,
        1.0,
        0.001,
    )
}

fn params_for_solver(solver: Solvers) -> Vec<ParamSpec> {
    match solver {
        Solvers::SimulatedAnnealing => {
            let mut v = shared_heuristic_params();
            v.push(pf("coolingRate", "Cooling rate", 0.00001, 0.9999, 0.00001));
            v.push(pf_min("maxTemperature", "Max temperature", 0.01, 1.0));
            v.push(pf_min("minTemperature", "Min temperature", 0.0, 0.001));
            v
        }
        Solvers::GeneticAlgorithm => {
            let mut v = shared_heuristic_params();
            v.push(mutation_param());
            v.push(pi("nElite", "Elite count", 1.0));
            v
        }
        Solvers::CuckooSearch | Solvers::FlowerPollination => {
            let mut v = shared_heuristic_params();
            v.push(mutation_param());
            v
        }
        Solvers::AntColony => {
            let mut v = shared_heuristic_params();
            v.push(pf_min("alpha", "Pheromone influence (alpha)", 0.0, 0.1));
            v.push(pf("beta", "Heuristic influence (beta)", 0.0, 6.0, 0.1));
            v.push(pf(
                "evaporationRate",
                "Evaporation rate",
                0.0001,
                0.9999,
                0.01,
            ));
            v.push(pi("numAnts", "Colony size (ants)", 1.0));
            v
        }
        Solvers::TwoOpt
        | Solvers::ThreeOpt
        | Solvers::GravitationalSearch
        | Solvers::ParticleSwarmOptimization
        | Solvers::StochasticHill => shared_heuristic_params(),
        Solvers::TabuSearch => vec![pi("epochs", "Epochs (0 = until stagnation or 5 s)", 0.0)],
        Solvers::MemeticEax => {
            let mut v = vec![pi("epochs", "Epochs", 1.0)];
            v.push(pi("eaxPopSize", "Population size", 2.0));
            v.push(pi("eaxChildrenPerPair", "Children per pair", 1.0));
            v.push(pi_step(
                "eaxStrategy",
                "E-strategy (0 single_ab, 1 rand, 2 hybrid)",
                0.0,
                2.0,
                1.0,
            ));
            v.push(pi("eaxStallEpochs", "Stall epochs", 1.0));
            v.push(pi("eaxCandidateK", "Candidate K", 1.0));
            v
        }
        Solvers::Fourier => vec![pi("epochs", "Gradient steps per stage", 1.0)],
        Solvers::KohonenSom => vec![pi("epochs", "Training iterations", 1.0)],
        Solvers::Insertion => vec![pi_max(
            "insertionStrategy",
            "Strategy (0 nearest, 1 farthest, 2 cheapest)",
            0.0,
            2.0,
        )],
        Solvers::SpaceFillingCurve => vec![
            pi_max("sfcOrder", "Grid order p (1..=16)", 1.0, 16.0),
            pi_step(
                "sfcRotation",
                "Rotation (0, 90, 180 or 270)",
                0.0,
                270.0,
                90.0,
            ),
            pi_max("sfcMirror", "Mirror the grid (0 = no, 1 = yes)", 0.0, 1.0),
            pi_max(
                "sfcMultiOrientation",
                "Best-of orientations (0..=8)",
                0.0,
                8.0,
            ),
        ],
        // WASM v1 exposes no GLS-specific parameters; the browser uses the solver defaults.
        Solvers::GuidedLocalSearch => vec![],
        // VNS v1 exposes nothing either: the browser uses the measured defaults.
        Solvers::VariableNeighborhoodSearch => vec![],
        // Ruin-and-recreate v1 likewise: the browser uses the measured defaults and system
        // entropy, with no solver-specific parameters.
        Solvers::RuinRecreate => vec![],
        // Softassign v1 uses the measured schedule defaults; the WIT options are fixed.
        Solvers::Softassign => vec![],
        _ => vec![],
    }
}

fn solve_with_cities(
    solver: &str,
    kd_cities: Vec<KDPoint>,
    options: &SolveOptions,
) -> Result<Solution, String> {
    let solver_id = teeline::tsp::find_solver(solver)?;
    if kd_cities.len() < 2 {
        return Err("need at least 2 cities".into());
    }
    let problem = TspProblem::from_points(kd_cities, DistanceType::Euc2D, DistanceBackend::Auto)?;
    let opts = build_opts(solver_id, options)?;
    let start = std::time::Instant::now();
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        teeline::tsp::solve_problem(solver_id, &problem, &opts)
    }))
    .map_err(|_| format!("solver '{solver}' panicked"))?
    .map(|s| Solution {
        total: s.total,
        route: s.route().iter().map(|&id| id as u32).collect(),
        duration_ms: start.elapsed().as_millis() as u32,
    })
}

impl Guest for Component {
    // env! is a compile-time macro: the version is baked into the binary from Cargo.toml
    // at build time — no environment variable is read at WASM runtime.
    fn get_version() -> String {
        env!("CARGO_PKG_VERSION").to_string()
    }

    fn list_algorithms() -> Vec<AlgorithmInfo> {
        teeline::tsp::list_solvers()
            .iter()
            .map(|info| {
                let solver = teeline::tsp::find_solver(info.alias)
                    .expect("list_solvers returned unregistered alias");
                AlgorithmInfo {
                    id: info.alias.to_string(),
                    name: info.name.to_string(),
                    description: format!("{} ({})", info.desc, info.complexity),
                    recommendation: recommendation_for(info),
                    kind: kind_for(solver),
                    params: params_for_solver(solver),
                }
            })
            .collect()
    }

    fn solve(solver: String, cities: Vec<City>, options: SolveOptions) -> Result<Solution, String> {
        let kd_cities: Vec<KDPoint> = cities
            .iter()
            .map(|c| KDPoint::new_with_id(c.id as usize, &[c.x, c.y]))
            .collect();
        solve_with_cities(&solver, kd_cities, &options)
    }

    fn parse(input: String) -> Result<ParsedProblem, String> {
        if input.trim_start().starts_with('[') {
            let kd_cities = teeline::tsp::tsplib::parse_json_cities(&input)?;
            Ok(ParsedProblem {
                name: String::new(),
                comment: String::new(),
                distance_type: String::new(),
                cities: kd_cities.iter().map(kd_to_city).collect(),
            })
        } else {
            let data = teeline::tsp::tsplib::read_from_str(&input)?;
            let dt = data.distance_type.as_str();
            Ok(ParsedProblem {
                name: data.name.clone(),
                comment: data.comment.clone(),
                distance_type: dt.to_string(),
                cities: data.cities().iter().map(kd_to_city).collect(),
            })
        }
    }

    fn parse_and_solve(
        solver: String,
        input: String,
        options: SolveOptions,
    ) -> Result<Solution, String> {
        let problem = parse_to_tsp_problem(&input)?;
        let solver_id = teeline::tsp::find_solver(&solver)?;
        let opts = build_opts(solver_id, &options)?;
        let start = std::time::Instant::now();
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            teeline::tsp::solve_problem(solver_id, &problem, &opts)
        }))
        .map_err(|_| format!("solver '{}' panicked", solver))?
        .map(|s| Solution {
            total: s.total,
            route: s.route().iter().map(|&id| id as u32).collect(),
            duration_ms: start.elapsed().as_millis() as u32,
        })
    }

    fn compare(
        algorithms: Vec<String>,
        input: String,
        options: SolveOptions,
    ) -> Vec<CompareResult> {
        let problem = match parse_to_tsp_problem(&input) {
            Ok(p) => p,
            Err(e) => {
                return algorithms
                    .into_iter()
                    .map(|algo| CompareResult {
                        algorithm: algo,
                        solution: Err(e.clone()),
                    })
                    .collect();
            }
        };

        algorithms
            .into_iter()
            .map(|algo| {
                let solver_id = match teeline::tsp::find_solver(&algo) {
                    Ok(id) => id,
                    Err(e) => {
                        return CompareResult {
                            algorithm: algo,
                            solution: Err(e),
                        };
                    }
                };
                let opts = match build_opts(solver_id, &options) {
                    Ok(opts) => opts,
                    Err(e) => {
                        return CompareResult {
                            algorithm: algo,
                            solution: Err(e),
                        };
                    }
                };
                let start = std::time::Instant::now();
                let sol = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    teeline::tsp::solve_problem(solver_id, &problem, &opts)
                }))
                .map_err(|_| format!("solver '{}' panicked", algo))
                .and_then(|r| r)
                .map(|s| Solution {
                    total: s.total,
                    route: s.route().iter().map(|&id| id as u32).collect(),
                    duration_ms: start.elapsed().as_millis() as u32,
                });
                CompareResult {
                    algorithm: algo,
                    solution: sol,
                }
            })
            .collect()
    }

    fn compare_tours(
        solver_route: Vec<u32>,
        opt_route: Vec<u32>,
        cities: Vec<City>,
    ) -> Result<ComparisonStats, String> {
        // Length validation
        if solver_route.len() != opt_route.len() || opt_route.len() != cities.len() {
            return Err(format!(
                "dimension mismatch: solver={} opt={} cities={}",
                solver_route.len(),
                opt_route.len(),
                cities.len()
            ));
        }

        // Convert WIT City -> KDPoint
        let kd_cities: Vec<KDPoint> = cities
            .iter()
            .map(|c| KDPoint::new_with_id(c.id as usize, &[c.x, c.y]))
            .collect();

        // Build city ID set for membership validation
        let city_ids: std::collections::HashSet<usize> = kd_cities.iter().map(|c| c.id).collect();

        // Validate that every route ID exists in the cities list
        for &id in solver_route.iter().chain(opt_route.iter()) {
            if !city_ids.contains(&(id as usize)) {
                return Err(format!("unknown city id {} in route", id));
            }
        }

        // Convert route IDs
        let solver: Vec<usize> = solver_route.iter().map(|&x| x as usize).collect();
        let opt: Vec<usize> = opt_route.iter().map(|&x| x as usize).collect();

        let stats = comparison::compare_tours(&solver, &opt, &kd_cities);
        Ok(ComparisonStats {
            optimal_cost: stats.optimal_cost,
            solver_cost: stats.solver_cost,
            gap_pct: stats.gap_pct,
            shared_edges: stats.shared_edges as u32,
            solver_only_edges: stats.solver_only_edges as u32,
            optimal_only_edges: stats.optimal_only_edges as u32,
        })
    }

    fn tour_distance(route: Vec<u32>, cities: Vec<City>) -> Result<f32, String> {
        // tour_cost computes route[(i+1) % n], so a route of 0 or 1 silently
        // produces a meaningless (0.0) result rather than an error — reject
        // it explicitly rather than returning a wrong-looking answer.
        if route.len() < 2 {
            return Err("route must contain at least 2 city ids".to_string());
        }

        // Convert WIT City -> KDPoint
        let kd_cities: Vec<KDPoint> = cities
            .iter()
            .map(|c| KDPoint::new_with_id(c.id as usize, &[c.x, c.y]))
            .collect();

        // Build city ID set for membership validation. tour_cost's HashMap
        // build silently collapses duplicate ids (last write wins), which
        // would compute against the wrong coordinate with no error — reject
        // duplicates instead of letting that happen quietly.
        let city_ids: std::collections::HashSet<usize> = kd_cities.iter().map(|c| c.id).collect();
        if city_ids.len() != kd_cities.len() {
            return Err("cities list contains duplicate city ids".to_string());
        }

        // Validate that every route id exists in the cities list — tour_cost
        // does a raw HashMap index with no bounds check, so an unknown id
        // would panic across the WASM boundary instead of erroring cleanly.
        for &id in route.iter() {
            if !city_ids.contains(&(id as usize)) {
                return Err(format!("unknown city id {id} in route"));
            }
        }

        let route: Vec<usize> = route.iter().map(|&x| x as usize).collect();
        Ok(comparison::tour_cost(&route, &kd_cities))
    }

    fn compare_tours_from_input(
        solver_route: Vec<u32>,
        opt_route: Vec<u32>,
        input: String,
    ) -> Result<ComparisonStats, String> {
        if solver_route.len() != opt_route.len() {
            return Err(format!(
                "dimension mismatch: solver={} opt={}",
                solver_route.len(),
                opt_route.len()
            ));
        }
        let data = teeline::tsp::tsplib::read_from_str(&input)?;
        let backend = if data.has_explicit_weights() {
            DistanceBackend::Matrix
        } else {
            DistanceBackend::OnTheFly
        };
        let problem = data.into_problem(backend)?;

        let solver: Vec<usize> = solver_route.iter().map(|&x| x as usize).collect();
        let opt: Vec<usize> = opt_route.iter().map(|&x| x as usize).collect();

        let stats =
            comparison::compare_tours_from_source(&solver, &opt, problem.distances.as_ref());
        Ok(ComparisonStats {
            optimal_cost: stats.optimal_cost,
            solver_cost: stats.solver_cost,
            gap_pct: stats.gap_pct,
            shared_edges: stats.shared_edges as u32,
            solver_only_edges: stats.solver_only_edges as u32,
            optimal_only_edges: stats.optimal_only_edges as u32,
        })
    }

    fn tour_distance_from_input(route: Vec<u32>, input: String) -> Result<f32, String> {
        if route.len() < 2 {
            return Err("route must contain at least 2 city ids".to_string());
        }
        let data = teeline::tsp::tsplib::read_from_str(&input)?;
        let backend = if data.has_explicit_weights() {
            DistanceBackend::Matrix
        } else {
            DistanceBackend::OnTheFly
        };
        let problem = data.into_problem(backend)?;
        let route: Vec<usize> = route.iter().map(|&x| x as usize).collect();
        Ok(problem.distances.tour_length(&route))
    }
}

bindings::export!(Component with_types_in bindings);
