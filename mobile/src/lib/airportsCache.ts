import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Airport } from '@waypop/shared'
import {
  bundledAirports,
  ensureHubAirports,
  normalizeAirports,
  seedPopularAirports,
} from '@waypop/shared'
import { apiBase } from './client'

/** Instant full catalog (bundled). Network refreshes when LAN backend is reachable. */
const BUNDLE = bundledAirports()
const SEED = seedPopularAirports()
const INSTANT = BUNDLE.length >= 80 ? BUNDLE : SEED

/** v2: invalidate Ryanair-only caches that dropped CDG/ORY. */
const LS_KEY = 'fw_airports_v2'
const LS_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MIN_FULL_COUNT = 80
/** ~110KB payload — 4s was too tight under concurrent parcours/deals on LAN. */
const NETWORK_TIMEOUT_MS = 12_000
/** Don't re-hit /api/airports on every screen mount once we have a full catalog. */
const NETWORK_REFRESH_TTL_MS = 6 * 60 * 60 * 1000

let cached: Airport[] | null = null
let inflight: Promise<Airport[]> | null = null
let fromDisk = false
let quietRefreshStarted = false
let hydrateStarted = false
let retryTimer: ReturnType<typeof setTimeout> | null = null
let retryAttempt = 0
let lastNetworkOkAt = 0
let lastNetworkFailAt = 0

type Listener = (list: Airport[]) => void
const listeners = new Set<Listener>()

function isFullCatalog(list: Airport[] | null | undefined): boolean {
  return Boolean(list && list.length >= MIN_FULL_COUNT)
}

function notify(list: Airport[]) {
  listeners.forEach((fn) => {
    try {
      fn(list)
    } catch {
      /* ignore */
    }
  })
}

async function readDisk(): Promise<Airport[] | null> {
  try {
    const raw = await AsyncStorage.getItem(LS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { at?: number; airports?: Airport[] }
    if (!Array.isArray(parsed.airports) || !isFullCatalog(parsed.airports)) return null
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > LS_TTL_MS) return null
    return parsed.airports
  } catch {
    return null
  }
}

function writeDisk(list: Airport[]) {
  if (!isFullCatalog(list)) return
  void AsyncStorage.setItem(
    LS_KEY,
    JSON.stringify({ at: Date.now(), airports: list }),
  ).catch(() => undefined)
}

function applyFull(list: Airport[], source: 'network' | 'disk' | 'bundle') {
  // Always keep CDG/ORY/… hubs even if API returned Ryanair-only (BVA).
  const next = ensureHubAirports(list)
  cached = next
  fromDisk = source === 'disk'
  if (source === 'network') {
    retryAttempt = 0
    lastNetworkOkAt = Date.now()
    writeDisk(next)
  }
  notify(next)
}

function shouldNetworkRefresh(): boolean {
  if (quietRefreshStarted) return false
  if (lastNetworkOkAt && Date.now() - lastNetworkOkAt < NETWORK_REFRESH_TTL_MS) {
    return false
  }
  // Back off after a fail until scheduleRetry fires (or cooldown elapsed).
  if (retryTimer) return false
  if (lastNetworkFailAt && Date.now() - lastNetworkFailAt < 3_000) return false
  return true
}

function fetchNetwork(): Promise<Airport[]> {
  const url = `${apiBase.replace(/\/$/, '')}/api/airports`
  if (__DEV__) console.log('[airports] GET', url)

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', url)
    xhr.timeout = NETWORK_TIMEOUT_MS
    xhr.onload = () => {
      try {
        if (xhr.status < 200 || xhr.status >= 300) {
          reject(new Error(`airports HTTP ${xhr.status}`))
          return
        }
        const data = JSON.parse(xhr.responseText) as
          | Airport[]
          | { airports: Airport[] }
        const list = normalizeAirports(data)
        if (!isFullCatalog(list)) {
          reject(new Error(`airports too small (${list.length})`))
          return
        }
        applyFull(list, 'network')
        resolve(cached || list)
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)))
      }
    }
    xhr.onerror = () => reject(new TypeError(`Network failed: ${url}`))
    xhr.ontimeout = () => reject(new Error(`airports timeout ${NETWORK_TIMEOUT_MS}ms`))
    xhr.send()
  })
}

