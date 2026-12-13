import * as z from 'zod'

/** Same bounds as the RAG `QuestionIn` (1 to 1,000 characters), checked before any call. */
export const QUESTION_MAX = 1000

export const askQuestionSchema = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  question: z.string().trim().min(1).max(QUESTION_MAX),
  panel: z.enum(['brca', 'sickle']).optional(),
  lang: z.enum(['fr', 'en']).optional(),
  replaceMessageId: z.string().min(1).max(64).optional(),
})

export const conversationIdSchema = z.object({ id: z.string().min(1).max(64) })

/** Same bound as the backend `q` parameter. */
export const SEARCH_MAX = 120
export const listConversationsSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX).optional(),
  pinned: z.boolean().optional(),
})

export const pinConversationSchema = z.object({ id: z.string().min(1).max(64), pinned: z.boolean() })

export const rewindSchema = z.object({ id: z.string().min(1).max(64), messageId: z.string().min(1).max(64) })
