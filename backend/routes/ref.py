import csv
import json
import os
import sys
import threading
import time
from collections import defaultdict
from datetime import date, timedelta
from typing import List, Optional, Tuple

from ryanair_routes import any_served_link, fetch_destinations_by_country
from airports_catalog import common_airports_from_travelpayouts, merge_airport_lists
from city_names_fr import (
    CITY_FR_BY_IATA,
    COUNTRY_FR_BY_ISO,
    city_for_code,
    country_for_code,
    localize_airport_dict,
)
from fastapi import APIRouter, HTTPException, Query

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'ryanair-py'))
from ryanair import Ryanair

router = APIRouter()

# Merged catalog — avoid Ryanair locate + TP on every keystroke / mount
_AIRPORTS_MERGED_CACHE: Optional[Tuple[float, List[dict]]] = None
_AIRPORTS_MERGED_TTL_S = 6 * 60 * 60
_TP_ENRICH_LOCK = threading.Lock()
_TP_ENRICH_STARTED = False


def _generate_airports_from_api(country_names: dict) -> List[dict]:
    """Charge les aéroports actifs Ryanair via l'API locate (source de vérité)."""
    import urllib.request

    url = 'https://www.ryanair.com/api/views/locate/5/airports/fr/active'
    try:
        print("Chargement des aeroports actifs Ryanair...")
        req = urllib.request.Request(
            url,
            headers={'User-Agent': 'WayPop/1.0', 'Accept': 'application/json'},
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode('utf-8'))

        airports_list = []
        for item in data if isinstance(data, list) else []:
            code = (item.get('code') or '').strip().upper()
            if len(code) != 3:
                continue
            name = (item.get('name') or code).strip()
            city = ((item.get('city') or {}).get('name') or name).strip()
            if _is_aerodrome_label(name, city):
                continue
            iso = ((item.get('country') or {}).get('code') or '').strip().upper()
            airports_list.append(
                localize_airport_dict(
                    {
                        'code': code,
                        'name': name,
                        'city': CITY_FR_BY_IATA.get(code) or city,
                        'country': country_names.get(iso, iso or 'Europe'),
                    }
                )
            )

        airports_list.sort(key=lambda a: a['code'])
        print(f"  OK {len(airports_list)} aeroport(s) Ryanair")
        return airports_list
    except Exception as e:
        print(f"Erreur generation aeroports API: {e}")
        return list(_FALLBACK_AIRPORTS)


_FALLBACK_AIRPORTS = [
    {'code': 'BVA', 'name': 'Paris Beauvais', 'city': 'Paris', 'country': 'France'},
    {'code': 'CDG', 'name': 'Charles de Gaulle', 'city': 'Paris', 'country': 'France'},
    {'code': 'ORY', 'name': 'Orly', 'city': 'Paris', 'country': 'France'},
    {'code': 'MRS', 'name': 'Marseille Provence', 'city': 'Marseille', 'country': 'France'},
    {'code': 'NCE', 'name': 'Nice', 'city': 'Nice', 'country': 'France'},
    {'code': 'TLS', 'name': 'Toulouse', 'city': 'Toulouse', 'country': 'France'},
    {'code': 'NTE', 'name': 'Nantes', 'city': 'Nantes', 'country': 'France'},
    {'code': 'LYS', 'name': 'Lyon', 'city': 'Lyon', 'country': 'France'},
    {'code': 'DUB', 'name': 'Dublin', 'city': 'Dublin', 'country': 'Irlande'},
    {'code': 'BCN', 'name': 'Barcelone', 'city': 'Barcelone', 'country': 'Espagne'},
    {'code': 'LIS', 'name': 'Lisbonne', 'city': 'Lisbonne', 'country': 'Portugal'},
]


_AERODROME_RE = None


def _is_aerodrome_label(*parts: str) -> bool:
    global _AERODROME_RE
    if _AERODROME_RE is None:
        import re

        _AERODROME_RE = re.compile(
            r"\b(a[ée]rodrome|aerodrome|airfield|heliport|ulm|seaplane|hydravion)\b",
            re.IGNORECASE,
        )
    blob = " ".join(p for p in parts if p)
    return bool(_AERODROME_RE.search(blob))


