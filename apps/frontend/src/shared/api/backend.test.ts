import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getRequestIP = vi.fn<(opts?: { xForwardedFor?: boolean }) => string | undefined>()

vi.mock('@tanstack/react-start/server', () => ({
  getRequestHeader: () => undefined,
  getRequestIP: (opts?: { xForwardedFor?: boolean }) => getRequestIP(opts),
  setResponseHeader: () => undefined,
}))

const { backendFetch } = await import('./backend')

function forwardedFor(): string | null {
  const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit
  return new Headers(init.headers).get('x-forwarded-for')
}

describe('backendFetch client address', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
    vi.stubEnv('API_INTERNAL_URL', 'http://api:8000')
    getRequestIP.mockImplementation((opts) => (opts?.xForwardedFor ? '198.51.100.7' : '172.18.0.5'))
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('forwards the visitor address taken from the proxy header behind nginx', async () => {
    vi.stubEnv('TRUST_PROXY', 'true')
    await backendFetch('/api/panels', { method: 'GET' })
    expect(forwardedFor()).toBe('198.51.100.7')
  })

  it('ignores a client-sent proxy header when no proxy is declared', async () => {
    await backendFetch('/api/panels', { method: 'GET' })
    expect(forwardedFor()).toBe('172.18.0.5')
  })
})
