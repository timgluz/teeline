import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BenchmarkIndex, ProblemResult } from './benchmark'
import {
  clearProblemBenchmarksCache,
  loadProblemBenchmarks,
} from './problem-benchmarks'

const shardResult: ProblemResult = {
  kind: 'absent',
}
const index: BenchmarkIndex = {
  generatedAt: '',
  tier: 'a',
  budgets: {},
  solvers: [],
  problems: [],
}

beforeEach(() => {
  clearProblemBenchmarksCache()
})

describe('loadProblemBenchmarks', () => {
  it('shares one shard and manifest fetch across concurrent callers', async () => {
    const fetchShard = vi.fn(
      async (): Promise<ProblemResult> => await Promise.resolve(shardResult),
    )
    const fetchIndex = vi.fn(
      async (): Promise<BenchmarkIndex | null> => await Promise.resolve(index),
    )
    const loaders = { fetchShard, fetchIndex }

    const [a, b] = await Promise.all([
      loadProblemBenchmarks('berlin52', true, loaders),
      loadProblemBenchmarks('berlin52', true, loaders),
    ])

    expect(a).toEqual({ result: shardResult, index })
    expect(b).toBe(a)
    expect(fetchShard).toHaveBeenCalledTimes(1)
    expect(fetchIndex).toHaveBeenCalledTimes(1)
  })

  it('caches a completed load for later callers', async () => {
    const fetchShard = vi.fn(async (): Promise<ProblemResult> => shardResult)
    const fetchIndex = vi.fn(async () => index)
    const loaders = { fetchShard, fetchIndex }

    await loadProblemBenchmarks('eil51', false, loaders)
    await loadProblemBenchmarks('eil51', false, loaders)

    expect(fetchShard).toHaveBeenCalledTimes(1)
    expect(fetchIndex).toHaveBeenCalledTimes(1)
  })

  it('evicts a rejected load so later callers can retry', async () => {
    const fetchShard = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce(shardResult)
    const fetchIndex = vi.fn(async () => index)
    const loaders = { fetchShard, fetchIndex }

    await expect(
      loadProblemBenchmarks('berlin52', true, loaders),
    ).rejects.toThrow('transient')
    await expect(
      loadProblemBenchmarks('berlin52', true, loaders),
    ).resolves.toEqual({ result: shardResult, index })
    expect(fetchShard).toHaveBeenCalledTimes(2)
  })

  it('evicts a rejected load so later callers can retry', async () => {
    const fetchShard = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce(shardResult)
    const fetchIndex = vi.fn(async () => index)
    const loaders = { fetchShard, fetchIndex }

    await expect(
      loadProblemBenchmarks('berlin52', true, loaders),
    ).rejects.toThrow('transient')
    await expect(
      loadProblemBenchmarks('berlin52', true, loaders),
    ).resolves.toEqual({ result: shardResult, index })
    expect(fetchShard).toHaveBeenCalledTimes(2)
  })

  it('keeps dev and production keys separate', async () => {
    const fetchShard = vi.fn(async (): Promise<ProblemResult> => shardResult)
    const fetchIndex = vi.fn(async () => index)
    const loaders = { fetchShard, fetchIndex }

    await loadProblemBenchmarks('berlin52', true, loaders)
    await loadProblemBenchmarks('berlin52', false, loaders)

    expect(fetchShard).toHaveBeenCalledTimes(2)
    expect(fetchShard).toHaveBeenNthCalledWith(1, 'berlin52', true)
    expect(fetchShard).toHaveBeenNthCalledWith(2, 'berlin52', false)
  })
})
