from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import os

from app.routers import ai, route, geocode, scene
from app.campuses import CAMPUSES
from app.middleware import AccessibilityGuardrailMiddleware

app = FastAPI(
    title="AccessRoute",
    description="AI-powered accessible navigation — find routes tailored to your mobility needs.",
    version="1.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(AccessibilityGuardrailMiddleware)

# Routers
app.include_router(ai.router, prefix="/api/ai", tags=["AI"])
app.include_router(route.router, prefix="/api/route", tags=["Route"])
app.include_router(geocode.router, prefix="/api/geocode", tags=["Geocode"])

app.include_router(scene.router, prefix="/api/campuses", tags=["Campus"])

# Serve the frontend
_static_dir = os.path.join(os.path.dirname(__file__), "..", "static")
app.mount("/static", StaticFiles(directory=_static_dir), name="static")


@app.get("/", include_in_schema=False)
async def serve_index():
    return FileResponse(os.path.join(_static_dir, "index.html"))


@app.get("/health")
async def health():
    return {"status": "ok", "service": "AccessRoute"}


@app.get("/api/campuses", tags=["Campus"])
async def campuses():
    return CAMPUSES
