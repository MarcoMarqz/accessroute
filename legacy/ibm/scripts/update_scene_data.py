"""Refresh the three small public OSM campus snapshots. Run from project root."""
import asyncio
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.campuses import CAMPUSES
from app.services.campus_scene import fetch_scene, SNAPSHOT_DIR

async def main():
    SNAPSHOT_DIR.mkdir(parents=True,exist_ok=True)
    for campus in CAMPUSES:
        try:
            scene=await fetch_scene(campus['id'])
            path=SNAPSHOT_DIR/f"{campus['id']}.json"
            path.write_text(json.dumps(scene,separators=(',',':')))
            print(campus['short_name'],len(scene['buildings']),'buildings,',len(scene['paths']),'paths,',len(scene['trees']),'mapped trees',flush=True)
        except Exception as error: print(campus['short_name'],type(error).__name__,str(error)[:100],flush=True)
        await asyncio.sleep(2)

if __name__=='__main__': asyncio.run(main())
