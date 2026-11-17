import { Trans, useLingui } from '@lingui/react/macro'
import { RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ApiErrorCode, AssistantMessage, ChatMessage } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { LogoMark } from '@/shared/components/brand/LogoMark'
import { AnswerBlock } from './AnswerBlock'

type ThreadProps = {
  messages: ChatMessage[]
  /** Question sent and not answered yet. */
  pending?: string
  /** Failed question and its error code, shown with a retry button. */
  failed?: { question: string; code: ApiErrorCode }
  onRetry?: () => void
}

/** Conversation thread: questions on the right, answers with their sources on the left. */
export function Thread({ messages, pending, failed, onRetry }: ThreadProps) {
  const { i18n } = useLingui()
  const end = useRef<HTMLDivElement>(null)
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null)
  const speechAvailable =
    typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

  // Keep the newest exchange in view whenever the thread grows.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length, pending, failed])

  useEffect(
    () => () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    },
    [],
  )

  function toggleSpeech(message: AssistantMessage) {
    if (!speechAvailable) return
    if (speakingMessageId === message.id) {
      window.speechSynthesis.cancel()
      setSpeakingMessageId(null)
      return
    }

    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(message.content)
    utterance.lang = i18n.locale.startsWith('en') ? 'en-US' : 'fr-FR'
    utterance.onend = () => setSpeakingMessageId(null)
    utterance.onerror = () => setSpeakingMessageId(null)
    setSpeakingMessageId(message.id)
    window.speechSynthesis.speak(utterance)
  }

  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col gap-5 px-4 pb-8 pt-16 sm:gap-6 sm:px-6 sm:pb-10">
      {messages.map((message) =>
        message.role === 'user' ? (
          <Question key={message.id} text={message.content} />
        ) : (
          <div key={message.id} className="flex min-w-0 items-start gap-3 sm:gap-3.5">
            <LogoMark size={28} className="mt-1" />
            <div className="min-w-0 flex-1 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-elevated backdrop-blur-sm sm:p-5">
              <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Genomica
              </p>
              <AnswerBlock
                message={message}
                speechAvailable={speechAvailable}
                speaking={speakingMessageId === message.id}
                onToggleSpeech={() => toggleSpeech(message)}
              />
            </div>
          </div>
        ),
      )}

      {pending && (
        <>
          <Question text={pending} />
          <Thinking />
        </>
      )}

      {failed && (
        <>
          <Question text={failed.question} />
          <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
            <LogoMark size={28} className="mt-1" />
            <div role="alert" className="flex min-w-0 flex-1 flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm text-destructive">
              <span className="min-w-0 flex-1">{i18n._(errorMessage(new ApiError(failed.code, 0)))}</span>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-destructive/30 px-3 font-medium hover:bg-destructive/10"
                >
                  <RotateCw className="size-3.5" aria-hidden="true" />
                  <Trans>Réessayer</Trans>
                </button>
              )}
            </div>
          </div>
        </>
      )}
      <div ref={end} />
    </div>
  )
}

function Question({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl border border-border/60 bg-muted/75 px-4 py-3.5 sm:px-5">
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          <Trans>Vous</Trans>
        </p>
        <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{text}</p>
      </div>
    </div>
  )
}

/**
 * Waiting state. The RAG answers in one block, so there is no real progress to show: a single
 * honest label rather than fake steps.
 */
function Thinking() {
  return (
    <div className="flex items-start gap-3.5" role="status">
      <LogoMark size={28} className="mt-1 animate-pulse" />
      <div className="min-w-0 flex-1 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-elevated backdrop-blur-sm sm:p-5">
        <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          Genomica
        </p>
        <span className="text-sm text-muted-foreground">
          <Trans>Recherche dans les fiches ClinVar…</Trans>
        </span>
      </div>
    </div>
  )
}
