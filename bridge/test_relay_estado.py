"""Un WIO que no responde debe mostrar el motivo tambien durante los reintentos
(antes disconnect() lo pisaba y el panel veia un 'connecting' eterno)."""
import asyncio, sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshcore_ble_relay as r

r.RETRY = 0.05
import tempfile
r.PAUSA_FILE = r.Path(tempfile.mkdtemp()) / "pausa.json"   # no leer la pausa real de quien lo ejecuta
estados = []


class Falso(r.Wio):
    intentos = 0

    async def connect(self):
        Falso.intentos += 1
        self.set_state(r.SCANNING)
        self.set_state(r.CONNECTING)
        raise asyncio.TimeoutError()


async def main():
    w = Falso(2, ('X',))
    w.on_change = lambda _i: estados.append(dict(w.status()))
    stop = asyncio.Event()
    t = asyncio.create_task(r.keep(w, stop))
    for _ in range(200):            # espera a los reintentos, no a un reloj: con el equipo cargado 0,4 s no llegaban
        if Falso.intentos > 2:
            break
        await asyncio.sleep(0.05)
    stop.set(); t.cancel()
    ult = estados[-1]
    print('intentos:', Falso.intentos)
    print('ultimo estado:', ult['state'], '| last_failure:', ult['last_failure'])
    i0 = next(i for i, e in enumerate(estados) if e['last_failure'])
    en_transito = [e for e in estados[i0:] if e['state'] in ('scanning', 'connecting', 'reconnecting')]
    print('estados en transito tras el 1er fallo:', len(en_transito))
    print('motivo visible durante reintentos:', all(e['last_failure'] for e in en_transito))
    globals().update(en_transito=en_transito)

asyncio.run(main())


assert Falso.intentos > 1 and all(e['last_failure'] for e in en_transito)

# Con el WIO apagado el registro no repite: un fallo, una vez por hora, y cuántos intentos van.
import logging
lineas = []


class Oye(logging.Handler):
    def emit(self, rec):
        lineas.append(rec.getMessage())


r.log.addHandler(Oye())
w, hora = r.Wio(1, ('X',)), [1000.0]
r.time.monotonic, real = (lambda: hora[0]), r.time.monotonic


def intento(motivo):
    for estado, error in ((r.SCANNING, ''), (r.CONNECTING, ''), (r.ERROR, motivo), (r.OFFLINE, ''), (r.OFFLINE, motivo)):
        w.set_state(estado, error)


for _ in range(20):
    intento('no responde')
assert len(lineas) == 3, lineas          # buscando, conectando y el fallo
intento('sin vínculo')                   # otro fallo sí se cuenta
assert len(lineas) == 4 and 'sin vínculo' in lineas[-1], lineas
hora[0] += 3700
intento('no responde')
assert len(lineas) == 5 and 'sigue igual' in lineas[-1], lineas
w.set_state(r.CONNECTED)
assert 'responde de nuevo' in lineas[-2] and 'connected' in lineas[-1], lineas
w.set_state(r.OFFLINE)
assert len(lineas) == 8, lineas          # tras conectar, una caída se apunta entera
r.time.monotonic = real
print('OK el registro no repite')
