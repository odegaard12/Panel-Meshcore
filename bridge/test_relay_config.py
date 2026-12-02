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
print('OK relay sigue la lista de dispositivos')
