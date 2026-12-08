import { createFileRoute } from '@tanstack/react-router'
import { AdminSignIn } from '@/features/auth/components/AdminSignIn'

/** Admin entry point, apart from the user page; in production the proxy also limits it to the admin's network. */
export const Route = createFileRoute('/$lang/_auth/admin/sign-in')({
  head: () => ({ meta: [{ title: 'Administration · Genomica' }, { name: 'robots', content: 'noindex' }] }),
  component: AdminSignIn,
})
