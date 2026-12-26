/**
 * Typed admin API client — cookie session (ADMIN_PASSWORD) + optional Bearer.
 */
import { getAccessToken } from '../../lib/supabase'
import { apiUrl } from '../../utils/apiBase'

export class AdminApiError extends Error {
  status: number
  body: unknown
  constructor(message: string, status: number, body?: unknown) {
    super(message)
    this.status = status
    this.body = body
  }
}

type FetchOpts = {
  method?: string
  body?: unknown
  signal?: AbortSignal
  query?: Record<string, string | number | boolean | undefined | null>
}

function withQuery(path: string, query?: FetchOpts['query']): string {
  if (!query) return path
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue
    qs.set(k, String(v))
  }
  const s = qs.toString()
  return s ? `${path}?${s}` : path
}

export async function adminFetch<T = unknown>(path: string, opts: FetchOpts = {}): Promise<T> {
  let token: string | null = null
  try {
    token = await getAccessToken()
  } catch {
    token = null
  }

  const controller = opts.signal ? null : new AbortController()
  const signal = opts.signal || controller!.signal
  // Admin reads should fail fast; heavy routes can override via AbortSignal
  const timeout = setTimeout(() => controller?.abort(), 20000)

  try {
    const res = await fetch(apiUrl(withQuery(path, opts.query)), {
      method: opts.method || 'GET',
      credentials: 'include',
      signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    })
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    if (!res.ok) {
      const detail =
        typeof data === 'object' && data && 'detail' in data
          ? String((data as { detail: unknown }).detail)
          : res.statusText
      throw new AdminApiError(detail || 'Request failed', res.status, data)
    }
    return data as T
  } finally {
    clearTimeout(timeout)
  }
}

export type AdminDashboard = {
  ok: boolean
  days: number
  generated_at?: string
  cached?: boolean
  stale?: boolean
  elapsed_ms?: number
  kpis: {
    total: number
    onboarded: number
    pending: number
    onboarded_pct: number
    new_24h: number
    new_7d: number
    onboarded_in_window?: number
    pending_stale_7d: number
    lag_hours_avg: number | null
    lag_hours_p50: number | null
    conversion_7d_pct: number | null
    signups_7d: number
    onboarded_7d: number
    searches?: number
    searches_7d?: number
    with_city?: number
    with_airport?: number
  }
  series: Array<{
    day: string
    signups: number
    onboarded: number
    signups_cumul: number
  }>
  top_cities: Array<{ city: string; n: number }>
  top_airports: Array<{ airport: string; n: number }>
  contenu: {
    parcours_published: number
    parcours_draft: number
    parcours_retired?: number
    parcours_total: number
    parcours_by_city?: Array<{ city: string; n: number }>
  }
}

