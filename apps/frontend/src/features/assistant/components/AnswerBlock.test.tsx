import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { describe, expect, it } from 'vitest'
import type { AssistantMessage } from '@/shared/api/contracts'
import { AnswerBlock, AssistantMessageText } from './AnswerBlock'

i18n.loadAndActivate({ locale: 'fr', messages: {} })

const DISCLAIMER = 'Aide à la consultation de ClinVar.'
const SOURCE = {
  rank: 1, docId: 'clinvar:1', gene: 'BRCA2', variant: 'c.5946del', protein: null, significance: 'Pathogenic',
  significanceFr: 'pathogène', reviewStatus: null, stars: 3, clinvarVariationId: '1', clinvarUrl: null,
  refseqUrl: null, archive: '2026-12', previousSignificanceFr: null, previousUntil: null,
}
const message = (overrides: Partial<AssistantMessage>): AssistantMessage => ({
  id: 'a1',
  role: 'assistant',
  content: 'Texte',
  createdAt: '2026-12-12T10:00:00Z',
  status: 'answered',
  scopeReason: null,
  history: [],
  sources: [],
  disclaimer: DISCLAIMER,
  model: null,
  ...overrides,
})

function render(answer: AssistantMessage) {
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <AnswerBlock message={answer} speechAvailable={false} speaking={false} onToggleSpeech={() => {}} />
    </I18nProvider>,
  )
}

describe('AnswerBlock', () => {
  it('shows a greeting without notice nor ClinVar warning', () => {
    const markup = render(message({ status: 'conversational', content: 'Bonjour !', disclaimer: '' }))
    expect(markup).toContain('Bonjour !')
    expect(markup).not.toContain('Aucun résultat')
    expect(markup).not.toContain('hors du périmètre')
  })

  it('keeps the notice but drops the ClinVar warning when no record was found', () => {
    const markup = render(message({ status: 'not_in_sources' }))
    expect(markup).toContain('Aucun résultat dans les sources.')
    expect(markup).not.toContain('fiche')
    expect(markup).not.toContain(DISCLAIMER)
  })

  it('keeps the ClinVar warning under an answer that cites records', () => {
    expect(render(message({ sources: [SOURCE] }))).toContain(DISCLAIMER)
  })

  it.each(['not_in_sources', 'out_of_scope', 'conversational'] as const)(
    'never shows source cards on a %s answer',
    (status) => {
      const markup = render(message({ status, sources: [SOURCE] }))
      expect(markup).not.toContain('Sources citées')
      expect(markup).not.toContain('c.5946del')
      expect(markup).not.toContain(DISCLAIMER)
    },
  )
})

describe('AssistantMessageText', () => {
  it('formats simple markdown and renders HTML input as text', () => {
    const markup = renderToStaticMarkup(
      <AssistantMessageText content={'**Pathogène** `HBB c.20A>T` <script>alert(1)</script>\nDeuxième ligne'} />,
    )

    expect(markup).toContain('<strong>Pathogène</strong>')
    expect(markup).toContain('>HBB c.20A&gt;T</code>')
    expect(markup).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(markup).toContain('Deuxième ligne')
    expect(markup).not.toContain('<script>')
  })
})
