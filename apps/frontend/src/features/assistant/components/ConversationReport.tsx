import { Trans, useLingui } from '@lingui/react/macro'
import { msg } from '@lingui/core/macro'
import type { MessageDescriptor } from '@lingui/core'
import { ArrowLeft, FileDown, Printer } from 'lucide-react'
import type { AnswerSource, AnswerStatus, Conversation } from '@/shared/api/contracts'
import { Button } from '@/shared/components/ui/button'
import { Link, useParams } from '@tanstack/react-router'
import { clinvarLink, medgenLink, refseqAccession, refseqLink, sourceKind } from '../links'
import { exchanges, reportFileName, sourceRows, toCsv } from '../report'
import { AssistantMessageText } from './AnswerBlock'

const STATUS_LABELS: Record<AnswerStatus, MessageDescriptor> = {
  answered: msg`Réponse fondée sur les sources`,
  partial: msg`Réponse partielle`,
  not_in_sources: msg`Aucun résultat dans les sources`,
  out_of_scope: msg`Question hors du périmètre de Genomica`,
  unverifiable: msg`Réponse retenue par les contrôles de fidélité : seules les sources citées sont listées`,
  conversational: msg`Message de conversation`,
}

/**
 * Printable report of one conversation: questions, answers and every cited ClinVar record with its exact NCBI links.
 * The page is a white sheet in both themes, so printing to PDF never yields light text on no background.
 */
