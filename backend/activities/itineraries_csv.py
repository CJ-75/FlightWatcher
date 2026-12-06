"""CSV export / template for admin parcours (Pops).

One row per step (parcours fields repeated). A parcours without steps
still emits one row with empty step_* columns — useful as a blank template.
"""
from __future__ import annotations

import csv
import io
import json
import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger("activities.itineraries_csv")

# Stable column order — also the import template header.
CSV_COLUMNS: List[str] = [
    # parcours
    "parcours_id",
    "slug",
    "title",
    "subtitle",
    "intro",
    "cover_image",
    "city_slug",
    "status",
    "duration_kind",
    "occasions",
    "budget_estimate_eur",
    "budget_basis",
    "pace",
    "ideal_for",
    "transport_modes",
    "tips",
    "featured",
    "sort_weight",
    "visibility",
    "color_key",
    "target_query",
    # steps
    "step_position",
    "step_day_offset",
    "step_moment",
    "step_kind",
    "step_title",
    "step_note",
    "step_duration_minutes",
    "step_photo",
    "step_place_id",
    "step_viator_product_code",
    "step_lat",
    "step_lng",
    "step_maps_url",
]


def _join_list(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        parts = [str(x).strip() for x in value if x is not None and str(x).strip()]
        return "|".join(parts)
    return str(value).strip()


def _json_cell(value: Any) -> str:
    if value is None or value == "":
        return ""
    if isinstance(value, str):
        return value
    try:
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    except Exception:
        return str(value)


def _cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def _meta(item: Dict[str, Any]) -> Dict[str, Any]:
    m = item.get("meta")
    return m if isinstance(m, dict) else {}


def _parcours_base(itin: Dict[str, Any]) -> Dict[str, str]:
    return {
        "parcours_id": _cell(itin.get("id")),
        "slug": _cell(itin.get("slug")),
        "title": _cell(itin.get("title")),
        "subtitle": _cell(itin.get("subtitle")),
        "intro": _cell(itin.get("intro")),
        "cover_image": _cell(itin.get("cover_image")),
        "city_slug": _cell(itin.get("city_slug")),
        "status": _cell(itin.get("status")),
        "duration_kind": _cell(itin.get("duration_kind")),
        "occasions": _join_list(itin.get("occasions")),
        "budget_estimate_eur": _cell(itin.get("budget_estimate_eur")),
        "budget_basis": _cell(itin.get("budget_basis")),
        "pace": _cell(itin.get("pace")),
        "ideal_for": _join_list(itin.get("ideal_for")),
        "transport_modes": _join_list(itin.get("transport_modes")),
        "tips": _json_cell(itin.get("tips")),
        "featured": _cell(bool(itin.get("featured"))),
        "sort_weight": _cell(itin.get("sort_weight")),
        "visibility": _cell(itin.get("visibility")),
        "color_key": _cell(itin.get("color_key")),
        "target_query": _cell(itin.get("target_query")),
    }


def _empty_step() -> Dict[str, str]:
    return {k: "" for k in CSV_COLUMNS if k.startswith("step_")}


def _step_cells(item: Dict[str, Any]) -> Dict[str, str]:
    meta = _meta(item)
    return {
        "step_position": _cell(item.get("position")),
        "step_day_offset": _cell(item.get("day_offset") if item.get("day_offset") is not None else 0),
        "step_moment": _cell(item.get("moment")),
        "step_kind": _cell(item.get("kind") or "free"),
        "step_title": _cell(item.get("title")),
        "step_note": _cell(item.get("note")),
        "step_duration_minutes": _cell(item.get("duration_minutes")),
        "step_photo": _cell(item.get("photo")),
        "step_place_id": _cell(item.get("place_id")),
        "step_viator_product_code": _cell(item.get("viator_product_code")),
        "step_lat": _cell(meta.get("lat")),
        "step_lng": _cell(meta.get("lng")),
        "step_maps_url": _cell(meta.get("maps_url")),
    }


def rows_from_itineraries(itineraries: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    rows: List[Dict[str, str]] = []
    for itin in itineraries:
        base = _parcours_base(itin)
        items = list(itin.get("itinerary_items") or [])
        items = sorted(
            items,
            key=lambda it: (
                int(it.get("day_offset") or 0),
                int(it.get("position") or 0),
                str(it.get("sort_key") or ""),
            ),
        )
        if not items:
            rows.append({**base, **_empty_step()})
            continue
        for item in items:
            rows.append({**base, **_step_cells(item)})
    return rows


def csv_bytes_from_rows(rows: List[Dict[str, str]]) -> bytes:
    buf = io.StringIO()
    writer = csv.DictWriter(
        buf,
        fieldnames=CSV_COLUMNS,
        extrasaction="ignore",
        lineterminator="\n",
        quoting=csv.QUOTE_MINIMAL,
    )
    writer.writeheader()
    for row in rows:
        writer.writerow({k: row.get(k, "") for k in CSV_COLUMNS})
    # UTF-8 BOM for Excel
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def template_csv_bytes() -> bytes:
    """Header-only template (no data rows)."""
    return csv_bytes_from_rows([])


def export_admin_parcours_csv(
    supabase,
    *,
    city: Optional[str] = None,
    status: Optional[str] = None,
    occasion: Optional[str] = None,
    limit: int = 500,
    template_only: bool = False,
) -> Dict[str, Any]:
    if template_only:
        return {
            "ok": True,
            "csv": template_csv_bytes(),
            "filename": "waypop-parcours-template.csv",
            "row_count": 0,
        }
    from activities.itineraries_admin import list_admin_itineraries

    lim = max(1, min(int(limit or 500), 1000))
    listed = list_admin_itineraries(
        supabase,
        city=city,
        status=status,
        occasion=occasion,
        limit=lim,
        include_items=True,
    )
    if not listed.get("ok"):
        return {
            "ok": False,
            "error": listed.get("error") or "export_failed",
            "csv": b"",
            "filename": "waypop-parcours.csv",
            "row_count": 0,
        }
    itineraries = list(listed.get("itineraries") or [])
    rows = rows_from_itineraries(itineraries)
    return {
        "ok": True,
        "csv": csv_bytes_from_rows(rows),
        "filename": "waypop-parcours.csv",
        "row_count": len(rows),
        "parcours_count": len(itineraries),
    }


def _split_pipe(value: str) -> List[str]:
    return [p.strip() for p in str(value or "").split("|") if p.strip()]


def _parse_tips(raw: str) -> Optional[List[str]]:
    s = str(raw or "").strip()
    if not s:
        return None
    try:
        data = json.loads(s)
        if isinstance(data, list):
            return [str(x).strip() for x in data if str(x).strip()]
    except Exception:
        pass
    # fallback: one tip per line
    return [ln.strip() for ln in s.splitlines() if ln.strip()] or None


def _parse_bool(raw: str) -> bool:
    return str(raw or "").strip().lower() in {"1", "true", "yes", "oui"}


def _parse_float(raw: str) -> Optional[float]:
    s = str(raw or "").strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_int(raw: str, default: int = 0) -> int:
    s = str(raw or "").strip()
    if not s:
        return default
    try:
        return int(float(s))
    except ValueError:
        return default


def group_csv_rows_to_parcours(
    rows: List[Dict[str, str]],
) -> List[Dict[str, Any]]:
    """Group denormalized CSV rows into parcours + items payloads."""
    order: List[str] = []
    buckets: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        slug = str(row.get("slug") or "").strip().lower()
        pid = str(row.get("parcours_id") or "").strip()
        key = pid or slug or f"row-{len(order)}"
        if key not in buckets:
            order.append(key)
            tips = _parse_tips(row.get("tips") or "")
            buckets[key] = {
                "parcours_id": pid or None,
                "slug": slug or None,
                "title": str(row.get("title") or "").strip() or "Nouveau parcours",
                "subtitle": str(row.get("subtitle") or "").strip() or None,
                "intro": str(row.get("intro") or "").strip() or None,
                "cover_image": str(row.get("cover_image") or "").strip() or None,
                "city_slug": str(row.get("city_slug") or "").strip().lower() or None,
                "status": str(row.get("status") or "draft").strip().lower() or "draft",
                "duration_kind": str(row.get("duration_kind") or "").strip() or None,
                "occasions": _split_pipe(row.get("occasions") or ""),
                "budget_estimate_eur": _parse_float(row.get("budget_estimate_eur") or "") or 0,
                "budget_basis": str(row.get("budget_basis") or "per_person").strip()
                or "per_person",
                "pace": str(row.get("pace") or "").strip() or None,
                "ideal_for": _split_pipe(row.get("ideal_for") or ""),
                "transport_modes": _split_pipe(row.get("transport_modes") or ""),
                "tips": tips,
                "featured": _parse_bool(row.get("featured") or ""),
                "sort_weight": _parse_int(row.get("sort_weight") or "", 0),
                "color_key": str(row.get("color_key") or "").strip() or None,
                "target_query": str(row.get("target_query") or "").strip() or None,
                "items": [],
            }
        title = str(row.get("step_title") or "").strip()
        if not title and not str(row.get("step_kind") or "").strip():
            continue
        meta: Dict[str, Any] = {}
        maps = str(row.get("step_maps_url") or "").strip()
        if maps:
            meta["maps_url"] = maps
        lat = _parse_float(row.get("step_lat") or "")
        lng = _parse_float(row.get("step_lng") or "")
        if lat is not None:
            meta["lat"] = lat
        if lng is not None:
            meta["lng"] = lng
        # Publish gate: free steps require meta.budget_eur >= 0
        meta["budget_eur"] = 0
        photo = str(row.get("step_photo") or "").strip() or None
        if photo:
            meta["photos"] = [photo]
        buckets[key]["items"].append(
            {
                "kind": str(row.get("step_kind") or "free").strip() or "free",
                "position": _parse_int(row.get("step_position") or "", len(buckets[key]["items"])),
                "day_offset": _parse_int(row.get("step_day_offset") or "", 0),
                "moment": str(row.get("step_moment") or "").strip() or None,
                "title": title or "Étape",
                "note": str(row.get("step_note") or "").strip() or None,
                "duration_minutes": _parse_int(row.get("step_duration_minutes") or "", 0)
                or None,
                "photo": photo,
                "place_id": str(row.get("step_place_id") or "").strip() or None,
                "viator_product_code": str(row.get("step_viator_product_code") or "").strip()
                or None,
                "meta": meta or None,
            }
        )
    out = [buckets[k] for k in order]
    for p in out:
        p["items"].sort(
            key=lambda it: (int(it.get("day_offset") or 0), int(it.get("position") or 0))
        )
    return out


def _find_id_by_slug(supabase, slug: str, city_slug: Optional[str]) -> Optional[str]:
    if not slug:
        return None
    try:
        q = (
            supabase.table("itineraries")
            .select("id")
            .eq("slug", slug)
            .eq("author_kind", "admin")
            .limit(1)
        )
        if city_slug:
            q = q.eq("city_slug", city_slug)
        res = q.execute()
        if res.data:
            return str(res.data[0]["id"])
    except Exception as e:
        logger.warning("find by slug: %s", e)
    return None


def import_admin_parcours_csv(
    supabase,
    csv_text: str,
    *,
    publish: bool = True,
) -> Dict[str, Any]:
    """Upsert parcours from export CSV (create/update + optional publish)."""
    from activities.itineraries_admin import (
        create_admin_itinerary,
        publish_admin_itinerary,
        update_admin_itinerary,
    )

    raw = csv_text.lstrip("\ufeff")
    reader = csv.DictReader(io.StringIO(raw))
    rows = [dict(r) for r in reader]
    parcours = group_csv_rows_to_parcours(rows)
    results: List[Dict[str, Any]] = []

    for p in parcours:
        slug = p.get("slug")
        city = p.get("city_slug")
        itin_id = p.get("parcours_id") or _find_id_by_slug(supabase, slug or "", city)
        action = "update"
        if not itin_id:
            action = "create"
            created = create_admin_itinerary(
                supabase,
                title=p["title"],
                city_slug=city,
                cover_image=p.get("cover_image"),
            )
            if not created.get("ok"):
                results.append(
                    {
                        "ok": False,
                        "action": action,
                        "slug": slug,
                        "error": created.get("error") or "create_failed",
                    }
                )
                continue
            itin_id = str((created.get("itinerary") or {}).get("id") or "")
            if not itin_id:
                results.append(
                    {"ok": False, "action": action, "slug": slug, "error": "no_id"}
                )
                continue

        patch = {
            "title": p["title"],
            "subtitle": p.get("subtitle"),
            "intro": p.get("intro") or "",
            "slug": slug,
            "city_slug": city,
            "cover_image": p.get("cover_image"),
            "duration_kind": p.get("duration_kind"),
            "occasions": p.get("occasions") or [],
            "budget_estimate_eur": p.get("budget_estimate_eur"),
            "budget_basis": p.get("budget_basis"),
            "pace": p.get("pace"),
            "ideal_for": p.get("ideal_for") or [],
            "transport_modes": p.get("transport_modes") or [],
            "tips": p.get("tips"),
            "featured": bool(p.get("featured")),
            "sort_weight": p.get("sort_weight") or 0,
            "color_key": p.get("color_key"),
            "target_query": p.get("target_query"),
            "items": p.get("items") or [],
        }
        updated = update_admin_itinerary(supabase, itin_id, patch)
        if not updated.get("ok"):
            results.append(
                {
                    "ok": False,
                    "action": action,
                    "id": itin_id,
                    "slug": slug,
                    "error": updated.get("error") or "update_failed",
                    "blockers": updated.get("blockers"),
                }
            )
            continue

        published = False
        pub_err = None
        want_pub = publish and str(p.get("status") or "").lower() == "published"
        if want_pub:
            pub = publish_admin_itinerary(supabase, itin_id)
            published = bool(pub.get("ok"))
            if not published:
                pub_err = pub.get("error") or "publish_failed"
                results.append(
                    {
                        "ok": True,
                        "action": action,
                        "id": itin_id,
                        "slug": slug,
                        "title": p["title"],
                        "steps": len(p.get("items") or []),
                        "published": False,
                        "publish_error": pub_err,
                        "blockers": pub.get("blockers"),
                    }
                )
                continue

        results.append(
            {
                "ok": True,
                "action": action,
                "id": itin_id,
                "slug": slug,
                "title": p["title"],
                "steps": len(p.get("items") or []),
                "published": published or str(p.get("status") or "") == "published",
                "status": "published" if (published or want_pub and published) else p.get("status"),
            }
        )

    ok_n = sum(1 for r in results if r.get("ok"))
    return {
        "ok": ok_n == len(results),
        "imported": ok_n,
        "total": len(results),
        "results": results,
    }
