"""Shared campus catalog. Bounds are approximate supported service areas.

Coordinates in bounds use GeoJSON order: west, south, east, north.
These are not university property boundaries or verified accessibility maps.
"""
import json
import math
from pathlib import Path
from fastapi import HTTPException

CAMPUSES = json.loads((Path(__file__).parent / "data" / "campuses.json").read_text())
_BY_ID = {campus["id"]: campus for campus in CAMPUSES}


def get_campus(campus_id: str) -> dict:
    campus = _BY_ID.get(campus_id)
    if campus is None:
        raise HTTPException(status_code=422, detail="Choose a supported campus first.")
    return campus


def contains(campus: dict, lat: float, lon: float) -> bool:
    west, south, east, north = campus["bounds"]
    return math.isfinite(lat) and math.isfinite(lon) and south <= lat <= north and west <= lon <= east


def require_inside(campus: dict, lat: float, lon: float) -> None:
    if not contains(campus, lat, lon):
        raise HTTPException(status_code=422, detail=f"Choose a location inside the supported {campus['short_name']} campus area.")
