"""Letras: cada teléfono trae la suya y unas son más anchas. Ningún texto se corta ni se sale de la pantalla con tres de ellas.
Uso: python tools/e2e/test_letras.py"""
import sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
E = Path(__file__).resolve().parent; sys.path.insert(0, str(E))
from servidor_ejemplo import crear_servidor
srv, port = crear_servidor(0); threading.Thread(target=srv.serve_forever, daemon=True).start()
# Se cortan a propósito: el nombre largo de un nodo y la vista previa del último mensaje.
MIRA = '''()=>{
  const out=[], ancho=innerWidth, ve=e=>{const r=e.getBoundingClientRect(); return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=='hidden'};
  if(document.scrollingElement.scrollWidth>ancho+1) out.push('la página se desplaza de lado');
  for(const raiz of [document.querySelector('nav.tabs'), document.querySelector('.tabview.on')]) for(const e of raiz.querySelectorAll('*')){
    if(e.closest('svg,.leaflet-pane,select,.nMarca span,#chatContacts')||!ve(e)||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue;
    const c=getComputedStyle(e), que=(e.id||e.className||e.tagName)+' «'+e.textContent.trim().slice(0,40)+'»';
    if(e.scrollWidth>e.clientWidth+1&&c.display!=='inline'&&/hidden|clip/.test(c.overflowX)) out.push('se corta '+que);
    let desliza=false; for(let p=e;p&&p!==document.body;p=p.parentElement) if(/auto|scroll/.test(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth) desliza=true;
    const r=document.createRange(); r.selectNodeContents(e); const t=r.getBoundingClientRect();
    if(!desliza&&t.width&&(t.right>ancho+1||t.left<-1)) out.push('se sale '+que);
  }
  for(const i of document.querySelectorAll('.nMarca i')) if(ve(i)&&i.getBoundingClientRect().right>i.parentNode.getBoundingClientRect().right+1) out.push('marca tapada en «'+i.parentNode.textContent+'»');
  return [...new Set(out)] }'''
mal = []
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 800})
    pg.add_init_script((E/'datos_ejemplo.js').read_text(encoding='utf-8'))
    pg.goto('http://127.0.0.1:%d/' % port, timeout=120000); pg.wait_for_selector('html:not(.cargando)', state='attached', timeout=60000); pg.wait_for_timeout(800)
    # un nodo nuevo con el nombre más largo que deja poner MeshCore (31 letras)
    pg.evaluate("()=>{const n=nodosUnidos(WIOS)[0]; n.name='REPETIDOR.DE.NOMBRE.LARGUISIMO1'; nodosNuevos[n.pubkey.slice(0,12)]=Date.now()/1000; window.nodosUnidos=(f=>(...a)=>f(...a).map(x=>x.pubkey===n.pubkey?{...x,name:n.name}:x))(nodosUnidos)}")
    for letra in ('', 'Arial,"Liberation Sans"', 'Verdana,"DejaVu Sans"'):
        if letra: pg.evaluate("f=>document.documentElement.style.setProperty('--sans',f)", letra)
        for tab in ('equipos', 'chat', 'nodos', 'stats', 'gestion', 'dudas'):
            pg.evaluate('t=>showTab(t)', tab); pg.wait_for_timeout(200)
            if tab == 'nodos' and not letra: print('marcas «nuevo» a la vista ->', pg.locator('.nMarca .nlMine').count())
            for sub in pg.evaluate("t=>[...document.querySelectorAll('#tab-'+t+' button[data-sub]')].map(b=>b.dataset.sub)", tab) or ['']:
                if sub: pg.evaluate("([t,s])=>document.querySelector('#tab-'+t+' button[data-sub=\"'+s+'\"]').click()", [tab, sub]); pg.wait_for_timeout(150)
                mal += [(letra or 'sistema', tab, sub, x) for x in pg.evaluate(MIRA)]
    b.close()
for m in mal: print('FALLO', *m)
print('RESULTADO:', '%d FALLOS' % len(mal) if mal else 'TODO BIEN')
sys.exit(1 if mal else 0)
