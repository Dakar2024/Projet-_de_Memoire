import { createFileRoute, notFound } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { ConversationReport } from '@/features/assistant/components/ConversationReport'
import { conversationQuery } from '@/features/assistant/hooks'

/** Outside the assistant shell on purpose: no sidebar or scroll container to cut the printed pages. */
export const Route = createFileRoute('/$lang/_app/report/$conversationId')({
  loader: async ({ context, params }) => {
    const conversation = await context.queryClient.ensureQueryData(conversationQuery(params.conversationId))
    if (!conversation) throw notFound()
    return { title: conversation.title }
  },
  head: ({ loaderData }) => ({ meta: [{ title: `Rapport · ${loaderData?.title ?? 'Conversation'} · Genomica` }] }),
  component: ReportPage,
})

function ReportPage() {
  const { conversationId } = Route.useParams()
  const { data: conversation } = useSuspenseQuery(conversationQuery(conversationId))
  return conversation ? <ConversationReport conversation={conversation} /> : null
}
