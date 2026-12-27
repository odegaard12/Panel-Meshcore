"""Prepara la demostración: el panel tal cual, con rutas relativas y demo.js en vez de config.js.

Uso: python demo/generar.py CARPETA        (después vale cualquier servidor de ficheros)
"""
import shutil
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
JS = ['panel-cabecera.js', 'panel-equipos.js', 'meshcore-ble-guard.js', 'panel-principal.js', 'meshcore-ble-gateway.js']
# connect-src 'none': aunque algo se escapara de demo.js, el navegador no deja conectar con nada.
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; "
       "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.tile.opentopomap.org https://server.arcgisonline.com; "
       "connect-src 'none'; base-uri 'self'; object-src 'none'; form-action 'none'")


def cambia(t, de, a, veces=1):
    if t.count(de) != veces:
        sys.exit(f'generar.py: esperaba {veces} de «{de}» y hay {t.count(de)}: el panel ha cambiado')
    return t.replace(de, a)


def main(destino):
    destino.mkdir(parents=True, exist_ok=True)
    h = (RAIZ / 'dashboard.html').read_text(encoding='utf-8')
    for f in JS:
        h = cambia(h, f'src="/{f}"', f'src="{f}"')
    h = cambia(h, '"/leaflet/', '"leaflet/', 2)
    h = cambia(h, '<link rel="manifest" href="/manifest.webmanifest">\n', '')
    h = cambia(h, 'href="/apple-touch-icon.png"', 'href="apple-touch-icon.png"')
    h = cambia(h, '<script src="config.js"></script>', '<script src="demo.js"></script>')
    h = cambia(h, '</head>', '<link rel="stylesheet" href="demo.css">\n</head>')
    h = cambia(h, '<script src="panel-cabecera.js"></script>',
               f'<meta http-equiv="Content-Security-Policy" content="{CSP}">\n<meta name="robots" content="noindex">\n<script src="panel-cabecera.js"></script>')
    (destino / 'index.html').write_text(h, encoding='utf-8')
    for f in JS:
        t = (RAIZ / 'bridge' / f).read_text(encoding='utf-8')
        if f == 'panel-principal.js':
            t = cambia(t, "location.href='/login.html'", 'location.reload()')
            t = cambia(t, "if('serviceWorker' in navigator && ", 'if(false && ')
        (destino / f).write_text(t, encoding='utf-8')
    for f in ('demo.js', 'demo.css'):
        shutil.copy(RAIZ / 'demo' / f, destino)
    shutil.copy(RAIZ / 'pwa' / 'apple-touch-icon.png', destino)
    shutil.copytree(RAIZ / 'vendor' / 'leaflet', destino / 'leaflet', dirs_exist_ok=True)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
