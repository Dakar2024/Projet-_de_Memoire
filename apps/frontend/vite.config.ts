import { defineConfig, loadEnv } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import viteTsConfigPaths from 'vite-tsconfig-paths'
import tailwindcss from '@tailwindcss/vite'
import { lingui } from '@lingui/vite-plugin'

// Grafana already listens on 3000; the backend builds e-mail links and checks Origin against this port.
const DEV_PORT = 3001
// Polling cadence: fast enough to feel instant, slow enough to keep the CPU quiet on a large tree.
const POLL_INTERVAL_MS = 300

/**
 * WSL2 delivers no file-change events for Windows drives (/mnt/*), so Vite would miss every edit there:
 * poll in that case only, as the Vite docs advise. WATCH_POLLING=true|false overrides the detection.
 */
function shouldPoll(env: Record<string, string>): boolean {
  if (env.WATCH_POLLING) return env.WATCH_POLLING === 'true'
  return Boolean(process.env.WSL_DISTRO_NAME) && process.cwd().startsWith('/mnt/')
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Same-origin API in development: the browser calls /api/*, Vite forwards to the Litestar backend,
  // so the httpOnly session cookie and CSRF rules behave as in production.
  const proxyConfig = env.API_PROXY_TARGET
    ? { '/api': { target: env.API_PROXY_TARGET, changeOrigin: true } }
    : undefined

  return {
    plugins: [
      devtools(),
      // NOTE: nitro() conflicts with a root-level server.ts (Nitro tries to import it).
      // We keep the custom Bun production server, so Nitro is not used.
      viteTsConfigPaths({
        projects: ['./tsconfig.json'],
      }),
      tailwindcss(),
      tanstackStart({
        router: {
          routesDirectory: 'app',
          routeFileIgnorePattern: '\\.ts$',
        },
      }),
      viteReact({
        babel: {
          plugins: ['@lingui/babel-plugin-lingui-macro'],
        },
      }),
      lingui(),
    ],
    server: {
      port: DEV_PORT,
      // Fail instead of sliding to another port: links and allowed origins would no longer match.
      strictPort: true,
      proxy: proxyConfig,
      watch: shouldPoll(env) ? { usePolling: true, interval: POLL_INTERVAL_MS } : undefined,
      // Compile the routes at startup rather than on the first visit: reading /mnt from WSL made that first page
      // take about 25 s (measured 07/12). Every route is used, so the whole app tree is warmed.
      warmup: {
        clientFiles: ['./src/router.tsx', './src/app/**/*.tsx'],
        ssrFiles: ['./src/router.tsx', './src/app/**/*.tsx'],
      },
    },
  }
})
