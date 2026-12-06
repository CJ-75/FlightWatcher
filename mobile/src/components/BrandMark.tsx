import React from 'react'
import { Image, StyleSheet, type ImageStyle, type StyleProp } from 'react-native'

const ICON = require('../../assets/icon.png')

type Props = {
  size?: number
  style?: StyleProp<ImageStyle>
}

/** WayPop app icon from bundled assets. */
export function BrandMark({ size = 32, style }: Props) {
  const radius = Math.round(size * 0.28)
  return (
    <Image
      source={ICON}
      style={[
        styles.img,
        { width: size, height: size, borderRadius: radius },
        style,
      ]}
      accessibilityIgnoresInvertColors
    />
  )
}

const styles = StyleSheet.create({
  img: {
    resizeMode: 'cover',
  },
})
