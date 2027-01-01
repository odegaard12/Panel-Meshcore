"""Zonas: cada nodo cae en su región por la posición que anuncia, el filtro «Solo …» deja solo esos pines y se recuerda al recargar.
Uso: python tools/e2e/test_zonas.py"""
import sys, threading, json
from pathlib import Path
from playwright.sync_api import sync_playwright
E = Path(__file__).resolve().parent; sys.path.insert(0, str(E))
from servidor_ejemplo import crear_servidor
srv, port = crear_servidor(0); threading.Thread(target=srv.serve_forever, daemon=True).start()
K=lambda n:'%064x'%n
pts=[('Santiago',42.88,-8.54,'gal'),('Lisboa',38.72,-9.14,'por'),('Porto',41.15,-8.61,'por'),('Moncao',42.07,-8.48,'por'),('Verin',41.94,-7.44,'gal'),
('Madrid',40.4,-3.7,'mad'),('Gijon',43.54,-5.66,'ast'),('Ribadeo',43.53,-7.04,'gal'),('Sevilla',37.39,-5.99,'and'),('Barcelona',41.39,2.17,'cat'),
('Zaragoza',41.65,-0.89,'arg'),('Bilbao',43.26,-2.93,'pva'),('Santander',43.46,-3.8,'can'),('Valencia',39.47,-0.38,'val'),('Tenerife',28.3,-16.5,'cnr'),('sin',0,0,'sin'),('Africa',30,10,'otra')]
contacts=[{'pubkey':K(i),'advType':2,'name':n,'lat':a,'lon':o,'hops':None} for i,(n,a,o,e) in enumerate(pts)]
def cargar(pg, url):
    """Abre la página y espera a que esté lista; si no lo está en 20 s, reintenta (a veces el navegador de pruebas se atasca)."""
    for _ in range(3):
        pg.goto(url, timeout=120000)
        try:
            pg.wait_for_function('() => typeof showTab === "function"', timeout=20000)
            return
        except Exception:
            pass
    raise SystemExit('FALLO: la página no termina de cargar')


with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1300,'height':900})
    pg.add_init_script((E/'datos_ejemplo.js').read_text(encoding='utf-8'))
    pg.add_init_script("localStorage.setItem('meshcore-neighbors-1', JSON.stringify({ts:Date.now(),contacts:%s}))" % json.dumps(contacts))
    cargar(pg,'http://127.0.0.1:%d/'%port); pg.wait_for_timeout(1200)
    por_defecto=pg.evaluate("zonaSel===zonaDe(REPEATER_POS[0],REPEATER_POS[1])")
    print('por defecto: zona de tu repetidor ->',por_defecto)
    pg.evaluate("localStorage.setItem('meshcore-zona','')"); cargar(pg,'http://127.0.0.1:%d/'%port); pg.wait_for_timeout(800)
    respeta_toda=pg.evaluate("zonaSel===''")
    print('«toda la red» elegida a mano se respeta ->',respeta_toda)
    mal=0
    for n,a,o,e in pts:
        r=pg.evaluate("([a,b])=>zonaDe(a,b)",[a,o])
        if r!=e: mal+=1; print('FALLO',n,r,'esperado',e)
    pg.evaluate("document.getElementById('neighbors-via-select').value='1'; renderAllNeighbors()")
    print('resumen:',pg.evaluate("document.getElementById('zonas-red').textContent"))
    tot=pg.evaluate("layerNeighbors.getLayers().filter(l=>l.getLatLng).length")
    pg.evaluate("(()=>{const s=document.getElementById('zona-filtro'); s.value='gal'; s.dispatchEvent(new Event('change'))})()"); pg.wait_for_timeout(300)
    gal=pg.evaluate("layerNeighbors.getLayers().filter(l=>l.getLatLng).length")
    print('pines todos/solo Galicia:',tot,gal)
    cargar(pg,'http://127.0.0.1:%d/'%port)
    print('recuerda zona:',pg.evaluate("document.getElementById('zona-filtro').value"))
    pg.wait_for_selector('html:not(.cargando)',state='attached')
    tapa=pg.evaluate("(()=>{const a=document.querySelector('#cfgAviso').getBoundingClientRect(),b=document.querySelector('#mapaZonas').getBoundingClientRect();return a.top<b.bottom})()"); print('el aviso tapa los botones ->',tapa)
    botones=pg.inner_text('#mapaZonas'); pg.click('#mapaZonas [data-z=esp]'); pg.wait_for_timeout(300)
    esp=pg.evaluate("layerNeighbors.getLayers().filter(l=>l.getLatLng).length")
    pg.click('#mapaZonas [data-z=""]'); pg.wait_for_timeout(300)
    todos=pg.evaluate("[layerNeighbors.getLayers().filter(l=>l.getLatLng).length, zonaSel, +document.querySelector('#mapaZonas .on span').textContent]")
    print('botones:',botones.split(),'España',esp,'todos',todos)
    pisa=[]
    for w in (861,1024,1300,1920,2560):   # la barra de zonas, entre el zoom y el cuadro de estado
        pg.set_viewport_size({'width':w,'height':900}); pg.wait_for_timeout(400)
        if pg.evaluate("(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),z=r('#mapaZonas'),a=r('.leaflet-control-zoom'),e=r('#statusBar');return z.left<a.right+4||z.right>e.left-4||z.width<200})()"): pisa.append(w)
    for letra in ('','Arial,"Liberation Sans"','Verdana,"DejaVu Sans"'):   # cada móvil trae su letra y unas son más anchas
        if letra: pg.add_style_tag(content='#mapaZonas button{font-family:%s!important}'%letra)
        for w in (320,360,390,414,430):   # en el móvil cabe entera junto al botón de capas, también con cifras de tres números
            pg.set_viewport_size({'width':w,'height':800}); pg.wait_for_timeout(250)
            if pg.evaluate("(()=>{const z=document.querySelector('#mapaZonas'); z.querySelectorAll('span').forEach(s=>{s.textContent='416'}); return z.scrollWidth>z.clientWidth||z.getBoundingClientRect().right>document.querySelector('.leaflet-control-layers').getBoundingClientRect().left})()"): pisa.append((w,letra))
    print('la barra de zonas pisa algo o no cabe en ->',pisa)
    ok=not pisa and not tapa and not mal and gal==3 and esp>gal and todos[0]>esp and todos[1]=='' and todos[2]==todos[0] and tot>gal and por_defecto and respeta_toda
    print('RESULTADO:', 'TODO BIEN' if ok else '1 FALLO')
    b.close()
sys.exit(0 if ok else 1)
