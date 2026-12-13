import { queryOptions } from '@tanstack/react-query'
import type { AnalyticsPanel } from './schemas'
import {
  getAnalyticsExplorerFn,
  getAnalyticsGeneDetailFn,
  getAnalyticsReclassificationsFn,
} from './server'

export const analyticsGeneDetailQuery = (symbol: string, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'gene', symbol.toUpperCase(), archive ?? 'latest'],
    queryFn: () => getAnalyticsGeneDetailFn({ data: { symbol, archive } }),
    staleTime: 60_000,
  })

export const analyticsReclassificationsQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'reclassifications', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsReclassificationsFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

// The whole archive in one cube: the panel and every selection are applied in the browser, without a request.
export const analyticsExplorerQuery = (archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'explorer', archive ?? 'latest'],
    queryFn: () => getAnalyticsExplorerFn({ data: { archive } }),
    staleTime: 5 * 60_000,
  })
