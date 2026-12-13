use std::time::Instant;

use async_trait::async_trait;
use teeline::tsp::kdtree::KDPoint;
use teeline::tsp::pipeline::{PipelineStage, run_pipeline_stages, stage_warnings};
use teeline::tsp::tsplib;
use teeline::tsp::{
    AcoOptions, AppOptions, AspectScaling, CSOptions, DistanceBackend, DistanceType, FPAOptions,
    FourierOptions, GAOptions, GlsOptions, HeuristicOptions, InsertionOptions, InsertionStrategy,
    LKOptions, MemeticEaxOptions, RuinRecreateOptions, SAOptions, SOMOptions, SfcCurveType,
    SfcOptions, SoftassignOptions, Solvers, TabuOptions, TieBreaker, TspProblem, VnsOptions,
    find_solver, solve_problem,
};

use super::TspSolverService;
use crate::models::{
    request::{
        HeuristicConfig, ParseRequest, PipelineRequest, SolveRequest, SolverConfigs, TabuConfig,
        TspInput,
    },
    response::{CityDto, ParseResponse, PipelineResponse, PipelineStageResult, SolveResponse},
};

pub struct TspService;

/// API work bound for `ruin_recreate`. The service has no solve timeout, so client-supplied
/// iterations are bounded where the options are built. The cap equals the CLI/TOML default
/// (300,000), which is the measured budget; a unit test asserts the two never diverge.
const MAX_API_EPOCHS: usize = 300_000;

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

// Maps partial HeuristicConfig onto a caller-supplied base so that solver-specific
// defaults (e.g. LKOptions has n_nearest=5 vs the global default of 3) are preserved
// when the caller omits a field.
fn map_heuristic_onto(h: &HeuristicConfig, base: HeuristicOptions) -> HeuristicOptions {
    HeuristicOptions {
        seed: h.seed.or(base.seed),
        epochs: h.epochs.unwrap_or(base.epochs),
        stagnation_epochs: h.stagnation_epochs.unwrap_or(base.stagnation_epochs),
        platoo_epochs: h.platoo_epochs.unwrap_or(base.platoo_epochs),
        n_nearest: h.n_nearest.unwrap_or(base.n_nearest),
        verbose: false,
    }
}

fn input_to_problem(input: &TspInput) -> Result<TspProblem, String> {
    if let Some(tsplib_str) = &input.tsplib {
        let data = tsplib::read_from_str(tsplib_str)?;
        data.into_problem(DistanceBackend::Auto)
    } else if let Some(cities) = &input.cities {
        let pts: Vec<KDPoint> = cities
            .iter()
            .enumerate()
            .map(|(i, c)| KDPoint::new_with_id(c.id.unwrap_or(i + 1), &[c.x, c.y]))
            .collect();
        TspProblem::from_points(pts, DistanceType::Euc2D, DistanceBackend::Auto)
    } else {
        Err("input must contain either `cities` or `tsplib`".to_string())
    }
}

fn is_tabu(solver_name: &str) -> bool {
    matches!(solver_name, "tabu" | "tabu_search")
}

/// The API uses a shorter default than the 280-second CLI/benchmark budget. A pipeline can
/// hold up to 20 stages and the service has no solve timeout, so an unbounded default would
/// allow a request to run for over an hour.
fn api_tabu_options(cfg: Option<&TabuConfig>) -> Result<TabuOptions, String> {
    let mut tabu = TabuOptions {
        max_seconds: 10.0,
        ..TabuOptions::default()
    };
    if let Some(cfg) = cfg {
        if let Some(h) = &cfg.heuristic {
            tabu.heuristic = map_heuristic_onto(h, tabu.heuristic.clone());
        }
        if let Some(max_seconds) = cfg.max_seconds {
            if !max_seconds.is_finite() || max_seconds <= 0.0 || max_seconds > 30.0 {
                return Err(format!(
                    "tabu.max_seconds must be in (0, 30] seconds (got {max_seconds})"
                ));
            }
            tabu.max_seconds = max_seconds;
        }
    }
    tabu.validate()?;
    Ok(tabu)
}