export function ConversationReport({ conversation }: { conversation: Conversation }) {
  const { t, i18n } = useLingui()
  const { lang } = useParams({ from: '/$lang/_app/report/$conversationId' })
  const items = exchanges(conversation)
  const sourceCount = items.reduce((sum, item) => sum + (item.answer?.sources.length ?? 0), 0)
  const generatedAt = new Date()
  const disclaimer = items.find((item) => item.answer?.disclaimer)?.answer?.disclaimer
  const models = [...new Set(items.flatMap((item) => (item.answer?.model ? [item.answer.model] : [])))]
  const dateTime = (iso: string) => new Date(iso).toLocaleString(i18n.locale, { dateStyle: 'long', timeStyle: 'short' })

  function downloadCsv() {
    const separator = i18n.locale.startsWith('fr') ? ';' : ','
    const blob = new Blob([toCsv(sourceRows(conversation), separator)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = reportFileName(conversation.title, generatedAt, 'csv')
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="min-h-dvh bg-muted/40 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[860px] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <Link
          to="/$lang/assistant/$conversationId"
          params={{ lang, conversationId: conversation.id }}
          className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <Trans>Retour à la conversation</Trans>
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={downloadCsv}>
            <FileDown aria-hidden="true" />
            <Trans>Télécharger le CSV des sources</Trans>
          </Button>
          <Button onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            <Trans>Imprimer ou enregistrer en PDF</Trans>
          </Button>
        </div>
      </div>

      <article className="mx-auto max-w-[860px] bg-white px-10 py-10 text-[13px] leading-relaxed text-neutral-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <header className="border-b border-neutral-300 pb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-800">
            <Trans>Genomica · Rapport de conversation</Trans>
          </p>
          <h1 className="mt-2 text-xl font-semibold leading-snug">{conversation.title}</h1>
          <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-xs text-neutral-600 sm:grid-cols-3">
            <div><dt className="inline"><Trans>Édité le</Trans> </dt><dd className="inline">{dateTime(generatedAt.toISOString())}</dd></div>
            <div><dt className="inline"><Trans>Questions</Trans> : </dt><dd className="inline">{i18n.number(items.length)}</dd></div>
            <div><dt className="inline"><Trans>Fiches ClinVar citées</Trans> : </dt><dd className="inline">{i18n.number(sourceCount)}</dd></div>
            <div className="col-span-full">
              <dt className="inline"><Trans>Modèle de génération</Trans> : </dt>
              <dd className="inline font-mono">{models.length > 0 ? models.join(', ') : t`non renseigné`}</dd>
            </div>
          </dl>
        </header>

        {items.map(({ question, answer }, index) => (
          <section key={question.id} className="break-inside-avoid-page border-b border-neutral-200 py-6 last:border-b-0">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-neutral-500">
              <Trans>Question {index + 1}</Trans> · <time dateTime={question.createdAt}>{dateTime(question.createdAt)}</time>
            </h2>
            <p className="mt-1.5 whitespace-pre-line text-[14px] font-medium">{question.content}</p>

            {answer ? (
              <div className="mt-4 flex flex-col gap-3">
                <p className="text-xs font-medium text-neutral-600">
                  {i18n._(STATUS_LABELS[answer.status])}
                  {answer.model && <span className="font-normal"> · <Trans>modèle</Trans> <span className="font-mono">{answer.model}</span></span>}
                </p>
                <div className="[&_code]:bg-neutral-100 [&_p]:text-[13px]">
                  <AssistantMessageText content={answer.content} />
                </div>
                {answer.history.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-neutral-600">
                    {answer.history.map((line) => <li key={line}>{line}</li>)}
                  </ul>
                )}
                {answer.sources.length > 0 && <SourceTable sources={answer.sources} />}
              </div>
            ) : (
              <p className="mt-3 text-xs italic text-neutral-500"><Trans>Pas de réponse enregistrée pour cette question.</Trans></p>
            )}
          </section>
        ))}

        <footer className="mt-4 border-t border-neutral-300 pt-4 text-[11px] leading-relaxed text-neutral-600">
          {disclaimer && <p>{disclaimer}</p>}
          <p className="mt-1">
            {t`Sources : ClinVar et RefSeq (NCBI). Chaque lien ouvre la fiche exacte du variant ou du transcrit cité ; l’archive indique la version mensuelle de ClinVar utilisée.`}
          </p>
        </footer>
      </article>
    </div>
  )
}

function SourceTable({ sources }: { sources: AnswerSource[] }) {
  const { t } = useLingui()
  return (
    <table className="w-full border-collapse text-left text-xs">
      <caption className="sr-only">{t`Fiches ClinVar citées`}</caption>
      <thead>
        <tr className="border-b border-neutral-300 text-neutral-500">
          <th scope="col" className="py-1.5 pr-2 font-medium">#</th>
          <th scope="col" className="py-1.5 pr-2 font-medium"><Trans>Variant</Trans></th>
          <th scope="col" className="py-1.5 pr-2 font-medium"><Trans>Classification</Trans></th>
          <th scope="col" className="py-1.5 pr-2 font-medium"><Trans>Revue</Trans></th>
          <th scope="col" className="py-1.5 font-medium"><Trans>Fiches NCBI</Trans></th>
        </tr>
      </thead>
      <tbody>
        {sources.map((source) => {
          const clinvar = clinvarLink(source.clinvarUrl)
          const refseq = refseqLink(source.refseqUrl)
          const medgen = medgenLink(source.docId)
          return (
            <tr key={source.rank} className="break-inside-avoid border-b border-neutral-200 align-top">
              <td className="py-1.5 pr-2 tabular-nums">{source.rank}</td>
              <td className="py-1.5 pr-2 font-mono text-[11px]">
                <span className="font-semibold">{source.gene}</span> {source.variant}
                {source.protein && <span className="block text-neutral-500">{source.protein}</span>}
                {sourceKind(source.docId) === 'gene' && <span className="block text-neutral-500"><Trans>fiche du gène</Trans></span>}
                {medgen && <span className="block text-neutral-500"><Trans>fiche maladie</Trans></span>}
              </td>
              <td className="py-1.5 pr-2">
                {source.significanceFr ?? source.significance ?? '—'}
                {source.previousSignificanceFr && (
                  <span className="block text-neutral-500"><Trans>avant : {source.previousSignificanceFr}</Trans></span>
                )}
              </td>
              <td className="py-1.5 pr-2">
                {source.stars === null ? '—' : t`${source.stars}/4 étoiles`}
                {source.archive && <span className="block text-neutral-500"><Trans>archive {source.archive}</Trans></span>}
              </td>
              <td className="py-1.5 text-[11px]">
                {clinvar && (
                  <a href={clinvar} className="block break-all text-teal-800 underline">
                    ClinVar {source.clinvarVariationId ? `VCV ${source.clinvarVariationId}` : ''} — {clinvar}
                  </a>
                )}
                {refseq && (
                  <a href={refseq} className="mt-0.5 block break-all text-teal-800 underline">
                    RefSeq {refseqAccession(refseq)} — {refseq}
                  </a>
                )}
                {medgen && (
                  <a href={medgen} className="block break-all text-teal-800 underline">
                    MedGen {source.docId.slice('medgen:'.length)} — {medgen}
                  </a>
                )}
                {!clinvar && !refseq && !medgen && '—'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
