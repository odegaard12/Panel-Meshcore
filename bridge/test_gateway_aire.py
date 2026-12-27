"""Los nodos que se oyen por radio: se lee el anuncio (con su firma), se apuntan solos y se pueden añadir a la agenda."""
import asyncio
import hashlib
import json
import os
import struct
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
D = tempfile.mkdtemp()
os.environ['MESHCORE_BLE_TOKEN'] = 't'
for k in ('HISTORY', 'DEVICES', 'RXLOG', 'CHAT', 'VECINOS', 'FICHAS'):
    os.environ[f'MESHCORE_{k}_FILE'] = os.path.join(D, k.lower() + '.json')
from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_anuncio as an  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't'}


def comprime(p):
    z = pow(p[2], an._P - 2, an._P)
    x, y = p[0] * z % an._P, p[1] * z % an._P
    return (y | (x & 1) << 255).to_bytes(32, 'little')


def nodo(semilla):
    """(clave pública, función que firma) de un nodo inventado."""
    h = hashlib.sha512(semilla.encode()).digest()
    a = int.from_bytes(h[:32], 'little') & ((1 << 254) - 8) | 1 << 254
    pk = comprime(an._por(a, an._G))

    def firma(m):
        r = int.from_bytes(hashlib.sha512(h[32:] + m).digest(), 'little') % an._Q
        R = comprime(an._por(r, an._G))
        k = int.from_bytes(hashlib.sha512(R + pk + m).digest(), 'little') % an._Q
        return R + ((r + k * a) % an._Q).to_bytes(32, 'little')
    return pk, firma


def anuncio(n, nombre, tipo=2, pos=(40.5, -3.7), ts=1000, extra=b''):
    pk, firma = n
    que = tipo | (0x10 if pos else 0) | (0x20 if extra else 0) | (0x80 if nombre else 0)
    datos = bytes([que]) + (struct.pack('<ii', *(round(v * 1e6) for v in pos)) if pos else b'') + extra + nombre.encode()
    cab = pk + struct.pack('<I', ts)
    return cab + firma(cab + datos) + datos


def lector():
    # RFC 8032, 7.1, pruebas 1 y 2
    for k, m, s in (('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', '',
                     'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'),
                    ('3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c', '72',
                     '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00')):
        k, m, s = map(bytes.fromhex, (k, m, s))
        assert an.firma_vale(k, m, s) and not an.firma_vale(k, m + b'x', s) and not an.firma_vale(k, m, s[:-1] + b'\xff')
    n = nodo('a')
    bueno = anuncio(n, 'Repe del monte')
    assert an.leer(bueno) == {'pubkey': n[0].hex(), 'ts': 1000, 'advType': 2, 'lat': 40.5, 'lon': -3.7, 'name': 'Repe del monte'}
    assert an.leer(anuncio(n, 'Sin sitio', 1, None))['lat'] == 0
    assert an.leer(anuncio(n, 'Con extra', 1, extra=b'\x01\x02'))['name'] == 'Con extra'
    assert an.leer(anuncio(n, 'Imposible', 1, (95, 10)))['lat'] == 0
    assert an.leer(anuncio(n, 'a\x00basura'))['name'] == 'a' and an.leer(anuncio(n, 'al\u202erevés'))['name'] == 'al revés'
    assert an.leer(anuncio(n, '')) is None and an.leer(anuncio(n, 'x', 9)) is None
    for i in (0, 33, 50, 100, len(bueno) - 1):    # clave, hora, firma, tipo o nombre tocados
        assert an.leer(bueno[:i] + bytes([bueno[i] ^ 1]) + bueno[i + 1:]) is None, i
    assert all(an.leer(bueno[:i]) is None for i in range(len(bueno)))


async def oye(paquete, camino=b'', idx=2):
    """El WIO avisa de un paquete: 0x88, SNR, RSSI, cabecera (inundación, tipo 4), ruta y carga."""
    await gw.g.receive({'op': 'push', 'idx': idx, 'frame': gw.b64(bytes([0x88, 20, 200, 4 << 2 | 1, len(camino)]) + camino + paquete)})


