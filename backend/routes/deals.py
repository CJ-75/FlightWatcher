"""Deals listing + user liked deals + batch jobs."""
from __future__ import annotations

import hmac
import os
from urllib.parse import parse_qs
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from deals.cron_auth import require_cron
from deals.provider import get_deal_provider
from supabase_deps import (
    SUPABASE_AVAILABLE,
    get_supabase_client,
    get_supabase_service_client,
    get_user_id_from_token,
    optional_auth,
)

router = APIRouter()


class LikeDealRequest(BaseModel):
    """Snapshot of the deal at like time (legacy + LiteAPI fields)."""
    id: str
    title: str
    city: str
    country: str
    image_url: str = ""
    price_per_person: float
    currency: str = "EUR"
    nights: int = 1
    departure_airport: str
    dates: Dict[str, Any]
    hotel_name: Optional[str] = None
    hotel_stars: Optional[int] = None
    board: Optional[str] = None
    highlights: List[str] = Field(default_factory=list)
    description: str = ""
    provider: str = "mock"
    booking_url: str = ""
    badge: Optional[str] = None
    deal_key: Optional[str] = None
    origin_iata: Optional[str] = None
    destination: Optional[str] = None
    window_kind: Optional[str] = None
    window_id: Optional[str] = None
    adults: Optional[int] = None
    flight: Optional[Dict[str, Any]] = None
    hotel: Optional[Dict[str, Any]] = None
    price_breakdown: Optional[Dict[str, Any]] = None
    ssp_source: Optional[str] = None
    flags: Optional[Dict[str, Any]] = None
    alt_hotels: Optional[List[Dict[str, Any]]] = None
    fetched_at: Optional[str] = None


def _require_user(request: Request) -> str:
    user_id = get_user_id_from_token(request)
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentification requise")
    return user_id


def _svc():
    if not SUPABASE_AVAILABLE:
        raise HTTPException(status_code=503, detail="Supabase n'est pas configuré")
    client = get_supabase_service_client() or get_supabase_client()
    if not client:
        raise HTTPException(status_code=503, detail="Client Supabase indisponible")
    return client


def _row_to_liked(row: dict) -> dict:
    deal = row.get("deal_data") or {}
    if isinstance(deal, dict) and not deal.get("id"):
        deal = {**deal, "id": row["deal_id"]}
    return {
        "id": row["id"],
        "deal_id": row["deal_id"],
        "deal_key": row.get("deal_key") or (deal.get("deal_key") if isinstance(deal, dict) else None),
        "deal": deal,
        "created_at": row.get("created_at"),
    }


@router.get("/api/deals/metrics")
async def deals_metrics(authorization: Optional[str] = Header(None)):
    """
    Observability snapshot (L11): latences process, caches, funnel bookings, go/no-go.
    Protégé par CRON_SECRET (ou service role côté ops).
    """
    require_cron(authorization)
    try:
        from deals.metrics import collect_deals_metrics

        supabase = None
        try:
            supabase = _svc()
        except HTTPException:
            supabase = None
        return collect_deals_metrics(supabase)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals")
