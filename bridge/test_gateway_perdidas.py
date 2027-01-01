"""No perder mensajes: historial roto, tarjeta llena, respuestas que llegan tarde y avisos que no salen."""
import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
D = Path(tempfile.mkdtemp())
os.environ['MESHCORE_BLE_TOKEN'] = 't'
for k in ('HISTORY', 'DEVICES', 'RXLOG', 'CHAT', 'VECINOS'):
    os.environ[f'MESHCORE_{k}_FILE'] = str(D / (k.lower() + '.json'))
import meshcore_ble_gateway as gw  # noqa: E402

CHAT = gw.CHAT_FILE
AHORA = int(gw.time.time())


def trama(texto, seg=0):
    """Mensaje de canal sin SNR, como lo da el nodo."""
    return bytes([8, 0, 1, 0]) + (AHORA + seg).to_bytes(4, 'little') + texto.encode()


def textos():
    return [e['text'] for e in json.loads(CHAT.read_text(encoding='utf-8'))]


def mete(texto, seg=0):
    return gw.chat.recibir(1, 'CASA', [gw.leer_mensaje(trama(texto, seg))])


class Nodo:
    """WIO con cola: el 0x0A saca un mensaje, y ya no vuelve a tenerlo."""
    def __init__(self, n):
        self.cola = [trama(f'mensaje número {i}', i) for i in range(n)]

    async def command(self, idx, frame, **_k):
        return self.cola.pop(0) if self.cola else b'\x0a'


