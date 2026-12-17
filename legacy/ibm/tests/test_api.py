import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from app.main import app
from app.campuses import CAMPUSES, contains
from app.services import nominatim
import httpx

CAMPUS = 'iu-bloomington'
PAYLOAD = dict(campus_id=CAMPUS,start_lon=-86.523,start_lat=39.17,end_lon=-86.518,end_lat=39.173,profile='wheelchair')
def route_result(geometry=None):
    return dict(profile='wheelchair',geometry=geometry or [[-86.523,39.17,210],[-86.518,39.173,211]],distance_m=500,duration_s=400,elevation_gain_m=1,elevation_loss_m=0,steps=[],warnings=[])

class CampusAPI(unittest.TestCase):
    def setUp(self): self.client=TestClient(app)

    def test_catalog_and_frontend_assets(self):
        catalog=self.client.get('/api/campuses').json()
        self.assertEqual(len(catalog),3)
        for campus in catalog: self.assertTrue(contains(campus,*campus['center']))
        for path in ['/','/static/app.js','/static/preview.js','/static/route-math.mjs','/static/styles.css']:
            self.assertEqual(self.client.get(path).status_code,200)

    def test_campus_required_before_search_reverse_and_route(self):
        self.assertEqual(self.client.get('/api/geocode/search?q=Luddy').status_code,422)
        self.assertEqual(self.client.get('/api/geocode/reverse?lat=39.17&lon=-86.52').status_code,422)
        self.assertEqual(self.client.post('/api/route/directions',json={k:v for k,v in PAYLOAD.items() if k!='campus_id'}).status_code,422)

    def test_unsupported_campus_rejected(self):
        self.assertEqual(self.client.get('/api/geocode/search?q=Library&campus_id=unknown').status_code,422)
        self.assertEqual(self.client.post('/api/route/directions',json={**PAYLOAD,'campus_id':'unknown'}).status_code,422)

    def test_search_is_bounded_and_offcampus_candidates_are_filtered(self):
        results=[dict(display_name='Campus',lat=39.17,lon=-86.52),dict(display_name='New York',lat=40.71,lon=-74.0)]
        with patch('app.routers.geocode.geocode',new=AsyncMock(return_value=results)) as geocode:
            response=self.client.get('/api/geocode/search',params=dict(q='External search fixture',campus_id=CAMPUS))
            self.assertEqual(response.status_code,200);self.assertEqual(len(response.json()),1)
            geocode.assert_awaited_once_with('External search fixture',CAMPUSES[0]['bounds'])

    def test_outside_coordinates_rejected_before_provider_call(self):
        with patch('app.routers.route.get_route',new=AsyncMock()) as provider:
            response=self.client.post('/api/route/directions',json={**PAYLOAD,'end_lon':-74,'end_lat':40.71})
            self.assertEqual(response.status_code,422);provider.assert_not_awaited()
        with patch('app.routers.geocode.reverse_geocode',new=AsyncMock()) as provider:
            self.assertEqual(self.client.get('/api/geocode/reverse',params=dict(campus_id=CAMPUS,lat=40.71,lon=-74)).status_code,422)
            provider.assert_not_awaited()

    def test_reverse_preserves_selected_position(self):
        with patch('app.routers.geocode.reverse_geocode',new=AsyncMock(return_value=dict(display_name='Nearby feature',address={},lat=40.71,lon=-74))):
            response=self.client.get('/api/geocode/reverse',params=dict(campus_id=CAMPUS,lat=39.17,lon=-86.52))
            self.assertEqual(response.status_code,200);self.assertEqual(response.json()['lat'],39.17)

    def test_route_accepts_incampus_geometry_and_preserves_elevation(self):
        with patch('app.routers.route.get_route',new=AsyncMock(return_value=route_result())):
            response=self.client.post('/api/route/directions',json=PAYLOAD)
            self.assertEqual(response.status_code,200);self.assertEqual(response.json()['geometry'][0][2],210)

    def test_rejects_route_that_leaves_campus_between_endpoints(self):
        result=route_result([[-86.523,39.17],[-86.6,39.17],[-86.518,39.173]])
        with patch('app.routers.route.get_route',new=AsyncMock(return_value=result)):
            response=self.client.post('/api/route/directions',json=PAYLOAD)
            self.assertEqual(response.status_code,422);self.assertIn('leaves',response.json()['detail'])

    def test_identical_endpoints_invalid_coordinates_and_profile(self):
        for changes in [dict(end_lat=PAYLOAD['start_lat'],end_lon=PAYLOAD['start_lon']),dict(start_lat=91),dict(profile='driving-car')]:
            self.assertEqual(self.client.post('/api/route/directions',json={**PAYLOAD,**changes}).status_code,422)

    def test_route_network_failure_is_actionable(self):
        with patch('app.routers.route.get_route',new=AsyncMock(side_effect=httpx.ConnectError('test'))):
            response=self.client.post('/api/route/directions',json=PAYLOAD)
            self.assertEqual(response.status_code,502)

    def test_ai_failure_does_not_break_routes(self):
        with patch('app.routers.ai.parse_mobility_profile',side_effect=RuntimeError('No credentials')):
            response=self.client.post('/api/ai/profile',json=dict(description='I use a wheelchair'))
            self.assertEqual(response.status_code,503)
        self.assertEqual(self.client.get('/health').status_code,200)

    def test_summary_disclaimer_has_correct_content_length(self):
        with patch('app.routers.ai.summarise_route',return_value='Test summary.'):
            response=self.client.post('/api/ai/summary',json=dict(profile={},route_summary={}))
            self.assertEqual(response.status_code,200)
            self.assertIn('Accessibility Note',response.json()['summary'])
            self.assertEqual(int(response.headers['content-length']),len(response.content))

class GeocoderService(unittest.IsolatedAsyncioTestCase):
    async def test_provider_params_rate_limit_and_cache(self):
        nominatim._cache.clear()
        response=httpx.Response(200,json=[dict(display_name='Library',lat='39.17',lon='-86.52')],request=httpx.Request('GET','https://example.test'))
        with patch('app.services.nominatim.httpx.AsyncClient') as client, patch('app.services.nominatim.asyncio.sleep',new=AsyncMock()) as sleep:
            get=client.return_value.__aenter__.return_value.get
            get.return_value=response
            first=await nominatim.geocode('Library',CAMPUSES[0]['bounds'])
            second=await nominatim.geocode('Library',CAMPUSES[0]['bounds'])
            self.assertEqual(first,second);self.assertEqual(get.await_count,1);sleep.assert_awaited_once()
            params=get.call_args.kwargs['params']
            self.assertEqual(params['bounded'],1);self.assertIn('viewbox',params)

if __name__=='__main__': unittest.main()
