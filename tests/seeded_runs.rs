use teeline::tsp::{
    AcoOptions, AppOptions, CSOptions, FPAOptions, GAOptions, HeuristicOptions, LKOptions,
    RuinRecreateOptions, SAOptions, SOMOptions, Solvers, TabuOptions, TspProblem, VnsOptions,
    distance_matrix, kdtree, solve_with_context,
};

fn problem() -> TspProblem {
    let cities = kdtree::build_points(&[
        vec![0.0, 0.0],
        vec![0.0, 1.0],
        vec![1.0, 1.0],
        vec![2.0, 0.0],
        vec![2.0, 2.0],
        vec![0.0, 2.0],
        vec![3.0, 1.0],
        vec![3.0, 3.0],
    ]);
    let distances = distance_matrix::from_cities(&cities);
    TspProblem::new(cities, distances)
}

fn heuristic(seed: u64) -> HeuristicOptions {
    HeuristicOptions {
        seed: Some(seed),
        epochs: 20,
        stagnation_epochs: 5,
        platoo_epochs: 5,
        n_nearest: 3,
        verbose: false,
    }
}

fn assert_reproducible(solver: Solvers, options: &AppOptions) {
    let problem = problem();
    let first = solve_with_context(solver, &problem, options, None, None)
        .unwrap_or_else(|e| panic!("{solver:?} first run failed: {e}"));
    let second = solve_with_context(solver, &problem, options, None, None)
        .unwrap_or_else(|e| panic!("{solver:?} second run failed: {e}"));

    assert_eq!(first.route(), second.route(), "{solver:?} route");
    assert_eq!(first.total, second.total, "{solver:?} cost");
}

#[test]
fn seeded_heuristic_solvers_reproduce() {
    for solver in [
        Solvers::ParticleSwarmOptimization,
        Solvers::GravitationalSearch,
        Solvers::StochasticHill,
        Solvers::RandomShuffle,
    ] {
        let options = AppOptions {
            heuristic: Some(heuristic(7)),
            ..AppOptions::default()
        };
        assert_reproducible(solver, &options);
    }
}

#[test]
fn seeded_sa_reproduces() {
    let options = AppOptions {
        sa: Some(SAOptions {
            heuristic: heuristic(7),
            cooling_rate: 0.5,
            min_temperature: 0.001,
            max_temperature: 1_000.0,
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::SimulatedAnnealing, &options);
}

#[test]
fn seeded_ga_reproduces() {
    let options = AppOptions {
        ga: Some(GAOptions {
            heuristic: heuristic(7),
            ..GAOptions::default()
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::GeneticAlgorithm, &options);
}

#[test]
fn seeded_cs_reproduces() {
    let options = AppOptions {
        cs: Some(CSOptions {
            heuristic: heuristic(7),
            ..CSOptions::default()
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::CuckooSearch, &options);
}

#[test]
fn seeded_fpa_reproduces() {
    let options = AppOptions {
        fpa: Some(FPAOptions {
            heuristic: heuristic(7),
            ..FPAOptions::default()
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::FlowerPollination, &options);
}

#[test]
fn seeded_aco_reproduces() {
    let options = AppOptions {
        aco: Some(AcoOptions {
            heuristic: heuristic(7),
            ..AcoOptions::default()
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::AntColony, &options);
}

#[test]
fn seeded_tabu_reproduces_without_a_deadline() {
    let mut tabu = TabuOptions::default();
    tabu.heuristic = heuristic(7);
    tabu.max_seconds = 0.0;
    let options = AppOptions {
        tabu: Some(tabu),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::TabuSearch, &options);
}

#[test]
fn seeded_som_reproduces() {
    let options = AppOptions {
        som: Some(SOMOptions {
            seed: Some(7),
            epochs: 20,
            ..SOMOptions::default()
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::KohonenSom, &options);
}

#[test]
fn seeded_vns_reproduces() {
    let options = AppOptions {
        vns: Some(VnsOptions {
            heuristic: HeuristicOptions {
                seed: None,
                ..heuristic(7)
            },
            seed: Some(7),
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::VariableNeighborhoodSearch, &options);
}

#[test]
fn seeded_ruin_recreate_reproduces() {
    let options = AppOptions {
        ruin_recreate: Some(RuinRecreateOptions {
            heuristic: HeuristicOptions {
                seed: Some(7),
                epochs: 20,
                ..HeuristicOptions::default()
            },
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::RuinRecreate, &options);
}

#[test]
fn seeded_lk_reproduces() {
    let options = AppOptions {
        lk: Some(LKOptions {
            heuristic: HeuristicOptions {
                seed: None,
                ..heuristic(7)
            },
            max_depth: 2,
            seed: Some(7),
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::LinKernighan, &options);
}

#[test]
fn seeded_lk_uses_shared_seed_fallback() {
    let options = AppOptions {
        lk: Some(LKOptions {
            heuristic: heuristic(7),
            max_depth: 2,
            seed: None,
        }),
        ..AppOptions::default()
    };
    assert_reproducible(Solvers::LinKernighan, &options);
}

#[test]
fn unseeded_runs_are_valid() {
    let problem = problem();
    let options = AppOptions {
        heuristic: Some(HeuristicOptions {
            seed: None,
            epochs: 20,
            stagnation_epochs: 5,
            platoo_epochs: 5,
            n_nearest: 3,
            verbose: false,
        }),
        ..AppOptions::default()
    };
    let solution = solve_with_context(
        Solvers::ParticleSwarmOptimization,
        &problem,
        &options,
        None,
        None,
    )
    .unwrap();
    let mut ids: Vec<usize> = solution.route().to_vec();
    ids.sort_unstable();
    assert_eq!(ids, (0..8).collect::<Vec<_>>());
}
