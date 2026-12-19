import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  useWindowDimensions,
  ScrollView,
  FlatList,
} from 'react-native'
import { useNavigation, useScrollToTop } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DealsScreen } from './DealsScreen'
import { ParcoursCatalogScreen } from './ParcoursCatalogScreen'
import { MesParcoursScreen } from './MesParcoursScreen'
import { FabPlusMark } from '../components/FabPlusMark'
import { TabScreenHeader } from '../components/TabScreenHeader'
import { ScreenBackground } from '../components/ScreenBackground'
import { FLOATING_TAB_MARGIN } from '../components/FloatingTabBar'
import { useAuth } from '../context/AuthContext'
import { canCreateParcoursOnDevice } from '../lib/parcoursAccess'
import {
  hasParcoursCreateDraft,
  hydrateParcoursCreateSession,
  prepareParcoursCreateFromFab,
  resumeParcoursCreateRoute,
  subscribeParcoursCreateSession,
} from '../lib/parcoursCreateSession'
import type { RootStackParamList } from '../navigation/types'
import { useI18n } from '../context/I18nContext'
import { colors, fonts, spacing } from '../theme'

const FAB_SIZE = 44
/** Scene already has tabClearance paddingBottom — only a small inset inside that area. */
const FAB_BOTTOM_INSET = 8
/** 5 tabs — Favoris is the last slot. */
const TAB_COUNT = 5

type Segment = 'parcours' | 'mes' | 'sejours'

/** Titre fixe + tabs TikTok sous le titre — même header que Planner / Activités. */
export function ParcoursHubScreen() {
  const [segment, setSegment] = useState<Segment>('parcours')
  const segmentRef = useRef<Segment>(segment)
  segmentRef.current = segment
  const [, setDraftTick] = useState(0)
  const insets = useSafeAreaInsets()
  const { width: windowWidth } = useWindowDimensions()
  const { user } = useAuth()
  const { t } = useI18n()
  const canCreate = canCreateParcoursOnDevice(user?.email)
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>()

  const catalogScrollRef = useRef<ScrollView>(null)
  const dealsListRef = useRef<FlatList<unknown>>(null)
  const mesScrollRef = useRef<ScrollView>(null)

  const scrollActiveToTop = useCallback(() => {
    const s = segmentRef.current
    if (s === 'sejours') {
      dealsListRef.current?.scrollToOffset({ offset: 0, animated: true })
    } else if (s === 'mes') {
      mesScrollRef.current?.scrollTo({ y: 0, animated: true })
    } else {
      catalogScrollRef.current?.scrollTo({ y: 0, animated: true })
    }
  }, [])

  useScrollToTop(
    useRef({
      scrollToTop: () => {
        scrollActiveToTop()
      },
    }),
  )

  useEffect(() => {
    void hydrateParcoursCreateSession()
    return subscribeParcoursCreateSession(() => setDraftTick((n) => n + 1))
  }, [])

  useEffect(() => {
    if (!canCreate && segment === 'mes') setSegment('parcours')
  }, [canCreate, segment])

  const hasDraft = hasParcoursCreateDraft()

  const fabPos = useMemo(() => {
    const barW = Math.min(windowWidth - FLOATING_TAB_MARGIN * 2, 400)
    const barLeft = (windowWidth - barW) / 2
    const slotW = barW / TAB_COUNT
    const favoritesCenterX = barLeft + barW - slotW / 2
    return {
      bottom: FAB_BOTTOM_INSET,
      right: Math.max(12, windowWidth - favoritesCenterX - FAB_SIZE / 2),
    }
  }, [windowWidth])

  const openCreateOrResume = () => {
    prepareParcoursCreateFromFab()
    const route = resumeParcoursCreateRoute()
    if (route === 'CreateParcoursSteps') {
      navigation.navigate('CreateParcoursSteps')
    } else {
      navigation.navigate('CreateParcours')
    }
  }

  const tabs = (
    [
      { id: 'parcours' as const, labelKey: 'parcours.segment.pops' },
      ...(canCreate
        ? [{ id: 'mes' as const, labelKey: 'parcours.segment.mine' }]
        : []),
      { id: 'sejours' as const, labelKey: 'parcours.segment.sejours' },
    ] as const
  )

  const header = (
    <View style={{ paddingTop: insets.top + 12 }}>
      <TabScreenHeader
        kicker={t('parcours.kicker').toUpperCase()}
        title={t('parcours.title')}
        subtitle={t('parcours.subtitle')}
      >
        <View style={styles.segmentTrack} accessibilityRole="tablist">
          {tabs.map((s) => {
            const on = segment === s.id
            return (
              <Pressable
                key={s.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (segment === s.id) {
                    scrollActiveToTop()
                    return
                  }
                  setSegment(s.id)
                }}
                style={({ pressed }) => [
                  styles.segmentTab,
                  on && styles.segmentTabOn,
                  pressed && !on && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[styles.segmentTabText, on && styles.segmentTabTextOn]}
                  numberOfLines={1}
                >
                  {t(s.labelKey)}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </TabScreenHeader>
    </View>
  )

  const showFab =
    canCreate && (segment === 'parcours' || segment === 'mes')

  return (
    <View style={styles.root}>
      <ScreenBackground />
      <View
        style={[
          styles.flex,
          { paddingHorizontal: spacing.xl },
          segment !== 'sejours' && styles.hidden,
        ]}
        pointerEvents={segment === 'sejours' ? 'auto' : 'none'}
      >
        {header}
        <View style={styles.flex}>
          <DealsScreen
            embedded
            listRef={dealsListRef as React.RefObject<FlatList | null>}
          />
        </View>
      </View>
      <View
        style={[styles.flex, segment !== 'parcours' && styles.hidden]}
        pointerEvents={segment === 'parcours' ? 'auto' : 'none'}
      >
        <ParcoursCatalogScreen
          headerExtra={header}
          embedded
          scrollRef={catalogScrollRef}
        />
      </View>
      {canCreate ? (
        <View
          style={[styles.flex, segment !== 'mes' && styles.hidden]}
          pointerEvents={segment === 'mes' ? 'auto' : 'none'}
        >
          <MesParcoursScreen
            headerExtra={header}
            scrollRef={mesScrollRef}
            active={segment === 'mes'}
          />
        </View>
      ) : null}
      {showFab ? (
        <Pressable
          onPress={openCreateOrResume}
          accessibilityRole="button"
          accessibilityLabel={
            hasDraft ? t('parcours.fab.resumeDraft') : t('parcours.fab.create')
          }
          style={({ pressed }) => [
            styles.fab,
            fabPos,
            pressed && styles.fabPressed,
          ]}
        >
          <FabPlusMark size={17} thickness={2.5} />
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  hidden: { display: 'none' },
  fab: {
    position: 'absolute',
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
    ...Platform.select({
      ios: {
        shadowColor: colors.primaryDeep,
        shadowOpacity: 0.35,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 8 },
      },
      android: { elevation: 10 },
      default: {},
    }),
  },
  fabPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.96 }],
  },
  segmentTrack: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 4,
    marginTop: 12,
    padding: 4,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#F0D8C8',
    backgroundColor: '#FFF3EC',
  },
  segmentTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  segmentTabOn: {
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 216, 196, 0.9)',
    ...Platform.select({
      ios: {
        shadowColor: 'rgba(90,40,10,0.18)',
        shadowOpacity: 1,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  segmentTabText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#9A6B55',
    letterSpacing: -0.2,
  },
  segmentTabTextOn: {
    color: colors.ink,
  },
})
