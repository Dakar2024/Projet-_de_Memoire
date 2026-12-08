import { queryOptions } from '@tanstack/react-query'
import type { AnalyticsPanel } from './schemas'
import {
  getAnalyticsDiseasesFn,
  getAnalyticsGeneDetailFn,
  getAnalyticsGenesFn,
  getAnalyticsOverviewFn,
  getAnalyticsReclassificationsFn,
  getAnalyticsReviewStatusFn,
  getAnalyticsVariantTypesFn,
} from './server'

export const analyticsOverviewQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'overview', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsOverviewFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsGenesQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'genes', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsGenesFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsGeneDetailQuery = (symbol: string, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'gene', symbol.toUpperCase(), archive ?? 'latest'],
    queryFn: () => getAnalyticsGeneDetailFn({ data: { symbol, archive } }),
    staleTime: 60_000,
  })

export const analyticsReviewStatusQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'review-status', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsReviewStatusFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsVariantTypesQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'variant-types', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsVariantTypesFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsDiseasesQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'diseases', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsDiseasesFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsReclassificationsQuery = (panel?: AnalyticsPanel, archive?: string) =>
  queryOptions({
    queryKey: ['analytics', 'reclassifications', panel ?? 'all', archive ?? 'latest'],
    queryFn: () => getAnalyticsReclassificationsFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })
