import { useCallback, useRef, useState, type ReactNode } from 'react'

type Props = {
  count: number
  className?: string
  children: ReactNode
}

/** Horizontal snap slider for flight proposals (avoids vertical stacking). */
export function ProposalCarousel({ count, className, children }: Props) {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const [index, setIndex] = useState(0)

  const onScroll = useCallback(() => {
    const el = scrollerRef.current
    if (!el || count <= 1) return
    const slide = el.firstElementChild as HTMLElement | null
    const step = slide?.offsetWidth || el.clientWidth
    const gap = 16
    const next = Math.round(el.scrollLeft / Math.max(step + gap, 1))
    setIndex(Math.max(0, Math.min(count - 1, next)))
  }, [count])

  return (
    <div className={className}>
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-1 scrollbar-none"
      >
        {children}
      </div>
      {count > 1 ? (
        <div className="mt-3 flex items-center justify-center gap-1.5">
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? 'w-5 bg-[#FF6B35]' : 'w-1.5 bg-[#E5D9CF]'
              }`}
              aria-hidden
            />
          ))}
          <span className="sr-only">
            Proposition {index + 1} sur {count}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function ProposalCarouselSlide({ children }: { children: ReactNode }) {
  return (
    <div className="w-[min(100%,22rem)] shrink-0 snap-center snap-always sm:w-[min(92%,24rem)]">
      {children}
    </div>
  )
}
