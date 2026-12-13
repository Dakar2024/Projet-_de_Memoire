import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Activity,
  Ambulance,
  Bandage,
  Beaker,
  Biohazard,
  Bone,
  Brain,
  BrainCircuit,
  BriefcaseMedical,
  ClipboardPlus,
  Dna,
  Droplet,
  Droplets,
  Ear,
  Eye,
  FileHeart,
  FlaskConical,
  FlaskRound,
  HeartHandshake,
  HeartPulse,
  Hospital,
  ImagePlus,
  Microscope,
  Pencil,
  Pill,
  PillBottle,
  Radiation,
  ScanEye,
  ScanHeart,
  Shapes,
  ShieldPlus,
  Shuffle,
  Stethoscope,
  Syringe,
  Tablets,
  TestTube,
  TestTubeDiagonal,
  TestTubes,
  Thermometer,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useQuery } from '@tanstack/react-query'
import { avatarQuery, useSaveAvatar, useUpdateProfile } from '@/features/auth/hooks'
import { PROFESSION_LABELS } from '@/features/auth/professions'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { PROFESSIONS, type Profession, type User } from '@/shared/api/contracts'
import { profileUpdateSchema } from '@/features/auth/schemas'
import { cn } from '@/lib/utils'

export type MedicalAvatar = {
  id: string
  Icon: LucideIcon
  label: ReturnType<typeof msg>
  bg: string
  fg: string
}

export const AVATARS: readonly MedicalAvatar[] = [
  // Ligne 1 (5)
  { id: 'stethoscope', Icon: Stethoscope, label: msg`Stéthoscope`, bg: '#4e6f63', fg: '#ffffff' },
  { id: 'dna', Icon: Dna, label: msg`Génétique ADN`, bg: '#cf5b57', fg: '#ffffff' },
  { id: 'microscope', Icon: Microscope, label: msg`Microscope`, bg: '#f1d4e5', fg: '#14161b' },
  { id: 'pill', Icon: Pill, label: msg`Médicament`, bg: '#df9d43', fg: '#14161b' },
  { id: 'thermometer', Icon: Thermometer, label: msg`Thermomètre`, bg: '#6e645b', fg: '#ffffff' },

  // Ligne 2 (8)
  { id: 'beaker', Icon: Beaker, label: msg`Bécher`, bg: '#6d626e', fg: '#ffffff' },
  { id: 'brain', Icon: Brain, label: msg`Neurologie`, bg: '#f0cdb8', fg: '#14161b' },
  { id: 'flask', Icon: FlaskConical, label: msg`Laboratoire`, bg: '#eccbe0', fg: '#14161b' },
  { id: 'heart-pulse', Icon: HeartPulse, label: msg`Cardiologie`, bg: '#6da2d8', fg: '#ffffff' },
  { id: 'hospital', Icon: Hospital, label: msg`Hôpital`, bg: '#d95858', fg: '#ffffff' },
  { id: 'syringe', Icon: Syringe, label: msg`Vaccination`, bg: '#db6e47', fg: '#ffffff' },
  { id: 'test-tube', Icon: TestTube, label: msg`Tube à essai`, bg: '#cedae8', fg: '#14161b' },
  { id: 'shield-plus', Icon: ShieldPlus, label: msg`Prévention`, bg: '#5a6e6a', fg: '#ffffff' },

  // Ligne 3 (9)
  { id: 'radiation', Icon: Radiation, label: msg`Radiologie`, bg: '#565c62', fg: '#ffffff' },
  { id: 'droplet', Icon: Droplet, label: msg`Hématologie`, bg: '#df5a53', fg: '#ffffff' },
  { id: 'activity', Icon: Activity, label: msg`Électrocardiogramme`, bg: '#7b73cc', fg: '#ffffff' },
  { id: 'briefcase-medical', Icon: BriefcaseMedical, label: msg`Trousse médicale`, bg: '#cb5d83', fg: '#ffffff' },
  { id: 'eye', Icon: Eye, label: msg`Ophtalmologie`, bg: '#bfd6ce', fg: '#14161b' },
  { id: 'brain-circuit', Icon: BrainCircuit, label: msg`Neurosciences`, bg: '#f2ccb8', fg: '#14161b' },
  { id: 'bone', Icon: Bone, label: msg`Orthopédie`, bg: '#bf5482', fg: '#ffffff' },
  { id: 'bandage', Icon: Bandage, label: msg`Soins infirmiers`, bg: '#dc7247', fg: '#ffffff' },
  { id: 'clipboard-plus', Icon: ClipboardPlus, label: msg`Dossier clinique`, bg: '#656c76', fg: '#ffffff' },

  // Ligne 4 (8)
  { id: 'ear', Icon: Ear, label: msg`Oto-rhino-laryngologie`, bg: '#6a6f75', fg: '#ffffff' },
  { id: 'file-heart', Icon: FileHeart, label: msg`Suivi patient`, bg: '#c05182', fg: '#ffffff' },
  { id: 'scan-heart', Icon: ScanHeart, label: msg`Imagerie cardiaque`, bg: '#4f8f79', fg: '#ffffff' },
  { id: 'test-tubes', Icon: TestTubes, label: msg`Biologie médicale`, bg: '#d5d2e4', fg: '#14161b' },
  { id: 'pill-bottle', Icon: PillBottle, label: msg`Pharmacie`, bg: '#c7d3e0', fg: '#14161b' },
  { id: 'tablets', Icon: Tablets, label: msg`Thérapeutique`, bg: '#7f72cb', fg: '#ffffff' },
  { id: 'biohazard', Icon: Biohazard, label: msg`Biosécurité`, bg: '#ebad47', fg: '#14161b' },
  { id: 'droplets', Icon: Droplets, label: msg`Biochimie`, bg: '#506460', fg: '#ffffff' },

  // Ligne 5 (5)
  { id: 'scan-eye', Icon: ScanEye, label: msg`Imagerie rétinienne`, bg: '#52657c', fg: '#ffffff' },
  { id: 'heart-handshake', Icon: HeartHandshake, label: msg`Accompagnement`, bg: '#b25479', fg: '#ffffff' },
  { id: 'ambulance', Icon: Ambulance, label: msg`Urgences`, bg: '#8373dc', fg: '#ffffff' },
  { id: 'test-tube-diagonal', Icon: TestTubeDiagonal, label: msg`Séquençage`, bg: '#5a8f7a', fg: '#ffffff' },
  { id: 'flask-round', Icon: FlaskRound, label: msg`Recherche clinique`, bg: '#8b5d47', fg: '#ffffff' },
] as const

