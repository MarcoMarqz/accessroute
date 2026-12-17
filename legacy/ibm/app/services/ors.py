"""
OpenRouteService (ORS) wrapper.

Fetches accessible walking/wheelchair routes and enriches them with
elevation data already included in ORS responses.
Docs: https://openrouteservice.org/dev/#/api-docs
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

ORS_BASE = "https://api.openrouteservice.org/v2"

# ORS profile constants
PROFILE_WHEELCHAIR = "wheelchair"
PROFILE_FOOT_WALKING = "foot-walking"


def _headers() -> dict[str, str]:
    return {
        "Authorization": settings.ors_api_key,
        "Content-Type": "application/json",
    }


async def get_route(
    start: tuple[float, float],  # (lon, lat)
    end: tuple[float, float],    # (lon, lat)
    profile: str = PROFILE_WHEELCHAIR,
    campus_id: str | None = None,
) -> dict[str, Any]:
    """
    Request a route from ORS and return a simplified dict with:
      - geometry  : list of [lon, lat] coordinate pairs
      - distance_m: total distance in metres
      - duration_s: total duration in seconds
      - elevation_gain_m / elevation_loss_m
      - segments  : list of turn-by-turn instructions
      - warnings  : ORS accessibility warnings (if any)
    """
    if not settings.ors_api_key:
        if campus_id:
            from app.services.campus_route import get_campus_route
            return await get_campus_route(campus_id,start,end,profile)
        raise RuntimeError("Choose a campus to use the map-based preview, or configure ORS for live routing.")
    payload = {
        "coordinates": [list(start), list(end)],
        "elevation": True,
        "instructions": True,
        "instructions_format": "text",
        "extra_info": ["surface", "steepness", "waytype"],
        "preference": "recommended",
    }

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{ORS_BASE}/directions/{profile}/geojson",
            headers=_headers(),
            json=payload,
        )

    if resp.status_code == 403:
        raise RuntimeError("ORS API key is invalid or missing.")
    if resp.status_code != 200:
        raise RuntimeError(f"ORS error {resp.status_code}: {resp.text[:200]}")

    data = resp.json()
    feature = data["features"][0]
    props = feature["properties"]
    summary = props["summary"]
    segments = props.get("segments", [])

    # Flatten step instructions
    steps: list[dict[str, Any]] = []
    for seg in segments:
        for step in seg.get("steps", []):
            steps.append(
                {
                    "instruction": step.get("instruction", ""),
                    "distance_m": step.get("distance", 0),
                    "duration_s": step.get("duration", 0),
                    "type": step.get("type", -1),
                    "name": step.get("name", ""),
                    "way_points": step.get("way_points", []),
                }
            )

    # Extract coordinates (GeoJSON: [lon, lat] or [lon, lat, ele])
    raw_coords = feature["geometry"]["coordinates"]
    geometry = [c[:3] for c in raw_coords]

    # Elevation summary
    ascent = summary.get("ascent", 0)
    descent = summary.get("descent", 0)

    # Provider diagnostics about optional extra-info fields are not travel
    # instructions. Keep real routing/barrier warnings, omit these diagnostics.
    warnings = [w.get("message", "") for w in props.get("warnings", [])
                if w.get("message") and not w["message"].lower().startswith("extra info requested")]


    return {
        "profile": profile,
        "geometry": geometry,
        "distance_m": summary.get("distance", 0),
        "duration_s": summary.get("duration", 0),
        "elevation_gain_m": ascent,
        "elevation_loss_m": descent,
        "steps": steps,
        "warnings": warnings,
    }
