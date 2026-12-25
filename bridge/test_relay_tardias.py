"""Relay: un mensaje que llega tarde no se tira ni vale por otra respuesta; lo que caduca en la cola no se emite;
un WIO enlazado pero mudo se vuelve a enlazar solo."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshcore_ble_relay as r  # noqa: E402

MSG = bytes([17]) + b'mensaje'


class Cliente:
    is_connected = True
    contesta = ()

    def __init__(self, w):
        self.w, self.escrito = w, []

    async def write_gatt_char(self, _u, frame, response=False):
        self.escrito.append(frame)
        for x in self.contesta:
            self.w._notify(None, bytearray(x))

    async def disconnect(self):
        self.is_connected = False


class Cortado:
    async def send_json(self, _d):
        raise ConnectionResetError('se cayó el gateway')


async def gateway_caido():
    """El nodo ya soltó el mensaje: si el gateway cae justo entonces, sale con la próxima conexión."""
    w = r.Wio(1, ('X',))
    w.pushes.put_nowait(b'\x83aviso')
    w.pushes.put_nowait(MSG)
    await asyncio.wait_for(r.pump_pushes(w, Cortado(), asyncio.Event()), 1)
    assert w.pushes.get_nowait() == MSG and w.pushes.empty()


async def main():
    await gateway_caido()
    w = r.Wio(1, ('X',))
    c = w.client = Cliente(w)
    w.state = r.READY
    # Quedó uno sin recoger de un 0x0A que caducó, y otro entra justo antes de la respuesta buena.
    w._notify(None, bytearray(MSG + b'1'))
    c.contesta = (MSG + b'2', b'\x05ok')
    assert await w.command(b'\x01') == b'\x05ok'
    assert [w.pushes.get_nowait() for _ in range(2)] == [MSG + b'1', MSG + b'2'] and w.pushes.empty()
    # A un 0x0A sí le vale.
    c.contesta = (MSG + b'3',)
    assert await w.command(b'\x0a') == MSG + b'3'

    # Esperó turno más de la cuenta: no se emite (saldría dos veces).
    r.COLA_MAX = 0.05
    n = len(c.escrito)
    await w.lock.acquire()
    t = asyncio.create_task(w.command(b'\x02hola'))
    await asyncio.sleep(0.15)
    w.lock.release()
    try:
        await t
        raise SystemExit('tenía que fallar')
    except RuntimeError as e:
        assert 'no se ha enviado' in str(e) and len(c.escrito) == n

    # Mudo: a los MUDO_MAX seguidos se corta el enlace; una respuesta entre medias pone la cuenta a cero.
    async def calla(veces):
        c.contesta = ()
        for _ in range(veces):
            try:
                await w.command(b'\x01', timeout=0.01)
                raise SystemExit('tenía que fallar')
            except asyncio.TimeoutError:
                pass
        await asyncio.sleep(0.02)
    await calla(r.MUDO_MAX - 1)
    c.contesta = (b'\x05ok',)
    await w.command(b'\x01')
    await calla(r.MUDO_MAX - 1)
    assert w.connected
    await calla(1)
    assert not w.connected and w.state == r.OFFLINE
    print('OK respuestas tardías')


asyncio.run(main())
