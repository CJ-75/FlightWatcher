import React, { useCallback, useState } from 'react'
import {
  View,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native'
import { colors } from '../../theme'

type Props = {
  count: number
  children: React.ReactNode
  style?: object
}

const GAP = 12
const SIDE_PEEK = 20

/** Horizontal paging carousel for flight proposals. */
export function ProposalCarousel({ count, children, style }: Props) {
  const { width: winW } = useWindowDimensions()
  const cardW = Math.min(winW - SIDE_PEEK * 2, 360)
  const [index, setIndex] = useState(0)

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (count <= 1) return
      const x = e.nativeEvent.contentOffset.x
      const next = Math.round(x / (cardW + GAP))
      setIndex(Math.max(0, Math.min(count - 1, next)))
    },
    [cardW, count],
  )

  return (
    <View style={style}>
      <ScrollView
        horizontal
        pagingEnabled={false}
        decelerationRate="fast"
        snapToInterval={cardW + GAP}
        snapToAlignment="start"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: SIDE_PEEK,
          gap: GAP,
        }}
      >
        {React.Children.map(children, (child) => (
          <View style={{ width: cardW }}>{child}</View>
        ))}
      </ScrollView>
      {count > 1 ? (
        <View style={styles.dots}>
          {Array.from({ length: count }, (_, i) => (
            <View
              key={i}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E5D9CF',
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.primary,
  },
})
