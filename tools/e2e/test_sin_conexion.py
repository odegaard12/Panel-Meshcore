"""Si la Raspberry no contesta sale la página propia y, cuando vuelve, el panel se abre solo."""
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

SW = (Path(__file__).resolve().parents[2] / 'pwa' / 'sw.js').read_bytes()
FOTOS = os.environ.get('E2E_FOTOS')
caida = False


class Pi(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        if caida == 502:                 # el túnel contesta por ella con su página de error
            self.send_response(502)
            self.send_header('Content-Length', '3')
            self.end_headers()
            return self.wfile.write(b'502')
        if caida:                        # como una Pi apagada: corta sin contestar
            self.close_connection = True
            return self.connection.close()
        js = self.path == '/sw.js'
        cuerpo = SW if js else b"<title>panel</title><script>navigator.serviceWorker.register('/sw.js')</script>"
        self.send_response(200)
        self.send_header('Content-Type', 'text/javascript' if js else 'text/html')
        self.send_header('Content-Length', str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)


srv = ThreadingHTTPServer(('127.0.0.1', 0), Pi)
srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_address[1]}/'
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('E2E_CANAL') or None)
    for nombre, tam, tema in (('pc', (1366, 768), 'light'), ('movil', (390, 844), 'dark')):
        caida = False
        pg = b.new_context(viewport={'width': tam[0], 'height': tam[1]}, color_scheme=tema).new_page()
        pg.goto(url)
        pg.wait_for_function('navigator.serviceWorker.controller', timeout=30000)
        caida = True
        pg.goto(url)
        assert pg.inner_text('h1') == 'El panel no contesta', pg.content()[:200]
        assert pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, nombre
        if FOTOS:
            pg.screenshot(path=os.path.join(FOTOS, f'sin-conexion-{nombre}.png'))
        caida = False                    # vuelve la Pi: nadie toca nada
        pg.wait_for_function("document.title === 'panel'", timeout=30000)
        caida = 502
        pg.goto(url)
        assert pg.inner_text('h1') == 'El panel no contesta', pg.content()[:200]
        caida = False
        pg.wait_for_function("document.title === 'panel'", timeout=30000)
    b.close()
print('OK sin conexión: página propia y vuelta sola')
sys.exit(0)
