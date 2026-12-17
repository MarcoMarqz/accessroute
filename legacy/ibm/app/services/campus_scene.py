"""Small, attributed OpenStreetMap campus snapshots for simple 3D previews.

Footprints and paths come from map data. Unknown building heights use a clearly
marked estimate. Snapshots keep the preview usable without a live map-data call.
"""
from __future__ import annotations
import asyncio
import json
import math
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
import httpx
from app.campuses import get_campus

SNAPSHOT_DIR = Path(__file__).resolve().parents[1] / 'data' / 'scenes'
_cache = {}
_lock = asyncio.Lock()


def height_metres(tags):
    value = str(tags.get('height', ''))
    match = re.search(r'\d+(?:\.\d+)?', value)
    if match:
        height = float(match.group()) * (.3048 if re.search(r"ft|feet|'", value) else 1)
        return max(3, min(150, height)), False
    match = re.search(r'\d+(?:\.\d+)?', str(tags.get('building:levels', '')))
    return max(3, min(100, float(match.group()) * 3.4 if match else 11)), True


def coordinates(geometry):
    result = []
    for p in geometry or []:
        lat, lon = p.get('lat'), p.get('lon')
        if isinstance(lat, (int,float)) and isinstance(lon, (int,float)) and math.isfinite(lat) and math.isfinite(lon):
            point = [lon, lat]
            if not result or point != result[-1]: result.append(point)
    return result


def join_rings(parts):
    pending = [list(part) for part in parts if len(part) >= 2]
    rings = []
    while pending:
        ring = pending.pop()
        while ring[0] != ring[-1]:
            for i, part in enumerate(pending):
                if ring[-1] == part[0]: ring.extend(part[1:])
                elif ring[-1] == part[-1]: ring.extend(reversed(part[:-1]))
                elif ring[0] == part[-1]: ring = part[:-1] + ring
                elif ring[0] == part[0]: ring = list(reversed(part[1:])) + ring
                else: continue
                pending.pop(i)
                break
            else: break
        if len(ring) >= 4 and ring[0] == ring[-1]: rings.append(ring)
    return rings


def point_inside(point, ring):
    x,y = point
    inside = False
    for a,b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > y) != (b[1] > y) and x < (b[0]-a[0]) * (y-a[1]) / (b[1]-a[1]) + a[0]: inside = not inside
    return inside


def parse_scene(data, campus_id):
    buildings, paths, areas, trees = [], [], [], []
    for element in data.get('elements', []):
        tags = element.get('tags', {})
        item_id = f"{element.get('type', 'way')}/{element.get('id', '')}"
        if element.get('type') == 'node':
            if tags.get('natural') == 'tree' and 'lat' in element and 'lon' in element:
                trees.append({'id':item_id,'point':[element['lon'],element['lat']]})
            continue
        points = coordinates(element.get('geometry'))
        if tags.get('building') and tags['building'] != 'no':
            height, estimated = height_metres(tags)
            if element.get('type') == 'relation':
                members = element.get('members', [])
                outers = join_rings([coordinates(m.get('geometry')) for m in members if m.get('role') in ('outer','')])
                inners = join_rings([coordinates(m.get('geometry')) for m in members if m.get('role') == 'inner'])
            else:
                outers = [points] if len(points) >= 4 and points[0] == points[-1] else []
                inners = []
            for i,ring in enumerate(outers):
                buildings.append({'id':f'{item_id}/{i}','name':tags.get('name',''), 'ring':ring,
                    'holes':[hole for hole in inners if point_inside(hole[0],ring)],
                    'height_m':height,'height_estimated':estimated})
        elif tags.get('highway') and len(points) >= 2 and not tags.get('area') == 'yes':
            kind = tags['highway']
            default_width = 6 if kind in ('residential','service','tertiary','secondary','unclassified') else 3
            width_match = re.search(r'\d+(?:\.\d+)?', str(tags.get('width','')))
            paths.append({'id':item_id,'kind':kind,'width_m':min(14,max(1,float(width_match.group()) if width_match else default_width)),'access':tags.get('access',''),'foot':tags.get('foot',''),'wheelchair':tags.get('wheelchair',''),'points':points})
        elif len(points) >= 4 and points[0] == points[-1]:
            kind = 'water' if tags.get('natural') == 'water' else 'grass'
            areas.append({'id':item_id,'kind':kind,'ring':points})
    return {'campus_id':campus_id,'buildings':buildings,'paths':paths,'areas':areas,'trees':trees,
        'source':'OpenStreetMap contributors','source_url':'https://www.openstreetmap.org/copyright',
        'license':'ODbL-1.0','captured_at':datetime.now(timezone.utc).isoformat(),
        'note':'Mapped footprints; building heights and ground are simplified.'}


