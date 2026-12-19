import { translate, type Language } from '@waypop/shared'

export type { Language }

let currentLanguage: Language | null = null

export function detectDeviceLanguage(): Language {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || ''
    return loc.toLowerCase().startsWith('fr') ? 'fr' : 'en'
  } catch {
    return 'fr'
  }
}

export function setAppLanguage(lang: Language) {
  currentLanguage = lang
}

/** In-app language, falling back to the device locale. */
export function getAppLanguage(): Language {
  return currentLanguage ?? detectDeviceLanguage()
}

export function t(
  key: string,
  params?: Record<string, string | number>,
): string {
  return translate(getAppLanguage(), key, params)
}
