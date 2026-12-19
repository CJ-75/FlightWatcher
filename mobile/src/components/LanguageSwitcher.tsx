import React, { useEffect, useRef } from 'react'
import { Animated, Easing, Pressable, StyleSheet, Text } from 'react-native'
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
  const scale = useRef(new Animated.Value(1)).current
  const flip = useRef(new Animated.Value(1)).current
  const fade = useRef(new Animated.Value(1)).current
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    flip.setValue(0.72)
    fade.setValue(0.2)
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        friction: 5,
        tension: 160,
        useNativeDriver: true,
      }),
      Animated.timing(flip, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fade, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start()
  }, [fade, flip, language, scale])

  const onPress = () => {
    Animated.sequence([
      Animated.timing(scale, {
        toValue: 0.88,
        duration: 80,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 5,
        tension: 180,
        useNativeDriver: true,
      }),
    ]).start()
    setLanguage(next)
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        language === 'fr' ? 'Switch to English' : 'Passer en français'
      }
      hitSlop={8}
    >
      <Animated.View
        style={[
          styles.btn,
          dark && styles.btnDark,
          { transform: [{ scale }] },
        ]}
      >
        <Animated.Text
          style={[
            styles.label,
            dark && styles.labelDark,
            { opacity: fade, transform: [{ scale: flip }] },
          ]}
        >
          {language === 'fr' ? 'FR' : 'EN'}
        </Animated.Text>
      </Animated.View>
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
