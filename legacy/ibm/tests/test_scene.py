import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock,patch
import httpx
from fastapi.testclient import TestClient
from app.main import app
from app.services.campus_scene import height_metres,join_rings,parse_scene,osm_elements
from app.services.ors import get_route

class CampusSceneTests(unittest.TestCase):
    def test_height_units_and_estimation_are_explicit(self):
        self.assertAlmostEqual(height_metres({'height':'40 ft'})[0],12.192)
        self.assertFalse(height_metres({'height':'12.5'})[1])
        self.assertEqual(height_metres({'building:levels':'3'}),(10.2,True))
        self.assertEqual(height_metres({}),(11,True))

    def test_disconnected_relation_segments_join_without_fake_edges(self):
        rings=join_rings([[[0,0],[1,0]],[[1,1],[1,0]],[[1,1],[0,1],[0,0]]])
        self.assertEqual(len(rings),1)
        self.assertEqual(rings[0][0],rings[0][-1])
        self.assertEqual(join_rings([[[0,0],[1,0]],[[4,4],[5,5]]]),[])

    def test_osm_import_preserves_real_footprints_and_excludes_unrelated_areas(self):
        xml=b'''<osm><node id="1" lat="39.17" lon="-86.52"/><node id="2" lat="39.171" lon="-86.52"/><node id="3" lat="39.171" lon="-86.521"/>
        <way id="10"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="1"/><tag k="building" v="yes"/><tag k="name" v="Test hall"/></way>
        <way id="11"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="1"/><tag k="amenity" v="parking"/></way></osm>'''
        scene=parse_scene(osm_elements([xml]),'iu-bloomington')
        self.assertEqual(len(scene['buildings']),1)
        self.assertEqual(scene['buildings'][0]['name'],'Test hall')
        self.assertEqual(scene['buildings'][0]['ring'][0],[-86.52,39.17])
        self.assertEqual(scene['areas'],[])

    def test_snapshots_load_for_all_supported_campuses_with_attribution(self):
        with TestClient(app) as client:
            for campus_id in ['iu-bloomington','purdue-west-lafayette','butler-indianapolis']:
                response=client.get(f'/api/campuses/{campus_id}/scene')
                self.assertEqual(response.status_code,200)
                data=response.json()
                self.assertGreater(len(data['buildings']),20)
                self.assertIn('OpenStreetMap',data['source'])
                self.assertTrue(all(len(b['ring'])>=4 and b['ring'][0]==b['ring'][-1] for b in data['buildings']))
            self.assertEqual(client.get('/api/campuses/unknown/scene').status_code,422)

class RouteWarningTests(unittest.IsolatedAsyncioTestCase):
    async def test_optional_extra_info_diagnostics_removed_but_travel_warnings_kept(self):
        data={'features':[{'geometry':{'coordinates':[[-86.52,39.17],[-86.521,39.171]]},'properties':{'summary':{'distance':100,'duration':60},'warnings':[{'message':'Extra info requested but not available: roadaccessrestrictions'},{'message':'A narrow section is ahead.'}]}}]}
        response=httpx.Response(200,json=data,request=httpx.Request('POST','https://example.test'))
        with patch('app.services.ors.httpx.AsyncClient') as client,patch('app.services.ors.settings',SimpleNamespace(ors_api_key='test')):
            client.return_value.__aenter__.return_value.post.return_value=response
            result=await get_route((-86.52,39.17),(-86.521,39.171))
            self.assertEqual(result['warnings'],['A narrow section is ahead.'])
