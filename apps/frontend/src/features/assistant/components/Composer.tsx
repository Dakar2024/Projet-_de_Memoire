import { Trans, useLingui } from '@lingui/react/macro'
import { ArrowUp, Mic, MicOff } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { PanelId } from '@/shared/api/contracts'
import { FileUploadButton } from './FileUploadButton'
import { PANEL_LABELS } from '@/features/landing/panels'
import { cn } from '@/lib/utils'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import { QUESTION_MAX } from '../schemas'

/**
 * The panel filter needs the RAG `panels` parameter (MODELISATION_BACKEND.md § 4.2). Until the retriever
 * honours it, the selector stays hidden: showing it would promise a restriction that does not exist.
 */
const PANEL_FILTER = import.meta.env.VITE_ASSISTANT_PANEL_FILTER === 'true'
const MAX_HEIGHT = 240

type ComposerProps = {
  onSubmit: (question: string, panel: PanelId | undefined) => void
  disabled?: boolean
  autoFocus?: boolean
  /** Text put back in the field after a failed send, so the question is never lost. */
  initialValue?: string
}

export function Composer({
  onSubmit,
  disabled = false,
  autoFocus = false,
  initialValue = '',
}: ComposerProps) {
  const { t, i18n } = useLingui()
  const [value, setValue] = useState(initialValue)
  const [panel, setPanel] = useState<PanelId | undefined>(undefined)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const appendTranscript = useCallback(
    (transcript: string) => setValue((current) => [current.trim(), transcript].filter(Boolean).join(' ')),
    [],
  )
  const { isListening, status: voiceStatus, toggle: toggleVoiceInput, abort } =
    useSpeechRecognition(appendTranscript)

  // Grows with the text up to MAX_HEIGHT, then scrolls.
  useLayoutEffect(() => {
    const el = textarea.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden'
  }, [value])

  const question = value.trim()
  const tooLong = value.length > QUESTION_MAX
  const showCount = value.length > QUESTION_MAX * 0.8
  const canSend = !disabled && question.length > 0 && !tooLong

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!canSend) return
    abort()
    onSubmit(question, panel)
    setValue('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter breaks the line; never send while an IME is composing.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex w-full max-w-[880px] flex-col gap-2 rounded-[24px] border border-border bg-card/85 p-2 shadow-elevated backdrop-blur-xl transition-[border-color,box-shadow] focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10"
    >
      <label htmlFor="question" className="sr-only">
        <Trans>Votre question</Trans>
      </label>
      <div className="flex items-center gap-1 rounded-[20px] bg-transparent px-1 py-1 sm:gap-2 sm:px-2">
        <FileUploadButton />
        <textarea
          id="question"
          ref={textarea}
          rows={1}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t`Poser votre question à Genomica`}
          aria-describedby={
            [showCount && 'question-hint', voiceStatus && 'voice-status'].filter(Boolean).join(' ') || undefined
          }
          aria-invalid={tooLong || undefined}
          className="min-h-11 max-h-60 min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-1 py-2 text-[15px] leading-relaxed outline-none placeholder:text-faint"
        />
        <div className="flex shrink-0 items-center gap-1">
          {showCount && (
            <p id="question-hint" className={cn('mr-1 text-xs text-faint', tooLong && 'text-destructive')}>
              {value.length} / {QUESTION_MAX}
            </p>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={toggleVoiceInput}
            className={cn(
              'inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-40',
              isListening && 'bg-primary/10 text-primary',
            )}
            aria-label={isListening ? t`Arrêter la dictée vocale` : t`Dicter la question`}
            aria-pressed={isListening}
            title={isListening ? t`Arrêter la dictée vocale` : t`Dicter la question`}
          >
            {isListening ? <MicOff className="size-4" aria-hidden="true" /> : <Mic className="size-4" aria-hidden="true" />}
          </button>
          <button
            type="submit"
            disabled={!canSend}
            className="btn-brand inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-opacity hover:brightness-105 disabled:opacity-35"
            aria-label={t`Envoyer la question`}
          >
            <ArrowUp className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {PANEL_FILTER && (
        <div role="radiogroup" aria-label={t`Panel interrogé`} className="flex flex-wrap gap-1 px-2">
          {([undefined, 'brca', 'sickle'] as const).map((id) => (
            <button
              key={id ?? 'all'}
              type="button"
              role="radio"
              aria-checked={panel === id}
              onClick={() => setPanel(id)}
              className={cn(
                'min-h-8 rounded-full border px-3 text-xs transition-colors',
                panel === id
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:bg-muted',
              )}
            >
              {id ? i18n._(PANEL_LABELS[id]) : t`Tous les panels`}
            </button>
          ))}
        </div>
      )}
      {voiceStatus && (
        <p id="voice-status" role="status" className="px-2 text-xs text-muted-foreground">
          {voiceStatus}
        </p>
      )}
    </form>
  )
}