async def main():
    lector()
    gw.g.rx_log.append({'at': time.time() - 5 * 86400, 'pt': 5})   # el registro ya lleva días
    conocido, en_agenda, recien = nodo('conocido'), nodo('agenda'), nodo('recien')
    gw.g.rx_log.append({'at': time.time() - 4 * 86400, 'pt': 4, 'ph': conocido[0][:4].hex()})
    async with TestClient(TestServer(gw.app)) as c:
        async def vecinos():
            return await (await c.get('/api/ble/vecinos', headers=H)).json()
        await c.put('/api/ble/vecinos/2', headers=H, json={'ts': 1, 'contacts': [{'name': 'Ag', 'pubkey': en_agenda[0].hex()}]})
        await oye(anuncio(conocido, 'Conocido'), b'\x01\x02\x03')
        await oye(anuncio(conocido, 'Conocido'), b'\x01')            # el mismo, por un camino más corto
        await oye(anuncio(conocido, 'Conocido'), b'\x01\x02')
        await oye(anuncio(en_agenda, 'Ag'))
        await oye(anuncio(recien, 'Recién', 1), b'\x07')
        falso = anuncio(recien, 'Impostor', 1)
        await oye(falso[:40] + bytes(8) + falso[48:])
        v = await vecinos()
        a = {x['name']: x for x in v['aire']}
        assert set(a) == {'Conocido', 'Ag', 'Recién'}, a
        assert a['Conocido']['hops'] == 1 and a['Ag']['hops'] == 0 and a['Recién']['idx'] == 2
        assert abs(a['Recién']['lastAdvert'] - time.time()) < 60 and 'ts' not in a['Recién'], 'la hora es la de aquí'
        assert list(v['nuevos']) == [recien[0].hex()[:12]], 'ni el de la agenda ni el que ya salía en el registro son nuevos'
        assert len(gw.g.rx_log) == 8, 'el registro de radio sigue apuntándolo todo'

        # La historia de un nodo: solo sus anuncios.
        r = await (await c.get('/api/ble/rxlog?anuncios=' + conocido[0].hex(), headers=H)).json()
        assert [len(m.get('path', '')) // 2 for m in r['samples']] == [0, 3, 1, 2]

        # A la agenda: la trama que espera el WIO, con la hora del propio anuncio.
        mandado, wio, tope = [], [en_agenda[0]], 350
        async def command(idx, t, *a, **k):
            if t[0] == 4:
                return [b'\x02'] + [b'\x03' + k_ + b'\x02\x00\xff' + bytes(64) + b'x'.ljust(32, b'\0') + bytes(16) for k_ in wio] + [b'\x04']
            if t[0] == 0x16:
                return bytes([0x0D, 11, tope // 2, 40])
            mandado.append((idx, t))
            return gw._resp_prueba
        gw.g.command, gw._resp_prueba = command, b'\x00'
        pon = lambda pk: c.post('/api/ble/wio/2/anadir_contacto', headers=H, json={'pubkey': pk})
        assert await (await pon(recien[0].hex())).json() == {'ok': True}
        idx, t = mandado[0]
        assert idx == 2 and len(t) == 144 and t[0] == 9 and t[1:33] == recien[0] and t[33:36] == b'\x01\x00\xff'
        assert t[100:132].rstrip(b'\0').decode() == 'Recién' and struct.unpack('<Iii', t[132:]) == (1000, 40500000, -3700000)
        gw._resp_prueba = b'\x01\x03'
        assert await (await pon(recien[0].hex())).json() == {'ok': False, 'llena': True}
        # Agenda llena: no se le manda nada, que con «reemplazar» echaría al más antiguo sin decir a quién.
        antes, tope = len(mandado), 2
        wio.append(conocido[0])
        assert await (await pon(recien[0].hex())).json() == {'ok': False, 'llena': True} and len(mandado) == antes
        # El WIO ya lo había guardado solo: no se añade dos veces y la copia queda al día.
        wio[1] = recien[0]
        assert await (await pon(recien[0].hex())).json() == {'ok': True, 'ya': True} and len(mandado) == antes
        assert {x['pubkey'] for x in (await vecinos())['vecinos']['2']['contacts']} == {k_.hex() for k_ in wio}
        assert (await pon('ab' * 32)).status == 404 and (await pon(None)).status == 404
        assert (await c.post('/api/ble/wio/2/anadir_contacto', json={'pubkey': recien[0].hex()})).status == 401

        # Una lluvia de claves inventadas no escribe en la tarjeta por cada anuncio.
        gw.aire.volcar()
        escritos, escribir = [], gw._escribir_json
        gw._escribir_json = lambda f, d: (escritos.append(f), escribir(f, d))
        for i in range(12):
            await oye(anuncio(nodo(f'inventado {i}'), f'I{i}'))
        assert not {gw.AIRE_FILE, gw.VISTOS_FILE} & set(escritos), escritos
        gw._escribir_json = escribir
        for i in range(12):
            del gw.aire.nodos[nodo(f'inventado {i}')[0].hex()]
        gw.aire._nuevos.clear()

        # Oír a alguien que no está en la copia de la agenda la da por vieja; si ya estaba, no.
        gw.cuidador.prisa.clear()
        await oye(anuncio(recien, 'Recién', 1), b'\x07')
        assert not gw.cuidador.prisa
        gw.cuidador.contactos[2] = time.time() + 9999
        await oye(anuncio(conocido, 'Conocido'), b'\x01')
        assert gw.cuidador.prisa == {2} and 2 not in gw.cuidador.contactos
        await oye(anuncio(recien, 'Recién', 1), b'\x07')

        # Sobrevive a un reinicio, tiene tope y se borra con los contactos.
        gw.aire.volcar()
        assert set(json.loads(gw.AIRE_FILE.read_text(encoding='utf-8'))) == set(gw.Aire().nodos) == set(gw.aire.nodos)
        gw.Aire.MAX = 2
        await oye(anuncio(nodo('otro'), 'Otro'))
        assert [x['name'] for x in gw.aire.lista()] == ['Recién', 'Otro'], 'sale el que lleva más sin oírse'
        await c.put('/api/ble/vecinos/2', headers=H, json={'ts': 2, 'contacts': []})
        v = await vecinos()
        assert v['aire'] == [] and v['nuevos'] == {} and not gw.AIRE_FILE.exists()

asyncio.run(main())
print('OK nodos oídos por radio')