def osm_elements(documents):
    nodes,ways,relations = {},{},{}
    for document in documents:
        root = ET.fromstring(document)
        for element in root:
            if element.tag == 'node': nodes[element.attrib['id']] = element
            elif element.tag == 'way': ways[element.attrib['id']] = element
            elif element.tag == 'relation': relations[element.attrib['id']] = element
    def tags(element): return {t.attrib['k']:t.attrib['v'] for t in element.findall('tag')}
    def geometry(element):
        return [{'lat':float(nodes[n.attrib['ref']].attrib['lat']),'lon':float(nodes[n.attrib['ref']].attrib['lon'])}
                for n in element.findall('nd') if n.attrib['ref'] in nodes]
    elements=[]
    for node_id,node in nodes.items():
        if tags(node).get('natural') == 'tree': elements.append({'type':'node','id':node_id,'tags':tags(node),'lat':float(node.attrib['lat']),'lon':float(node.attrib['lon'])})
    allowed_paths={'footway','path','pedestrian','service','residential','tertiary','secondary','unclassified','living_street','cycleway','steps'}
    for way_id,way in ways.items():
        t=tags(way)
        if not (t.get('building') or t.get('highway') in allowed_paths or t.get('landuse')=='grass' or t.get('leisure') in ('park','garden','pitch') or t.get('natural')=='water'): continue
        elements.append({'type':'way','id':way_id,'tags':t,'geometry':geometry(way)})
    for relation_id,relation in relations.items():
        t=tags(relation)
        if not t.get('building'):continue
        members=[]
        for member in relation.findall('member'):
            if member.attrib['type']=='way' and member.attrib['ref'] in ways:
                members.append({'role':member.attrib.get('role',''),'geometry':geometry(ways[member.attrib['ref']])})
        elements.append({'type':'relation','id':relation_id,'tags':t,'members':members})
    return {'elements':elements}


async def fetch_scene(campus_id):
    campus = get_campus(campus_id)
    west,south,east,north = campus['bounds']
    middle_x,middle_y=(west+east)/2,(south+north)/2
    documents=[]
    # Four bounded, sequential imports stay within the map API's node/area limit.
    # They run when an explicit snapshot is refreshed, never per animation frame.
    async with httpx.AsyncClient(timeout=35,follow_redirects=True) as client:
        for w,s,e,n in [(west,south,middle_x,middle_y),(middle_x,south,east,middle_y),
                        (west,middle_y,middle_x,north),(middle_x,middle_y,east,north)]:
            response=await client.get('https://api.openstreetmap.org/api/0.6/map',
                params={'bbox':f'{w},{s},{e},{n}'},headers={'User-Agent':'AccessRoute/1.2 campus map snapshot'})
            response.raise_for_status();documents.append(response.content)
            await asyncio.sleep(1)
    scene=parse_scene(osm_elements(documents),campus_id)
    scene['coverage_bounds']=campus['bounds']
    if not scene['buildings']: raise RuntimeError('Building footprints are unavailable for this campus.')
    return scene


async def get_scene(campus_id):
    get_campus(campus_id)  # validate before constructing a file path or request
    async with _lock:
        cached = _cache.get(campus_id)
        if cached and time.monotonic()-cached[0] < 3600: return cached[1]
        path = SNAPSHOT_DIR / f'{campus_id}.json'
        if path.exists(): scene = json.loads(path.read_text())
        else: scene = await fetch_scene(campus_id)
        _cache[campus_id] = (time.monotonic(),scene)
        return scene
