import { queryOptions } from '@tanstack/react-query'
import { DEFAULT_ARCHIVE, type AnalyticsPanel } from './schemas'
import {
  getAnalyticsDiseasesFn,
  getAnalyticsGeneDetailFn,
  getAnalyticsGenesFn,
  getAnalyticsOverviewFn,
  getAnalyticsReclassificationsFn,
  getAnalyticsReviewStatusFn,
  getAnalyticsVariantTypesFn,
} from './server'

export const analyticsOverviewQuery = (panel?: AnalyticsPanel, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'overview', panel ?? 'all', archive],
    queryFn: () => getAnalyticsOverviewFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsGenesQuery = (panel?: AnalyticsPanel, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'genes', panel ?? 'all', archive],
    queryFn: () => getAnalyticsGenesFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsGeneDetailQuery = (symbol: string, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'gene', symbol.toUpperCase(), archive],
    queryFn: () => getAnalyticsGeneDetailFn({ data: { symbol, archive } }),
    staleTime: 60_000,
  })

export const analyticsReviewStatusQuery = (panel?: AnalyticsPanel, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'review-status', panel ?? 'all', archive],
    queryFn: () => getAnalyticsReviewStatusFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsVariantTypesQuery = (panel?: AnalyticsPanel, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'variant-types', panel ?? 'all', archive],
    queryFn: () => getAnalyticsVariantTypesFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsDiseasesQuery = (panel?: AnalyticsPanel, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'diseases', panel ?? 'all', archive],
    queryFn: () => getAnalyticsDiseasesFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })

export const analyticsReclassificationsQuery = (panel?: AnalyticsPanel, archive = DEFAULT_ARCHIVE) =>
  queryOptions({
    queryKey: ['analytics', 'reclassifications', panel ?? 'all', archive],
    queryFn: () => getAnalyticsReclassificationsFn({ data: { panel, archive } }),
    staleTime: 60_000,
  })