async def list_deals(
    origin: Optional[str] = Query(
        None,
        description="IATA départ (un ou plusieurs: BVA ou CDG,ORY,BVA)",
    ),
    destination: Optional[str] = Query(
        None,
        description="IATA arrivée / ville (ex. CIA ou FCO,CIA — expand served_city)",
    ),
    adults: Optional[int] = Query(None, ge=1, le=6),
    window: Optional[str] = Query(None, description="FRI_SUN | SAT_MON"),
    max_pp: Optional[float] = Query(None, ge=0, description="Budget max € / pers."),
    occasion: Optional[str] = Query(
        None,
        description="Occasion slug (ex. moins-200, hiver-soleil) — filtre occasion_tags",
    ),
    duration: Optional[str] = Query(
        None,
        description="weekend | short | week — weekend = Fri→Sun + 1–3 nights",
    ),
    limit: Optional[int] = Query(
        36,
        ge=1,
        le=120,
        description="Taille du mur (défaut 36, max 120). Teaser peut demander <30.",
    ),
):
    """List deals. Cache-only when DEALS_PROVIDER=liteapi; community when DEALS_SOURCE=community."""
    try:
        from airports_catalog import strip_excluded_departure

        if origin:
            origin = strip_excluded_departure(origin) or origin
        provider = get_deal_provider()
        return provider.list_deals(
            origin=origin,
            destination=destination,
            adults=adults,
            window=window,
            max_pp=max_pp,
            occasion=occasion,
            duration=duration,
            limit=limit,
        )
    except NotImplementedError as e:
        raise HTTPException(status_code=501, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/occasions")
async def list_deal_occasions(
    origin: Optional[str] = Query(None, description="IATA départ (optionnel)"),
    destination: Optional[str] = Query(None, description="IATA arrivée (optionnel)"),
    adults: Optional[int] = Query(2, ge=1, le=6),
    duration: Optional[str] = Query(
        None, description="weekend | short | week — align chip counts with wall"
    ),
):
    """v4 Occasions Lot C — chips with ≥3 deals (main ≤6 + more)."""
    try:
        from airports_catalog import strip_excluded_departure
        from deals.occasions_api import list_active_occasions

        if origin:
            origin = strip_excluded_departure(origin) or origin

        supabase = None
        if SUPABASE_AVAILABLE:
            supabase = get_supabase_service_client() or get_supabase_client()
        if not supabase:
            return {
                "ok": True,
                "main": [],
                "more": [],
                "min_deals": 3,
                "origin": origin,
            }
        return list_active_occasions(
            supabase,
            origin=origin,
            destination=destination,
            adults=int(adults or 2),
            duration=duration,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class OriginAlertSignupRequest(BaseModel):
    email: str
    origin_iata: str
    origin_label: Optional[str] = None
    locale: Optional[str] = "fr"


@router.post("/api/deals/origin-alerts")
async def signup_origin_alert(body: OriginAlertSignupRequest):
    """v4 Lot E — weekly deals from origin city (no account). Apply SQL migration first."""
    try:
        from airports_catalog import strip_excluded_departure
        from deals.origin_alerts import signup_origin_alert as do_signup

        supabase = None
        try:
            supabase = _svc()
        except HTTPException:
            raise
        origin_iata = strip_excluded_departure(body.origin_iata) or body.origin_iata
        result = do_signup(
            supabase,
            email=body.email,
            origin_iata=origin_iata,
            origin_label=body.origin_label,
            locale=body.locale or "fr",
        )
        if not result.get("ok"):
            err = result.get("error") or "error"
            code = 400 if err in ("invalid_email", "invalid_origin") else 500
            raise HTTPException(status_code=code, detail=err)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/calendar")
async def get_calendar():
    """Retired — use community deals browse + Search combo wizard."""
    raise HTTPException(
        status_code=410,
        detail="Calendrier deals retiré — utilise l’onglet Deals ou Search",
    )


@router.get("/api/liked-deals")
@optional_auth
async def list_liked_deals(request: Request):
    """List deals liked by the current user."""
    user_id = _require_user(request)
    try:
        supabase = _svc()
        result = (
            supabase.table("liked_deals")
            .select("id,deal_id,deal_data,created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )
        return [_row_to_liked(row) for row in (result.data or [])]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur liked_deals: {str(e)}")


@router.get("/api/liked-deals/ids")
@optional_auth
async def list_liked_deal_ids(request: Request):
    """Lightweight list of liked deal ids for the current user."""
    user_id = _require_user(request)
    try:
        supabase = _svc()
        result = (
            supabase.table("liked_deals")
            .select("deal_id")
            .eq("user_id", user_id)
            .execute()
        )
        return [row["deal_id"] for row in (result.data or [])]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur liked_deals: {str(e)}")


@router.post("/api/liked-deals")
@optional_auth
async def like_deal(body: LikeDealRequest, request: Request):
    """Like (favorite) a deal for the current user."""
    user_id = _require_user(request)
    deal_id = (body.id or "").strip()
    if not deal_id:
        raise HTTPException(status_code=400, detail="deal id requis")

    try:
        supabase = _svc()
        existing = (
            supabase.table("liked_deals")
            .select("*")
            .eq("user_id", user_id)
            .eq("deal_id", deal_id)
            .limit(1)
            .execute()
        )
        if existing.data:
            return _row_to_liked(existing.data[0])

        deal_data = body.model_dump()
        row = {
            "user_id": user_id,
            "deal_id": deal_id,
            "deal_data": deal_data,
        }
        deal_key = (body.deal_key or "").strip() or None
        if deal_key:
            row["deal_key"] = deal_key

        result = (
            supabase.table("liked_deals")
            .insert(row)
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=500, detail="Erreur lors du like")
        liked = _row_to_liked(result.data[0])
        # L10: auto-enable price alert when deal_key present
        if deal_key:
            try:
                from deals.price_alerts import upsert_alert_for_like

                upsert_alert_for_like(
                    supabase,
                    user_id=user_id,
                    deal_key=deal_key,
                    price_pp=float(body.price_per_person or 0),
                )
            except Exception:
                pass
        return liked
    except HTTPException:
        raise
    except Exception as e:
        # Column deal_key may not exist yet — retry without it
        msg = str(e)
        if "deal_key" in msg.lower():
            try:
                supabase = _svc()
                result = (
                    supabase.table("liked_deals")
                    .insert({
                        "user_id": user_id,
                        "deal_id": deal_id,
                        "deal_data": body.model_dump(),
                    })
                    .execute()
                )
                if result.data:
                    return _row_to_liked(result.data[0])
            except Exception as e2:
                raise HTTPException(status_code=500, detail=f"Erreur liked_deals: {str(e2)}")
        raise HTTPException(status_code=500, detail=f"Erreur liked_deals: {msg}")


@router.delete("/api/liked-deals/{deal_id}")
@optional_auth
async def unlike_deal(deal_id: str, request: Request):
    """Remove a liked deal for the current user."""
    user_id = _require_user(request)
    try:
        supabase = _svc()
        try:
            from deals.price_alerts import delete_alert_for_unlike

            delete_alert_for_unlike(supabase, user_id=user_id, deal_id=deal_id)
        except Exception:
            pass
        supabase.table("liked_deals").delete().eq("user_id", user_id).eq(
            "deal_id", deal_id
        ).execute()
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur liked_deals: {str(e)}")


@router.post("/api/deals/jobs/seed-destinations")
async def job_seed_destinations(authorization: Optional[str] = Header(None)):
    """Upsert the 10 curated destinations (no LiteAPI call)."""
    require_cron(authorization)
    try:
        from deals.hotel_pool import upsert_destinations

        supabase = _svc()
        rows = upsert_destinations(supabase)
        return {"upserted": len(rows), "slugs": [r.get("slug") for r in rows]}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/bootstrap-hotel-pools")
async def job_bootstrap_hotel_pools(
    authorization: Optional[str] = Header(None),
    slug: Optional[str] = Query(None, description="Limiter à une destination (slug)"),
):
    """
    Mensuel / manuel : seed destinations + rebuild hotel_pool via LiteAPI /data/hotels.
    Requires LITEAPI_API_KEY_* and service role Supabase.
    """
    require_cron(authorization)
    try:
        from deals.hotel_pool import bootstrap_hotel_pools
        from deals.liteapi_config import load_deals_config

        cfg = load_deals_config()
        if not cfg.api_key:
            raise HTTPException(
                status_code=503,
                detail="Clé LiteAPI manquante (LITEAPI_API_KEY_SANDBOX ou _PROD)",
            )
        supabase = _svc()
        slugs = [slug] if slug else None
        summary = bootstrap_hotel_pools(supabase, cfg=cfg, slugs=slugs)
        return summary
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/refresh-deal-flights")
async def job_refresh_deal_flights(authorization: Optional[str] = Header(None)):
    """Retired with deal_flight_cache — community uses deals_active + Search live."""
    require_cron(authorization)
    raise HTTPException(status_code=410, detail="Job deal_flight_cache retiré")


@router.post("/api/deals/jobs/refresh-hotel-rates")
async def job_refresh_hotel_rates(
    authorization: Optional[str] = Header(None),
    slug: Optional[str] = Query(None, description="Limiter à une destination (slug)"),
    force: bool = Query(False, description="Ignorer TTL / is_due"),
):
    """
    Remplit hotel_rates_cache (LiteAPI /hotels/rates + scoring SSP).
    Skip si pas de vol en cache. Protégé par CRON_SECRET.
    """
    require_cron(authorization)
    try:
        from deals.hotel_rates import refresh_hotel_rates
        from deals.liteapi_config import load_deals_config

        cfg = load_deals_config()
        if not cfg.api_key:
            raise HTTPException(
                status_code=503,
                detail="Clé LiteAPI manquante (LITEAPI_API_KEY_SANDBOX ou _PROD)",
            )
        supabase = _svc()
        slugs = [slug] if slug else None
        summary = refresh_hotel_rates(
            supabase, cfg=cfg, slugs=slugs, force=force
        )
        # L10: after rates refresh, check liked-deal price drops
        try:
            from deals.price_alerts import run_price_alerts

            summary["price_alerts"] = run_price_alerts(supabase)
        except Exception as e:
            summary["price_alerts_error"] = str(e)
        return summary
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/send-origin-alert-digests")
async def job_send_origin_alert_digests(
    authorization: Optional[str] = Header(None),
    dry_run: bool = Query(False),
    force: bool = Query(False, description="Ignore 6-day cooldown"),
):
    """v4 Lot E — weekly digests for deal_origin_alerts (cron Thursday)."""
    require_cron(authorization)
    try:
        from deals.origin_alerts import run_origin_alert_digests

        return run_origin_alert_digests(_svc(), dry_run=dry_run, force=force)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/send-occasion-digests")
async def job_send_occasion_digests(
    authorization: Optional[str] = Header(None),
    dry_run: bool = Query(False),
    force: bool = Query(False, description="Ignore 7-day cooldown"),
):
    """v4 Occasions Lot F — seasonal email + Expo push (≤1/week, ≥3 deals)."""
    require_cron(authorization)
    try:
        from deals.occasion_alerts import run_occasion_digests

        return run_occasion_digests(_svc(), dry_run=dry_run, force=force)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class PushTokenRegisterRequest(BaseModel):
    token: str
    platform: Optional[str] = None
    locale: Optional[str] = "fr"
    origin_iata: Optional[str] = None
    notif_group: Optional[bool] = None
    notif_pops: Optional[bool] = None


@router.post("/api/deals/push-tokens")
async def register_push_token(
    request: Request,
    body: PushTokenRegisterRequest,
):
    """Register Expo push token (V1 group + pops). Auth optional but preferred."""
    tok = (body.token or "").strip()
    if len(tok) < 8:
        raise HTTPException(status_code=400, detail="invalid_token")
    user_id = None
    try:
        user_id = get_user_id_from_token(request)
    except Exception:
        user_id = None
    supabase = get_supabase_service_client() or get_supabase_client()
    if not supabase:
        raise HTTPException(status_code=503, detail="no_supabase")
    from datetime import datetime, timezone

    row = {
        "token": tok,
        "platform": (body.platform or "")[:32] or None,
        "locale": (body.locale or "fr")[:5],
        "origin_iata": (body.origin_iata or "").strip().upper()[:64] or None,
        "active": True,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if body.notif_group is not None:
        row["notif_group"] = bool(body.notif_group)
    if body.notif_pops is not None:
        row["notif_pops"] = bool(body.notif_pops)
    if user_id:
        row["user_id"] = user_id
    try:
        supabase.table("push_tokens").upsert(row, on_conflict="token").execute()
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/check-price-alerts")
async def job_check_price_alerts(
    authorization: Optional[str] = Header(None),
    dry_run: bool = Query(False, description="Ne pas envoyer / maj baselines"),
):
    """Compare liked deals vs cache ; email si baisse ≥ seuil (défaut 8 %). CRON_SECRET."""
    require_cron(authorization)
    try:
        from deals.price_alerts import run_price_alerts

        supabase = _svc()
        return run_price_alerts(supabase, dry_run=dry_run)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/refresh-deal-calendar")
async def job_refresh_deal_calendar(authorization: Optional[str] = Header(None)):
    """Retired with deal_calendar_cache."""
    require_cron(authorization)
    raise HTTPException(status_code=410, detail="Job calendrier deals retiré")


# ——— Deals v3 community jobs ———


@router.post("/api/deals/jobs/seed-city-mapping")
async def job_seed_city_mapping(authorization: Optional[str] = Header(None)):
    """D0: upsert served_cities + airport_city_mapping from CITY_FR_BY_IATA."""
    require_cron(authorization)
    try:
        from deals.city_mapping import upsert_city_mapping

        return upsert_city_mapping(_svc())
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/build-seed-catalog")
async def job_build_seed_catalog(authorization: Optional[str] = Header(None)):
    """D2: auto-generate top seed cities (no manual list)."""
    require_cron(authorization)
    try:
        from deals.seed_catalog import build_seed_catalog

        return build_seed_catalog(_svc())
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/seed-scan")
async def job_seed_scan(
    authorization: Optional[str] = Header(None),
    dry_run: bool = Query(False),
):
    """D2: scan seed catalog into price_observations (budget/day)."""
    require_cron(authorization)
    try:
        from deals.seed_catalog import seed_scan

        return seed_scan(_svc(), dry_run=dry_run)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/warm-origin")
async def warm_origin_ondemand(
    origin: str = Query(..., min_length=3, max_length=3, description="IATA départ"),
    sync: bool = Query(False, description="Si true, attend la fin du lean scan"),
):
    """
    Cold-fill Travelpayouts for an empty/non-FR origin (lean ~15–20 dest × 2 fenêtres).
    Default async; persists observations then promote. UI soft-fallback covers wait.
    """
    try:
        from deals.origin_ondemand import schedule_origin_warm, warm_origin_flights

        sb = _svc()
        o = origin.strip().upper()
        if sync:
            return warm_origin_flights(sb, o, promote=True)
        return schedule_origin_warm(sb, o, promote=True)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/refresh-baselines")
async def job_refresh_baselines(authorization: Optional[str] = Header(None)):
    """D3: recompute route_price_baselines (30d)."""
    require_cron(authorization)
    try:
        from deals.baselines import refresh_route_baselines

        return refresh_route_baselines(_svc())
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/promote-deals")
async def job_promote_deals(authorization: Optional[str] = Header(None)):
    """D4: promote → refresh-deal-rates → materialize wall (read path stays cheap)."""
    require_cron(authorization)
    try:
        from deals.community_list import invalidate_list_cache
        from deals.materialize_wall import materialize_deals_wall
        from deals.promote import promote_deals
        from deals.refresh_deal_rates import refresh_deal_rates

        sb = _svc()
        summary = promote_deals(sb) or {}
        try:
            summary["refresh_deal_rates"] = refresh_deal_rates(sb)
        except Exception as e:
            summary["refresh_deal_rates_error"] = str(e)
        try:
            summary["materialize_wall"] = materialize_deals_wall(sb)
        except Exception as e:
            summary["materialize_wall_error"] = str(e)
        invalidate_list_cache()
        return summary
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/refresh-deal-rates")
async def job_refresh_deal_rates(
    authorization: Optional[str] = Header(None),
    force: bool = Query(False, description="Ignorer TTL / is_due"),
):
    """v3.3 Lot B: rates for deals_active real dates (FREE windows) + materialize."""
    require_cron(authorization)
    try:
        from deals.community_list import invalidate_list_cache
        from deals.materialize_wall import materialize_deals_wall
        from deals.refresh_deal_rates import refresh_deal_rates

        sb = _svc()
        summary = refresh_deal_rates(sb, force=force) or {}
        try:
            summary["materialize_wall"] = materialize_deals_wall(sb, force=force)
        except Exception as e:
            summary["materialize_wall_error"] = str(e)
        invalidate_list_cache()
        return summary
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/materialize-wall")
async def job_materialize_wall(
    authorization: Optional[str] = Header(None),
    force: bool = Query(False),
):
    """Write hotel_top3 onto deals_active from rates/pool (no LiteAPI)."""
    require_cron(authorization)
    try:
        from deals.materialize_wall import materialize_deals_wall

        return materialize_deals_wall(_svc(), force=force)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/backfill-pool-photos")
async def job_backfill_pool_photos(
    authorization: Optional[str] = Header(None),
    dry_run: bool = Query(False),
    limit: int = Query(500, ge=1, le=2000),
):
    """v3.3 Lot A: fill hotel_pool.main_photo from raw when empty."""
    require_cron(authorization)
    try:
        from deals.pool_photos import backfill_pool_photos

        return backfill_pool_photos(_svc(), limit=limit, dry_run=dry_run)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/wall-health")
async def job_wall_health(authorization: Optional[str] = Header(None)):
    """v3.3 Lot D: evaluate invariants (+ optional email)."""
    require_cron(authorization)
    try:
        from deals.health import collect_wall_health, maybe_send_health_email

        sb = _svc()
        health = collect_wall_health(sb)
        health["email"] = maybe_send_health_email(sb, health)
        return health
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/jobs/wall-funnel-diag")
async def job_wall_funnel_diag(
    authorization: Optional[str] = Header(None),
    origin: Optional[str] = None,
    hours: float = 48.0,
):
    """
    Phase 0 — funnel counts (obs → promote → active → wall) + single verdict A–F.
    Protégé par CRON_SECRET.
    """
    require_cron(authorization)
    try:
        from deals.wall_funnel_diag import collect_wall_funnel

        return collect_wall_funnel(
            _svc(),
            origin=(origin or "").strip() or None,
            hours=float(hours or 48),
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/revalidate-deals")
async def job_revalidate_deals(authorization: Optional[str] = Header(None)):
    """D5: background flight revalidation for deals_active."""
    require_cron(authorization)
    try:
        from deals.revalidate_community import revalidate_deals

        return revalidate_deals(_svc())
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/archive-trip-drafts")
async def job_archive_trip_drafts(authorization: Optional[str] = Header(None)):
    """Archive expired anonymous Mon voyage drafts."""
    require_cron(authorization)
    try:
        from deals.my_trips import archive_expired_drafts

        return archive_expired_drafts(_svc())
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/cached-kill-switch")
async def job_cached_kill_switch(authorization: Optional[str] = Header(None)):
    """Lot C4: auto-disable cached deals if honesty KPIs fail (7d)."""
    require_cron(authorization)
    try:
        from deals.click_checks import run_cached_kill_switch

        return run_cached_kill_switch(_svc())
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class FlightClickRequest(BaseModel):
    deal_key: str
    verification_level: str = "live"
    displayed_pp: Optional[float] = None
    checked_pp: Optional[float] = None
    outcome: str = "unknown"
    source: str = "deals"
    draft_token: Optional[str] = None
    partner: Optional[str] = None


class FlightClickFeedbackRequest(BaseModel):
    feedback: str  # same | higher | gone
    check_id: Optional[str] = None
    draft_token: Optional[str] = None
    deal_key: Optional[str] = None


@router.post("/api/deals/flight-click")
async def flight_click(body: FlightClickRequest):
    """Lot C2: record outbound flight click (+ optional price check)."""
    try:
        from deals.click_checks import record_flight_click

        return record_flight_click(
            _svc(),
            deal_key=body.deal_key,
            verification_level=body.verification_level,
            displayed_pp=body.displayed_pp,
            checked_pp=body.checked_pp,
            outcome=body.outcome,
            source=body.source,
            draft_token=body.draft_token,
            partner=body.partner,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/flight-click/feedback")
async def flight_click_feedback(body: FlightClickFeedbackRequest):
    """Lot C3: user tap after partner tab — same / higher / gone (cached)."""
    try:
        from deals.click_checks import record_user_feedback

        return record_user_feedback(
            _svc(),
            check_id=body.check_id,
            draft_token=body.draft_token,
            deal_key=body.deal_key,
            feedback=body.feedback,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class RevalidateFlightRequest(BaseModel):
    adults: int = Field(2, ge=1, le=6)


@router.post("/api/deals/{deal_key}/revalidate-flight")
async def revalidate_flight_endpoint(deal_key: str, body: RevalidateFlightRequest):
    """Lot D3: live deal price check with N passengers."""
    try:
        from deals.revalidate_flight import revalidate_flight_for_passengers

        return revalidate_flight_for_passengers(
            _svc(), deal_key, adults=body.adults
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/my-trip/{draft_token}/revalidate-flight")
async def revalidate_my_trip_flight_endpoint(draft_token: str):
    """Soft live flight price refresh for Mon voyage (Bookings / TripSummary)."""
    try:
        from deals.revalidate_flight import revalidate_my_trip_flight

        out = revalidate_my_trip_flight(_svc(), draft_token)
        if out.get("error") == "not_found":
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        return out
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/jobs/seed-baggage-policies")
async def job_seed_baggage(authorization: Optional[str] = Header(None)):
    require_cron(authorization)
    try:
        from deals.airport_display import upsert_airport_distances
        from deals.baggage import upsert_baggage_policies

        sb = _svc()
        return {
            "baggage": upsert_baggage_policies(sb),
            "distances": upsert_airport_distances(sb),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class ComposeHotelRequest(BaseModel):
    checkin: str
    checkout: str
    iata: Optional[str] = None
    city: Optional[str] = None
    adults: int = Field(2, ge=1, le=6)
    fetch: bool = False


@router.post("/api/deals/compose-hotel")
async def compose_hotel_endpoint(body: ComposeHotelRequest):
    """D0/L13: city name first, hotel details when ready."""
    try:
        from deals.compose_hotel import compose_hotel

        return compose_hotel(
            _svc(),
            checkin=body.checkin,
            checkout=body.checkout,
            iata=body.iata,
            city=body.city,
            adults=body.adults,
            fetch_if_miss=body.fetch,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class MyTripDraftRequest(BaseModel):
    deal_key: Optional[str] = None
    origin_iata: Optional[str] = None
    departure_airport: Optional[str] = None
    destination: Optional[str] = None
    city: Optional[str] = None
    dates: Dict[str, Any] = Field(default_factory=dict)
    adults: int = Field(2, ge=1, le=6)
    flight: Optional[Dict[str, Any]] = None
    hotel: Optional[Dict[str, Any]] = None
    price_per_person: Optional[float] = None
    booking_url: Optional[str] = None
    baggage_line: Optional[str] = None
    route_hint: Optional[str] = None
    price_pax_note: Optional[str] = None
    # Open hotel switcher on Mon voyage after create
    compose_hotel: Optional[bool] = None
    payload: Optional[Dict[str, Any]] = None


@router.post("/api/deals/my-trip")
@optional_auth
async def create_my_trip(request: Request, payload: MyTripDraftRequest):
    """
    Create anonymous « Mon voyage » draft (booking-oriented).
    Auth optional — claim later to save / invite / pay.
    """
    import time

    t0 = time.perf_counter()
    try:
        from deals.my_trips import create_draft

        user_id = get_user_id_from_token(request)
        data = payload.payload or payload.model_dump(exclude={"payload"})
        draft = create_draft(
            _svc(),
            payload=data,
            user_id=user_id,
            deal_key=payload.deal_key,
            source_kind="deal",
        )
        ms = int((time.perf_counter() - t0) * 1000)
        if ms >= 400:
            print(
                f"⚠️ create_my_trip SLOW ms={ms} deal_key="
                f"{payload.deal_key or (data or {}).get('deal_key')}"
            )
        return draft
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/my-trip/{draft_token}")
async def get_my_trip(draft_token: str):
    try:
        from deals.my_trips import get_draft

        row = get_draft(_svc(), draft_token, touch_view=True)
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable ou expiré")
        # Normalize like execution-draft — hotel may live only in payload.
        if isinstance(row, dict) and not row.get("hotel"):
            payload = row.get("payload") or {}
            if isinstance(payload, dict) and payload.get("hotel"):
                row = {**row, "hotel": payload.get("hotel")}
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/my-trip/{draft_token}/claim")
async def claim_my_trip(draft_token: str, request: Request):
    """Attach draft to logged-in user (save / invite / pay)."""
    user_id = _require_user(request)
    try:
        from deals.my_trips import claim_draft

        row = claim_draft(_svc(), draft_token, user_id)
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class MyTripHotelRequest(BaseModel):
    hotel: Optional[Dict[str, Any]] = None
    price_per_person: Optional[float] = None


@router.patch("/api/deals/my-trip/{draft_token}/hotel")
async def update_my_trip_hotel(draft_token: str, body: MyTripHotelRequest):
    """Switch / set hotel on a Mon voyage draft (flight unchanged). Price is server-side."""
    try:
        from deals.my_trips import update_draft_hotel

        row = update_draft_hotel(
            _svc(),
            draft_token,
            hotel=body.hotel,
            # body.price_per_person intentionally ignored
        )
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        return row
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class MyTripComposeOptionsRequest(BaseModel):
    options: List[Dict[str, Any]] = Field(default_factory=list)
    night_cap: Optional[float] = None
    city: Optional[str] = None


@router.patch("/api/deals/my-trip/{draft_token}/compose-options")
async def save_my_trip_compose_options(
    draft_token: str, body: MyTripComposeOptionsRequest
):
    """Persist the compose hotel list so reload shows the same offers."""
    try:
        from deals.my_trips import save_compose_options

        row = save_compose_options(
            _svc(),
            draft_token,
            options=body.options or [],
            night_cap=body.night_cap,
            city=body.city,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class MyTripEmailRequest(BaseModel):
    email: str
    consent: bool = False


@router.post("/api/deals/my-trip/{draft_token}/email")
async def email_my_trip(draft_token: str, body: MyTripEmailRequest):
    """Lot F — send /trip/:token via Resend (consent required, no account)."""
    try:
        from deals.my_trips import send_draft_email

        result = send_draft_email(
            _svc(),
            draft_token,
            email=body.email,
            consent=bool(body.consent),
        )
        if not result.get("ok"):
            err = result.get("error") or "failed"
            code = 400
            if err == "not_found":
                code = 404
            elif err == "email_not_sent":
                code = 502
            elif err in (
                "email_rate_limited",
                "draft_rate_limited",
                "global_email_rate_limited",
            ):
                code = 429
            raise HTTPException(status_code=code, detail=err)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/deals/my-trip/{draft_token}/flight-booked")
async def my_trip_flight_booked(draft_token: str):
    """Lot F — « J'ai réservé mon vol ✓ » unlocks hotel step."""
    try:
        from deals.my_trips import mark_flight_booked, record_trip_event

        row = mark_flight_booked(_svc(), draft_token)
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        try:
            record_trip_event(_svc(), draft_token, "flight_booked_yes")
        except Exception:
            pass
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class FlightBookingStatusBody(BaseModel):
    status: str
    provider: Optional[str] = None
    reference: Optional[str] = None


@router.post("/api/deals/my-trip/{draft_token}/flight-booking-status")
async def my_trip_flight_booking_status(
    draft_token: str, body: FlightBookingStatusBody
):
    """Record browser redirect/pending state or a user's airline confirmation."""
    if body.status not in {
        "redirected",
        "pending_partner",
        "user_confirmed",
        "cancelled",
    }:
        raise HTTPException(status_code=400, detail="Statut client non autorisé")
    try:
        from deals.my_trips import record_trip_event, update_flight_booking_status

        row = update_flight_booking_status(
            _svc(),
            draft_token,
            status=body.status,
            provider=body.provider,
            reference=body.reference,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        event = {
            "redirected": "flight_redirected",
            "pending_partner": "flight_partner_pending",
            "user_confirmed": "flight_booked_yes",
            "cancelled": "flight_partner_cancelled",
        }[body.status]
        try:
            record_trip_event(
                _svc(),
                draft_token,
                event,
                meta={"provider": body.provider, "reference": body.reference},
            )
        except Exception:
            pass
        return row
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


async def _travelpayouts_postback_payload(request: Request) -> Dict[str, str]:
    values = {key: value for key, value in request.query_params.items()}
    if request.method == "POST":
        raw = await request.body()
        if raw:
            try:
                parsed = await request.json()
                if isinstance(parsed, dict):
                    values.update(
                        {str(key): str(value) for key, value in parsed.items()}
                    )
            except Exception:
                form = parse_qs(raw.decode("utf-8", errors="ignore"))
                values.update(
                    {key: str(items[-1]) for key, items in form.items() if items}
                )
    return values


@router.get("/api/webhooks/travelpayouts/flight-booking")
@router.post("/api/webhooks/travelpayouts/flight-booking")
async def travelpayouts_flight_booking_postback(request: Request):
    """Travelpayouts postback; configure the shared secret in the dashboard URL."""
    values = await _travelpayouts_postback_payload(request)
    expected = (os.getenv("TRAVELPAYOUTS_POSTBACK_SECRET") or "").strip()
    supplied = str(values.get("secret") or "")
    if not expected:
        raise HTTPException(status_code=503, detail="Postback non configuré")
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Postback invalide")

    sub_id = str(
        values.get("sub_id")
        or values.get("subid")
        or values.get("additional_marker")
        or ""
    ).strip()
    draft_id = sub_id.removeprefix("fw_").replace("_", "-")
    if not draft_id:
        raise HTTPException(status_code=400, detail="SubID manquant")

    status_raw = str(
        values.get("status") or values.get("state") or values.get("event_type") or ""
    ).strip().lower()
    status = {
        "processing": "pending_partner",
        "pending": "pending_partner",
        "paid": "partner_confirmed",
        "approved": "partner_confirmed",
        "confirmed": "partner_confirmed",
        "cancelled": "cancelled",
        "canceled": "cancelled",
        "rejected": "cancelled",
    }.get(status_raw)
    if not status:
        raise HTTPException(status_code=400, detail="Statut partenaire inconnu")

    supabase = _svc()
    found = (
        supabase.table("my_trip_drafts")
        .select("draft_token")
        .eq("id", draft_id)
        .limit(1)
        .execute()
    )
    if not found.data:
        raise HTTPException(status_code=404, detail="Voyage introuvable")
    draft_token = found.data[0]["draft_token"]
    reference = str(
        values.get("booking_id")
        or values.get("bookingId")
        or values.get("action_id")
        or ""
    ).strip() or None

    from deals.my_trips import record_trip_event, update_flight_booking_status

    row = update_flight_booking_status(
        supabase,
        draft_token,
        status=status,
        provider="travelpayouts",
        reference=reference,
    )
    event = (
        "flight_partner_confirmed"
        if status == "partner_confirmed"
        else "flight_partner_cancelled"
        if status == "cancelled"
        else "flight_partner_pending"
    )
    record_trip_event(
        supabase,
        draft_token,
        event,
        meta={"provider": "travelpayouts", "reference": reference},
    )
    return {"ok": True, "status": status, "draft_id": draft_id}


class MyTripHotelBookedBody(BaseModel):
    booking_id: Optional[str] = None
    confirmation_code: Optional[str] = None
    holder_email: Optional[str] = None
    charged_price: Optional[float] = None


@router.post("/api/deals/my-trip/{draft_token}/hotel-booked")
async def my_trip_hotel_booked(
    draft_token: str, body: Optional[MyTripHotelBookedBody] = None
):
    """Lot D — guest hotel payment done (no account required)."""
    try:
        from deals.my_trips import mark_hotel_booked, record_trip_event

        b = body or MyTripHotelBookedBody()
        row = mark_hotel_booked(
            _svc(),
            draft_token,
            booking_id=b.booking_id,
            confirmation_code=b.confirmation_code,
            holder_email=b.holder_email,
            charged_price=b.charged_price,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Voyage introuvable")
        record_trip_event(
            _svc(),
            draft_token,
            "hotel_paid",
            meta={
                "booking_id": b.booking_id,
                "confirmation_code": b.confirmation_code,
            },
        )
        return row
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class MyTripEventBody(BaseModel):
    event: str
    meta: Optional[Dict[str, Any]] = None


@router.post("/api/deals/my-trip/{draft_token}/event")
async def my_trip_event(draft_token: str, body: MyTripEventBody):
    """Lot E — funnel event (view, company_click, flight_booked_*, …)."""
    try:
        from deals.my_trips import record_trip_event

        result = record_trip_event(
            _svc(), draft_token, body.event, meta=body.meta or {}
        )
        if not result.get("ok"):
            err = result.get("error") or "error"
            code = 404 if err == "not_found" else 400
            raise HTTPException(status_code=code, detail=err)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/hotels/{hotel_id}/gallery")
async def get_hotel_gallery(
    hotel_id: str,
    language: Optional[str] = Query("fr"),
    fallback: Optional[str] = Query(None, description="Photo déjà connue (seed)"),
    limit: Optional[int] = Query(
        None, ge=1, le=40, description="Cap photos (planner hero = 3)"
    ),
):
    """LiteAPI hotelImages gallery for Deals lightbox (cached 6h)."""
    try:
        from deals.hotel_gallery import get_hotel_gallery as fetch_gallery

        hid = (hotel_id or "").strip()
        if not hid or hid == "primary":
            raise HTTPException(status_code=400, detail="hotel_id requis")
        supabase = None
        try:
            supabase = _svc()
        except HTTPException:
            supabase = None
        return fetch_gallery(
            supabase,
            hid,
            language=(language or "fr")[:5],
            fallback_photo=(fallback or "").strip() or None,
            limit=limit,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/hotels/{hotel_id}/reviews")
async def get_hotel_reviews_endpoint(
    hotel_id: str,
    language: Optional[str] = Query("fr"),
    limit: int = Query(10, ge=1, le=10),
):
    """Nuitee/LiteAPI guest reviews (FR translate when language=fr, max 10)."""
    try:
        from deals.hotel_reviews import get_hotel_reviews as fetch_reviews

        hid = (hotel_id or "").strip()
        if not hid or hid == "primary":
            raise HTTPException(status_code=400, detail="hotel_id requis")
        return fetch_reviews(
            hid,
            language=(language or "fr")[:5],
            limit=limit,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/deals/{deal_id}")
async def get_deal(deal_id: str):
    """Get a single deal by id or deal_key."""
    try:
        provider = get_deal_provider()
        deal = provider.get_deal(deal_id)
        if not deal:
            raise HTTPException(status_code=404, detail="Deal introuvable")
        return deal
    except HTTPException:
        raise
    except NotImplementedError as e:
        raise HTTPException(status_code=501, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
