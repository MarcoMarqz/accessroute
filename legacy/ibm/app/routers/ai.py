from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Any
from starlette.concurrency import run_in_threadpool

from app.services.granite import parse_mobility_profile, summarise_route

router = APIRouter()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class ProfileRequest(BaseModel):
    description: str  # free-text mobility description from the user


class ProfileResponse(BaseModel):
    profile: dict[str, Any]


class SummaryRequest(BaseModel):
    profile: dict[str, Any]
    route_summary: dict[str, Any]


class SummaryResponse(BaseModel):
    summary: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/profile", response_model=ProfileResponse, summary="Parse mobility profile")
async def build_profile(body: ProfileRequest):
    """
    Send a plain-language description of your mobility needs.
    IBM Granite returns a structured accessibility profile.
    """
    if not body.description.strip():
        raise HTTPException(status_code=422, detail="Description must not be empty.")
    try:
        profile = await run_in_threadpool(parse_mobility_profile, body.description)
    except Exception:
        raise HTTPException(status_code=503, detail="IBM preferences are unavailable. You can still choose a route mode and find a route.")
    return ProfileResponse(profile=profile)


@router.post("/summary", response_model=SummaryResponse, summary="Summarise route accessibility")
async def route_summary(body: SummaryRequest):
    """
    Given a mobility profile and route data, IBM Granite returns a plain-language
    accessibility summary highlighting any barriers or concerns.
    """
    try:
        summary = await run_in_threadpool(summarise_route, body.profile, body.route_summary)
    except Exception:
        raise HTTPException(status_code=503, detail="IBM route insights are unavailable. Your route and directions are still ready.")
    return SummaryResponse(summary=summary)
