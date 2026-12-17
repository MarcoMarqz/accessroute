"""Key-free campus-map previews, never a verified accessibility route.

Only mapped path segments are traversed. There is no straight-line fallback
between disconnected paths. A configured ORS key continues to use ORS instead.
"""
from __future__ import annotations
import heapq
import math
from app.campuses import get_campus,contains
from app.services.campus_scene import get_scene
from starlette.concurrency import run_in_threadpool

R=6371000
FACTORS={'footway':1,'path':1.1,'pedestrian':1,'living_street':1.2,'residential':1.7,'service':1.6,'cycleway':1.3,'steps':1.2}


def metres(a,b):
    lat=math.radians((a[1]+b[1])/2)
    return math.hypot(math.radians(b[0]-a[0])*R*math.cos(lat),math.radians(b[1]-a[1])*R)


def build_graph(scene,campus,profile):
    nodes,edges,segments={},{},[]
    for path in scene['paths']:
        kind=path['kind']
        if kind not in FACTORS or (profile=='wheelchair' and kind=='steps'):continue
        if path.get('access') in ('no','private') or path.get('foot')=='no':continue
        if profile=='wheelchair' and path.get('wheelchair')=='no':continue
        for raw_a,raw_b in zip(path['points'],path['points'][1:]):
            a,b=tuple(round(n,7) for n in raw_a),tuple(round(n,7) for n in raw_b)
            if a==b or not contains(campus,a[1],a[0]) or not contains(campus,b[1],b[0]):continue
            length=metres(a,b)
            nodes[a]=a;nodes[b]=b
            cost=length*FACTORS[kind]
            edges.setdefault(a,[]).append((b,cost));edges.setdefault(b,[]).append((a,cost))
            segments.append((a,b,length,FACTORS[kind]))
    return {'nodes':nodes,'edges':edges,'segments':segments}


def snap(point,segments):
    best=None
    scale=math.cos(math.radians(point[1]))
    for a,b,length,factor in segments:
        dx=(b[0]-a[0])*scale;dy=b[1]-a[1]
        denominator=dx*dx+dy*dy
        if not denominator:continue
        t=max(0,min(1,((point[0]-a[0])*scale*dx+(point[1]-a[1])*dy)/denominator))
        projected=(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]))
        distance=metres(point,projected)
        if best is None or distance<best['distance']:
            best={'point':projected,'a':a,'b':b,'t':t,'length':length,'factor':factor,'distance':distance}
    if best is None or best['distance']>100:
        raise RuntimeError('Choose a place closer to a mapped campus path for the preview.')
    return best


def solve(graph,start,end,profile):
    first,last=snap(start,graph['segments']),snap(end,graph['segments'])
    source,target='start','end'
    points={source:first['point'],target:last['point']}
    extra={source:[],target:[]}
    for virtual,snapped in [(source,first),(target,last)]:
        for node,fraction in [(snapped['a'],snapped['t']),(snapped['b'],1-snapped['t'])]:
            weight=snapped['length']*fraction*snapped['factor']
            extra[virtual].append((node,weight));extra.setdefault(node,[]).append((virtual,weight))
    if {first['a'],first['b']}=={last['a'],last['b']}:
        cost=metres(first['point'],last['point'])*first['factor']
        extra[source].append((target,cost));extra[target].append((source,cost))
    costs={source:0};previous={};serial=0;queue=[(0,serial,source)]
    while queue:
        _,_,node=heapq.heappop(queue)
        if node==target:break
        for neighbor,weight in graph['edges'].get(node,[])+extra.get(node,[]):
            next_cost=costs[node]+weight
            if next_cost<costs.get(neighbor,math.inf):
                costs[neighbor]=next_cost;previous[neighbor]=node;serial+=1
                coordinate=points.get(neighbor,neighbor)
                heapq.heappush(queue,(next_cost+metres(coordinate,last['point']),serial,neighbor))
    if target not in costs:
        raise RuntimeError('These mapped paths are not connected. Choose another campus starting point or destination for the preview.')
    chain=[target]
    while chain[-1]!=source:chain.append(previous[chain[-1]])
    geometry=[]
    for node in reversed(chain):
        coordinate=list(points.get(node,node))
        if not geometry or metres(geometry[-1],coordinate)>.02:geometry.append(coordinate)
    if len(geometry)<2:raise RuntimeError('Choose different places along the campus paths.')
    distance=sum(metres(a,b) for a,b in zip(geometry,geometry[1:]))
    return {'profile':profile,'geometry':geometry,'distance_m':distance,'duration_s':distance/1.2,
        'elevation_gain_m':0,'elevation_loss_m':0,'steps':[
            {'instruction':'Follow the highlighted mapped campus path.','distance_m':distance,'name':'Campus-map preview','way_points':[0,len(geometry)-1]},
            {'instruction':'Reach the nearest mapped path at your destination.','distance_m':0,'name':'','way_points':[len(geometry)-1,len(geometry)-1]}],
        'warnings':['Map-based preview only. Wheelchair access, surfaces, slopes and current conditions are unverified.'],
        'is_preview':True,'routing_source':'campus-map',
        'snapped_start_m':round(first['distance']),'snapped_end_m':round(last['distance'])}

_graph_cache={}
async def get_campus_route(campus_id,start,end,profile):
    key=(campus_id,profile)
    if key not in _graph_cache:
        scene=await get_scene(campus_id)
        _graph_cache[key]=await run_in_threadpool(build_graph,scene,get_campus(campus_id),profile)
    return await run_in_threadpool(solve,_graph_cache[key],start,end,profile)
