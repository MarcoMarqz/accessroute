import unittest
from unittest.mock import AsyncMock,patch
from fastapi.testclient import TestClient
from app.main import app
from app.campuses import get_campus
from app.services.campus_route import build_graph,solve

CAMPUS=get_campus('iu-bloomington')
A=[-86.52,39.17];B=[-86.519,39.17];C=[-86.518,39.17]
class CampusRouteTests(unittest.TestCase):
    def test_preview_follows_existing_segments_and_reaches_points_on_same_edge(self):
        graph=build_graph({'paths':[{'kind':'footway','points':[A,B,C]}]},CAMPUS,'wheelchair')
        result=solve(graph,[-86.5199,39.17],[-86.5191,39.17],'wheelchair')
        self.assertTrue(result['is_preview']);self.assertEqual(result['routing_source'],'campus-map')
        self.assertEqual(len(result['geometry']),2);self.assertGreater(result['distance_m'],50)
        self.assertIn('unverified',result['warnings'][0])

    def test_disconnected_paths_never_get_a_straight_line_bridge(self):
        graph=build_graph({'paths':[{'kind':'footway','points':[A,B]},{'kind':'footway','points':[[-86.518,39.171],[-86.517,39.171]]}]},CAMPUS,'wheelchair')
        with self.assertRaisesRegex(RuntimeError,'not connected'):
            solve(graph,A,[-86.517,39.171],'wheelchair')

    def test_steps_and_explicitly_inaccessible_paths_are_excluded(self):
        scene={'paths':[{'kind':'steps','points':[A,B]},{'kind':'footway','wheelchair':'no','points':[B,C]}]}
        self.assertEqual(build_graph(scene,CAMPUS,'wheelchair')['segments'],[])
        self.assertGreater(len(build_graph(scene,CAMPUS,'foot-walking')['segments']),0)

    def test_route_endpoint_works_without_an_ors_key(self):
        with patch('app.services.ors.settings.ors_api_key',''),TestClient(app) as client:
            response=client.post('/api/route/directions',json={'campus_id':'iu-bloomington','start_lon':-86.5166,'start_lat':39.1713,'end_lon':-86.5233,'end_lat':39.1727,'profile':'wheelchair'})
            self.assertEqual(response.status_code,200,response.text)
            result=response.json();self.assertTrue(result['is_preview']);self.assertGreater(len(result['geometry']),10)

    def test_bundled_building_search_works_without_external_geocoding(self):
        with patch('app.routers.geocode.geocode',new=AsyncMock(side_effect=RuntimeError('Offline'))) as geocoder,TestClient(app) as client:
            response=client.get('/api/geocode/search',params={'campus_id':'iu-bloomington','q':'Wells Library'})
            self.assertEqual(response.status_code,200);self.assertIn('Wells',response.json()[0]['display_name'])
            geocoder.assert_not_awaited()
