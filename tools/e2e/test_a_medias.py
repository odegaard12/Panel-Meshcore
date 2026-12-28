"""Cosas que pasan a medias: borradores, enviar dos veces, cortes de red, sesión caducada, respuestas de la
consola, el repetidor de otra persona y lo que abren los botones del mapa. Con el gateway de verdad."""
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import servidor_ejemplo as S  # noqa: E402

venv = AQUI.parents[1] / 'bridge' / '.venv' / 'Scripts' / 'python.exe'
with socket.socket() as s:
    s.bind(('127.0.0.1', 0))
    PG = s.getsockname()[1]
DATOS_GW = Path(tempfile.mkdtemp())
HISTORICO = DATOS_GW / 'history.json'
gwp = subprocess.Popen([str(venv) if venv.exists() else sys.executable, str(AQUI / 'wio_simulado.py'), str(PG)], stdout=subprocess.PIPE, text=True,
                       env={**os.environ, 'E2E_DATOS': str(DATOS_GW)})
assert 'listo' in gwp.stdout.readline(), 'el gateway simulado no arranca'
threading.Thread(target=lambda: [None for _ in gwp.stdout], daemon=True).start()


def pide(metodo, ruta, cuerpo=None):
    r = urllib.request.Request('http://127.0.0.1:%d%s' % (PG, ruta), data=cuerpo, method=metodo,
                               headers={'X-MeshCore-Token': 't', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=20) as x:
            return x.status, x.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


class Proxy(S.Manejador):
    def _pasa(self, metodo):
        n = int(self.headers.get('Content-Length') or 0)
        cod, datos = pide(metodo, self.path, self.rfile.read(n) if n else None)
        self._enviar(datos, 'application/json', cod)

    def do_GET(self):
        return self._pasa('GET') if self.path.startswith('/api/ble/') else super().do_GET()

    def do_POST(self):
        self._pasa('POST')

    def do_PUT(self):
        self._pasa('PUT')


srv = S.Servidor(('127.0.0.1', 0), Proxy)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % srv.server_address[1]
llega = lambda **k: json.loads(pide('POST', '/sim', json.dumps(k).encode())[1])
errores = []


def abre(b, vp):
    pg = b.new_context(viewport=vp, is_mobile=vp['width'] < 800, has_touch=vp['width'] < 800).new_page()
    pg.on('pageerror', lambda e: errores.append(str(e)))
    pg.goto(URL, wait_until='domcontentloaded', timeout=40000)
    pg.locator('#devpanel-w2.online').wait_for(state='attached', timeout=40000)
    return pg


T = 25000
try:
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('E2E_CANAL') or None)
        pg = abre(b, {'width': 390, 'height': 844})
        chat = pg.locator('#chatBox')
        # 1. Lo escrito para Ana no se va al canal, y al volver sigue ahí.
        pg.evaluate("showTab('chat')")
        pg.locator('#chatSend:not([disabled])').wait_for(timeout=T)
        pg.evaluate("elegirConv('Ana Costa')")
        pg.fill('#chatInput', 'esto es solo para ti')
        pg.evaluate("elegirCanal('0')")
        expect(pg.locator('#chatInput')).to_have_value('')
        pg.evaluate("elegirConv('Ana Costa')")
        expect(pg.locator('#chatInput')).to_have_value('esto es solo para ti')
        # 2. Con el Bluetooth lento, insistir no lo manda dos veces, y lo que escribes mientras tanto no se borra.
        llega(lento=4)
        pg.click('#chatSend')
        expect(pg.locator('#chatSend')).to_have_text('Enviando…')
        pg.wait_for_timeout(3300)          # el refresco de cada 3 s reactivaba el botón
        assert pg.locator('#chatSend').is_disabled(), 'el botón se reactiva con el envío en marcha'
        pg.press('#chatInput', 'Enter')
        pg.fill('#chatInput', 'y otra cosa')
        expect(chat).to_contain_text('esto es solo para ti', timeout=T)
        expect(pg.locator('#chatInput')).to_have_value('y otra cosa')
        assert llega(lento=0)['enviados'] == ['esto es solo para ti'], llega()
        # 3. Se corta la red un momento: al volver, el WIO sale conectado y el botón no engaña.
        pg.route('**/api/ble/status', lambda r: r.abort())
        expect(pg.locator('#w2-device-status')).to_have_text('Puente no disponible', timeout=T)
        pg.unroute('**/api/ble/status')
        expect(pg.locator('#w2-device-status')).to_contain_text('Conectado por', timeout=T)
        expect(pg.locator('#btn-w2-connect')).to_have_text('Desconectar')
        # 4. La respuesta de la consola sale en la consola.
        pg.evaluate("rakRemotePubkey='22'.repeat(32); rakRemoteVia=2")
        llega(texto='v1.15.0 (Build: 19-Apr-2026)', cli=1)
        expect(pg.locator('#rak-log')).to_contain_text('Respuesta: v1.15.0', timeout=T)
        # 5. Un remitente con el reloj 3 días atrasado: su mensaje es de ahora, no de hace 3 días.
        llega(texto='mi reloj va fatal', reloj=-3 * 86400)
        expect(chat.locator('.msg').last).to_contain_text('mi reloj va fatal', timeout=T)
        # 6. Sin tu repetidor en la agenda no se usa el de otro: ahí se le mandaría la contraseña.
        assert pg.evaluate("rakFindPubkey(2,'MI-REPETIDOR').then(c=>c.name)") == 'MI-REPETIDOR'
        llega(agenda=0)
        assert 'no está en la agenda' in pg.evaluate("rakFindPubkey(2,'MI-REPETIDOR').then(c=>'usa '+c.name,e=>e.message)")
        # 7. Los botones del mapa enseñan lo suyo.
        pg.evaluate("showTab('equipos'); document.querySelector('.devTab[data-dev=mapa]').click()")
        pg.evaluate("scanNeighbors(2)")
        for boton, panel in (('#btn-alcance', '#alcancePanel'),):
            pg.evaluate("s=>document.querySelector(s).click()", boton)
            assert pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect(); return r.width>200&&r.height>60}", panel), panel + ' no se ve'
        n = pg.evaluate("[layerNeighbors.getLayers().filter(l=>l.getLatLng).length, nodosUnidos(WIOS).filter(c=>c.dist!=null&&c.dist<=1200).length]")
        assert n[0] <= n[1], n
        # 8. Escribirle desde el mapa.
        pg.evaluate("zonaSel=''; renderAllNeighbors(); marcadorVecino.get('33'.repeat(32)).openPopup()")
        pg.locator('.escribirle').evaluate('b=>b.click()')
        expect(pg.locator('#chatTitulo')).to_have_text('Ana Costa')
        # Entrar en un nodo y editarlo: se guarda en la Raspberry y se ve en el chat, en la lista y en el mapa.
        ANA = '33' * 32
        pg.evaluate("document.querySelector('#btn-neighbors-list').click()")
        pg.click('.nodo[data-pk="%s"]' % ANA)
        expect(pg.locator('#fnT')).to_have_text('Ana Costa')
        pg.fill('#fnApodo', 'Ana la del puerto')
        pg.press('#fnApodo', 'Enter')
        expect(pg.locator('#fnEstado')).to_have_text('Guardado.', timeout=T)
        pg.click('#fnFav')
        expect(pg.locator('#fnFav')).to_have_attribute('aria-pressed', 'true')
        pg.fill('#fnNota', 'Antena en el tejado')
        pg.click('#fnX')                        # cerrar con la nota a medias también la guarda
        expect(pg.locator('.nodo[data-pk="%s"]' % ANA)).to_contain_text('Antena en el tejado', timeout=T)
        assert json.loads(pide('GET', '/api/ble/fichas')[1])['fichas'] == {ANA: {'apodo': 'Ana la del puerto', 'nota': 'Antena en el tejado', 'fav': True}}
        assert pg.evaluate("document.querySelector('#nodosLista .nodo[data-pk]').dataset.pk") == ANA, 'el favorito va primero'
        pg.fill('#nlFilter', 'tejado')
        expect(pg.locator('.nodo[data-pk]')).to_have_count(1)
        pg.fill('#nlFilter', '')
        # Ocultarlo lo quita del mapa y de la lista; sigue en «Ocultos».
        pg.click('.nodo[data-pk="%s"]' % ANA)
        pg.check('#fnOculto')
        expect(pg.locator('#fnEstado')).to_have_text('Guardado.', timeout=T)
        pg.click('#fnX')
        assert not pg.evaluate("marcadorVecino.has('%s')" % ANA)
        expect(pg.locator('.nodo[data-pk="%s"]' % ANA)).to_have_count(0)
        pg.click('[data-ver=ocultos]')
        pg.click('.nodo[data-pk="%s"]' % ANA)
        pg.uncheck('#fnOculto')
        expect(pg.locator('#fnEstado')).to_have_text('Guardado.', timeout=T)
        # Administrar el repetidor de otro: se dice a quién va la contraseña, y se puede volver al tuyo.
        pg.click('#fnX')
        pg.click('[data-ver=repetidores]')
        pg.click('.nodo:has-text("RPT-3")')
        pg.click('#fnAdm')
        expect(pg.locator('#g-admin-quien')).to_have_text('RPT-3')
        assert pg.evaluate("buscaAdmin(2).then(c=>c.name)") == 'RPT-3'
        pg.click('#g-admin-mio')
        expect(pg.locator('#g-admin-quien')).not_to_have_text('RPT-3')
        pg.evaluate("showTab('chat'); elegirConv('Ana Costa','%s')" % ANA)
        expect(pg.locator('#chatTitulo')).to_have_text('Ana la del puerto')
        # 9. Copia de seguridad: se baja, se pierde todo, se recupera igual, sin avisar de nada y sin duplicar.
        lee = lambda r, k: json.loads(pide('GET', '/api/ble/' + r)[1])[k]
        pide('POST', '/api/ble/chat', json.dumps({'entries': [{'cls': 'in' if k % 3 else 'out', 'who': 'Canal 0' if k % 3 else None, 'text': 'Eva: viejo %d' % k,
             'kind': 'chan0', 'at': 1760000000000 + k * 60000, 'snr': 3.5, 'hops': 2} for k in range(120)]}).encode())
        pide('POST', '/api/ble/history', json.dumps({'samples': [{'at': 1760000000 + k * 900, 'bat_mv': 4000 + k, 'duty_cycle': None} for k in range(900)]}).encode())
        antes, fichas, medidas = lee('chat', 'log'), lee('fichas', 'fichas'), lee('history?limit=20000', 'samples')
        assert len(medidas) >= 900
        assert len(antes) > 120 and fichas, (len(antes), fichas)
        pg.evaluate("showTab('gestion'); gestionIr('datos')")
        with pg.expect_download() as d:
            pg.click('#g-copia')
        copia = d.value.path()
        assert d.value.suggested_filename.startswith('meshcore-copia-')
        expect(pg.locator('#g-copia-t')).to_contain_text('La última desde este navegador')
        pide('POST', '/api/ble/chat/borrar', b'{"todo":true}')
        HISTORICO.unlink()
        for k in fichas:
            pide('PUT', '/api/ble/ficha/' + k, b'{"apodo":"","nota":"","fav":false,"oculto":false}')
        assert not lee('chat', 'log') and not lee('fichas', 'fichas')
        pg.reload(wait_until='domcontentloaded')   # recargar con contactos guardados: un fallo al arrancar dejaba el panel a medias
        pg.evaluate("window._avisos=0; notifyNewMessage=()=>{ window._avisos++; }; showTab('gestion'); gestionIr('datos')")
        for vuelta in ('Recuperado:', 'Ya lo tenías todo'):
            pg.set_input_files('#g-copia-f', copia)
            pg.click('#dlgPSi')
            expect(pg.locator('#g-copia-t')).to_contain_text(vuelta, timeout=T)
            assert lee('chat', 'log') == antes and lee('fichas', 'fichas') == fichas, vuelta
            assert lee('history?limit=20000', 'samples') == medidas, vuelta
        pg.wait_for_timeout(2500)
        assert pg.evaluate("window._avisos") == 0
        pg.set_input_files('#g-copia-f', {'name': 'x.json', 'mimeType': 'application/json', 'buffer': b'{"a":1}'})
        expect(pg.locator('#g-copia-t')).to_contain_text('no es una copia')
        pg.evaluate("showTab('chat'); elegirConv('Ana Costa','%s')" % ANA)
        # 10. Sesión caducada: a la entrada, y lo que escribías espera a la vuelta.
        pg.fill('#chatInput', 'a medio escribir')
        pg.route('**/api/ble/**', lambda r: r.fulfill(status=401, content_type='application/json', body='{"error":"sesion requerida","login":"/login.html"}'))
        pg.wait_for_url('**/login.html', timeout=T)
        pg.unroute('**/api/ble/**')
        pg.goto(URL, wait_until='domcontentloaded')
        expect(pg.locator('#chatInput')).to_have_value('a medio escribir', timeout=T)
        assert pg.evaluate("convActual()") == 'p:Ana Costa'
        # 11. Borrar los contactos se lleva también los oídos por radio, aquí y en la Raspberry.
        pg.evaluate("nodosAire=[{pubkey:'ab'.repeat(32),name:'Oído',advType:1,lat:0,lon:0,hops:1,idx:2,lastAdvert:Date.now()/1000}]; guardaLocal('meshcore-aire',nodosAire); showTab('gestion'); gestionIr('datos')")
        pg.click('#g-vecinos-borrar')
        pg.click('#dlgPSi')
        expect(pg.locator('#g-contactos-n')).to_contain_text('no hay nodos', timeout=T)
        assert pg.evaluate("localStorage.getItem('meshcore-aire')") == '[]' and not lee('vecinos', 'aire')
        assert not errores, errores[:4]
        b.close()
    print('OK a medias')
finally:
    gwp.kill()
