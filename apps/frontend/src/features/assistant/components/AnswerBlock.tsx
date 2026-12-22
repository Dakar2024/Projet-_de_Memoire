import { Trans, useLingui } from '@lingui/react/macro'
import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { Ban, Check, CircleAlert, Copy, History, SearchX, ShieldAlert, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { Fragment } from 'react'
import { useState } from 'react'
import type { AnswerStatus, AssistantMessage, ScopeReason } from '@/shared/api/contracts'
import { cn } from '@/lib/utils'
import { SourceCard } from './SourceCard'

type Notice = { icon: LucideIcon; title: MessageDescriptor; tone: 'warning' | 'neutral' }

/** Every status except `answered` gets a notice above the text, so a partial answer never reads as complete. */
const NOTICES: Partial<Record<AnswerStatus, Notice>> = {
  partial: {
    icon: CircleAlert,
    title: msg`Réponse partielle : les sources ne couvrent qu'une partie de la question.`,
    tone: 'warning',
  },
  not_in_sources: { icon: SearchX, title: msg`Aucun résultat dans les sources.`, tone: 'neutral' },
  out_of_scope: { icon: Ban, title: msg`Question hors du périmètre de Genomica.`, tone: 'neutral' },
  unverifiable: { icon: ShieldAlert, title: msg`Réponse retenue par les contrôles de fidélité.`, tone: 'warning' },
}

/** Only these statuses rest on records: a refusal or a conversation never shows source cards, whatever it carries. */
const STATUSES_WITH_SOURCES: ReadonlySet<AnswerStatus> = new Set<AnswerStatus>(['answered', 'partial', 'unverifiable'])

const SCOPE_LABELS: Record<ScopeReason, MessageDescriptor> = {
  counting: msg`Comptage ou liste exhaustive`,
  acmg: msg`Classification ACMG`,
  frequency: msg`Fréquence en population`,
  clinical_advice: msg`Conseil clinique`,
  other: msg`Autre sujet`,
  gene_out_of_panel: msg`Gène hors panel`,
}

export function AnswerBlock({
  message,
  speechAvailable,
  speaking,
  onToggleSpeech,
}: {
  message: AssistantMessage
  speechAvailable: boolean
  speaking: boolean
  onToggleSpeech: () => void
}) {
  const { t, i18n } = useLingui()
  const notice = NOTICES[message.status]
  const sources = STATUSES_WITH_SOURCES.has(message.status) ? message.sources : []

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {notice && (
        <div
          className={cn(
            'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm',
            notice.tone === 'warning'
              ? 'border-warning/30 bg-warning/8 text-foreground'
              : 'border-border bg-muted text-muted-foreground',
          )}
        >
          <notice.icon
            className={cn('mt-0.5 size-4 shrink-0', notice.tone === 'warning' ? 'text-warning' : '')}
            aria-hidden="true"
          />
          <span>
            {i18n._(notice.title)}
            {message.scopeReason && (
              <span className="ml-1.5 rounded-md bg-background px-1.5 py-0.5 text-xs">
                {i18n._(SCOPE_LABELS[message.scopeReason])}
              </span>
            )}
          </span>
        </div>
      )}

      <AssistantMessageText content={message.content} />

      {message.history.length > 0 && (
        <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {message.history.map((line) => (
            <li key={line} className="flex items-start gap-2">
              <History className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      )}

      {sources.length > 0 && (
        <section className="flex flex-col gap-2.5" aria-label={t`Sources citées`}>
          <h3 className="text-xs font-medium uppercase tracking-[0.06em] text-muted-foreground">
            <Trans>Sources ({sources.length})</Trans>
          </h3>
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2.5">
            {sources.map((source) => (
              <SourceCard key={source.rank} source={source} />
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/70 pt-2">
        {/* The warning is about interpreting records: with none cited, there is nothing to interpret. */}
        <p className="min-w-0 flex-1 text-xs leading-normal text-faint">
          {sources.length > 0 ? message.disclaimer : null}
        </p>
        <button
          type="button"
          onClick={onToggleSpeech}
          disabled={!speechAvailable}
          aria-label={speaking ? t`Arrêter la lecture vocale` : t`Lire la réponse à voix haute`}
          aria-pressed={speaking}
          title={speechAvailable ? (speaking ? t`Arrêter la lecture vocale` : t`Lire la réponse à voix haute`) : t`La lecture vocale n'est pas prise en charge par ce navigateur.`}
          className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          {speaking ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
        </button>
        <CopyButton text={message.content} />
      </div>
    </div>
  )
}

export function AssistantMessageText({ content }: { content: string }) {
  return (
    <p className="whitespace-pre-line text-[15px] leading-[1.7]">
      {content.split('\n').map((line, lineIndex) => (
        <Fragment key={lineIndex}>
          {lineIndex > 0 && <br />}
          {line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((part, partIndex) => {
            if (part.startsWith('**') && part.endsWith('**')) {
              return <strong key={partIndex}>{part.slice(2, -2)}</strong>
            }
            if (part.startsWith('`') && part.endsWith('`')) {
              return (
                <code key={partIndex} className="rounded bg-muted px-1 font-mono text-[0.9em]">
                  {part.slice(1, -1)}
                </code>
              )
            }
            if (part.startsWith('*') && part.endsWith('*')) {
              return <em key={partIndex}>{part.slice(1, -1)}</em>
            }
            return part
          })}
        </Fragment>
      ))}
    </p>
  )
}

function CopyButton({ text }: { text: string }) {
  const { t } = useLingui()
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      }}
      className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      aria-label={copied ? t`Réponse copiée` : t`Copier la réponse`}
    >
      {copied ? <Check className="size-4 text-success" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    </button>
  )
}
