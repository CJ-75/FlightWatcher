import React, { useEffect } from 'react'
import {
  loadOnboardingPrefs,
  saveOnboardingPrefs,
} from '@waypop/shared'
import { getApiClient } from '../../utils/apiClient'
import {
  detectMobileStore,
  isMobileWebBrowser,
  storeCtaLabel,
  storeUrlFor,
  type MobileStoreKind,
} from '../../utils/mobileStore'
import { BrandMark } from '../BrandMark'
import './AppPromoCard.css'

type Variant = 'invite' | 'onboarding'

type Props = {
  /** Deep link path without scheme (invite). Ignored for onboarding store-only. */
  deepLinkPath?: string
  /** Compact variant under invite CTA */
  compact?: boolean
  /**
   * `invite` — try open app then store fallback (existing).
   * `onboarding` — store download card for mobile browser only.
   */
  variant?: Variant
  /** Force store (tests); default = detect from UA */
  store?: MobileStoreKind
  /** When false, show even on desktop (default: mobile-only for onboarding) */
  mobileOnly?: boolean
  surface?: string
}

/** Official FR store badges (Apple / Google marketing assets). */
const STORE_BADGE: Record<
  Exclude<MobileStoreKind, null>,
  { src: string; alt: string; height: number }
> = {
  ios: {
    src: '/badges/app-store-fr.svg',
    alt: 'Télécharger dans l’App Store',
    height: 40,
  },
  android: {
    src: '/badges/google-play-fr.png',
    alt: 'Disponible sur Google Play',
    height: 58,
  },
}

function AppIcon() {
  return (
    <div className="fw-app-promo-icon" aria-hidden>
      <BrandMark size={48} variant="app" className="fw-app-promo-icon-img" />
    </div>
  )
}

export function AppPromoCard({
  deepLinkPath = '',
  compact,
  variant = 'invite',
  store: storeProp,
  mobileOnly,
  surface,
}: Props) {
  const [hidden, setHidden] = React.useState(true)
  const store = storeProp ?? detectMobileStore()
  const onlyMobile = mobileOnly ?? variant === 'onboarding'
  const trackSurface =
    surface || (variant === 'onboarding' ? 'onboarding' : 'invite_landing')

  useEffect(() => {
    if (onlyMobile && !isMobileWebBrowser()) {
      setHidden(true)
      return
    }
    if (variant === 'onboarding' && !store) {
      setHidden(true)
      return
    }
    void loadOnboardingPrefs().then((p) => {
      setHidden(p.appPromoDismissed)
      if (!p.appPromoDismissed) {
        void getApiClient()
          .trackActivityEvent({
            domain: variant === 'onboarding' ? 'onboarding' : 'invite',
            event: 'app_promo_shown',
            surface: trackSurface,
            platform: 'web',
            meta: { variant, store: store || 'unknown' },
          })
          .catch(() => {})
      }
    })
  }, [onlyMobile, store, trackSurface, variant])

  if (hidden) return null
  if (onlyMobile && !isMobileWebBrowser()) return null
  if (variant === 'onboarding' && !store) return null

  const storeUrl = storeUrlFor(store)
  const appUrl = deepLinkPath
    ? `waypop://${deepLinkPath.replace(/^\//, '')}`
    : null

  const dismiss = () => {
    void saveOnboardingPrefs({ appPromoDismissed: true })
    setHidden(true)
    void getApiClient()
      .trackActivityEvent({
        domain: variant === 'onboarding' ? 'onboarding' : 'invite',
        event: 'app_promo_dismissed',
        surface: trackSurface,
        platform: 'web',
        meta: { variant, store: store || 'unknown' },
      })
      .catch(() => {})
  }

  const openStore = () => {
    void getApiClient()
      .trackActivityEvent({
        domain: variant === 'onboarding' ? 'onboarding' : 'invite',
        event: 'app_promo_clicked',
        surface: trackSurface,
        platform: 'web',
        meta: { variant, store: store || 'unknown', action: 'store' },
      })
      .catch(() => {})
    window.open(storeUrl, '_blank', 'noopener,noreferrer')
  }

  const openInvite = () => {
    void getApiClient()
      .trackActivityEvent({
        domain: 'invite',
        event: 'app_promo_clicked',
        surface: trackSurface,
        platform: 'web',
        meta: { variant, store: store || 'unknown', action: 'deeplink' },
      })
      .catch(() => {})
    if (appUrl) {
      window.location.href = appUrl
      setTimeout(() => {
        window.open(storeUrl, '_blank', 'noopener,noreferrer')
      }, 800)
    } else {
      openStore()
    }
  }

  if (variant === 'onboarding' && store) {
    const badge = STORE_BADGE[store]
    return (
      <aside
        className={`fw-app-promo fw-app-promo--onboarding${
          compact ? ' fw-app-promo--compact' : ''
        }`}
        data-store={store}
        aria-label="Télécharger l’app WayPop"
      >
        <button
          type="button"
          className="fw-app-promo-x"
          onClick={dismiss}
          aria-label="Masquer"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
            <path
              fill="currentColor"
              d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"
            />
          </svg>
        </button>

        <AppIcon />

        <div className="fw-app-promo-copy">
          <strong>WayPop</strong>
          <span>{store === 'ios' ? 'Sur l’App Store' : 'Sur Google Play'}</span>
        </div>

        <a
          className="fw-app-promo-badge-link"
          href={storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            void getApiClient()
              .trackActivityEvent({
                domain: 'onboarding',
                event: 'app_promo_clicked',
                surface: trackSurface,
                platform: 'web',
                meta: { variant, store, action: 'store_badge' },
              })
              .catch(() => {})
          }}
          aria-label={storeCtaLabel(store)}
        >
          <img
            className="fw-app-promo-store-badge"
            src={badge.src}
            alt={badge.alt}
            height={badge.height}
            width="auto"
            loading="lazy"
            decoding="async"
          />
        </a>
      </aside>
    )
  }

  return (
    <div className={`fw-app-promo${compact ? ' fw-app-promo--compact' : ''}`}>
      <div className="fw-app-promo-copy">
        <strong>Ouvre dans l’app</strong>
        <span>Plus simple pour rejoindre et suivre le voyage.</span>
      </div>
      <div className="fw-app-promo-actions">
        <button type="button" className="fw-app-promo-cta" onClick={openInvite}>
          Ouvrir
        </button>
        <button
          type="button"
          className="fw-app-promo-x"
          onClick={dismiss}
          aria-label="Masquer"
        >
          ×
        </button>
      </div>
    </div>
  )
}
