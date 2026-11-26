import { Trans, useLingui } from '@lingui/react/macro'
import { PhoneOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PanelId } from '@/shared/api/contracts'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'

type VoiceChatButtonProps = {
  onSubmit: (question: string, panel: PanelId | undefined) => void
  disabled?: boolean
}

export function VoiceChatButton({ onSubmit, disabled = false }: VoiceChatButtonProps) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const [transcript, setTranscript] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const submitted = useRef(false)
  const onTranscript = useCallback((value: string) => setTranscript(value), [])
  const { isListening, status, start, abort } = useSpeechRecognition(onTranscript)

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [open])

  useEffect(() => {
    if (!transcript || submitted.current || disabled) return
    submitted.current = true
    abort()
    setOpen(false)
    onSubmit(transcript, undefined)
  }, [abort, disabled, onSubmit, transcript])

  function openCall() {
    submitted.current = false
    setTranscript('')
    setOpen(true)
    start()
  }

  function closeCall() {
    abort()
    dialog.current?.close()
    setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={openCall}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40"
        aria-label={t`Ouvrir le chat vocal`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t`Chat vocal`}
      >
        <img
          src="/genomica-voice-logo.jpe"
          alt=""
          draggable={false}
          className="size-9 rounded-[12px] object-cover shadow-sm"
        />
      </button>

      {open && (
        <dialog
          ref={dialog}
          aria-labelledby="voice-chat-title"
          onCancel={closeCall}
          onClose={() => setOpen(false)}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeCall()
          }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-background p-0 text-foreground backdrop:bg-background/90"
        >
          <div className="flex h-full flex-col items-center justify-between gap-6 overflow-y-auto px-4 py-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <header className="w-full max-w-[680px] pt-2 text-center text-sm font-medium text-muted-foreground">
              <Trans>Chat vocal</Trans>
            </header>

            <section className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
              <div className={isListening ? 'rounded-[42px] ring-4 ring-primary/15' : ''}>
                <img
                  src="/genomica-voice-logo.jpe"
                  alt=""
                  className="size-32 rounded-[36px] object-cover shadow-lg sm:size-36"
                />
              </div>
              <div className="space-y-2">
                <h1 id="voice-chat-title" className="text-2xl font-semibold">
                  {isListening ? <Trans>Je t’écoute.</Trans> : <Trans>Chat vocal</Trans>}
                </h1>
                <p role="status" className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                  {status || t`Parlez maintenant. Votre question sera envoyée automatiquement.`}
                </p>
              </div>
            </section>

            <button
              type="button"
              onClick={closeCall}
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-destructive px-6 text-sm font-medium text-white transition-colors hover:bg-destructive/90"
            >
              <PhoneOff className="size-4" aria-hidden="true" />
              <Trans>Raccrocher</Trans>
            </button>
          </div>
        </dialog>
      )}
    </>
  )
}
