"""Growth / conversion / digests health for admin board."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from admin_panel.cache import get_cached, set_cached


def _svc():
    from supabase_client import get_supabase_service_client

    return get_supabase_service_client()


def _iso_days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


def conversion_cohorts(days: int = 28) -> Dict[str, Any]:
    cache_key = f"growth_cohorts_{days}"
    cached = get_cached(cache_key)
    if cached:
        return cached

    sb = _svc()
    since = _iso_days_ago(days)
    signups_by_day: Dict[str, int] = {}
    try:
        res = (
            sb.table("user_profiles")
            .select("id,created_at")
            .gte("created_at", since)
            .limit(5000)
            .execute()
        )
        for row in res.data or []:
            day = str(row.get("created_at") or "")[:10]
            if day:
                signups_by_day[day] = signups_by_day.get(day, 0) + 1
    except Exception:
        pass

    activated = 0
    try:
        eres = (
            sb.table("events")
            .select("user_id,event,created_at")
            .gte("created_at", since)
            .limit(3000)
            .execute()
        )
        users = set()
        for row in eres.data or []:
            name = str(row.get("event") or "")
            if any(x in name for x in ("book", "save", "invite", "itinerary_open", "deal_view")):
                if row.get("user_id"):
                    users.add(row["user_id"])
        activated = len(users)
    except Exception:
        pass

    out = {
        "ok": True,
        "days": days,
        "signups_by_day": [
            {"day": d, "n": signups_by_day[d]} for d in sorted(signups_by_day.keys())
        ],
        "signups_total": sum(signups_by_day.values()),
        "activated_users": activated,
        "activation_rate": round(
            activated / max(1, sum(signups_by_day.values())), 3
        ),
    }
    set_cached(cache_key, out, 45)
    return out


def _collect_users_and_loops(sb, since: str, day_cut: str) -> tuple:
    wau_users = set()
    dau_users = set()
    invites = 0
    shares = 0

    def _ingest(rows, name_keys):
        nonlocal invites, shares
        for row in rows or []:
            uid = row.get("user_id")
            created = str(row.get("created_at") or "")
            if uid:
                wau_users.add(str(uid))
                if created >= day_cut:
                    dau_users.add(str(uid))
            name = ""
            for key in name_keys:
                name = str(row.get(key) or "")
                if name:
                    break
            low = name.lower()
            if "invite" in low:
                invites += 1
            if "share" in low or "viral" in low:
                shares += 1

    try:
        res = (
            sb.table("search_events")
            .select("user_id,created_at")
            .gte("created_at", since)
            .limit(5000)
            .execute()
        )
        _ingest(res.data, ())
    except Exception:
        pass
    try:
        res = (
            sb.table("events")
            .select("user_id,event,created_at")
            .gte("created_at", since)
            .limit(5000)
            .execute()
        )
        _ingest(res.data, ("event",))
    except Exception:
        pass
    return wau_users, dau_users, invites, shares


def growth_kpis() -> Dict[str, Any]:
    cache_key = "growth_kpis_v3"
    cached = get_cached(cache_key)
    if cached:
        return cached

    sb = _svc()
    now = datetime.now(timezone.utc)
    wau_users, dau_users, invites, shares = _collect_users_and_loops(
        sb,
        (now - timedelta(days=7)).isoformat(),
        (now - timedelta(days=1)).isoformat(),
    )

    wau = len(wau_users)
    dau = len(dau_users)
    stickiness = round(100.0 * dau / wau, 1) if wau else 0.0
    out = {
        "ok": True,
        "wau": wau,
        "dau": dau,
        "stickiness": stickiness,
        "invites_7d": invites,
        "shares_7d": shares,
        "virality_proxy": round((invites + shares) / max(1, wau), 3),
        "loops": {
            "invite": invites,
            "share": shares,
        },
    }
    set_cached(cache_key, out, 60)
    return out


def digests_health() -> Dict[str, Any]:
    sb = _svc()
    out: Dict[str, Any] = {
        "ok": True,
        "queued": 0,
        "sent_7d": 0,
        "failed_7d": 0,
        "source_table": None,
    }
    since = _iso_days_ago(7)
    sources: List[str] = []
    sent = 0
    queued = 0
    failed = 0

    try:
        res = (
            sb.table("deal_occasion_alert_sends")
            .select("sent_at,channel")
            .gte("sent_at", since)
            .limit(500)
            .execute()
        )
        sent += len(res.data or [])
        sources.append("deal_occasion_alert_sends")
    except Exception:
        pass

    try:
        res = (
            sb.table("deal_origin_alerts")
            .select("status,last_sent_at")
            .limit(500)
            .execute()
        )
        rows = res.data or []
        sources.append("deal_origin_alerts")
        for row in rows:
            last = str(row.get("last_sent_at") or "")
            status = str(row.get("status") or "").lower()
            if last and last >= since:
                sent += 1
            if status == "active" and not last:
                queued += 1
            if status in ("failed", "error", "bounced"):
                failed += 1
    except Exception:
        pass

    out["sent_7d"] = sent
    out["queued"] = queued
    out["failed_7d"] = failed
    out["source_table"] = " + ".join(sources) if sources else None
    return out


def content_calendar() -> Dict[str, Any]:
    sb = _svc()
    items: List[Dict[str, Any]] = []
    try:
        res = (
            sb.table("itineraries")
            .select("id,title,city,status,published,publish_at,updated_at,created_at")
            .order("updated_at", desc=True)
            .limit(100)
            .execute()
        )
        for row in res.data or []:
            items.append(
                {
                    "id": row.get("id"),
                    "title": row.get("title"),
                    "city": row.get("city"),
                    "status": "published"
                    if row.get("published")
                    else (row.get("status") or "draft"),
                    "when": row.get("publish_at") or row.get("updated_at") or row.get("created_at"),
                    "type": "parcours",
                }
            )
    except Exception as e:
        return {"ok": False, "error": str(e), "items": []}
    return {"ok": True, "items": items}
