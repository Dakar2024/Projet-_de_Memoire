import { describe, expect, it } from 'vitest'
import {
  cannedAnswer,
  conversationTitle,
  mockAsk,
  mockDeleteConversation,
  mockGetConversation,
  mockListConversations,
  mockRewind,
  mockSetPinned,
} from './assistant-store'

describe('cannedAnswer', () => {
  it('answers rs334 with both HBB alleles, in citation order', () => {
    const answer = cannedAnswer('Le variant rs334 de HBB est-il pathogène ?')
    expect(answer.status).toBe('answered')
    expect(answer.sources.map((s) => s.clinvarVariationId)).toEqual(['15333', '15175'])
    expect(answer.sources[0].stars).toBe(2)
  })

  it('routes counting questions out of scope before any variant rule', () => {
    const answer = cannedAnswer('Combien de variants pathogènes sur BRCA1 c.68_69del ?')
    expect(answer).toMatchObject({ status: 'out_of_scope', scopeReason: 'counting', sources: [] })
  })

  it('flags genes outside the 18-gene panel', () => {
    expect(cannedAnswer('CFTR F508del est-il pathogène ?').scopeReason).toBe('gene_out_of_panel')
  })

  it('falls back to the RAG "no document" answer', () => {
    expect(cannedAnswer('Bonjour')).toMatchObject({ status: 'not_in_sources', sources: [] })
  })
})

describe('conversationTitle', () => {
  it('keeps short questions and cuts long ones at 60 characters', () => {
    expect(conversationTitle('  rs334   HBB ? ')).toBe('rs334 HBB ?')
    const title = conversationTitle('a'.repeat(80))
    expect(title).toHaveLength(60)
    expect(title.endsWith('…')).toBe(true)
  })
})

describe('mock conversations', () => {
  it('creates, continues, isolates and deletes a conversation', () => {
    const first = mockAsk('owner', { question: 'rs334 ?' })
    if (!first.ok) throw new Error(first.code)
    const id = first.value.conversationId

    const next = mockAsk('owner', { conversationId: id, question: 'BRCA1 c.68_69del ?' })
    expect(next.ok && next.value.conversationId).toBe(id)

    const thread = mockGetConversation('owner', id)
    expect(thread.ok && thread.value.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant'])

    expect(mockGetConversation('intruder', id)).toEqual({ ok: false, code: 'not_found' })
    expect(mockAsk('intruder', { conversationId: id, question: 'x' })).toEqual({ ok: false, code: 'not_found' })

    expect(mockDeleteConversation('owner', id).ok).toBe(true)
    expect(mockListConversations('owner').map((c) => c.id)).not.toContain(id)
  })
})

describe('editing, rewinding and searching a thread', () => {
  function threeQuestions(owner: string) {
    const first = mockAsk(owner, { question: 'Première question' })
    if (!first.ok) throw new Error('mock refused the first question')
    const conversationId = first.value.conversationId
    mockAsk(owner, { conversationId, question: 'Deuxième question sur rs334' })
    mockAsk(owner, { conversationId, question: 'Troisième question' })
    const thread = mockGetConversation(owner, conversationId)
    if (!thread.ok) throw new Error('thread missing')
    return { conversationId, ids: thread.value.messages.map((m) => m.id) }
  }

  const questions = (owner: string, id: string) => {
    const thread = mockGetConversation(owner, id)
    return thread.ok ? thread.value.messages.filter((m) => m.role === 'user').map((m) => m.content) : []
  }

  it('replaces an edited question and everything after it', () => {
    const { conversationId, ids } = threeQuestions('editor')
    mockAsk('editor', { conversationId, question: 'Deuxième, corrigée', replaceMessageId: ids[2] })
    expect(questions('editor', conversationId)).toEqual(['Première question', 'Deuxième, corrigée'])
  })

  it('renames the conversation when its first question is edited', () => {
    const { conversationId, ids } = threeQuestions('renamer')
    mockAsk('renamer', { conversationId, question: 'Nouveau départ', replaceMessageId: ids[0] })
    const thread = mockGetConversation('renamer', conversationId)
    expect(thread.ok && thread.value.title).toBe('Nouveau départ')
  })

  it('keeps the rewound question and its answer only', () => {
    const { conversationId, ids } = threeQuestions('rewinder')
    expect(mockRewind('rewinder', conversationId, ids[2]).ok).toBe(true)
    const thread = mockGetConversation('rewinder', conversationId)
    expect(thread.ok && thread.value.messages.map((m) => m.id)).toEqual(ids.slice(0, 4))
    expect(mockRewind('rewinder', conversationId, ids[1]).ok).toBe(false)
    expect(mockRewind('stranger', conversationId, ids[0]).ok).toBe(false)
  })

  it('finds a conversation by a later question, whatever the case', () => {
    const { conversationId } = threeQuestions('searcher')
    expect(mockListConversations('searcher', 'RS334').map((c) => c.id)).toEqual([conversationId])
    expect(mockListConversations('searcher', 'absent')).toEqual([])
  })
})

describe('pinning', () => {
  it('lists pinned and unpinned conversations apart, and refuses a stranger', () => {
    const first = mockAsk('pinner', { question: 'À épingler' })
    const second = mockAsk('pinner', { question: 'Récente' })
    if (!first.ok || !second.ok) throw new Error('mock refused a question')
    expect(mockSetPinned('pinner', first.value.conversationId, true).ok).toBe(true)
    expect(mockListConversations('pinner', undefined, true).map((c) => c.id)).toEqual([first.value.conversationId])
    expect(mockListConversations('pinner', undefined, false).map((c) => c.id)).toEqual([second.value.conversationId])
    expect(mockSetPinned('stranger', first.value.conversationId, false).ok).toBe(false)
  })
})