const CLUSTER_ROW_SIZES = [5, 8, 9, 8, 5] as const

function clusterRows(items: readonly MedicalAvatar[]): MedicalAvatar[][] {
  const rows: MedicalAvatar[][] = []
  let offset = 0
  for (const size of CLUSTER_ROW_SIZES) {
    rows.push(items.slice(offset, offset + size))
    offset += size
  }
  if (offset < items.length) rows.push(items.slice(offset))
  return rows
}

const AVATAR_CLUSTER_ROWS = clusterRows(AVATARS)
const MAX_AVATAR_BYTES = 2 * 1024 * 1024
// Same formats as the backend accepts (features/auth/avatar.py); SVG is excluded, it can carry scripts.
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The picture lives on the server (visible to the admin, same on every device); the photo is re-encoded there. */
export function useUserAvatar() {
  const { i18n } = useLingui()
  const { data: avatar = null } = useQuery(avatarQuery)
  const save = useSaveAvatar()

  function saveAvatar(value: string | null) {
    save.mutate(value, {
      onSuccess: (result) => {
        if (!result.ok) toast.error(i18n._(errorMessage(new ApiError(result.code, 422))))
      },
      onError: () => toast.error(i18n._(errorMessage(null))),
    })
  }

  return { avatar, saveAvatar }
}

export function ProfileAvatar({ avatar, fallback, className }: { avatar: string | null; fallback: string; className?: string }) {
  const selected = AVATARS.find((item) => item.id === avatar)
  const Icon = selected?.Icon

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-border/70',
        !selected && 'bg-[#8a6a1c] text-white',
        className,
      )}
      style={selected ? { backgroundColor: selected.bg, color: selected.fg } : undefined}
      aria-hidden="true"
    >
      {avatar?.startsWith('data:image/') ? (
        <img src={avatar} alt="" className="size-full object-cover" />
      ) : Icon ? (
        <Icon className="size-1/2" />
      ) : (
        <span className="text-[11px] font-semibold">{fallback}</span>
      )}
    </span>
  )
}

type ProfileDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: User
  avatar: string | null
  onAvatarChange: (value: string | null) => void
}

