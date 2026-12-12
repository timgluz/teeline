export type { AlgorithmInfo, ParamSpec } from 'teeline-wasm'
export type SolverKind =
  | 'exact'
  | 'constructive'
  | 'local-search'
  | 'relaxation'
  | 'metaheuristic'
  | 'utility'
