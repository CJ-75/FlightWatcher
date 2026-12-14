import { Link, useLocation } from 'react-router-dom'
import { DealsTab } from '../DealsTab'
import { FwKicker } from '../ui/FwKicker'
import { ParcoursCatalog } from './ParcoursCatalog'

type Segment = 'pop' | 'sejours'

/** /pop | /pop/:city → Pops ; /sejours → Séjours */
function segmentFromPath(pathname: string): Segment {
  const p = pathname.replace(/\/+$/, '') || '/'
  return p === '/sejours' || p === '/deals' ? 'sejours' : 'pop'
}

/**
 * Hub Explorer — tabs = vraies URLs (/pop | /sejours).
 */
export function ParcoursHub() {
  const { pathname } = useLocation()
  const segment = segmentFromPath(pathname)

  return (
    <div className="w-full">
      <header className="mb-5 lg:mb-7 lg:flex lg:items-end lg:justify-between lg:gap-8">
        <div className="min-w-0">
          <div className="mb-1.5">
            <FwKicker>Parcours</FwKicker>
          </div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink tracking-tight">
            Déjà pensé pour toi
          </h2>
          <p className="app-subtitle mt-1.5 max-w-xl lg:max-w-2xl lg:text-[15px]">
            Balades et idées de trip à explorer.
          </p>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Pops ou séjours"
        className="mb-5 lg:mb-7 flex w-full gap-5 lg:gap-8 border-b border-[#E8CDB8]/80"
      >
        {(
          [
            { id: 'pop' as const, label: 'Pops', to: '/pop' },
            { id: 'sejours' as const, label: 'Séjours', to: '/sejours' },
          ] as const
        ).map((s) => {
          const on = segment === s.id
          return (
            <Link
              key={s.id}
              to={s.to}
              role="tab"
              aria-selected={on}
              onClick={() => {
                if (on) window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              className={`relative pb-3 lg:pb-3.5 text-sm lg:text-[15px] font-bold tracking-tight no-underline transition-colors ${
                on ? 'text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              {s.label}
              {on ? (
                <span className="absolute inset-x-0 -bottom-px h-[2.5px] rounded-full bg-[#FF6B35]" />
              ) : null}
            </Link>
          )
        })}
      </div>

      <div
        className={segment === 'pop' ? 'block' : 'hidden'}
        aria-hidden={segment !== 'pop'}
      >
        <ParcoursCatalog active={segment === 'pop'} embedded />
      </div>
      <div
        className={segment === 'sejours' ? 'block' : 'hidden'}
        aria-hidden={segment !== 'sejours'}
      >
        <DealsTab embedded />
      </div>
    </div>
  )
}
