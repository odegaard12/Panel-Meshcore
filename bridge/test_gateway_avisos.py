"""Avisos por ntfy: batería baja y repetidor sin datos, una vez al empezar y otra al resolverse."""
import asyncio
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ['MESHCORE_BLE_TOKEN'] = 't'
os.environ['MESHCORE_HISTORY_FILE'] = os.path.join(tempfile.mkdtemp(), 'h.jsonl')

import meshcore_ble_gateway as gw  # noqa: E402

ahora = time.time()
assert gw.problemas(None, ahora, 3800, 3600) == {}
assert gw.problemas({'bat_mv': 4100, 'at': ahora}, ahora, 3800, 3600) == {}
assert set(gw.problemas({'bat_mv': 3700, 'at': ahora}, ahora, 3800, 3600)) == {'bateria'}
assert set(gw.problemas({'bat_mv': 4100, 'at': ahora - 7200}, ahora, 3800, 3600)) == {'sin_datos'}
assert gw.problemas({'bat_mv': 0, 'at': ahora}, ahora, 3800, 3600) == {}  # 0 = sin lectura
assert gw.problemas({'bat_mv': 4100, 'at': ahora - 99999}, ahora, 3800, 0) == {}  # 0 h = aviso apagado
os.environ['MESHCORE_ALLOWED_IPS'] = '203.0.113.5, 203.0.113.6'
assert gw.ips_permitidas() == {'203.0.113.5', '203.0.113.6'}
del os.environ['MESHCORE_ALLOWED_IPS']
assert gw.ips_permitidas() == set()

enviados = []
a = gw.Avisos()
a.url = 'http://ejemplo.invalid/tema'


async def falso(texto, etiqueta):
    enviados.append(texto)
a._enviar = falso


async def main():
    baja = [{'bat_mv': 3700, 'at': time.time()}]
    await a.revisar(baja)
    await a.revisar(baja)  # sigue baja: no repite
    await a.revisar([{'bat_mv': 4000, 'at': time.time()}])
asyncio.run(main())
assert len(enviados) == 2, enviados
assert enviados[0].startswith('Batería') and enviados[1].startswith('Resuelto'), enviados


# Mensajes: al que menciona sin parar se le junta en un aviso por minuto, y no se pierde quién escribió.
async def rafaga():
    enviados.clear()
    gw.avisos.url, gw.avisos._enviar, gw.AVISO_CADA = 'http://ejemplo.invalid/tema', falso, 0.2
    gw._escribir_json(gw.AVISAR_FILE, True)
    for i in range(30):
        gw.chat._avisar_movil([{'kind': 'priv', 'who': f'Pesado {i % 7}', 'text': 'x'}])
        if i == 0:
            await asyncio.sleep(0.02)   # el primero sale al momento
    await asyncio.sleep(0.4)
asyncio.run(rafaga())
assert len(enviados) == 2 and enviados[0] == 'Mensaje de Pesado 0' and enviados[1].endswith(' y 2 más'), enviados

sin_url = gw.Avisos()
sin_url.url = ''
asyncio.run(sin_url.revisar([{'bat_mv': 3000, 'at': 0}]))  # apagado: no peta ni envía
print('avisos OK')
