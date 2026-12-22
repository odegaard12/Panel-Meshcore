"""Chat y vecinos guardados en el servidor: union sin duplicados, borrado, validacion."""
import asyncio
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
d = tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
os.environ['MESHCORE_HISTORY_FILE'] = os.path.join(d, 'h.jsonl')
os.environ['MESHCORE_DEVICES_FILE'] = os.path.join(d, 'd.json')
os.environ['MESHCORE_CHAT_FILE'] = os.path.join(d, 'c.json')
os.environ['MESHCORE_VECINOS_FILE'] = os.path.join(d, 'v.json')

from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}
m = lambda at, t: {'cls': 'in', 'who': 'Ana', 'text': t, 'kind': 'in', 'at': at}


async def main():
    async with TestClient(TestServer(gw.app)) as c:
        # ruta del paquete: flood, tipo 5, 2 saltos (ab, cd)
        assert gw.paquete_ruta(bytes([0x15, 2, 0xab, 0xcd, 0x11, 0x22, 0x33, 0x44, 0x55])) == {'pt': 5, 'rt': 1, 'path': 'abcd', 'hs': 1, 'ph': '11223344'}
        assert gw.paquete_ruta(b'') == {} and gw.paquete_ruta(bytes([0x15, 5, 1])) == {}
        assert (await c.get('/api/ble/chat')).status in (401, 403)
        r = await c.post('/api/ble/chat', headers=H, json={'entries': [m(2, 'b'), m(1, 'a'), {'cls': 'x'}, 5]})
        assert (await r.json())['n'] == 2
        r = await c.post('/api/ble/chat', headers=H, json={'entries': [m(1, 'a'), m(3, 'c')]})
        assert (await r.json())['n'] == 3
        log = (await (await c.get('/api/ble/chat', headers=H)).json())['log']
        assert [e['text'] for e in log] == ['a', 'b', 'c']
        await c.post('/api/ble/chat', headers=H, json={'entries': [dict(m(4, 'd'), rxat=1700000000000, hops=2, snr=-3.5)]})
        e = (await (await c.get('/api/ble/chat', headers=H)).json())['log'][-1]
        assert e['rxat'] == 1700000000000 and e['hops'] == 2 and e['snr'] == -3.5
        assert (await c.put('/api/ble/chat', headers=H, json={'log': []})).status == 405   # ya nadie sustituye el historial entero
        r = await c.post('/api/ble/chat/borrar', headers=H, json={'todo': True})
        assert (await r.json())['borrados'] == 4
        # Caducidad: sin elegir nada no se borra; al elegir plazo cae lo viejo y se queda lo nuevo.
        dia, ahora = 86400000, int(time.time() * 1000)
        await c.post('/api/ble/chat', headers=H, json={'entries': [m(ahora - 40 * dia, 'viejo'), m(ahora - 5 * dia, 'nuevo')]})
        assert gw.chat.caducar() == 0
        for malo in (7, -1, True, '30', None, [30]):
            assert (await c.post('/api/ble/chat/caducidad', headers=H, json={'dias': malo})).status == 400, malo
        gw._escribir_json(gw.CHAT_FILE.with_suffix('.borrado'), 0)
        r = await (await c.post('/api/ble/chat/caducidad', headers=H, json={'dias': 30})).json()
        assert r['borrados'] == 1
        j = await (await c.get('/api/ble/chat', headers=H)).json()
        assert [e['text'] for e in j['log']] == ['nuevo'] and j['caduca'] == 30
        # La marca queda en el plazo, no en ahora: un envío reciente que aún no subió no se pierde.
        assert ahora - 31 * dia < j['borrado'] < ahora - 29 * dia, j['borrado']
        r = await (await c.post('/api/ble/chat/caducidad', headers=H, json={'dias': 0})).json()
        assert r['borrados'] == 0 and gw.chat.caducar() == 0
        r = await c.put('/api/ble/vecinos/2', headers=H, json={'ts': 5, 'contacts': [{'name': 'N', 'x': {'a': 1}}, 7]})
        assert (await r.json())['n'] == 1
        assert (await c.put('/api/ble/vecinos/9', headers=H, json={})).status == 404
        v = (await (await c.get('/api/ble/vecinos', headers=H)).json())['vecinos']
        assert v['2']['ts'] == 5 and v['2']['contacts'] == [{'name': 'N'}]
    print('OK chat y vecinos en servidor')

asyncio.run(main())
