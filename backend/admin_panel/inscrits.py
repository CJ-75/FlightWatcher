"""Admin inscrits + onboarding — lectures parallèles + cache SWR."""
from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from admin_panel.cache import swr

_SELECT = (
    "id,email,full_name,display_name,created_at,"
    "onboarding_completed,onboarding_completed_at,last_onboarding_step,"
    "home_airport,home_city_slug,preferred_airports,metadata"
)
_SELECT_FALLBACKS = (
    _SELECT,
    (
        "id,email,full_name,display_name,created_at,"
        "onboarding_completed,last_onboarding_step,home_airport,home_city_slug,metadata"
    ),
    (
        "id,email,full_name,display_name,created_at,"
        "onboarding_completed,last_onboarding_step,home_airport,metadata"
    ),
    (
        "id,email,full_name,display_name,created_at,"
        "onboarding_completed,last_onboarding_step,home_airport"
    ),
)


def _auth_user_fields(user: Any) -> Dict[str, Any]:
    if isinstance(user, dict):
        meta = user.get("user_metadata") or user.get("raw_user_meta_data") or {}
        return {
            "id": str(user.get("id") or ""),
            "email": str(user.get("email") or "").strip() or None,
            "full_name": str(
                (meta or {}).get("full_name") or (meta or {}).get("name") or ""
            ).strip()
            or None,
            "avatar_url": str((meta or {}).get("avatar_url") or "").strip() or None,
            "created_at": user.get("created_at"),
        }
    meta = getattr(user, "user_metadata", None) or {}
    if not isinstance(meta, dict):
        meta = {}
    return {
        "id": str(getattr(user, "id", "") or ""),
        "email": str(getattr(user, "email", "") or "").strip() or None,
        "full_name": str(meta.get("full_name") or meta.get("name") or "").strip() or None,
        "avatar_url": str(meta.get("avatar_url") or "").strip() or None,
        "created_at": getattr(user, "created_at", None),
    }


def _list_auth_users(sb) -> List[Any]:
    try:
        res = sb.auth.admin.list_users()
    except TypeError:
        res = sb.auth.admin.list_users(page=1, per_page=200)
    except Exception:
        return []
    if isinstance(res, list):
        return res
    if hasattr(res, "users"):
        return list(res.users or [])
    if isinstance(res, dict):
        return list(res.get("users") or [])
    return []


def _auth_index(sb) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for user in _list_auth_users(sb):
        fields = _auth_user_fields(user)
        uid = fields.get("id")
        if uid:
            out[str(uid)] = fields
    return out