fn make_app_options(
    solver_name: &str,
    configs: Option<&SolverConfigs>,
) -> Result<AppOptions, String> {
    let Some(cfg) = configs else {
        if is_tabu(solver_name) {
            return Ok(AppOptions {
                tabu: Some(api_tabu_options(None)?),
                ..AppOptions::default()
            });
        }
        return Ok(AppOptions::default());
    };

    // Top-level HeuristicOptions is used by solvers that don't embed their own:
    // nn, 2opt, 3opt, or_opt, stochastic_hill, shuffle, pso, gsa.
    // SA/GA/CS/FPA/LK/GLS/tabu embed heuristic inside their own options structs.
    let heuristic: Option<HeuristicOptions> = if matches!(solver_name, "shuffle" | "random_shuffle")
    {
        cfg.random_shuffle.as_ref().map(|c| HeuristicOptions {
            seed: c.seed,
            ..HeuristicOptions::default()
        })
    } else {
        match solver_name {
            "nn" | "nearest_neighbor" => cfg.nn.as_ref().and_then(|c| c.heuristic.as_ref()),
            "2opt" | "two_opt" => cfg.two_opt.as_ref().and_then(|c| c.heuristic.as_ref()),
            "3opt" | "three_opt" => cfg.three_opt.as_ref().and_then(|c| c.heuristic.as_ref()),
            "or_opt" | "or-opt" => cfg.or_opt.as_ref().and_then(|c| c.heuristic.as_ref()),
            "stochastic_hill" => cfg
                .stochastic_hill
                .as_ref()
                .and_then(|c| c.heuristic.as_ref()),
            "pso" | "particle_swarm" => cfg.pso.as_ref().and_then(|c| c.heuristic.as_ref()),
            "gsa" | "gravitational_search" => cfg.gsa.as_ref().and_then(|c| c.heuristic.as_ref()),
            _ => None,
        }
        .map(|h| map_heuristic_onto(h, HeuristicOptions::default()))
    };
    if let Some(ref h) = heuristic {
        h.validate()?;
    }

    let sa = cfg.sa.as_ref().map(|c| {
        let d = SAOptions::default();
        SAOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            cooling_rate: c.cooling_rate.unwrap_or(d.cooling_rate),
            min_temperature: c.min_temperature.unwrap_or(d.min_temperature),
            max_temperature: c.max_temperature.unwrap_or(d.max_temperature),
        }
    });
    if let Some(ref s) = sa {
        s.validate()?;
    }

    let ga = cfg.ga.as_ref().map(|c| {
        let d = GAOptions::default();
        GAOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            mutation_probability: c.mutation_probability.unwrap_or(d.mutation_probability),
            n_elite: c.n_elite.unwrap_or(d.n_elite),
        }
    });
    if let Some(ref g) = ga {
        g.validate()?;
    }

    let cs = cfg.cs.as_ref().map(|c| {
        let d = CSOptions::default();
        CSOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            mutation_probability: c.mutation_probability.unwrap_or(d.mutation_probability),
        }
    });
    if let Some(ref c) = cs {
        c.validate()?;
    }

    let fpa = cfg.fpa.as_ref().map(|c| {
        let d = FPAOptions::default();
        FPAOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            mutation_probability: c.mutation_probability.unwrap_or(d.mutation_probability),
        }
    });
    if let Some(ref f) = fpa {
        f.validate()?;
    }

    // ACO embeds its own HeuristicOptions, but AcoOptions::default() overrides epochs to 150
    // (the global HeuristicOptions default of 10_000 would take minutes per run at ACO's
    // O(ants * n²) per-epoch cost). So map onto ACO's own default — like the LK block above —
    // rather than map_heuristic, which would re-introduce the 10_000 default and the hang
    // AcoOptions::default()'s doc comment warns about.
    let aco = cfg.aco.as_ref().map(|c| {
        let d = AcoOptions::default();
        AcoOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            alpha: c.alpha.unwrap_or(d.alpha),
            beta: c.beta.unwrap_or(d.beta),
            evaporation_rate: c.evaporation_rate.unwrap_or(d.evaporation_rate),
            num_ants: c.num_ants.unwrap_or(d.num_ants),
        }
    });
    if let Some(ref a) = aco {
        a.validate()?;
    }

    // GLS embeds its own HeuristicOptions with a 1000-epoch default, as ACO does with 150.
    // Map onto GlsOptions::default() so an omitted `epochs` keeps 1000, not the global 10_000.
    let gls = cfg.gls.as_ref().map(|c| {
        let d = GlsOptions::default();
        GlsOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            alpha: c.alpha.unwrap_or(d.alpha),
            // The API is shared and unauthenticated, so it must not let a caller raise the
            // size guard past the default. The CLI and TOML keep the local override.
            max_cities: d.max_cities,
        }
    });
    if let Some(ref g) = gls {
        g.validate()?;
    }

    // VNS's defaults are 2000 epochs and n_nearest 16, so map omitted fields onto
    // VnsOptions::default() rather than the global heuristic defaults.
    let vns = cfg.vns.as_ref().map(|c| {
        let d = VnsOptions::default();
        VnsOptions {
            heuristic: HeuristicOptions {
                seed: None,
                epochs: c.epochs.unwrap_or(d.heuristic.epochs),
                stagnation_epochs: c.stagnation_epochs.unwrap_or(d.heuristic.stagnation_epochs),
                platoo_epochs: d.heuristic.platoo_epochs,
                n_nearest: c.n_nearest.unwrap_or(d.heuristic.n_nearest),
                verbose: false,
            },
            seed: c.seed,
        }
    });
    if let Some(ref v) = vns {
        v.validate()?;
    }

    // Ruin-and-recreate's default is 300,000 iterations. Map omitted fields onto
    // RuinRecreateOptions::default(), and bound client-supplied epochs the same way
    // memetic_eax bounds its cost: the API has no solve timeout, so a caller could pin a
    // worker for an unbounded number of iterations otherwise.
    let ruin_recreate = match cfg.ruin_recreate.as_ref() {
        Some(c) => {
            let d = RuinRecreateOptions::default();
            let options = RuinRecreateOptions {
                heuristic: HeuristicOptions {
                    seed: c.seed,
                    epochs: c.epochs.unwrap_or(d.heuristic.epochs),
                    stagnation_epochs: d.heuristic.stagnation_epochs,
                    platoo_epochs: d.heuristic.platoo_epochs,
                    n_nearest: d.heuristic.n_nearest,
                    verbose: false,
                },
            };
            if options.heuristic.epochs == 0 || options.heuristic.epochs > MAX_API_EPOCHS {
                return Err(format!(
                    "ruin_recreate.epochs must be in 1..={MAX_API_EPOCHS} (got {})",
                    options.heuristic.epochs
                ));
            }
            options.validate()?;
            Some(options)
        }
        None => None,
    };

    // Softassign's schedule defaults are its own (20 steps, 16 sweeps), so map omitted
    // fields onto `SoftassignOptions::default()`.
    let softassign = cfg.softassign.as_ref().map(|c| {
        let d = SoftassignOptions::default();
        SoftassignOptions {
            tau_steps: c.tau_steps.unwrap_or(d.tau_steps),
            sinkhorn_sweeps: c.sinkhorn_sweeps.unwrap_or(d.sinkhorn_sweeps),
        }
    });
    if let Some(ref s) = softassign {
        // The API has no solve timeout, and Sinkhorn work grows with the product of the two
        // knobs and n². Bound client-supplied schedules the same way tabu and memetic_eax
        // bound their cost.
        const MAX_TAU_STEPS: usize = 1_000;
        const MAX_SINKHORN_SWEEPS: usize = 1_000;
        const MAX_SCHEDULE_WORK: usize = 20_000;
        if s.tau_steps > MAX_TAU_STEPS
            || s.sinkhorn_sweeps > MAX_SINKHORN_SWEEPS
            || s.tau_steps.saturating_mul(s.sinkhorn_sweeps) > MAX_SCHEDULE_WORK
        {
            return Err(format!(
                "softassign: tau_steps <= {MAX_TAU_STEPS}, sinkhorn_sweeps <= \
                 {MAX_SINKHORN_SWEEPS}, and tau_steps * sinkhorn_sweeps <= \
                 {MAX_SCHEDULE_WORK} (got {} x {})",
                s.tau_steps, s.sinkhorn_sweeps
            ));
        }
        s.validate()?;
    }

    let lk = cfg.lk.as_ref().map(|c| {
        let d = LKOptions::default();
        LKOptions {
            heuristic: c
                .heuristic
                .as_ref()
                .map(|h| map_heuristic_onto(h, d.heuristic.clone()))
                .unwrap_or(d.heuristic),
            max_depth: c.max_depth.unwrap_or(d.max_depth),
            seed: c.seed,
        }
    });
    if let Some(ref l) = lk {
        l.validate()?;
    }

    let fourier = cfg.fourier.as_ref().map(|c| {
        let d = FourierOptions::default();
        FourierOptions {
            k_max: c.k_max.unwrap_or(d.k_max),
            m: c.m.unwrap_or(d.m),
            lambda: c.lambda.unwrap_or(d.lambda),
            lambda_decay: c.lambda_decay.unwrap_or(d.lambda_decay),
            lr: c.lr.unwrap_or(d.lr),
            epochs: c.epochs.unwrap_or(d.epochs),
            stagnation_epochs: c.stagnation_epochs.unwrap_or(d.stagnation_epochs),
        }
    });
    if let Some(ref fr) = fourier {
        fr.validate()?;
    }

    let som = cfg.som.as_ref().map(|c| {
        let d = SOMOptions::default();
        SOMOptions {
            seed: c.seed,
            epochs: c.epochs.unwrap_or(d.epochs),
            learning_rate: c.learning_rate.unwrap_or(d.learning_rate),
            radius_fraction: c.radius_fraction.unwrap_or(d.radius_fraction),
            neuron_multiplier: c.neuron_multiplier.unwrap_or(d.neuron_multiplier),
            stagnation_epochs: c.stagnation_epochs.unwrap_or(d.stagnation_epochs),
        }
    });
    if let Some(ref sm) = som {
        sm.validate()?;
    }

    let sfc = match cfg.sfc.as_ref() {
        Some(c) => {
            let d = SfcOptions::default();
            let options = SfcOptions {
                curve_type: match c.curve_type.as_deref() {
                    Some(v) => SfcCurveType::parse(v)?,
                    None => d.curve_type,
                },
                order: c.order.unwrap_or(d.order),
                aspect_scaling: match c.aspect_scaling.as_deref() {
                    Some(v) => AspectScaling::parse(v)?,
                    None => d.aspect_scaling,
                },
                rotation: c.rotation.unwrap_or(d.rotation),
                mirror: c.mirror.unwrap_or(d.mirror),
                multi_orientation: c.multi_orientation.unwrap_or(d.multi_orientation),
                tie_breaker: match c.tie_breaker.as_deref() {
                    Some(v) => TieBreaker::parse(v)?,
                    None => d.tie_breaker,
                },
            };
            options.validate()?;
            Some(options)
        }
        None => None,
    };

    let insertion = cfg
        .insertion
        .as_ref()
        .map(|c| {
            let d = InsertionOptions::default();
            Ok::<_, String>(InsertionOptions {
                strategy: match c.strategy.as_deref() {
                    Some(v) => InsertionStrategy::parse(v)?,
                    None => d.strategy,
                },
            })
        })
        .transpose()?;

    let memetic_eax = match cfg.memetic_eax.as_ref() {
        Some(c) => {
            let d = MemeticEaxOptions::default();
            let options = MemeticEaxOptions {
                epochs: c.epochs.unwrap_or(d.epochs),
                pop_size: c.pop_size.unwrap_or(d.pop_size),
                children_per_pair: c.children_per_pair.unwrap_or(d.children_per_pair),
                strategy: match c.strategy.as_deref() {
                    Some(v) => v.parse()?,
                    None => d.strategy,
                },
                stall_epochs: c.stall_epochs.unwrap_or(d.stall_epochs),
                candidate_k: c.candidate_k.unwrap_or(d.candidate_k),
                seed: c.seed,
            };
            // Client-supplied, and the API has no solve timeout: bound the cost here.
            const MAX_EPOCHS: usize = 100_000;
            const MAX_POP: usize = 1_000;
            const MAX_CHILDREN: usize = 100;
            const MAX_STALL: usize = 10_000;
            const MAX_K: usize = 100;
            if options.epochs == 0 || options.epochs > MAX_EPOCHS {
                return Err(format!(
                    "memetic_eax.epochs must be in 1..={MAX_EPOCHS} (got {})",
                    options.epochs
                ));
            }
            if options.pop_size > MAX_POP
                || options.children_per_pair > MAX_CHILDREN
                || options.stall_epochs > MAX_STALL
                || options.candidate_k > MAX_K
            {
                return Err(format!(
                    "memetic_eax: pop_size <= {MAX_POP}, children_per_pair <= {MAX_CHILDREN},                      stall_epochs <= {MAX_STALL}, candidate_k <= {MAX_K}"
                ));
            }
            options.validate()?;
            Some(options)
        }
        None => None,
    };

    let tabu = if is_tabu(solver_name) {
        Some(api_tabu_options(cfg.tabu.as_ref())?)
    } else {
        None
    };

    Ok(AppOptions {
        sa,
        ga,
        cs,
        fpa,
        lk,
        memetic_eax,
        fourier,
        sfc,
        insertion,
        som,
        aco,
        gls,
        vns,
        ruin_recreate,
        softassign,
        tabu,
        heuristic,
    })
}

