import { createServerFn } from '@tanstack/react-start'
import { USE_MOCKS, backendFetch } from '@/shared/api/backend'
import {
  mockAnalyticsExplorer,
  mockAnalyticsReclassifications,
  mockGeneDetail,
} from '@/shared/mocks/analytics-store'
import type { AnalyticsExplorerResponse } from './explorer'
import {
  analyticsFilterInputSchema,
  geneSymbolInputSchema,
  type AnalyticsFilterInput,
  type AnalyticsReclassificationsResponse,
  type GeneDetailResponse,
} from './schemas'

function buildQueryString({ panel, archive }: AnalyticsFilterInput): string {
  const params = new URLSearchParams()
  if (panel) params.set('panel', panel)
  if (archive) params.set('archive', archive)
  const query = params.toString()
  return query ? `?${query}` : ''
}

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

export const getAnalyticsReclassificationsFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsReclassificationsResponse> => {
    if (USE_MOCKS) return mockAnalyticsReclassifications()
    const response = await backendFetch(`/api/analytics/reclassifications${buildQueryString(data)}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics reclassifications: ${response.status}`)
    return (await response.json()) as AnalyticsReclassificationsResponse
  })

export const getAnalyticsExplorerFn = createServerFn({ method: 'GET' })
  .inputValidator(analyticsFilterInputSchema)
  .handler(async ({ data }): Promise<AnalyticsExplorerResponse> => {
    if (USE_MOCKS) return mockAnalyticsExplorer(data.archive)
    const query = buildQueryString({ archive: data.archive })
    const response = await backendFetch(`/api/analytics/explorer${query}`, { method: 'GET' })
    if (!response.ok) throw new Error(`analytics explorer: ${response.status}`)
    return (await response.json()) as AnalyticsExplorerResponse
  })
