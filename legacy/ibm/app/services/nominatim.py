"""Explicit, campus-bounded geocoding. No remote autocomplete.

Public provider policy: https://operations.osmfoundation.org/policies/nominatim/
One shared request queue (1 request/second) and a bounded 1-day cache per worker.
Run one worker with the public provider; use a self-hosted/contracted provider
and a shared limiter for a multi-worker or higher-traffic deployment.
"""
from __future__ import annotations

import asyncio
import time
from collections import OrderedDict
from typing import Any
import httpx
from app.config import settings

_HEADERS = {"User-Agent": "AccessRoute/1.1 (college-campus-navigation)"}
_lock = asyncio.Lock()
_last_request = 0.0
_cache: OrderedDict[tuple, tuple[float, Any]] = OrderedDict()


async def _request(endpoint: str, params: dict) -> Any:
    global _last_request
    key = (endpoint, tuple(sorted(params.items())))
    async with _lock:
        cached = _cache.get(key)
        if cached and time.monotonic() - cached[0] < 86400:
            _cache.move_to_end(key)
            return cached[1]
        await asyncio.sleep(max(0, 1.05 - (time.monotonic() - _last_request)))
        _last_request = time.monotonic()
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                f"{settings.nominatim_url.rstrip('/')}/{endpoint}", headers=_HEADERS, params=params
            )
        response.raise_for_status()
        data = response.json()
        _cache[key] = (time.monotonic(), data)
        if len(_cache) > 256:
            _cache.popitem(last=False)
        return data


async def geocode(query: str, bounds: list[float]) -> list[dict[str, Any]]:
    west, south, east, north = bounds
    results = await _request("search", {
        "q": query, "format": "jsonv2", "limit": 5, "addressdetails": 1,
        "viewbox": f"{west},{north},{east},{south}", "bounded": 1,
    })
    return [{
        "display_name": r.get("display_name", ""), "lat": float(r["lat"]),
        "lon": float(r["lon"]), "place_id": r.get("place_id"), "type": r.get("type", ""),
    } for r in results]


async def reverse_geocode(lat: float, lon: float) -> dict[str, Any]:
    data = await _request("reverse", {"lat": lat, "lon": lon, "format": "jsonv2"})
    if "error" in data:
        raise ValueError("No address found for this point")
    return {"display_name": data.get("display_name", ""), "address": data.get("address", {}),
            "lat": float(data.get("lat", lat)), "lon": float(data.get("lon", lon))}
