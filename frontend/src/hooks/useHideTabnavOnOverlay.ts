import { useEffect } from 'react'

/**
 * Hide mobile dock (.app-tabnav) whenever any contextual overlay is open
 * (dialogs, sheets, pickers, lightboxes — Vols / Séjour / Planner / …).
 *
 * MutationObserver + direct inline styles so the dock cannot stay clickable
 * even if CSS :has() / layer order fails.
 */
const OVERLAY_SELECTOR = [
  '.app-dialog-root',
  '[data-fw-overlay]',
  '[aria-modal="true"]',
  '.fw-auth-sheet-root',
  '[role="dialog"]',
  '[role="alertdialog"]',
].join(',')

const HIDDEN_PROPS: Array<[string, string]> = [
  ['display', 'none'],
  ['opacity', '0'],
  ['visibility', 'hidden'],
  ['pointer-events', 'none'],
  ['transform', 'translateY(140%)'],
  ['z-index', '0'],
]

function applyNavHidden(nav: HTMLElement, hidden: boolean) {
  if (hidden) {
    for (const [prop, value] of HIDDEN_PROPS) {
      nav.style.setProperty(prop, value, 'important')
    }
    nav.setAttribute('aria-hidden', 'true')
    nav.setAttribute('inert', '')
  } else {
    for (const [prop] of HIDDEN_PROPS) {
      nav.style.removeProperty(prop)
    }
    nav.removeAttribute('aria-hidden')
    nav.removeAttribute('inert')
  }
}

function syncOverlayClass() {
  const open = Boolean(document.querySelector(OVERLAY_SELECTOR))
  document.documentElement.classList.toggle('fw-overlay-open', open)
  if (open) {
    document.documentElement.setAttribute('data-fw-overlay-open', '1')
  } else {
    document.documentElement.removeAttribute('data-fw-overlay-open')
  }
  document.querySelectorAll('.app-tabnav').forEach((el) => {
    applyNavHidden(el as HTMLElement, open)
  })
}

export function useHideTabnavOnOverlay() {
  useEffect(() => {
    syncOverlayClass()
    let scheduled = 0
    const schedule = () => {
      if (scheduled) return
      scheduled = requestAnimationFrame(() => {
        scheduled = 0
        syncOverlayClass()
      })
    }
    const mo = new MutationObserver(schedule)
    mo.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'data-fw-overlay',
        'aria-modal',
        'class',
        'hidden',
        'style',
        'role',
      ],
    })
    window.addEventListener('fw:overlay-change', schedule)
    return () => {
      mo.disconnect()
      window.removeEventListener('fw:overlay-change', schedule)
      if (scheduled) cancelAnimationFrame(scheduled)
      document.documentElement.classList.remove('fw-overlay-open')
      document.documentElement.removeAttribute('data-fw-overlay-open')
      document.querySelectorAll('.app-tabnav').forEach((el) => {
        applyNavHidden(el as HTMLElement, false)
      })
    }
  }, [])
}
