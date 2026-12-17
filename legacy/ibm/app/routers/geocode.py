from __future__ import annotations
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from typing import Any
from app.campuses import get_campus, require_inside, contains
from app.services.nominatim import geocode, reverse_geocode
from app.services.campus_scene import get_scene

router = APIRouter()


class GeoResult(BaseModel):
    display_name: str
    lat: float
    lon: float
    place_id: int | None = None
    type: str = ""


class ReverseResult(BaseModel):
    display_name: str
    address: dict[str, Any]
    lat: float
    lon: float


async def local_places(campus,query):
    """Search the bundled campus building names before requesting a geocoder."""
    try:
        scene=await get_scene(campus['id'])
    except Exception:
        return []
    tokens=query.casefold().split()
    matches=[]
    for building in scene['buildings']:
        name=building.get('name','')
        if not name or not all(token in name.casefold() for token in tokens):continue
        ring=building['ring'][:-1]
        lat=sum(p[1] for p in ring)/len(ring);lon=sum(p[0] for p in ring)/len(ring)
        if contains(campus,lat,lon):matches.append({'display_name':f"{name}, {campus['short_name']}",'lat':lat,'lon':lon,'type':'building'})
    matches.sort(key=lambda r:(len(r['display_name']),r['display_name']))
    return matches[:5]


@router.get("/search", response_model=list[GeoResult])
async def search(campus_id: str, q: str = Query(..., min_length=2, max_length=200)):
    campus = get_campus(campus_id)
    if len(q.strip()) < 2:
        raise HTTPException(status_code=422, detail="Enter at least two characters.")
    local = await local_places(campus,q.strip())
    if local:
        return local
    try:
        results = await geocode(q.strip(), campus["bounds"])
    except Exception:
        raise HTTPException(status_code=502, detail="Location search is unavailable. Try again or choose a point on the map.")
    return [r for r in results if contains(campus, r["lat"], r["lon"])]


@router.get("/reverse", response_model=ReverseResult)
async def reverse(campus_id: str, lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)):
    campus = get_campus(campus_id)
    require_inside(campus, lat, lon)
    try:
        result = await reverse_geocode(lat, lon)
    except Exception:
        raise HTTPException(status_code=502, detail="No address found. You can still choose this point on the map.")
    # Reverse geocoding snaps to a nearby named feature. Preserve the user's exact
    # validated map/GPS position rather than potentially moving them off campus.
    result["lat"], result["lon"] = lat, lon
    return result
