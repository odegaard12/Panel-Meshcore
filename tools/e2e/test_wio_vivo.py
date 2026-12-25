"""Con un WIO conectado y dos navegadores abiertos: los mensajes salen en los dos, los envíos y el
acuse también, lo borrado no vuelve, y nada da errores. Usa el gateway de verdad (wio_simulado.py)."""
import re
import json
import os
import socket
import subprocess
import sys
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
gwp = subprocess.Popen([str(venv) if venv.exists() else sys.executable, str(AQUI / 'wio_simulado.py'), str(PG)], stdout=subprocess.PIPE, text=True)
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


try:
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('E2E_CANAL') or None)
        pc = abre(b, {'width': 1440, 'height': 900})
        movil = abre(b, {'width': 390, 'height': 844})
        T, FOTOS = 25000, os.environ.get('E2E_FOTOS')
        assert llega(canal=0, texto='Ana Costa: hola a los dos')['reloj'] > 1.7e9 and True
        for pg in (pc, movil):
            expect(pg.locator('#chatBox')).to_contain_text('hola a los dos', timeout=T)
            expect(pg.locator('#chatBox .body', has_text='hola a los dos')).to_have_count(1)
        expect(movil.locator('#chatBadge')).to_have_text('1')
        for i, (q, tx, snr, sal) in enumerate((('Ana Costa', 'a ver si llega desde la playa', 7.5, 1), ('Base Sur', '@[Ana Costa] te oigo directo', 12, 0),
                                               ('Mario', 'yo muy justo, ¿qué antena usas?', -4.25, 3), ('Base Sur', 'una omni de 3 dBi en la ventana', 11, 0))):
            llega(canal=0, texto='%s: %s' % (q, tx), snr=snr, saltos=sal)
        llega(canal=1, texto='Mario: probando el canal nuevo', snr=2)
        expect(pc.locator('#ccLista')).to_contain_text('#prueba', timeout=T)   # el nombre lo da el WIO
        expect(pc.locator('.ccItem[data-canal="1"] em')).to_have_text('1', timeout=T)
        expect(movil.locator('#chatBadge')).to_have_text('6', timeout=T)
        # Privado: se busca el contacto, sale, se confirma, y el otro navegador también lo ve.
        pc.evaluate("showTab('chat')")
        pc.fill('#ccBuscar', 'ana')
        pc.click('.ccItem[data-conv="Ana Costa"]')
        pc.locator('#chatSend:not([disabled])').wait_for(timeout=T)
        pc.fill('#chatInput', 'te oigo bien')
        pc.click('#chatSend')
        movil.evaluate("showTab('chat')")
        expect(movil.locator('#chatNuevos')).to_contain_text('5 mensajes nuevos')
        if FOTOS:
            movil.wait_for_timeout(700)
            movil.screenshot(path=FOTOS + '/chat_movil_canal.png')
        movil.click('.ccItem[data-conv="Ana Costa"]', timeout=T)
        for pg in (pc, movil):
            expect(pg.locator('#chatTitulo')).to_have_text('Ana Costa')
            expect(pg.locator('#chatBox .acuse')).to_have_text('✓ entregado en 1,2 s', timeout=T)
            expect(pg.locator('#chatBox .body', has_text='te oigo bien')).to_have_count(1)
        expect(pc.locator('#chatCount')).to_have_text(re.compile(r'^0/1\d\d$'))
        expect(pc.locator('#chatDownload')).to_be_enabled()
        llega(texto='yo a ti también')
        expect(movil.locator('#chatBox .msg.priv.in')).to_contain_text('yo a ti también', timeout=T)
        if FOTOS:
            pc.wait_for_timeout(400)
            pc.screenshot(path=FOTOS + '/chat_pc_privado.png')
            movil.click('.ccNuevo')
            movil.screenshot(path=FOTOS + '/chat_movil_contactos.png')
            movil.click('.ccNuevo')
        # Buscar en la conversación (sin tildes), y exportarla.
        pc.click('.ccItem[data-canal="0"]')
        expect(pc.locator('#chatNuevos')).to_have_count(0)   # ya lo vio al abrir el chat
        if FOTOS:
            pc.hover('#chatBox .msg.in >> nth=2')
            pc.wait_for_timeout(500)
            pc.screenshot(path=FOTOS + '/chat_pc_canal.png')
        pc.click('#chatBuscarB')
        pc.fill('#chatBuscarT', 'que antena')
        expect(pc.locator('#chatBox .msg.in')).to_have_count(1)
        expect(pc.locator('#chatBox mark')).to_have_text('qué antena')
        if FOTOS:
            pc.wait_for_timeout(400)
            pc.screenshot(path=FOTOS + '/chat_pc_busca.png')
        pc.click('#chatBuscarB')
        pc.click('#chatDownload')
        pc.check('#dlgExportar [value=csv]')
        if FOTOS:
            pc.screenshot(path=FOTOS + '/chat_pc_exporta.png')
        with pc.expect_download() as d:
            pc.click('#expSi')
        csv = Path(d.value.path()).read_text(encoding='utf-8-sig')
        d.value.delete()
        assert d.value.suggested_filename.startswith('meshcore-public-') and csv.count('\n') == 5 and '"-4,25"' in csv, (d.value.suggested_filename, csv)
        # Se borra el canal en el PC: desaparece del móvil, no vuelve al recargar y el privado sigue.
        movil.click('.ccItem[data-canal="0"]')
        expect(movil.locator('#chatBox')).to_contain_text('hola a los dos')
        pc.click('#chatClear')
        pc.click('#dlgSi')
        for pg in (pc, movil):
            expect(pg.locator('#chatBox')).not_to_contain_text('hola a los dos', timeout=T)
        movil.reload(wait_until='domcontentloaded')
        movil.click('.ccItem[data-conv="Ana Costa"]', timeout=T)
        expect(movil.locator('#chatBox')).to_contain_text('te oigo bien', timeout=T)
        assert 'hola a los dos' not in pide('GET', '/api/ble/chat')[1].decode()
        # Agenda llena (14 de 14): se avisa y se arregla con un botón.
        pc.evaluate("showTab('gestion')")
        pc.click('#gestionTabs button[data-sub="equipos"]')
        expect(pc.locator('#g-w2-agenda')).to_contain_text('Está llena', timeout=T)
        pc.click('#g-w2-agenda-b')
        expect(pc.locator('#g-w2-agenda')).to_contain_text('Al llenarse, el nuevo ocupa', timeout=T)
        assert llega(canal=1, texto='x: y')['auto'][0] & 1
        # Un aviso largo en el móvil es una tira ancha arriba, no un óvalo sobre el botón de enviar.
        movil.evaluate("showTab('chat'); avisoMapa('WIO2 no coincide con lo esperado: '+'texto largo '.repeat(9))")
        r = movil.evaluate("(()=>{const h=document.querySelector('#mapHint').getBoundingClientRect(), c=document.querySelector('.chatComposer').getBoundingClientRect(); return [h.width, h.bottom<c.top]})()")
        assert r[0] > 300 and r[1], r
        for tab in ('equipos', 'chat', 'stats', 'gestion', 'nodos'):
            for n, pg in (('pc', pc), ('movil', movil)):
                pg.evaluate("t=>showTab(t)", tab)
                pg.wait_for_timeout(700)
                an = pg.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
                assert an[0] <= an[1], '%s: %s se desborda %s' % (n, tab, an)
                if FOTOS:
                    pg.screenshot(path='%s/vivo_%s_%s.png' % (FOTOS, n, tab))
        assert not errores, errores[:4]
        pc.context.close()
        movil.context.close()
        b.close()
    print('OK WIO conectado, dos navegadores')
finally:
    gwp.kill()
