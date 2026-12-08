import {
  loadOnboardingPrefs,
  markOnboardingCompleted,
} from '@waypop/shared'
import { getApiClient } from '../utils/apiClient'

/** True if this account still needs the web/mobile onboarding gate. */
export async function needsOnboarding(): Promise<boolean> {
  const prefs = await loadOnboardingPrefs()
  if (prefs.onboardingCompletedAt) return false

  try {
    const me = (await getApiClient().getMe()) as {
      profile?: { onboarding_completed?: boolean | null } | null
    } | null
    if (me?.profile?.onboarding_completed === true) {
      await markOnboardingCompleted()
      return false
    }
  } catch {
    /* offline / no profile yet → treat as new */
  }
  return true
}

/**
 * Paths that should win over onboarding (invite, trip claim, pop deep link…).
 */
export function shouldSkipOnboardingForPath(path: string | null | undefined): boolean {
  if (!path || !path.startsWith('/')) return false
  return (
    path.startsWith('/planner/invite') ||
    path.startsWith('/trip/') ||
    path.startsWith('/admin') ||
    path.startsWith('/auth/') ||
    path.startsWith('/onboarding')
  )
}
