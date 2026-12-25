"""El relay sigue la lista de dispositivos del panel: añade el hueco 3, guarda su
direccion y lo quita cuando desaparece de la lista (los huecos 1 y 2 no se tocan)."""
import asyncio
import os
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import aiohttp
from aiohttp import web
import meshcore_ble_relay as r

D = tempfile.mkdtemp()
r.ADDR_FILE = r.Path(D) / 'addr.json'
r.PAUSA_FILE = r.Path(D) / 'pausa.json'
r.RETRY = 0.05


class Mudo(r.Wio):
    async def _conectar(self):
        raise RuntimeError('apagado')

r.Wio = Mudo
LISTA = {'3': {'name': 'MeshCore-Amigo', 'address': 'AA:BB:CC:DD:EE:FF'}}
estados = []


async def ws_handler(req):
    ws = web.WebSocketResponse()
    await ws.prepare(req)
    await ws.send_json({'op': 'config', 'devices': LISTA})
    await asyncio.sleep(0.5)
    estados.append(sorted(wios))
    await ws.send_json({'op': 'config', 'devices': {}})
    await asyncio.sleep(0.5)
    estados.append(sorted(wios))
    await ws.close()
    return ws

wios = {}


async def main():
    app = web.Application()
    app.router.add_get('/ws', ws_handler)
    run = web.AppRunner(app)
    await run.setup()
    site = web.TCPSite(run, '127.0.0.1', 0)
    await site.start()
    r.GATEWAY_WS = 'ws://127.0.0.1:%d/ws' % site._server.sockets[0].getsockname()[1]
    r.TOKEN = 't'
    wios.update({1: Mudo(1, ('MeshCore-WIO1', 'WIO1')), 2: Mudo(2, ('MeshCore-WIO2', 'WIO2'))})
    stop = asyncio.Event()
    async with aiohttp.ClientSession() as http:
        try:
            await asyncio.wait_for(r.session(wios, stop, http), 10)
        except Exception as e:
            print('sesion termino:', type(e).__name__, e)
    assert estados == [[1, 2, 3], [1, 2]], estados
    assert '3' in r._known_addresses() and r._known_addresses()['3'] == 'AA:BB:CC:DD:EE:FF'
    await run.cleanup()

asyncio.run(main())


async def aparato_equivocado():
    """Ni el WIO que ocupaba antes ese hueco ni uno que se llama parecido."""
    class Disp:
        def __init__(self, name, address):
            self.name, self.address = name, address
    cerca = [Disp('MeshCore-CASA2', '22'), Disp('MeshCore-CASA', '11'), Disp('MeshCore-Amigo', 'AA:BB:CC:DD:EE:FF')]

    class Escaner:
        @staticmethod
        async def find_device_by_address(addr, timeout):
            return next((d for d in cerca if d.address == addr), None)

        @staticmethod
        async def discover(timeout):
            return cerca
    r.BleakScanner, r.WINDOWS = Escaner, False
    busca = lambda *n: r._buscar('', n, 0)
    assert (await busca('MeshCore-CASA', 'CASA')).address == '11'
    cerca.pop(1)
    assert await busca('MeshCore-CASA', 'CASA') is None, 'CASA2 es otro aparato'
    cerca.append(Disp('MeshCore-CASA-1', '33'))
    assert (await busca('MeshCore-CASA', 'CASA')).address == '33'
    # El hueco 3 guardaba la dirección de «Amigo»: con otro nombre no se usa; con el mismo, sí.
    w = r.Wio(3, ('MeshCore-Nuevo', 'Nuevo'))
    w.set_state = lambda *a: None
    async def nada(_a):
        pass
    r.soltar_bluez = nada
    assert await w.discover() is None
    w.names = ('MeshCore-Amigo', 'Amigo')
    assert (await w.discover()).address == 'AA:BB:CC:DD:EE:FF'

asyncio.run(aparato_equivocado())
print('OK relay sigue la lista de dispositivos')
