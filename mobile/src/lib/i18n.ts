import { translate, type Language } from '@waypop/shared'

/** Device locale → app language (no in-app switch yet). */
export function getAppLanguage(): Language {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || ''
    return loc.toLowerCase().startsWith('fr') ? 'fr' : 'en'
  } catch {
    return 'fr'
  }
}

export function t(
  key: string,
  params?: Record<string, string | number>,
): string {
  return translate(getAppLanguage(), key, params)
}
