import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'

export const ACCENTS = ['helix', 'indigo', 'ocean', 'graphite'] as const
export type Accent = (typeof ACCENTS)[number]
export const DEFAULT_ACCENT: Accent = 'helix'

const ACCENT_COOKIE = 'accent'

function parseAccent(value: string | undefined): Accent {
  return ACCENTS.includes(value as Accent) ? (value as Accent) : DEFAULT_ACCENT
}

/** Read on the server so the first paint already has the right accent (no color flash). */
export const getAccentFn = createServerFn({ method: 'GET' }).handler(async () =>
  parseAccent(getCookie(ACCENT_COOKIE)),
)
