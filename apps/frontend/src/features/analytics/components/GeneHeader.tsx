import { Link, useParams } from '@tanstack/react-router'
import { Trans } from '@lingui/react/macro'
import { ArrowLeft, Dna, MapPin, MessageSquarePlus } from 'lucide-react'
import type { GeneDetailResponse } from '@/features/analytics/schemas'
import { Button } from '@/shared/components/ui/button'

export function GeneHeader({ gene }: { gene: GeneDetailResponse }) {
  const { lang } = useParams({ from: '/$lang' })

  return (
    <header className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/$lang/analytics"
          params={{ lang }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <Trans>Retour à l’analytique</Trans>
        </Link>
        <Button asChild size="sm" variant="outline" className="gap-2">
          <Link to="/$lang/assistant" params={{ lang }}>
            <MessageSquarePlus className="size-4 text-primary" aria-hidden="true" />
            <Trans>Poser une question sur ce gène</Trans>
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-3xl font-bold tracking-tight text-foreground">{gene.symbol}</h1>
          <PanelBadge panel={gene.panel} />
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
            <MapPin className="size-3 text-primary" aria-hidden="true" />
            {gene.location}
          </span>
        </div>
        <p className="text-sm font-medium text-muted-foreground">{gene.name}</p>
        <p className="max-w-3xl text-sm leading-relaxed text-foreground/90">{gene.description}</p>
      </div>
    </header>
  )
}

function PanelBadge({ panel }: { panel: GeneDetailResponse['panel'] }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
      <Dna className="size-3 text-primary" aria-hidden="true" />
      {panel === 'breast_cancer' ? <Trans>Cancer du sein</Trans> : <Trans>Drépanocytose</Trans>}
    </span>
  )
}
