import { useLingui } from '@lingui/react/macro'
import { ArrowUpRight, Star } from 'lucide-react'
import type { AnswerSource } from '@/shared/api/contracts'
import { cn } from '@/lib/utils'
import { significanceTone, type SignificanceTone } from '../significance'
import { clinvarLink, medgenLink, refseqAccession, refseqLink, sourceKind } from '../links'

const DOT: Record<SignificanceTone, string> = {
  p: 'bg-sig-p',
  lp: 'bg-sig-lp',
  vus: 'bg-sig-vus',
  lb: 'bg-sig-lb',
  b: 'bg-sig-b',
  conf: 'bg-sig-conf',
  other: 'bg-faint',
}

/**
 * Clinical significance as a colored dot plus the French label: the color helps scanning,
 * the text carries the meaning, so the chip stays readable without color vision.
 */
export function SignificanceChip({ significance, label }: { significance: string | null; label: string | null }) {
  const tone = significanceTone(significance)
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-medium">
      <span className={cn('size-2 shrink-0 rounded-full', DOT[tone])} aria-hidden="true" />
      {label ?? significance ?? '—'}
    </span>
  )
}

/** ClinVar review level as 0 to 4 stars; the review status text stays available to screen readers. */
function ReviewStars({ stars, reviewStatus }: { stars: number; reviewStatus: string | null }) {
  const { t } = useLingui()
  const label = stars === 1 ? t`1 étoile sur 4` : t`${stars} étoiles sur 4`
  return (
    <span className="inline-flex items-center gap-0.5 text-primary" title={reviewStatus ?? undefined}>
      <span className="sr-only">
        {label}
        {reviewStatus ? ` (${reviewStatus})` : ''}
      </span>
      {Array.from({ length: 4 }, (_, i) => (
        <Star
          key={i}
          className={cn('size-3', i < stars ? 'fill-current' : 'opacity-30')}
          aria-hidden="true"
        />
      ))}
    </span>
  )
}

const LINK_CLASS = 'inline-flex min-h-8 items-center gap-1 rounded-md text-xs font-medium text-primary hover:underline'

/** Card of one cited document: a ClinVar variant, or the NCBI Gene / MedGen record behind a gene or condition answer. */
export function SourceCard({ source }: { source: AnswerSource }) {
  const { t } = useLingui()
  const kind = sourceKind(source.docId)
  const medgenUrl = medgenLink(source.docId)
  const clinvarUrl = clinvarLink(source.clinvarUrl)
  const refseqUrl = refseqLink(source.refseqUrl)
  const accession = refseqUrl ? refseqAccession(refseqUrl) : null
  return (
    <li className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-card/70 p-3.5 transition-colors hover:border-primary/30 hover:bg-card">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          [{source.rank}] {kind === 'variant' && <>ClinVar{source.clinvarVariationId ? ` · VCV ${source.clinvarVariationId}` : ''}</>}
          {kind === 'gene' && 'NCBI Gene'}
          {kind === 'disease' && `MedGen · ${source.docId.slice('medgen:'.length)}`}
        </span>
        {source.stars !== null && <ReviewStars stars={source.stars} reviewStatus={source.reviewStatus} />}
      </div>
      {kind === 'variant' && (
        <p className="min-w-0 break-words font-mono text-[13px] leading-snug">
          <span className="font-semibold">{source.gene}</span> {source.variant}
          {source.protein ? <span className="text-muted-foreground"> · {source.protein}</span> : null}
        </p>
      )}
      {kind === 'gene' && (
        <p className="text-[13px] leading-snug">
          <span className="font-mono font-semibold">{source.gene}</span>{' '}
          <span className="text-muted-foreground">{t`fiche du gène`}</span>
        </p>
      )}
      {kind === 'disease' && <p className="text-[13px] leading-snug text-muted-foreground">{t`Fiche maladie`}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* A clinical significance belongs to a variant: gene and condition records carry none. */}
        {kind === 'variant' ? <SignificanceChip significance={source.significance} label={source.significanceFr} /> : <span />}
        <div className="flex flex-wrap items-center gap-3">
          {medgenUrl && (
            <a
              href={medgenUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK_CLASS}
              aria-label={t`Ouvrir la fiche MedGen dans un nouvel onglet`}
            >
              MedGen
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          )}
          {refseqUrl && (
            <a
              href={refseqUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK_CLASS}
              aria-label={t`Ouvrir le transcrit RefSeq ${accession ?? ''} dans un nouvel onglet`}
            >
              {accession ? <span className="font-mono">{accession}</span> : 'RefSeq'}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          )}
          {clinvarUrl && (
            <a
              href={clinvarUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={LINK_CLASS}
              aria-label={t`Ouvrir la fiche ClinVar ${source.clinvarVariationId ?? ''} dans un nouvel onglet`}
            >
              ClinVar
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </li>
  )
}
