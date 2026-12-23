"""El relay se arregla solo: cada 3 fallos seguidos de conexión pide rehacer el emparejamiento."""
import asyncio
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshcore_ble_relay as r
r.WINDOWS = True   # prueba el camino de Windows también donde no lo es; el de Linux, en test_relay_linux


class Falla(r.Wio):
    async def _conectar(self):
        raise RuntimeError('Characteristic 6e400003 was not found!')


async def main():
    w = Falla(1, ('MeshCore-PRUEBA', 'PRUEBA'))
    for n in range(1, 4):
        try:
            await w.connect()
        except RuntimeError:
            pass
        assert w.rehacer_vinculo == (n == 3), (n, w.rehacer_vinculo)
    assert w.fallos_seguidos == 3

    # Apagado (el escaneo no lo oye): ni cuenta fallos ni toca el emparejamiento bueno.
    pares = []

    async def empareja(*_a, **_k):
        pares.append(1)

    class Cliente:
        def __init__(self, *_a, **_k): pass
        async def connect(self): raise RuntimeError('Device with address X was not found.')

    r.PAIR, r.pair_with_pin, r.BleakClient = True, empareja, Cliente
    r._known_addresses = lambda: {'1': 'AA:BB:CC:DD:EE:FF'}
    for oido, esperado in ((None, 0), (('AA:BB:CC:DD:EE:FF', 'MeshCore-PRUEBA'), 4)):
        r._escanear = lambda *_a, _o=oido: _o
        w = r.Wio(1, ('MeshCore-PRUEBA',))
        for _ in range(4):
            try:
                await w.connect()
            except RuntimeError:
                pass
        assert w.visto == bool(oido)
        assert getattr(w, 'fallos_seguidos', 0) == esperado, w.fallos_seguidos
        assert len(pares) == esperado, pares

asyncio.run(main())
print('autocura OK')