def _airports_from_csv(country_names: dict) -> List[dict]:
    out: List[dict] = []
    airports_file = os.path.normpath(
        os.path.join(
            os.path.dirname(__file__),
            "..",
            "..",
            "ryanair-py",
            "ryanair",
            "airports.csv",
        )
    )
    try:
        if not os.path.isfile(airports_file):
            return out
        with open(airports_file, "r", encoding="utf-8", errors="replace") as f:
            reader = csv.DictReader(f)
            for row in reader:
                iata_code = (row.get("iata_code") or "").strip()
                municipality = (row.get("municipality") or "").strip()
                iso_country = (row.get("iso_country") or "").strip()
                airport_name = (row.get("name") or "").strip()
                if not iata_code or len(iata_code) != 3:
                    continue
                if iata_code.upper() == "XCR":
                    continue
                # Search / picker: drop aerodromes & airfields.
                if _is_aerodrome_label(airport_name, municipality):
                    continue
                out.append(
                    localize_airport_dict(
                        {
                            "code": iata_code,
                            "name": airport_name or "N/A",
                            "city": municipality or "N/A",
                            "country": country_names.get(iso_country, iso_country),
                        }
                    )
                )
    except OSError as e:
        print(f"airports.csv skip: {e}")
    return out


def _build_fast_airports() -> List[dict]:
    """CSV / fallback only — never blocks on Ryanair or Travelpayouts."""
    country_names = dict(COUNTRY_FR_BY_ISO)
    csv_list = _airports_from_csv(country_names)
    return list(csv_list) or list(_FALLBACK_AIRPORTS)


def _enrich_airports_background(base: List[dict]) -> None:
    """Background: Ryanair locate + TP dumps → update process cache."""
    global _AIRPORTS_MERGED_CACHE, _TP_ENRICH_STARTED
    try:
        country_names = dict(COUNTRY_FR_BY_ISO)
        ryanair = _generate_airports_from_api(country_names) or []
        if not ryanair:
            ryanair = list(base)
        try:
            common = common_airports_from_travelpayouts(country_names)
        except Exception as e:
            print(f"travelpayouts airports skip: {e}")
            common = []
        # Keep CSV/base hubs (CDG, ORY, …) — Ryanair-only lists miss them
        # (Paris would otherwise collapse to BVA only).
        merged = (
            merge_airport_lists(base, ryanair, common)
            or list(base)
            or list(ryanair)
            or list(_FALLBACK_AIRPORTS)
        )
        _AIRPORTS_MERGED_CACHE = (time.time(), merged)
        print(f"  OK airports enrich: {len(merged)} total")
    except Exception as e:
        print(f"airports enrich skip: {e}")
    finally:
        with _TP_ENRICH_LOCK:
            _TP_ENRICH_STARTED = False


def _schedule_airports_enrich(base: List[dict]) -> None:
    global _TP_ENRICH_STARTED
    with _TP_ENRICH_LOCK:
        if _TP_ENRICH_STARTED:
            return
        _TP_ENRICH_STARTED = True
    t = threading.Thread(
        target=_enrich_airports_background,
        args=(list(base),),
        name="airports-enrich",
        daemon=True,
    )
    t.start()


def _merged_airports_cached() -> List[dict]:
    """Fast path for HTTP: warm cache or CSV; Ryanair+TP enrich async."""
    global _AIRPORTS_MERGED_CACHE
    now = time.time()
    if (
        _AIRPORTS_MERGED_CACHE is not None
        and now - _AIRPORTS_MERGED_CACHE[0] < _AIRPORTS_MERGED_TTL_S
        and _AIRPORTS_MERGED_CACHE[1]
    ):
        return _AIRPORTS_MERGED_CACHE[1]
    airports = _build_fast_airports()
    _AIRPORTS_MERGED_CACHE = (now, airports)
    _schedule_airports_enrich(airports)
    return airports


def warm_airports_cache() -> None:
    """Startup warm-up so the first client does not wait on Ryanair locate."""
    try:
        n = len(_merged_airports_cached())
        print(f"✅ Airports cache warm: {n}")
    except Exception as e:
        print(f"⚠️  Airports warm-up: {e}")


@router.get("/api/airports")
def get_airports(query: Optional[str] = None):
    """Ryanair actives (+ TP enrich async), labels FR."""
    try:
        airports = [
            a
            for a in _merged_airports_cached()
            if str(a.get("code") or "").strip().upper() != "XCR"
        ]

        if query:
            query_lower = query.lower()
            airports = [
                a
                for a in airports
                if (
                    query_lower in a["code"].lower()
                    or query_lower in a["name"].lower()
                    or query_lower in a["city"].lower()
                    or query_lower in a["country"].lower()
                )
            ]

        return {"airports": airports, "count": len(airports)}
    except Exception as e:
        # Never hard-fail the mobile/search cold start
        print(f"get_airports fatal: {e}")
        return {"airports": list(_FALLBACK_AIRPORTS), "count": len(_FALLBACK_AIRPORTS)}


