/**
 * Page de callback pour OAuth Supabase
 * - Web: session puis redirect
 * - Mobile: si ?app_redirect=…, renvoie les tokens vers l’app (deep link)
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getSupabaseClient } from '../lib/supabase'
import { setSignedInCookie } from '../lib/signedInCookie'
import {
  needsOnboarding,
  shouldSkipOnboardingForPath,
} from '../lib/needsOnboarding'
import { apiUrl } from '../utils/apiBase'
import { getApiClient } from '../utils/apiClient'

async function resolveAppLanding(postLogin: string | null): Promise<string> {
  if (postLogin && shouldSkipOnboardingForPath(postLogin)) return postLogin
  if (await needsOnboarding()) return '/onboarding'
  return postLogin && postLogin.startsWith('/') ? postLogin : '/vols'
}

/** Strict Mode remounts reset useRef — guard PKCE at module scope. */
const handledCodes = new Set<string>()
let inflight: Promise<void> | null = null

function buildAppDeepLink(
  appRedirect: string,
  session: { access_token: string; refresh_token: string },
): string {
  const base = appRedirect.split('#')[0].split('?')[0]
  const hash = new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    token_type: 'bearer',
  }).toString()
  return `${base}#${hash}`
}

function isBenignExchangeError(message: string): boolean {
  const m = message.toLowerCase()
  return (
    m.includes('already') ||
    m.includes('flow state') ||
    m.includes('code verifier') ||
    m.includes('invalid request') ||
    m.includes('expired')
  )
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function waitForClient(retries = 12) {
  for (let i = 0; i < retries; i++) {
    const client = await getSupabaseClient()
    if (client) return client
    await sleep(200)
  }
  return null
}

async function waitForSession(
  supabase: NonNullable<Awaited<ReturnType<typeof getSupabaseClient>>>,
  attempts = 8,
  delayMs = 150,
) {
  for (let i = 0; i < attempts; i++) {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (session) return session
    await sleep(delayMs)
  }
  return null
}

function consumePostLoginRedirect(): string | null {
  try {
    const spa = sessionStorage.getItem('fw_post_login_redirect')
    if (spa && spa.startsWith('/')) {
      sessionStorage.removeItem('fw_post_login_redirect')
      return spa
    }
    const next = sessionStorage.getItem('wp_auth_return')
    if (next && next.startsWith('/')) {
      sessionStorage.removeItem('wp_auth_return')
      return next
    }
  } catch {
    /* ignore */
  }
  return null
}

export default function AuthCallback() {
  const navigate = useNavigate()
  const [mobileLink, setMobileLink] = useState<string | null>(null)
  const [status, setStatus] = useState('Connexion en cours…')

  useEffect(() => {
    if (inflight) {
      void inflight
      return
    }

    const handleAuthCallback = async () => {
      const supabase = await waitForClient()
      if (!supabase) {
        setStatus('Auth indisponible')
        navigate('/login', { replace: true })
        return
      }

      const search = new URLSearchParams(window.location.search)
      const appRedirect = search.get('app_redirect')
      const code = search.get('code')
      const oauthError =
        search.get('error_description') ||
        search.get('error') ||
        (() => {
          try {
            const hash = new URLSearchParams(
              window.location.hash.replace(/^#/, ''),
            )
            return hash.get('error_description') || hash.get('error')
          } catch {
            return null
          }
        })()

      if (oauthError) {
        console.error('OAuth error:', oauthError)
        setStatus('Échec de connexion')
        const msg = encodeURIComponent(String(oauthError).slice(0, 180))
        navigate(`/login?auth_error=${msg}`, { replace: true })
        return
      }

      try {
        if (code) {
          if (handledCodes.has(code)) {
            const existing = await waitForSession(supabase, 4, 100)
            if (!existing) {
              navigate('/login', { replace: true })
              return
            }
          } else {
            handledCodes.add(code)
            // detectSessionInUrl may already be exchanging — wait first.
            let session = await waitForSession(supabase, 4, 120)
            if (!session) {
              const { error: exchangeError } =
                await supabase.auth.exchangeCodeForSession(code)
              if (exchangeError) {
                console.error('Erreur exchangeCodeForSession:', exchangeError)
                session = await waitForSession(supabase, 6, 200)
                if (!session && !isBenignExchangeError(exchangeError.message)) {
                  navigate('/login', { replace: true })
                  return
                }
                if (!session) {
                  navigate('/login', { replace: true })
                  return
                }
              } else {
                session = await waitForSession(supabase, 4, 100)
              }
            }
          }
        } else if (window.location.hash.includes('access_token')) {
          const hash = new URLSearchParams(
            window.location.hash.replace(/^#/, ''),
          )
          const access_token = hash.get('access_token')
          const refresh_token = hash.get('refresh_token')
          if (access_token && refresh_token) {
            const { error: setErr } = await supabase.auth.setSession({
              access_token,
              refresh_token,
            })
            if (setErr) {
              console.error('Erreur setSession:', setErr)
              navigate('/login', { replace: true })
              return
            }
          }
        }

        const {
          data: { session },
          error,
        } = await supabase.auth.getSession()

        if (error) {
          console.error('Erreur récupération session:', error)
          navigate('/login', { replace: true })
          return
        }

        if (!session) {
          navigate('/login', { replace: true })
          return
        }

        setSignedInCookie(true)
        // Drop one-shot ?code= so refresh / Strict Mode remount can't reuse it.
        try {
          const clean = `${window.location.pathname}${window.location.hash || ''}`
          window.history.replaceState({}, document.title, clean)
        } catch {
          /* ignore */
        }

        console.log('✅ Connexion réussie:', session.user.email)

        if (appRedirect) {
          const deepLink = buildAppDeepLink(appRedirect, session)
          setMobileLink(deepLink)
          setStatus('Retour à l’application…')
          window.location.href = deepLink
          return
        }

        const fromAdmin = sessionStorage.getItem('admin_login_redirect')
        if (fromAdmin) {
          sessionStorage.removeItem('admin_login_redirect')
          const token = session.access_token
          if (token) {
            try {
              const response = await fetch(apiUrl('/api/admin/verify'), {
                headers: { Authorization: `Bearer ${token}` },
              })

              if (response.ok) {
                const data = await response.json()
                if (data.is_admin_email || data.requires_password) {
                  const passwordVerified = document.cookie.includes(
                    'admin_password_verified=true',
                  )
                  if (passwordVerified) {
                    navigate('/admin/users', { replace: true })
                  } else {
                    navigate('/admin/login?password_required=true', {
                      replace: true,
                    })
                  }
                  return
                }
              }
            } catch (err) {
              console.error('[AuthCallback] Erreur vérification admin:', err)
            }
          }
          navigate('/admin/login?error=not_admin', { replace: true })
          return
        }

        const postLogin = consumePostLoginRedirect()
        if (postLogin) {
          const tripMatch = postLogin.match(/^\/trip\/([^/?#]+)/)
          const draftMatch = postLogin.match(/[?&]draft=([^&]+)/)
          const claimToken =
            tripMatch?.[1] ||
            (draftMatch ? decodeURIComponent(draftMatch[1]) : null)
          if (claimToken) {
            try {
              await getApiClient().claimMyTrip(claimToken)
            } catch {
              /* already claimed / expired */
            }
          }
        }

        const next = await resolveAppLanding(postLogin)
        navigate(next, { replace: true })
      } catch (err) {
        console.error('Erreur callback auth:', err)
        navigate('/login', { replace: true })
      }
    }

    inflight = handleAuthCallback().finally(() => {
      inflight = null
    })
  }, [navigate])

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 to-orange-100 p-6">
      <div className="text-center max-w-md app-card p-8">
        <div className="text-2xl font-bold text-gray-800 mb-4">{status}</div>
        {mobileLink ? (
          <a
            href={mobileLink}
            className="inline-block mt-2 px-5 py-3 rounded-xl bg-[#FF6B35] text-white font-semibold"
          >
            Ouvrir WayPop
          </a>
        ) : (
          <div className="text-gray-600">Redirection en cours…</div>
        )}
      </div>
    </div>
  )
}
