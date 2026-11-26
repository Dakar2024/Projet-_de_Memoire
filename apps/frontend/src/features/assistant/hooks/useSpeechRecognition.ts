import { useLingui } from '@lingui/react/macro'
import { useCallback, useEffect, useRef, useState } from 'react'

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

function abortRecognition(instance: SpeechRecognitionLike | null) {
  if (!instance) return
  instance.onresult = null
  instance.onerror = null
  instance.onend = null
  instance.abort()
}

export function useSpeechRecognition(onTranscript: (transcript: string) => void) {
  const { t, i18n } = useLingui()
  const [isListening, setIsListening] = useState(false)
  const [status, setStatus] = useState('')
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  const transcriptHandler = useRef(onTranscript)
  transcriptHandler.current = onTranscript

  const start = useCallback(() => {
    if (recognition.current) return

    const speechWindow = window as SpeechRecognitionWindow
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setStatus(t`La dictée vocale n'est pas prise en charge par ce navigateur.`)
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
        setStatus('')
        transcriptHandler.current(transcript)
      }
    }
    instance.onerror = (event) => {
      const message =
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? t`Autorisez l'accès au microphone pour utiliser la dictée vocale.`
          : event.error === 'no-speech'
            ? t`Aucune parole détectée. Réessayez.`
            : t`La reconnaissance vocale est indisponible pour le moment.`
      setStatus(message)
      setIsListening(false)
      recognition.current = null
    }
    instance.onend = () => {
      setIsListening(false)
      recognition.current = null
    }

    recognition.current = instance
    setStatus(t`Écoute en cours…`)
    setIsListening(true)
    try {
      instance.start()
    } catch {
      recognition.current = null
      setIsListening(false)
      setStatus(t`Impossible de démarrer la dictée vocale. Vérifiez les autorisations du microphone.`)
    }
  }, [i18n.locale, t])

  const toggle = useCallback(() => {
    if (recognition.current) {
      recognition.current.stop()
      return
    }
    start()
  }, [start])

  const abort = useCallback(() => {
    abortRecognition(recognition.current)
    recognition.current = null
    setIsListening(false)
    setStatus('')
  }, [])

  useEffect(() => () => abortRecognition(recognition.current), [])

  return { isListening, status, start, toggle, abort }
}
