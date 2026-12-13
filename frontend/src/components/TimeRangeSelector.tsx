import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { TIME_PRESETS, type DateAvecHoraire } from '@waypop/shared'

interface TimeRangeSelectorProps {
  day: string
  slots: DateAvecHoraire[]
  onCommit: (slots: DateAvecHoraire[]) => void
  type: 'depart' | 'retour'
}

const springConfig = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 20,
  mass: 0.5,
}

const FIXED = TIME_PRESETS.filter((p) => p.id !== 'journee')
const JOURNEE = TIME_PRESETS.find((p) => p.id === 'journee')!

/** 30-min steps + 23:59 — same as mobile HoursSheet (no native time popup). */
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

function nearestOption(value: string): string {
  if (TIME_OPTIONS.includes(value)) return value
  const [hs, ms] = value.split(':').map((x) => Number(x))
  if (!Number.isFinite(hs) || !Number.isFinite(ms)) return JOURNEE.min
  const rounded = ms < 15 ? 0 : ms < 45 ? 30 : 0
  const h = ms >= 45 ? Math.min(23, hs + 1) : hs
  const cand = `${String(h).padStart(2, '0')}:${String(rounded).padStart(2, '0')}`
  if (hs === 23 && ms >= 45) return '23:59'
  return TIME_OPTIONS.includes(cand) ? cand : JOURNEE.min
}

function presetIdForSlot(slot: DateAvecHoraire): string | null {
  const min = slot.heure_min || JOURNEE.min
  const max = slot.heure_max || JOURNEE.max
  return FIXED.find((p) => p.min === min && p.max === max)?.id ?? null
}

function slotsFromIds(day: string, ids: string[]): DateAvecHoraire[] {
  return FIXED.filter((p) => ids.includes(p.id)).map((p) => ({
    date: day,
    heure_min: p.min,
    heure_max: p.max,
  }))
}

function summarize(slots: DateAvecHoraire[]): string {
  if (!slots.length) return 'Aucun créneau'
  return slots
    .map((s) => {
      const id = presetIdForSlot(s)
      const p = id ? FIXED.find((x) => x.id === id) : null
      return p ? `${p.emoji} ${p.label}` : `${s.heure_min} → ${s.heure_max}`
    })
    .join(' · ')
}

type PanelPos = { top: number; left: number; width: number; maxHeight: number }