async def main():
    # 0. Ratos sin hablar con ningún WIO: se apuntan, sobreviven a un reinicio y uno corto no cuenta.
    cu = gw.Cuidador()
    cu.oye(1000), cu.oye(1000 + cu.SORDO_MIN), cu.oye(20000, 218)
    otro = gw.Cuidador()
    assert otro.ratos == [[1000 + cu.SORDO_MIN, 20000, 218]] and otro.oyo == 20000
    otro.oye(20120), otro.oye(5)      # un reloj que da un salto atrás no cuenta como rato
    assert len(otro.ratos) == 1 and otro.oyo == 20120
    gw.SORDO_FILE.unlink()

    # 0b. Un reloj atrasado cinco días: si a ese WIO se le vació la cola ayer, el mensaje no puede ser de antes. Lo atrasado de
    # verdad conserva su hora, y del otro WIO, que estuvo apagado, no se sabe nada.
    dia = 86400
    ayer = {'vacio': AHORA - dia}
    lee = lambda t, seg: [gw.leer_mensaje(trama(t, seg))]
    gw.chat.recibir(1, 'CASA', lee('reloj atrasado', -5 * dia), **ayer)
    gw.chat.recibir(1, 'CASA', lee('de esta noche', -dia // 2), **ayer)
    gw.chat.recibir(2, 'MOVIL', lee('estuvo apagado', -5 * dia))
    edad = {e['text']: round((AHORA - e['at'] / 1000) / dia, 1) for e in json.loads(CHAT.read_text(encoding='utf-8'))}
    assert edad == {'reloj atrasado': 0, 'de esta noche': .5, 'estuvo apagado': 5}, edad
    cu.vacio['1'] = AHORA
    cu.guardar_oye()
    assert gw.Cuidador().vacio == {'1': AHORA}
    gw.SORDO_FILE.unlink(), CHAT.unlink(), CHAT.with_name(CHAT.name + '.bak').unlink(missing_ok=True)

    # 1. Historial roto: se tira de la copia del día, el roto se aparta y no se pierde lo guardado.
    mete('primero del todo')
    mete('segundo del todo', 5)
    assert CHAT.with_name(CHAT.name + '.bak').exists()
    CHAT.write_text('[{"cls":"in","te', encoding='utf-8')
    mete('tercero del todo', 9)
    assert textos() == ['primero del todo', 'tercero del todo'], textos()    # el 2.º no estaba en la copia
    rotos = list(D.glob('*.corrupto-*'))
    assert len(rotos) == 1

    # 2. No se puede leer (permisos, tarjeta): error, nunca «vacío» y a escribir encima.
    leer = Path.read_text
    Path.read_text = lambda self, *a, **k: (_ for _ in ()).throw(PermissionError(13, 'no')) if self == CHAT else leer(self, *a, **k)
    try:
        mete('no debe pisar', 20)
        raise SystemExit('tenía que fallar')
    except PermissionError:
        pass
    finally:
        Path.read_text = leer
    assert len(textos()) == 2

    # 3. Tarjeta llena: el nodo se queda con lo que no se puede guardar y, al haber sitio, entra todo una vez.
    nodo = Nodo(45)
    gw.g.command = nodo.command
    bueno, sec = gw._escribir, gw.chat.seq

    def llena(*_a):
        raise OSError(28, 'No space left on device')
    gw._escribir = llena
    for _ in range(3):
        try:
            await gw.cuidador.recoger(1)
            raise SystemExit('tenía que fallar')
        except OSError:
            pass
    assert len(nodo.cola) == 25 and gw.chat.seq == sec, (len(nodo.cola), 'enseñó algo sin guardar')
    gw._escribir = bueno
    await gw.cuidador.recoger(1)
    assert not nodo.cola and len(textos()) == 47 and not gw.cuidador.pendientes[1]

    # 4. Contesta cuando ya nadie espera: el nodo ya lo soltó, así que se guarda igual.
    await gw.g.receive({'op': 'reply', 'id': 'caducado', 'ok': True, 'idx': 1, 'frame': gw.b64(trama('llegó tarde al gateway', 60))})
    await gw.g.receive({'op': 'push', 'idx': 1, 'frame': gw.b64(trama('llegó tarde al puente', 61))})
    await gw.g.receive({'op': 'reply', 'id': 'caducado', 'ok': True, 'idx': 1, 'frame': gw.b64(b'\x05resto')})
    await gw.cuidador.atender(1)      # WIO sin enlace: se guarda igual
    assert textos()[-2:] == ['llegó tarde al gateway', 'llegó tarde al puente'], textos()[-2:]
    assert 8 not in gw.g.last_push_by_type[1]

    # 5. Borrar borra también la copia y los apartados.
    gw.chat.borrar(lambda e: True)
    assert textos() == [] and not list(D.glob('*.bak')) and not list(D.glob('*.corrupto-*'))

    # 6. Sin puente, el motivo es ese y no el de antes.
    gw.monitor.target = {'idx': 1, 'pubkey': 'aa' * 32}
    gw.monitor.last_error = 'sin respuesta del repetidor'
    await gw.monitor.sample_once()
    assert 'relay' in gw.monitor.last_error

    # 7. Aviso que ntfy no acepta: se reintenta; el que sí salió no se repite.
    a = gw.Avisos()
    a.url, enviados, falla = 'http://x', [], [True]

    async def enviar(texto, etiqueta):
        if falla[0] and 'Batería' in texto:
            raise RuntimeError('401')
        enviados.append(etiqueta)
    a._enviar = enviar
    mal = [{'at': gw.time.time() - 9 * 3600, 'bat_mv': 3300}]
    try:
        await a.revisar(mal)
        raise SystemExit('tenía que fallar')
    except RuntimeError:
        pass
    falla[0] = False
    await a.revisar(mal)
    await a.revisar(mal)
    assert enviados == ['warning', 'warning'] and set(json.loads(a.estado.read_text())) == {'sin_datos', 'bateria'}, enviados

    # 8. El histórico se recorta con margen, no en cada muestra.
    m = gw.monitor
    m.MAX_LINES = 100
    m.path.write_text('{"at":1}\n' * 105)
    m._trim()
    assert len(m.path.read_text().splitlines()) == 105
    m.path.write_text('{"at":1}\n' * 111)
    m._trim()
    assert len(m.path.read_text().splitlines()) == 100

    # 9. Corte de luz a mitad de escribir: basura al final no vacía el histórico ni se come la muestra siguiente.
    for basura in (b'{"at":2,"ba', b'\xff\xfe\x00\x00', b''):
        m.path.write_bytes(b'{"at":1}\n' + basura)
        n = gw.Monitor()
        n.append({'at': 3})
        assert [x['at'] for x in n.read()] == [1, 3], (basura, n.read())
    # 10. Recuperar medidas de una copia: en su sitio, sin repetir, sin pisar y sin colar otra cosa.
    T, m.MAX_LINES = 1.7e9, 5
    m.path.write_text(''.join('{"at":%d,"bat_mv":4000}\n' % (T + k) for k in (3, 5)))
    de = lambda k, **x: {'at': T + k, 'bat_mv': 3900, **x}
    malas = ['x', None, {'at': T}, de(9e9), de(1, bat_mv='4'), de(2, bat_mv=True), {'at': float('nan'), 'bat_mv': 1}]
    assert m.recuperar([de(4, raro='<b>', duty_cycle=None, pubkey='zz'), de(5), *malas]) == 1
    assert [(x['at'] - T, x['bat_mv']) for x in m.read()] == [(3, 4000), (4, 3900), (5, 4000)] and set(m.read()[1]) == {'at', 'bat_mv', 'duty_cycle'}
    assert m.recuperar([de(4)]) == 0 and m.recuperar([de(k) for k in (0, 1, 2)]) == 2     # no cabe la más vieja
    assert [x['at'] - T for x in m.read()] == [1, 2, 3, 4, 5]
    m.path.write_bytes(b'')
    gw.cerrar_linea(m.path)
    assert m.path.read_bytes() == b''
    print('OK no se pierden mensajes')


asyncio.run(main())
