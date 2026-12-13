import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import type { AdminSettings } from '@/shared/api/contracts'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { adminAnalyticsQuery, adminSettingsQuery, useSaveAdminSettings } from '../hooks'
import { PageHeader, formatDateTime } from './AdminUi'

type Draft = {
  acceptsRequests: boolean
  dailyQuota: number
  monthlyBudget: string
  retention: string
}

// The slider of the mock-up stops at 200 questions a day; a larger saved value widens it.
const QUOTA_SLIDER_MAX = 200
const QUOTA_SLIDER_STEP = 5

function draftFrom(settings: AdminSettings): Draft {
  return {
    acceptsRequests: settings.registrationMode === 'admin_review',
    dailyQuota: settings.defaultDailyQuota,
    monthlyBudget: String(settings.monthlyBudgetUsd),
    retention: settings.conversationRetentionDays === null ? '' : String(settings.conversationRetentionDays),
  }
}

/**
 * Settings screen of the mock-up: one panel, a section per topic. Only real settings can change; the rules
 * fixed in the code (manual review, second factor, sign-in limits, session length) are shown locked.
 */
export function AdminSettingsPage() {
  const { t, i18n } = useLingui()
  const { data } = useSuspenseQuery(adminSettingsQuery)
  const topModel = useQuery(adminAnalyticsQuery(30)).data?.byModel[0]?.model
  const save = useSaveAdminSettings()
  const [draft, setDraft] = useState<Draft>(() => draftFrom(data))
  const [saved, setSaved] = useState(false)

  useEffect(() => setDraft(draftFrom(data)), [data])

  const initial = draftFrom(data)
  const dirty = (Object.keys(initial) as Array<keyof Draft>).some((key) => initial[key] !== draft[key])
  const update = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setSaved(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const budget = Number(draft.monthlyBudget)
    const retention = draft.retention.trim() === '' ? null : Number(draft.retention)
    if (!Number.isFinite(budget) || budget < 0 || budget > 1_000_000) {
      toast.error(t`Vérifiez le budget renseigné.`)
      return
    }
    if (retention !== null && (!Number.isInteger(retention) || retention < 1 || retention > 36_500)) {
      toast.error(t`La durée de conservation doit être un nombre de jours positif ou vide.`)
      return
    }
    // Closing requests is the one setting that locks people out: confirmed on its own.
    if (!draft.acceptsRequests && data.registrationMode !== 'invite_only' &&
      !window.confirm(t`Fermer les demandes de compte ? Plus personne ne pourra en déposer tant qu’elles restent fermées.`)) return

    save.mutate(
      {
        ...data,
        registrationMode: draft.acceptsRequests ? 'admin_review' : 'invite_only',
        defaultDailyQuota: draft.dailyQuota,
        monthlyBudgetUsd: budget,
        conversationRetentionDays: retention,
      },
      {
        onSuccess: (result) => {
          if (result.ok) setSaved(true)
          else toast.error(i18n._(errorMessage(new ApiError(result.code, 400))))
        },
        onError: () => toast.error(i18n._(errorMessage(null))),
      },
    )
  }

  return (
    <form onSubmit={submit} style={{ display: 'contents' }}>
      <PageHeader
        crumb={<Trans>Système / Paramètres</Trans>}
        title={<Trans>Paramètres</Trans>}
        sub={<Trans>Réglages de la plateforme. Chaque modification est inscrite au journal d’audit.</Trans>}
      />
      <div className="gx-settings">
        <Section id="h-acc" title={<Trans>Accès</Trans>} hint={<Trans>Qui peut utiliser Genomica et comment les comptes sont ouverts.</Trans>}>
          <SwitchRow
            label={<Trans>Validation manuelle de chaque compte</Trans>}
            hint={<Trans>Toujours active : toute adresse e-mail peut demander un compte, l’administrateur décide</Trans>}
            checked
            locked
          />
          <SwitchRow
            label={<Trans>Accepter de nouvelles demandes</Trans>}
            hint={<Trans>Désactivé, plus personne ne peut demander de compte</Trans>}
            checked={draft.acceptsRequests}
            onChange={(acceptsRequests) => update({ acceptsRequests })}
          />
        </Section>
        <Section id="h-sec" title={<Trans>Sécurité</Trans>} hint={<Trans>Protection des comptes et durée des sessions.</Trans>}>
          <SwitchRow label={<Trans>Double authentification de l’administrateur</Trans>} hint={<Trans>Toujours exigée : ne peut pas être désactivée</Trans>} checked locked />
          <SwitchRow label={<Trans>Blocage après échecs</Trans>} hint={<Trans>Connexion refusée 15 min après 10 mots de passe faux pour une même adresse</Trans>} checked locked />
          <ReadOnlyRow label={<Trans>Durée d’une session</Trans>} value={<Trans>24 heures · 8 heures pour l’administrateur</Trans>} />
        </Section>
        <Section id="h-ai" title={<Trans>Assistant</Trans>} hint={<Trans>Limites d’usage et comportement de l’assistant.</Trans>}>
          <QuotaSlider value={draft.dailyQuota} onChange={(dailyQuota) => update({ dailyQuota })} />
          <FieldRow label={<Trans>Budget mensuel (USD)</Trans>} hint={<Trans>Suivi sur la page Usage et coûts</Trans>}>
            {(id) => <input id={id} className="gx-input" type="number" min={0} max={1_000_000} step="0.01" value={draft.monthlyBudget} onChange={(event) => update({ monthlyBudget: event.target.value })} style={{ width: 140 }} />}
          </FieldRow>
          {topModel && <ReadOnlyRow label={<Trans>Modèle de réponse (30 j)</Trans>} value={<span style={{ fontFamily: "'Geist Mono Variable', monospace", fontSize: 12.5 }}>{topModel}</span>} />}
          <SwitchRow label={<Trans>Refus en l’absence de source</Trans>} hint={<Trans>L’assistant ne complète jamais un vide documentaire</Trans>} checked locked />
        </Section>
        <Section id="h-data" title={<Trans>Données</Trans>} hint={<Trans>Durée de conservation des conversations.</Trans>}>
          <FieldRow label={<Trans>Conservation (jours)</Trans>} hint={<Trans>Vide : conservées jusqu’à leur suppression par l’utilisateur</Trans>}>
            {(id) => <input id={id} className="gx-input" type="number" min={1} max={36_500} step={1} value={draft.retention} placeholder={t`Sans limite`} onChange={(event) => update({ retention: event.target.value })} style={{ width: 140 }} />}
          </FieldRow>
        </Section>
      </div>
      <p className="gx-foot">
        {data.updatedAt ? <Trans>Dernière modification : {formatDateTime(data.updatedAt, i18n.locale)}</Trans> : <Trans>Paramètres jamais modifiés.</Trans>}
      </p>
      {saved && !dirty && (
        <div role="status" style={{ alignSelf: 'flex-start', fontSize: 13, fontWeight: 500, background: 'var(--gx-green-soft)', color: 'var(--gx-green-text)', borderRadius: 10, padding: '8px 12px' }}>
          <Trans>Paramètres enregistrés et inscrits au journal d’audit.</Trans>
        </div>
      )}
      {dirty && (
        <div role="status" style={{ position: 'sticky', bottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', background: 'var(--gx-contrast)', color: 'var(--gx-on-contrast)', borderRadius: 12, padding: '10px 12px 10px 16px', boxShadow: '0 12px 32px var(--gx-shadow)' }}>
          <span style={{ fontSize: 13.5 }}><Trans>Modifications non enregistrées</Trans></span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setDraft(initial)} style={{ height: 34, padding: '0 12px', borderRadius: 9, border: '1px solid var(--gx-muted)', background: 'transparent', color: 'var(--gx-on-contrast)', fontSize: 13 }}>
              <Trans>Annuler</Trans>
            </button>
            <button type="submit" disabled={save.isPending} style={{ height: 34, padding: '0 14px', borderRadius: 9, border: 0, background: 'var(--gx-teal)', color: 'var(--gx-on-teal)', fontSize: 13, fontWeight: 600 }}>
              {save.isPending ? <Trans>Enregistrement…</Trans> : <Trans>Enregistrer</Trans>}
            </button>
          </span>
        </div>
      )}
    </form>
  )
}

function Section({ id, title, hint, children }: { id: string; title: ReactNode; hint: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 id={id} className="gx-h2">{title}</h2>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--gx-muted)' }}>{hint}</p>
      </div>
      <div className="gx-set">{children}</div>
    </section>
  )
}