// ---------------------------------------------------------------------------
// TspSolverService impl
// ---------------------------------------------------------------------------

#[async_trait]
impl TspSolverService for TspService {
    async fn parse(&self, req: &ParseRequest) -> Result<ParseResponse, String> {
        req.input.validate()?;

        if let Some(tsplib_str) = &req.input.tsplib {
            let data = tsplib::read_from_str(tsplib_str)?;
            let cities = data
                .cities()
                .iter()
                .map(|c| CityDto {
                    id: c.id,
                    x: c.coords[0],
                    y: c.coords[1],
                })
                .collect();
            Ok(ParseResponse {
                name: data.name.clone(),
                comment: data.comment.clone(),
                // `as_str` is the shared spelling definition; a local wrapper would only
                // be another thing to keep in sync when a variant is added.
                distance_type: data.distance_type.as_str().to_string(),
                cities,
            })
        } else {
            let input_cities = req
                .input
                .cities
                .as_ref()
                .ok_or_else(|| "input requires `cities` or `tsplib`".to_string())?;
            let cities = input_cities
                .iter()
                .enumerate()
                .map(|(i, c)| CityDto {
                    id: c.id.unwrap_or(i + 1),
                    x: c.x,
                    y: c.y,
                })
                .collect();
            Ok(ParseResponse {
                name: String::new(),
                comment: String::new(),
                distance_type: "EUC_2D".to_string(),
                cities,
            })
        }
    }

    async fn solve(&self, req: &SolveRequest) -> Result<SolveResponse, String> {
        req.validate()?;
        let solver: Solvers = find_solver(&req.solver)?;
        let problem = input_to_problem(&req.input)?;
        let opts = make_app_options(&req.solver, req.configs.as_ref())?;

        let start = Instant::now();
        let solution = tokio::task::spawn_blocking(move || solve_problem(solver, &problem, &opts))
            .await
            .map_err(|e| format!("task panic: {e}"))??;
        let duration_ms = u64::try_from(start.elapsed().as_millis()).unwrap_or(u64::MAX);

        Ok(SolveResponse {
            solver: req.solver.clone(),
            total: solution.total,
            route: solution.route().to_vec(),
            duration_ms,
        })
    }

