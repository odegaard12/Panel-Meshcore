"""La Raspberry atiende a los WIO sola: hora, recogida de mensajes, acuses, borrado y agenda."""
import asyncio
import json
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
d = tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
for var in ('HISTORY', 'DEVICES', 'CHAT', 'VECINOS', 'RXLOG'):
    os.environ[f'MESHCORE_{var}_FILE'] = os.path.join(d, var.lower() + '.json')

from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}
AHORA = int(time.time())
u32 = lambda n: n.to_bytes(4, 'little')
canal = lambda ch, ts, t: bytes([17, 48, 0, 0, ch, 2, 0]) + u32(ts) + t.encode()
priv = lambda de, ts, t, txt=0: bytes([16, 0xF6, 0, 0]) + de + bytes([255, txt]) + u32(ts) + t.encode()
ANA, RAK = bytes.fromhex('aa' * 32), bytes.fromhex('bb' * 32)
contacto = lambda k, tipo, flags: bytes([3]) + k + bytes([tipo, flags, 255]) + bytes(64) + b'X'.ljust(32, b'\0') + bytes(16)


class Wio:
    """Lo justo del firmware: reloj, cola de mensajes, autoadd y agenda."""
    def __init__(self):
        self.reloj, self.cola, self.vistos, self.auto, self.fav = AHORA - 282623, [], [], [0, 5], []

    async def __call__(self, idx, f, timeout=8, stream_until=None):
        self.vistos.append(f[0])
        op = f[0]
        if op == 0x0A:
            return self.cola.pop(0) if self.cola else b'\x0a'
        if op == 0x05:
            return b'\x09' + u32(self.reloj)
        if op == 0x06:
            self.reloj = int.from_bytes(f[1:5], 'little')
        if op == 0x1F:
            return (bytes([18, f[1]]) + {0: b'Public', 3: '#sierra'.encode()}.get(f[1], b'').ljust(12, b'\0') + b'resto'.ljust(20) + b'CLAVESECRETA1234')
        if op == 0x3B:
            return bytes([25, *self.auto])
        if op == 0x3A:
            self.auto = [f[1], f[2]]
        if op == 0x04:
            return [b'\x02', contacto(ANA, 1, 0), contacto(RAK, 2, 0), b'\x04']
        if op == 9:
            self.fav.append((f[1:33], f[34], len(f)))
        return b'\x00'


