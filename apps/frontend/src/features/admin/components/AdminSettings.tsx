import { useEffect, useState, type FormEvent } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Trans, useLingui } from '@lingui/react/macro'
import { toast } from 'sonner'
import { Save, ShieldCheck } from 'lucide-react'
import type { AdminSettings, DomainAccounts } from '@/shared/api/contracts'
import { isPersonalDomain } from '@/features/auth/email'
import { Button } from '@/shared/components/ui/button'
import { ApiError, errorMessage } from '@/shared/api/errors'
import { AdminPageHeading, formatDateTime } from './AdminUi'
import { adminSettingsQuery, fetchDomainAccounts, useSaveAdminSettings } from '../hooks'
import { DomainClosingDialog } from './DomainClosingDialog'

export function AdminSettingsPage() {
  const { t, i18n } = useLingui()
  const { data } = useSuspenseQuery(adminSettingsQuery)
  const save = useSaveAdminSettings()
  const [registrationMode, setRegistrationMode] = useState<AdminSettings['registrationMode']>(data.registrationMode)
  const [domains, setDomains] = useState(data.allowedEmailDomains.join('\n'))
  const [dailyQuota, setDailyQuota] = useState(String(data.defaultDailyQuota))
  const [monthlyBudget, setMonthlyBudget] = useState(String(data.monthlyBudgetUsd))
  const [retention, setRetention] = useState(data.conversationRetentionDays === null ? '' : String(data.conversationRetentionDays))
  const [bannerMessage, setBannerMessage] = useState(data.bannerMessage)
  const [closedDomains, setClosedDomains] = useState<DomainAccounts[]>([])

  useEffect(() => {
    setRegistrationMode(data.registrationMode)
    setDomains(data.allowedEmailDomains.join('\n'))
    setDailyQuota(String(data.defaultDailyQuota))
    setMonthlyBudget(String(data.monthlyBudgetUsd))
    setRetention(data.conversationRetentionDays === null ? '' : String(data.conversationRetentionDays))
    setBannerMessage(data.bannerMessage)
  }, [data])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedQuota = Number(dailyQuota)
    const parsedBudget = Number(monthlyBudget)
    const parsedRetention = retention.trim() === '' ? null : Number(retention)
    if (!Number.isInteger(parsedQuota) || parsedQuota < 0 || parsedQuota > 100_000 ||
      !Number.isFinite(parsedBudget) || parsedBudget < 0 || parsedBudget > 1_000_000) {
      toast.error(t`Vérifiez le quota et le budget renseignés.`)
      return
    }
    if (parsedRetention !== null && (!Number.isInteger(parsedRetention) || parsedRetention < 1 || parsedRetention > 36_500)) {
      toast.error(t`La durée de conservation doit être un nombre de jours positif ou vide.`)
      return
    }
    const allowedEmailDomains = [...new Set(
      domains
        .split(/[\s,;]+/)
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean),
    )]
    if (allowedEmailDomains.length > 100) {
        toast.error(t`Le nombre de domaines autorisés ne peut pas dépasser 100.`)
        return
    }
    if (allowedEmailDomains.some((domain) => !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain))) {
      toast.error(t`Chaque domaine doit être un nom de domaine valide, par exemple chu-exemple.fr.`)
      return
    }

    const next: AdminSettings = {
      registrationMode,
      allowedEmailDomains,
      defaultDailyQuota: parsedQuota,
      monthlyBudgetUsd: parsedBudget,
      conversationRetentionDays: parsedRetention,
      bannerMessage: bannerMessage.trim(),
      updatedAt: data.updatedAt,
      updatedBy: data.updatedBy,
    }
    if (!window.confirm(t`Enregistrer ces paramètres de plateforme ? Les changements peuvent affecter les inscriptions et l’accès à l’assistant.`)) return
    // Personal mailbox domains taken off the list: their existing accounts need an explicit decision.
    const removedPersonal = data.allowedEmailDomains.filter(
      (domain) => !allowedEmailDomains.includes(domain) && isPersonalDomain(domain),
    )

    save.mutate(next, {
      onSuccess: async (result) => {
        if (!result.ok) {
          toast.error(i18n._(errorMessage(new ApiError(result.code, 400))))
          return
        }
        toast.success(t`Paramètres enregistrés.`)
        if (removedPersonal.length === 0) return
        try {
          const counts = await Promise.all(removedPersonal.map(fetchDomainAccounts))
          setClosedDomains(counts.filter((item) => item.active > 0))
        } catch {
          toast.error(t`Domaine retiré, mais le nombre de comptes concernés n’a pas pu être chargé.`)
        }
      },
      onError: () => toast.error(i18n._(errorMessage(null))),
    })
  }

  return (
    <div className="flex flex-col gap-6">
      {closedDomains.length > 0 && <DomainClosingDialog domains={closedDomains} onClose={() => setClosedDomains([])} />}
      <AdminPageHeading
        title={<Trans>Paramètres et sécurité</Trans>}
        description={<Trans>Configuration globale des inscriptions, des quotas et de la conservation des conversations.</Trans>}
      />
      <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <p><Trans>Les routes de cet espace sont réservées aux comptes administrateurs actifs. Les changements sont consignés dans le journal d’activité.</Trans></p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <section className="grid gap-5 rounded-2xl border border-border bg-card p-5 shadow-sm md:grid-cols-2">
          <div className="flex flex-col gap-1.5 text-sm font-medium">
            <label htmlFor="registration-mode"><Trans>Mode d’inscription</Trans></label>
            <select id="registration-mode" value={registrationMode} onChange={(event) => setRegistrationMode(event.target.value as AdminSettings['registrationMode'])} className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal">
              <option value="admin_review">{t`Validation par un administrateur`}</option>
              <option value="open_domains">{t`Ouvert aux domaines autorisés`}</option>
              <option value="invite_only">{t`Sur invitation uniquement`}</option>
            </select>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            <Trans>Domaines e-mail autorisés</Trans>
            <textarea
              value={domains}
              onChange={(event) => setDomains(event.target.value)}
              rows={3}
              placeholder="chu-exemple.fr&#10;laboratoire-exemple.org"
              className="rounded-lg border border-input bg-background px-3 py-2 font-normal"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            <Trans>Quota journalier par défaut</Trans>
            <input type="number" min={0} max={100_000} step={1} value={dailyQuota} onChange={(event) => setDailyQuota(event.target.value)} className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal" />
            <span className="text-xs font-normal text-muted-foreground"><Trans>Le quota personnalisé d’un compte peut remplacer cette valeur.</Trans></span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            <Trans>Budget mensuel de l’assistant (USD)</Trans>
            <input type="number" min={0} max={1_000_000} step="0.01" value={monthlyBudget} onChange={(event) => setMonthlyBudget(event.target.value)} className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            <Trans>Conservation des conversations (jours)</Trans>
            <input type="number" min={1} max={36_500} step={1} value={retention} onChange={(event) => setRetention(event.target.value)} placeholder={t`Sans limite automatique`} className="min-h-11 rounded-lg border border-input bg-background px-3 font-normal" />
            <span className="text-xs font-normal text-muted-foreground"><Trans>Laisser vide pour conserver jusqu’à suppression par l’utilisateur.</Trans></span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-2">
            <Trans>Bannière d’information</Trans>
            <textarea value={bannerMessage} onChange={(event) => setBannerMessage(event.target.value)} rows={3} maxLength={1000} className="rounded-lg border border-input bg-background px-3 py-2 font-normal" />
            <span className="text-xs font-normal text-muted-foreground"><Trans>Message facultatif visible dans l’application · 1 000 caractères maximum.</Trans></span>
          </label>
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {data.updatedAt ? <Trans>Dernière modification : {formatDateTime(data.updatedAt, i18n.locale)}</Trans> : <Trans>Paramètres jamais modifiés.</Trans>}
          </p>
          <Button type="submit" disabled={save.isPending}>
            <Save aria-hidden="true" />
            {save.isPending ? <Trans>Enregistrement…</Trans> : <Trans>Enregistrer les paramètres</Trans>}
          </Button>
        </div>
      </form>
    </div>
  )
}
