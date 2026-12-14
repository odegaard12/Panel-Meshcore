"""Borrar contactos lejanos del WIO: validacion, confirmacion y parada tras 3 fallos."""
import asyncio
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
os.environ['MESHCORE_HISTORY_FILE'] = os.path.join(TMP, 'h.jsonl')
os.environ['MESHCORE_RXLOG_FILE'] = os.path.join(TMP, 'rx.jsonl')
os.environ['MESHCORE_SESSION_SECRET_FILE'] = os.path.join(TMP, 'secret')
os.environ['MESHCORE_HTPASSWD'] = os.path.join(TMP, 'htpasswd')

from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}
K = lambda n: '%064x' % n
enviadas, fallan = [], set()


async def falso(idx, frame, **kw):
    enviadas.append(frame)
    if len(enviadas) in fallan:
        raise RuntimeError('sin respuesta')
    return b'\x00'

gw.g.command = falso
URL = '/api/ble/wio/2/borrar_contactos'


async def main():
    async with TestClient(TestServer(gw.app)) as c:
        post = lambda b: c.post(URL, json=b, headers=H)
        assert (await c.post(URL, json={})).status == 401
        assert (await post({'pubkeys': [K(1)]})).status == 409                       # sin confirmar
        assert (await post({'confirmed': True, 'pubkeys': []})).status == 400
        assert (await post({'confirmed': True, 'pubkeys': ['zz']})).status == 400
        assert (await post({'confirmed': True, 'pubkeys': [K(1)] * 401})).status == 400
        assert not enviadas
        j = await (await post({'confirmed': True, 'pubkeys': [K(1), K(2)]})).json()
        assert j['borrados'] == 2 and enviadas == [b'\x0f' + bytes.fromhex(K(1)), b'\x0f' + bytes.fromhex(K(2))], j
        enviadas.clear(); fallan.update({1, 2, 3})
        j = await (await post({'confirmed': True, 'pubkeys': [K(i) for i in range(10)]})).json()
        assert j['borrados'] == 0 and j['fallos'] == 3 and len(enviadas) == 3, j     # se para a los 3 fallos
    print('OK borrar contactos')

asyncio.run(main())
