"""Chat con mensajes difíciles (palabra enorme, URL larguísima, emojis, HTML inyectado, saltos de línea):
no desborda en móvil ni en escritorio, no crea elementos del atacante y respeta los saltos de línea.
Uso: python tools/e2e/test_chat_raro.py"""
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

E = Path(__file__).resolve().parent
sys.path.insert(0, str(E))
from servidor_ejemplo import crear_servidor  # noqa: E402

srv, puerto = crear_servidor(0)
threading.Thread(target=srv.serve_forever, daemon=True).start()
MENSAJES = ['A' * 180, 'https://www.example.com/' + 'x' * 150, '🇵🇹🍍👍😃 Boa noite desde Santarém 🌟🏴‍☠️',
            '<b>negrita</b><img src=x onerror=alert(1)>', 'línea1\nlínea2\n\n\nlínea5']
QUIEN = ['Un_nombre_de_usuario_larguísimo_sin_espacios_C8/M_🍍', 'Fader C8', '🇵🇹 Dack-PT C8', 'x', 'CT1EYQ C8']
fallos = []


def ok(cond, txt):
    print(('OK    ' if cond else 'FALLO ') + txt)
    if not cond:
        fallos.append(txt)


with sync_playwright() as p:
    b = p.chromium.launch()
    for nombre, vp, tactil in (('móvil', {'width': 390, 'height': 844}, True), ('escritorio', {'width': 1300, 'height': 900}, False)):
        ctx = b.new_context(viewport=vp, has_touch=tactil, is_mobile=tactil)
        pg = ctx.new_page()
        alertas = []
        pg.on('dialog', lambda d: (alertas.append(d.message), d.dismiss()))
        pg.add_init_script((E / 'datos_ejemplo.js').read_text(encoding='utf-8'))
        pg.goto('http://127.0.0.1:%d/' % puerto, timeout=120000)
        pg.wait_for_function('() => typeof showTab === "function"', timeout=60000)
        pg.wait_for_timeout(1000)
        pg.evaluate("showTab('chat')")
        for q, t in zip(QUIEN, MENSAJES):
            pg.evaluate("([q,t])=>chatAdd('in',q,t,'14/12/2026, 15:07 · SNR 11 dB',false,null,'chan0',Date.now(),{rxat:Date.now()})", [q, t])
        pg.wait_for_timeout(400)
        r = pg.evaluate("""()=>{const box=document.querySelector('#chatBox'), bw=box.getBoundingClientRect();
          const fuera=[...box.querySelectorAll('.msg')].filter(m=>{const r=m.getBoundingClientRect(); return r.right>bw.right+1||r.left<bw.left-1}).length;
          const lin=[...box.querySelectorAll('.msg .body')].find(x=>x.textContent.includes('línea5'));
          return {fuera, imgs:box.querySelectorAll('img').length, pagina:document.documentElement.scrollWidth, vw:document.documentElement.clientWidth, altoLineas:lin?lin.getBoundingClientRect().height:0}}""")
        ok(r['fuera'] == 0, '%s: ningún mensaje se sale del chat' % nombre)
        ok(r['pagina'] == r['vw'], '%s: la página no se desliza en horizontal' % nombre)
        ok(r['imgs'] == 0 and not alertas, '%s: el HTML inyectado no crea elementos ni ejecuta código' % nombre)
        ok(r['altoLineas'] > 60, '%s: los saltos de línea se respetan' % nombre)
        pg.evaluate("showTab('stats')")
        pg.wait_for_timeout(900)
        ok(pg.evaluate("[...document.querySelectorAll('#tab-stats svg')].every(svg => {const sb = svg.getBoundingClientRect();"
                       " return [...svg.querySelectorAll('rect[rx=\"7.5\"]')].every(r => {const b = r.getBoundingClientRect(); return b.left >= sb.left - 1 && b.right <= sb.right + 1})})"),
           '%s: las etiquetas de umbral de las gráficas no se salen del gráfico' % nombre)
        ctx.close()
    b.close()
print('RESULTADO:', 'TODO BIEN' if not fallos else '%d FALLOS' % len(fallos))
sys.exit(1 if fallos else 0)
