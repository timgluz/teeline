// Coalesces the official problem shard and manifest fetch shared by the
// Published results and User solutions islands on one problem page. The
// underlying read/parse rules stay in benchmark.ts.

import {
  fetchBenchmarkIndex,
  fetchProblemShard,
  type BenchmarkIndex,
  type ProblemResult,
} from './benchmark'

export interface OfficialProblemBenchmarks {
  result: ProblemResult
  index: BenchmarkIndex | null
}

export interface ProblemBenchmarkLoaders {
  fetchShard: (id: string, dev: boolean) => Promise<ProblemResult>
  fetchIndex: (dev: boolean) => Promise<BenchmarkIndex | null>
}

const cache = new Map<string, Promise<OfficialProblemBenchmarks>>()

export function loadProblemBenchmarks(
  id: string,
  dev: boolean,
  loaders: ProblemBenchmarkLoaders = {
    fetchShard: fetchProblemShard,
    fetchIndex: fetchBenchmarkIndex,
  },
): Promise<OfficialProblemBenchmarks> {
  const key = `${dev ? 'dev' : 'prod'}:${id}`
  const cached = cache.get(key)
  if (cached) return cached

  const promise = Promise.all([
    loaders.fetchShard(id, dev),
    loaders.fetchIndex(dev),
  ])
    .then(([result, index]) => ({ result, index }))
    .catch((err) => {
      cache.delete(key)
      throw err
    })
  cache.set(key, promise)
  return promise
}

export function clearProblemBenchmarksCache(): void {
  cache.clear()
}
