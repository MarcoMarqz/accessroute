from fastapi import APIRouter, HTTPException
from app.services.campus_scene import get_scene
from app.campuses import get_campus

router = APIRouter()

@router.get('/{campus_id}/scene')
async def campus_scene(campus_id: str):
    get_campus(campus_id)
    try:
        return await get_scene(campus_id)
    except Exception:
        raise HTTPException(status_code=503,detail='Campus scenery is temporarily unavailable. Your route and directions still work.')
