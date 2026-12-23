"""Saca de la demostración las fotos de la portada (web/img), que son también las del README: todo inventado.

Uso: python tools/e2e/capturas.py [trozos]     (necesita Pillow; E2E_CANAL=chrome para usar el Chrome instalado)
"""
import functools
import io
import os
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
SALIDA = RAIZ / 'web' / 'img'


class Callado(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


# nombre, qué hacer antes de la foto, espera (ms), trozo que se fotografía (None = pantalla entera)
PANTALLAS = [
    ('panel', "showTab('equipos'); fitMapToEverything()", 3000, None),
    ('chat', "showTab('chat'); elegirConv('Ana')", 1200, None),
    ('nodos', "showTab('nodos')", 800, None),
    ('analitica', "showTab('stats'); statsIr('resumen'); statsRedibuja()", 2500, None),
    ('gestion', "showTab('gestion'); gestionIr('equipos')", 900, None),
]
TROZOS = [
    ('enlace', "showTab('equipos'); abrirEnlace(nodosUnidos(WIOS).find(n=>n.name==='RPT-COLLADO'))", 1200, '#dlgEnlace'),
    ('ficha', "showTab('nodos'); document.querySelector('#dlgEnlace').close(); abrirFicha(nodosUnidos(WIOS).find(n=>n.name==='Ana').pubkey)", 900, '#dlgNodo'),
]


def guarda(png, nombre):
    Image.open(io.BytesIO(png)).convert('RGB').save(SALIDA / (nombre + '.webp'), quality=84, method=6)
    print('hecha', nombre)


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    demo = tempfile.mkdtemp()
    subprocess.run([sys.executable, str(RAIZ / 'demo' / 'generar.py'), demo], check=True)
    srv = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Callado, directory=demo))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('E2E_CANAL') or None)
        juegos = (('', dict(viewport={'width': 1440, 'height': 900}), PANTALLAS),
                                     ('m-', dict(viewport={'width': 390, 'height': 780}, is_mobile=True, has_touch=True, device_scale_factor=2), PANTALLAS + TROZOS),
                                     ('', dict(viewport={'width': 760, 'height': 900}, device_scale_factor=2), TROZOS))
        for pre, opciones, lista in juegos[2 if 'trozos' in sys.argv else 0:]:
            pg = b.new_context(locale='es-ES', **opciones).new_page()
            pg.goto('http://127.0.0.1:%d/' % srv.server_address[1], wait_until='domcontentloaded')
            pg.wait_for_timeout(3500)
            pg.add_style_tag(content='#demoAviso{display:none!important}')
            for nombre, accion, espera, trozo in lista:
                pg.evaluate(accion)
                pg.wait_for_timeout(espera)
                guarda(pg.locator(trozo).screenshot() if trozo else pg.screenshot(), pre + nombre)
        sys.stdout.flush()
        os._exit(0)


if __name__ == '__main__':
    main()