export function ProfileDialog({ open, onOpenChange, user, avatar, onAvatarChange }: ProfileDialogProps) {
  const { t, i18n } = useLingui()
  const updateProfile = useUpdateProfile()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const menuContainerRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileInputId = useId()
  const [fullName, setFullName] = useState(user.fullName)
  const [profession, setProfession] = useState<Profession | ''>(user.profession ?? '')
  const [organization, setOrganization] = useState(user.organization ?? '')
  const [formError, setFormError] = useState<string | null>(null)
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false)
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    if (!open) {
      setPhotoMenuOpen(false)
      setAvatarPickerOpen(false)
      return
    }
    setFullName(user.fullName)
    setProfession(user.profession ?? '')
    setOrganization(user.organization ?? '')
    setFormError(null)
  }, [open, user.fullName, user.profession, user.organization])

  useEffect(() => {
    if (!photoMenuOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (!menuContainerRef.current?.contains(event.target as Node)) {
        setPhotoMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setPhotoMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [photoMenuOpen])

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error(t`Choisissez une photo JPEG, PNG ou WebP.`)
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error(t`L'image doit faire 2 Mo maximum.`)
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.startsWith('data:image/')) {
        toast.error(t`Impossible de lire cette image.`)
        return
      }
      onAvatarChange(reader.result)
    }
    reader.onerror = () => toast.error(t`Impossible de lire cette image.`)
    reader.readAsDataURL(file)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const parsed = profileUpdateSchema.safeParse({ fullName, profession: profession || undefined, organization })
    if (!parsed.success) {
      setFormError(t`Indiquez un nom de 1 à 255 caractères.`)
      return
    }
    updateProfile.mutate(parsed.data, {
      onSuccess: (result) => {
        if (!result.ok) {
          toast.error(i18n._(errorMessage(new ApiError(result.code, 400))))
          return
        }
        toast.success(t`Profil mis à jour.`)
        onOpenChange(false)
      },
      onError: () => toast.error(i18n._(errorMessage(null))),
    })
  }

  const fallback = (user.fullName.trim() || user.email).slice(0, 2).toUpperCase()

  return (
    <>
      <dialog
        ref={dialogRef}
        onClose={() => onOpenChange(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) onOpenChange(false)
        }}
        aria-labelledby="profile-dialog-title"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,500px)] overflow-y-auto rounded-3xl border border-border/80 bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <form onSubmit={onSubmit} className="flex flex-col gap-6 p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b border-border/70 pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary"><Trans>Paramètres</Trans></p>
              <h2 id="profile-dialog-title" className="mt-1 text-xl font-semibold tracking-tight">
                <Trans>Votre profil</Trans>
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={t`Fermer`}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <section className="flex items-center gap-4 rounded-2xl border border-border/80 bg-muted/30 p-4" aria-label={t`Photo de profil`}>
            <div ref={menuContainerRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setPhotoMenuOpen((current) => !current)}
                aria-haspopup="menu"
                aria-expanded={photoMenuOpen}
                aria-label={t`Modifier la photo de profil`}
                className="group relative inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                <ProfileAvatar avatar={avatar} fallback={fallback} className="size-16 text-lg shadow-sm" />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-90 transition-opacity group-hover:opacity-100"
                >
                  <Pencil className="size-5" />
                </span>
              </button>
              <input
                ref={fileInputRef}
                id={fileInputId}
                type="file"
                accept={PHOTO_TYPES.join(',')}
                onChange={handlePhotoChange}
                className="sr-only"
              />
              {photoMenuOpen && (
                <div
                  role="menu"
                  aria-label={t`Options de photo de profil`}
                  className="absolute left-0 top-[calc(100%+0.5rem)] z-30 min-w-52 rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPhotoMenuOpen(false)
                      fileInputRef.current?.click()
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    <ImagePlus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <Trans>Importer une photo</Trans>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPhotoMenuOpen(false)
                      setAvatarPickerOpen(true)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    <Shapes className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <Trans>Choisir un avatar</Trans>
                  </button>
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold"><Trans>Photo de profil</Trans></h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                <Trans>Cliquez sur l'avatar pour importer une photo ou choisir un avatar médical.</Trans>
              </p>
            </div>
          </section>

          <label className="flex flex-col gap-2 text-sm font-medium">
            <Trans>Nom</Trans>
            <input
              value={fullName}
              onChange={(event) => setFullName(event.currentTarget.value)}
              maxLength={255}
              autoComplete="name"
              className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-normal outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <label className="flex flex-col gap-2 text-sm font-medium">
            <Trans>Qu'est-ce qui vous décrit le mieux ?</Trans>
            <select
              value={profession}
              onChange={(event) => {
                const value = PROFESSIONS.find((item) => item === event.currentTarget.value)
                if (value) setProfession(value)
              }}
              className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm font-normal outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* Not chosen yet: the account was approved before the profile was filled in. */}
              {profession === '' && <option value="" disabled>{t`Choisir une fonction`}</option>}
              {PROFESSIONS.map((value) => (
                <option key={value} value={value}>{i18n._(PROFESSION_LABELS[value])}</option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2 text-sm font-medium">
            <Trans>Établissement</Trans>
            <input
              value={organization}
              onChange={(event) => setOrganization(event.currentTarget.value)}
              maxLength={255}
              autoComplete="organization"
              placeholder={t`Ex. CHU de Fann, laboratoire…`}
              className="h-11 rounded-xl border border-input bg-background px-3 text-sm font-normal outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

          <div className="flex justify-end gap-2 border-t border-border/70 pt-5">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-10 rounded-xl px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Trans>Annuler</Trans>
            </button>
            <button
              type="submit"
              disabled={updateProfile.isPending}
              className="min-h-10 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md hover:opacity-90 disabled:translate-y-0 disabled:opacity-60"
            >
              {updateProfile.isPending ? <Trans>Enregistrement…</Trans> : <Trans>Enregistrer</Trans>}
            </button>
          </div>
        </form>
      </dialog>

      <AvatarPickerDialog
        open={avatarPickerOpen}
        onOpenChange={setAvatarPickerOpen}
        currentAvatar={avatar}
        onSelect={(selectedId) => {
          onAvatarChange(selectedId)
          setAvatarPickerOpen(false)
        }}
      />
    </>
  )
}

type AvatarPickerDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentAvatar: string | null
  onSelect: (avatarId: string) => void
}

function AvatarPickerDialog({ open, onOpenChange, currentAvatar, onSelect }: AvatarPickerDialogProps) {
  const { i18n } = useLingui()
  const pickerRef = useRef<HTMLDialogElement>(null)
  const [draftAvatar, setDraftAvatar] = useState<string | null>(null)

  useEffect(() => {
    const dialog = pickerRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    if (!open) return
    const isMedicalAvatar = AVATARS.some((item) => item.id === currentAvatar)
    setDraftAvatar(isMedicalAvatar ? currentAvatar : null)
  }, [open, currentAvatar])

  function chooseRandomAvatar() {
    const choices = AVATARS.filter((item) => item.id !== draftAvatar)
    const choice = choices[Math.floor(Math.random() * choices.length)] ?? AVATARS[0]
    setDraftAvatar(choice.id)
  }

  return (
    <dialog
      ref={pickerRef}
      onClose={() => onOpenChange(false)}
      onClick={(event) => {
        if (event.target === pickerRef.current) onOpenChange(false)
      }}
      aria-labelledby="avatar-picker-title"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,540px)] overflow-y-auto rounded-3xl border border-border/80 bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col gap-6">
        <div>
          <h2 id="avatar-picker-title" className="text-lg font-semibold tracking-tight">
            <Trans>Choisir un avatar</Trans>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            <Trans>Utilisez l'un de ces éléments au lieu d'une photo.</Trans>
          </p>
        </div>

        <div className="flex flex-col items-center gap-2.5 py-2" role="radiogroup" aria-label={i18n._(msg`Avatars médicaux`)}>
          {AVATAR_CLUSTER_ROWS.map((row, rowIndex) => {
            const isEdgeRow = rowIndex === 0 || rowIndex === AVATAR_CLUSTER_ROWS.length - 1
            return (
              <div key={rowIndex} className="flex flex-wrap items-center justify-center gap-2.5">
                {row.map(({ id, Icon, label, bg, fg }) => {
                  const selected = draftAvatar === id
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={i18n._(label)}
                      title={i18n._(label)}
                      onClick={() => setDraftAvatar(id)}
                      style={{ backgroundColor: bg, color: fg }}
                      className={cn(
                        'inline-flex items-center justify-center rounded-full shadow-sm transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                        isEdgeRow ? 'size-9 sm:size-10' : 'size-10 sm:size-11',
                        selected && 'scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-card',
                      )}
                    >
                      <Icon className={cn(isEdgeRow ? 'size-4' : 'size-5')} aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={chooseRandomAvatar}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Shuffle className="size-4" aria-hidden="true" />
            <Trans>Choisir au hasard</Trans>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-10 rounded-xl border border-border bg-muted/50 px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Trans>Annuler</Trans>
            </button>
            <button
              type="button"
              disabled={!draftAvatar}
              onClick={() => {
                if (draftAvatar) onSelect(draftAvatar)
              }}
              className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trans>Enregistrer</Trans>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