def _hydrate_profile_row(row: Dict[str, Any], auth: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    hydrated = dict(row)
    if not auth:
        return hydrated
    if not str(hydrated.get("email") or "").strip() and auth.get("email"):
        hydrated["email"] = auth["email"]
    if not str(hydrated.get("full_name") or "").strip() and auth.get("full_name"):
        hydrated["full_name"] = auth["full_name"]
    if not hydrated.get("created_at") and auth.get("created_at"):
        hydrated["created_at"] = auth["created_at"]
    if not str(hydrated.get("avatar_url") or "").strip() and auth.get("avatar_url"):
        hydrated["avatar_url"] = auth["avatar_url"]
    return hydrated


def _backfill_profile_from_auth(sb, row: Dict[str, Any], hydrated: Dict[str, Any]) -> None:
    patch: Dict[str, Any] = {}
    if not str(row.get("email") or "").strip() and hydrated.get("email"):
        patch["email"] = hydrated["email"]
    if not str(row.get("full_name") or "").strip() and hydrated.get("full_name"):
        patch["full_name"] = hydrated["full_name"]
    if not str(row.get("avatar_url") or "").strip() and hydrated.get("avatar_url"):
        patch["avatar_url"] = hydrated["avatar_url"]
    if not patch:
        return
    uid = str(row.get("id") or "").strip()
    if not uid:
        return
    try:
        sb.table("user_profiles").update(patch).eq("id", uid).execute()
    except Exception:
        pass


def _aeroport_from_row(row: Dict[str, Any]) -> Optional[str]:
    home = str(row.get("home_airport") or "").strip().upper()
    if home:
        return home
    preferred = row.get("preferred_airports")
    if isinstance(preferred, list):
        for code in preferred:
            val = str(code or "").strip().upper()
            if val:
                return val
    return None


def _slugify_city(value: str) -> str:
    import re
    import unicodedata

    text = unicodedata.normalize("NFKD", str(value or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return text


def _city_label_from_slug_or_iata(value: Optional[str]) -> Optional[str]:
    raw = str(value or "").strip()
    if not raw:
        return None
    if len(raw) == 3 and raw.isalpha():
        try:
            from city_names_fr import city_for_code

            label = city_for_code(raw.upper(), raw.upper())
            if label:
                return label
        except Exception:
            return raw.upper()
    return raw.replace("-", " ").title() if "-" in raw or raw.islower() else raw


def _first_iata(origin: Optional[str]) -> Optional[str]:
    raw = str(origin or "").strip().upper()
    if not raw:
        return None
    for part in raw.replace(";", ",").split(","):
        code = part.strip()
        if len(code) == 3 and code.isalpha():
            return code
    return None


def _ville_from_row(row: Dict[str, Any]) -> Optional[str]:
    slug = str(row.get("home_city_slug") or "").strip()
    if slug:
        return _city_label_from_slug_or_iata(slug)
    meta = row.get("metadata")
    if isinstance(meta, dict):
        slug = str(meta.get("home_city_slug") or meta.get("ville") or "").strip()
        if slug:
            return _city_label_from_slug_or_iata(slug)
    airport = _aeroport_from_row(row)
    first = _first_iata(airport)
    if first:
        return _city_label_from_slug_or_iata(first)
    return None


def _normalize_origin(value: Any) -> Optional[str]:
    raw = str(value or "").strip().upper()
    if not raw:
        return None
    codes = []
    for part in raw.replace(";", ",").split(","):
        code = part.strip()
        if code and code not in codes:
            codes.append(code)
    return ",".join(codes) if codes else None


def _search_counts_by_user(sb, user_ids: List[str]) -> Dict[str, int]:
    """Nombre de search_events par inscrit."""
    wanted = [uid for uid in user_ids if uid]
    counts = {uid: 0 for uid in wanted}
    if not wanted:
        return counts
    try:
        rows = (
            sb.table("search_events")
            .select("user_id")
            .in_("user_id", wanted)
            .limit(5000)
            .execute()
            .data
            or []
        )
    except Exception:
        return counts
    for row in rows:
        uid = str(row.get("user_id") or "")
        if uid in counts:
            counts[uid] += 1
    # Si un user dépasse la limite, retomber sur un count exact
    if len(rows) >= 5000:
        for uid in wanted:
            try:
                res = (
                    sb.table("search_events")
                    .select("id", count="exact")
                    .eq("user_id", uid)
                    .limit(1)
                    .execute()
                )
                counts[uid] = int(res.count or 0)
            except Exception:
                pass
    return counts


def _latest_origins_by_user(sb, user_ids: List[str]) -> Dict[str, str]:
    """Best-effort origin from planner / searches / drafts when profile is empty."""
    wanted = [uid for uid in user_ids if uid]
    found: Dict[str, tuple] = {}
    if not wanted:
        return {}

    sources = (
        ("planned_trips", "organizer_id", "departure_airport"),
        ("saved_searches", "user_id", "departure_airport"),
        ("my_trip_drafts", "user_id", "origin_iata"),
        ("search_events", "user_id", "departure_airport"),
    )
    for table, uid_col, origin_col in sources:
        try:
            rows = (
                sb.table(table)
                .select(f"{uid_col},{origin_col},created_at")
                .in_(uid_col, wanted)
                .order("created_at", desc=True)
                .limit(500)
                .execute()
                .data
                or []
            )
        except Exception:
            continue
        for row in rows:
            uid = str(row.get(uid_col) or "")
            origin = _normalize_origin(row.get(origin_col))
            created = str(row.get("created_at") or "")
            if not uid or not origin:
                continue
            prev = found.get(uid)
            if prev is None or created > prev[0]:
                found[uid] = (created, origin)
    return {uid: origin for uid, (_created, origin) in found.items()}


def _persist_inferred_base(sb, row: Dict[str, Any], origin: str) -> None:
    uid = str(row.get("id") or "").strip()
    if not uid or not origin:
        return
    patch: Dict[str, Any] = {}
    if not str(row.get("home_airport") or "").strip():
        patch["home_airport"] = origin
    first = _first_iata(origin)
    city = _city_label_from_slug_or_iata(first) if first else None
    if city and not str(row.get("home_city_slug") or "").strip():
        patch["home_city_slug"] = _slugify_city(city)
    if not patch:
        return
    try:
        sb.table("user_profiles").update(patch).eq("id", uid).execute()
        row.update(patch)
    except Exception:
        pass

# Pool réutilisé pour fan-out PostgREST (évite séquentiel RTT×N)
_POOL = ThreadPoolExecutor(max_workers=8, thread_name_prefix="admin-sb")


def _svc():
    from supabase_client import get_supabase_service_client, get_supabase_client

    return get_supabase_service_client() or get_supabase_client()


def _count_head(sb, table: str = "user_profiles", **filters) -> int:
    """Count exact without transferring rows (Prefer: count=exact, head)."""
    try:
        q = sb.table(table).select("id", count="exact", head=True)
        for k, v in filters.items():
            q = q.eq(k, v)
        return int(q.execute().count or 0)
    except TypeError:
        # Older supabase-py without head=
        try:
            q = sb.table(table).select("id", count="exact")
            for k, v in filters.items():
                q = q.eq(k, v)
            return int(q.limit(1).execute().count or 0)
        except Exception:
            return 0
    except Exception:
        return 0


def _profile_rows(sb) -> List[Dict[str, Any]]:
    for cols in _SELECT_FALLBACKS:
        try:
            return (
                sb.table("user_profiles")
                .select(cols)
                .limit(2000)
                .execute()
                .data
                or []
            )
        except Exception:
            continue
    return []


def _inscrits_search_total(sb) -> int:
    rows = _profile_rows(sb)
    ids = [str(r.get("id") or "") for r in rows if r.get("id")]
    return sum(_search_counts_by_user(sb, ids).values())


def _origin_coverage(sb) -> Dict[str, int]:
    """Aligné sur la liste Users : ville / aéroport profil ou inférés."""
    rows = _profile_rows(sb)
    ids = [str(r.get("id") or "") for r in rows if r.get("id")]
    inferred = _latest_origins_by_user(sb, ids)
    with_city = 0
    with_airport = 0
    for raw in rows:
        r = dict(raw)
        origin = inferred.get(str(r.get("id") or ""))
        if origin and not _aeroport_from_row(r):
            r["home_airport"] = origin
            first = _first_iata(origin)
            city = _city_label_from_slug_or_iata(first) if first else None
            if city and not str(r.get("home_city_slug") or "").strip():
                r["home_city_slug"] = _slugify_city(city)
            _persist_inferred_base(sb, raw, origin)
        if _ville_from_row(r):
            with_city += 1
        if _aeroport_from_row(r):
            with_airport += 1
    return {"with_city": with_city, "with_airport": with_airport}


def _count_user_searches_since(sb, since: str) -> int:
    try:
        res = (
            sb.table("search_events")
            .select("id", count="exact", head=True)
            .not_.is_("user_id", "null")
            .gte("created_at", since)
            .execute()
        )
        return int(res.count or 0)
    except Exception:
        try:
            res = (
                sb.table("search_events")
                .select("id", count="exact")
                .not_.is_("user_id", "null")
                .gte("created_at", since)
                .limit(1)
                .execute()
            )
            return int(res.count or 0)
        except Exception:
            return 0


def _count_gte(sb, table: str, col: str, since: str, **eq) -> int:
    try:
        q = sb.table(table).select("id", count="exact", head=True).gte(col, since)
        for k, v in eq.items():
            q = q.eq(k, v)
        return int(q.execute().count or 0)
    except TypeError:
        try:
            q = sb.table(table).select("id", count="exact").gte(col, since)
            for k, v in eq.items():
                q = q.eq(k, v)
            return int(q.limit(1).execute().count or 0)
        except Exception:
            return 0
    except Exception:
        return 0


def _run_parallel(jobs: Dict[str, Any]) -> Dict[str, Any]:
    """jobs: name -> callable. Returns name -> result (or exception)."""
    out: Dict[str, Any] = {}
    futs = {_POOL.submit(fn): name for name, fn in jobs.items()}
    for fut in as_completed(futs):
        name = futs[fut]
        try:
            out[name] = fut.result()
        except Exception as e:
            out[name] = e
    return out


def _build_stats_inscrits() -> Dict[str, Any]:
    sb = _svc()
    parts = _run_parallel(
        {
            "total": lambda: _count_head(sb),
            "onboarded": lambda: _count_head(sb, onboarding_completed=True),
        }
    )
    total = int(parts.get("total") or 0) if not isinstance(parts.get("total"), Exception) else 0
    onboarded = (
        int(parts.get("onboarded") or 0)
        if not isinstance(parts.get("onboarded"), Exception)
        else 0
    )
    if onboarded == 0 and total > 0:
        try:
            onboarded = _count_head(sb, last_onboarding_step="done")
        except Exception:
            pass
    pending = max(0, total - onboarded)
    pct = round(100.0 * onboarded / total, 1) if total else 0.0
    return {
        "ok": True,
        "total": total,
        "onboarded": onboarded,
        "pending": pending,
        "onboarded_pct": pct,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


def stats_inscrits(force: bool = False) -> Dict[str, Any]:
    return swr(
        "admin_inscrits_stats_v2",
        _build_stats_inscrits,
        ttl_sec=60,
        stale_sec=240,
        force=force,
    )


def _parcours_contenu(sb) -> Dict[str, Any]:
    """Admin parcours totals + breakdown by city (light select, no full items)."""
    empty = {
        "parcours_published": 0,
        "parcours_draft": 0,
        "parcours_retired": 0,
        "parcours_total": 0,
        "parcours_by_city": [],
    }
    try:
        res = (
            sb.table("itineraries")
            .select("id,city_slug,status")
            .eq("author_kind", "admin")
            .limit(2000)
            .execute()
        )
        rows = list(res.data or [])
    except Exception:
        return empty

    by_city: Dict[str, int] = {}
    pub = draft = retired = 0
    for r in rows:
        st = str(r.get("status") or "").strip().lower()
        if st == "published":
            pub += 1
        elif st == "draft":
            draft += 1
        elif st == "retired":
            retired += 1
        city = str(r.get("city_slug") or "").strip().lower() or "(sans ville)"
        by_city[city] = by_city.get(city, 0) + 1

    by_city_list = sorted(
        [{"city": city, "n": n} for city, n in by_city.items()],
        key=lambda x: (-int(x["n"]), str(x["city"])),
    )
    return {
        "parcours_published": pub,
        "parcours_draft": draft,
        "parcours_retired": retired,
        "parcours_total": len(rows),
        "parcours_by_city": by_city_list,
    }


def _build_dashboard(days: int) -> Dict[str, Any]:
    """Accueil léger : counts HEAD + contenu parcours (total / ville)."""
    t0 = time.perf_counter()
    sb = _svc()
    now = datetime.now(timezone.utc)
    since7 = (now - timedelta(days=7)).isoformat()
    since1 = (now - timedelta(days=1)).isoformat()

    parts = _run_parallel(
        {
            "stats": _build_stats_inscrits,
            "new_7d": lambda: _count_gte(sb, "user_profiles", "created_at", since7),
            "new_24h": lambda: _count_gte(sb, "user_profiles", "created_at", since1),
            "contenu": lambda: _parcours_contenu(sb),
            "searches": lambda: _inscrits_search_total(sb),
            "searches_7d": lambda: _count_user_searches_since(sb, since7),
            "origins": lambda: _origin_coverage(sb),
        }
    )

    def _ok(name: str, default: Any) -> Any:
        v = parts.get(name, default)
        return default if isinstance(v, Exception) else v

    base = _ok("stats", {"total": 0, "onboarded": 0, "pending": 0, "onboarded_pct": 0})
    total = int(base.get("total") or 0)
    onboarded = int(base.get("onboarded") or 0)
    pending = int(base.get("pending") or 0)
    new_7d = int(_ok("new_7d", 0) or 0)
    new_24h = int(_ok("new_24h", 0) or 0)
    searches = int(_ok("searches", 0) or 0)
    searches_7d = int(_ok("searches_7d", 0) or 0)
    origins = _ok("origins", {"with_city": 0, "with_airport": 0})
    if not isinstance(origins, dict):
        origins = {"with_city": 0, "with_airport": 0}
    with_city = int(origins.get("with_city") or 0)
    with_airport = int(origins.get("with_airport") or 0)
    contenu = _ok(
        "contenu",
        {
            "parcours_published": 0,
            "parcours_draft": 0,
            "parcours_retired": 0,
            "parcours_total": 0,
            "parcours_by_city": [],
        },
    )
    if not isinstance(contenu, dict):
        contenu = _parcours_contenu(sb)

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    return {
        "ok": True,
        "days": days,
        "generated_at": now.isoformat(),
        "elapsed_ms": elapsed_ms,
        "kpis": {
            "total": total,
            "onboarded": onboarded,
            "pending": pending,
            "onboarded_pct": base.get("onboarded_pct", 0),
            "new_24h": new_24h,
            "new_7d": new_7d,
            "onboarded_in_window": 0,
            "pending_stale_7d": 0,
            "lag_hours_avg": None,
            "lag_hours_p50": None,
            "conversion_7d_pct": None,
            "signups_7d": new_7d,
            "onboarded_7d": 0,
            "searches": searches,
            "searches_7d": searches_7d,
            "with_city": with_city,
            "with_airport": with_airport,
        },
        "series": [],
        "top_cities": [],
        "top_airports": [],
        "contenu": {
            "parcours_published": int(contenu.get("parcours_published") or 0),
            "parcours_draft": int(contenu.get("parcours_draft") or 0),
            "parcours_retired": int(contenu.get("parcours_retired") or 0),
            "parcours_total": int(contenu.get("parcours_total") or 0),
            "parcours_by_city": list(contenu.get("parcours_by_city") or []),
        },
    }


def dashboard(days: int = 30, force: bool = False) -> Dict[str, Any]:
    """KPIs Accueil — counts only + SWR (fresh 60s / stale 5min)."""
    days = max(7, min(int(days or 30), 90))
    return swr(
        f"admin_dashboard_v5_kpis_{days}",
        lambda: _build_dashboard(days),
        ttl_sec=60,
        stale_sec=300,
        force=force,
    )


def list_inscrits(
    *,
    page: int = 1,
    page_size: int = 50,
    q: Optional[str] = None,
    onboarding: str = "all",
) -> Dict[str, Any]:
    page = max(1, int(page or 1))
    page_size = max(1, min(int(page_size or 50), 100))
    onboarding = (onboarding or "all").lower()
    if onboarding not in ("all", "done", "pending"):
        onboarding = "all"

    sb = _svc()
    # Profiles parfois créés sans email/nom — recopier depuis auth.users
    try:
        auth_by_id = _auth_index(sb)
        existing = (
            sb.table("user_profiles")
            .select("id,email,full_name,avatar_url")
            .limit(500)
            .execute()
            .data
            or []
        )
        for raw in existing:
            hydrated = _hydrate_profile_row(raw, auth_by_id.get(str(raw.get("id") or "")))
            _backfill_profile_from_auth(sb, raw, hydrated)
    except Exception:
        auth_by_id = {}
    # Stats from cache only — never block list on fresh counts
    stats = stats_inscrits(force=False)

    def _query(select_cols: str):
        query = sb.table("user_profiles").select(select_cols, count="exact")
        if q and q.strip():
            qs = q.strip().replace(",", " ")
            query = query.or_(
                f"email.ilike.%{qs}%,full_name.ilike.%{qs}%,display_name.ilike.%{qs}%"
            )
        if onboarding == "done":
            query = query.eq("onboarding_completed", True)
        elif onboarding == "pending":
            query = query.eq("onboarding_completed", False)
        offset = (page - 1) * page_size
        return query.order("created_at", desc=True).range(offset, offset + page_size - 1).execute()

    result = None
    last_err: Optional[Exception] = None
    for cols in _SELECT_FALLBACKS:
        try:
            result = _query(cols)
            last_err = None
            break
        except Exception as e:
            last_err = e
    if result is None:
        return {
            "ok": False,
            "error": str(last_err) if last_err else "Lecture inscrits impossible",
            "users": [],
            "total": 0,
            "page": page,
            "page_size": page_size,
            **{k: stats.get(k) for k in ("onboarded", "pending", "onboarded_pct")},
            "inscrits_total": stats.get("total", 0),
        }
    rows = result.data or []
    total_filtered = int(result.count or len(rows))
    if not auth_by_id:
        auth_by_id = _auth_index(sb)
    user_ids = [str(r.get("id") or "") for r in rows]
    inferred_origins = _latest_origins_by_user(sb, user_ids)
    search_counts = _search_counts_by_user(sb, user_ids)

    users = []
    for raw in rows:
        auth = auth_by_id.get(str(raw.get("id") or ""))
        r = _hydrate_profile_row(raw, auth)
        _backfill_profile_from_auth(sb, raw, r)
        inferred = inferred_origins.get(str(r.get("id") or ""))
        if inferred and not _aeroport_from_row(r):
            _persist_inferred_base(sb, r, inferred)
        done = bool(r.get("onboarding_completed")) or str(
            r.get("last_onboarding_step") or ""
        ).lower() in ("done", "completed")
        users.append(
            {
                "id": r.get("id"),
                "email": r.get("email"),
                "nom": r.get("full_name") or r.get("display_name") or "",
                "inscrit_le": r.get("created_at"),
                "onboarding_fait": done,
                "onboarding_le": r.get("onboarding_completed_at"),
                "ville": _ville_from_row(r),
                "aeroport": _aeroport_from_row(r),
                "searches": int(search_counts.get(str(r.get("id") or ""), 0)),
            }
        )

    return {
        "ok": True,
        "users": users,
        "total": total_filtered,
        "page": page,
        "page_size": page_size,
        "inscrits_total": stats.get("total", 0),
        "onboarded": stats.get("onboarded", 0),
        "pending": stats.get("pending", 0),
        "onboarded_pct": stats.get("onboarded_pct", 0),
        "cached_stats": bool(stats.get("cached")),
    }


_EDITABLE = (
    "full_name",
    "display_name",
    "home_city_slug",
    "home_airport",
    "onboarding_completed",
    "last_onboarding_step",
)


def update_inscrit(user_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    """Met à jour le profil (champs admin autorisés)."""
    from admin_panel.cache import clear_cached

    user_id = (user_id or "").strip()
    if not user_id:
        return {"ok": False, "error": "user_id requis"}

    body: Dict[str, Any] = {}
    for key in _EDITABLE:
        if key not in patch:
            continue
        val = patch.get(key)
        if key == "onboarding_completed":
            body[key] = bool(val)
            if body[key]:
                body.setdefault("last_onboarding_step", "done")
                if "onboarding_completed_at" not in body:
                    body["onboarding_completed_at"] = datetime.now(timezone.utc).isoformat()
            else:
                body["last_onboarding_step"] = None
        elif key in ("full_name", "display_name", "home_city_slug", "home_airport"):
            s = (str(val).strip() if val is not None else "") or None
            body[key] = s
        else:
            body[key] = val

    # Convenience: nom → full_name
    if "nom" in patch and "full_name" not in body:
        body["full_name"] = (str(patch.get("nom") or "").strip() or None)
    if "ville" in patch and "home_city_slug" not in body:
        body["home_city_slug"] = (str(patch.get("ville") or "").strip().lower() or None)
    if "aeroport" in patch and "home_airport" not in body:
        body["home_airport"] = (str(patch.get("aeroport") or "").strip().upper() or None)

    if not body:
        return {"ok": False, "error": "Aucun champ à mettre à jour"}

    sb = _svc()
    try:
        res = sb.table("user_profiles").update(body).eq("id", user_id).execute()
        row = (res.data or [None])[0]
    except Exception as e:
        msg = str(e)
        if "home_city_slug" in msg and "home_city_slug" in body:
            city = body.pop("home_city_slug")
            try:
                current = (
                    sb.table("user_profiles")
                    .select("metadata")
                    .eq("id", user_id)
                    .limit(1)
                    .execute()
                )
                meta = ((current.data or [{}])[0] or {}).get("metadata") or {}
                if not isinstance(meta, dict):
                    meta = {}
                meta = {**meta, "home_city_slug": city}
                body["metadata"] = meta
                res = sb.table("user_profiles").update(body).eq("id", user_id).execute()
                row = (res.data or [None])[0]
            except Exception as e2:
                return {"ok": False, "error": str(e2) or msg}
        else:
            return {"ok": False, "error": msg}

    clear_cached("admin_inscrits")
    clear_cached("admin_dashboard")
    if not row:
        return {"ok": True, "user_id": user_id, "updated": body, "warning": "no_row_returned"}
    return {
        "ok": True,
        "user": {
            "id": row.get("id"),
            "email": row.get("email"),
            "nom": row.get("full_name") or row.get("display_name") or "",
            "inscrit_le": row.get("created_at"),
            "onboarding_fait": bool(row.get("onboarding_completed")),
            "onboarding_le": row.get("onboarding_completed_at"),
            "ville": _ville_from_row(row if isinstance(row, dict) else {}),
            "aeroport": row.get("home_airport"),
        },
    }


def delete_inscrit(user_id: str, *, confirm: str = "") -> Dict[str, Any]:
    """Supprime compte auth + profil (détache bookings). Step-up côté route."""
    from admin_panel.cache import clear_cached

    user_id = (user_id or "").strip()
    if not user_id:
        return {"ok": False, "error": "user_id requis"}
    if (confirm or "").strip().upper() not in ("SUPPRIMER", "DELETE", "YES"):
        return {"ok": False, "error": 'Confirme avec confirm: "SUPPRIMER"'}

    sb = _svc()
    try:
        from routes.user import _best_effort_detach_then_delete_user

        _best_effort_detach_then_delete_user(sb, user_id)
    except Exception as e:
        # Fallback minimal
        try:
            sb.table("user_profiles").delete().eq("id", user_id).execute()
        except Exception as e2:
            return {"ok": False, "error": str(e2) or str(e)}

    try:
        sb.auth.admin.delete_user(user_id)
    except Exception as e:
        # Profile may already be gone; auth delete best-effort
        return {
            "ok": True,
            "deleted": True,
            "auth_warning": str(e),
            "user_id": user_id,
        }

    clear_cached("admin_inscrits")
    clear_cached("admin_dashboard")
    return {"ok": True, "deleted": True, "user_id": user_id}
