"""Lista de dispositivos (hasta 4 huecos): alta, validacion, baja y envio al relay."""
import asyncio
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ['MESHCORE_BLE_TOKEN'] = 't'
os.environ['MESHCORE_HISTORY_FILE'] = os.path.join(tempfile.mkdtemp(), 'h.jsonl')
os.environ['MESHCORE_DEVICES_FILE'] = os.path.join(tempfile.mkdtemp(), 'd.json')

from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}
mandado = []


class WS:
    async def send_json(self, m):
        mandado.append(m)


gw.g.ws = WS()


async def main():
    async with TestClient(TestServer(gw.app)) as c:
        r = await c.put('/api/ble/dispositivo/3', headers=H, json={'name': 'MeshCore-Amigo', 'address': 'aa:bb:cc:dd:ee:ff'})
        assert r.status == 200, r.status
        assert (await r.json())['devices']['3']['address'] == 'AA:BB:CC:DD:EE:FF'
        assert mandado[-1]['op'] == 'config' and '3' in mandado[-1]['devices']
        assert (await c.put('/api/ble/dispositivo/3', headers=H, json={'name': '<x>'})).status == 400
        assert (await c.put('/api/ble/dispositivo/3', headers=H, json={'name': 'ok', 'address': 'zz'})).status == 400
        assert (await c.put('/api/ble/dispositivo/5', headers=H, json={'name': 'ok'})).status == 404
        assert (await c.get('/api/ble/dispositivos')).status in (401, 403)
        assert '3' in (await (await c.get('/api/ble/dispositivos', headers=H)).json())['devices']
        assert len((await (await c.get('/api/ble/status', headers=H)).json())['wios']) == 3
        assert (await c.delete('/api/ble/dispositivo/3', headers=H)).status == 200
        assert mandado[-1]['devices'] == {}
    print('OK dispositivos (4 huecos, validacion, baja, config al relay)')

asyncio.run(main())
