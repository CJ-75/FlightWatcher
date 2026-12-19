import React from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { useI18n } from '../context/I18nContext'
import { colors, fonts } from '../theme'

type Props = {
  tone?: 'light' | 'dark'
}

/** Pastille FR/EN — même rôle que le switch web. */
export function LanguageSwitcher({ tone = 'light' }: Props) {
  const { language, setLanguage } = useI18n()
  const next = language === 'fr' ? 'en' : 'fr'
  const dark = tone === 'dark'

  return (
    <Pressable
      onPress={() => setLanguage(next)}
      accessibilityRole="button"
      accessibilityLabel={
        language === 'fr' ? 'Switch to English' : 'Passer en français'
      }
      hitSlop={8}
      style={({ pressed }) => [
        styles.btn,
        dark && styles.btnDark,
        pressed && { opacity: 0.82 },
      ]}
    >
      <Text style={[styles.label, dark && styles.labelDark]}>
        {language === 'fr' ? 'FR' : 'EN'}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  btnDark: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderColor: 'rgba(255,255,255,0.35)',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: colors.inkSoft,
    includeFontPadding: false,
  },
  labelDark: {
    color: '#fff',
  },
})
