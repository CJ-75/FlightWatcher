import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Modal,
  FlatList,
  TouchableOpacity,
  Animated,
  PanResponder,
  type ListRenderItemInfo,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { DateAvecHoraire } from '@waypop/shared'
import { TIME_PRESETS, formatDateFr } from '@waypop/shared'
import { colors, fonts } from '../theme'

type Props = {
  visible: boolean
  /** Calendar day YYYY-MM-DD */
  day: string | null
  type: 'depart' | 'retour'
  /** Existing slots for this day (same date, possibly several hour ranges). */
  slots: DateAvecHoraire[]
  onClose: () => void
  /** Full replacement of slots for this day. */
  onCommit: (slots: DateAvecHoraire[]) => void
}

type FixedPreset = (typeof TIME_PRESETS)[number] & { id: string }

const FIXED_PRESETS = TIME_PRESETS.filter((p) => p.id !== 'journee') as FixedPreset[]
const JOURNEE = TIME_PRESETS.find((p) => p.id === 'journee')!

const TIME_OPTIONS = (() => {
  const out: string[] = []
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      out.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
    }
  }
  out.push('23:59')
  return out
})()

const ROW_H = 44

function matchesPreset(min: string, max: string, pMin: string, pMax: string) {
  return min === pMin && max === pMax
}

function presetIdForSlot(slot: DateAvecHoraire): string | null {
  const min = slot.heure_min || JOURNEE.min
  const max = slot.heure_max || JOURNEE.max
  const hit = FIXED_PRESETS.find((p) => matchesPreset(min, max, p.min, p.max))
  return hit?.id ?? null
}

function slotsFromPresetIds(day: string, ids: string[]): DateAvecHoraire[] {
  const order = FIXED_PRESETS.map((p) => p.id)
  return order
    .filter((id) => ids.includes(id))
    .map((id) => {
      const p = FIXED_PRESETS.find((x) => x.id === id)!
      return { date: day, heure_min: p.min, heure_max: p.max }
    })
}

function summarizeSlots(slots: DateAvecHoraire[]): string {
  if (!slots.length) return 'Aucun créneau'
  return slots
    .map((s) => {
      const id = presetIdForSlot(s)
      const p = id ? FIXED_PRESETS.find((x) => x.id === id) : null
      return p ? p.label : `${s.heure_min}–${s.heure_max}`
    })
    .join(' · ')
}

function TimeColumn({
  label,
  value,
  options,
  onSelect,
}: {
  label: string
  value: string
  options: string[]
  onSelect: (t: string) => void
}) {
  const listRef = useRef<FlatList<string>>(null)
  const idx = Math.max(0, options.indexOf(value))

  useEffect(() => {
    if (!options.length) return
    const t = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index: Math.min(idx, options.length - 1),
          animated: false,
          viewPosition: 0.35,
        })
      } catch {
        /* ignore out-of-range */
      }
    }, 50)
    return () => clearTimeout(t)
  }, [idx, options.length])

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<string>) => {
      const active = item === value
      return (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => onSelect(item)}
          style={[styles.timeOption, active && styles.timeOptionActive]}
        >
          <Text style={[styles.timeOptionText, active && styles.timeOptionTextActive]}>
            {item}
          </Text>
        </TouchableOpacity>
      )
    },
    [onSelect, value],
  )

  return (
    <View style={styles.col}>
      <Text style={styles.colLabel}>{label}</Text>
      <Text style={styles.colValue}>{value}</Text>
      <View style={styles.colList}>
        <FlatList
          ref={listRef}
          data={options}
          keyExtractor={(item) => item}
          renderItem={renderItem}
          getItemLayout={(_, index) => ({
            length: ROW_H,
            offset: ROW_H * index,
            index,
          })}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          keyboardShouldPersistTaps="always"
          initialNumToRender={12}
          windowSize={5}
          onScrollToIndexFailed={({ index }) => {
            listRef.current?.scrollToOffset({
              offset: Math.max(0, index * ROW_H - ROW_H * 2),
              animated: false,
            })
          }}
        />
      </View>
    </View>
  )
}

