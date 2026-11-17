import { Trans, useLingui } from '@lingui/react/macro'
import { ArrowUp, Mic, MicOff } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { PanelId } from '@/shared/api/contracts'
import { PANEL_LABELS } from '@/features/landing/panels'
import { cn } from '@/lib/utils'
import { QUESTION_MAX } from '../schemas'

type SpeechRecognitionAlternativeLike = { transcript: string }
type SpeechRecognitionResultLike = ArrayLike<SpeechRecognitionAlternativeLike>
type SpeechRecognitionEventLike = Event & { results: ArrayLike<SpeechRecognitionResultLike> }
type SpeechRecognitionErrorLike = Event & { error: string }

type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike
type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

function abortVoiceRecognition(instance: SpeechRecognitionLike | null) {
  if (!instance) return
  instance.onresult = null
  instance.onerror = null
  instance.onend = null
  instance.abort()
}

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

export function Composer({ onSubmit, disabled = false, autoFocus = false, initialValue = '' }: ComposerProps) {
  const { t, i18n } = useLingui()
  const [value, setValue] = useState(initialValue)
  const [panel, setPanel] = useState<PanelId | undefined>(undefined)
  const [isListening, setIsListening] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const [voiceStatus, setVoiceStatus] = useState('')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const recognition = useRef<SpeechRecognitionLike | null>(null)

  // Grows with the text up to MAX_HEIGHT, then scrolls.
  useLayoutEffect(() => {
    const el = textarea.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden'
  }, [value])

  useEffect(() => () => abortVoiceRecognition(recognition.current), [])

  const question = value.trim()
  const tooLong = value.length > QUESTION_MAX
  const canSend = !disabled && question.length > 0 && !tooLong

  function toggleVoiceInput() {
    if (recognition.current) {
      recognition.current.stop()
      return
    }

    const speechWindow = window as SpeechRecognitionWindow
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setVoiceStatus(t`La dictée vocale n'est pas prise en charge par ce navigateur.`)
      return
    }

    const instance = new SpeechRecognition()
    instance.lang = i18n.locale.startsWith('en') ? 'en-US' : 'fr-FR'
    instance.interimResults = false
    instance.maxAlternatives = 1
    instance.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .filter(Boolean)
        .join(' ')
        .trim()

      if (transcript) {
        setValue((current) => [current.trim(), transcript].filter(Boolean).join(' '))
        setVoiceStatus('')
      }
    }
    instance.onerror = (event) => {
      const message =
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? t`Autorisez l'accès au microphone pour utiliser la dictée vocale.`
          : event.error === 'no-speech'
            ? t`Aucune parole détectée. Réessayez.`
            : t`La reconnaissance vocale est indisponible pour le moment.`
      setVoiceStatus(message)
      setIsListening(false)
      recognition.current = null
    }
    instance.onend = () => {
      setIsListening(false)
      recognition.current = null
    }

    recognition.current = instance
    setVoiceStatus(t`Écoute en cours…`)
    setIsListening(true)
    try {
      instance.start()
    } catch {
      recognition.current = null
      setIsListening(false)
      setVoiceStatus(t`Impossible de démarrer la dictée vocale. Vérifiez les autorisations du microphone.`)
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!canSend) return
    abortVoiceRecognition(recognition.current)
    recognition.current = null
    setIsListening(false)
    setVoiceStatus('')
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
      <div className="flex items-end gap-2 rounded-[20px] bg-transparent px-2 py-1 sm:gap-3 sm:px-3">
        <textarea
          id="question"
          ref={textarea}
          rows={1}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onKeyDown={onKeyDown}
          placeholder={t`Posez votre question sur un variant`}
          aria-describedby={voiceStatus ? 'question-hint voice-status' : 'question-hint'}
          aria-invalid={tooLong || undefined}
          className="min-h-11 max-h-60 min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-1 py-2 text-[15px] leading-relaxed outline-none placeholder:text-faint"
        />
        <div className="flex shrink-0 items-center gap-1">
          {value.length > QUESTION_MAX * 0.8 ? (
            <p id="question-hint" className={cn('mr-1 text-xs text-faint', tooLong && 'text-destructive')}>
              {value.length} / {QUESTION_MAX}
            </p>
          ) : (
            <p
              id="question-hint"
              className={cn(
                'mr-1 min-w-0 max-w-[360px] text-right text-xs text-faint',
                isFocused ? 'inline' : 'hidden',
              )}
            >
              <Trans>Identifiant rs, notation HGVS ou phrase libre · Maj + Entrée pour aller à la ligne</Trans>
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
