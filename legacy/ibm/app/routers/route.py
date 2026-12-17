from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from app.campuses import get_campus, require_inside, contains
from typing import Any
import httpx

from app.services.ors import (
    get_route,
    PROFILE_WHEELCHAIR,
    PROFILE_FOOT_WALKING,
)

router = APIRouter()

VALID_PROFILES = {PROFILE_WHEELCHAIR, PROFILE_FOOT_WALKING}


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class RouteRequest(BaseModel):
    campus_id: str
    start_lon: float = Field(ge=-180, le=180)
    start_lat: float = Field(ge=-90, le=90)
    end_lon: float = Field(ge=-180, le=180)
    end_lat: float = Field(ge=-90, le=90)
    profile: str = PROFILE_WHEELCHAIR  # "wheelchair" | "foot-walking"


class RouteResponse(BaseModel):
    profile: str
    geometry: list[list[float]]      # [[lon, lat], ...]
    distance_m: float
    duration_s: float
    elevation_gain_m: float
    elevation_loss_m: float
    steps: list[dict[str, Any]]
    warnings: list[str]
    is_preview: bool = False
    routing_source: str = "openrouteservice"
    snapped_start_m: float = 0
    snapped_end_m: float = 0


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------

@router.post("/directions", response_model=RouteResponse, summary="Get accessible route")
async def directions(body: RouteRequest):
    """
    Fetch an accessible route between two coordinates.
    With an ORS key, use the requested provider profile. Without one, return
    an explicitly unverified campus-map preview; stair segments are excluded
    from wheelchair-mode previews.
    """
    campus = get_campus(body.campus_id)
    require_inside(campus, body.start_lat, body.start_lon)
    require_inside(campus, body.end_lat, body.end_lon)
    if (body.start_lat, body.start_lon) == (body.end_lat, body.end_lon):
        raise HTTPException(status_code=422, detail="Choose different start and destination points.")
    if body.profile not in VALID_PROFILES:
        raise HTTPException(
            status_code=422,
            detail=f"profile must be one of {sorted(VALID_PROFILES)}",
        )
    try:
        result = await get_route(
            start=(body.start_lon, body.start_lat),
            end=(body.end_lon, body.end_lat),
            profile=body.profile,
            campus_id=body.campus_id,
        )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="The routing provider is unavailable. Please try again.")
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    geometry = result.get("geometry", [])
    if len(geometry) < 2:
        raise HTTPException(status_code=502, detail="The routing provider returned an empty route.")
    if any(not contains(campus, point[1], point[0]) for point in geometry):
        raise HTTPException(status_code=422, detail="This route leaves the supported campus area. Try another start or destination.")
    return RouteResponse(**result)
