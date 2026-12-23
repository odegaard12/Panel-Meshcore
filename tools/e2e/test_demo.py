"""La demostración, servida en una subcarpeta como en github.io: funciona entera, sin errores y sin llamar a nadie."""
import functools
import http.server
import os
import shutil
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / 'demo'))
import generar  # noqa: E402

SITIO = Path(tempfile.mkdtemp())
shutil.copytree(RAIZ / 'web', SITIO / 'repo')   # la portada, como se publica
generar.main(SITIO / 'repo' / 'demo')
FOTOS = os.environ.get('E2E_FOTOS')
MAPAS = ('tile.openstreetmap.org', 'tile.opentopomap.org', 'server.arcgisonline.com')


class Callado(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Servidor(http.server.ThreadingHTTPServer):
    request_queue_size = 128


srv = Servidor(('127.0.0.1', 0), functools.partial(Callado, directory=str(SITIO)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/repo/demo/'

with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('E2E_CANAL') or None)
    for nombre, op in (('pc', {'viewport': {'width': 1440, 'height': 900}}),
                       ('movil', {'viewport': {'width': 390, 'height': 844}, 'has_touch': True, 'is_mobile': True})):
        pg = b.new_context(**op).new_page()
        mal, fuera = [], []
        pg.on('pageerror', lambda e: mal.append(str(e)))
        pg.on('console', lambda m: mal.append(m.text) if m.type == 'error' and not any(x in m.text + str(m.location) for x in MAPAS) else None)
        pg.on('request', lambda r: fuera.append(r.url) if not r.url.startswith((URL, 'data:', 'blob:')) and not any(x in r.url for x in MAPAS) else None)

        def foto(que):
            if FOTOS:
                pg.wait_for_timeout(1500)
                pg.screenshot(path=os.path.join(FOTOS, f'demo_{nombre}_{que}.png'))

        def espera(js, ms=20000):
            # wait_for_function usa eval y la política de seguridad de la página lo prohíbe.
            for _ in range(ms // 200):
                if pg.evaluate(js):
                    return
                pg.wait_for_timeout(200)
            raise AssertionError(f'{nombre}: no se cumple {js} · {mal[:3]} · {fuera[:3]}')

        pg.goto(URL, wait_until='domcontentloaded')   # sin esperar a los mapas, que vienen de internet
        espera("document.querySelector('#w2-name')?.textContent==='WIO-CASA'")
        espera("(JSON.parse(localStorage.getItem('meshcore-neighbors-2')||'{}').contacts||[]).length>40")
        foto('panel')
        pg.evaluate("showTab('chat')")
        espera("document.querySelectorAll('#tab-chat .msg').length>=5")
        # Un privado: llega el acuse y contestan.
        pg.evaluate("elegirConv('Ana')")
        pg.fill('#chatInput', 'hola desde la prueba')
        pg.press('#chatInput', 'Enter')
        espera("/entregado en 1,3 s/.test(document.querySelector('#tab-chat').innerText)")
        espera("[...document.querySelectorAll('#tab-chat .msg.in')].length>=3")
        foto('chat')
        # ¿Llega a un repetidor? Con un monte en medio dice qué falta, y subir la antena lo recalcula.
        pg.evaluate("abrirEnlace(nodosUnidos(WIOS).find(n => n.name === 'RPT-COLLADO'))")
        espera("/El terreno tapa la señal.*repetidor por el medio/.test(document.querySelector('#enVer').textContent)")
        falta = "+document.querySelector('#enVer').textContent.match(/faltan ([\\d.]+) m/)[1]"
        antes = pg.evaluate(falta)
        pg.evaluate("() => { const m = document.querySelector('#en-h2'); m.value = 60; m.dispatchEvent(new Event('input')); }")
        assert pg.evaluate(falta) < antes and pg.inner_text('#en-h2-v') == '60 m', antes
        assert pg.evaluate("document.querySelector('#dlgEnlace').scrollWidth-document.querySelector('#dlgEnlace').clientWidth") <= 1
        foto('enlace')
        pg.click('#enX')
        for t in ('stats', 'nodos', 'gestion'):
            pg.evaluate(f"showTab('{t}')")
            pg.wait_for_timeout(900)
            foto(t)
        # Consola del repetidor, estado, telemetría, vecinos y altitudes, con el mismo protocolo que la radio.
        r = pg.evaluate("""async () => {
          const k = JSON.parse(localStorage.getItem('meshcore-neighbors-2')).contacts.find(c => c.name === 'RPT-ERMITA').pubkey;
          await rakRemoteLogin(2, k, 'x'); await new Promise(r => setTimeout(r, 2200));
          const login = rakLoginPushVerdict(await rakGetWioStatus(2));
          rakRemotePubkey = k; rakRemoteVia = 2;
          return {login, radio: await preguntarRepetidor('get radio'), estado: await rakRequestStatus(2, k), tele: await rakRequestTelemetry(2, k),
                  vec: await rakRequestNeighbours(2, k), traza: await rakSendTrace(2, 'ab'), alt: await rakElevations([[40.5, -3.7], [40.6, -3.8]])};
        }""")
        assert r['login'] == 'success' and '869.618' in r['radio'], r
        assert 3800 < r['estado']['bat_mv'] < 4300 and r['estado']['noise_floor'] < -100, r['estado']
        assert r['tele'][1]['value'] == 18.7 and len(r['vec']['neighbours']) >= 3 and len(r['traza']['hops']) == 1 and len(r['alt']) == 2, r
        ancho = pg.evaluate('document.documentElement.scrollWidth-innerWidth')
        assert ancho <= 1, f'{nombre}: la página se sale {ancho} px'
        assert not mal, (nombre, mal)
        assert not fuera, (nombre, fuera)
        # La portada: el mensaje llega desde la cumbre, no llega desde el valle, y nada apunta a un sitio que no existe.
        PORTADA = URL[:-len('demo/')]
        rotos, otros = [], []
        pg.on('response', lambda r: rotos.append(r.url) if r.status >= 400 else None)
        pg.on('request', lambda r: otros.append(r.url) if not r.url.startswith((PORTADA, 'data:')) else None)
        pg.goto(PORTADA)
        espera("/Entregado en Segovia/.test(document.querySelector('#dicho').textContent)")
        assert pg.inner_text('#llega') == '¿Subimos el sábado?'
        pg.evaluate("() => { const m = document.querySelector('#sitio'); m.value = 60; m.dispatchEvent(new Event('input')); }")
        pg.click('#manda button')
        espera("/Se ha quedado en el km/.test(document.querySelector('#dicho').textContent)")
        for k in ('chat', 'nodos', 'analitica', 'gestion', 'panel'):
            pg.click('#p-' + k)
            espera("(i => i.complete && i.naturalWidth > 700)(document.querySelector('#foto img'))")
        pg.evaluate("document.querySelectorAll('img').forEach(i => i.loading = 'eager')")
        espera("[...document.images].every(i => i.complete && i.naturalWidth)")
        locales = pg.evaluate("[...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => !h.startsWith('http'))")
        for h in locales:
            assert pg.evaluate("h => h[0] === '#' ? !!document.querySelector(h) : true", h), h
        assert 'demo/' in locales, locales
        ancho = pg.evaluate('document.documentElement.scrollWidth-innerWidth')
        assert ancho <= 1, f'{nombre}: la portada se sale {ancho} px'
        assert not (mal or otros or rotos), (nombre, mal, otros, rotos)
        foto('portada')
        pg.context.close()
    b.close()
print('OK demostración y portada')
