import { Trans, useLingui } from '@lingui/react/macro'
import { Check, Copy, Pencil, RotateCw, Undo2, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ApiErrorCode, AssistantMessage, ChatMessage } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { LogoMark } from '@/shared/components/brand/LogoMark'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { QUESTION_MAX } from '../schemas'
import { AnswerBlock } from './AnswerBlock'

type ThreadProps = {
  messages: ChatMessage[]
  /** Question sent and not answered yet. */
  pending?: string
  /** Failed question and its error code, shown with a retry button. */
  failed?: { question: string; code: ApiErrorCode }
  onRetry?: () => void
  /** Sends the corrected text in place of this question; absent where questions cannot be edited. */
  onEdit?: (messageId: string, question: string) => void
  /** Deletes the exchanges after this question's answer. */
  onRewind?: (messageId: string) => void
  /** A send or a rewind is running: the question actions wait. */
  busy?: boolean
}

/** Conversation thread: questions on the right, answers with their sources on the left. */
export function Thread({ messages, pending, failed, onRetry, onEdit, onRewind, busy = false }: ThreadProps) {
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
      {messages.map((message, index) =>
        message.role === 'user' ? (
          <Question
            key={message.id}
            text={message.content}
            busy={busy}
            onEdit={onEdit && ((question) => onEdit(message.id, question))}
            // Nothing to go back from on the last exchange.
            onRewind={onRewind && index < messages.length - 2 ? () => onRewind(message.id) : undefined}
          />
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

type QuestionProps = {
  text: string
  busy?: boolean
  onEdit?: (question: string) => void
  onRewind?: () => void
}

/** A sent question; copy, edit and rewind appear under it on hover or keyboard focus (always shown on touch). */
function Question({ text, busy = false, onEdit, onRewind }: QuestionProps) {
  const { t } = useLingui()
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  if (editing && onEdit) {
    return (
      <QuestionEditor
        initial={text}
        onCancel={() => setEditing(false)}
        onSubmit={(question) => {
          setEditing(false)
          onEdit(question)
        }}
      />
    )
  }

  async function copy() {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  function rewind() {
    // The later exchanges are deleted for good: one confirmation guards against a stray click.
    if (onRewind && window.confirm(t`Revenir à ce message ? Les échanges qui suivent seront supprimés.`)) onRewind()
  }

  return (
    <div className="group flex flex-col items-end gap-1">
      <div className="max-w-[85%] rounded-2xl border border-border/60 bg-muted/75 px-4 py-3.5 sm:px-5">
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          <Trans>Vous</Trans>
        </p>
        <p className="whitespace-pre-line break-words text-[15px] leading-relaxed">{text}</p>
      </div>
      <div className="flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        <QuestionAction
          label={copied ? t`Copié` : t`Copier`}
          Icon={copied ? Check : Copy}
          onClick={copy}
        />
        {onEdit && <QuestionAction label={t`Modifier`} Icon={Pencil} onClick={() => setEditing(true)} disabled={busy} />}
        {onRewind && <QuestionAction label={t`Revenir à ce message`} Icon={Undo2} onClick={rewind} disabled={busy} />}
      </div>
    </div>
  )
}

function QuestionAction({
  label,
  Icon,
  onClick,
  disabled = false,
}: {
  label: string
  Icon: LucideIcon
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}

/** In-place correction of a question: Enter sends, Shift+Enter breaks the line, Escape cancels. */
function QuestionEditor({
  initial,
  onCancel,
  onSubmit,
}: {
  initial: string
  onCancel: () => void
  onSubmit: (question: string) => void
}) {
  const { t } = useLingui()
  const [value, setValue] = useState(initial)
  const question = value.trim()
  const canSend = question.length > 0 && value.length <= QUESTION_MAX && question !== initial.trim()

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') onCancel()
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      if (canSend) onSubmit(question)
    }
  }

  return (
    <div className="flex justify-end">
      <div className="flex w-full max-w-[85%] flex-col gap-2 rounded-2xl border border-primary/50 bg-muted/75 p-3 ring-4 ring-primary/10">
        <textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          autoFocus
          aria-label={t`Modifier la question`}
          aria-invalid={value.length > QUESTION_MAX || undefined}
          className="min-h-20 resize-y bg-transparent px-1 text-[15px] leading-relaxed outline-none"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-9 items-center rounded-full border border-border px-4 text-sm font-medium hover:bg-background"
          >
            <Trans>Annuler</Trans>
          </button>
          <button
            type="button"
            onClick={() => onSubmit(question)}
            disabled={!canSend}
            className="btn-brand inline-flex min-h-9 items-center rounded-full px-4 text-sm font-medium disabled:opacity-35"
          >
            <Trans>Envoyer</Trans>
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Waiting state: three pulsing dots while the RAG searches and writes. It answers in one block, so there is
 * no real progress to show; screen readers get the same information as text.
 */
export function Thinking() {
  const { t } = useLingui()
  return (
    <div className="flex items-start gap-3.5" role="status" aria-label={t`Genomica recherche la réponse…`}>
      <LogoMark size={28} className="mt-1" />
      <div className="flex min-h-11 items-center gap-1.5 rounded-2xl border border-border/70 bg-card/80 px-4 shadow-elevated backdrop-blur-sm">
        {[0, 160, 320].map((delay) => (
          <span
            key={delay}
            aria-hidden="true"
            style={{ animationDelay: `${delay}ms` }}
            className="size-2 animate-bounce rounded-full bg-muted-foreground/70 motion-reduce:animate-pulse"
          />
        ))}
      </div>
    </div>
  )
}