export function HoursSheet({
  visible,
  day,
  type,
  slots,
  onClose,
  onCommit,
}: Props) {
  const insets = useSafeAreaInsets()
  const [customOpen, setCustomOpen] = useState(false)
  const [draftMin, setDraftMin] = useState(JOURNEE.min)
  const [draftMax, setDraftMax] = useState(JOURNEE.max)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const dragY = useRef(new Animated.Value(0)).current

  const dismiss = useCallback(() => {
    Animated.timing(dragY, {
      toValue: 420,
      duration: 180,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        dragY.setValue(0)
        onClose()
      }
    })
  }, [dragY, onClose])

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) =>
          g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) dragY.setValue(g.dy)
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 80 || g.vy > 0.8) {
            dismiss()
          } else {
            Animated.spring(dragY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 6,
            }).start()
          }
        },
      }),
    [dismiss, dragY],
  )

  useEffect(() => {
    if (!visible || !day) {
      setCustomOpen(false)
      dragY.setValue(0)
      return
    }
    const ids = slots
      .map(presetIdForSlot)
      .filter((id): id is string => Boolean(id))
    const unmatched = slots.filter((s) => !presetIdForSlot(s))
    if (unmatched.length && !ids.length) {
      const first = unmatched[0]!
      setDraftMin(first.heure_min || JOURNEE.min)
      setDraftMax(first.heure_max || JOURNEE.max)
      setSelectedIds([])
      setCustomOpen(true)
    } else {
      if (ids.length) {
        setSelectedIds([...new Set(ids)])
        setCustomOpen(false)
        const first = slots[0]
        setDraftMin(first?.heure_min || JOURNEE.min)
        setDraftMax(first?.heure_max || JOURNEE.max)
      } else {
        // Whole day by default (not « matin » 06–12).
        setSelectedIds([])
        setCustomOpen(true)
        setDraftMin(JOURNEE.min)
        setDraftMax(JOURNEE.max)
      }
    }
    dragY.setValue(0)
    // Seed only when the sheet opens for a day — not on every live commit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, day, dragY])

  const liveSlots = useMemo((): DateAvecHoraire[] => {
    if (!day) return []
    if (customOpen) {
      return [{ date: day, heure_min: draftMin, heure_max: draftMax }]
    }
    return slotsFromPresetIds(day, selectedIds)
  }, [customOpen, day, draftMax, draftMin, selectedIds])

  const pushCommit = useCallback(
    (next: DateAvecHoraire[]) => {
      if (!next.length) return
      onCommit(next)
    },
    [onCommit],
  )

  const togglePreset = (id: string) => {
    if (!day) return
    setCustomOpen(false)
    const has = selectedIds.includes(id)
    let next = has ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
    if (!next.length) next = [id]
    setSelectedIds(next)
    pushCommit(slotsFromPresetIds(day, next))
  }

  const openJournee = () => {
    if (!day) return
    if (customOpen) {
      setCustomOpen(false)
      if (selectedIds.length) {
        setSelectedIds(selectedIds)
        pushCommit(slotsFromPresetIds(day, selectedIds))
      } else {
        setSelectedIds([])
        setCustomOpen(true)
        setDraftMin(JOURNEE.min)
        setDraftMax(JOURNEE.max)
        pushCommit([
          { date: day, heure_min: JOURNEE.min, heure_max: JOURNEE.max },
        ])
      }
      return
    }
    setCustomOpen(true)
    setSelectedIds([])
    const min = JOURNEE.min
    const max = JOURNEE.max
    setDraftMin(min)
    setDraftMax(max)
    pushCommit([{ date: day, heure_min: min, heure_max: max }])
  }

  const setMin = (value: string) => {
    if (!day) return
    const max = value > draftMax ? value : draftMax
    setDraftMin(value)
    setDraftMax(max)
    pushCommit([{ date: day, heure_min: value, heure_max: max }])
  }

  const setMax = (value: string) => {
    if (!day) return
    const min = value < draftMin ? value : draftMin
    setDraftMin(min)
    setDraftMax(value)
    pushCommit([{ date: day, heure_min: min, heure_max: value }])
  }

  const minOptions = useMemo(
    () => TIME_OPTIONS.filter((t) => t <= draftMax),
    [draftMax],
  )
  const maxOptions = useMemo(
    () => TIME_OPTIONS.filter((t) => t >= draftMin),
    [draftMin],
  )

  const backdropOpacity = dragY.interpolate({
    inputRange: [0, 320],
    outputRange: [1, 0.15],
    extrapolate: 'clamp',
  })

  if (!day) return null

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={dismiss}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + 16, transform: [{ translateY: dragY }] },
          ]}
        >
          <View {...pan.panHandlers} style={styles.dragZone}>
            <Pressable onPress={dismiss} hitSlop={12} style={styles.handleHit}>
              <View style={styles.handle} />
            </Pressable>

            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  Horaires · {type === 'depart' ? 'Aller' : 'Retour'}
                </Text>
                <Text style={styles.sub}>{formatDateFr(day)}</Text>
              </View>
              <Pressable onPress={dismiss} hitSlop={10}>
                <Text style={styles.close}>Fermer</Text>
              </Pressable>
            </View>

            <Text style={styles.hint}>
              Touche plusieurs créneaux — un vol cherché par plage.
            </Text>
            <Text style={styles.current}>{summarizeSlots(liveSlots)}</Text>
          </View>

          <View style={styles.grid}>
            {FIXED_PRESETS.map((p) => {
              const active = !customOpen && selectedIds.includes(p.id)
              return (
                <Pressable
                  key={p.id}
                  onPress={() => togglePreset(p.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={styles.emoji}>{p.emoji}</Text>
                  <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                    {p.label}
                  </Text>
                  <Text style={[styles.chipRange, active && styles.chipLabelActive]}>
                    {p.min}–{p.max}
                  </Text>
                </Pressable>
              )
            })}

            <Pressable
              onPress={openJournee}
              style={[styles.chip, styles.chipWide, customOpen && styles.chipActive]}
            >
              <Text style={styles.emoji}>{JOURNEE.emoji}</Text>
              <Text style={[styles.chipLabel, customOpen && styles.chipLabelActive]}>
                {JOURNEE.label}
              </Text>
              <Text style={[styles.chipRange, customOpen && styles.chipLabelActive]}>
                {customOpen ? 'Masquer les horaires' : 'Choisir les horaires'}
              </Text>
            </Pressable>
          </View>

          {customOpen ? (
            <View style={styles.customBox}>
              <Text style={styles.customTitle}>Horaires personnalisés</Text>
              <View style={styles.pickers}>
                <TimeColumn
                  label="De"
                  value={draftMin}
                  options={minOptions}
                  onSelect={setMin}
                />
                <TimeColumn
                  label="À"
                  value={draftMax}
                  options={maxOptions}
                  onSelect={setMax}
                />
              </View>
              <TouchableOpacity activeOpacity={0.85} onPress={dismiss} style={styles.doneBtn}>
                <Text style={styles.doneBtnText}>Valider</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity activeOpacity={0.85} onPress={dismiss} style={styles.doneBtn}>
              <Text style={styles.doneBtnText}>
                {liveSlots.length > 1
                  ? `Valider · ${liveSlots.length} créneaux`
                  : 'Valider'}
              </Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(12,18,34,0.45)' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '88%',
    zIndex: 2,
  },
  handleHit: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 12,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.lineStrong,
  },
  dragZone: {
    paddingBottom: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 4,
  },
  close: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.primary,
    includeFontPadding: false,
    marginTop: 2,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.ink,
    includeFontPadding: false,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 2,
    includeFontPadding: false,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 8,
    includeFontPadding: false,
  },
  current: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.primary,
    marginVertical: 10,
    includeFontPadding: false,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    padding: 12,
    backgroundColor: colors.canvas,
  },
  chipWide: { width: '100%' },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  emoji: { fontSize: 18, marginBottom: 4 },
  chipLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
    includeFontPadding: false,
  },
  chipLabelActive: { color: colors.primaryInk },
  chipRange: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 2,
    includeFontPadding: false,
  },
  customBox: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  customTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 10,
    includeFontPadding: false,
  },
  pickers: { flexDirection: 'row', gap: 12 },
  col: { flex: 1, minWidth: 0 },
  colLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
    includeFontPadding: false,
  },
  colValue: {
    fontFamily: fonts.extrabold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.primary,
    marginTop: 2,
    marginBottom: 8,
    includeFontPadding: false,
  },
  colList: {
    height: ROW_H * 5,
    borderRadius: 14,
    backgroundColor: colors.canvas,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    overflow: 'hidden',
  },
  timeOption: {
    height: ROW_H,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  timeOptionActive: { backgroundColor: colors.primarySoft },
  timeOptionText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.inkSoft,
    textAlign: 'center',
    includeFontPadding: false,
  },
  timeOptionTextActive: { color: colors.primary, fontFamily: fonts.extrabold },
  doneBtn: {
    marginTop: 12,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  doneBtnText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.white,
    includeFontPadding: false,
  },
})
