import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AssistantMessageText } from './AnswerBlock'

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
