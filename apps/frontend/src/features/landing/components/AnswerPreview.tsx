import { Trans, useLingui } from '@lingui/react/macro'
import { Search } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { LogoMark } from '@/shared/components/brand/LogoMark'
import { SectionHeading } from './SectionHeading'

type Tone = 'p' | 'lb' | 'gene'

type PreviewSourceProps = {
  n: number
  header: string
  detail: string
  badge: string
  tone: Tone
  stars?: number
}

type Example = { question: string; answer: ReactNode; sources: PreviewSourceProps[] }

/**
 * Product preview: each example question replays a canned answer, so visitors see the product without an account.
 * Every figure below was read from the Gold RAG documents, archive 2026-12; refresh them if an archive changes them.
 */
export function AnswerPreview({ archive }: { archive: string }) {
  const { t } = useLingui()
  const [selected, setSelected] = useState(0)
  const pathogenic = t`Pathogène`

  const examples: Example[] = [
    {
      question: t`Le variant rs334 de HBB est-il pathogène ?`,
      answer: (
        <Trans>
          L'identifiant rs334 correspond à deux allèles distincts dans ClinVar. Le variant{' '}
          <span className="font-mono">HBB c.20A&gt;T (p.Glu7Val)</span>, responsable de l'hémoglobine S, est classé{' '}
          <strong className="text-sig-p-text">pathogène</strong> [1]. L'allèle{' '}
          <span className="font-mono">c.20A&gt;C (p.Glu7Ala)</span> est classé{' '}
          <strong className="text-sig-lb-text">probablement bénin</strong> [2].
        </Trans>
      ),
      sources: [
        { n: 1, header: 'ClinVar · VCV 15333', detail: 'HBB c.20A>T · p.Glu7Val', badge: pathogenic, tone: 'p', stars: 2 },
        { n: 2, header: 'ClinVar · VCV 15175', detail: 'HBB c.20A>C · p.Glu7Ala', badge: t`Probablement bénin`, tone: 'lb', stars: 1 },
      ],
    },
    {
      question: t`Classification de BRCA1 c.68_69del ?`,
      answer: (
        <Trans>
          Le variant <span className="font-mono">BRCA1 c.68_69del (p.Glu23fs)</span>, aussi noté rs80357914, est classé{' '}
          <strong className="text-sig-p-text">pathogène</strong> [1]. La classification a été revue par un panel d'experts
          (88 soumetteurs) ; dernière évaluation le 11 juin 2024.
        </Trans>
      ),
      sources: [
        { n: 1, header: 'ClinVar · VCV 17662', detail: 'BRCA1 c.68_69del · p.Glu23fs', badge: pathogenic, tone: 'p', stars: 3 },
      ],
    },
    {
      question: t`TP53 p.Arg175His a-t-il été reclassé ?`,
      answer: (
        <Trans>
          Aucune reclassification n'est enregistrée dans les archives suivies par Genomica. Le variant{' '}
          <span className="font-mono">TP53 c.524G&gt;A (p.Arg175His)</span> est classé{' '}
          <strong className="text-sig-p-text">pathogène</strong> par un panel d'experts [1] ; dernière évaluation le 6
          septembre 2024.
        </Trans>
      ),
      sources: [
        { n: 1, header: 'ClinVar · VCV 12374', detail: 'TP53 c.524G>A · p.Arg175His', badge: pathogenic, tone: 'p', stars: 3 },
      ],
    },
    {
      question: t`Maladies associées à PALB2 ?`,
      answer: (
        <Trans>
          La fiche du gène <span className="font-mono">PALB2</span> recense 82 maladies associées [1], dont le cancer du
          sein familial, la susceptibilité au cancer du sein et de l'ovaire (type 5), l'anémie de Fanconi du groupe N et la
          susceptibilité au cancer du pancréas (type 3).
        </Trans>
      ),
      sources: [{ n: 1, header: 'NCBI Gene · PALB2', detail: '16p12.2', badge: t`Fiche du gène`, tone: 'gene' }],
    },
    {
      question: t`Statut de revue de BRCA1 c.5123C>A ?`,
      answer: (
        <Trans>
          Le variant <span className="font-mono">BRCA1 c.5123C&gt;A (p.Ala1708Glu)</span> est revu par un panel d'experts,
          soit 3 étoiles sur 4, avec 41 soumetteurs [1]. Il est classé{' '}
          <strong className="text-sig-p-text">pathogène</strong> ; dernière évaluation le 10 août 2015.
        </Trans>
      ),
      sources: [
        { n: 1, header: 'ClinVar · VCV 55407', detail: 'BRCA1 c.5123C>A · p.Ala1708Glu', badge: pathogenic, tone: 'p', stars: 3 },
      ],
    },
  ]
  const example = examples[selected]
  // What the assistant understands, so visitors know they can paste their own notation.
  const notations = [
    { code: 'rs334', kind: t`identifiant rs` },
    { code: 'HBB c.20A>T', kind: t`HGVS codant` },
    { code: 'p.Glu7Val', kind: t`protéine` },
    { code: 'BRCA1', kind: t`gène` },
    { code: t`Quels variants…`, kind: t`question libre` },
  ]

  return (
    <section id="apercu" className="mx-auto flex max-w-[1240px] scroll-mt-28 flex-col items-center gap-10 px-6 pb-10 pt-18 sm:pt-28">
      <SectionHeading
        centered
        eyebrow={<Trans>Aperçu</Trans>}
        title={<Trans>Une question, une réponse, ses preuves.</Trans>}
        lead={<Trans>Choisissez une question ci-dessous : la réponse cite chaque fiche d'origine.</Trans>}
      />

      <div className="flex max-w-[920px] flex-wrap items-center justify-center gap-2">
        <span className="mr-1 text-[13px] text-muted-foreground">
          <Trans>Notations comprises :</Trans>
        </span>
        {notations.map((notation) => (
          <span
            key={notation.code}
            className="inline-flex flex-col items-center gap-0.5 rounded-xl border border-dashed border-border bg-card px-3 py-1.5"
          >
            <code className="font-mono text-[13px] font-medium">{notation.code}</code>
            <span className="text-[11px] text-faint">{notation.kind}</span>
          </span>
        ))}
      </div>

      <figure className="w-full max-w-[920px] overflow-hidden rounded-[18px] border border-border bg-card shadow-elevated">
        <div className="flex items-center gap-2 border-b border-border bg-muted px-4 py-3" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-3 font-mono text-xs text-faint">genomica · assistant</span>
        </div>
        {/* Keyed on the example so the typing and reveal animations replay on every choice. */}
        <div key={selected} className="flex flex-col gap-6 p-5 sm:p-8" aria-live="polite">
          <p className="self-end rounded-2xl bg-muted px-4 py-3 text-[15px]">
            <span className="typing font-mono" style={{ '--chars': example.question.length } as CSSProperties}>
              {example.question}
            </span>
          </p>
          <div className="flex items-start gap-3.5">
            <LogoMark size={32} className="reveal shrink-0 [animation-delay:3.4s]" />
            <div className="flex min-w-0 flex-col gap-4">
              <p className="reveal text-base leading-[1.65] [animation-delay:3.6s]">{example.answer}</p>
              <div className="reveal grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3 [animation-delay:4.2s]">
                {example.sources.map((source) => (
                  <PreviewSource key={source.n} {...source} />
                ))}
              </div>
              <figcaption className="reveal text-xs text-faint [animation-delay:4.8s]">
                <Trans>
                  Données de l'archive {archive} ; aide à la consultation, ne remplace pas l'interprétation clinique d'un
                  biologiste.
                </Trans>
              </figcaption>
            </div>
          </div>
        </div>
      </figure>

      <ul className="flex max-w-[920px] flex-wrap justify-center gap-2.5" aria-label={t`Exemples de questions`}>
        {examples.map((item, i) => (
          <li key={item.question}>
            <button
              type="button"
              aria-pressed={i === selected}
              onClick={() => setSelected(i)}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-sm transition-colors hover:border-primary hover:bg-primary/5 aria-pressed:border-[1.5px] aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:font-medium aria-pressed:text-primary aria-pressed:ring-[3px] aria-pressed:ring-primary/18"
            >
              <Search className="size-3.5 text-primary" aria-hidden="true" />
              {item.question}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const TONE_CLASS: Record<Tone, string> = {
  p: 'text-sig-p-text bg-sig-p/12',
  lb: 'text-sig-lb-text bg-sig-lb/15',
  gene: 'text-primary bg-primary/10',
}

function PreviewSource({ n, header, detail, badge, tone, stars }: PreviewSourceProps) {
  const { t } = useLingui()
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border p-3.5">
      <div className="flex justify-between gap-2 text-xs text-muted-foreground">
        <span>
          [{n}] {header}
        </span>
        {stars !== undefined && (
          <span className="text-primary">{stars === 1 ? t`1 étoile` : t`${stars} étoiles`}</span>
        )}
      </div>
      <span className="font-mono text-[13px]">{detail}</span>
      <span className={`self-start rounded-md px-2 py-1 text-xs font-medium ${TONE_CLASS[tone]}`}>{badge}</span>
    </div>
  )
}
