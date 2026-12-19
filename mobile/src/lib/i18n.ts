import { translate, type Language } from '@waypop/shared'

export type { Language }

export const DEFAULT_LANGUAGE: Language = 'fr'

let currentLanguage: Language | null = null

export function setAppLanguage(lang: Language) {
  currentLanguage = lang
}

/** In-app language. Defaults to French until the user switches. */
export function getAppLanguage(): Language {
  return currentLanguage ?? DEFAULT_LANGUAGE
}

export function t(
  key: string,
  params?: Record<string, string | number>,
): string {
  return translate(getAppLanguage(), key, params)
}
