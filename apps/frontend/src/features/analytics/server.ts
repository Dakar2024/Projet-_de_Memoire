import { createServerFn } from '@tanstack/react-start'
import { USE_MOCKS, backendFetch } from '@/shared/api/backend'
import {
  mockAnalyticsDiseases,
  mockAnalyticsGenes,
  mockAnalyticsOverview,
  mockAnalyticsReclassifications,
  mockAnalyticsReviewStatus,
  mockAnalyticsVariantTypes,
  mockGeneDetail,
} from '@/shared/mocks/analytics-store'
import {
  analyticsFilterInputSchema,
  geneSymbolInputSchema,
  type AnalyticsDiseasesResponse,
  type AnalyticsFilterInput,
  type AnalyticsGenesResponse,
  type AnalyticsOverview,
  type AnalyticsReclassificationsResponse,
  type AnalyticsReviewStatusResponse,
  type AnalyticsVariantTypesResponse,
  type GeneDetailResponse,
} from './schemas'

function buildQueryString({ panel, archive }: AnalyticsFilterInput): string {
  const params = new URLSearchParams()
  if (panel) params.set('panel', panel)
  if (archive) params.set('archive', archive)
  const query = params.toString()
  return query ? `?${query}` : ''
}

export const getAnalyticsOverviewFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsOverview> => {
    if (USE_MOCKS) return mockAnalyticsOverview(data.panel, data.archive)
    const response = await backendFetch(`/api/analytics/overview${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics overview: ${response.status}`)
    return (await response.json()) as AnalyticsOverview
  })

export const getAnalyticsGenesFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsGenesResponse> => {
    if (USE_MOCKS) return mockAnalyticsGenes(data.panel, data.archive)
    const response = await backendFetch(`/api/analytics/genes${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics genes: ${response.status}`)
    return (await response.json()) as AnalyticsGenesResponse
  })

export const getAnalyticsGeneDetailFn = createServerFn({ method: 'GET' })
  .inputValidator(geneSymbolInputSchema)
  .handler(async ({ data }): Promise<GeneDetailResponse | null> => {
    if (USE_MOCKS) return mockGeneDetail(data.symbol)
    const query = buildQueryString({ archive: data.archive })
    const response = await backendFetch(
      `/api/analytics/genes/${encodeURIComponent(data.symbol)}${query}`,
      { method: 'GET' },
    )
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`analytics gene detail: ${response.status}`)
    return (await response.json()) as GeneDetailResponse
  })

export const getAnalyticsReviewStatusFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsReviewStatusResponse> => {
    if (USE_MOCKS) return mockAnalyticsReviewStatus(data.panel)
    const response = await backendFetch(`/api/analytics/review-status${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics review status: ${response.status}`)
    return (await response.json()) as AnalyticsReviewStatusResponse
  })

export const getAnalyticsVariantTypesFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsVariantTypesResponse> => {
    if (USE_MOCKS) return mockAnalyticsVariantTypes(data.panel)
    const response = await backendFetch(`/api/analytics/variant-types${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics variant types: ${response.status}`)
    return (await response.json()) as AnalyticsVariantTypesResponse
  })

export const getAnalyticsDiseasesFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsDiseasesResponse> => {
    if (USE_MOCKS) return mockAnalyticsDiseases(data.panel)
    const response = await backendFetch(`/api/analytics/diseases${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics diseases: ${response.status}`)
    return (await response.json()) as AnalyticsDiseasesResponse
  })

export const getAnalyticsReclassificationsFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsReclassificationsResponse> => {
    if (USE_MOCKS) return mockAnalyticsReclassifications()
    const response = await backendFetch(`/api/analytics/reclassifications${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics reclassifications: ${response.status}`)
    return (await response.json()) as AnalyticsReclassificationsResponse
  })