export const adminApi = {
  overview: (force = false, days = 30) =>
    adminFetch<AdminDashboard>('/api/admin/overview', { query: { force, days } }),

  dashboard: async (days = 30, force = false): Promise<AdminDashboard> => {
    // Un seul endpoint léger (counts HEAD) — pas de chaîne overview/stats
    return adminFetch<AdminDashboard>('/api/admin/inscrits/dashboard', {
      query: { days, force },
    })
  },

  inscritsStats: (force = false) =>
    adminFetch<{
      ok: boolean
      total: number
      onboarded: number
      pending: number
      onboarded_pct: number
      cached?: boolean
    }>('/api/admin/inscrits/stats', { query: { force } }),

  inscrits: (opts: {
    page?: number
    page_size?: number
    q?: string
    onboarding?: 'all' | 'done' | 'pending'
  } = {}) =>
    adminFetch<{
      ok: boolean
      users: Array<{
        id: string
        email?: string
        nom?: string
        inscrit_le?: string
        onboarding_fait?: boolean
        onboarding_le?: string
        ville?: string
        aeroport?: string
        searches?: number
      }>
      total: number
      page: number
      page_size: number
      inscrits_total: number
      onboarded: number
      pending: number
      onboarded_pct: number
      error?: string
    }>('/api/admin/inscrits', {
      query: {
        page: opts.page ?? 1,
        page_size: opts.page_size ?? 50,
        q: opts.q,
        onboarding: opts.onboarding ?? 'all',
      },
    }),

  updateInscrit: (
    userId: string,
    body: {
      nom?: string
      ville?: string
      aeroport?: string
      onboarding_completed?: boolean
      full_name?: string
      home_city_slug?: string
      home_airport?: string
    },
  ) =>
    adminFetch<{ ok: boolean; user?: Record<string, unknown>; error?: string }>(
      `/api/admin/inscrits/${encodeURIComponent(userId)}`,
      { method: 'PATCH', body },
    ),

  deleteInscrit: (userId: string, confirm = 'SUPPRIMER') =>
    adminFetch<{ ok: boolean; deleted?: boolean; error?: string }>(
      `/api/admin/inscrits/${encodeURIComponent(userId)}/delete`,
      { method: 'POST', body: { confirm } },
    ),
  planners: (opts: { page?: number; page_size?: number; status?: string } = {}) =>
    adminFetch<{
      ok: boolean
      error?: string
      items: Array<{
        id: string
        name?: string
        user_id?: string | null
        user: string
        status: string
        destination: string
        departure_airport?: string | null
        out_date?: string | null
        ret_date?: string | null
        flight: 'none' | 'selected' | 'booked'
        hotel: 'none' | 'selected' | 'booked'
        activities: number
        from_pop?: boolean
        want_flight?: boolean | null
        want_hotel?: boolean | null
        issues?: string[]
        updated_at?: string | null
        created_at?: string | null
      }>
      total: number
      page: number
      page_size: number
      has_more: boolean
    }>('/api/admin/planners', {
      query: {
        page: opts.page ?? 1,
        page_size: opts.page_size ?? 20,
        status: opts.status,
      },
    }),

  plannersOps: (sample = 80) =>
    adminFetch<{
      ok: boolean
      error?: string
      sample?: number
      kpis: {
        trips_sample: number
        from_pop: number
        want_flight: number
        want_hotel: number
        hotel_booked: number
        issues: number
      }
      issues: Array<{
        id: string
        name?: string
        user: string
        status: string
        destination: string
        from_pop?: boolean
        issues: string[]
        issue_labels: string[]
        updated_at?: string | null
      }>
      issue_labels?: Record<string, string>
    }>('/api/admin/planners/ops', { query: { sample } }),

  plannerDetail: (tripId: string) =>
    adminFetch<{
      ok: boolean
      error?: string
      trip?: {
        id: string
        name?: string
        user: string
        user_id?: string | null
        status: string
        destination: string
        departure_airport?: string | null
        out_date?: string | null
        ret_date?: string | null
        passengers?: number | null
        from_pop?: boolean
        want_flight?: boolean | null
        want_hotel?: boolean | null
        source_itinerary_id?: string | null
        flight: 'none' | 'selected' | 'booked'
        hotel: 'none' | 'selected' | 'booked'
        hotel_external?: boolean
        flight_external?: boolean
        draft_token?: string | null
        activities: {
          total: number
          active: number
          skipped: number
          viator: number
          pop: number
        }
        issues: string[]
        issue_labels: string[]
        updated_at?: string | null
      }
    }>(`/api/admin/planners/${encodeURIComponent(tripId)}`),

  productFunnel: (days = 14) =>
    adminFetch('/api/admin/product-funnel', { query: { days } }),
  parcoursQuality: () => adminFetch('/api/admin/parcours-quality'),
  seoDashboard: () => adminFetch('/api/admin/seo'),
  seoUpsertCity: (
    citySlug: string,
    body: { indexable?: boolean; notes?: string | null },
  ) =>
    adminFetch(`/api/admin/seo/cities/${encodeURIComponent(citySlug)}`, {
      method: 'PATCH',
      body,
    }),
  seoRevalidate: (opts?: { city_slug?: string; slug?: string }) =>
    adminFetch('/api/admin/seo/revalidate', {
      method: 'POST',
      body: {
        city_slug: opts?.city_slug || null,
        slug: opts?.slug || null,
      },
    }),
  userTimeline: (userId: string) =>
    adminFetch(`/api/admin/users/${encodeURIComponent(userId)}/timeline`),
  addUserNote: (userId: string, note: string) =>
    adminFetch(`/api/admin/users/${encodeURIComponent(userId)}/notes`, {
      method: 'POST',
      body: { note },
    }),

  opsJobs: () => adminFetch<{ ok: boolean; jobs: Array<Record<string, unknown>> }>('/api/admin/ops/jobs'),
  runOps: (jobId: string, params?: Record<string, unknown>, confirm = false) =>
    adminFetch(`/api/admin/ops/deals/${encodeURIComponent(jobId)}`, {
      method: 'POST',
      body: { params: params || {}, confirm },
    }),
  stepUp: (password: string) =>
    adminFetch('/api/admin/security/step-up', { method: 'POST', body: { password } }),

  impersonate: (targetUserId: string) =>
    adminFetch<{
      ok: boolean
      target_user_id: string
      target_user_email?: string
      target_user_name?: string
      action_link: string
      expires_at?: number
      ttl_sec?: number
    }>('/api/admin/security/impersonate', {
      method: 'POST',
      body: { target_user_id: targetUserId },
    }),

  stopImpersonate: () =>
    adminFetch<{ ok: boolean }>('/api/admin/security/impersonate/stop', {
      method: 'POST',
    }),

  getImpersonation: () =>
    adminFetch<{
      ok: boolean
      session?: { target_user_id?: string; expires_at?: number } | null
    }>('/api/admin/security/impersonate'),

  growthKpis: () => adminFetch('/api/admin/growth/kpis'),
  growthCohorts: (days = 28) =>
    adminFetch('/api/admin/growth/cohorts', { query: { days } }),
  digests: () => adminFetch('/api/admin/growth/digests'),
  calendar: () => adminFetch('/api/admin/growth/calendar'),

  sejoursInventory: () => adminFetch('/api/admin/sejours/inventory'),
  partnersHealth: () => adminFetch('/api/admin/partners/health'),
  bookingFails: () => adminFetch('/api/admin/bookings/fails'),

  status: () => adminFetch('/api/admin/status'),
  storeConfig: () => adminFetch('/api/admin/store/config'),
  storeReadiness: () => adminFetch('/api/admin/store/readiness'),
  updateStoreConfig: (body: Record<string, unknown>) =>
    adminFetch('/api/admin/store/config', { method: 'PUT', body }),

  audit: (limit = 100) => adminFetch('/api/admin/audit', { query: { limit } }),

  agents: () => adminFetch<{ ok: boolean; agents: AgentRow[] }>('/api/admin/agents'),
  updateAgent: (id: string, body: { enabled?: boolean; prompt?: string }) =>
    adminFetch(`/api/admin/agents/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  runAgent: (id: string) =>
    adminFetch(`/api/admin/agents/${encodeURIComponent(id)}/run`, { method: 'POST' }),
  agentRuns: () => adminFetch('/api/admin/agents/runs'),
  agentProposals: (status = 'pending') =>
    adminFetch('/api/admin/agents/proposals', { query: { status } }),
  decideProposal: (id: string, approve: boolean) =>
    adminFetch(`/api/admin/agents/proposals/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      body: { approve },
    }),

  // legacy admin endpoints still used
  users: (page = 1, pageSize = 50) =>
    adminFetch('/api/admin/users', { query: { page, page_size: pageSize } }),
  plans: () => adminFetch('/api/admin/plans'),
  settings: () => adminFetch('/api/admin/settings'),
  dealsMetrics: () => adminFetch('/api/admin/deals-metrics'),
}

export type AgentRow = {
  id: string
  name?: string
  description?: string
  enabled: boolean
  prompt: string
  default_prompt?: string
  updated_at?: string | null
  updated_by?: string | null
}
