# -*- coding: utf-8 -*-
"""Publish all admin draft itineraries (or those listed in waypop-pops.csv)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))

from dotenv import load_dotenv

load_dotenv(BACKEND / ".env")

from activities.itineraries_admin import publish_admin_itinerary  # noqa: E402
from supabase_client import get_supabase_service_client  # noqa: E402


def main() -> int:
    sb = get_supabase_service_client()
    res = (
        sb.table("itineraries")
        .select("id,slug,title,status,visibility,author_kind")
        .eq("author_kind", "admin")
        .eq("status", "draft")
        .execute()
    )
    drafts = list(res.data or [])
    print(f"drafts={len(drafts)}")
    results = []
    for row in drafts:
        pub = publish_admin_itinerary(sb, str(row["id"]))
        results.append(
            {
                "id": row["id"],
                "slug": row.get("slug"),
                "title": row.get("title"),
                "ok": bool(pub.get("ok")),
                "error": pub.get("error"),
                "blockers": pub.get("blockers"),
            }
        )
        status = "ok" if pub.get("ok") else f"FAIL {pub.get('error')}"
        print(f"  {status}  {row.get('slug')}")
    ok_n = sum(1 for r in results if r["ok"])
    out = {"ok": ok_n == len(results), "published": ok_n, "total": len(results), "results": results}
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0 if out["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
