"""Fichas de nodo: se cambia solo lo que llega, se valida, y vacía se borra."""
import asyncio
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
for v in ('HISTORY', 'RXLOG', 'CHAT', 'VECINOS', 'FICHAS', 'DEVICES', 'ACCESOS'):
    os.environ[f'MESHCORE_{v}_FILE'] = os.path.join(TMP, v.lower() + '.json')
os.environ['MESHCORE_SESSION_SECRET_FILE'] = os.path.join(TMP, 'secret')
os.environ['MESHCORE_HTPASSWD'] = os.path.join(TMP, 'htpasswd')

from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}
PK = 'ab' * 32


async def main():
    async with TestClient(TestServer(gw.app)) as c:
        async def pon(pk, **b):
            r = await c.put('/api/ble/ficha/' + pk, json=b, headers=H)
            return r.status, (await r.json())['ficha'] if r.status == 200 else None

        assert (await c.get('/api/ble/fichas')).status in (401, 403), 'sin permiso no se leen'
        assert (await c.put('/api/ble/ficha/' + PK, json={'fav': True})).status in (401, 403)
        assert await pon(PK, apodo='  Ana\n del\x00 puerto ') == (200, {'apodo': 'Ana del puerto'})
        # Otro navegador marca favorito sin saber del apodo: no lo pisa.
        assert await pon(PK.upper(), fav=True) == (200, {'apodo': 'Ana del puerto', 'fav': True})
        assert await pon(PK, nota='línea 1\nlínea 2' + 'x' * 900) == (200, {'apodo': 'Ana del puerto', 'fav': True, 'nota': ('línea 1\nlínea 2' + 'x' * 900)[:500]})
        for malo in ({'fav': 1}, {'apodo': 5}, {'oculto': 'sí'}, {'nota': None}):
            assert (await pon(PK, **malo))[0] == 400, malo
        assert (await pon('zz' * 32, fav=True))[0] == 404 and (await pon('ab', fav=True))[0] == 404
        assert (await (await c.get('/api/ble/fichas', headers=H)).json())['fichas'][PK]['fav'] is True
        # Vacía desaparece, y un campo que no conocemos no se guarda.
        assert await pon(PK, apodo='', nota='', fav=False, raro='x') == (200, {})
        assert json.load(open(gw.FICHAS_FILE, encoding='utf-8')) == {}
        gw.FICHAS_MAX = 1
        assert (await pon(PK, fav=True))[0] == 200 and (await pon('cd' * 32, fav=True))[0] == 400
    print('OK fichas de nodo')

asyncio.run(main())
