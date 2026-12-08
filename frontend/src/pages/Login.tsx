/**
 * Page de connexion — landing Compte (même style Planner / Favoris)
 */
import { useEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { getCurrentSession, getCurrentUser } from '../lib/supabase'
import {
  needsOnboarding,
  shouldSkipOnboardingForPath,
} from '../lib/needsOnboarding'
import { useI18n } from '../contexts/I18nContext'
import { BrandWordmark } from '../components/BrandMark'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { AccountGuestLanding } from '../components/AccountGuestLanding'

export default function Login() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { t } = useI18n()
  const redirectTo = searchParams.get('redirect') || '/vols'
  const authError = useMemo(() => {
    const raw = searchParams.get('auth_error')
    if (!raw) return null
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }, [searchParams])
  const inviteMatch = redirectTo.match(/^\/planner\/invite\/([^/?#]+)/)
  const inviteMode = Boolean(inviteMatch)

  useEffect(() => {
    if (redirectTo.startsWith('/') && redirectTo !== '/login') {
      try {
        sessionStorage.setItem('fw_post_login_redirect', redirectTo)
      } catch {
        /* ignore */
      }
    }
  }, [redirectTo])

  useEffect(() => {
    const checkUser = async () => {
      const session = await getCurrentSession()
      const user = session?.user || (await getCurrentUser())
      if (!user) return
      const target = redirectTo.startsWith('/') ? redirectTo : '/vols'
      if (
        !shouldSkipOnboardingForPath(target) &&
        (await needsOnboarding())
      ) {
        navigate('/onboarding', { replace: true })
        return
      }
      navigate(target, { replace: true })
    }
    void checkUser()
  }, [navigate, redirectTo])

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#FFF9F5]">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-16 w-80 h-80 rounded-full bg-[#FF6B35]/15 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-0 -left-20 w-72 h-72 rounded-full bg-[#FFB088]/20 blur-3xl"
      />

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-14">
        <div className="flex items-center justify-between mb-8 sm:mb-12">
          <Link
            to={inviteMode ? redirectTo : '/vols'}
            className="text-sm font-bold text-[#E85A28] hover:text-[#FF6B35]"
          >
            {inviteMode ? t('planner.invite.back') : t('login.back')}
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="lg:grid lg:grid-cols-2 lg:gap-14 lg:items-center">
          <div className="hidden lg:block">
            {inviteMode ? (
              <>
                <p className="app-kicker mb-3">{t('planner.invite.signupKicker')}</p>
                <h1 className="text-4xl xl:text-5xl font-extrabold text-ink tracking-tight leading-[1.1]">
                  {t('planner.invite.signupTitle')}
                </h1>
                <p className="mt-4 text-muted text-base leading-relaxed max-w-md">
                  {t('planner.invite.signupLead')}
                </p>
              </>
            ) : (
              <>
                <div className="mb-4">
                  <BrandWordmark size="xl" />
                </div>
                <h1 className="text-2xl xl:text-3xl font-extrabold text-ink tracking-tight leading-snug">
                  {t('profile.guest.title')}
                </h1>
                <p className="mt-4 text-muted text-base leading-relaxed max-w-md">
                  {t('profile.guest.lead')}
                </p>
              </>
            )}
          </div>
          <div className="app-card p-6 sm:p-8">
            {authError ? (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
                {/database error|saving new user/i.test(authError)
                  ? 'Inscription bloquée côté serveur (profil). Réessaie dans un instant.'
                  : authError}
              </div>
            ) : null}
            <AccountGuestLanding inviteMode={inviteMode} />
          </div>
        </div>
      </div>
    </div>
  )
}
