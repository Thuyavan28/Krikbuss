import { fixtures } from '../services/match.service'
import { type Fixture, type Match } from '../../../shared/model'
import { useQuery, useInfiniteQuery } from '@tanstack/react-query'
import type { Pair, Innings } from '../../../shared/model'
import { api } from '../services/api'

export type Result = {
  clubs?: Pair
  cycleId: number
  result: string
  at: number
  star: string
  sides: Innings[]
  venue?: string
}
export function useFixtures(cycleId: number) {
  return useQuery<Fixture[]>({
    queryKey: ['fixtures', cycleId],
    queryFn: ({ signal }) => fixtures(signal),
    staleTime: Infinity,
  })
}
export function useResults(m: Match) {
  return useInfiniteQuery({
    queryKey: ['cycles', m.cycleId, !!m.result],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<{ items: Result[]; total: number }>('/archive' + (pageParam ? '?before=' + pageParam : '')),
    getNextPageParam: (p, pages) =>
      pages.reduce((a, x) => a + x.items.length, 0) < p.total ? p.items.at(-1)?.cycleId : undefined,
    staleTime: Infinity,
  })
}
