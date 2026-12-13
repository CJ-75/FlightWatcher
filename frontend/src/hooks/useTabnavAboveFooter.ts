import { useEffect } from 'react'

/**
 * Mobile dock stays sticky to the bottom of the viewport.
 * (Previously lifted above SiteFooter on short screens — that pushed the
 * pill too high whenever the footer was in view.)
 */
export function useTabnavAboveFooter() {
  useEffect(() => {
    const nav = document.querySelector('.app-tabnav') as HTMLElement | null
    if (!nav) return
    nav.style.removeProperty('bottom')
  }, [])
}
