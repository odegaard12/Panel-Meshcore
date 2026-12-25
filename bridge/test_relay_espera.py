"""Un nodo que no aparece no debe escanearse sin parar: la espera entre intentos
se dobla hasta BACKOFF_MAX, y despertar la corta (un comando del panel)."""
import asyncio, sys
import os
import time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshcore_ble_relay as r

r.RETRY = 0.02
r.BACKOFF_MAX = 0.3


class Ausente(r.Wio):
    def __init__(self, *a):
        super().__init__(*a)
        self.horas = []

    async def connect(self):
        self.horas.append(time.monotonic())
        raise RuntimeError('WIO1 no encontrado')


pedidas = []   # lo que se pide esperar: medir lo que tarda el PC fallaba con la máquina cargada
_wait_for = asyncio.wait_for


async def espia(espera, tope):
    pedidas.append(tope)
    return await _wait_for(espera, tope)


async def main():
    asyncio.wait_for = espia
    w = Ausente(1, ('X',))
    stop = asyncio.Event()
    t = asyncio.create_task(r.keep(w, stop))
    await asyncio.sleep(1.2)
    n = len(w.horas)
    print('intentos en 1,2 s:', n, '| esperas:', pedidas)
    # Sin espera creciente saldrian ~60 intentos (uno cada 0,02 s).
    assert n <= 8, n
    assert pedidas[:5] == [0.02, 0.08, 0.16, 0.3, 0.3][:len(pedidas)] and n >= 2, pedidas
    r.RETRY = r.BACKOFF_MAX = 60   # la próxima espera es de un minuto: solo despertar puede cortarla
    while pedidas[-1] != 60:
        await asyncio.sleep(0.02)
    antes = len(w.horas)
    w.despertar.set()
    for _ in range(100):   # hasta 2 s, por si el PC va cargado
        if len(w.horas) > antes:
            break
        await asyncio.sleep(0.02)
    print('tras despertar:', len(w.horas) - antes, 'intento(s) inmediato(s)')
    assert len(w.horas) > antes
    stop.set(); t.cancel()
    await asyncio.gather(t, return_exceptions=True)

asyncio.run(main())
print('OK')
