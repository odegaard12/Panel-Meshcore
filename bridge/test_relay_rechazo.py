"""El PC cambia de IP y la Raspberry lo rechaza (403): el registro dice por qué, una sola vez,
y en cuanto se le permite entra sin reiniciar nada."""
import asyncio
import logging
import os
import sys

os.environ.update(MESHCORE_WIO2_NAME='-', MESHCORE_BLE_TOKEN='de-prueba')   # la clave de verdad no pinta nada aquí
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from aiohttp import web

import meshcore_ble_relay as r

lineas, esperas = [], []


class Oye(logging.Handler):
    def emit(self, rec):
        lineas.append(rec.getMessage())


async def main():
    permitido = asyncio.Event()
    dentro = asyncio.Event()

    async def relay(req):
        if not permitido.is_set():
            raise web.HTTPForbidden()
        ws = web.WebSocketResponse()
        await ws.prepare(req)
        dentro.set()
        async for _ in ws:
            pass
        return ws

    app = web.Application()
    app.router.add_get('/api/ble/relay', relay)
    run = web.AppRunner(app)
    await run.setup()
    sitio = web.TCPSite(run, '127.0.0.1', 0)
    await sitio.start()
    r.GATEWAY_WS = 'ws://127.0.0.1:%d/api/ble/relay' % sitio._server.sockets[0].getsockname()[1]
    r.log.addHandler(Oye())

    dormir = asyncio.sleep

    async def sin_esperar(s, *a):
        if s == 30 or s == r.RETRY:
            esperas.append(s)
            if len(esperas) == 4:
                permitido.set()
            s = 0.01
        await dormir(s, *a)

    r.asyncio.sleep = sin_esperar
    r.keep = lambda w, stop: dormir(3600)   # sin Bluetooth
    r.agente_bluez = lambda: dormir(0)
    t = asyncio.create_task(r.main())
    try:
        await asyncio.wait_for(dentro.wait(), 20)
    finally:
        t.cancel()
        await asyncio.gather(t, return_exceptions=True)
        await run.cleanup()
    avisos = [x for x in lineas if '403' in x]
    assert len(avisos) == 1, lineas
    assert '127.0.0.1' in avisos[0] and 'MESHCORE_RELAY_IP' in avisos[0], avisos
    assert esperas[:4] == [30] * 4, esperas
    class Clave:
        host, port, ssl, is_ssl = '192.0.2.1', 443, True, True
    assert r.motivo_gateway(r.aiohttp.ClientConnectorError(Clave, OSError(110, 'x')))[0].startswith('la Raspberry no contesta en 192.0.2.1:443')
    assert r.motivo_gateway(OSError('sin red')) == ('sin red', r.RETRY)
    print('OK: el rechazo se explica una vez y entra solo al permitirlo')


asyncio.run(main())
