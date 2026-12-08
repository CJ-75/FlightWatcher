import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
} from 'react'
import type { AuthTrigger, PendingAction } from '@waypop/shared'
import { setPendingAction } from '@waypop/shared'
import { signInWithGoogle } from '../../lib/supabase'

type OpenOpts = {
  trigger: AuthTrigger
  inviteFirstName?: string | null
  pending?: PendingAction | null
  onAuthenticated?: () => void
}

type AuthSheetApi = {
  /** Web: starts Google OAuth immediately (no Apple/email sheet). */
  openAuthSheet: (opts: OpenOpts) => void
  closeAuthSheet: () => void
}

const Ctx = createContext<AuthSheetApi | null>(null)

export function useAuthSheet(): AuthSheetApi {
  const ctx = useContext(Ctx)
  if (!ctx) {
    return {
      openAuthSheet: () => {
        console.warn('[AuthSheet] host missing')
      },
      closeAuthSheet: () => {},
    }
  }
  return ctx
}

function stashReturnPath() {
  try {
    const path = `${window.location.pathname}${window.location.search}`
    if (
      path.startsWith('/') &&
      path !== '/login' &&
      !path.startsWith('/auth/')
    ) {
      sessionStorage.setItem('fw_post_login_redirect', path)
    }
  } catch {
    /* ignore */
  }
}

export function AuthSheetHost({ children }: { children: React.ReactNode }) {
  const openAuthSheet = useCallback((next: OpenOpts) => {
    if (next.pending) void setPendingAction(next.pending)
    stashReturnPath()
    void signInWithGoogle().then(({ error }) => {
      if (error) {
        console.error('[auth] Google sign-in failed', error.message)
      }
      // On success the browser leaves for Google.
    })
  }, [])

  const closeAuthSheet = useCallback(() => {
    /* no sheet on web */
  }, [])

  const api = useMemo(
    () => ({ openAuthSheet, closeAuthSheet }),
    [openAuthSheet, closeAuthSheet],
  )

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}