@router.get("/api/routes/link")
def routes_link(
    from_: str = Query("", alias="from"),
    to: str = Query(""),
):
    """Positive Ryanair link check: any origin serves any arrival IATA.

    Query: ``from`` (comma IATAs) + ``to`` (comma IATAs).
    No catalogue / country fallback — used to gate Pop Vol toggles.
    """
    dep = (from_ or "").strip()
    arr = (to or "").strip()
    if not dep or not arr:
        return {"ok": True, "linked": False, "from": [], "to": []}
    linked, origins, dests = any_served_link(dep, arr)
    return {
        "ok": True,
        "linked": bool(linked),
        "from": origins,
        "to": dests,
    }


@router.get("/api/destinations")
def get_destinations(airport: str = "BVA"):
    """Destinations: routes Ryanair si dispo, sinon catalogue commun (multi-compagnies)."""
    try:
        code = (airport or "BVA").strip().upper()
        if len(code) != 3:
            raise HTTPException(status_code=400, detail="Code aéroport invalide")

        destinations_par_pays = _destinations_from_routes(code)
        # Widget vide (ex. CDG/ORY) → catalogue commun direct, pas le fallback vols Ryanair
        if not destinations_par_pays:
            destinations_par_pays = _destinations_from_catalog(exclude_code=code)
        else:
            # Peu de routes Ryanair → enrichir avec le catalogue commun
            ryanair_count = sum(len(v) for v in destinations_par_pays.values())
            if ryanair_count < 15:
                destinations_par_pays = _merge_destination_maps(
                    destinations_par_pays,
                    _destinations_from_catalog(exclude_code=code),
                )

        result = {}
        for pays in sorted(destinations_par_pays.keys()):
            result[pays] = sorted(
                destinations_par_pays[pays].values(), key=lambda x: x["nom"]
            )

        total = sum(len(dests) for dests in result.values())
        print(
            f"  ✓ {total} destination(s) depuis {code} ({len(result)} pays)"
        )
        return {"destinations": result, "aeroport": code}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def _merge_destination_maps(base: dict, extra: dict) -> dict:
    out = defaultdict(dict)
    for pays, items in (base or {}).items():
        for code, dest in items.items():
            out[pays][code] = dest
    for pays, items in (extra or {}).items():
        for code, dest in items.items():
            if code not in out[pays]:
                out[pays][code] = dest
    return out


def _destinations_from_catalog(*, exclude_code: str) -> dict:
    """Popular airports as destinations for exclude / multi-airline UX."""
    country_names = dict(COUNTRY_FR_BY_ISO)
    airports = common_airports_from_travelpayouts(country_names)
    by_country = defaultdict(dict)
    for a in airports:
        dest_code = (a.get("code") or "").strip().upper()
        if dest_code == exclude_code or len(dest_code) != 3:
            continue
        if _is_aerodrome_label(a.get("name") or "", a.get("city") or ""):
            continue
        pays = (a.get("country") or "Autre").strip() or "Autre"
        city = city_for_code(dest_code, a.get("city") or a.get("name") or dest_code)
        if city and len(city) == 3 and city.isalpha() and city.upper() == dest_code:
            continue
        by_country[pays][dest_code] = {
            "code": dest_code,
            "nom": city,
            "pays": pays,
            "destinationFull": f"{city}, {pays}",
        }
    return by_country


def _destinations_from_routes(airport_code: str) -> dict:
    """Source de vérité: widget routes Ryanair (pas de destinations fantômes)."""
    print(f"🔍 Routes Ryanair depuis {airport_code}...")
    by_country = fetch_destinations_by_country(airport_code)
    print(f"  ✓ {sum(len(v) for v in by_country.values())} route(s) widget")
    return by_country


def _destinations_from_flights(airport_code: str) -> dict:
    api = Ryanair(currency="EUR")
    date_debut = date.today() + timedelta(days=30)
    date_fin = date_debut + timedelta(days=60)
    print(
        f"🔍 Fallback vols depuis {airport_code} du {date_debut} au {date_fin}..."
    )
    vols = api.get_cheapest_flights(
        airport=airport_code,
        date_from=date_debut,
        date_to=date_fin,
        max_price=1000,
    )
    by_country = defaultdict(dict)
    for vol in vols:
        dest_code = vol.destination
        dest_full = vol.destinationFull
        if ", " in dest_full:
            country = dest_full.split(", ")[-1]
        else:
            country = "Autre"
        if dest_code not in by_country[country]:
            city = city_for_code(dest_code, dest_full.split(",")[0].strip())
            pays = country_for_code(dest_code, country) or country
            by_country[pays][dest_code] = {
                "code": dest_code,
                "nom": city,
                "pays": pays,
                "destinationFull": f"{city}, {pays}",
            }
    return by_country
