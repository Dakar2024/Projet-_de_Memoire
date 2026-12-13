import { useLingui } from '@lingui/react/macro'
import { useNavigate, useParams } from '@tanstack/react-router'
import { Languages } from 'lucide-react'
import { setLocaleCookie, type Locale } from '@/shared/actions/cookies'

/** The other language: one click on the switcher swaps French and English. */
export function otherLocale(current: Locale): Locale {
  return current === 'fr' ? 'en' : 'fr'
}

/** Swaps the locale prefix of a path: `/fr/analytics` becomes `/en/analytics`. */
export function localizedPath(path: string, from: string, to: Locale): string {
  return path.replace(new RegExp(`^/${from}(/|$)`), `/${to}$1`)
}

export default function LanguageSwitcher() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { lang } = useParams({ strict: false })
  const current = (lang as Locale | undefined) ?? 'fr'
  const next = otherLocale(current)
  const label = next === 'en' ? t`Passer en anglais` : t`Passer en français`

  async function toggle() {
    if (!lang) return
    // The cookie keeps the choice for the next visit to a page without a locale prefix.
    await setLocaleCookie({ data: next })
    navigate({ to: localizedPath(window.location.pathname, lang, next) })
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-label={label}
      title={label}
      className="inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Languages className="size-[18px]" aria-hidden="true" />
      <span lang={next} className="uppercase">{next}</span>
    </button>
  )
}
