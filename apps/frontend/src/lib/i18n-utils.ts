import { useParams } from '@tanstack/react-router'

export const SUPPORTED_LOCALES = ['fr', 'en'] as const
export const DEFAULT_LOCALE = 'fr'

export type Locale = (typeof SUPPORTED_LOCALES)[number]

/** Locale carried by the first path segment, or null when the path has none. */
export function getLocaleFromPath(pathname: string): Locale | null {
  const firstSegment = pathname.split('/').filter(Boolean)[0]
  return SUPPORTED_LOCALES.includes(firstSegment as Locale) ? (firstSegment as Locale) : null
}

/** Server side: the locale saved in the `locale` cookie, otherwise the default one. */
export function detectPreferredLocale(request: Request): Locale {
  const localeCookie = (request.headers.get('cookie') || '')
    .split(';')
    .find((c) => c.trim().startsWith('locale='))
    ?.split('=')[1]
  return localeCookie && SUPPORTED_LOCALES.includes(localeCookie as Locale) ? (localeCookie as Locale) : DEFAULT_LOCALE
}

/** Locale of the current route (`/$lang/...`). */
export function useLocale(): Locale {
  const params = useParams({ strict: false })
  return (params.lang as Locale) || DEFAULT_LOCALE
}
