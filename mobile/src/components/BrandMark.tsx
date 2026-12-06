import React from 'react'
import {
  Image,
  Text,
  View,
  StyleSheet,
  type ImageStyle,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { colors, fonts } from '../theme'

const GLYPH = require('../../assets/waypop-glyph.png')
const ICON_APP = require('../../assets/icon.png')
const ICON_WHITE = require('../../assets/waypop-icon-white.png')

type MarkProps = {
  size?: number
  style?: StyleProp<ImageStyle>
  /** `white` = monochrome pin for dark backgrounds. */
  tone?: 'color' | 'white'
  /** `glyph` = cropped pin; `app` = rounded orange app icon. */
  variant?: 'glyph' | 'app'
}

/** WayPop mark — cropped pin by default (headers). */
export function BrandMark({
  size = 32,
  style,
  tone = 'color',
  variant = 'glyph',
}: MarkProps) {
  const source =
    tone === 'white' ? ICON_WHITE : variant === 'app' ? ICON_APP : GLYPH
  const radius = variant === 'app' && tone === 'color' ? Math.round(size * 0.28) : 0
  return (
    <Image
      source={source}
      style={[
        styles.img,
        { width: size, height: size, borderRadius: radius },
        style,
      ]}
      accessibilityIgnoresInvertColors
    />
  )
}

type WordmarkProps = {
  iconSize?: number
  style?: StyleProp<ViewStyle>
  textStyle?: StyleProp<TextStyle>
  /** Dark login: white pin + white wordmark. */
  tone?: 'color' | 'white'
}

/** Single wordmark: cropped pin + WayPop (black + orange o, or all white). */
export function BrandWordmark({
  iconSize = 28,
  style,
  textStyle,
  tone = 'color',
}: WordmarkProps) {
  const ink = tone === 'white' ? '#FFFFFF' : colors.ink
  const o = tone === 'white' ? '#FFFFFF' : colors.primary
  return (
    <View style={[styles.row, style]}>
      <BrandMark size={iconSize} tone={tone} variant="glyph" />
      <Text style={[styles.word, { color: ink }, textStyle]}>
        WayP<Text style={{ color: o }}>o</Text>p
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  img: {
    resizeMode: 'contain',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  word: {
    fontFamily: fonts.extrabold,
    fontSize: 18,
    letterSpacing: -0.4,
    includeFontPadding: false,
  },
})
