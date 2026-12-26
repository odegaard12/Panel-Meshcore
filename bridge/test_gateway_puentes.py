"""Dos puentes Bluetooth a la vez (Raspberry y PC): cada WIO por el que lo tiene, relevo si uno se va y sin pelearse."""
import asyncio
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
D = tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
for k in ('HISTORY', 'DEVICES', 'RXLOG', 'CHAT', 'VECINOS'):
    os.environ[f'MESHCORE_{k}_FILE'] = os.path.join(D, k.lower() + '.json')
from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}


def st(idx, con):
    return {'op': 'status', 'idx': idx, 'status': {'idx': idx, 'name': f'W{idx}', 'connected': con, 'ready': con, 'state': 'ready' if con else 'scanning'}}


async def hasta(f):
    for _ in range(200):
        if f():
            return
        await asyncio.sleep(0.01)
    raise AssertionError('no llega: ' + str(gw.g.snapshot()))


class Puente:
    """Un relé de mentira: contesta a cada comando con su letra y apunta lo que le mandan."""
    def __init__(self, ws, letra):
        self.ws, self.letra, self.ops, self.mudo = ws, letra, [], False
        self.t = asyncio.ensure_future(self.lee())

    async def lee(self):
        async for m in self.ws:
            j = m.json()
            self.ops.append((j['op'], j.get('idx')))
            if j['op'] == 'cmd' and not self.mudo:
                await self.ws.send_json({'op': 'reply', 'id': j['id'], 'ok': True, 'frame': gw.b64(self.letra)})


async def main():
    g = gw.g
    async with TestClient(TestServer(gw.app)) as c:
        async def entra(nombre, letra):
            return Puente(await c.ws_connect('/api/ble/relay', headers={**H, **({'X-Relay-Id': nombre} if nombre else {})}), letra)
        pi, pc = await entra('Raspberry', b'R'), await entra('', b'P')
        await hasta(lambda: len(g.puentes) == 2)
        assert list(g.puentes) == ['Raspberry', 'PC']

        # Cada WIO por el suyo, aunque el otro puente diga que no lo ve.
        await pi.ws.send_json(st(2, True))
        await pc.ws.send_json(st(1, True))
        await hasta(lambda: g.status[1]['connected'] and g.status[2]['connected'])
        await pc.ws.send_json(st(2, False))
        await pi.ws.send_json(st(1, False))
        await asyncio.sleep(0.05)
        assert await g.command(2, b'\x05') == b'R' and await g.command(1, b'\x05') == b'P'
        s = await (await c.get('/api/ble/status', headers=H)).json()
        assert [(p['nombre'], p['wios']) for p in s['puentes']] == [('Raspberry', [2]), ('PC', [1])], s['puentes']
        assert [w['puente'] for w in s['wios']] == ['PC', 'Raspberry'] and '_at' not in s['wios'][0]

        # Con un solo WIO (MESHCORE_WIO2_NAME='-') no se enseña un segundo que no existe.
        assert g._hay_segundo()
        guardado = [p['estado'].pop(2, None) for p in g.puentes.values()]
        s = await (await c.get('/api/ble/status', headers=H)).json()
        assert [w['idx'] for w in s['wios']] == [1], s['wios']
        for p, e in zip(g.puentes.values(), guardado):
            p['estado'][2] = e

        # La pausa va a los dos: si no, el otro puente lo seguiría buscando.
        await c.post('/api/ble/wio/1/pausa', headers=H, json={'on': True})
        await hasta(lambda: ('pausa', 1) in pi.ops and ('pausa', 1) in pc.ops)

        # El PC se va a mitad de un comando: falla al momento, su WIO se queda libre y el otro ni se entera.
        g.messages_waiting[2] = True
        pc.mudo = True
        a_medias = asyncio.ensure_future(g.command(1, b'\x05'))
        await asyncio.sleep(0.05)
        await pc.ws.close()
        try:
            await asyncio.wait_for(a_medias, 1)
            raise SystemExit('tenía que fallar')
        except RuntimeError as e:
            assert 'desconectado' in str(e)
        assert not g.status[1]['connected'] and g.status[2]['connected'] and g.messages_waiting[2]
        assert await g.command(2, b'\x05') == b'R' and g.snapshot()['relay'] is True

        # Y la Raspberry lo coge.
        await pi.ws.send_json(st(1, True))
        await hasta(lambda: g.status[1]['connected'])
        assert await g.command(1, b'\x05') == b'R'

        # El mismo puente que vuelve sustituye a su enlace viejo (no se acumulan) y manda el nuevo.
        pi2 = await entra('Raspberry', b'N')
        await hasta(lambda: pi.t.done())
        assert list(g.puentes) == ['Raspberry'] and not g.status[2]['connected']
        await pi2.ws.send_json(st(2, True))
        await hasta(lambda: g.status[2]['connected'])
        assert await g.command(2, b'\x05') == b'N'
        await pi2.ws.close()
        await hasta(lambda: not g.puentes)
        u = g.snapshot()['ultimo_puente']
        assert u['nombre'] == 'Raspberry' and abs(u['hasta'] - time.time()) < 5, u
        assert g.ws is None and not g.status[2]['connected'] and g.snapshot()['relay'] is False and not g.pending
    print('OK dos puentes')


asyncio.run(main())
