# -*- coding: utf-8 -*-
"""Import admin pops from WayPop CSV (parcours fields only — no CC/attribution)."""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))

from dotenv import load_dotenv

load_dotenv(BACKEND / ".env")

from activities.itineraries_csv import CSV_COLUMNS, import_admin_parcours_csv  # noqa: E402
from supabase_client import get_supabase_service_client  # noqa: E402


def main() -> int:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if not src or not src.is_file():
        raise SystemExit(
            "Usage: python scripts/import_waypop_pops_csv.py <path-to-waypop-pops.csv>"
        )

    dest = ROOT / "waypop-pops.csv"
    shutil.copy2(src, dest)
    print(f"copied -> {dest}")

    raw = src.read_text(encoding="utf-8-sig")
    # import_admin_parcours_csv already ignores unknown columns via DictReader + CSV mapping
    sb = get_supabase_service_client()
    # Respect status from CSV (only rows marked published are published)
    result = import_admin_parcours_csv(sb, raw, publish=True)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    print("known_waypop_columns", len(CSV_COLUMNS))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
