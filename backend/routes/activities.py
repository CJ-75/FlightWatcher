"""Activities / Viator / trip_items / itineraries API — Lots A–H (+ hardening)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from admin_auth import require_admin
from deals.cron_auth import require_cron
from supabase_deps import get_user_id_from_token, optional_auth

router = APIRouter(tags=["activities"])


def _svc():
    from supabase_deps import get_supabase_client, get_supabase_service_client

    return get_supabase_service_client() or get_supabase_client()


def _require_user(request: Request) -> str:
    user_id = get_user_id_from_token(request)
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentification requise")
    return user_id


def _liked_activities_table_missing(exc: BaseException) -> bool:
    msg = str(exc).lower()
    return (
        "liked_activities" in msg
        and (
            "does not exist" in msg
            or "could not find" in msg
            or "pgrst205" in msg
            or "42p01" in msg
            or "undefined_table" in msg
        )
    )


class LikeActivityRequest(BaseModel):
    """Snapshot ActivityCardModel (camelCase) at like time."""

    productCode: Optional[str] = None
    product_code: Optional[str] = None
    title: str = "Activité"
    photoUrl: Optional[str] = None
    rating: Optional[float] = None
    reviewCount: Optional[int] = None
    durationLabel: Optional[str] = None
    priceLabel: Optional[str] = None
    productUrl: Optional[str] = None
    freeCancellation: bool = False
    instantConfirmation: bool = False
    destinationLabel: Optional[str] = None
    distanceLabel: Optional[str] = None

    def resolved_code(self) -> str:
        return (self.productCode or self.product_code or "").strip()


def _row_to_liked_activity(row: dict) -> dict:
    data = row.get("activity_data") or {}
    if not isinstance(data, dict):
        data = {}
    code = str(row.get("product_code") or "")
    if code and not data.get("productCode"):
        data = {**data, "productCode": code}
    return {
        "id": row["id"],
        "product_code": code,
        "activity": data,
        "created_at": row.get("created_at"),
    }


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for") or ""
    if forwarded:
        return forwarded.split(",")[0].strip() or "unknown"
    if request.client:
        return request.client.host or "unknown"
    return "unknown"


class EventBody(BaseModel):
    domain: str = "activity"
    event: str
    surface: Optional[str] = None
    platform: Optional[str] = None
    place_id: Optional[str] = None
    trip_item_id: Optional[str] = None
    draft_token: Optional[str] = None
    planned_trip_id: Optional[str] = None
    meta: Optional[Dict[str, Any]] = None


class NearbyBody(BaseModel):
    lat: float
    lng: float
    adults: int = Field(2, ge=1, le=6)


class AddItemBody(BaseModel):
    product_code: Optional[str] = None
    place_id: Optional[str] = None
    draft_token: Optional[str] = None
    planned_trip_id: Optional[str] = None
    day_offset: int = 0
    moment: Optional[str] = None
    title: Optional[str] = None
    product_url: Optional[str] = None
    photo_url: Optional[str] = None
    platform: Optional[str] = None
    surface: Optional[str] = None


class PatchItemBody(BaseModel):
    status: Optional[str] = None
    availability_state: Optional[str] = None
    sort_key: Optional[str] = None
    day_offset: Optional[int] = None
    moment: Optional[str] = None
    draft_token: Optional[str] = None


class ReorderBody(BaseModel):
    items: List[Dict[str, Any]]
    draft_token: Optional[str] = None
    planned_trip_id: Optional[str] = None


class TransferBody(BaseModel):
    draft_token: str
    planned_trip_id: str


class CreateItineraryBody(BaseModel):
    title: str
    draft_token: Optional[str] = None
    planned_trip_id: Optional[str] = None
    city_slug: Optional[str] = None
    visibility: str = "private"


class ApplyItineraryBody(BaseModel):
    draft_token: Optional[str] = None
    planned_trip_id: Optional[str] = None


@router.get("/api/activities/config")
async def activities_public_config():
    from activities.config import activities_config_public_dict

    # migrations_ok intentionally omitted — admin-only
    return activities_config_public_dict()


@router.get("/api/activities/cities/{city_slug}")
async def list_city_activities(
    city_slug: str,
    adults: int = Query(2, ge=1, le=6),
    destination_id: Optional[str] = None,
):
    import asyncio

    from activities.config import load_activities_config
    from activities.service import search_city_activities

    cfg = load_activities_config()
    # Sync Viator/HTTP + cache I/O — keep the event loop free.
    return await asyncio.to_thread(
        search_city_activities,
        _svc(),
        city_slug=city_slug,
        destination_id=destination_id,
        adults=adults,
        cfg=cfg,
    )


@router.post("/api/activities/nearby")
async def activities_nearby(body: NearbyBody):
    from activities.service import nearby_activities

    lat = round(float(body.lat), 2)
    lng = round(float(body.lng), 2)
    return nearby_activities(_svc(), lat=lat, lng=lng, adults=body.adults)


@router.get("/api/activities/products/{product_code}")
async def activity_product_detail(product_code: str):
    import asyncio

    from activities.cache import cache_get, cache_set
    from activities.config import load_activities_config
    from activities.service import _normalize_product_detail
    from activities.viator_client import ViatorClient, ViatorError

    cfg = load_activities_config()
    sb = _svc()
    code = (product_code or "").strip()

    def _load() -> dict:
        # detail2: enriched fiche (photos[], description, logistics)
        cache_key = f"{code}:detail2"
        cached = cache_get(
            sb, provider="viator", resource="product", cache_key=cache_key
        )
        if isinstance(cached, dict) and cached.get("photos") is not None:
            return {"ok": True, "product": cached, "cached": True}
        client = ViatorClient(cfg)
        raw = client.product_detail(code)
        if not isinstance(raw, dict):
            return {"ok": False, "error": "not_found"}
        norm = _normalize_product_detail(raw)
        cache_set(
            sb,
            provider="viator",
            resource="product",
            cache_key=cache_key,
            payload=norm,
            ttl_h=cfg.cache_ttl_h,
        )
        return {"ok": True, "product": norm, "cached": False}

    try:
        out = await asyncio.to_thread(_load)
    except ViatorError as e:
        raise HTTPException(status_code=502, detail=str(e))
    if not out.get("ok"):
        raise HTTPException(status_code=404, detail="not_found")
    return out


@router.get("/api/liked-activities")
@optional_auth
async def list_liked_activities(request: Request):
    """List activities liked by the current user."""
    user_id = _require_user(request)
    try:
        sb = _svc()
        if not sb:
            raise HTTPException(status_code=503, detail="no_supabase")
        result = (
            sb.table("liked_activities")
            .select("id,product_code,activity_data,created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )
        return [_row_to_liked_activity(row) for row in (result.data or [])]
    except HTTPException:
        raise
    except Exception as e:
        if _liked_activities_table_missing(e):
            print(
                "⚠️ liked_activities table missing — apply apply_liked_activities_migration.sql"
            )
            return []
        raise HTTPException(status_code=500, detail=f"Erreur liked_activities: {str(e)}")


@router.get("/api/liked-activities/ids")
@optional_auth
async def list_liked_activity_ids(request: Request):
    user_id = _require_user(request)
    try:
        sb = _svc()
        if not sb:
            raise HTTPException(status_code=503, detail="no_supabase")
        result = (
            sb.table("liked_activities")
            .select("product_code")
            .eq("user_id", user_id)
            .execute()
        )
        return [row["product_code"] for row in (result.data or [])]
    except HTTPException:
        raise
    except Exception as e:
        if _liked_activities_table_missing(e):
            print(
                "⚠️ liked_activities table missing — apply apply_liked_activities_migration.sql"
            )
            return []
        raise HTTPException(status_code=500, detail=f"Erreur liked_activities: {str(e)}")


@router.post("/api/liked-activities")
@optional_auth
async def like_activity(body: LikeActivityRequest, request: Request):
    user_id = _require_user(request)
    code = body.resolved_code()
    if not code:
        raise HTTPException(status_code=400, detail="product_code requis")
    try:
        sb = _svc()
        if not sb:
            raise HTTPException(status_code=503, detail="no_supabase")
        existing = (
            sb.table("liked_activities")
            .select("*")
            .eq("user_id", user_id)
            .eq("product_code", code)
            .limit(1)
            .execute()
        )
        if existing.data:
            return _row_to_liked_activity(existing.data[0])

        activity_data = body.model_dump(exclude_none=True)
        activity_data["productCode"] = code
        activity_data.pop("product_code", None)

        result = (
            sb.table("liked_activities")
            .insert(
                {
                    "user_id": user_id,
                    "product_code": code,
                    "activity_data": activity_data,
                }
            )
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=500, detail="Erreur lors du like")
        return _row_to_liked_activity(result.data[0])
    except HTTPException:
        raise
    except Exception as e:
        if _liked_activities_table_missing(e):
            raise HTTPException(
                status_code=503,
                detail="liked_activities manquante — appliquer apply_liked_activities_migration.sql",
            )
        raise HTTPException(status_code=500, detail=f"Erreur liked_activities: {str(e)}")


@router.delete("/api/liked-activities/{product_code}")
@optional_auth
async def unlike_activity(product_code: str, request: Request):
    user_id = _require_user(request)
    code = (product_code or "").strip()
    if not code:
        raise HTTPException(status_code=400, detail="product_code requis")
    try:
        sb = _svc()
        if not sb:
            raise HTTPException(status_code=503, detail="no_supabase")
        sb.table("liked_activities").delete().eq("user_id", user_id).eq(
            "product_code", code
        ).execute()
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        if _liked_activities_table_missing(e):
            raise HTTPException(
                status_code=503,
                detail="liked_activities manquante — appliquer apply_liked_activities_migration.sql",
            )
        raise HTTPException(status_code=500, detail=f"Erreur liked_activities: {str(e)}")


class LikeItineraryRequest(BaseModel):
    itinerary_id: str
    itinerary_data: Optional[Dict[str, Any]] = None


@router.get("/api/liked-itineraries")
@optional_auth
async def list_liked_itineraries(request: Request):
    user_id = _require_user(request)
    sb = _svc()
    if not sb:
        raise HTTPException(status_code=503, detail="no_supabase")
    try:
        from activities.itineraries_catalog import hydrate_liked_itinerary_cards

        result = (
            sb.table("liked_itineraries")
            .select("id,itinerary_id,itinerary_data,created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )
        # Live catalogue card fields — never serve frozen like-time snapshots alone.
        items = hydrate_liked_itinerary_cards(sb, result.data or [])
        return {"ok": True, "items": items}
    except Exception as e:
        msg = str(e).lower()
        if "liked_itineraries" in msg and (
            "does not exist" in msg or "pgrst205" in msg or "42p01" in msg
        ):
            return {"ok": True, "items": [], "warning": "table_missing"}
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/liked-itineraries/ids")
@optional_auth
async def list_liked_itinerary_ids(request: Request):
    user_id = _require_user(request)
    sb = _svc()
    if not sb:
        raise HTTPException(status_code=503, detail="no_supabase")
    try:
        result = (
            sb.table("liked_itineraries")
            .select("itinerary_id")
            .eq("user_id", user_id)
            .execute()
        )
        return {
            "ok": True,
            "ids": [r["itinerary_id"] for r in (result.data or [])],
        }
    except Exception as e:
        msg = str(e).lower()
        if "liked_itineraries" in msg:
            return {"ok": True, "ids": []}
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/liked-itineraries")
@optional_auth
async def like_itinerary(body: LikeItineraryRequest, request: Request):
    user_id = _require_user(request)
    iid = (body.itinerary_id or "").strip()
    if not iid:
        raise HTTPException(status_code=400, detail="itinerary_id requis")
    sb = _svc()
    if not sb:
        raise HTTPException(status_code=503, detail="no_supabase")
    row = {
        "user_id": user_id,
        "itinerary_id": iid,
        "itinerary_data": body.itinerary_data or {},
    }
    try:
        # One round-trip on happy path (no pre-SELECT). Duplicate → already liked.
        result = sb.table("liked_itineraries").insert(row).execute()
        if not result.data:
            raise HTTPException(status_code=500, detail="like_failed")
        return {"ok": True, "item": result.data[0]}
    except HTTPException:
        raise
    except Exception as e:
        msg = str(e).lower()
        if "duplicate" in msg or "unique" in msg or "23505" in msg:
            return {"ok": True, "item": row}
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/api/liked-itineraries/{itinerary_id}")
@optional_auth
async def unlike_itinerary(itinerary_id: str, request: Request):
    user_id = _require_user(request)
    sb = _svc()
    if not sb:
        raise HTTPException(status_code=503, detail="no_supabase")
    try:
        sb.table("liked_itineraries").delete().eq("user_id", user_id).eq(
            "itinerary_id", itinerary_id
        ).execute()
        return {"ok": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/activities/events")
async def post_activity_event(body: EventBody, request: Request):
    from activities.access import draft_id_from_token
    from activities.event_limits import check_ip_rate_limit, validate_event_fields
    from activities.events import record_event

    err = validate_event_fields(
        domain=body.domain,
        event=body.event,
        surface=body.surface,
        platform=body.platform,
    )
    if err:
        raise HTTPException(status_code=400, detail=err)
    if not check_ip_rate_limit(_client_ip(request)):
        raise HTTPException(status_code=429, detail="rate_limited")

    sb = _svc()
    draft_id = draft_id_from_token(sb, body.draft_token)
    # Strip oversized meta
    meta = body.meta if isinstance(body.meta, dict) else None
    if meta and len(str(meta)) > 2000:
        meta = {"truncated": True}
    return record_event(
        sb,
        domain=body.domain,
        event=body.event,
        surface=body.surface,
        platform=body.platform,
        place_id=body.place_id,
        trip_item_id=body.trip_item_id,
        draft_id=draft_id,
        planned_trip_id=body.planned_trip_id,
        meta=meta,
    )


@router.get("/api/activities/trip-items")
async def get_trip_items(
    request: Request,
    draft_token: Optional[str] = None,
    planned_trip_id: Optional[str] = None,
):
    from activities.access import draft_id_from_token, resolve_owner_for_write
    from activities.trip_items import attach_embedded_photos, list_trip_items

    sb = _svc()
    # Keep the raw draft before resolve remaps linked séjour → planned.
    token_draft_id = (
        draft_id_from_token(sb, draft_token) if draft_token else None
    )
    draft_id, planned = resolve_owner_for_write(
        sb, request, draft_token=draft_token, planned_trip_id=planned_trip_id
    )
    items = list_trip_items(sb, draft_id=draft_id, planned_trip_id=planned)
    own_ids = {str(item.get("id")) for item in items}

    def _merge(extra: list, *, inherited: bool = False, from_draft: bool = False):
        for item in extra:
            iid = str(item.get("id") or "")
            if not iid or iid in own_ids:
                continue
            own_ids.add(iid)
            row = {**item}
            if inherited:
                row["inherited"] = True
            if from_draft:
                row["from_draft"] = True
            items.append(row)

    # resolve remapped draft→planned: still surface that draft's own rows.
    if planned and token_draft_id and str(token_draft_id) != str(draft_id or ""):
        try:
            _merge(
                list_trip_items(sb, draft_id=str(token_draft_id)),
                inherited=True,
                from_draft=True,
            )
        except Exception:
            pass

    # Draft → Planner: personal séjour inherits collaborative ideas (read-only).
    if draft_id and not planned:
        try:
            draft_res = (
                sb.table("my_trip_drafts")
                .select("source_planned_trip_id")
                .eq("id", draft_id)
                .limit(1)
                .execute()
            )
            source_trip_id = (
                draft_res.data[0].get("source_planned_trip_id")
                if draft_res.data
                else None
            )
            if source_trip_id:
                _merge(
                    list_trip_items(sb, planned_trip_id=source_trip_id),
                    inherited=True,
                )
        except Exception:
            pass
    # Planner → Draft: ideas on any linked draft must appear on the Planner.
    # One IN query instead of N list_trip_items round-trips.
    if planned:
        try:
            linked = (
                sb.table("my_trip_drafts")
                .select("id")
                .eq("source_planned_trip_id", planned)
                .limit(20)
                .execute()
            )
            linked_ids = [
                str(row.get("id"))
                for row in (linked.data or [])
                if row.get("id")
                and not (
                    token_draft_id and str(row.get("id")) == str(token_draft_id)
                )
            ]
            if linked_ids:
                from activities.trip_items import list_trip_items_by_draft_ids

                _merge(
                    list_trip_items_by_draft_ids(sb, linked_ids),
                    inherited=True,
                    from_draft=True,
                )
        except Exception:
            pass
    # Fast list for Planner hero: titles first, zero photo I/O.
    # Only promote already-embedded place photos; client fills the rest after paint.
    return {
        "ok": True,
        "items": attach_embedded_photos(items),
    }


@router.post("/api/activities/trip-items")
async def create_trip_item(body: AddItemBody, request: Request):
    from activities.access import resolve_owner_for_write
    from activities.events import record_event
    from activities.places import upsert_place_with_ref
    from activities.trip_items import add_activity_item, resolve_product_photo

    sb = _svc()
    draft_id, planned = resolve_owner_for_write(
        sb,
        request,
        draft_token=body.draft_token,
        planned_trip_id=body.planned_trip_id,
    )
    place_id = body.place_id
    photo_url = (body.photo_url or "").strip() or None
    product_code = (body.product_code or "").strip() or None
    if not photo_url and product_code and not product_code.startswith("skip-"):
        photo_url = resolve_product_photo(sb, product_code) or None
    place_meta: Dict[str, Any] = {}
    if body.product_url:
        place_meta["product_url"] = body.product_url
    if photo_url:
        place_meta["photo_url"] = photo_url
    if not place_id and product_code:
        place = upsert_place_with_ref(
            sb,
            kind="activity",
            name=body.title or product_code,
            provider="viator",
            external_id=product_code,
            location_precision="city",
            meta=place_meta or None,
        )
        place_id = place["id"] if place else None
    if not place_id:
        raise HTTPException(status_code=400, detail="place_or_product_required")
    item_meta: Dict[str, Any] = {
        "product_code": product_code,
        "product_url": body.product_url,
    }
    if photo_url:
        item_meta["photo_url"] = photo_url
    if body.title:
        item_meta["title"] = body.title
    item = add_activity_item(
        sb,
        place_id=place_id,
        draft_id=draft_id,
        planned_trip_id=planned,
        day_offset=body.day_offset,
        moment=body.moment,
        meta=item_meta,
    )
    if not item:
        raise HTTPException(status_code=500, detail="insert_failed")
    if photo_url:
        item = {**item, "meta": {**(item.get("meta") or {}), "photo_url": photo_url}}
    record_event(
        sb,
        domain="activity",
        event="add",
        surface=body.surface or "tab",
        platform=body.platform,
        place_id=place_id,
        trip_item_id=item.get("id"),
        draft_id=draft_id,
        planned_trip_id=planned,
    )
    return {"ok": True, "item": item}


@router.patch("/api/activities/trip-items/{item_id}")
async def patch_trip_item(item_id: str, body: PatchItemBody, request: Request):
    from activities.access import assert_can_mutate_item, get_trip_item
    from activities.trip_items import update_item_status

    sb = _svc()
    item = get_trip_item(sb, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="not_found")
    assert_can_mutate_item(sb, request, item, draft_token=body.draft_token)
    row = update_item_status(
        sb,
        item_id,
        status=body.status,
        availability_state=body.availability_state,
        sort_key=body.sort_key,
        day_offset=body.day_offset,
        moment=body.moment,
    )
    if not row:
        raise HTTPException(status_code=404, detail="not_found")
    return {"ok": True, "item": row}


@router.post("/api/activities/trip-items/reorder")
async def reorder_trip_items(body: ReorderBody, request: Request):
    from activities.access import assert_can_mutate_item, get_trip_item, resolve_owner_for_write
    from activities.trip_items import update_item_status

    sb = _svc()
    # Establish owner scope first
    draft_id, planned = resolve_owner_for_write(
        sb,
        request,
        draft_token=body.draft_token,
        planned_trip_id=body.planned_trip_id,
    )
    updated = 0
    for it in body.items or []:
        iid = it.get("id")
        if not iid:
            continue
        row = get_trip_item(sb, str(iid))
        if not row:
            continue
        # Must belong to the same owner
        if draft_id and str(row.get("draft_id") or "") != draft_id:
            raise HTTPException(status_code=403, detail="item_owner_mismatch")
        if planned and str(row.get("planned_trip_id") or "") != planned:
            raise HTTPException(status_code=403, detail="item_owner_mismatch")
        assert_can_mutate_item(sb, request, row, draft_token=body.draft_token)
        if update_item_status(
            sb,
            str(iid),
            sort_key=it.get("sort_key"),
            day_offset=it.get("day_offset"),
            moment=it.get("moment"),
        ):
            updated += 1
    return {"ok": True, "updated": updated}


@router.post("/api/activities/trip-items/transfer")
async def transfer_items(body: TransferBody, request: Request):
    from activities.access import require_draft_token, require_planned_trip_member
    from activities.trip_items import transfer_trip_items_draft_to_planned

    sb = _svc()
    draft_id = require_draft_token(sb, body.draft_token)
    require_planned_trip_member(sb, request, body.planned_trip_id)
    return transfer_trip_items_draft_to_planned(
        sb, draft_id=draft_id, planned_trip_id=body.planned_trip_id
    )


@router.post("/api/activities/itineraries")
async def create_itinerary(body: CreateItineraryBody, request: Request):
    from activities.access import resolve_owner_for_write, user_id_from_request
    from activities.config import load_activities_config
    from activities.itineraries import create_itinerary_from_trip

    if not load_activities_config().itineraries_enabled:
        raise HTTPException(status_code=404, detail="itineraries_disabled")
    sb = _svc()
    draft_id, planned = resolve_owner_for_write(
        sb,
        request,
        draft_token=body.draft_token,
        planned_trip_id=body.planned_trip_id,
    )
    return create_itinerary_from_trip(
        sb,
        draft_id=draft_id,
        planned_trip_id=planned,
        title=body.title,
        city_slug=body.city_slug,
        visibility=body.visibility,
        owner_user_id=user_id_from_request(request),
    )


@router.post("/api/activities/itineraries/{itinerary_id}/apply")
async def apply_itinerary(itinerary_id: str, body: ApplyItineraryBody, request: Request):
    from activities.access import resolve_owner_for_write, user_id_from_request
    from activities.config import load_activities_config
    from activities.itineraries import apply_itinerary_to_trip

    if not load_activities_config().itineraries_enabled:
        raise HTTPException(status_code=404, detail="itineraries_disabled")
    sb = _svc()
    draft_id, planned = resolve_owner_for_write(
        sb,
        request,
        draft_token=body.draft_token,
        planned_trip_id=body.planned_trip_id,
    )
    return apply_itinerary_to_trip(
        sb,
        itinerary_id,
        draft_id=draft_id,
        planned_trip_id=planned,
        user_id=user_id_from_request(request),
    )


@router.get("/api/activities/itineraries/{itinerary_id}")
async def get_itinerary(itinerary_id: str):
    """Legacy Lot G get-by-id (any visibility via service role)."""
    sb = _svc()
    try:
        res = (
            sb.table("itineraries")
            .select("*, itinerary_items(*, places(*))")
            .eq("id", itinerary_id)
            .limit(1)
            .execute()
        )
        if not res.data:
            raise HTTPException(status_code=404, detail="not_found")
        return {"ok": True, "itinerary": res.data[0]}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# —— Parcours catalogue (public read, Lot 1) ——


@router.get("/api/parcours")
async def list_parcours(
    city: Optional[str] = Query(None),
    occasion: Optional[str] = Query(None),
    featured: bool = Query(False),
    include_demo: Optional[bool] = Query(None),
    limit: int = Query(40, ge=1, le=100),
):
    from activities.itineraries_catalog import list_published_itineraries

    return list_published_itineraries(
        _svc(),
        city=city,
        occasion=occasion,
        featured=featured,
        include_demo=include_demo,
        limit=limit,
    )


@router.get("/api/parcours/by-slug/{slug}")
async def get_parcours_by_slug(
    slug: str,
    include_demo: Optional[bool] = Query(None),
):
    from activities.itineraries_catalog import get_published_itinerary

    out = get_published_itinerary(
        _svc(), slug=slug, include_demo=include_demo
    )
    if not out.get("ok"):
        detail = out.get("error") or "not_found"
        code = 404 if detail == "not_found" else 500
        raise HTTPException(status_code=code, detail=detail)
    return out


@router.get("/api/parcours/{itinerary_id}")
async def get_parcours(
    itinerary_id: str,
    include_demo: Optional[bool] = Query(None),
):
    from activities.itineraries_catalog import get_published_itinerary

    out = get_published_itinerary(
        _svc(), itinerary_id=itinerary_id, include_demo=include_demo
    )
    if not out.get("ok"):
        detail = out.get("error") or "not_found"
        code = 404 if detail == "not_found" else 500
        raise HTTPException(status_code=code, detail=detail)
    return out


# —— Cron jobs (Bearer CRON_SECRET) ——

@router.post("/api/activities/jobs/purge-cache")
async def job_purge_cache(authorization: Optional[str] = Header(None)):
    require_cron(authorization)
    from activities.cache import purge_expired

    return purge_expired(_svc())


@router.post("/api/activities/jobs/sync-destinations")
async def job_sync_destinations(authorization: Optional[str] = Header(None)):
    require_cron(authorization)
    from activities.service import sync_destinations_map

    return sync_destinations_map(_svc())


@router.post("/api/activities/jobs/sandbox-check")
async def job_sandbox_check(authorization: Optional[str] = Header(None)):
    require_cron(authorization)
    from activities.viator_client import run_sandbox_check

    return run_sandbox_check()


@router.post("/api/activities/jobs/refresh-snapshots")
async def job_refresh_snapshots(authorization: Optional[str] = Header(None)):
    """Weekly (or configured) city snapshot refresh — requires CRON_SECRET."""
    require_cron(authorization)
    from activities.snapshots import refresh_city_snapshots

    return refresh_city_snapshots(_svc())


@router.post("/api/activities/jobs/j7-reminders")
async def job_j7_reminders(authorization: Optional[str] = Header(None)):
    require_cron(authorization)
    from activities.reminders import run_activity_j7_reminders

    return run_activity_j7_reminders(_svc())


# —— Admin parcours catalogue (Lot 2) ——

class AdminParcoursCreateBody(BaseModel):
    title: Optional[str] = None
    city_slug: Optional[str] = None
    cover_image: Optional[str] = None


class AdminParcoursStatusBody(BaseModel):
    status: str


class AdminParseMapsBody(BaseModel):
    url: str
    light: bool = True


class AdminParcoursPublishNewBody(BaseModel):
    title: Optional[str] = None
    city_slug: Optional[str] = None
    cover_image: Optional[str] = None
    intro: Optional[str] = None
    budget_estimate_eur: Optional[float] = None
    budget_basis: Optional[str] = None
    occasions: Optional[List[str]] = None
    items: Optional[List[Dict[str, Any]]] = None


@router.post("/api/admin/parcours/parse-maps")
@require_admin
async def admin_parse_maps(request: Request, body: dict = Body(...)):
    """Parse Maps URL. light=True (défaut) : pas d'enrich Wikipedia/Geoapify.

    Body validated via model_validate (évite ForwardRef Pydantic 2.5 + Py3.12).
    """
    from activities.restaurants_service import parse_maps_url
    from activities.maps_enrich import enrich_maps_place
    import asyncio

    parsed_body = AdminParseMapsBody.model_validate(body or {})
    url = (parsed_body.url or "").strip()
    if not url:
        raise HTTPException(status_code=400, detail="url_required")
    parsed = parse_maps_url(url)
    if parsed_body.light:
        return {"ok": True, "parsed": parsed}
    enriched = await asyncio.to_thread(enrich_maps_place, parsed)
    return {"ok": True, "parsed": enriched}


@router.get("/api/admin/parcours")
@require_admin
async def admin_list_parcours(
    request: Request,
    city: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    occasion: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=200),
    include_items: bool = Query(False),
):
    from activities.itineraries_admin import list_admin_itineraries

    return list_admin_itineraries(
        _svc(),
        city=city,
        status=status,
        occasion=occasion,
        limit=limit,
        include_items=include_items,
    )


@router.get("/api/admin/parcours/export.csv")
@require_admin
async def admin_export_parcours_csv(
    request: Request,
    city: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    occasion: Optional[str] = Query(None),
    limit: int = Query(500, ge=1, le=1000),
    template: bool = Query(False, description="Header-only CSV template"),
):
    """Export all admin parcours (+ steps) as CSV — also serves as import template."""
    from fastapi.responses import Response

    from activities.itineraries_csv import export_admin_parcours_csv

    out = export_admin_parcours_csv(
        _svc(),
        city=city,
        status=status,
        occasion=occasion,
        limit=limit,
        template_only=template,
    )
    if not out.get("ok"):
        raise HTTPException(status_code=400, detail=out.get("error") or "export_failed")
    filename = str(out.get("filename") or "waypop-parcours.csv")
    return Response(
        content=out["csv"],
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Waypop-Row-Count": str(out.get("row_count") or 0),
            "X-Waypop-Parcours-Count": str(out.get("parcours_count") or 0),
        },
    )


@router.post("/api/admin/parcours")
@require_admin
async def admin_create_parcours(body: AdminParcoursCreateBody, request: Request):
    from activities.itineraries_admin import create_admin_itinerary

    out = create_admin_itinerary(
        _svc(),
        title=body.title or "Nouveau parcours",
        city_slug=body.city_slug,
        cover_image=body.cover_image,
    )
    if not out.get("ok"):
        raise HTTPException(status_code=400, detail=out.get("error") or "create_failed")
    return out


@router.post("/api/admin/parcours/publish-new")
@require_admin
async def admin_publish_new_parcours(
    body: AdminParcoursPublishNewBody, request: Request
):
    """Create + étapes + publish en une requête (mobile create)."""
    from activities.itineraries_admin import create_and_publish_admin_itinerary

    out = create_and_publish_admin_itinerary(
        _svc(),
        {
            "title": body.title,
            "city_slug": body.city_slug,
            "cover_image": body.cover_image,
            "intro": body.intro,
            "budget_estimate_eur": body.budget_estimate_eur,
            "budget_basis": body.budget_basis,
            "occasions": body.occasions or [],
            "items": body.items or [],
        },
    )
    return out


@router.get("/api/admin/parcours/{itinerary_id}")
@require_admin
async def admin_get_parcours(
    itinerary_id: str,
    request: Request,
    light: int = Query(1, ge=0, le=1),
):
    from activities.itineraries_admin import get_admin_itinerary

    out = get_admin_itinerary(_svc(), itinerary_id, light=bool(light))
    if not out.get("ok"):
        code = 404 if out.get("error") == "not_found" else 500
        raise HTTPException(status_code=code, detail=out.get("error") or "error")
    return out


@router.patch("/api/admin/parcours/{itinerary_id}")
@require_admin
async def admin_update_parcours(
    itinerary_id: str,
    request: Request,
    body: Dict[str, Any] = Body(...),
):
    from activities.itineraries_admin import update_admin_itinerary

    out = update_admin_itinerary(_svc(), itinerary_id, dict(body or {}))
    if not out.get("ok"):
        raise HTTPException(status_code=400, detail=out.get("error") or "update_failed")
    return out


@router.post("/api/admin/parcours/{itinerary_id}/publish")
@require_admin
async def admin_publish_parcours(itinerary_id: str, request: Request):
    from activities.itineraries_admin import publish_admin_itinerary

    out = publish_admin_itinerary(_svc(), itinerary_id)
    if not out.get("ok"):
        # Return blockers for UI rather than opaque 400
        return out
    return out


@router.post("/api/admin/parcours/{itinerary_id}/status")
@require_admin
async def admin_parcours_status(
    itinerary_id: str, body: AdminParcoursStatusBody, request: Request
):
    from activities.itineraries_admin import set_status_admin_itinerary

    out = set_status_admin_itinerary(_svc(), itinerary_id, body.status)
    if not out.get("ok"):
        return out
    return out


@router.delete("/api/admin/parcours/{itinerary_id}")
@require_admin
async def admin_delete_parcours(itinerary_id: str, request: Request):
    from activities.itineraries_admin import delete_admin_itinerary

    out = delete_admin_itinerary(_svc(), itinerary_id)
    if not out.get("ok"):
        raise HTTPException(status_code=400, detail=out.get("error") or "delete_failed")
    return out


# —— Admin (require_admin) ——

@router.get("/api/admin/activities/migrations")
@require_admin
async def admin_migrations_status(request: Request):
    from activities.migrations_check import get_migrations_status

    return get_migrations_status()


@router.get("/api/admin/activities/events")
@require_admin
async def admin_activity_events(
    request: Request,
    platform: Optional[str] = None,
    domain: str = "activity",
    limit: int = Query(200, ge=1, le=1000),
):
    sb = _svc()
    if not sb:
        raise HTTPException(status_code=503, detail="no_supabase")
    try:
        q = (
            sb.table("events")
            .select("event,platform,surface")
            .eq("domain", domain)
            .order("created_at", desc=True)
            .limit(limit)
        )
        if platform:
            q = q.eq("platform", platform)
        res = q.execute()
        rows = list(res.data or [])
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    counts: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        key = f"{r.get('event')}|{r.get('platform')}|{r.get('surface')}"
        if key not in counts:
            counts[key] = {
                "event": r.get("event"),
                "platform": r.get("platform"),
                "surface": r.get("surface"),
                "n": 0,
            }
        counts[key]["n"] += 1
    funnel = sorted(counts.values(), key=lambda x: -int(x["n"]))
    return {"ok": True, "funnel": funnel, "raw_count": len(rows)}
