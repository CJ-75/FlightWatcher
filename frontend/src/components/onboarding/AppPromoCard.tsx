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
  storeShortLabel,
  storeUrlFor,
  type MobileStoreKind,
} from '../../utils/mobileStore'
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

function AppMark({ store }: { store: MobileStoreKind }) {
  return (
    <div
      className="fw-app-promo-icon"
      data-store={store || undefined}
      aria-hidden
    >
      <span className="fw-app-promo-icon-mark">W</span>
      <span className="fw-app-promo-icon-store">
        {store === 'ios' ? (
          <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
            <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.22-2 1.09-3.15-1.05.04-2.31.7-3.06 1.58-.67.78-1.25 2.03-1.09 3.22 1.15.09 2.33-.66 3.06-1.65" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor">
            <path d="M8 5.14v13.72L19 12 8 5.14z" />
          </svg>
        )}
      </span>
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

  if (variant === 'onboarding') {
    const storeName = storeShortLabel(store)
    return (
      <aside
        className={`fw-app-promo fw-app-promo--onboarding${
          compact ? ' fw-app-promo--compact' : ''
        }`}
        data-store={store || undefined}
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

        <AppMark store={store} />

        <div className="fw-app-promo-copy">
          <p className="fw-app-promo-kicker">{storeName}</p>
          <strong>L’app WayPop, c’est mieux</strong>
          <span>Notifications, parcours et voyages — plus fluide sur mobile.</span>
        </div>

        <button
          type="button"
          className="fw-app-promo-cta"
          onClick={openStore}
          aria-label={storeCtaLabel(store)}
        >
          Obtenir
        </button>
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
