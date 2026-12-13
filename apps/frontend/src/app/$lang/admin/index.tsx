import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/$lang/admin/')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/$lang/admin/dashboard', params })
  },
})
