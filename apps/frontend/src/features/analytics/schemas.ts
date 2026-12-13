import { z } from 'zod'
import type { SignificanceClass } from '@/features/assistant/significance'

export const analyticsPanelSchema = z.enum(['breast_cancer', 'sickle_cell'])
export type AnalyticsPanel = z.infer<typeof analyticsPanelSchema>

export const analyticsSearchSchema = z.object({
  panel: analyticsPanelSchema.optional().catch(undefined),
  archive: z.string().min(1).optional().catch(undefined),
})
export type AnalyticsSearch = z.infer<typeof analyticsSearchSchema>

// No archive means the latest one: the Gold only keeps the archive of the last monthly run.
export const analyticsFilterInputSchema = z.object({
  panel: analyticsPanelSchema.optional(),
  archive: z.string().min(1).optional(),
})
export type AnalyticsFilterInput = z.infer<typeof analyticsFilterInputSchema>

export const geneSymbolInputSchema = z.object({
  symbol: z.string().trim().min(1).max(32),
  archive: z.string().min(1).optional(),
})

export type ByClassCounts = Record<SignificanceClass, number>

export type ReviewStarItem = {
  stars: 0 | 1 | 2 | 3 | 4
  count: number
}

export type ReclassificationMonthItem = {
  month: string
  gene: string
  count: number
}

export type ReclassificationLatestItem = {
  variant_id: number
  gene: string
  from: SignificanceClass
  to: SignificanceClass
  changed_on: string
}

export type AnalyticsReclassificationsResponse = {
  available_from_next_archive: boolean
  by_month: ReclassificationMonthItem[]
  latest: ReclassificationLatestItem[]
}

export type GeneDiseaseDetail = {
  name: string
  omim_id: string | null
  orpha_id: string | null
  mondo_id: string | null
  inheritance: string | null
  variant_count: number
}

export type GenePhenotypeDetail = {
  hpo_id: string
  name: string
  frequency: string | null
}

export type GeneDetailResponse = {
  archive: string
  symbol: string
  panel: AnalyticsPanel
  name: string
  location: string
  description: string
  by_class: ByClassCounts
  review_stars: ReviewStarItem[]
  diseases: GeneDiseaseDetail[]
  phenotypes: GenePhenotypeDetail[]
}
