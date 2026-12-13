use clap::{Arg, ArgAction, ArgMatches, Command};
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::thread;

use serde_json::json;
use teeline::DistanceType;
use teeline::config::{
    AppOptionsProvider, IdentityProvider, PipelineSource, resolve_distance_backend,
    resolve_pipeline_config, select_pipeline_source,
};
use teeline::tsp::{
    self, AppOptions, DistanceBackend, DistanceSource, SOMOptions, Solution, SolverKind, Solvers,
    list_solvers,
    pipeline::{PipelineStage, run_pipeline, stage_warnings},
    tsplib,
};
use tracing_subscriber::EnvFilter;

// ---------------------------------------------------------------------------
// CliArgsProvider — applies CLI tuning flags to a base AppOptions.
// Solver-aware: routes args to the right XOptions slot based on the active solver.
// ---------------------------------------------------------------------------

struct CliArgsProvider<'a> {
    args: &'a ArgMatches,
    solver: Solvers,
}

impl<'a> CliArgsProvider<'a> {
    fn new(args: &'a ArgMatches, solver: Solvers) -> Self {
        CliArgsProvider { args, solver }
    }
}

impl AppOptionsProvider for CliArgsProvider<'_> {
    fn provide(&self, mut base: AppOptions) -> Result<AppOptions, String> {
        use teeline::tsp::{
            AcoOptions, CSOptions, FPAOptions, FourierOptions, GAOptions, GlsOptions,
            HeuristicOptions, InsertionOptions, LKOptions, MemeticEaxOptions, RuinRecreateOptions,
            SAOptions, SfcOptions, SoftassignOptions, TabuOptions, VnsOptions,
        };
        match self.solver {
            Solvers::AntColony => {
                base.aco = Some(AcoOptions::from_cli(self.args)?);
            }
            Solvers::GuidedLocalSearch => {
                base.gls = Some(GlsOptions::from_cli(self.args)?);
            }
            Solvers::VariableNeighborhoodSearch => {
                base.vns = Some(VnsOptions::from_cli(self.args)?);
            }
            Solvers::RuinRecreate => {
                base.ruin_recreate = Some(RuinRecreateOptions::from_cli(self.args)?);
            }
            Solvers::Softassign => {
                base.softassign = Some(SoftassignOptions::from_cli(self.args)?);
            }
            Solvers::TabuSearch => {
                base.tabu = Some(TabuOptions::from_cli(self.args)?);
            }
            Solvers::SimulatedAnnealing => {
                base.sa = Some(SAOptions::from_cli(self.args)?);
            }
            Solvers::GeneticAlgorithm => {
                base.ga = Some(GAOptions::from_cli(self.args)?);
            }
            Solvers::CuckooSearch => {
                base.cs = Some(CSOptions::from_cli(self.args)?);
            }
            Solvers::FlowerPollination => {
                base.fpa = Some(FPAOptions::from_cli(self.args)?);
            }
            Solvers::LinKernighan => {
                base.lk = Some(LKOptions::from_cli(self.args)?);
            }
            Solvers::KohonenSom => {
                base.som = Some(SOMOptions::from_cli(self.args)?);
            }
            Solvers::Fourier => {
                base.fourier = Some(FourierOptions::from_cli(self.args)?);
            }
            Solvers::SpaceFillingCurve => {
                base.sfc = Some(SfcOptions::from_cli(self.args)?);
            }
            Solvers::Insertion => {
                base.insertion = Some(InsertionOptions::from_cli(self.args)?);
            }
            Solvers::MemeticEax => {
                base.memetic_eax = Some(MemeticEaxOptions::from_cli(self.args)?);
            }
            _ => {
                base.heuristic = Some(HeuristicOptions::from_cli(self.args)?);
            }
        }
        Ok(base)
    }
}

fn validate_seed_arg(args: &ArgMatches) -> Result<(), String> {
    if let Some(v) = args.get_one::<String>("seed") {
        v.parse::<u64>()
            .map_err(|_| format!("--seed: invalid integer `{v}`"))?;
    }
    Ok(())
}

