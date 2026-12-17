"""
Accessibility guardrails middleware.

Applied as a FastAPI middleware to:
1. Inject standard disclaimers into AI summary responses.
2. Detect and reject prompt-injection attempts in free-text fields.
3. Add accessibility-focused response headers.
"""

from __future__ import annotations

import re
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
import json
import logging

logger = logging.getLogger(__name__)

# Patterns that suggest prompt injection attempts
_INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?",
    r"you\s+are\s+now\s+a",
    r"act\s+as\s+(a\s+)?(different|new|another)",
    r"forget\s+(your|all)\s+",
    r"<\s*script",
    r"javascript\s*:",
]
_INJECTION_RE = re.compile("|".join(_INJECTION_PATTERNS), re.IGNORECASE)

DISCLAIMER = (
    "⚠️ Accessibility Note: This route information is AI-assisted and may not reflect "
    "real-time conditions. Always verify accessibility features on-site. "
    "In an emergency, call 911."
)


class AccessibilityGuardrailMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Check POST bodies on AI endpoints for injection
        if request.method == "POST" and "/api/ai/" in request.url.path:
            try:
                body_bytes = await request.body()
                body_text = body_bytes.decode("utf-8", errors="replace")
                if _INJECTION_RE.search(body_text):
                    logger.warning("Potential prompt injection blocked: %s", request.url.path)
                    return Response(
                        content=json.dumps({"detail": "Input contains disallowed patterns."}),
                        status_code=422,
                        media_type="application/json",
                    )
                # Reconstruct the request with the already-consumed body
                async def receive():
                    return {"type": "http.request", "body": body_bytes}
                request = Request(request.scope, receive)
            except Exception:
                pass  # Don't block on parse errors

        response: Response = await call_next(request)

        # Inject disclaimer into AI summary responses
        if request.url.path == "/api/ai/summary" and response.status_code == 200:
            try:
                body = b""
                async for chunk in response.body_iterator:
                    body += chunk
                data = json.loads(body)
                if "summary" in data:
                    data["summary"] = data["summary"] + f"\n\n{DISCLAIMER}"
                new_body = json.dumps(data).encode()
                return Response(
                    content=new_body,
                    status_code=response.status_code,
                    headers={key: value for key, value in response.headers.items() if key.lower() != "content-length"},
                    media_type="application/json",
                )
            except Exception:
                pass

        # Accessibility headers
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        return response
