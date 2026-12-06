# -*- coding: utf-8 -*-
"""Upload WayPop brand icon + logo to Supabase Storage (media/brand)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from dotenv import load_dotenv

load_dotenv(ROOT / "backend" / ".env")

from media_storage import media_bucket  # noqa: E402
from supabase_client import get_supabase_service_client  # noqa: E402

ASSETS = [
    (
        ROOT / "frontend" / "public" / "brand" / "waypop-icon.png",
        "brand/waypop-icon.png",
        "image/png",
    ),
    (
        ROOT / "frontend" / "public" / "brand" / "waypop-logo.png",
        "brand/waypop-logo.png",
        "image/png",
    ),
]


def main() -> int:
    sb = get_supabase_service_client()
    bucket = media_bucket()
    out = []
    for local, path, ct in ASSETS:
        if not local.is_file():
            print("missing", local)
            return 1
        data = local.read_bytes()
        # upsert so re-runs replace brand assets
        sb.storage.from_(bucket).upload(
            path,
            data,
            file_options={
                "content-type": ct,
                "upsert": "true",
                "cache-control": "31536000",
            },
        )
        public = sb.storage.from_(bucket).get_public_url(path)
        url = public
        if isinstance(public, dict):
            url = public.get("publicUrl") or public.get("public_url") or ""
        url = str(url or "").rstrip("?")
        out.append({"path": path, "url": url, "bytes": len(data)})
        print("ok", path, "→", url)
    print(json.dumps({"ok": True, "assets": out}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
