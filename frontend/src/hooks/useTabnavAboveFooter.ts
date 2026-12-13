import { useEffect } from 'react'

/** Gap between dock pill and SiteFooter when lifted (px). */
const FOOTER_GAP_PX = 12

/**
 * Mobile dock: when SiteFooter enters the viewport, lift .app-tabnav
 * so the pill sits above the footer with padding instead of overlapping it.
 */
export function useTabnavAboveFooter() {
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const nav = document.querySelector('.app-tabnav') as HTMLElement | null
    const footer = document.querySelector(
      '.wp-site-footer',
    ) as HTMLElement | null
    if (!nav || !footer) return

    let raf = 0
    const update = () => {
      raf = 0
      if (
        !mq.matches ||
        document.documentElement.classList.contains('fw-overlay-open')
      ) {
        nav.style.removeProperty('bottom')
        return
      }
      const rect = footer.getBoundingClientRect()
      const visible = Math.max(
        0,
        Math.min(rect.height, window.innerHeight - rect.top),
      )
      if (visible > 0.5) {
        nav.style.bottom = `${Math.round(visible + FOOTER_GAP_PX)}px`
      } else {
        nav.style.removeProperty('bottom')
      }
    }
    const onScrollOrResize = () => {
      if (raf) return
      raf = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScrollOrResize, { passive: true })
    window.addEventListener('resize', onScrollOrResize)
    mq.addEventListener('change', onScrollOrResize)
    return () => {
      window.removeEventListener('scroll', onScrollOrResize)
      window.removeEventListener('resize', onScrollOrResize)
      mq.removeEventListener('change', onScrollOrResize)
      if (raf) cancelAnimationFrame(raf)
      nav.style.removeProperty('bottom')
    }
  }, [])
}
