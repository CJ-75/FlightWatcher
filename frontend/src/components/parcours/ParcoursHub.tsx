import { Link, useLocation } from 'react-router-dom'
import { useI18n } from '../../contexts/I18nContext'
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
  const { t } = useI18n()
  const segment = segmentFromPath(pathname)

  return (
    <div className="w-full">
      <header className="mb-5 lg:mb-7 lg:flex lg:items-end lg:justify-between lg:gap-8">
        <div className="min-w-0">
          <div className="mb-1.5">
            <FwKicker>{t('parcours.kicker')}</FwKicker>
          </div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-ink tracking-tight">
            {t('parcours.title')}
          </h2>
          <p className="app-subtitle mt-1.5 max-w-xl lg:max-w-2xl lg:text-[15px]">
            {t('parcours.subtitle')}
          </p>
        </div>
      </header>

      <div
        role="tablist"
        aria-label={t('parcours.segment.aria')}
        className="mb-5 lg:mb-7 flex w-full items-stretch gap-1 rounded-2xl border border-[#F0D8C8] bg-[#FFF3EC] p-1 lg:gap-8 lg:rounded-none lg:border-0 lg:border-b lg:border-[#F0D8C8]/70 lg:bg-transparent lg:p-0"
      >
        {(
          [
            { id: 'pop' as const, labelKey: 'parcours.segment.pops', to: '/pop' },
            {
              id: 'sejours' as const,
              labelKey: 'parcours.segment.sejours',
              to: '/sejours',
            },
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
              className={`relative flex-1 rounded-[14px] px-3 py-2.5 text-center text-sm font-bold tracking-tight no-underline transition-all duration-200 lg:flex-none lg:rounded-none lg:px-0 lg:pb-3.5 lg:pt-0 lg:text-left lg:text-[15px] ${
                on
                  ? 'bg-white text-ink shadow-[0_2px_10px_rgba(90,40,10,0.08)] ring-1 ring-[#FFD8C4]/80 lg:bg-transparent lg:shadow-none lg:ring-0'
                  : 'text-[#9A6B55] hover:text-ink lg:text-muted'
              }`}
            >
              {t(s.labelKey)}
              {on ? (
                <span className="absolute inset-x-0 -bottom-px hidden h-[2.5px] rounded-full bg-[#FF6B35] lg:block" />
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
