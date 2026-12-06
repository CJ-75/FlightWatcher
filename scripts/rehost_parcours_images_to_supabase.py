# -*- coding: utf-8 -*-
"""Rehost Wikipedia / Wikimedia parcours images into Supabase Storage.

Updates itineraries.cover_image, itinerary_items.photo and meta.photos.
Skips URLs already on Supabase media bucket.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import unquote, urlparse

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
load_dotenv(ROOT / "backend" / ".env")

from media_storage import upload_bytes  # noqa: E402
from supabase_client import get_supabase_service_client  # noqa: E402

OWNER = "editorial-fix"
UA = "WayPop/1.0 (https://waypop.co; rehost-parcours; contact=support@waypop.co)"
CACHE_PATH = ROOT / "scripts" / ".rehost_url_map.json"

WIKI_HOST_HINTS = (
    "wikipedia.org",
    "wikimedia.org",
    "wikidata.org",
)


def is_supabase_media(url: str) -> bool:
    u = (url or "").lower()
    return "storage/v1/object/public/media/" in u or "storage/v1/render/image/public/media/" in u


def is_external_wiki(url: str) -> bool:
    u = (url or "").strip()
    if not u or not u.startswith("http"):
        return False
    if is_supabase_media(u):
        return False
    host = (urlparse(u).hostname or "").lower()
    return any(h in host for h in WIKI_HOST_HINTS)


def load_cache() -> Dict[str, str]:
    if not CACHE_PATH.is_file():
        return {}
    try:
        data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        return {str(k): str(v) for k, v in (data or {}).items() if k and v}
    except Exception:
        return {}


def save_cache(cache: Dict[str, str]) -> None:
    CACHE_PATH.write_text(
        json.dumps(cache, ensure_ascii=False, indent=2, sort_keys=True),
        encoding="utf-8",
    )


def filename_hint(url: str) -> str:
    path = unquote(urlparse(url).path)
    # Special:FilePath/Foo.jpg → Foo.jpg
    if "/Special:FilePath/" in path:
        name = path.split("/Special:FilePath/", 1)[1]
        name = name.split("?")[0].replace(" ", "_")
        return name or "image.jpg"
    base = path.rsplit("/", 1)[-1] or "image.jpg"
    # strip 1280px- prefix from thumb urls
    if "px-" in base:
        base = base.split("px-", 1)[-1]
    return base[:120] or "image.jpg"


def download(url: str, client: httpx.Client) -> Tuple[bytes, str]:
    res = client.get(url)
    res.raise_for_status()
    ct = (res.headers.get("content-type") or "image/jpeg").split(";")[0].strip().lower()
    if ct == "image/jpg":
        ct = "image/jpeg"
    if not ct.startswith("image/"):
        # Special:FilePath sometimes returns HTML if blocked — fail clearly
        raise RuntimeError(f"not_an_image content-type={ct} url={url[:120]}")
    if ct not in {
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/heic",
        "image/heif",
    }:
        ct = "image/jpeg"
    return res.content, ct


def rehost_one(
    url: str,
    *,
    kind: str,
    client: httpx.Client,
    cache: Dict[str, str],
) -> str:
    if url in cache:
        return cache[url]
    if is_supabase_media(url):
        cache[url] = url
        return url

    data, ct = download(url, client)
    # Stable-ish name from content hash (dedupe identical bytes across URLs)
    digest = hashlib.sha1(data).hexdigest()[:16]
    hint = filename_hint(url)
    ext = "jpg"
    if "png" in ct:
        ext = "png"
    elif "webp" in ct:
        ext = "webp"
    elif "gif" in ct:
        ext = "gif"
    fname = f"{digest}-{hint}"
    if not fname.lower().endswith(("." + ext, ".jpeg", ".jpg", ".png", ".webp", ".gif")):
        fname = f"{fname}.{ext}"

    out = upload_bytes(
        data=data,
        filename=fname,
        content_type=ct,
        kind=kind,
        owner_id=OWNER,
    )
    remote = str(out["url"])
    cache[url] = remote
    return remote


def rewrite_url(url: Optional[str], mapping: Dict[str, str]) -> Optional[str]:
    if not url:
        return url
    return mapping.get(url, url)


def main() -> int:
    sb = get_supabase_service_client()
    cache = load_cache()

    itins = (
        sb.table("itineraries")
        .select("id,slug,cover_image,author_kind")
        .eq("author_kind", "admin")
        .execute()
        .data
        or []
    )
    itin_ids = [str(r["id"]) for r in itins]
    print(f"admin itineraries={len(itin_ids)}")

    # Fetch items in chunks
    items: List[Dict[str, Any]] = []
    chunk = 80
    for i in range(0, len(itin_ids), chunk):
        part = itin_ids[i : i + chunk]
        rows = (
            sb.table("itinerary_items")
            .select("id,itinerary_id,photo,meta")
            .in_("itinerary_id", part)
            .execute()
            .data
            or []
        )
        items.extend(rows)
    print(f"items={len(items)}")

    todo: List[Tuple[str, str]] = []  # (url, kind)
    for it in itins:
        u = str(it.get("cover_image") or "").strip()
        if is_external_wiki(u):
            todo.append((u, "parcours-cover"))
    for row in items:
        u = str(row.get("photo") or "").strip()
        if is_external_wiki(u):
            todo.append((u, "parcours-step"))
        meta = row.get("meta") if isinstance(row.get("meta"), dict) else {}
        photos = meta.get("photos") if isinstance(meta.get("photos"), list) else []
        for p in photos:
            pu = str(p or "").strip()
            if is_external_wiki(pu):
                todo.append((pu, "parcours-step"))

    # Unique URLs (prefer cover kind if same URL used as cover)
    kind_by_url: Dict[str, str] = {}
    for u, kind in todo:
        prev = kind_by_url.get(u)
        if prev == "parcours-cover":
            continue
        kind_by_url[u] = kind

    print(f"unique external wiki urls={len(kind_by_url)}")

    mapping: Dict[str, str] = dict(cache)
    ok = 0
    fail = 0
    headers = {"User-Agent": UA, "Accept": "image/*,*/*;q=0.8"}
    with httpx.Client(timeout=90.0, follow_redirects=True, headers=headers) as client:
        for idx, (url, kind) in enumerate(sorted(kind_by_url.items()), 1):
            if url in mapping and is_supabase_media(mapping[url]):
                ok += 1
                continue
            try:
                remote = rehost_one(url, kind=kind, client=client, cache=mapping)
                ok += 1
                print(f"[{idx}/{len(kind_by_url)}] ok → {remote[-60:]}")
                if idx % 10 == 0:
                    save_cache(mapping)
                time.sleep(0.15)  # be polite to Wikimedia
            except Exception as e:
                fail += 1
                print(f"[{idx}/{len(kind_by_url)}] FAIL {url[:90]} :: {e}")
                time.sleep(0.4)

    save_cache(mapping)
    print(f"rehost done ok={ok} fail={fail} mapped={len(mapping)}")

    # Apply mapping to DB
    cover_updates = 0
    for it in itins:
        old = str(it.get("cover_image") or "").strip()
        new = rewrite_url(old, mapping)
        if new and new != old:
            sb.table("itineraries").update({"cover_image": new}).eq("id", it["id"]).execute()
            cover_updates += 1
            print(f"cover {it.get('slug')} updated")

    item_updates = 0
    for row in items:
        old_photo = str(row.get("photo") or "").strip()
        new_photo = rewrite_url(old_photo, mapping) if old_photo else old_photo
        meta = dict(row.get("meta") or {}) if isinstance(row.get("meta"), dict) else {}
        photos = meta.get("photos") if isinstance(meta.get("photos"), list) else []
        new_photos = []
        changed_photos = False
        for p in photos:
            ps = str(p or "").strip()
            ns = rewrite_url(ps, mapping) if ps else ps
            if ns != ps:
                changed_photos = True
            if ns:
                new_photos.append(ns)
        patch: Dict[str, Any] = {}
        if new_photo and new_photo != old_photo:
            patch["photo"] = new_photo
        if changed_photos:
            meta["photos"] = new_photos
            patch["meta"] = meta
        elif new_photo and new_photo != old_photo:
            # keep meta.photos in sync when only photo column changed
            if new_photos:
                meta["photos"] = [
                    new_photo if p == old_photo else p for p in new_photos
                ]
                if old_photo and new_photo not in meta["photos"]:
                    meta["photos"] = [new_photo] + [
                        p for p in meta["photos"] if p != new_photo
                    ]
                patch["meta"] = meta
            elif new_photo:
                meta["photos"] = [new_photo]
                patch["meta"] = meta
        if patch:
            sb.table("itinerary_items").update(patch).eq("id", row["id"]).execute()
            item_updates += 1

    print(f"db cover_updates={cover_updates} item_updates={item_updates}")

    # Final host tally
    itins2 = (
        sb.table("itineraries")
        .select("cover_image")
        .eq("author_kind", "admin")
        .execute()
        .data
        or []
    )
    from collections import Counter

    hosts = Counter()
    for it in itins2:
        u = str(it.get("cover_image") or "").strip()
        if not u:
            continue
        hosts[urlparse(u).netloc.lower() or "(empty)"] += 1
    print("cover hosts after:", hosts.most_common(10))
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
