import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { AskQuestionInput, Conversation } from '@/shared/api/contracts'
import { useLocale } from '@/lib/i18n-utils'
import {
  askQuestionFn,
  deleteConversationFn,
  getConversationFn,
  listConversationsFn,
  pinConversationFn,
  rewindConversationFn,
} from './server'

/** Unpinned conversations, newest first; the pinned ones have their own section. */
export const conversationsQuery = queryOptions({
  queryKey: ['assistant', 'conversations'],
  queryFn: () => listConversationsFn({ data: { pinned: false } }),
  staleTime: 30_000,
})

export const pinnedConversationsQuery = queryOptions({
  queryKey: [...conversationsQuery.queryKey, 'pinned'],
  queryFn: () => listConversationsFn({ data: { pinned: true } }),
  staleTime: 30_000,
})

/** Sidebar search; under the conversations key so asking, editing or deleting refreshes it too. */
export const conversationSearchQuery = (q: string) =>
  queryOptions({
    queryKey: [...conversationsQuery.queryKey, 'search', q],
    queryFn: () => listConversationsFn({ data: { q } }),
    staleTime: 30_000,
  })

export const conversationQuery = (id: string) =>
  queryOptions({
    queryKey: ['assistant', 'conversation', id],
    queryFn: () => getConversationFn({ data: { id } }),
    // A thread only changes when this user asks a question, and the mutation refreshes it.
    staleTime: Infinity,
  })

/**
 * Sends a question with the interface language. On success the thread and the sidebar are refetched before the mutation
 * settles, so the pending bubble is only removed once the stored answer is on screen.
 */
export function useAskQuestion() {
  const queryClient = useQueryClient()
  const lang = useLocale()
  return useMutation({
    mutationFn: (input: Omit<AskQuestionInput, 'lang'>) => askQuestionFn({ data: { ...input, lang } }),
    onSuccess: async (result) => {
      if (!result.ok) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationsQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: conversationQuery(result.value.conversationId).queryKey }),
      ])
    },
  })
}

export function useRewindConversation(conversationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (messageId: string) => rewindConversationFn({ data: { id: conversationId, messageId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: conversationQuery(conversationId).queryKey }),
  })
}

export function usePinConversation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; pinned: boolean }) => pinConversationFn({ data: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: conversationsQuery.queryKey }),
  })
}

export function useDeleteConversation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteConversationFn({ data: { id } }),
    onSuccess: (_, id) => {
      queryClient.setQueryData<Conversation | null>(conversationQuery(id).queryKey, null)
      return queryClient.invalidateQueries({ queryKey: conversationsQuery.queryKey })
    },
  })
}
