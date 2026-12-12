import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '@/shared/api/contracts'
import { TooltipProvider } from '@/shared/components/ui/tooltip'
import { Thread } from './Thread'

i18n.loadAndActivate({ locale: 'fr', messages: {} })

const at = '2026-12-12T10:00:00Z'
const answer = (id: string): ChatMessage => ({
  id,
  role: 'assistant',
  content: 'Réponse',
  createdAt: at,
  status: 'answered',
  scopeReason: null,
  history: [],
  sources: [],
  disclaimer: 'Information, pas un avis médical.',
  model: 'openai/gpt-oss-120b',
})
const twoExchanges: ChatMessage[] = [
  { id: 'q1', role: 'user', content: 'Première', createdAt: at },
  answer('a1'),
  { id: 'q2', role: 'user', content: 'Deuxième', createdAt: at },
  answer('a2'),
]

function render(props: Parameters<typeof Thread>[0]) {
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <TooltipProvider>
        <Thread {...props} />
      </TooltipProvider>
    </I18nProvider>,
  )
}

describe('Thread', () => {
  it('shows three animated dots, with a text for screen readers, while waiting', () => {
    const markup = render({ messages: [], pending: 'BRCA2 c.5946del ?' })
    expect(markup.match(/animate-bounce/g)).toHaveLength(3)
    expect(markup).toContain('role="status"')
    expect(markup).toContain('aria-label="Genomica recherche la réponse…"')
  })

  it('offers copy, edit and rewind, but no rewind on the last question', () => {
    const markup = render({ messages: twoExchanges, onEdit: () => {}, onRewind: () => {} })
    expect(markup.match(/aria-label="Copier"/g)).toHaveLength(2)
    expect(markup.match(/aria-label="Modifier"/g)).toHaveLength(2)
    expect(markup.match(/aria-label="Revenir à ce message"/g)).toHaveLength(1)
  })

  it('only offers copy where questions cannot be changed', () => {
    const markup = render({ messages: twoExchanges })
    expect(markup).toContain('aria-label="Copier"')
    expect(markup).not.toContain('aria-label="Modifier"')
    expect(markup).not.toContain('aria-label="Revenir à ce message"')
  })
})
