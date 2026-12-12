import { useLingui } from '@lingui/react/macro'
import { useNavigate, useParams } from '@tanstack/react-router'
import { Check, Languages } from 'lucide-react'
import { setLocaleCookie, type Locale } from '@/shared/actions/cookies'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'

/** Each language is named in itself, so a reader who cannot read the current one still finds theirs. */
export const LANGUAGES: ReadonlyArray<{ code: Locale; name: string }> = [
  { code: 'fr', name: 'Français' },
  { code: 'en', name: 'English' },
]

/** Swaps the locale prefix of a path: `/fr/analytics` becomes `/en/analytics`. */
export function localizedPath(path: string, from: string, to: Locale): string {
  return path.replace(new RegExp(`^/${from}(/|$)`), `/${to}$1`)
}

export default function LanguageSwitcher() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { lang } = useParams({ strict: false })
  const current = (lang as Locale | undefined) ?? 'fr'

  async function choose(code: Locale) {
    if (!lang || code === current) return
    // The cookie keeps the choice for the next visit to a page without a locale prefix.
    await setLocaleCookie({ data: code })
    navigate({ to: localizedPath(window.location.pathname, lang, code) })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t`Changer de langue`}
        className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted data-[state=open]:bg-muted"
      >
        <Languages className="size-[18px]" aria-hidden="true" />
        <span className="uppercase">{current}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {LANGUAGES.map(({ code, name }) => (
          <DropdownMenuItem
            key={code}
            lang={code}
            onSelect={() => void choose(code)}
            aria-current={code === current ? 'true' : undefined}
            className="justify-between gap-6"
          >
            {name}
            {code === current && <Check className="size-4 text-primary" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
