import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Trans, useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import { FileText } from 'lucide-react'
import type { ApiErrorCode, PanelId } from '@/shared/api/contracts'
import { AssistantFooter } from '@/features/assistant/components/AssistantFooter'
import { Composer } from '@/features/assistant/components/Composer'
import { Thread } from '@/features/assistant/components/Thread'
import { conversationQuery, useAskQuestion, useRewindConversation } from '@/features/assistant/hooks'

export const Route = createFileRoute('/$lang/_app/_workspace/assistant/$conversationId')({
  loader: async ({ context, params }) => {
    const conversation = await context.queryClient.ensureQueryData(conversationQuery(params.conversationId))
    // Missing and foreign conversations look the same: the backend answers 404 for both.
    if (!conversation) throw notFound()
    return { title: conversation.title }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'Assistant'} · Genomica` }] }),
  component: ConversationPage,
})

function ConversationPage() {
  const { t } = useLingui()
  const { lang, conversationId } = Route.useParams()
  const { data: conversation } = useSuspenseQuery(conversationQuery(conversationId))
  const ask = useAskQuestion()
  const rewind = useRewindConversation(conversationId)
  const [failed, setFailed] = useState<{
    question: string
    panel?: PanelId
    replaceMessageId?: string
    code: ApiErrorCode
  } | null>(null)

  async function send(question: string, panel: PanelId | undefined, replaceMessageId?: string) {
    setFailed(null)
    const result = await ask.mutateAsync({ conversationId, question, panel, replaceMessageId }).catch(() => null)
    if (!result?.ok) setFailed({ question, panel, replaceMessageId, code: result?.code ?? 'internal' })
  }

  // Deleted from another tab while open: the loader's notFound covers the next visit.
  if (!conversation) return null

  const hasAnswer = conversation.messages.some((message) => message.role === 'assistant')
  // While an edit is sent or has failed, the thread already reads as it will once replaced.
  const replacing = ask.isPending ? ask.variables?.replaceMessageId : failed?.replaceMessageId
  const cut = replacing ? conversation.messages.findIndex((message) => message.id === replacing) : -1
  const messages = cut >= 0 ? conversation.messages.slice(0, cut) : conversation.messages

  return (
    <>
      {hasAnswer && (
        <Link
          to="/$lang/report/$conversationId"
          params={{ lang, conversationId }}
          className="absolute right-3.5 top-2 z-30 inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <FileText className="size-4" aria-hidden="true" />
          <Trans>Rapport (PDF, CSV)</Trans>
        </Link>
      )}
      <main className="min-h-0 flex-1 overflow-y-auto">
        <Thread
          messages={messages}
          pending={ask.isPending ? ask.variables?.question : undefined}
          failed={failed ?? undefined}
          onRetry={failed ? () => send(failed.question, failed.panel, failed.replaceMessageId) : undefined}
          onEdit={(messageId, question) => send(question, undefined, messageId)}
          onRewind={(messageId) => {
            setFailed(null)
            rewind.mutate(messageId, {
              onError: () => toast.error(t`Impossible de revenir à ce message. Réessayez.`),
            })
          }}
          busy={ask.isPending || rewind.isPending}
        />
      </main>
      <div className="mx-auto w-full max-w-[880px] shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5">
        <Composer key={conversationId} onSubmit={send} disabled={ask.isPending} autoFocus />
        <AssistantFooter />
      </div>
    </>
  )
}
