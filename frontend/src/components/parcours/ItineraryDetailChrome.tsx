import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ParcoursCoverImg } from './ParcoursCoverImg'

type Props = {
  heroUrl: string
  coverImage?: string | null
  citySlug?: string | null
  slug?: string | null
  title: string
  /** Promise / sous-titre sous le H1 */
  subtitle?: string | null
  metaChips?: string[]
  phaseLabel?: string
  dateLabel?: string | null
  authorName?: string | null
  authorVerified?: boolean
  onBack: () => void
  onShare?: () => void
  onLike?: () => void
  liked?: boolean
  children: ReactNode
  stickyLeft?: string
  stickyCta?: string
  onStickyCta?: () => void
  stickySecondary?: string
  onStickySecondary?: () => void
}

function ShareSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3v12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M8 7l4-4 4 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function HeartSvg({ filled }: { filled?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

const actionBtnClass =
  'inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-[#4A3428] shadow-sm hover:bg-white'

/** Chrome Path pour détail parcours — hero full-bleed + feuille + barre opaque. */
export function ItineraryDetailChrome({
  heroUrl,
  coverImage,
  citySlug,
  slug,
  title,
  subtitle,
  metaChips,
  phaseLabel = 'Parcours',
  dateLabel,
  authorName,
  authorVerified = false,
  onBack,
  onShare,
  onLike,
  liked,
  children,
  stickyLeft,
  stickyCta,
  onStickyCta,
  stickySecondary,
  onStickySecondary,
}: Props) {
  const chips = (metaChips || []).filter(Boolean)
  const stickyRef = useRef<HTMLDivElement>(null)
  const [stickyH, setStickyH] = useState(72)

  useEffect(() => {
    const el = stickyRef.current
    if (!el) return
    const sync = () => setStickyH(el.getBoundingClientRect().height)
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [stickyCta, stickySecondary])

  return (
    <div
      className="relative w-full min-h-screen bg-[#F7F4EF]"
      style={{ paddingBottom: stickyCta ? stickyH + 16 : 32 }}
    >
      {/* Fixed header — three actions stay while page scrolls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 pt-[max(1rem,env(safe-area-inset-top,0px))]">
        <div className="pointer-events-auto mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour"
            className={actionBtnClass}
          >
            <span className="-ml-0.5 -mt-0.5 text-[28px] font-bold leading-none">
              ‹
            </span>
          </button>
          <div className="flex gap-2">
            {onShare ? (
              <button
                type="button"
                onClick={onShare}
                aria-label="Partager"
                className={actionBtnClass}
              >
                <ShareSvg />
              </button>
            ) : null}
            {onLike ? (
              <button
                type="button"
                onClick={onLike}
                aria-label={
                  liked ? 'Retirer des favoris' : 'Ajouter aux favoris'
                }
                className={`${actionBtnClass} ${
                  liked
                    ? 'text-[color:var(--fw-accent,#ff6b35)]'
                    : 'text-[#4A3428]'
                }`}
              >
                <HeartSvg filled={liked} />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <section className="relative isolate min-h-[min(58vh,520px)] overflow-hidden">
        {coverImage || citySlug || slug ? (
          <ParcoursCoverImg
            coverImage={coverImage || heroUrl}
            citySlug={citySlug}
            slug={slug}
            width={1920}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <img
            src={heroUrl}
            alt=""
            aria-hidden
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />

        <div className="relative mx-auto flex min-h-[min(58vh,520px)] w-full max-w-6xl flex-col justify-end px-5 pb-16 pt-24 sm:px-8 sm:pb-14 lg:px-10 lg:pb-16">
          {/* Mobile: tag → Par Waypop → titre crème (jamais encre sur photo) */}
          <div
            className="flex w-full max-w-3xl flex-col items-start gap-2 [text-shadow:0_1px_2px_rgba(0,0,0,.55),0_2px_16px_rgba(0,0,0,.4)] sm:gap-3"
            style={{ color: '#FFF9F5' }}
          >
            <span className="inline-flex w-fit shrink-0 rounded-full bg-white/18 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFF9F5] backdrop-blur-md ring-1 ring-white/25">
              {phaseLabel}
            </span>
            {authorName ? (
              <p
                className="flex w-full items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: 'rgba(255,249,245,0.9)' }}
              >
                <span>Par {authorName}</span>
                {authorVerified ? (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 22 22"
                    aria-label="Certifié"
                    role="img"
                    className="shrink-0"
                  >
                    <title>Certifié</title>
                    <circle cx="11" cy="11" r="11" fill="#1D9BF0" />
                    <path
                      d="M9.6 14.85 6.4 11.65l1.2-1.2 2 2 4.8-4.8 1.2 1.2-6 6z"
                      fill="#fff"
                    />
                  </svg>
                ) : null}
              </p>
            ) : null}
            <h1
              className="w-full max-w-[95%] text-[1.85rem] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-5xl lg:text-6xl"
              style={{ color: '#FFF9F5' }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p
                className="w-full max-w-2xl text-[15px] font-medium leading-snug sm:text-base"
                style={{ color: 'rgba(255,249,245,0.92)' }}
              >
                {subtitle}
              </p>
            ) : null}
            {chips.length > 0 ? (
              <div
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium"
                style={{ color: 'rgba(255,249,245,0.9)' }}
              >
                {chips.map((c, i) => (
                  <span
                    key={`${c}-${i}`}
                    className="inline-flex items-center gap-2"
                  >
                    {i > 0 ? (
                      <span style={{ color: 'rgba(255,249,245,0.4)' }}>·</span>
                    ) : null}
                    <span>{c}</span>
                  </span>
                ))}
              </div>
            ) : null}
            {dateLabel ? (
              <p
                className="text-[15px] font-semibold"
                style={{ color: 'rgba(255,249,245,0.95)' }}
              >
                {dateLabel}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="relative z-[1] -mt-6 rounded-t-[32px] bg-white px-5 pb-8 pt-7 shadow-[0_-8px_40px_rgba(20,12,8,0.12)] sm:-mt-8 sm:px-8 lg:-mt-10 lg:rounded-t-[40px] lg:px-10 lg:pb-12 lg:pt-8">
        <div className="mx-auto w-full max-w-3xl lg:max-w-5xl">{children}</div>
      </div>

      {stickyCta ? (
        <div
          ref={stickyRef}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[#EDE8E1] bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
        >
          <div className="mx-auto flex max-w-3xl lg:max-w-5xl items-center gap-3">
            {stickySecondary && onStickySecondary ? (
              <button
                type="button"
                onClick={onStickySecondary}
                className="inline-flex min-w-0 flex-1 items-center justify-center rounded-full border border-[#1A120E]/20 bg-white px-4 py-3 text-sm font-bold text-[#1A120E] hover:bg-[#F7F4EF]"
              >
                {stickySecondary}
              </button>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#1A120E]">
                  {stickyLeft || ' '}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={onStickyCta}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1A120E] px-5 py-3 text-sm font-bold text-white hover:bg-black ${
                stickySecondary ? 'flex-1' : 'shrink-0'
              }`}
            >
              {/lancer/i.test(stickyCta || '') ? (
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden
                  className="block translate-x-[0.5px]"
                >
                  <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86a1 1 0 0 0-1.5.86z" />
                </svg>
              ) : null}
              {stickyCta}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
