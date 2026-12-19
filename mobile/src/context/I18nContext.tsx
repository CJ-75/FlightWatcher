import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { translate, type Language } from '@waypop/shared'
import {
  detectDeviceLanguage,
  setAppLanguage,
} from '../lib/i18n'

const LANGUAGE_KEY = 'language'

type I18nContextValue = {
  language: Language
  setLanguage: (lang: Language) => void
  t: (key: string, params?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined)

function isLanguage(value: string | null): value is Language {
  return value === 'fr' || value === 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const initial = detectDeviceLanguage()
    setAppLanguage(initial)
    return initial
  })

  useEffect(() => {
    let cancelled = false
    void AsyncStorage.getItem(LANGUAGE_KEY)
      .then((saved) => {
        if (cancelled || !isLanguage(saved)) return
        setAppLanguage(saved)
        setLanguageState(saved)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const setLanguage = useCallback((lang: Language) => {
    setAppLanguage(lang)
    setLanguageState(lang)
    void AsyncStorage.setItem(LANGUAGE_KEY, lang).catch(() => undefined)
  }, [])

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t: (key, params) => translate(language, key, params),
    }),
    [language, setLanguage],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider')
  }
  return ctx
}