function SwitchRow({ label, hint, checked, locked = false, onChange }: {
  label: ReactNode
  hint: ReactNode
  checked: boolean
  locked?: boolean
  onChange?: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span id={id} style={{ fontSize: 13.5, fontWeight: 500 }}>{label}</span>
        <span style={{ fontSize: 12.5, color: 'var(--gx-muted)' }}>{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-labelledby={id}
        aria-checked={checked}
        disabled={locked}
        onClick={() => onChange?.(!checked)}
        className="gx-switch"
        style={locked ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
      >
        <span />
      </button>
    </div>
  )
}

function ReadOnlyRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 13.5 }}>
      <span style={{ fontWeight: 500 }}>{label}</span>
      <span style={{ color: 'var(--gx-text)', textAlign: 'right' }}>{value}</span>
    </div>
  )
}

function QuotaSlider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const id = useId()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label htmlFor={id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 500 }}>
        <Trans>Questions par utilisateur et par jour</Trans>
        <span className="gx-num" style={{ color: 'var(--gx-teal)', fontWeight: 650 }}>{value}</span>
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={Math.max(QUOTA_SLIDER_MAX, value)}
        step={QUOTA_SLIDER_STEP}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ accentColor: 'var(--gx-teal)' }}
      />
      <span style={{ fontSize: 12.5, color: 'var(--gx-muted)' }}><Trans>Le quota personnalisé d’un compte remplace cette valeur.</Trans></span>
    </div>
  )
}

function FieldRow({ label, hint, children }: {
  label: ReactNode
  hint: ReactNode
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <label htmlFor={id} style={{ fontSize: 13.5, fontWeight: 500 }}>{label}</label>
        <span style={{ fontSize: 12.5, color: 'var(--gx-muted)' }}>{hint}</span>
      </span>
      {children(id)}
    </div>
  )
}
