import logging
import secrets
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from supabase_deps import (
    SUPABASE_AVAILABLE,
    get_supabase_client,
    get_supabase_service_client,
    get_user_id_from_token,
    optional_auth,
)

logger = logging.getLogger("routes.user")
router = APIRouter()


def _missing_profile_column(msg: str) -> Optional[str]:
    import re

    text = str(msg or "")
    m = re.search(r"Could not find the '([^']+)' column", text)
    if m:
        return m.group(1)
    m = re.search(r"column (?:[\w]+\.)?([A-Za-z0-9_]+) does not exist", text)
    if m:
        return m.group(1)
    return None


def _upsert_profile_resilient(supabase, user_id: str, patch: dict):
    """Upsert profile, stashing unknown columns into metadata when the schema lags."""
    attempt = dict(patch)
    stashed: dict = {}
    last_err: Optional[Exception] = None
    for _ in range(8):
        payload = {
            "id": user_id,
            **attempt,
            "last_active": datetime.now().isoformat(),
        }
        if stashed:
            meta = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
            try:
                current = (
                    supabase.table("user_profiles")
                    .select("metadata")
                    .eq("id", user_id)
                    .limit(1)
                    .execute()
                )
                existing = ((current.data or [{}])[0] or {}).get("metadata") or {}
                if not isinstance(existing, dict):
                    existing = {}
            except Exception:
                existing = {}
            payload["metadata"] = {**existing, **meta, **stashed}
        try:
            return supabase.table("user_profiles").upsert(payload).execute()
        except Exception as e:
            last_err = e
            col = _missing_profile_column(str(e))
            if not col or col in ("id", "metadata") or col not in attempt:
                raise
            stashed[col] = attempt.pop(col)
    if last_err:
        raise last_err
    raise RuntimeError("Profile upsert failed")


class DeleteAccountBody(BaseModel):
    confirm: str = Field(
        default="",
        description="Must be SUPPRIMER to confirm irreversible account deletion",
    )


@router.get("/api/auth/me")
@optional_auth
async def get_current_user(request: Request):
    """Récupère les informations de l'utilisateur connecté"""
    if not SUPABASE_AVAILABLE:
        raise HTTPException(status_code=503, detail="Supabase n'est pas configuré")

    user_id = get_user_id_from_token(request)
    if not user_id:
        return {"authenticated": False}

    try:
        supabase = get_supabase_client()

        profile_result = supabase.table("user_profiles")\
            .select("*")\
            .eq("id", user_id)\
            .execute()

        profile = profile_result.data[0] if profile_result.data else None

        return {
            "authenticated": True,
            "user_id": user_id,
            "profile": profile,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur: {str(e)}")


@router.post("/api/user/profile")
@optional_auth
async def update_user_profile(request: Request):
    """Met à jour le profil utilisateur"""
    if not SUPABASE_AVAILABLE:
        raise HTTPException(status_code=503, detail="Supabase n'est pas configuré")

    user_id = get_user_id_from_token(request)
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentification requise")

    body: dict = {}
    try:
        raw = await request.json()
        if not isinstance(raw, dict):
            raise HTTPException(status_code=400, detail="Body JSON invalide")
        body = raw

        # Allowlist — évite d'écraser des champs sensibles
        allowed = {
            "email",
            "full_name",
            "display_name",
            "first_name",
            "avatar_url",
            "home_airport",
            "home_city_slug",
            "preferred_airports",
            "default_budget",
            "default_limite_allers",
            "currency",
            "travel_preference",
            "onboarding_completed",
            "onboarding_completed_at",
            "last_onboarding_step",
            "referral_code",
            "metadata",
        }
        patch = {k: v for k, v in body.items() if k in allowed}
        if "referral_code" not in patch:
            patch["referral_code"] = secrets.token_urlsafe(8).upper()[:8]

        supabase = get_supabase_client()
        result = _upsert_profile_resilient(supabase, user_id, patch)

        return {"success": True, "profile": result.data[0] if result.data else None}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erreur: {str(e)}")


def _best_effort_detach_then_delete_user(svc, user_id: str) -> None:
    """Hard-delete auth user + profile/likes only.

    Keep operational rows (bookings, drafts, planned trips + their dates):
    detach user FKs, then delete auth.users (SET NULL where migrated).
    """
    now = datetime.now().isoformat()

    # Detach — do not delete stay/booking history.
    detach_updates = (
        ("hotel_bookings", {"user_id": None, "updated_at": now}),
        ("my_trip_drafts", {"user_id": None, "updated_at": now}),
        ("planned_trips", {"organizer_id": None, "updated_at": now}),
    )
    for table, patch in detach_updates:
        try:
            col = "organizer_id" if table == "planned_trips" else "user_id"
            svc.table(table).update(patch).eq(col, user_id).execute()
        except Exception as e:
            logger.debug("delete_account detach %s: %s", table, e)

    # Personal prefs / profile — safe to remove with the account.
    delete_rows = (
        ("user_profiles", "id"),
        ("liked_deals", "user_id"),
        ("liked_activities", "user_id"),
        ("liked_airports", "user_id"),
        ("saved_searches", "user_id"),
        ("price_alerts", "user_id"),
        ("saved_favorites", "user_id"),
        ("planned_trip_members", "user_id"),
    )
    for table, col in delete_rows:
        try:
            svc.table(table).delete().eq(col, user_id).execute()
        except Exception as e:
            logger.debug("delete_account cleanup %s: %s", table, e)


def _delete_account_for_user(user_id: str, confirm: str) -> dict:
    if (confirm or "").strip().upper() not in ("SUPPRIMER", "DELETE", "YES"):
        raise HTTPException(
            status_code=400,
            detail='Confirme avec confirm: "SUPPRIMER"',
        )
    svc = get_supabase_service_client()
    if not svc:
        raise HTTPException(status_code=503, detail="Service auth indisponible")
    _best_effort_detach_then_delete_user(svc, user_id)
    try:
        svc.auth.admin.delete_user(user_id)
    except Exception as e:
        logger.exception("delete_account auth: %s", e)
        raise HTTPException(
            status_code=500,
            detail="Impossible de supprimer le compte — réessaie ou contacte le support",
        )
    return {"ok": True, "deleted": True, "data_preserved": True}


@router.post("/api/user/account/delete")
@optional_auth
async def delete_account(request: Request, body: DeleteAccountBody):
    """Irreversible account deletion (App Store / Play guideline)."""
    if not SUPABASE_AVAILABLE:
        raise HTTPException(status_code=503, detail="Supabase n'est pas configuré")
    user_id = get_user_id_from_token(request)
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentification requise")
    return _delete_account_for_user(user_id, body.confirm)
