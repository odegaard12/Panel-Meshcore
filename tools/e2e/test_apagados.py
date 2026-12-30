"""Con todos los WIO apagados el panel se entiende: sin inglés, sin direcciones Bluetooth, sin filas vacías."""
import os
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import servidor_ejemplo as S  # noqa: E402

for w in S.ESTADO['wios']:
    w['error'] = w['last_failure'] = 'Device with address AA:BB:CC:DD:EE:0%d was not found.' % w['idx']
srv, puerto = S.crear_servidor(0)
threading.Thread(target=srv.serve_forever, daemon=True).start()
DATOS = (AQUI / 'datos_ejemplo.js').read_text(encoding='utf-8')
fallos = []


def exige(ok, msg):
    if not ok:
        fallos.append(msg)
        print('FALLO', msg)


with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('E2E_CANAL') or None)
    for ancho, alto in ((1440, 900), (390, 844)):
        pg = b.new_page(viewport={'width': ancho, 'height': alto})
        errores = []
        pg.on('pageerror', lambda e: errores.append(str(e)))
        pg.add_init_script(DATOS)
        for intento in range(3):
            try:
                pg.goto('http://127.0.0.1:%d/' % puerto, wait_until='domcontentloaded', timeout=20000)
                break
            except Exception:
                if intento == 2:
                    raise
        pg.locator('#status-w1', has_text='apagado').wait_for(state='attached', timeout=20000)
        pg.wait_for_timeout(2500)
        pg.evaluate("showTab('equipos'); document.querySelector('.devTab[data-dev=w1]').click()")
        t = pg.inner_text('#devpanel-w1')
        exige('apagado o fuera de alcance' in t, '%d: el WIO no dice por qué no conecta: %r' % (ancho, t))
        exige(not pg.is_visible('#devpanel-w1 .metrics'), '%d: tabla del WIO llena de rayas' % ancho)
        exige('Se busca solo' in t and 'Leer los mensajes' in t, '%d: la ficha del WIO apagado no dice qué hacer' % ancho)
        pg.evaluate("showTab('gestion'); gestionIr('equipos')")
        pg.wait_for_timeout(1800)
        t = pg.inner_text('#tab-gestion')
        for malo in ('was not found', 'AA:BB:CC:DD:EE:01', 'al conectar', 'Copia de la clave'):
            exige(malo not in t, '%d: en Gestión sale %r' % (ancho, malo))
        pg.evaluate("gestionIr('repetidor')")
        exige('no hay ningún WIO conectado' in pg.inner_text('#g-sesion-estado'), '%d: no avisa de que no se puede abrir sesión' % ancho)
        pg.evaluate("gestionIr('acceso')")
        pg.wait_for_timeout(500)
        exige('Intento fallido' in pg.inner_text('#g-accesos') and '198.51.100.7' in pg.inner_text('#g-accesos'), '%d: faltan los últimos accesos' % ancho)
        # El título de cada sección no queda debajo del menú.
        for tab in ('gestion', 'stats', 'nodos'):
            pg.evaluate("showTab('%s')" % tab)
            pg.wait_for_timeout(300)
            y = pg.evaluate("[document.querySelector('#tab-%s .statsTitle').getBoundingClientRect().top, document.querySelector('nav.tabs').getBoundingClientRect().bottom]" % tab)
            exige(y[0] >= y[1], '%d: el título de %s queda a la altura del menú %s' % (ancho, tab, y))
        # Sin ningún puente Bluetooth la culpa no es del WIO.
        S.ESTADO.update(relay=False, ultimo_puente={'nombre': 'PC', 'hasta': time.time() - 7200})
        pg.evaluate("showTab('equipos'); document.querySelector('.devTab[data-dev=w1]').click()")
        for _ in range(60):
            if 'ningún puente Bluetooth' in pg.inner_text('#devpanel-w1'):
                break
            pg.wait_for_timeout(250)
        exige('ningún puente Bluetooth' in pg.inner_text('#devpanel-w1'), '%d: no dice que falta el puente' % ancho)
        exige('No se puede enviar' in pg.evaluate("updateListening(),document.querySelector('#chatNote').textContent"), '%d: el chat no dice que falta el puente' % ancho)
        pg.wait_for_timeout(1500)   # el resumen cambia a la vez que la ficha, no a los 10 s
        t = pg.text_content('#status-relay')
        exige('PC se fue hace 2 h' in t, '%d: no dice desde cuándo falta el puente: %r' % (ancho, t))
        t = pg.evaluate("updateListening(),document.querySelector('#chatNote').textContent")
        exige('el puente (PC) se desconectó hace 2 h' in t, '%d: el chat no dice quién falta ni desde cuándo: %r' % (ancho, t))
        exige('tiene otra IP' in pg.inner_text('#devpanel-w1'), '%d: no dice qué mirar si falta el puente' % ancho)
        pg.evaluate("showTab('gestion'); gestionIr('equipos')")
        pg.wait_for_timeout(1800)
        t = pg.text_content('#g-relay-txt')
        exige('PC se fue hace 2 h' in t and 'tiene otra IP' in t, '%d: Gestión no explica la falta de puente: %r' % (ancho, t))
        exige(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), '%d: el aviso desborda' % ancho)
        if os.environ.get('E2E_FOTOS'):
            pg.screenshot(path=os.environ['E2E_FOTOS'] + '/puente-g-%d.png' % ancho)
            pg.evaluate("showTab('equipos'); document.querySelector('.devTab[data-dev=w1]').click()")
            pg.wait_for_timeout(600)
            pg.screenshot(path=os.environ['E2E_FOTOS'] + '/puente-w-%d.png' % ancho)
        # La Raspberry deja de contestar: se dice en todas las pestañas, sin echar la culpa al WIO, y se quita solo.
        pg.route('**/api/**', lambda r: r.abort())
        pg.locator('#sinRed', has_text='Sin conexión con la Raspberry').wait_for(state='visible', timeout=25000)
        for tab in ('equipos', 'chat', 'nodos', 'stats', 'gestion'):
            pg.evaluate("showTab('%s')" % tab)
            exige(pg.is_visible('#sinRed'), '%d: en %s no dice que falta la Raspberry' % (ancho, tab))
        exige('A tus WIO no les pasa nada' in pg.text_content('#chatNote'), '%d: el chat culpa al WIO' % ancho)
        pg.evaluate("gestionIr('repetidor')")
        exige('La Raspberry no contesta' in pg.text_content('#g-sesion-estado'), '%d: Gestión culpa al WIO' % ancho)
        pg.locator('#status-w1', has_text='no se sabe').wait_for(state='attached', timeout=15000)
        exige(pg.evaluate("document.querySelector('#sinRed').offsetWidth >= innerWidth - 20"), '%d: la franja no cruza la pantalla' % ancho)
        pg.unroute('**/api/**')
        pg.locator('#sinRed').wait_for(state='hidden', timeout=15000)
        S.ESTADO['relay'] = True
        exige(not errores, '%d: errores de JavaScript %s' % (ancho, errores))
        pg.close()
    b.close()
if fallos:
    sys.exit(1)
print('OK con los WIO apagados')
