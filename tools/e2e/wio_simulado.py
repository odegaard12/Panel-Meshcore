"""El gateway de verdad con un WIO2 de mentira conectado (datos inventados, sin Bluetooth ni red).

Uso: python tools/e2e/wio_simulado.py PUERTO. POST /sim {"canal":0,"texto":"Ana: hola"} hace llegar un mensaje.
"""
import asyncio
import os
import sys
import tempfile
import time
from pathlib import Path

D = os.environ.get('E2E_DATOS') or tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
for v in ('HISTORY', 'DEVICES', 'CHAT', 'VECINOS', 'FICHAS', 'RXLOG', 'ACCESOS'):
    os.environ[f'MESHCORE_{v}_FILE'] = os.path.join(D, v.lower() + '.json')
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'bridge'))
from aiohttp import web  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

u32 = lambda n: int(n).to_bytes(4, 'little', signed=n < 0)
YO, REP, ANA = bytes([0x11]) * 32, bytes([0x22]) * 32, bytes([0x33]) * 32


def contacto(k, tipo, nombre, lat, lon):
    return (bytes([3]) + k + bytes([tipo, 0, 255]) + bytes(64) + nombre.encode().ljust(32, b'\0') +
            u32(time.time() - 600) + u32(int(lat * 1e6)) + u32(int(lon * 1e6)) + u32(time.time() - 600))


class Wio:
    def __init__(self):
        self.enviados, self.lento = [], 0
        self.reloj, self.cola, self.auto, self.n = time.time() - 280000, [], [0, 0], 0
        self.agenda = [contacto(REP, 2, 'MI-REPETIDOR', 40.4168, -3.7038), contacto(ANA, 1, 'Ana Costa', 40.45, -3.65)]
        self.agenda += [contacto(bytes([60 + i]) * 32, 2, f'RPT-{i}', 40.3 + i / 40, -3.9 + i / 30) for i in range(12)]

    async def __call__(self, idx, f, timeout=8, stream_until=None):
        await asyncio.sleep(0.02)
        op = f[0]
        if idx != 2:
            raise RuntimeError('WIO1 no conectado (offline)')
        if op == 0x01:
            return (bytes([5, 1, 22, 22]) + YO + u32(0) + u32(0) + bytes(4) + u32(869618) + u32(62500) + bytes([7, 6]) + b'CASA-PRUEBA')
        if op == 0x16:
            return (bytes([13, 11, len(self.agenda) // 2, 40]) + bytes(4) + b'19-Apr-2026'.ljust(12, b'\0') +
                    b'Seeed Wio Tracker L1'.ljust(40, b'\0') + b'v1.15.0'.ljust(20, b'\0') + bytes(2))
        if op == 0x0A:
            return self.cola.pop(0) if self.cola else b'\x0a'
        if op == 0x14:
            return bytes([12]) + (3960).to_bytes(2, 'little')
        if op == 0x05:
            return b'\x09' + u32(self.reloj)
        if op == 0x06:
            self.reloj = int.from_bytes(f[1:5], 'little')
        if op == 0x04:
            return [b'\x02' + u32(len(self.agenda)), *self.agenda, b'\x04' + u32(0)]
        if op == 0x1F:
            return bytes([18, f[1]]) + {0: b'Public', 1: b'#prueba'}.get(f[1], b'').ljust(32, b'\0') + bytes(16)
        if op == 0x3B:
            return bytes([25, *self.auto])
        if op == 0x3A:
            self.auto = [f[1], f[2]]
        if op in (2, 3):
            self.enviados.append(f[13 if op == 2 else 7:].decode('utf-8', 'replace'))
            await asyncio.sleep(self.lento)
        if op == 0x02 and f[1] == 0:
            self.n += 1
            ack = u32(0xA0B0C000 + self.n)
            asyncio.get_running_loop().call_later(1.2, lambda: asyncio.ensure_future(aviso(b'\x82' + ack + u32(1200))))
            return bytes([6, 1]) + ack + u32(5000)
        return b'\x00'


async def aviso(raw):
    await gw.g.receive({'op': 'push', 'idx': 2, 'frame': gw.b64(raw)})


async def sim(req):
    b = await req.json()
    wio.lento = b.get('lento', wio.lento)
    if 'agenda' in b:
        wio.agenda = [c for c in wio.agenda if b['agenda'] or c[1:33] != REP]
    if 'texto' not in b:
        return web.json_response({'enviados': wio.enviados})
    t, snr, saltos = b['texto'].encode(), int(b.get('snr', 11) * 4) & 255, b.get('saltos', 2)
    if 'canal' in b:
        wio.cola.append(bytes([17, snr, 0, 0, b['canal'], saltos, 0]) + u32(time.time()) + t)
    else:   # cli: respuesta de consola del repetidor
        wio.cola.append(bytes([16, snr, 0, 0]) + (REP if b.get('cli') else ANA)[:6] + bytes([saltos, 1 if b.get('cli') else 0]) + u32(time.time() + b.get('reloj', 0)) + t)
    await aviso(b'\x83')
    return web.json_response({'ok': True, 'reloj': wio.reloj, 'auto': wio.auto})


wio = gw.g.command = Wio()
gw.g.ws, gw.g.relay_since = object(), time.time() - 60
gw.g.status[2].update(connected=True, ready=True, state='ready', name='MeshCore-WIO2', transport='relay')
gw.g.status[1].update(connected=False, state='offline', name='MeshCore-WIO1', last_failure='no responde: ¿apagado o sin batería?')
gw.app.router.add_post('/sim', sim)
web.run_app(gw.app, host='127.0.0.1', port=int(sys.argv[1]), print=lambda *_: print('listo', flush=True))
