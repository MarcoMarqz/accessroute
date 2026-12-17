"""
IBM Granite-powered service.

Responsibilities:
1. Parse a free-text mobility needs description into structured profile.
2. Generate a plain-language accessibility summary for a computed route.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from app.config import settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Model initialisation (lazy singleton)
# ---------------------------------------------------------------------------

_model: ModelInference | None = None


def _get_model() -> ModelInference:
    global _model
    if _model is None:
        if not settings.watsonx_api_key or not settings.watsonx_project_id:
            raise RuntimeError("Add your IBM watsonx credentials to .env to use AI preferences.")
        from ibm_watsonx_ai import APIClient, Credentials
        from ibm_watsonx_ai.foundation_models import ModelInference
        from ibm_watsonx_ai.metanames import GenTextParamsMetaNames as GenParams

        credentials = Credentials(
            url=settings.watsonx_url,
            api_key=settings.watsonx_api_key,
        )
        client = APIClient(credentials=credentials, project_id=settings.watsonx_project_id)
        _model = ModelInference(
            model_id="ibm/granite-3-8b-instruct",
            api_client=client,
            params={
                GenParams.MAX_NEW_TOKENS: 512,
                GenParams.TEMPERATURE: 0.2,
                GenParams.REPETITION_PENALTY: 1.1,
            },
        )
    return _model


# ---------------------------------------------------------------------------
# Mobility profile parsing
# ---------------------------------------------------------------------------

_PROFILE_SYSTEM = """\
You are AccessRoute's accessibility assistant. \
Extract a structured mobility profile from the user's description. \
Respond ONLY with valid JSON matching this schema:
{
  "profile_name": "<short label, e.g. Wheelchair User>",
  "needs_wheelchair_route": true|false,
  "avoids_stairs": true|false,
  "avoids_steep_inclines": true|false,
  "needs_tactile_paving": true|false,
  "needs_rest_stops": true|false,
  "uses_crutches_or_walker": true|false,
  "has_visual_impairment": true|false,
  "has_hearing_impairment": true|false,
  "extra_notes": "<any other relevant details>"
}
Do not include markdown fences or extra text — JSON only."""


def parse_mobility_profile(user_description: str) -> dict[str, Any]:
    """Return a structured accessibility profile dict from free-text input."""
    model = _get_model()
    prompt = (
        f"<|system|>\n{_PROFILE_SYSTEM}\n<|user|>\n{user_description}\n<|assistant|>\n"
    )
    response = model.generate_text(prompt=prompt)
    text = response.strip()
    # Strip any accidental markdown fences
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        logger.warning("Granite returned non-JSON for profile; using defaults. Raw: %s", text)
        return {
            "profile_name": "Custom",
            "needs_wheelchair_route": False,
            "avoids_stairs": True,
            "avoids_steep_inclines": False,
            "needs_tactile_paving": False,
            "needs_rest_stops": False,
            "uses_crutches_or_walker": False,
            "has_visual_impairment": False,
            "has_hearing_impairment": False,
            "extra_notes": user_description,
        }


# ---------------------------------------------------------------------------
# Route accessibility summary
# ---------------------------------------------------------------------------

_SUMMARY_SYSTEM = """\
You are AccessRoute's accessibility assistant. \
Given a route's details and the user's mobility profile, write a clear, \
compassionate plain-language accessibility summary (3–5 sentences). \
Flag any potential barriers (steps, steep segments, missing kerb cuts, \
narrow footpaths). End with an encouragement line. \
Do NOT include JSON. Do NOT repeat the raw data verbatim."""


def summarise_route(
    profile: dict[str, Any],
    route_summary: dict[str, Any],
) -> str:
    """Return a natural-language accessibility summary for the given route."""
    model = _get_model()
    context = json.dumps(
        {"mobility_profile": profile, "route_data": route_summary}, indent=2
    )
    prompt = (
        f"<|system|>\n{_SUMMARY_SYSTEM}\n<|user|>\n{context}\n<|assistant|>\n"
    )
    return model.generate_text(prompt=prompt).strip()