async def main():
    w = gw.g.command = Wio()
    json.dump({'2': {'contacts': [{'pubkey': 'aa' * 32, 'name': 'Ana'}]}}, open(os.environ['MESHCORE_VECINOS_FILE'], 'w'))
    gw.g.status[2].update(connected=True, name='MeshCore-CASA')
    cu = gw.Cuidador()
    seq0 = gw.chat.seq
    w.cola = [canal(0, AHORA - 5, 'Pepe: hola a todos los de la red'), canal(0, AHORA + 3, 'Pepe: hola a todos los de la red'),
              bytes([27, 1, 2]), priv(ANA[:6], AHORA, 'buenas'), priv(RAK[:6], AHORA, '-> 869.618', 1),
              canal(1, 1000, 'Reloj: mal puesto')]
    await cu.atender(2)
    assert abs(w.reloj - AHORA) < 5, 'no se puso en hora al conectar'
    assert w.vistos[:2] == [0x16, 0x01], 'antes de leer mensajes se saluda y se pide la versión 3'
    log = json.load(open(os.environ['MESHCORE_CHAT_FILE']))
    assert sorted(e['text'] for e in log) == ['Pepe: hola a todos los de la red', 'Reloj: mal puesto', 'buenas'], log
    a = next(e for e in log if e['kind'] == 'priv')
    assert a['who'] == 'Ana' and a['hops'] is None and a['snr'] == -2.5 and 'SNR -2,5 dB · vía CASA' in a['meta'], a
    assert abs(next(e for e in log if e['kind'] == 'chan1')['at'] / 1000 - AHORA) < 5, 'un reloj mal puesto manda el mensaje al pasado'
    # Sin avisos no se vuelve a preguntar; con aviso, sí.
    n = len(w.vistos)
    await cu.atender(2)
    assert len(w.vistos) == n
    # La agenda se guarda sola, sin panel abierto; una vez cada 6 h, y si alguien la acaba de leer no se repite.
    vec = json.load(open(os.environ['MESHCORE_VECINOS_FILE']))['2']
    assert [c['pubkey'] for c in vec['contacts']] == [ANA.hex(), RAK.hex()] and w.vistos.count(4) == 1, vec
    assert set(vec['contacts'][0]) == {'pubkey', 'advType', 'hops', 'name', 'lastAdvert', 'lat', 'lon'}
    # Cuándo se oyó: la hora del WIO; si no es creíble, la del anuncio; si tampoco, no se sabe.
    oido = lambda anuncio, wio: gw.leer_contacto(contacto(ANA, 2, 0)[:132] + u32(anuncio) + bytes(8) + u32(wio))['lastAdvert']
    mayo24 = 1715770351
    assert [oido(mayo24, AHORA - 60), oido(AHORA - 90, mayo24), oido(mayo24, 0), oido(AHORA + 9999999, 7)] == [AHORA - 60, AHORA - 90, 0, 0]
    cu.contactos.clear()
    await cu.atender(2)
    assert w.vistos.count(4) == 1, 'la copia es reciente: no se vuelve a pedir'
    # Se oyó a alguien que no está en la copia: se relee, pero no más de una vez cada media hora.
    cu.releer(2)
    await cu.atender(2)
    assert w.vistos.count(4) == 1 and cu.prisa == {2}
    assert 0 < cu.contactos[2] - AHORA <= cu.CONTACTOS_PRISA + 60
    gw.guardar_vecinos(2, vec['contacts'], int((AHORA - 1900) * 1000))
    cu.contactos.clear()
    await cu.atender(2)
    assert w.vistos.count(4) == 2 and not cu.prisa
    # Si la agenda falla, los mensajes no esperan ni se vuelve a pedir en cada vuelta.
    gw.guardar_vecinos(2, vec['contacts'], 1000)
    bien, pedidas = gw.g.command, []

    async def sin_agenda(idx, f, **k):
        if f[0] == 4:
            pedidas.append(1)
            raise asyncio.TimeoutError()
        return await w(idx, f, **k)
    gw.g.command = sin_agenda
    cu.contactos.clear()
    for _ in range(3):
        await cu.atender(2)
    assert len(pedidas) == 1 and 2 not in cu.espera, (pedidas, cu.espera)
    assert len(json.load(open(os.environ['MESHCORE_VECINOS_FILE']))['2']['contacts']) == 2, 'un fallo no borra la copia'
    gw.g.command = bien
    n = len(w.vistos)
    w.cola = [canal(0, AHORA + 60, 'Pepe: otro')]
    await gw.g.receive({'op': 'push', 'idx': 2, 'frame': gw.b64(b'\x83')})
    await cu.atender(2)

    async with TestClient(TestServer(gw.app)) as c:
        nov = await (await c.get(f'/api/ble/mensajes?desde={seq0}', headers=H)).json()
        assert not nov['resync'] and [bool(m.get('cli')) for m in nov['mensajes']] == [False, False, True, False, False], nov
        assert (await c.get('/api/ble/mensajes?desde=x', headers=H)).status == 400
        assert (await c.get('/api/ble/mensajes?desde=1')).status == 401
        assert (await (await c.get('/api/ble/mensajes?desde=1', headers=H)).json())['resync'] is True

        # Un privado mío: el acuse llega antes que la copia del navegador, y otro que llega después.
        mio = lambda t, ack, at: {'cls': 'out', 'text': t, 'kind': 'priv', 'at': at * 1000, 'ack': ack, 'meta': '10:00 · enviado por CASA · a Ana'}
        await gw.g.receive({'op': 'push', 'idx': 2, 'frame': gw.b64(b'\x82' + bytes.fromhex('01020304') + u32(1800))})
        await c.post('/api/ble/chat', headers=H, json={'entries': [mio('uno', '01020304', AHORA), mio('dos', '05060708', AHORA + 1)]})
        await gw.g.receive({'op': 'push', 'idx': 2, 'frame': gw.b64(b'\x82' + bytes.fromhex('05060708') + u32(900))})
        r = await (await c.get('/api/ble/chat', headers=H)).json()
        assert r['canales'] == {'2': {'0': 'Public', '3': '#sierra'}} and 'CLAVE' not in json.dumps(r), r['canales']
        assert {e['text']: e['entregado'] for e in r['log'] if e['cls'] == 'out'} == {'uno': 1800, 'dos': 900}

        # Borrar una conversación no toca lo demás, y los otros navegadores se enteran.
        assert (await c.post('/api/ble/chat/borrar', headers=H, json={})).status == 400
        antes = r['seq']
        assert (await (await c.post('/api/ble/chat/borrar', headers=H, json={'conv': 'Ana'})).json())['borrados'] == 3
        r = await (await c.get('/api/ble/chat', headers=H)).json()
        assert {e['kind'] for e in r['log']} == {'chan0', 'chan1'} and r['borrado'] > 0
        assert (await (await c.get(f'/api/ble/mensajes?desde={antes}', headers=H)).json())['resync'] is True
        assert (await (await c.get(f"/api/ble/mensajes?desde={r['seq']}", headers=H)).json())['resync'] is False
        await c.post('/api/ble/chat/borrar', headers=H, json={'canal': 'chan0'})
        assert [e['kind'] for e in (await (await c.get('/api/ble/chat', headers=H)).json())['log']] == ['chan1']

        # Un canal con mucho tráfico no se lleva por delante los privados.
        gw.chat._guardar([gw._msg_limpio({'cls': 'in', 'kind': k, 'text': str(i), 'at': i}) for i in range(4000) for k in ('chan0',)] +
                         [gw._msg_limpio({'cls': 'in', 'kind': 'priv', 'who': 'Ana', 'text': 'viejo', 'at': 1})])
        log = (await (await c.get('/api/ble/chat', headers=H)).json())['log']
        assert len(log) == 2001 and log[0]['text'] == 'viejo' and log[-1]['at'] == 3999

        # Agenda llena: se activa el bit 0 sin tocar los demás y el repetidor propio queda de favorito.
        gw.monitor.target = {'idx': 2, 'pubkey': 'bb' * 32}
        w.auto = [6, 5]
        assert (await (await c.get('/api/ble/wio/2/agenda', headers=H)).json())['reemplazar'] is False
        r = await (await c.post('/api/ble/wio/2/agenda', headers=H, json={'reemplazar': True})).json()
        assert r['reemplazar'] is True and w.auto == [7, 5] and w.fav == [(RAK, 1, 148)], (r, w.auto, w.fav)
        await c.post('/api/ble/wio/2/agenda', headers=H, json={'reemplazar': False})
        assert w.auto == [6, 5]
        assert (await c.post('/api/ble/wio/2/agenda', headers=H, json={'reemplazar': 'si'})).status == 400

    # Al parar el servicio se suelta el enlace del relé (si no, systemd lo mataba a los 90 s).
    gw.app = gw.web.Application()
    gw.app.router.add_get('/r', gw.relay)
    gw.app.on_shutdown.append(gw._volcar_al_parar)
    async with TestClient(TestServer(gw.app)) as c:
        ws = await c.ws_connect('/r', headers=H)
        while not gw.g.ws:
            await asyncio.sleep(0.01)
        lee = asyncio.ensure_future(ws.receive())
        await gw.app.shutdown()
        while (await lee).type is gw.web.WSMsgType.TEXT:
            lee = asyncio.ensure_future(ws.receive())
        assert ws.close_code == 1001

    # Al apagarse y volver, se repite el saludo y la hora. Si no contesta, no se insiste sin parar.
    gw.g.status[2]['connected'] = False
    await cu.atender(2)
    gw.g.status[2]['connected'] = True
    w.reloj = AHORA - 9999
    await cu.atender(2)
    assert abs(w.reloj - AHORA) < 5

    async def mudo(*_a, **_k):
        raise asyncio.TimeoutError()
    gw.g.command = mudo
    gw.g.messages_waiting[2] = True
    await cu.atender(2)
    assert cu.espera[2] > time.time()
    # De dónde viene un mensaje: sus tres primeros repetidores, casados por hora, señal y saltos.
    paq = {'at': 1000.0, 'pt': 5, 'snr': 3.5, 'hs': 2, 'path': 'aaaabbbbccccdddd'}
    msj = {'cls': 'in', 'rxat': 1010000, 'snr': 3.5, 'hops': 4}
    casos = [dict(msj), {**msj, 'snr': 4}, {**msj, 'hops': 3}, {**msj, 'rxat': 1100000}, {**msj, 'cls': 'out'}, {**msj, 'hops': 0}]
    assert gw.poner_caminos(casos, [{'at': 1000.0}, paq]) == 1 and casos[0]['camino'] == 'aaaa bbbb cccc'
    assert not any('camino' in c for c in casos[1:])
    # El paquete que suena después de recoger el mensaje no es el suyo. Lo que el WIO guardó sin conexión no tiene ruta, y la que se le puso se quita.
    tarde = [{**msj, 'rxat': 990000}, {**msj, 'at': 1010000 - 601000}, {**msj, 'at': 1010000 - 601000, 'camino': 'ffff'}, {**msj, 'at': 1010000 - 599000}]
    assert gw.poner_caminos(tarde, [paq]) == 2 and [c.get('camino') for c in tarde] == [None, None, None, 'aaaa bbbb cccc']
    limpio = gw._msg_limpio({**casos[0], 'at': 1, 'text': 'x'})
    assert limpio['camino'] == 'aaaa bbbb cccc' and 'camino' not in gw._msg_limpio({**msj, 'at': 1, 'text': 'x'})
    # Con quién va pegado un repetidor desconocido: cada mensaje cuenta una vez, y los hash de un byte no valen.
    rutas = [{'pt': 5, 'hs': 2, 'ph': 'p1', 'path': 'aaaabbbbcccc'}, {'pt': 5, 'hs': 2, 'ph': 'p1', 'path': 'aaaabbbbdddd'},
             {'pt': 5, 'hs': 2, 'ph': 'p2', 'path': 'ccccbbbb'}, {'pt': 4, 'hs': 2, 'ph': 'p3', 'path': 'eeeebbbb'},
             {'pt': 5, 'hs': 1, 'ph': 'p4', 'path': 'bbcc'}, {'pt': 5}]
    assert gw.repetidores_juntos({'bbbb'}, rutas) == {'bbbb': {'aaaa': 1, 'cccc': 2, 'dddd': 1}}
    print('OK la Raspberry atiende a los WIO')

asyncio.run(main())