fn solver_options_from_args(args: &ArgMatches, solver: Solvers) -> AppOptions {
    // The seed flag is global, so validate it once even for solvers whose parser
    // bypasses `HeuristicOptions::from_cli` (GLS, SFC, insertion, and their peers).
    if let Err(e) = validate_seed_arg(args) {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
    match CliArgsProvider::new(args, solver).provide(AppOptions::default()) {
        Ok(opts) => opts,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
    }
}

// ---------------------------------------------------------------------------
// CLI definition
// ---------------------------------------------------------------------------

fn build_cli() -> Command {
    let tuning = tuning_args();

    let solve_cmd = Command::new("solve")
        .about(
            "Solve a TSP instance. Warm-started solvers (2opt, 3opt, tabu, lk, gls, vns, \
                ruin_recreate) auto-expand to \
                pipeline(nn, solver); stochastic solvers (sa, ga, pso, cs, fpa, stochastic_hill, aco) \
                auto-expand to pipeline(shuffle, solver).",
        )
        .arg(
            Arg::new("solver")
                .index(1)
                .help("algorithm to use, or preset: classic, fast, thorough")
                .value_parser(Solvers::variants())
                .required(true)
                .value_name("SOLVER_NAME")
                .ignore_case(true),
        )
        .arg(
            Arg::new("no_seed")
                .long("no-seed")
                .help("disable automatic warm-start; run solver from input city order")
                .action(ArgAction::SetTrue)
                .required(false),
        )
        .arg(
            Arg::new("output_format")
                .long("output-format")
                .value_name("FORMAT")
                .value_parser(["text", "json"])
                .default_value("text")
                .help("output format: text (default) or json"),
        )
        .args(tuning.clone());

    let pipeline_cmd = Command::new("pipeline")
        .about(
            "Chain multiple solvers; each stage warm-starts from the previous result. \
                Provide either --steps or --config (mutually exclusive).",
        )
        .arg(
            Arg::new("steps")
                .long("steps")
                .value_delimiter(',')
                .value_name("SOLVERS")
                .help("comma-separated solver names to chain (e.g. nn,2opt,sa)")
                .required(false),
        )
        .arg(
            Arg::new("config")
                .long("config")
                .value_name("PATH")
                .help("path to a TOML config file with per-stage option overrides")
                .required(false),
        )
        .args(tuning);

    let convert_cmd = Command::new("convert")
        .about("Convert a DiscOpt coordinate file (or directory) to TSPLIB format")
        .arg(
            Arg::new("input")
                .long("input")
                .short('i')
                .value_name("PATH")
                .help("input file or directory")
                .required(true),
        )
        .arg(
            Arg::new("output")
                .long("output")
                .short('o')
                .value_name("PATH")
                .help("output file or directory (default: ./data/discopt/)")
                .required(false),
        );

    let solvers_cmd = Command::new("solvers")
        .about("List supported solvers")
        .arg(
            Arg::new("short")
                .long("short")
                .action(ArgAction::SetTrue)
                .help("machine-readable: one alias per line (suitable for shell scripting)"),
        )
        .arg(
            Arg::new("heuristic")
                .long("heuristic")
                .action(ArgAction::SetTrue)
                .conflicts_with("exact")
                .help("show only heuristic solvers"),
        )
        .arg(
            Arg::new("exact")
                .long("exact")
                .action(ArgAction::SetTrue)
                .conflicts_with("heuristic")
                .help("show only exact solvers"),
        )
        .arg(
            Arg::new("output_format")
                .long("output-format")
                .value_name("FORMAT")
                .value_parser(["text", "json"])
                .default_value("text")
                .help("output format: text (default) or json"),
        );

    Command::new("Teeline")
        .version(tsp::VERSION)
        .author(tsp::AUTHOR)
        .about("Traveling Salesman Problem solver")
        .subcommand_required(true)
        .subcommand(solve_cmd)
        .subcommand(pipeline_cmd)
        .subcommand(convert_cmd)
        .subcommand(solvers_cmd)
}

fn main() {
    // --usage-spec bypasses subcommand dispatch: prints the usage spec so it can
    // be piped into `usage generate completion <shell>` without a runtime dependency.
    if std::env::args().any(|a| a == "--usage-spec") {
        let spec = usage::spec::Spec::from(&build_cli());
        print!("{spec}");
        return;
    }

    let cli = build_cli().get_matches();

    match cli.subcommand() {
        Some(("solve", args)) => run_solve(args),
        Some(("pipeline", args)) => run_pipeline_cmd(args),
        Some(("convert", args)) => run_convert(args),
        Some(("solvers", args)) => run_solvers(args),
        _ => unreachable!("clap ensures a subcommand is always present"),
    }
}

fn tuning_args() -> Vec<Arg> {
    vec![
        Arg::new("epochs")
            .long("epochs")
            .help("maximum iterations before stopping, 0 is forever (rejected by ruin_recreate)")
            .required(false),
        Arg::new("stagnation_epochs")
            .long("stagnation_epochs")
            .help(
                "consecutive non-improving epochs before stopping early; 0 = never stop early \
                 (honoured by: ga, pso, cs, fpa, gsa, sa, aco, som, tabu, vns; for fourier it \
                 counts harmonic stages, not epochs, and has no effect at or above --k-max \
                 minus one)",
            )
            .required(false),
        Arg::new("max_seconds")
            .long("max-seconds")
            .value_name("SECONDS")
            .help("tabu: wall-clock deadline in seconds; 0 disables it (default 280)")
            .action(ArgAction::Set)
            .required(false),
        // The misspelled spelling is kept as a hidden alias so existing scripts and CI keep
        // working; the correctly-spelled flag is what help documents.
        Arg::new("platoo_epochs")
            .long("plateau_epochs")
            .alias("platoo_epochs")
            .help("steps without improvement before stopping (0 disables); ignored by vns and ruin_recreate")
            .required(false),
        Arg::new("n_nearest")
            .long("n_nearest")
            .help("nearest neighbours to look for")
            .required(false),
        Arg::new("tau_steps")
            .long("tau_steps")
            .value_name("N")
            .help("softassign: geometric cooling steps (default 20)")
            .required(false),
        Arg::new("sinkhorn_sweeps")
            .long("sinkhorn_sweeps")
            .value_name("N")
            .help("softassign: row and column normalizations per temperature (default 16)")
            .required(false),
        Arg::new("pop_size")
            .long("pop-size")
            .value_name("N")
            .help("Memetic EAX: population size (default 100, minimum 2)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("children_per_pair")
            .long("children-per-pair")
            .value_name("N")
            .help("Memetic EAX: offspring considered per parent (default 15)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("strategy")
            .long("strategy")
            .value_name("NAME")
            .help("Insertion: nearest, farthest (default), cheapest; EAX: single_ab, rand, hybrid (default)")
            .value_parser(["single_ab", "rand", "hybrid", "nearest", "farthest", "cheapest"])
            .action(ArgAction::Set)
            .required(false),
        Arg::new("stall_epochs")
            .long("stall-epochs")
            .value_name("N")
            .help(
                "Memetic EAX: stagnant generations before hybrid switches to single_ab; \
                 the solver stops at twice this count (default 50; falls back to \
                 --stagnation_epochs when omitted, where 0 keeps the default)",
            )
            .action(ArgAction::Set)
            .required(false),
        Arg::new("candidate_k")
            .long("candidate-k")
            .value_name("N")
            .help("Memetic EAX: nearest-neighbour list size for patching and local search (default 20; falls back to --n_nearest when omitted)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("n_elite")
            .long("n_elite")
            .help("strongest individuals to pass directly to next generation")
            .required(false),
        Arg::new("mutation_probability")
            .long("mutation_probability")
            .help("probability of swapping two cities on a new individual")
            .required(false),
        Arg::new("cooling_rate")
            .long("cooling_rate")
            .help("cooling rate for simulated annealing")
            .required(false),
        Arg::new("min_temperature")
            .long("min_temperature")
            .help("minimum temperature")
            .required(false),
        Arg::new("max_temperature")
            .long("max_temperature")
            .help("maximum temperature")
            .required(false),
        Arg::new("input")
            .long("input")
            .short('i')
            .value_name("FILE_PATH")
            .help("path to TSPLIB input file (reads stdin if omitted)")
            .required(false),
        Arg::new("verbose")
            .long("verbose")
            .short('v')
            .help("print debug lines")
            .action(ArgAction::SetTrue)
            .required(false),
        Arg::new("optimal_tour")
            .long("optimal-tour")
            .value_name("FILE_PATH")
            .help("path to .opt.tour file; overlays optimal route and prints gap")
            .required(false),
        Arg::new("distance_type")
            .long("distance-type")
            .help("override distance formula: euc_2d, geo (default: from file header)")
            .required(false),
        Arg::new("distance_backend")
            .long("distance-backend")
            .help("distance backend: auto (default), matrix, or on-the-fly")
            .value_parser(["auto", "matrix", "on-the-fly"])
            .required(false),
        Arg::new("max_depth")
            .long("max-depth")
            .help("LK: max sequential-search chain depth (default 5; depth-1 = 2-opt, depth-5 = full LK quality)")
            .value_name("N")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("seed")
            .long("seed")
            .help(
                "Shared RNG seed for reproducible runs; honoured by stochastic solvers and \
                 ignored by deterministic ones. Unrelated to --no-seed, which disables the \
                 warm-start prefix.",
            )
            .value_name("N")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("learning_rate")
            .long("learning_rate")
            .help("SOM: initial learning rate η₀ (default 0.8)")
            .required(false),
        Arg::new("radius_fraction")
            .long("radius_fraction")
            .help("SOM: initial neighbourhood radius as fraction of neuron count (default 0.1)")
            .required(false),
        Arg::new("neuron_multiplier")
            .long("neuron_multiplier")
            .help("SOM: neurons = n_cities × multiplier (default 8)")
            .required(false),
        Arg::new("k_max")
            .long("k-max")
            .value_name("N")
            .help(
                "Fourier: max coefficient count (default 4). Primary quality lever for \
                 larger instances (a280: +103% gap at default → +25% at k_max=32). Total \
                 gradient steps scale as k_max × epochs with no upper bound enforced, so \
                 large values cost real wall time (measured ~4.25s vs ~0.19s on a280 at \
                 k_max=32 vs default, both m=200) or can hang on very large values; see \
                 docs/algorithms/fourier.md",
            )
            .action(ArgAction::Set)
            .required(false),
        Arg::new("m")
            .long("m")
            .value_name("N")
            .help(
                "Fourier: curve sampling resolution (default 200). Scaling m alone \
                 (without k_max) can worsen quality; k_max is the primary lever, see \
                 docs/algorithms/fourier.md",
            )
            .action(ArgAction::Set)
            .required(false),
        Arg::new("alpha")
            .long("alpha")
            .value_name("N")
            .help(
                "ACO: pheromone influence on transition probability (default 1.0); \
                 GLS: penalty strength alpha in (0, 1] (default 0.3)",
            )
            .action(ArgAction::Set)
            .required(false),
        Arg::new("gls_max_cities")
            .long("gls_max_cities")
            .value_name("N")
            .help(
                "GLS: maximum city count before the size guard rejects \
                 (default 2000; larger values take longer and use more memory)",
            )
            .action(ArgAction::Set)
            .required(false),
        Arg::new("beta")
            .long("beta")
            .value_name("N")
            .help("ACO: heuristic (1/distance) influence on transition probability (default 2.0, max 6.0)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("evaporation_rate")
            .long("evaporation-rate")
            .value_name("N")
            .help("ACO: fraction of pheromone lost per epoch, in (0, 1) (default 0.5)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("num_ants")
            .long("num-ants")
            .value_name("N")
            .help("ACO: colony size — number of ants constructing tours per epoch (default 25)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("curve_type")
            .long("curve-type")
            .value_name("TYPE")
            .value_parser(["hilbert", "morton"])
            .help("SFC: curve type, `hilbert` (default) or `morton`")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("sfc_order")
            .long("sfc-order")
            .value_name("P")
            .value_parser(clap::value_parser!(u8).range(1..=16))
            .help("SFC: grid order p in 1..=16 (default 16); the grid is 2^p × 2^p")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("aspect_scaling")
            .long("aspect-scaling")
            .value_name("MODE")
            .value_parser(["uniform", "stretch_to_square"])
            .help("SFC: `uniform` (default) or `stretch_to_square`")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("sfc_rotation")
            .long("sfc-rotation")
            .value_name("DEG")
            .value_parser(["0", "90", "180", "270"])
            .help("SFC: rotation 0, 90, 180 or 270 (default 0)")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("sfc_mirror")
            .long("sfc-mirror")
            .help("SFC: mirror the grid before indexing")
            .action(ArgAction::SetTrue)
            .required(false),
        Arg::new("multi_orientation")
            .long("multi-orientation")
            .value_name("N")
            .num_args(0..=1)
            .require_equals(true)
            .default_missing_value("8")
            .help("SFC: best-of-N orientations (0..=8, default 8; 0 disables); omit N for 8")
            .action(ArgAction::Set)
            .required(false),
        Arg::new("tie_breaker")
            .long("tie-breaker")
            .value_name("MODE")
            .value_parser(["input_order", "lexicographic", "nearest_prev"])
            .help("SFC: `input_order` (default), `lexicographic` or `nearest_prev`")
            .action(ArgAction::Set)
            .required(false),
    ]
}

// ---------------------------------------------------------------------------
// Subcommand handlers
// ---------------------------------------------------------------------------

fn resolve_preset(name: &str) -> Option<Vec<Solvers>> {
    match name {
        "classic" => Some(vec![
            Solvers::NearestNeighbor,
            Solvers::TwoOpt,
            Solvers::SimulatedAnnealing,
        ]),
        "fast" => Some(vec![Solvers::NearestNeighbor, Solvers::TwoOpt]),
        "thorough" => Some(vec![
            Solvers::NearestNeighbor,
            Solvers::ThreeOpt,
            Solvers::SimulatedAnnealing,
        ]),
        _ => None,
    }
}

fn run_solve(args: &ArgMatches) {
    let solver_name = args.get_one::<String>("solver").unwrap().as_str();
    let no_seed = args.get_flag("no_seed");
    let json_mode = args
        .get_one::<String>("output_format")
        .map(|s| s == "json")
        .unwrap_or(false);

    if let Some(steps) = resolve_preset(solver_name) {
        run_as_pipeline(&steps, args, json_mode);
        return;
    }

    let solver =
        Solvers::from_str(solver_name).expect("unknown solver — clap should have caught this");

    if !no_seed {
        if solver.auto_expand_with_nn() {
            run_as_pipeline(&[Solvers::NearestNeighbor, solver], args, json_mode);
        } else if solver.auto_expand_with_shuffle() {
            run_as_pipeline(&[Solvers::RandomShuffle, solver], args, json_mode);
        } else {
            run_as_pipeline(&[solver], args, json_mode);
        }
    } else {
        run_as_pipeline(&[solver], args, json_mode);
    }
}

fn run_pipeline_cmd(args: &ArgMatches) {
    let config_path: Option<PathBuf> = args.get_one::<String>("config").map(PathBuf::from);
    let steps_vec: Option<Vec<String>> = args
        .get_many::<String>("steps")
        .map(|m| m.cloned().collect());

    if config_path.is_some() && args.get_one::<String>("seed").is_some() {
        eprintln!(
            "error: --seed cannot be combined with --config; set `seed` in each stage table instead"
        );
        std::process::exit(1);
    }

    match select_pipeline_source(config_path.as_deref(), steps_vec.as_deref()) {
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
        Ok(PipelineSource::Config(path)) => {
            let config = match resolve_pipeline_config(&path, &IdentityProvider) {
                Ok(config) => config,
                Err(e) => {
                    eprintln!("error: {e}");
                    std::process::exit(1);
                }
            };
            run_as_pipeline_stages(config.stages, args, false, config.distance_backend);
        }
        Ok(PipelineSource::Steps(solvers)) => {
            run_as_pipeline(&solvers, args, false);
        }
    }
}

fn run_as_pipeline(steps: &[Solvers], args: &ArgMatches, json_mode: bool) {
    let stage_configs: Vec<(Solvers, AppOptions)> = steps
        .iter()
        .map(|&s| {
            let stage_args = pipeline_stage_args(args, steps, s);
            (s, solver_options_from_args(&stage_args, s))
        })
        .collect();
    run_as_pipeline_stages(stage_configs, args, json_mode, DistanceBackend::Auto);
}

fn pipeline_stage_args(args: &ArgMatches, steps: &[Solvers], solver: Solvers) -> ArgMatches {
    let mut stage_args = args.clone();
    if steps.contains(&Solvers::Insertion)
        && steps.contains(&Solvers::MemeticEax)
        && let Some(strategy) = args.get_one::<String>("strategy")
        && ((solver == Solvers::Insertion && strategy.parse::<teeline::tsp::EaxStrategy>().is_ok())
            || (solver == Solvers::MemeticEax
                && teeline::tsp::InsertionStrategy::parse(strategy).is_ok()))
    {
        stage_args.remove_one::<String>("strategy");
    }
    stage_args
}

fn run_as_pipeline_stages(
    stage_configs: Vec<(Solvers, AppOptions)>,
    args: &ArgMatches,
    json_mode: bool,
    config_backend: DistanceBackend,
) {
    let verbose = args.get_flag("verbose");
    let default_level = if verbose { "debug" } else { "info" };
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::from_default_env()
                .add_directive(format!("teeline={default_level}").parse().unwrap()),
        )
        .with_writer(std::io::stderr)
        .try_init();

    let solvers: Vec<Solvers> = stage_configs.iter().map(|(s, _)| *s).collect();
    for warning in stage_warnings(&solvers) {
        eprintln!("warning: {warning}");
    }

    let tsp_data = if let Some(input_file_path) = args.get_one::<String>("input") {
        read_tsp_data_from_file(Path::new(input_file_path.as_str()))
    } else {
        read_tsp_data_from_stdin()
    };

    let tsp_data = if let Some(dt_str) = args.get_one::<String>("distance_type") {
        match dt_str.parse::<DistanceType>() {
            Ok(dt) => tsp_data.with_distance_type(dt),
            Err(e) => {
                eprintln!("error: --distance-type: {e}");
                std::process::exit(1);
            }
        }
    } else {
        tsp_data
    };

    tracing::info!(name = %tsp_data.name, comment = %tsp_data.comment,
                   cities = tsp_data.len(), "problem loaded");

    let backend = match resolve_distance_backend(
        args.get_one::<String>("distance_backend")
            .map(String::as_str),
        config_backend,
    ) {
        Ok(backend) => backend,
        Err(e) => {
            eprintln!("error: --distance-backend: {e}");
            std::process::exit(1);
        }
    };

    let problem = match tsp_data.into_problem(backend) {
        Ok(problem) => problem,
        Err(e) => {
            eprintln!("Error building the distance source: {e}");
            std::process::exit(1);
        }
    };

    let opt_tour = args.get_one::<String>("optimal_tour").and_then(|p| {
        match teeline::tsp::opt_tour::read_from_file(Path::new(p.as_str())) {
            Ok(t) => Some(t),
            Err(e) => {
                eprintln!("--optimal-tour: {e}");
                None
            }
        }
    });

    let stages: Vec<PipelineStage> = stage_configs
        .into_iter()
        .map(|(solver, options)| PipelineStage::new(solver, options, problem.clone(), None))
        .collect();

    let n_stages = stages.len();
    let span = tracing::info_span!("solver", n_stages);
    let tour = thread::spawn(move || {
        let _enter = span.entered();
        let tour = run_pipeline(&stages).expect("solver failed");
        tracing::info!(tour_length = tour.total, "solver finished");
        if !json_mode {
            print_solution(&tour, false);
        }
        tour
    })
    .join()
    .expect("Solver thread failed");

    let opt_cmp = opt_tour.as_ref().and_then(|ot| {
        compute_optimal_comparison(
            tour.total,
            problem.distances.as_ref(),
            problem.cities.len(),
            ot,
        )
    });

    if json_mode {
        print_solution_json(&tour, false, opt_cmp.as_ref());
    } else if let Some(ref cmp) = opt_cmp {
        print_optimal_comparison(tour.total, cmp);
    }
}

fn run_convert(args: &ArgMatches) {
    let input = PathBuf::from(args.get_one::<String>("input").unwrap());
    let output = PathBuf::from(
        args.get_one::<String>("output")
            .map(|s| s.as_str())
            .unwrap_or("./data/discopt"),
    );

    if input.is_dir() {
        let (ok, errors) = tsp::convert::convert_dir(&input, &output);
        for (path, err) in &errors {
            eprintln!("error: {}: {}", path.display(), err);
        }
        println!("converted {ok}/{} files", ok + errors.len());
        if !errors.is_empty() {
            std::process::exit(1);
        }
    } else {
        let out_path = if output.is_dir() || output.extension().is_none() {
            let stem = input.file_stem().unwrap_or_default();
            output.join(stem).with_extension("tsp")
        } else {
            output
        };
        if let Err(e) = tsp::convert::convert_file(&input, &out_path) {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
    }
}

fn run_solvers(args: &ArgMatches) {
    let only_heuristic = args.get_flag("heuristic");
    let only_exact = args.get_flag("exact");
    let short = args.get_flag("short");
    let json_mode = args
        .get_one::<String>("output_format")
        .map(|s| s == "json")
        .unwrap_or(false);

    if json_mode {
        print_solvers_json(only_heuristic, only_exact);
    } else if short {
        print_solvers_short(only_heuristic, only_exact);
    } else {
        print_solvers_table(only_heuristic, only_exact);
    }
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

fn solver_meta_matches(m: &tsp::SolverMeta, only_heuristic: bool, only_exact: bool) -> bool {
    if only_heuristic {
        m.kind == SolverKind::Heuristic
    } else if only_exact {
        m.kind == SolverKind::Exact
    } else {
        true
    }
}

fn print_solvers_table(only_heuristic: bool, only_exact: bool) {
    println!("{:<22} {:<8} TYPE", "NAME", "ALIAS");
    for m in Solvers::all_meta()
        .iter()
        .filter(|m| solver_meta_matches(m, only_heuristic, only_exact))
    {
        println!(
            "{:<22} {:<8} {}",
            m.name,
            m.alias.unwrap_or("—"),
            m.kind.as_str()
        );
    }
}

fn print_solvers_short(only_heuristic: bool, only_exact: bool) {
    for m in Solvers::all_meta()
        .iter()
        .filter(|m| solver_meta_matches(m, only_heuristic, only_exact))
    {
        println!("{}", m.short());
    }
}

fn print_solvers_json(only_heuristic: bool, only_exact: bool) {
    let arr: Vec<_> = list_solvers()
        .iter()
        .filter(|s| {
            if only_heuristic {
                !s.exact && s.category != "Utility"
            } else if only_exact {
                s.exact
            } else {
                true
            }
        })
        .map(|s| {
            json!({
                "name": s.name,
                "alias": s.alias,
                "category": s.category,
                "complexity": s.complexity,
                "has_options": s.has_options,
                "exact": s.exact,
            })
        })
        .collect();
    println!("{}", serde_json::to_string(&arr).unwrap());
}

fn print_solution(tour: &Solution, is_optimized: bool) {
    let optimization_flag = if is_optimized { 1 } else { 0 };
    println!("{:.5} {}", tour.total, optimization_flag);
    for city_id in tour.route().iter() {
        print!("{} ", city_id);
    }
    println!();
}

struct OptimalComparison {
    optimal_cost: f32,
    gap_pct: f32,
    opt_name: String,
}

fn compute_optimal_comparison(
    solver_cost: f32,
    distances: &dyn DistanceSource,
    n_cities: usize,
    opt_tour: &teeline::tsp::opt_tour::OptTour,
) -> Option<OptimalComparison> {
    if opt_tour.dimension != n_cities {
        eprintln!(
            "--optimal-tour: dimension mismatch ({} vs {}); skipping comparison",
            opt_tour.dimension, n_cities
        );
        return None;
    }
    let optimal_cost = distances.tour_length(&opt_tour.route);
    let gap_pct = if optimal_cost > 0.0 {
        (solver_cost - optimal_cost) / optimal_cost * 100.0
    } else {
        0.0
    };
    Some(OptimalComparison {
        optimal_cost,
        gap_pct,
        opt_name: opt_tour.name.clone(),
    })
}

fn print_optimal_comparison(solver_cost: f32, cmp: &OptimalComparison) {
    eprintln!("--- Comparison ---");
    eprintln!(
        "Optimal  : {:.5}  (from {})",
        cmp.optimal_cost, cmp.opt_name
    );
    eprintln!("Solver   : {:.5}", solver_cost);
    if cmp.gap_pct.abs() < 0.001 {
        eprintln!("Gap      : 0.00 % (matches optimal)");
    } else {
        eprintln!("Gap      : {:+.2} %", cmp.gap_pct);
    }
}

fn print_solution_json(tour: &Solution, is_optimized: bool, opt: Option<&OptimalComparison>) {
    let route: Vec<usize> = tour.route().to_vec();
    let mut obj = json!({
        "cost": tour.total,
        "optimized": is_optimized,
        "route": route,
    });
    if let Some(cmp) = opt {
        obj["optimal_cost"] = json!(cmp.optimal_cost);
        obj["gap_pct"] = json!(cmp.gap_pct);
    }
    println!("{}", obj);
}

fn read_tsp_data_from_file(file_path: &Path) -> tsplib::TspLibData {
    if !file_path.exists() {
        eprintln!("File doesnt exists: {:?}", file_path);
        std::process::exit(1);
    }

    match tsplib::read_from_file(file_path) {
        Err(err_msg) => {
            eprintln!("Error in TSPLIB file: {:?}", err_msg);
            std::process::exit(1);
        }
        Ok(tsp_data_) => tsp_data_,
    }
}

fn read_tsp_data_from_stdin() -> tsplib::TspLibData {
    match tsplib::read_from_stdin() {
        Err(err_msg) => {
            eprintln!("Failed to read TSPLIB file from STDIN: {:?}", err_msg);
            std::process::exit(1);
        }
        Ok(tsp_data_) => tsp_data_,
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use teeline::tsp::HeuristicOptions;

    /// Minimal clap Command that mirrors the args read by `solver_options_from_args`.
    fn options_cmd() -> Command {
        Command::new("test")
            .arg(Arg::new("solver").index(1).required(true))
            .arg(
                Arg::new("no_seed")
                    .long("no-seed")
                    .action(ArgAction::SetTrue),
            )
            .args(tuning_args())
    }

    #[test]
    fn insertion_strategy_cli_validation() {
        use teeline::tsp::InsertionStrategy;
        for (name, expected) in [
            ("nearest", InsertionStrategy::Nearest),
            ("farthest", InsertionStrategy::Farthest),
            ("cheapest", InsertionStrategy::Cheapest),
        ] {
            let args = options_cmd().get_matches_from(["test", "ins", "--strategy", name]);
            let opts = CliArgsProvider::new(&args, Solvers::Insertion)
                .provide(AppOptions::default())
                .unwrap();
            assert_eq!(opts.insertion.unwrap().strategy, expected);
        }
        assert!(
            options_cmd()
                .try_get_matches_from(["test", "ins", "--strategy", "invalid"])
                .is_err()
        );
        let args = options_cmd().get_matches_from(["test", "ins", "--strategy", "rand"]);
        assert!(
            CliArgsProvider::new(&args, Solvers::Insertion)
                .provide(AppOptions::default())
                .is_err()
        );
        let args = options_cmd().get_matches_from(["test", "eax", "--strategy", "nearest"]);
        assert!(
            CliArgsProvider::new(&args, Solvers::MemeticEax)
                .provide(AppOptions::default())
                .is_err()
        );
    }

    #[test]
    fn insertion_and_eax_pipeline_share_strategy_flag() {
        let steps = [Solvers::Insertion, Solvers::MemeticEax];
        for value in ["nearest", "rand"] {
            let args = options_cmd().get_matches_from(["test", "ins", "--strategy", value]);
            let insertion_args = pipeline_stage_args(&args, &steps, Solvers::Insertion);
            let insertion = CliArgsProvider::new(&insertion_args, Solvers::Insertion)
                .provide(AppOptions::default())
                .unwrap()
                .insertion
                .unwrap();
            let eax_args = pipeline_stage_args(&args, &steps, Solvers::MemeticEax);
            let eax = CliArgsProvider::new(&eax_args, Solvers::MemeticEax)
                .provide(AppOptions::default())
                .unwrap()
                .memetic_eax
                .unwrap();
            assert_eq!(
                insertion.strategy,
                if value == "nearest" {
                    teeline::tsp::InsertionStrategy::Nearest
                } else {
                    teeline::tsp::InsertionStrategy::Farthest
                }
            );
            assert_eq!(
                eax.strategy,
                if value == "rand" {
                    teeline::tsp::EaxStrategy::Rand
                } else {
                    teeline::tsp::EaxStrategy::Hybrid
                }
            );
        }
    }

    #[test]
    fn test_tabu_options_defaults_from_cli() {
        let args = options_cmd().get_matches_from(["test", "tabu"]);
        let opts = solver_options_from_args(&args, Solvers::TabuSearch);
        let tabu = opts.tabu.expect("tabu options");
        assert_eq!(tabu.heuristic.epochs, 0);
        assert_eq!(tabu.heuristic.stagnation_epochs, 50_000);
        assert!((tabu.max_seconds - 280.0).abs() < 1e-9);
    }

    #[test]
    fn test_tabu_options_parse_cli_values() {
        let args = options_cmd().get_matches_from([
            "test",
            "tabu",
            "--epochs",
            "500",
            "--stagnation_epochs",
            "100",
            "--max-seconds",
            "12.5",
        ]);
        let opts = solver_options_from_args(&args, Solvers::TabuSearch);
        let tabu = opts.tabu.expect("tabu options");
        assert_eq!(tabu.heuristic.epochs, 500);
        assert_eq!(tabu.heuristic.stagnation_epochs, 100);
        assert!((tabu.max_seconds - 12.5).abs() < 1e-9);
    }

    #[test]
    fn test_tabu_options_invalid_max_seconds_errors() {
        let args = options_cmd().get_matches_from(["test", "tabu", "--max-seconds", "bad"]);
        let result =
            CliArgsProvider::new(&args, Solvers::TabuSearch).provide(AppOptions::default());
        assert!(result.is_err(), "expected Err for --max-seconds bad");
    }

    #[test]
    fn test_solver_options_defaults_preserved_when_no_args() {
        let args = options_cmd().get_matches_from(["test", "nn"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        let h = opts.heuristic.unwrap_or_default();
        assert!(!h.verbose);
        assert_eq!(h.epochs, HeuristicOptions::default().epochs);
        assert_eq!(h.n_nearest, HeuristicOptions::default().n_nearest);
    }

    #[test]
    fn test_solver_options_verbose_flag_sets_verbose() {
        let args = options_cmd().get_matches_from(["test", "nn", "--verbose"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert!(opts.heuristic.unwrap_or_default().verbose);
    }

    #[test]
    fn test_solver_options_epochs_parsed() {
        let args = options_cmd().get_matches_from(["test", "nn", "--epochs", "500"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert_eq!(opts.heuristic.unwrap_or_default().epochs, 500);
    }

    #[test]
    fn test_solver_options_invalid_epochs_errors() {
        // Invalid parse must now return Err (strict CLI validation).
        let args = options_cmd().get_matches_from(["test", "nn", "--epochs", "bad"]);
        let result =
            CliArgsProvider::new(&args, Solvers::NearestNeighbor).provide(AppOptions::default());
        assert!(result.is_err(), "expected Err for --epochs bad");
    }

    #[test]
    fn test_solver_options_epochs_zero_is_valid() {
        // epochs=0 is a documented "run forever" sentinel — must not be rejected.
        let args = options_cmd().get_matches_from(["test", "nn", "--epochs", "0"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert_eq!(opts.heuristic.unwrap_or_default().epochs, 0);
    }

    #[test]
    fn test_solver_options_platoo_epochs_parsed() {
        let args = options_cmd().get_matches_from(["test", "nn", "--platoo_epochs", "200"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert_eq!(opts.heuristic.unwrap_or_default().platoo_epochs, 200);
    }

    /// The correctly-spelled flag must work; it is the documented spelling.
    #[test]
    fn test_vns_cli_defaults_use_its_own_options() {
        let args = options_cmd().get_matches_from(["test", "vns"]);
        let opts = solver_options_from_args(&args, Solvers::VariableNeighborhoodSearch);
        let vns = opts.vns.expect("vns options");
        assert_eq!(vns.heuristic.epochs, 2000);
        assert_eq!(vns.heuristic.n_nearest, 10);
        assert_eq!(vns.seed, None);
    }

    #[test]
    fn test_vns_cli_reads_seed_epochs_and_width() {
        let args = options_cmd().get_matches_from([
            "test",
            "vns",
            "--seed",
            "7",
            "--epochs",
            "50",
            "--n_nearest",
            "6",
        ]);
        let opts = solver_options_from_args(&args, Solvers::VariableNeighborhoodSearch);
        let vns = opts.vns.expect("vns options");
        assert_eq!(vns.heuristic.epochs, 50);
        assert_eq!(vns.heuristic.n_nearest, 6);
        assert_eq!(vns.seed, Some(7));
    }

    #[test]
    fn test_solver_options_pso_seed_parsed() {
        let args = options_cmd().get_matches_from(["test", "pso", "--seed", "7"]);
        let opts = solver_options_from_args(&args, Solvers::ParticleSwarmOptimization);
        assert_eq!(opts.heuristic.unwrap().seed, Some(7));
    }

    #[test]
    fn test_ruin_recreate_cli_defaults_use_its_own_options() {
        let args = options_cmd().get_matches_from(["test", "ruin_recreate"]);
        let opts = solver_options_from_args(&args, Solvers::RuinRecreate);
        let rr = opts.ruin_recreate.expect("ruin_recreate options");
        assert_eq!(rr.heuristic.epochs, 300_000);
        assert_eq!(rr.heuristic.seed, None);
    }

    #[test]
    fn test_ruin_recreate_cli_reads_seed_and_epochs() {
        let args = options_cmd().get_matches_from(["test", "rr", "--seed", "7", "--epochs", "50"]);
        let opts = solver_options_from_args(&args, Solvers::RuinRecreate);
        let rr = opts.ruin_recreate.expect("ruin_recreate options");
        assert_eq!(rr.heuristic.epochs, 50);
        assert_eq!(rr.heuristic.seed, Some(7));
    }

    #[test]
    fn test_solver_options_aco_seed_parsed() {
        let args = options_cmd().get_matches_from(["test", "aco", "--seed", "7"]);
        let opts = solver_options_from_args(&args, Solvers::AntColony);
        assert_eq!(opts.aco.unwrap().heuristic.seed, Some(7));
    }

    #[test]
    fn test_solver_options_tabu_seed_parsed() {
        let args = options_cmd().get_matches_from(["test", "tabu", "--seed", "7"]);
        let opts = solver_options_from_args(&args, Solvers::TabuSearch);
        assert_eq!(opts.tabu.unwrap().heuristic.seed, Some(7));
    }

    #[test]
    fn test_solver_options_som_seed_parsed() {
        let args = options_cmd().get_matches_from(["test", "som", "--seed", "7"]);
        let opts = solver_options_from_args(&args, Solvers::KohonenSom);
        assert_eq!(opts.som.unwrap().seed, Some(7));
    }

    #[test]
    fn test_solver_options_lk_seed_sets_both_fields() {
        let args = options_cmd().get_matches_from(["test", "lk", "--seed", "7"]);
        let opts = solver_options_from_args(&args, Solvers::LinKernighan);
        let lk = opts.lk.unwrap();
        assert_eq!(lk.seed, Some(7));
        assert_eq!(lk.heuristic.seed, Some(7));
        assert!(lk.validate().is_ok());
    }

    #[test]
    fn test_validate_seed_arg_rejects_invalid_integer() {
        let args = options_cmd().get_matches_from(["test", "gls", "--seed", "nope"]);
        let err = validate_seed_arg(&args).unwrap_err();
        assert!(err.contains("--seed"), "error should name the flag: {err}");
    }

    #[test]
    fn test_validate_seed_arg_accepts_full_u64() {
        let args =
            options_cmd().get_matches_from(["test", "sfc", "--seed", "18446744073709551615"]);
        assert!(validate_seed_arg(&args).is_ok());
    }

    #[test]
    fn test_solver_options_plateau_epochs_parsed() {
        let args = options_cmd().get_matches_from(["test", "nn", "--plateau_epochs", "200"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert_eq!(opts.heuristic.unwrap_or_default().platoo_epochs, 200);
    }

    /// The misspelled flag stays accepted so existing scripts keep working.
    #[test]
    fn test_solver_options_plateau_epochs_old_spelling_still_accepted() {
        let args = options_cmd().get_matches_from(["test", "nn", "--platoo_epochs", "200"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert_eq!(opts.heuristic.unwrap_or_default().platoo_epochs, 200);
    }

    /// Help text is the only place users learn the flag name, so it must render the spelling that
    /// is actually accepted. A hyphenated form here would be a flag that does not parse.
    #[test]
    fn test_plateau_epochs_help_shows_an_accepted_spelling() {
        let rendered = options_cmd().render_help().to_string();
        assert!(
            rendered.contains("--plateau_epochs"),
            "help must document the accepted flag name:\n{rendered}"
        );
        assert!(
            !rendered.contains("--platoo-epochs"),
            "help must not document a hyphenated spelling the parser rejects"
        );
    }

    #[test]
    fn test_solver_options_n_nearest_parsed() {
        let args = options_cmd().get_matches_from(["test", "nn", "--n_nearest", "5"]);
        let opts = solver_options_from_args(&args, Solvers::NearestNeighbor);
        assert_eq!(opts.heuristic.unwrap_or_default().n_nearest, 5);
    }

    #[test]
    fn test_solver_options_n_elite_parsed() {
        let args = options_cmd().get_matches_from(["test", "ga", "--n_elite", "7"]);
        let opts = solver_options_from_args(&args, Solvers::GeneticAlgorithm);
        assert_eq!(opts.ga.unwrap_or_default().n_elite, 7);
    }

    #[test]
    fn test_solver_options_k_max_parsed() {
        // Exercises the CliArgsProvider::provide match arm for Solvers::Fourier —
        // without it, base.fourier is never populated regardless of flags.
        let args = options_cmd().get_matches_from(["test", "fourier", "--k-max", "32"]);
        let opts = solver_options_from_args(&args, Solvers::Fourier);
        assert_eq!(opts.fourier.unwrap().k_max, 32);
    }

    #[test]
    fn test_solver_options_eax_flags_parsed() {
        let args = options_cmd().get_matches_from([
            "test",
            "eax",
            "--epochs",
            "12",
            "--pop-size",
            "20",
            "--children-per-pair",
            "5",
            "--strategy",
            "rand",
            "--stall-epochs",
            "9",
            "--candidate-k",
            "11",
            "--seed",
            "77",
        ]);
        let opts = solver_options_from_args(&args, Solvers::MemeticEax);
        let eax = opts.memetic_eax.unwrap();
        assert_eq!(eax.epochs, 12);
        assert_eq!(eax.pop_size, 20);
        assert_eq!(eax.children_per_pair, 5);
        assert_eq!(eax.strategy, teeline::tsp::EaxStrategy::Rand);
        assert_eq!(eax.stall_epochs, 9);
        assert_eq!(eax.candidate_k, 11);
        assert_eq!(eax.seed, Some(77));
    }

    #[test]
    fn test_solver_options_sfc_flags_parsed() {
        // Exercises the CliArgsProvider::provide arm for Solvers::SpaceFillingCurve
        // and every SFC flag.
        let args = options_cmd().get_matches_from([
            "test",
            "sfc",
            "--curve-type",
            "morton",
            "--sfc-order",
            "8",
            "--aspect-scaling",
            "stretch_to_square",
            "--sfc-rotation",
            "90",
            "--sfc-mirror",
            "--multi-orientation=4",
            "--tie-breaker",
            "nearest_prev",
        ]);
        let opts = solver_options_from_args(&args, Solvers::SpaceFillingCurve);
        let sfc = opts.sfc.unwrap();
        assert_eq!(sfc.curve_type, teeline::tsp::SfcCurveType::Morton);
        assert_eq!(sfc.order, 8);
        assert_eq!(
            sfc.aspect_scaling,
            teeline::tsp::AspectScaling::StretchToSquare
        );
        assert_eq!(sfc.rotation, 90);
        assert!(sfc.mirror);
        assert_eq!(sfc.multi_orientation, 4);
        assert_eq!(sfc.tie_breaker, teeline::tsp::TieBreaker::NearestPrev);
    }

    #[test]
    fn test_solver_options_sfc_multi_orientation_without_value_defaults_to_eight() {
        let args = options_cmd().get_matches_from(["test", "sfc", "--multi-orientation"]);
        let opts = solver_options_from_args(&args, Solvers::SpaceFillingCurve);
        assert_eq!(opts.sfc.unwrap().multi_orientation, 8);
    }

    #[test]
    fn test_solver_options_sfc_multi_orientation_before_positional_is_accepted() {
        // `require_equals(true)` keeps the optional value from consuming the solver name.
        let args = options_cmd().get_matches_from(["test", "--multi-orientation", "sfc"]);
        let opts = solver_options_from_args(&args, Solvers::SpaceFillingCurve);
        assert_eq!(opts.sfc.unwrap().multi_orientation, 8);
    }

    #[test]
    fn test_sfc_flags_reject_invalid_values_at_the_cli_boundary() {
        for argv in [
            vec!["test", "sfc", "--curve-type", "bogus"],
            vec!["test", "sfc", "--sfc-order", "0"],
            vec!["test", "sfc", "--sfc-order", "20"],
            vec!["test", "sfc", "--sfc-rotation", "45"],
            vec!["test", "sfc", "--tie-breaker", "bogus"],
        ] {
            assert!(
                options_cmd().try_get_matches_from(argv.clone()).is_err(),
                "expected clap to reject {argv:?}"
            );
        }
    }

    #[test]
    fn test_sfc_multi_orientation_out_of_range_errors() {
        let args = options_cmd().get_matches_from(["test", "sfc", "--multi-orientation=9"]);
        let result =
            CliArgsProvider::new(&args, Solvers::SpaceFillingCurve).provide(AppOptions::default());
        assert!(result.is_err(), "expected Err for --multi-orientation=9");
    }

    #[test]
    fn test_solver_options_aco_num_ants_parsed() {
        // Exercises the CliArgsProvider::provide match arm for Solvers::AntColony —
        // without it, base.aco is never populated regardless of flags (compiles fine,
        // silently ignores the flag).
        let args = options_cmd().get_matches_from([
            "test",
            "aco",
            "--num-ants",
            "12",
            "--alpha",
            "2.0",
            "--beta",
            "4.0",
            "--evaporation-rate",
            "0.3",
        ]);
        let opts = solver_options_from_args(&args, Solvers::AntColony);
        let aco = opts.aco.unwrap();
        assert_eq!(aco.num_ants, 12);
        assert!((aco.alpha - 2.0).abs() < 1e-6);
        assert!((aco.beta - 4.0).abs() < 1e-6);
        assert!((aco.evaporation_rate - 0.3).abs() < 1e-6);
    }

    #[test]
    fn test_solver_options_mutation_probability_parsed() {
        let args = options_cmd().get_matches_from(["test", "ga", "--mutation_probability", "0.05"]);
        let opts = solver_options_from_args(&args, Solvers::GeneticAlgorithm);
        assert!((opts.ga.unwrap_or_default().mutation_probability - 0.05).abs() < 1e-5);
    }

    #[test]
    fn test_solver_options_invalid_mutation_probability_errors() {
        // Invalid parse must return Err (strict CLI validation).
        let args = options_cmd().get_matches_from(["test", "ga", "--mutation_probability", "nope"]);
        let result =
            CliArgsProvider::new(&args, Solvers::GeneticAlgorithm).provide(AppOptions::default());
        assert!(
            result.is_err(),
            "expected Err for --mutation_probability nope"
        );
    }

    #[test]
    fn test_solver_options_cooling_rate_parsed() {
        let args = options_cmd().get_matches_from(["test", "sa", "--cooling_rate", "0.001"]);
        let opts = solver_options_from_args(&args, Solvers::SimulatedAnnealing);
        assert!((opts.sa.unwrap_or_default().cooling_rate - 0.001).abs() < 1e-6);
    }

    #[test]
    fn test_solver_options_temperature_bounds_parsed() {
        let args = options_cmd().get_matches_from([
            "test",
            "sa",
            "--min_temperature",
            "0.5",
            "--max_temperature",
            "500.0",
        ]);
        let opts = solver_options_from_args(&args, Solvers::SimulatedAnnealing);
        let sa = opts.sa.unwrap_or_default();
        assert!((sa.min_temperature - 0.5).abs() < 1e-5);
        assert!((sa.max_temperature - 500.0).abs() < 1e-3);
    }

    #[test]
    fn test_cli_args_provider_overrides_base() {
        let args = options_cmd().get_matches_from(["test", "nn", "--epochs", "777"]);
        let base = AppOptions::default();
        let opts = CliArgsProvider::new(&args, Solvers::NearestNeighbor)
            .provide(base)
            .unwrap();
        assert_eq!(opts.heuristic.unwrap_or_default().epochs, 777);
    }

    #[test]
    fn test_cli_args_provider_no_args_uses_defaults() {
        let args = options_cmd().get_matches_from(["test", "nn"]);
        let base = AppOptions::default();
        let opts = CliArgsProvider::new(&args, Solvers::NearestNeighbor)
            .provide(base)
            .unwrap();
        assert_eq!(
            opts.heuristic.unwrap_or_default().epochs,
            HeuristicOptions::default().epochs
        );
    }

    #[test]
    fn test_resolve_preset_classic_returns_three_steps() {
        let steps = resolve_preset("classic").unwrap();
        assert_eq!(
            steps,
            vec![
                Solvers::NearestNeighbor,
                Solvers::TwoOpt,
                Solvers::SimulatedAnnealing
            ]
        );
    }

    #[test]
    fn test_resolve_preset_fast_returns_two_steps() {
        let steps = resolve_preset("fast").unwrap();
        assert_eq!(steps, vec![Solvers::NearestNeighbor, Solvers::TwoOpt]);
    }

    #[test]
    fn test_resolve_preset_thorough_returns_three_steps() {
        let steps = resolve_preset("thorough").unwrap();
        assert_eq!(
            steps,
            vec![
                Solvers::NearestNeighbor,
                Solvers::ThreeOpt,
                Solvers::SimulatedAnnealing
            ]
        );
    }

    #[test]
    fn test_resolve_preset_unknown_returns_none() {
        assert!(resolve_preset("nn").is_none());
        assert!(resolve_preset("sa").is_none());
        assert!(resolve_preset("bogus").is_none());
    }
}
