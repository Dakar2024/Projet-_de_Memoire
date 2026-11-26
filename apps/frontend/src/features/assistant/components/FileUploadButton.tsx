import { Trans, useLingui } from '@lingui/react/macro'
import { FileText, Plus, Trash2, X } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

export function FileUploadButton() {
  const { t } = useLingui()
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLDialogElement>(null)
  const [files, setFiles] = useState<File[]>([])

  function showPreview() {
    const dialog = preview.current
    if (dialog && !dialog.open) dialog.showModal()
  }

  function chooseFiles() {
    input.current?.click()
  }

  function handleSelection(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (selected.length === 0) return
    setFiles((current) => [...current, ...selected])
    showPreview()
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept=".vcf,.vcf.gz,.txt,.tsv,.csv,.pdf,.png,.jpg,.jpeg"
        className="sr-only"
        aria-label={t`Choisir des fichiers`}
        onChange={handleSelection}
      />
      <button
        type="button"
        onClick={files.length > 0 ? showPreview : chooseFiles}
        className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        aria-label={files.length > 0 ? t`Fichiers sélectionnés : ${files.length}` : t`Ajouter des fichiers`}
        title={t`Ajouter des fichiers`}
      >
        <Plus className="size-5" strokeWidth={2.25} aria-hidden="true" />
        {files.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
            {files.length}
          </span>
        )}
      </button>
      <dialog
        ref={preview}
        className="fixed inset-0 m-auto max-h-[min(85dvh,38rem)] w-[min(92vw,32rem)] overflow-hidden rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === event.currentTarget) preview.current?.close()
        }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border p-5">
          <div>
            <h2 className="font-semibold">
              <Trans>Aperçu des fichiers</Trans>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              <Trans>{files.length} fichier(s) sélectionné(s)</Trans>
            </p>
          </div>
          <button
            type="button"
            onClick={() => preview.current?.close()}
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t`Fermer`}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="max-h-[45dvh] space-y-3 overflow-y-auto p-5">
          {files.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <Trans>Aucun fichier sélectionné.</Trans>
            </p>
          ) : (
            <ul className="space-y-2">
              {files.map((file, index) => (
                <li key={`${file.name}-${file.lastModified}-${index}`} className="flex min-w-0 items-center gap-3 rounded-lg border border-border p-3">
                  <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label={t`Retirer ${file.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="rounded-lg bg-muted/70 p-3 text-xs leading-relaxed text-muted-foreground">
            <p>
              <Trans>
                Aperçu local uniquement : aucun fichier n’est envoyé, car le service d’envoi n’est pas encore disponible.
              </Trans>
            </p>
            <p className="mt-2">
              <Trans>Ne sélectionnez pas de document contenant des données permettant d’identifier un patient.</Trans>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-border p-4">
          <button
            type="button"
            onClick={chooseFiles}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Plus className="size-4" aria-hidden="true" />
            <Trans>Ajouter d’autres fichiers</Trans>
          </button>
          <button
            type="button"
            onClick={() => {
              setFiles([])
              preview.current?.close()
            }}
            className="inline-flex min-h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Trans>Terminé</Trans>
          </button>
        </div>
      </dialog>
    </>
  )
}
