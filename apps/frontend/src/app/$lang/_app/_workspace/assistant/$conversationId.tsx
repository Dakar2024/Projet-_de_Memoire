import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Trans } from '@lingui/react/macro'
import { FileText } from 'lucide-react'
import type { ApiErrorCode, PanelId } from '@/shared/api/contracts'
import { AssistantFooter } from '@/features/assistant/components/AssistantFooter'
import { Composer } from '@/features/assistant/components/Composer'
import { Thread } from '@/features/assistant/components/Thread'
import { conversationQuery, useAskQuestion } from '@/features/assistant/hooks'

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
  const { lang, conversationId } = Route.useParams()
  const { data: conversation } = useSuspenseQuery(conversationQuery(conversationId))
  const ask = useAskQuestion()
  const [failed, setFailed] = useState<{ question: string; panel?: PanelId; code: ApiErrorCode } | null>(null)

  async function send(question: string, panel: PanelId | undefined) {
    setFailed(null)
    const result = await ask.mutateAsync({ conversationId, question, panel }).catch(() => null)
    if (!result?.ok) setFailed({ question, panel, code: result?.code ?? 'internal' })
  }

  // Deleted from another tab while open: the loader's notFound covers the next visit.
  if (!conversation) return null

  const hasAnswer = conversation.messages.some((message) => message.role === 'assistant')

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
          messages={conversation.messages}
          pending={ask.isPending ? ask.variables?.question : undefined}
          failed={failed ?? undefined}
          onRetry={failed ? () => send(failed.question, failed.panel) : undefined}
        />
      </main>
      <div className="mx-auto w-full max-w-[880px] shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5">
        <Composer key={conversationId} onSubmit={send} disabled={ask.isPending} autoFocus />
        <AssistantFooter />
      </div>
    </>
  )
}