export function TimeRangeSelector({
  day,
  slots,
  onCommit,
  type,
}: TimeRangeSelectorProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<PanelPos | null>(null)

  const selectedIds = useMemo(() => {
    const ids = slots
      .map(presetIdForSlot)
      .filter((id): id is string => Boolean(id))
    return [...new Set(ids)]
  }, [slots])
  const customOnly =
    slots.length > 0 && slots.every((s) => !presetIdForSlot(s))
  const customSlot = customOnly ? slots[0] : null

  const draftMin = nearestOption(customSlot?.heure_min || JOURNEE.min)
  const draftMax = nearestOption(customSlot?.heure_max || JOURNEE.max)
  const minOptions = useMemo(
    () => TIME_OPTIONS.filter((t) => t <= draftMax),
    [draftMax],
  )
  const maxOptions = useMemo(
    () => TIME_OPTIONS.filter((t) => t >= draftMin),
    [draftMin],
  )

  const placePanel = () => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const gap = 8
    const width = Math.min(Math.max(r.width, 280), Math.min(360, window.innerWidth - 24))
    const left = Math.min(
      Math.max(12, r.left + (r.width - width) / 2),
      window.innerWidth - width - 12,
    )
    const estimatedH = Math.min(420, window.innerHeight * 0.7)
    const spaceBelow = window.innerHeight - r.bottom - gap - 12
    const spaceAbove = r.top - gap - 12
    const openDown = spaceBelow >= Math.min(estimatedH, 280) || spaceBelow >= spaceAbove
    const maxHeight = Math.max(
      220,
      Math.min(estimatedH, openDown ? spaceBelow : spaceAbove),
    )
    const top = openDown
      ? r.bottom + gap
      : Math.max(12, r.top - gap - maxHeight)
    setPos({ top, left, width, maxHeight })
  }

  useLayoutEffect(() => {
    if (!isExpanded) {
      setPos(null)
      return
    }
    placePanel()
  }, [isExpanded])

  useEffect(() => {
    if (!isExpanded) return
    const onReposition = () => placePanel()
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
  }, [isExpanded])

  const togglePreset = (id: string) => {
    const has = selectedIds.includes(id)
    let next = has ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
    if (!next.length) next = [id]
    onCommit(slotsFromIds(day, next))
  }

  const applyCustom = (field: 'heure_min' | 'heure_max', value: string) => {
    let min = field === 'heure_min' ? value : draftMin
    let max = field === 'heure_max' ? value : draftMax
    if (min > max) {
      if (field === 'heure_min') max = min
      else min = max
    }
    onCommit([{ date: day, heure_min: min, heure_max: max }])
  }

  return (
    <div className="relative">
      <motion.button
        ref={triggerRef}
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className={`w-full px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-sm min-h-[48px] sm:min-h-[52px]
          ${
            type === 'depart'
              ? 'bg-gradient-to-r from-primary-100 to-primary-200 text-primary-900 hover:from-primary-200 hover:to-primary-300 border-2 border-primary-300 active:scale-95'
              : 'bg-gradient-to-r from-emerald-100 to-emerald-200 text-emerald-900 hover:from-emerald-200 hover:to-emerald-300 border-2 border-emerald-300 active:scale-95'
          }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col items-start text-left min-w-0">
            <span className="text-xs opacity-75">
              {slots.length > 1 ? `${slots.length} créneaux` : 'Horaires'}
            </span>
            <span className="font-mono text-sm truncate max-w-full">
              {summarize(slots)}
            </span>
          </div>
          <motion.span
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={springConfig}
            className="text-xl font-bold shrink-0"
          >
            ▼
          </motion.span>
        </div>
      </motion.button>

      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {isExpanded && pos ? (
                <>
                  <motion.div
                    key="hours-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setIsExpanded(false)}
                    data-fw-overlay="hours-backdrop"
                    className="fixed inset-0 z-[210] bg-ink/20 md:bg-transparent"
                  />
                  <motion.div
                    key="hours-panel"
                    ref={panelRef}
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.98 }}
                    transition={springConfig}
                    onClick={(e) => e.stopPropagation()}
                    data-fw-overlay="hours"
                    className="fixed z-[220] overflow-y-auto overscroll-contain bg-white rounded-2xl shadow-lift border border-line p-3 sm:p-4 space-y-3 sm:space-y-4"
                    style={{
                      top: pos.top,
                      left: pos.left,
                      width: pos.width,
                      maxHeight: pos.maxHeight,
                    }}
                  >
                    <div className="text-sm font-black text-slate-900 mb-1 flex items-center justify-between gap-2">
                      <div className="flex flex-col items-start gap-0.5 min-w-0">
                        <span>Créneaux (multi)</span>
                        <span className="text-xs font-medium text-slate-500">
                          Chaque option ajoute la date avec ses heures
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsExpanded(false)}
                        className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 shrink-0"
                        aria-label="Fermer"
                      >
                        <span className="text-lg font-bold">×</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {FIXED.map((preset) => {
                        const active =
                          selectedIds.includes(preset.id) && !customOnly
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => togglePreset(preset.id)}
                            className={`px-2 sm:px-3 py-2.5 sm:py-3 rounded-xl text-xs font-bold transition-all min-h-[52px] border-2 ${
                              active
                                ? 'bg-primary-500 text-white border-primary-600 shadow-lg'
                                : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-primary-300'
                            }`}
                          >
                            <div className="text-base mb-1">{preset.emoji}</div>
                            <div>{preset.label}</div>
                            <div className="text-xs opacity-80 font-mono mt-0.5">
                              {preset.min} - {preset.max}
                            </div>
                          </button>
                        )
                      })}
                    </div>

                    <div className="border-t-2 border-slate-200 pt-4 mt-2">
                      <div className="text-sm font-black text-slate-900 mb-3">
                        Horaires personnalisés
                      </div>
                      <div className="flex items-end gap-2 sm:gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="text-xs font-semibold text-slate-600 mb-2 block">
                            De
                          </label>
                          <select
                            value={draftMin}
                            onChange={(e) =>
                              applyCustom('heure_min', e.target.value)
                            }
                            className="w-full px-2.5 sm:px-3 py-2.5 border-2 border-slate-300 rounded-xl focus:border-primary-500 focus:ring-4 focus:ring-primary-200 text-sm font-mono font-bold bg-white min-h-[44px]"
                          >
                            {minOptions.map((t) => (
                              <option key={`min-${t}`} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="pb-2.5 text-xl text-slate-400 font-black shrink-0">
                          →
                        </div>
                        <div className="flex-1 min-w-0">
                          <label className="text-xs font-semibold text-slate-600 mb-2 block">
                            À
                          </label>
                          <select
                            value={draftMax}
                            onChange={(e) =>
                              applyCustom('heure_max', e.target.value)
                            }
                            className="w-full px-2.5 sm:px-3 py-2.5 border-2 border-slate-300 rounded-xl focus:border-primary-500 focus:ring-4 focus:ring-primary-200 text-sm font-mono font-bold bg-white min-h-[44px]"
                          >
                            {maxOptions.map((t) => (
                              <option key={`max-${t}`} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                </>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </div>
  )
}