function scheduleRetry() {
  if (retryTimer || retryAttempt >= 4) return
  retryAttempt += 1
  const delayMs = Math.min(30_000, 4_000 * retryAttempt)
  retryTimer = setTimeout(() => {
    retryTimer = null
    refreshQuiet()
  }, delayMs)
}

function refreshQuiet() {
  if (!shouldNetworkRefresh()) return
  quietRefreshStarted = true
  fetchNetwork()
    .catch((err) => {
      lastNetworkFailAt = Date.now()
      if (__DEV__) console.warn('[airports] refresh skipped', err)
      scheduleRetry()
    })
    .finally(() => {
      quietRefreshStarted = false
    })
}

function ensureHydrate(): void {
  if (hydrateStarted) return
  hydrateStarted = true
  void readDisk().then((fromLs) => {
    if (fromLs && (!cached || fromLs.length >= (cached?.length ?? 0))) {
      applyFull(fromLs, 'disk')
      // Disk count as recent enough — avoid hammering LAN on every app open.
      if (!lastNetworkOkAt) lastNetworkOkAt = Date.now() - NETWORK_REFRESH_TTL_MS / 2
    }
    refreshQuiet()
  })
}

ensureHydrate()

export function getCachedAirports(opts?: { force?: boolean }): Promise<Airport[]> {
  const force = Boolean(opts?.force)

  if (force) {
    lastNetworkOkAt = 0
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  if (!force && isFullCatalog(cached)) {
    refreshQuiet()
    return Promise.resolve(cached!)
  }

  // Instant: never block UI on LAN — serve bundle/disk immediately
  if (!force && !isFullCatalog(cached)) {
    cached = INSTANT
    applyFull(INSTANT, 'bundle')
    refreshQuiet()
    return Promise.resolve(cached || INSTANT)
  }

  if (inflight) return inflight

  const t0 = Date.now()
  inflight = (async () => {
    try {
      if (!force) {
        const fromLs = await readDisk()
        if (fromLs) {
          applyFull(fromLs, 'disk')
          if (!lastNetworkOkAt) lastNetworkOkAt = Date.now() - NETWORK_REFRESH_TTL_MS / 2
          refreshQuiet()
          if (__DEV__) {
            console.log('[airports] disk', fromLs.length, 'in', Date.now() - t0, 'ms')
          }
          return cached || fromLs
        }
      }
      const list = await fetchNetwork()
      if (__DEV__) {
        console.log('[airports] loaded', list.length, 'in', Date.now() - t0, 'ms')
      }
      return list
    } catch (err) {
      if (__DEV__) console.warn('[airports] network fail — using bundle', err)
      const fallback = isFullCatalog(cached) ? cached! : INSTANT
      applyFull(fallback, isFullCatalog(cached) ? 'disk' : 'bundle')
      lastNetworkFailAt = Date.now()
      scheduleRetry()
      return fallback
    } finally {
      inflight = null
    }
  })()

  return inflight
}

export function peekCachedAirports(): Airport[] {
  ensureHydrate()
  if (isFullCatalog(cached)) return cached!
  applyFull(INSTANT, 'bundle')
  return cached || INSTANT
}

export function subscribeAirports(fn: Listener): () => void {
  listeners.add(fn)
  fn(peekCachedAirports())
  void getCachedAirports().then((list) => fn(list))
  return () => {
    listeners.delete(fn)
  }
}

export function hasFullAirportsCatalog(): boolean {
  return isFullCatalog(cached) || INSTANT.length >= MIN_FULL_COUNT
}
