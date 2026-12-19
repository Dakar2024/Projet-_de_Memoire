import { Outlet, createFileRoute, notFound } from '@tanstack/react-router'
import { SUPPORTED_LOCALES, type Locale } from '@/lib/i18n-utils'

/** Tab title and share texts per language; they override the root's French defaults (same meta keys). */
const HEAD_TEXT: Record<Locale, { title: string; description: string; tagline: string }> = {
  fr: {
    title: 'Genomica : les variants de l’ADN, expliqués avec leurs sources',
    description:
      'Interrogez ClinVar, MedGen, HPO, NCBI Gene et RefSeq en langage naturel : réponses sourcées sur les variants d’intérêt clinique.',
    tagline: 'Les variants de l’ADN, expliqués avec leurs sources.',
  },
  en: {
    title: 'Genomica: DNA variants, explained with their sources',
    description:
      'Query ClinVar, MedGen, HPO, NCBI Gene and RefSeq in natural language: sourced answers on variants of clinical interest.',
    tagline: 'DNA variants, explained with their sources.',
  },
}

/** Parent of every page: rejects unknown language prefixes instead of rendering them as French. */
export const Route = createFileRoute('/$lang')({
  beforeLoad: ({ params }) => {
    if (!SUPPORTED_LOCALES.includes(params.lang as Locale)) throw notFound()
  },
  head: ({ params }) => {
    const text = HEAD_TEXT[params.lang as Locale] ?? HEAD_TEXT.fr
    return {
      meta: [
        { title: text.title },
        { name: 'description', content: text.description },
        { property: 'og:description', content: text.tagline },
      ],
    }
  },
  component: Outlet,
})