    async fn pipeline(&self, req: &PipelineRequest) -> Result<PipelineResponse, String> {
        req.validate()?;
        let solvers: Vec<Solvers> = req
            .stages
            .iter()
            .map(|s| find_solver(&s.solver))
            .collect::<Result<_, _>>()?;
        let problem = input_to_problem(&req.input)?;
        let warnings = stage_warnings(&solvers);

        let stages: Vec<PipelineStage> = req
            .stages
            .iter()
            .zip(&solvers)
            .map(|(s, &solver)| {
                let opts = make_app_options(&s.solver, s.configs.as_ref())?;
                Ok(PipelineStage::new(solver, opts, problem.clone(), None))
            })
            .collect::<Result<Vec<_>, String>>()?;

        let outcomes = tokio::task::spawn_blocking(move || run_pipeline_stages(&stages))
            .await
            .map_err(|e| format!("task panic: {e}"))??;

        let stage_results: Vec<PipelineStageResult> = outcomes
            .iter()
            .zip(&req.stages)
            .map(|(o, s)| PipelineStageResult {
                solver: s.solver.clone(),
                cost: o.solution.total,
                tour: o.solution.route().to_vec(),
                duration_ms: o.duration_ms,
            })
            .collect();
        let last = outcomes.last().expect("validated >= 2 stages");

        Ok(PipelineResponse {
            stages: stage_results,
            final_cost: last.solution.total,
            final_tour: last.solution.route().to_vec(),
            warnings,
        })
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::request::{CityInput, PipelineStageRequest, RuinRecreateConfig, TspInput};

    #[test]
    fn insertion_config_maps_and_validates_strategy() {
        use crate::models::request::InsertionConfig;

        assert!(
            make_app_options("insertion", None)
                .unwrap()
                .insertion
                .is_none()
        );
        let empty = SolverConfigs {
            insertion: Some(InsertionConfig::default()),
            ..Default::default()
        };
        assert_eq!(
            make_app_options("insertion", Some(&empty))
                .unwrap()
                .insertion
                .unwrap()
                .strategy,
            InsertionOptions::default().strategy
        );
        for (name, expected) in [
            ("nearest", InsertionStrategy::Nearest),
            ("farthest", InsertionStrategy::Farthest),
            ("cheapest", InsertionStrategy::Cheapest),
        ] {
            let configs = SolverConfigs {
                insertion: Some(InsertionConfig {
                    strategy: Some(name.to_string()),
                }),
                ..Default::default()
            };
            assert_eq!(
                make_app_options("insertion", Some(&configs))
                    .unwrap()
                    .insertion
                    .unwrap()
                    .strategy,
                expected
            );
        }
        let invalid = SolverConfigs {
            insertion: Some(InsertionConfig {
                strategy: Some("invalid".to_string()),
            }),
            ..Default::default()
        };
        assert!(make_app_options("insertion", Some(&invalid)).is_err());
    }

    const TINY_TSPLIB: &str = "\
NAME: test
TYPE: TSP
COMMENT: three cities
DIMENSION: 3
EDGE_WEIGHT_TYPE: EUC_2D
NODE_COORD_SECTION
1 0.0 0.0
2 1.0 0.0
3 0.5 1.0
EOF
";

    #[tokio::test]
    async fn test_parse_tsplib_input() {
        let service = TspService;
        let req = ParseRequest {
            input: TspInput {
                tsplib: Some(TINY_TSPLIB.to_string()),
                cities: None,
            },
        };
        let resp = service.parse(&req).await.unwrap();
        assert_eq!(resp.name, "test");
        assert_eq!(resp.comment, "three cities");
        assert_eq!(resp.distance_type, "EUC_2D");
        assert_eq!(resp.cities.len(), 3);
        assert_eq!(resp.cities[0].id, 1);
    }

    #[tokio::test]
    async fn test_parse_json_cities_input() {
        let service = TspService;
        let req = ParseRequest {
            input: TspInput {
                cities: Some(vec![
                    CityInput {
                        id: Some(1),
                        x: 0.0,
                        y: 0.0,
                    },
                    CityInput {
                        id: Some(2),
                        x: 1.0,
                        y: 0.0,
                    },
                    CityInput {
                        id: Some(3),
                        x: 0.5,
                        y: 1.0,
                    },
                ]),
                tsplib: None,
            },
        };
        let resp = service.parse(&req).await.unwrap();
        assert_eq!(resp.name, "");
        assert_eq!(resp.comment, "");
        assert_eq!(resp.distance_type, "EUC_2D");
        assert_eq!(resp.cities.len(), 3);
        assert_eq!(resp.cities[0].id, 1);
        assert_eq!(resp.cities[1].id, 2);
    }

    #[tokio::test]
    async fn test_parse_json_cities_assigns_ids_when_missing() {
        let service = TspService;
        let req = ParseRequest {
            input: TspInput {
                cities: Some(vec![
                    CityInput {
                        id: None,
                        x: 0.0,
                        y: 0.0,
                    },
                    CityInput {
                        id: None,
                        x: 1.0,
                        y: 0.0,
                    },
                    CityInput {
                        id: None,
                        x: 0.5,
                        y: 1.0,
                    },
                ]),
                tsplib: None,
            },
        };
        let resp = service.parse(&req).await.unwrap();
        assert_eq!(resp.cities[0].id, 1);
        assert_eq!(resp.cities[1].id, 2);
        assert_eq!(resp.cities[2].id, 3);
    }

    fn small_pipeline_cities() -> TspInput {
        TspInput {
            cities: Some(vec![
                CityInput {
                    id: Some(1),
                    x: 0.0,
                    y: 0.0,
                },
                CityInput {
                    id: Some(2),
                    x: 1.0,
                    y: 0.0,
                },
                CityInput {
                    id: Some(3),
                    x: 1.0,
                    y: 1.0,
                },
                CityInput {
                    id: Some(4),
                    x: 0.0,
                    y: 1.0,
                },
            ]),
            tsplib: None,
        }
    }

    #[tokio::test]
    async fn test_pipeline_two_stages_returns_ordered_results() {
        let service = TspService;
        let req = PipelineRequest {
            input: small_pipeline_cities(),
            stages: vec![
                PipelineStageRequest {
                    solver: "nn".to_string(),
                    configs: None,
                },
                PipelineStageRequest {
                    solver: "2opt".to_string(),
                    configs: None,
                },
            ],
        };
        let resp = service.pipeline(&req).await.unwrap();
        assert_eq!(resp.stages.len(), 2);
        assert_eq!(resp.stages[0].solver, "nn");
        assert_eq!(resp.stages[1].solver, "2opt");
        assert_eq!(resp.final_cost, resp.stages[1].cost);
        assert_eq!(resp.final_tour, resp.stages[1].tour);
        assert!(resp.stages[1].cost <= resp.stages[0].cost * 1.001);
    }

    #[tokio::test]
    async fn test_pipeline_unknown_solver_errors() {
        let service = TspService;
        let req = PipelineRequest {
            input: small_pipeline_cities(),
            stages: vec![
                PipelineStageRequest {
                    solver: "does_not_exist".to_string(),
                    configs: None,
                },
                PipelineStageRequest {
                    solver: "2opt".to_string(),
                    configs: None,
                },
            ],
        };
        assert!(service.pipeline(&req).await.is_err());
    }

    #[tokio::test]
    async fn test_pipeline_nn_mid_pipeline_produces_warning() {
        let service = TspService;
        let req = PipelineRequest {
            input: small_pipeline_cities(),
            stages: vec![
                PipelineStageRequest {
                    solver: "2opt".to_string(),
                    configs: None,
                },
                PipelineStageRequest {
                    solver: "nn".to_string(),
                    configs: None,
                },
            ],
        };
        let resp = service.pipeline(&req).await.unwrap();
        assert!(!resp.warnings.is_empty());
        assert!(resp.warnings[0].contains("nn"));
    }

    #[tokio::test]
    async fn test_pipeline_well_formed_has_no_warnings() {
        let service = TspService;
        let req = PipelineRequest {
            input: small_pipeline_cities(),
            stages: vec![
                PipelineStageRequest {
                    solver: "nn".to_string(),
                    configs: None,
                },
                PipelineStageRequest {
                    solver: "2opt".to_string(),
                    configs: None,
                },
            ],
        };
        let resp = service.pipeline(&req).await.unwrap();
        assert!(resp.warnings.is_empty());
    }

    // Regression test: `Solvers::from_str` (teeline core) accepts both "tabu" and
    // "tabu_search", but this file's `make_app_options` maps solver-name strings to
    // config sub-structs by hand and only recognised "tabu_search". A request using
    // the short alias resolved fine but silently dropped `configs.tabu`, falling back
    // to defaults with no error. Both spellings must apply the same config.
    #[test]
    fn test_make_app_options_tabu_alias_applies_same_config_as_tabu_search() {
        use crate::models::request::TabuConfig;

        let configs = SolverConfigs {
            tabu: Some(TabuConfig {
                heuristic: Some(HeuristicConfig {
                    n_nearest: Some(7),
                    ..Default::default()
                }),
                max_seconds: Some(20.0),
            }),
            ..Default::default()
        };

        let via_alias = make_app_options("tabu", Some(&configs)).unwrap();
        let via_full_name = make_app_options("tabu_search", Some(&configs)).unwrap();

        let tabu = via_alias.tabu.as_ref().unwrap();
        assert_eq!(tabu.heuristic.n_nearest, 7);
        assert_eq!(tabu.heuristic.epochs, 0);
        assert!((tabu.max_seconds - 20.0).abs() < 1e-9);
        assert_eq!(via_alias.tabu, via_full_name.tabu);
    }

    #[test]
    fn test_make_app_options_tabu_without_configs_uses_api_default() {
        let opts = make_app_options("tabu", None).unwrap();
        let tabu = opts.tabu.expect("the API must set tabu options");
        assert_eq!(tabu.heuristic.epochs, 0);
        assert_eq!(tabu.heuristic.stagnation_epochs, 50_000);
        assert!((tabu.max_seconds - 10.0).abs() < 1e-9);
    }

    #[test]
    fn test_make_app_options_tabu_without_tabu_entry_uses_api_default() {
        let opts = make_app_options("tabu", Some(&SolverConfigs::default())).unwrap();
        assert!((opts.tabu.unwrap().max_seconds - 10.0).abs() < 1e-9);
    }

    #[test]
    fn test_make_app_options_tabu_rejects_invalid_max_seconds() {
        for max_seconds in [0.0, 31.0, f64::NAN] {
            let configs = SolverConfigs {
                tabu: Some(TabuConfig {
                    max_seconds: Some(max_seconds),
                    ..Default::default()
                }),
                ..Default::default()
            };
            assert!(
                make_app_options("tabu", Some(&configs)).is_err(),
                "accepted {max_seconds}"
            );
        }
    }

    // AcoOptions::default() overrides epochs to 150 (vs the global HeuristicOptions default of
    // 10_000) because ACO's O(ants * n²) per-epoch cost would hang at 10_000. The aco mapping
    // must preserve that override when `epochs` is omitted — i.e. map onto AcoOptions's own
    // default via map_heuristic_onto, not map_heuristic (which would re-introduce 10_000).
    #[test]
    fn test_make_app_options_aco_preserves_default_epochs_when_omitted() {
        use crate::models::request::AcoConfig;

        let configs = SolverConfigs {
            aco: Some(AcoConfig {
                heuristic: None,
                alpha: None,
                beta: Some(3.0),
                evaporation_rate: None,
                num_ants: Some(40),
            }),
            ..Default::default()
        };

        let opts = make_app_options("aco", Some(&configs)).unwrap();
        let aco = opts.aco.expect("aco config should map through");
        assert_eq!(
            aco.heuristic.epochs, 150,
            "omitting epochs must fall back to ACO's 150 default, not the global 10_000"
        );
        assert_eq!(aco.beta, 3.0);
        assert_eq!(aco.num_ants, 40);
        assert_eq!(aco.alpha, AcoOptions::default().alpha);
        assert_eq!(aco.evaporation_rate, AcoOptions::default().evaporation_rate);
    }

    // GlsOptions::default() overrides epochs to 1000 and stagnation_epochs to 200 (vs the
    // global 10_000/0). The gls mapping must preserve that override when `epochs` is omitted.
    #[test]
    fn test_make_app_options_gls_preserves_default_epochs_when_omitted() {
        use crate::models::request::GlsConfig;

        let configs = SolverConfigs {
            gls: Some(GlsConfig {
                heuristic: None,
                alpha: Some(0.4),
            }),
            ..Default::default()
        };

        let opts = make_app_options("gls", Some(&configs)).unwrap();
        let gls = opts.gls.expect("gls config should map through");
        assert_eq!(
            gls.heuristic.epochs, 1000,
            "omitting epochs must fall back to GLS's 1000 default, not the global 10_000"
        );
        assert_eq!(gls.heuristic.stagnation_epochs, 200);
        assert!((gls.alpha - 0.4).abs() < 1e-6);
        assert_eq!(gls.max_cities, GlsOptions::default().max_cities);
    }

    // VnsOptions::default() overrides epochs to 2000 and n_nearest to 16 (vs the global
    // 10_000/3). The vns mapping must preserve those overrides when fields are omitted.
    #[test]
    fn test_make_app_options_vns_preserves_default_overrides_when_omitted() {
        use crate::models::request::VnsConfig;

        let configs = SolverConfigs {
            vns: Some(VnsConfig {
                seed: Some(7),
                ..Default::default()
            }),
            ..Default::default()
        };

        let opts = make_app_options("vns", Some(&configs)).unwrap();
        let vns = opts.vns.expect("vns config should map through");
        assert_eq!(
            vns.heuristic.epochs, 2000,
            "omitting epochs must fall back to VNS's 2000 default, not the global 10_000"
        );
        assert_eq!(vns.heuristic.stagnation_epochs, 0);
        assert_eq!(vns.heuristic.n_nearest, 10);
        assert_eq!(vns.seed, Some(7));
    }

    #[test]
    fn test_make_app_options_softassign_preserves_defaults_when_omitted() {
        use crate::models::request::SoftassignConfig;

        let configs = SolverConfigs {
            softassign: Some(SoftassignConfig::default()),
            ..Default::default()
        };
        let opts = make_app_options("softassign", Some(&configs)).unwrap();
        let softassign = opts
            .softassign
            .expect("softassign config should map through");
        assert_eq!(softassign.tau_steps, 20);
        assert_eq!(softassign.sinkhorn_sweeps, 16);
    }

    #[test]
    fn test_make_app_options_softassign_honours_explicit_schedule() {
        use crate::models::request::SoftassignConfig;

        let configs = SolverConfigs {
            softassign: Some(SoftassignConfig {
                tau_steps: Some(4),
                sinkhorn_sweeps: Some(5),
            }),
            ..Default::default()
        };
        let opts = make_app_options("softassign", Some(&configs)).unwrap();
        let softassign = opts
            .softassign
            .expect("softassign config should map through");
        assert_eq!(softassign.tau_steps, 4);
        assert_eq!(softassign.sinkhorn_sweeps, 5);
    }

    #[test]
    fn test_make_app_options_softassign_rejects_zero_schedule() {
        use crate::models::request::SoftassignConfig;

        let configs = SolverConfigs {
            softassign: Some(SoftassignConfig {
                tau_steps: Some(0),
                sinkhorn_sweeps: None,
            }),
            ..Default::default()
        };
        assert!(make_app_options("softassign", Some(&configs)).is_err());
    }

    #[test]
    fn test_make_app_options_softassign_bounds_client_supplied_work() {
        use crate::models::request::SoftassignConfig;

        let huge = SolverConfigs {
            softassign: Some(SoftassignConfig {
                tau_steps: Some(1_000_000),
                sinkhorn_sweeps: Some(1_000_000),
            }),
            ..Default::default()
        };
        assert!(
            make_app_options("softassign", Some(&huge)).is_err(),
            "a million-by-million schedule must be rejected"
        );

        let large_product = SolverConfigs {
            softassign: Some(SoftassignConfig {
                tau_steps: Some(1_000),
                sinkhorn_sweeps: Some(1_000),
            }),
            ..Default::default()
        };
        assert!(
            make_app_options("softassign", Some(&large_product)).is_err(),
            "the product cap must reject 1,000 x 1,000"
        );
    }

    // LKOptions::default() overrides n_nearest to 5 (vs the global HeuristicOptions
    // default of 3) and epochs to 100 (vs 10_000). The lk mapping must preserve those
    // overrides when the fields are omitted — i.e. map onto LKOptions's own default
    // via map_heuristic_onto, not the global default.
    #[test]
    fn test_make_app_options_lk_preserves_default_overrides_when_omitted() {
        use crate::models::request::LkConfig;

        let configs = SolverConfigs {
            lk: Some(LkConfig {
                heuristic: None,
                max_depth: Some(8),
                seed: None,
            }),
            ..Default::default()
        };

        let opts = make_app_options("lk", Some(&configs)).unwrap();
        let lk = opts.lk.expect("lk config should map through");
        assert_eq!(
            lk.heuristic.n_nearest, 5,
            "omitting n_nearest must fall back to LK's 5 default, not the global 3"
        );
        assert_eq!(
            lk.heuristic.epochs, 100,
            "omitting epochs must fall back to LK's 100 default, not the global 10_000"
        );
        assert_eq!(lk.max_depth, 8);
        assert_eq!(
            lk.heuristic.platoo_epochs,
            LKOptions::default().heuristic.platoo_epochs
        );
    }

    #[test]
    fn test_make_app_options_maps_seed_to_each_solver() {
        use crate::models::request::{
            HeuristicConfig, PsoConfig, RandomShuffleConfig, SaConfig, SomConfig, TabuConfig,
        };

        let pso = SolverConfigs {
            pso: Some(PsoConfig {
                heuristic: Some(HeuristicConfig {
                    seed: Some(1),
                    ..Default::default()
                }),
            }),
            ..Default::default()
        };
        assert_eq!(
            make_app_options("pso", Some(&pso))
                .unwrap()
                .heuristic
                .unwrap()
                .seed,
            Some(1)
        );

        let sa = SolverConfigs {
            sa: Some(SaConfig {
                heuristic: Some(HeuristicConfig {
                    seed: Some(2),
                    ..Default::default()
                }),
                ..Default::default()
            }),
            ..Default::default()
        };
        assert_eq!(
            make_app_options("sa", Some(&sa))
                .unwrap()
                .sa
                .unwrap()
                .heuristic
                .seed,
            Some(2)
        );

        let tabu = SolverConfigs {
            tabu: Some(TabuConfig {
                heuristic: Some(HeuristicConfig {
                    seed: Some(3),
                    ..Default::default()
                }),
                ..Default::default()
            }),
            ..Default::default()
        };
        assert_eq!(
            make_app_options("tabu", Some(&tabu))
                .unwrap()
                .tabu
                .unwrap()
                .heuristic
                .seed,
            Some(3)
        );

        let som = SolverConfigs {
            som: Some(SomConfig {
                seed: Some(4),
                ..Default::default()
            }),
            ..Default::default()
        };
        assert_eq!(
            make_app_options("som", Some(&som))
                .unwrap()
                .som
                .unwrap()
                .seed,
            Some(4)
        );

        let shuffle = SolverConfigs {
            random_shuffle: Some(RandomShuffleConfig { seed: Some(5) }),
            ..Default::default()
        };
        assert_eq!(
            make_app_options("shuffle", Some(&shuffle))
                .unwrap()
                .heuristic
                .unwrap()
                .seed,
            Some(5)
        );
    }

    #[test]
    fn test_make_app_options_lk_seed_precedence_and_conflict() {
        use crate::models::request::{HeuristicConfig, LkConfig};

        let fallback = SolverConfigs {
            lk: Some(LkConfig {
                heuristic: Some(HeuristicConfig {
                    seed: Some(7),
                    ..Default::default()
                }),
                seed: None,
                ..Default::default()
            }),
            ..Default::default()
        };
        let lk = make_app_options("lk", Some(&fallback)).unwrap().lk.unwrap();
        assert_eq!(lk.seed, None);
        assert_eq!(lk.heuristic.seed, Some(7));

        let conflict = SolverConfigs {
            lk: Some(LkConfig {
                heuristic: Some(HeuristicConfig {
                    seed: Some(1),
                    ..Default::default()
                }),
                seed: Some(2),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("lk", Some(&conflict)).unwrap_err();
        assert!(err.contains("seed"), "error should name seed: {err}");
    }

    // SA/GA/CS/FPA use map_heuristic_onto(h, d.heuristic.clone()) so that a future
    // solver-side Default override can't be silently discarded. These tests assert the
    // mapping is wired correctly — custom fields flow through, solver defaults survive.
    #[test]
    fn test_make_app_options_sa_maps_heuristic_onto_own_default() {
        use crate::models::request::SaConfig;

        let configs = SolverConfigs {
            sa: Some(SaConfig {
                heuristic: Some(HeuristicConfig {
                    n_nearest: Some(7),
                    ..Default::default()
                }),
                cooling_rate: Some(0.005),
                ..Default::default()
            }),
            ..Default::default()
        };

        let opts = make_app_options("sa", Some(&configs)).unwrap();
        let sa = opts.sa.expect("sa config should map through");
        assert_eq!(sa.heuristic.n_nearest, 7);
        assert_eq!(sa.cooling_rate, 0.005);
        assert_eq!(sa.heuristic.epochs, SAOptions::default().heuristic.epochs);
        assert_eq!(sa.min_temperature, SAOptions::default().min_temperature);
    }

    #[test]
    fn test_make_app_options_ga_maps_heuristic_onto_own_default() {
        use crate::models::request::GaConfig;

        let configs = SolverConfigs {
            ga: Some(GaConfig {
                heuristic: Some(HeuristicConfig {
                    epochs: Some(500),
                    ..Default::default()
                }),
                mutation_probability: Some(0.05),
                ..Default::default()
            }),
            ..Default::default()
        };

        let opts = make_app_options("ga", Some(&configs)).unwrap();
        let ga = opts.ga.expect("ga config should map through");
        assert_eq!(ga.heuristic.epochs, 500);
        assert_eq!(ga.mutation_probability, 0.05);
        assert_eq!(
            ga.heuristic.n_nearest,
            GAOptions::default().heuristic.n_nearest
        );
        assert_eq!(ga.n_elite, GAOptions::default().n_elite);
    }

    #[test]
    fn test_make_app_options_cs_maps_heuristic_onto_own_default() {
        use crate::models::request::CsConfig;

        let configs = SolverConfigs {
            cs: Some(CsConfig {
                heuristic: Some(HeuristicConfig {
                    platoo_epochs: Some(200),
                    ..Default::default()
                }),
                mutation_probability: Some(0.1),
            }),
            ..Default::default()
        };

        let opts = make_app_options("cs", Some(&configs)).unwrap();
        let cs = opts.cs.expect("cs config should map through");
        assert_eq!(cs.heuristic.platoo_epochs, 200);
        assert_eq!(cs.mutation_probability, 0.1);
        assert_eq!(cs.heuristic.epochs, CSOptions::default().heuristic.epochs);
    }

    #[test]
    fn test_make_app_options_fpa_maps_heuristic_onto_own_default() {
        use crate::models::request::FpaConfig;

        let configs = SolverConfigs {
            fpa: Some(FpaConfig {
                heuristic: Some(HeuristicConfig {
                    epochs: Some(800),
                    n_nearest: Some(7),
                    ..Default::default()
                }),
                mutation_probability: Some(0.02),
            }),
            ..Default::default()
        };

        let opts = make_app_options("fpa", Some(&configs)).unwrap();
        let fpa = opts.fpa.expect("fpa config should map through");
        assert_eq!(fpa.heuristic.epochs, 800);
        assert_eq!(fpa.heuristic.n_nearest, 7);
        assert_eq!(fpa.mutation_probability, 0.02);
        assert_eq!(
            fpa.heuristic.platoo_epochs,
            FPAOptions::default().heuristic.platoo_epochs
        );
    }

    #[test]
    fn test_make_app_options_rejects_zero_n_nearest() {
        let configs = SolverConfigs {
            sa: Some(crate::models::request::SaConfig {
                heuristic: Some(HeuristicConfig {
                    n_nearest: Some(0),
                    ..Default::default()
                }),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("sa", Some(&configs)).unwrap_err();
        assert!(
            err.contains("n_nearest"),
            "expected n_nearest error, got: {err}"
        );
    }

    #[test]
    fn test_make_app_options_rejects_aco_zero_ants() {
        let configs = SolverConfigs {
            aco: Some(crate::models::request::AcoConfig {
                num_ants: Some(0),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("aco", Some(&configs)).unwrap_err();
        assert!(
            err.contains("num_ants"),
            "expected num_ants error, got: {err}"
        );
    }

    #[test]
    fn test_make_app_options_rejects_aco_beta_out_of_range() {
        let configs = SolverConfigs {
            aco: Some(crate::models::request::AcoConfig {
                beta: Some(8.0),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("aco", Some(&configs)).unwrap_err();
        assert!(err.contains("beta"), "expected beta error, got: {err}");
    }

    #[test]
    fn test_make_app_options_rejects_ga_negative_mutation() {
        let configs = SolverConfigs {
            ga: Some(crate::models::request::GaConfig {
                mutation_probability: Some(-0.1),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("ga", Some(&configs)).unwrap_err();
        assert!(
            err.contains("mutation_probability"),
            "expected mutation error, got: {err}"
        );
    }

    #[test]
    fn test_make_app_options_sfc_maps_config() {
        let configs = SolverConfigs {
            sfc: Some(crate::models::request::SfcConfig {
                curve_type: Some("morton".into()),
                order: Some(8),
                aspect_scaling: Some("stretch_to_square".into()),
                rotation: Some(90),
                mirror: Some(true),
                multi_orientation: Some(4),
                tie_breaker: Some("nearest_prev".into()),
            }),
            ..SolverConfigs::default()
        };
        let opts = make_app_options("sfc", Some(&configs)).unwrap();
        let sfc = opts.sfc.unwrap();
        assert_eq!(sfc.curve_type, SfcCurveType::Morton);
        assert_eq!(sfc.order, 8);
        assert_eq!(sfc.aspect_scaling, AspectScaling::StretchToSquare);
        assert_eq!(sfc.rotation, 90);
        assert!(sfc.mirror);
        assert_eq!(sfc.multi_orientation, 4);
        assert_eq!(sfc.tie_breaker, TieBreaker::NearestPrev);
    }

    #[test]
    fn test_make_app_options_memetic_eax_maps_config() {
        let configs = SolverConfigs {
            memetic_eax: Some(crate::models::request::MemeticEaxConfig {
                epochs: Some(12),
                pop_size: Some(20),
                children_per_pair: Some(5),
                strategy: Some("rand".into()),
                stall_epochs: Some(9),
                candidate_k: Some(11),
                seed: Some(7),
            }),
            ..SolverConfigs::default()
        };
        let opts = make_app_options("memetic_eax", Some(&configs)).unwrap();
        let eax = opts.memetic_eax.unwrap();
        assert_eq!(eax.epochs, 12);
        assert_eq!(eax.pop_size, 20);
        assert_eq!(eax.children_per_pair, 5);
        assert_eq!(eax.strategy, teeline::tsp::EaxStrategy::Rand);
        assert_eq!(eax.stall_epochs, 9);
        assert_eq!(eax.candidate_k, 11);
        assert_eq!(eax.seed, Some(7));
    }

    #[test]
    fn test_make_app_options_memetic_eax_rejects_zero_epochs() {
        let configs = SolverConfigs {
            memetic_eax: Some(crate::models::request::MemeticEaxConfig {
                epochs: Some(0),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("memetic_eax", Some(&configs)).unwrap_err();
        assert!(err.contains("epochs"), "got: {err}");
    }

    #[test]
    fn test_make_app_options_memetic_eax_rejects_oversized_population() {
        let configs = SolverConfigs {
            memetic_eax: Some(crate::models::request::MemeticEaxConfig {
                pop_size: Some(100_000),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("memetic_eax", Some(&configs)).unwrap_err();
        assert!(err.contains("pop_size"), "got: {err}");
    }

    #[test]
    fn test_make_app_options_memetic_eax_rejects_invalid_strategy() {
        let configs = SolverConfigs {
            memetic_eax: Some(crate::models::request::MemeticEaxConfig {
                strategy: Some("turbo".into()),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("memetic_eax", Some(&configs)).unwrap_err();
        assert!(err.contains("turbo"), "got: {err}");
    }

    #[test]
    fn test_make_app_options_sfc_rejects_invalid_curve_type() {
        let configs = SolverConfigs {
            sfc: Some(crate::models::request::SfcConfig {
                curve_type: Some("bogus".into()),
                ..Default::default()
            }),
            ..SolverConfigs::default()
        };
        let err = make_app_options("sfc", Some(&configs)).unwrap_err();
        assert!(err.contains("curve_type"), "got: {err}");
    }

    #[test]
    fn test_make_app_options_sfc_rejects_out_of_range_numbers() {
        for config in [
            crate::models::request::SfcConfig {
                order: Some(0),
                ..Default::default()
            },
            crate::models::request::SfcConfig {
                order: Some(17),
                ..Default::default()
            },
            crate::models::request::SfcConfig {
                rotation: Some(45),
                ..Default::default()
            },
            crate::models::request::SfcConfig {
                multi_orientation: Some(9),
                ..Default::default()
            },
        ] {
            let configs = SolverConfigs {
                sfc: Some(config),
                ..SolverConfigs::default()
            };
            assert!(
                make_app_options("sfc", Some(&configs)).is_err(),
                "out-of-range SFC value must be rejected"
            );
        }
    }

    #[test]
    fn test_make_app_options_sfc_partial_config_falls_back_to_defaults() {
        let configs = SolverConfigs {
            sfc: Some(crate::models::request::SfcConfig {
                order: Some(8),
                ..Default::default()
            }),
            ..SolverConfigs::default()
        };
        let opts = make_app_options("sfc", Some(&configs)).unwrap();
        let sfc = opts.sfc.unwrap();
        assert_eq!(sfc.order, 8);
        assert_eq!(sfc.curve_type, SfcCurveType::Hilbert);
        assert_eq!(sfc.aspect_scaling, AspectScaling::Uniform);
        assert_eq!(sfc.tie_breaker, TieBreaker::InputOrder);
        assert_eq!(sfc.multi_orientation, 8);
    }

    #[test]
    fn test_make_app_options_accepts_valid_defaults() {
        let configs = SolverConfigs {
            aco: Some(crate::models::request::AcoConfig::default()),
            ..Default::default()
        };
        assert!(make_app_options("aco", Some(&configs)).is_ok());
    }

    // NaN is not representable in JSON, so Hurl e2e can't test this path.
    // These tests guard the core-side is_finite() defense-in-depth.
    #[test]
    fn test_ga_validate_rejects_nan_mutation() {
        let ga = GAOptions {
            mutation_probability: f32::NAN,
            ..Default::default()
        };
        assert!(ga.validate().is_err());
    }

    #[test]
    fn test_cs_validate_rejects_nan_mutation() {
        let cs = CSOptions {
            mutation_probability: f32::NAN,
            ..Default::default()
        };
        assert!(cs.validate().is_err());
    }

    #[test]
    fn test_fpa_validate_rejects_nan_mutation() {
        let fpa = FPAOptions {
            mutation_probability: f32::NAN,
            ..Default::default()
        };
        assert!(fpa.validate().is_err());
    }

    /// The mapping must carry `stagnation_epochs` through and keep the solver's own default when the
    /// caller omits it — a dropped field or a wrong base would silently disable the feature.
    #[test]
    fn map_heuristic_onto_carries_stagnation_epochs() {
        // Deliberately not the generic default: if the mapping took the wrong base or hard-coded the
        // default, both assertions would still pass with an all-500 setup.
        let mut base = SAOptions::default().heuristic;
        base.stagnation_epochs = 123;
        let defaulted = HeuristicConfig::default();
        assert_eq!(
            map_heuristic_onto(&defaulted, base.clone()).stagnation_epochs,
            base.stagnation_epochs,
            "omitting the field must preserve the solver-specific default"
        );

        let requested = HeuristicConfig {
            stagnation_epochs: Some(7),
            ..HeuristicConfig::default()
        };
        assert_eq!(
            map_heuristic_onto(&requested, base).stagnation_epochs,
            7,
            "an explicit value must reach the solver options"
        );
    }

    #[test]
    fn test_make_app_options_ruin_recreate_preserves_default_epochs_when_omitted() {
        let configs = SolverConfigs {
            ruin_recreate: Some(RuinRecreateConfig::default()),
            ..Default::default()
        };
        let opts = make_app_options("ruin_recreate", Some(&configs)).unwrap();
        let rr = opts
            .ruin_recreate
            .expect("ruin_recreate config should map through");
        assert_eq!(
            rr.heuristic.epochs, 300_000,
            "omitting epochs must fall back to 300,000, not the global 10_000"
        );
        assert_eq!(rr.heuristic.seed, None);
    }

    #[test]
    fn test_make_app_options_ruin_recreate_rejects_zero_epochs() {
        let configs = SolverConfigs {
            ruin_recreate: Some(RuinRecreateConfig {
                epochs: Some(0),
                ..Default::default()
            }),
            ..Default::default()
        };
        let err = make_app_options("ruin_recreate", Some(&configs)).unwrap_err();
        assert!(err.contains("ruin_recreate.epochs"), "got: {err}");
        assert!(err.contains("1..=300000"), "got: {err}");
    }

    #[test]
    fn test_make_app_options_ruin_recreate_accepts_300000() {
        let configs = SolverConfigs {
            ruin_recreate: Some(RuinRecreateConfig {
                epochs: Some(300_000),
                ..Default::default()
            }),
            ..Default::default()
        };
        let opts = make_app_options("ruin_recreate", Some(&configs)).unwrap();
        assert_eq!(opts.ruin_recreate.unwrap().heuristic.epochs, 300_000);
    }

    #[test]
    fn test_make_app_options_ruin_recreate_rejects_epochs_above_cap() {
        for epochs in [300_001, usize::MAX] {
            let configs = SolverConfigs {
                ruin_recreate: Some(RuinRecreateConfig {
                    epochs: Some(epochs),
                    ..Default::default()
                }),
                ..Default::default()
            };
            let err = make_app_options("ruin_recreate", Some(&configs)).unwrap_err();
            assert!(
                err.contains("ruin_recreate.epochs") && err.contains("1..=300000"),
                "epochs {epochs}: got {err}"
            );
        }
    }

    #[test]
    fn ruin_recreate_api_cap_matches_default() {
        assert_eq!(
            MAX_API_EPOCHS,
            RuinRecreateOptions::default().heuristic.epochs,
            "the API cap must equal the measured default"
        );
    }

    #[tokio::test]
    async fn test_solve_ruin_recreate_alias_returns_a_valid_tour() {
        let service = TspService;
        let req = SolveRequest {
            input: TspInput {
                cities: Some(vec![
                    CityInput {
                        id: Some(1),
                        x: 0.0,
                        y: 0.0,
                    },
                    CityInput {
                        id: Some(2),
                        x: 1.0,
                        y: 0.0,
                    },
                    CityInput {
                        id: Some(3),
                        x: 1.0,
                        y: 1.0,
                    },
                    CityInput {
                        id: Some(4),
                        x: 0.0,
                        y: 1.0,
                    },
                ]),
                tsplib: None,
            },
            solver: "rr".to_string(),
            configs: None,
        };
        let resp = service.solve(&req).await.unwrap();
        assert_eq!(resp.route.len(), 4);
        assert!(resp.total.is_finite());
    }
}
