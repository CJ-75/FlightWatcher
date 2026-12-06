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

/** Pin glyph aspect (width / height) after tight crop. */
const GLYPH_ASPECT = 0.83

/** Icon height ≈ 1.5× text — matches brand logo proportions. */
export const BRAND_SIZES = {
  sm: { icon: 18, font: 12, tracking: -0.2 },
  md: { icon: 26, font: 17, tracking: -0.35 },
  lg: { icon: 34, font: 22, tracking: -0.5 },
  xl: { icon: 44, font: 28, tracking: -0.7 },
} as const

export type BrandSize = keyof typeof BRAND_SIZES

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
  const isApp = variant === 'app' && tone === 'color'
  const source = tone === 'white' ? ICON_WHITE : isApp ? ICON_APP : GLYPH
  const height = size
  const width = isApp ? size : Math.round(size * GLYPH_ASPECT)
  const radius = isApp ? Math.round(size * 0.28) : 0
  return (
    <Image
      source={source}
      style={[
        styles.img,
        { width, height, borderRadius: radius },
        style,
      ]}
      accessibilityIgnoresInvertColors
    />
  )
}

type WordmarkProps = {
  /** Preset scale — icon + type stay proportional. */
  size?: BrandSize
  style?: StyleProp<ViewStyle>
  textStyle?: StyleProp<TextStyle>
  /** Dark login: white pin + white wordmark. */
  tone?: 'color' | 'white'
}

/** Single wordmark: cropped pin + waypop (Sora, orange o). */
export function BrandWordmark({
  size = 'md',
  style,
  textStyle,
  tone = 'color',
}: WordmarkProps) {
  const s = BRAND_SIZES[size]
  const ink = tone === 'white' ? '#FFFFFF' : colors.ink
  const o = tone === 'white' ? '#FFFFFF' : colors.primary
  const typeStyle: TextStyle = {
    fontFamily: fonts.extrabold,
    fontSize: s.font,
    lineHeight: Math.round(s.font * 1.15),
    letterSpacing: s.tracking,
    color: ink,
    includeFontPadding: false,
  }
  return (
    <View style={[styles.row, style]} accessibilityRole="text" accessibilityLabel="waypop">
      <BrandMark size={s.icon} tone={tone} variant="glyph" />
      <Text style={[typeStyle, textStyle]}>
        wayp
        <Text style={[typeStyle, textStyle, { color: o }]}>o</Text>
        p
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
    gap: 3,
  },
})
