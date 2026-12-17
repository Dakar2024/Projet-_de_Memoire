import { createFileRoute } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { panelsQuery } from '@/features/landing/server'
import { SiteHeader } from '@/features/landing/components/SiteHeader'
import { Hero } from '@/features/landing/components/Hero'
import { StatsBand } from '@/features/landing/components/StatsBand'
import { AnswerPreview } from '@/features/landing/components/AnswerPreview'
import { Features } from '@/features/landing/components/Features'
import { Method } from '@/features/landing/components/Method'
import { Panels } from '@/features/landing/components/Panels'
import { ReliabilityMetrics } from '@/features/landing/components/ReliabilityMetrics'
import { FinalCta, SiteFooter, Trust } from '@/features/landing/components/Trust'
import { FloatingDna } from '@/features/landing/components/DnaHelix'

export const Route = createFileRoute('/$lang/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(panelsQuery),
  component: LandingPage,
})

function LandingPage() {
  const { data } = useSuspenseQuery(panelsQuery)

  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteHeader />
      <main className="relative isolate overflow-x-clip">
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
          <FloatingDna size={20} style={{ top: '8%', left: 0, opacity: 0.12, animationDelay: '-1s' }} />
          <FloatingDna size={24} style={{ top: '18%', right: 0, opacity: 0.12, animationDelay: '-4s' }} />
          <FloatingDna size={18} style={{ top: '30%', left: 0, opacity: 0.12, animationDelay: '-6s' }} />
          <FloatingDna size={24} style={{ top: '42%', right: 0, opacity: 0.12, animationDelay: '-2s' }} />
          <FloatingDna size={20} style={{ top: '54%', left: 0, opacity: 0.12, animationDelay: '-5s' }} />
          <FloatingDna size={26} style={{ top: '66%', right: 0, opacity: 0.12, animationDelay: '-3s' }} />
          <FloatingDna size={18} style={{ top: '78%', left: 0, opacity: 0.12, animationDelay: '-7s' }} />
          <FloatingDna size={22} style={{ top: '90%', right: 0, opacity: 0.12, animationDelay: '-1.5s' }} />
        </div>
        <div className="relative z-[1]">
          <Hero />
          <StatsBand data={data} />
          <AnswerPreview archive={data.archive} />
          <Features />
          <Method />
          <Panels data={data} />
          <ReliabilityMetrics />
          <Trust />
          <FinalCta />
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
