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

PISAN = """() => {
    const caja = e => e.getBoundingClientRect(), pines = [...document.querySelectorAll('.pin:not(.mini)')], rot = [...document.querySelectorAll('.pinN.on')];
    const toca = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    return rot.filter(r => pines.some(p => p !== r.parentElement && toca(caja(r), caja(p))) || rot.some(o => o !== r && toca(caja(r), caja(o)))).map(r => r.textContent);
}"""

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
        # Los nombres del mapa se leen: hay varios y ninguno pisa a otro nombre ni a un nodo.
        espera("document.querySelectorAll('.pinN.on').length>=5")
        for _ in range(30):   # se colocan al acabar de moverse el mapa
            pg.wait_for_timeout(200)
            pisan = pg.evaluate(PISAN)
            if not pisan:
                break
        assert not pisan, f'{nombre}: nombres del mapa encima de otra cosa: {pisan}'
        foto('panel')
        # Con teclado, el mapa no obliga a pasar por cada vecino ni por cada línea.
        paradas = pg.evaluate("[...document.querySelectorAll('#map .leaflet-marker-icon,#map path')].filter(e => e.tabIndex >= 0).length")
        assert paradas < 6, f'{nombre}: {paradas} paradas de teclado dentro del mapa'
        assert not pg.evaluate("document.querySelectorAll('#chatBox .msg').length"), 'monta el chat sin haberlo abierto'
        pg.evaluate("showTab('chat')")
        pg.wait_for_timeout(400)
        if nombre == 'pc':
            tapado = pg.evaluate("[document.querySelector('.pin').getBoundingClientRect().right, document.querySelector('.chatcard').getBoundingClientRect().left]")
            assert 0 < tapado[0] < tapado[1], f'el chat tapa tu repetidor en el mapa: {tapado}'
        espera("document.querySelectorAll('#tab-chat .msg').length>=5")
        # Un privado: llega el acuse y contestan.
        pg.evaluate("elegirConv('Ana')")
        pg.fill('#chatInput', 'hola desde la prueba')
        pg.press('#chatInput', 'Enter')
        espera("/entregado en 1,3 s/.test(document.querySelector('#tab-chat').innerText)")
        espera("[...document.querySelectorAll('#tab-chat .msg.in')].length>=3")
        foto('chat')
        # Aparece otra Ana: sin decir cuál no se escribe a ninguna, y cada una tiene su conversación.
        pg.evaluate("() => { const k = 'meshcore-neighbors-2', d = JSON.parse(localStorage.getItem(k)); d.contacts.push({...d.contacts.find(c => c.name === 'Ana'), pubkey: '99887766aabb' + '0'.repeat(52)}); localStorage.setItem(k, JSON.stringify(d)); elegirConv('Ana'); }")
        espera("document.querySelector('#chatInput').disabled&&/Elige cuál/.test(document.querySelector('#chatInput').placeholder)&&/Hay varios/.test(document.querySelector('#chatBox').innerText)")
        antes = pg.evaluate("loadChatLog().filter(e => e.kind === 'priv').length")
        pg.evaluate("elegirConv('Ana', '99887766aabb' + '0'.repeat(52))")
        assert pg.evaluate("document.querySelectorAll('#chatBox .msg').length") == 0, 'enseña lo de la otra Ana'
        assert '(9988)' in pg.inner_text('#ccLista') or nombre == 'movil', pg.inner_text('#ccLista')
        pg.fill('#chatInput', 'hola, la otra')
        pg.press('#chatInput', 'Enter')
        espera("document.querySelectorAll('#chatBox .msg.out').length===1")
        ult = pg.evaluate("loadChatLog().filter(e => e.kind === 'priv' && e.cls === 'out').pop()")
        assert ult['pk'] == '99887766aabb' and ult['a'] == 'Ana', ult
        assert pg.evaluate("loadChatLog().filter(e => e.kind === 'priv').length") >= antes + 1
        # Reenviar uno sin acuse no toca lo que estabas escribiendo; y lo que no cabe por radio se dice antes.
        espera("!document.querySelector('#chatInput').disabled")
        pg.evaluate("chatAdd('out', null, 'nadie lo confirma', '10:00 · a Ana', true, null, 'priv', Date.now() - 600000, {pk: '99887766aabb', a: 'Ana', ack: 'deadbeef'})")
        pg.fill('#chatInput', 'a medio escribir')
        pg.click('#chatBox .reenviar')
        espera("[...document.querySelectorAll('#chatBox .msg.out .body')].filter(x => x.textContent === 'nadie lo confirma').length === 2")
        assert pg.input_value('#chatInput') == 'a medio escribir', pg.input_value('#chatInput')
        pg.evaluate("elegirCanal('0')")
        pg.fill('#chatInput', 'ñ' * 80)
        assert pg.inner_text('#chatCount') == 'sobran 10', pg.inner_text('#chatCount')   # 160 - «WIO-CASA: »
        hueco = pg.evaluate("(() => { const i = document.querySelector('#chatInput'), c = document.querySelector('#chatCount'); return i.getBoundingClientRect().right - parseFloat(getComputedStyle(i).paddingRight) - c.getBoundingClientRect().left; })()")
        assert hueco <= 0, f'{nombre}: el contador pisa lo que escribes ({hueco} px)'
        n = pg.evaluate("loadChatLog().filter(e => e.cls === 'out').length")   # solo los míos: la demo recibe respuestas mientras tanto
        pg.press('#chatInput', 'Enter')
        espera("/No cabe por radio: sobran 10 letras/.test(document.querySelector('#chatBox').innerText)")
        assert pg.evaluate("loadChatLog().filter(e => e.cls === 'out').length") == n and len(pg.input_value('#chatInput')) == 80
        pg.fill('#chatInput', '')
        # Buscar mira todas las conversaciones: lo de aquí, y a un toque lo de las demás.
        pg.click('#chatBuscarB')
        pg.fill('#chatBuscarT', 'sabado')
        espera("/#montaña/.test(document.querySelector('.enOtras')?.innerText||'')")
        pg.click('.enOtras button[data-k=chan1]')
        espera("document.querySelectorAll('#chatBox mark').length>=2")
        assert pg.input_value('#chatBuscarT') == 'sabado' and pg.inner_text('#chatTitulo') == '#montaña'
        foto('busca')
        # Con la búsqueda abierta: lo que entra se encuentra y lo que se borra deja de salir.
        pg.fill('#chatBuscarT', 'prueba')
        pg.click('.enOtras button[data-k=chan2]')
        espera("document.querySelectorAll('#chatBox mark').length>=1")
        pg.evaluate("chatAdd('in','Eva','otra prueba más','',true,null,'chan2')")
        assert pg.evaluate("historial.some(e=>e.text==='otra prueba más')")
        pg.click('#chatClear')
        pg.click('#dlgSi')
        espera("!document.querySelector('#chatBox mark')&&!historial.some(e=>e.kind==='chan2')")
        pg.press('#chatBuscarT', 'Escape')
        assert pg.evaluate("document.querySelector('#chatBuscar').hidden&&!document.querySelector('#chatBox mark')&&historial===null")
        # Por dónde llegó un mensaje: un repetidor por línea, tantos como saltos, y los km solo entre dos seguros.
        pg.evaluate("elegirCanal(0)")
        espera("[...document.querySelectorAll('.msg.in')].some(d=>+d.dataset.hops>1&&d.querySelector('.ruta'))")
        pg.evaluate("[...document.querySelectorAll('.msg.in')].filter(d=>+d.dataset.hops>1&&d.querySelector('.ruta')&&!d.dataset.tarde).pop().querySelector('.ruta').click()")
        espera("document.querySelector('#dlgRuta[open] .rutaSaltos .rutaFin')")
        ru = pg.evaluate("(d => ({n: d.querySelectorAll('.rutaSaltos')[0].querySelectorAll('li:not(.rutaZ):not(.rutaFin)').length, dice: parseInt(d.querySelector('.rutaCuerpo b').textContent), cerrar: d.querySelector('.dlgBt button').getBoundingClientRect().bottom <= innerHeight}))(document.getElementById('dlgRuta'))")
        assert ru['n'] == ru['dice'] > 1 and ru['cerrar'], ru
        km = pg.evaluate('''() => { const r = nodosUnidos(WIOS).filter(c => c.advType === 2 && c.dist != null && nombresDeHash(c.pubkey.slice(0, 4)).length === 1), a = r[0], b = r.find(c => distKm([a.lat, a.lon], [c.lat, c.lon]) > 1);
          const x = c => c.pubkey.slice(0, 4), v = (hs, path) => listaSaltos({hs, path}, 'WIO2').km; return [v(2, x(a) + x(b)) - distKm([a.lat, a.lon], [b.lat, b.lon]), v(2, x(a)), v(1, x(a) + x(b)), v(2, '')] }''')
        assert abs(km[0]) < 1e-6 and km[1:] == [0, 0, 0], km
        pg.click('#dlgRuta button')
        # Los nodos que se oyen por primera vez esta semana, aparte.
        pg.evaluate("showTab('nodos')")
        pg.click('#nodosTabs [data-ver=nuevos]')
        nn = pg.evaluate("[...document.querySelectorAll('#nodosLista .nodo b')].map(b => b.textContent)")
        assert len(nn) == 2 and all('nuevo' in x for x in nn), nn
        pg.evaluate("pintarNodos()")
        assert pg.evaluate("(b => b.left >= 0 && b.right <= innerWidth + 1)(document.querySelector('#nodosTabs .on').getBoundingClientRect())"), f'{nombre}: la pestaña elegida se pierde de vista'
        # Por dónde entra la red: con nombres, no con claves, y con una conclusión.
        pg.evaluate("showTab('stats'); document.querySelector('#tab-stats [role=tab][data-sub=senal]').click()")
        espera("document.querySelectorAll('#porDonde li').length>=4")
        assert 'RPT-ERMITA' in pg.inner_text('#porDonde') and 'sin identificar' not in pg.inner_text('#porDonde')
        assert 'RPT-ERMITA' in pg.inner_text('#porDondePie'), pg.inner_text('#porDondePie')
        pg.evaluate("showTab('nodos')")
        pg.click('#nodosTabs [data-ver=todos]')
        # Uno que se oye pero no está en la agenda: se ve, se cuenta cómo llega y, al añadirlo, ya se le puede escribir.
        pg.fill('#nlFilter', 'irene')
        pg.click('#nodosLista .nodo[data-pk]')
        espera("document.querySelectorAll('#fnOye .fnTira .si').length>=2")
        assert not pg.locator('#fnEsc').count() and 'no está en la agenda' in pg.inner_text('#fnAire')
        assert 'Se ha anunciado' in pg.inner_text('#fnOye') and 'RPT-ERMITA' in pg.inner_text('#fnOye')
        foto('ficha_aire')
        # Agenda llena: propone cambiarlo por el que lleva más sin oírse, nunca por uno marcado. Cancelar no toca nada.
        pg.evaluate('''() => { const de = srv; window.pedido = []; let llena = true;
            fichas[prescindibles(nodosAire.find(n => /irene/i.test(n.name)).idx)[0].pubkey] = { nota: 'no tocar' }; window.sale = prescindibles(nodosAire.find(n => /irene/i.test(n.name)).idx)[0];
            srv = async (r, m, c) => { if (m === 'POST') pedido.push([r.split('/').pop(), c.pubkeys]);
                if (/borrar_contactos/.test(r)) llena = false;
                return /anadir_contacto/.test(r) && llena ? { ok: false, llena: true } : de(r, m, c); }; }''')
        pg.click('#fnPon')
        espera("document.querySelector('#dlgPregunta')?.open")
        assert pg.evaluate("document.querySelector('#dlgPregunta p').textContent.includes(sale.name)"), pg.inner_text('#dlgPregunta')
        foto('agenda_llena')
        pg.click('#dlgPNo')
        espera("!document.querySelector('#fnPon').disabled")
        assert pg.evaluate("pedido.length") == 1
        pg.click('#fnPon')
        espera("document.querySelector('#dlgPregunta').open")
        pg.click('#dlgPSi')
        espera("!!document.querySelector('#fnEsc')&&!document.querySelector('#fnAire')")
        assert pg.evaluate("JSON.stringify(pedido.slice(1)) === JSON.stringify([['anadir_contacto', null], ['borrar_contactos', [sale.pubkey]], ['anadir_contacto', null]])"), pg.evaluate("pedido")
        pg.click('#fnX')
        pg.fill('#nlFilter', '')
        # Hacer sitio: cinco callados, uno con nota y otro sin hora fiable. Dice cuántos son y solo quita los que tocan.
        van = pg.evaluate('''() => { const i = WIOS.find(wioEnlazado), v = loadNeighbors(i), r = v.contacts.filter(c => c.advType === 2 && c.hops !== 0 && !esMio(c.name) && !fichas[c.pubkey]).slice(0, 5);
            r.forEach(c => c.lastAdvert -= 40 * 86400); r[4].lastAdvert = 0; fichas[r[3].pubkey] = { nota: 'no tocar' };
            saveNeighbors(i, v.contacts, v.ts); pedido.length = 0; document.querySelector('#btn-limpiar-lejanos').click(); return r.slice(0, 3).map(c => c.pubkey).sort(); }''')
        espera("document.querySelector('#dlgPregunta').open")
        assert '3 repetidores' in pg.inner_text('#dlgPregunta fieldset label'), pg.inner_text('#dlgPregunta')
        foto('hacer_sitio')
        pg.click('#dlgPSi')
        espera("pedido.length===1")
        assert sorted(pg.evaluate("pedido[0][1]")) == van
        espera("!document.querySelector('#dlgPregunta').open")
        # ayuda donde surge la duda
        pg.evaluate("showTab('stats')")
        pg.click('[data-duda="d-numeros"]')
        assert pg.evaluate("document.body.dataset.tab==='dudas' && document.getElementById('d-numeros').open && document.activeElement.parentElement.id==='d-numeros'"), nombre + ': el enlace no abre su pregunta'
        pg.fill('#dudasFiltro', 'ubicacion casa')
        assert 0 < pg.locator('.dudas details:visible').count() < 6, nombre + ': el buscador de dudas no filtra (o no ignora tildes)'
        pg.fill('#dudasFiltro', 'zzz')
        assert 'Nada' in pg.inner_text('#dudasN'), nombre + ': no dice que no hay resultados'
        pg.fill('#dudasFiltro', '')
        assert pg.locator('.dudas details:visible').count() > 20, nombre + ': al borrar la búsqueda no vuelven todas'
        pg.evaluate("showTab('chat')")
        pg.evaluate("elegirCanal(0)")   # antes quedó abierto un canal vacío
        pg.evaluate("[...document.querySelectorAll('#chatBox .msg.in .dato[title*=\"SNR\"]')].pop().id = 'datoPrueba'")   # ese, aunque llegue otro mensaje
        dato = pg.locator('#datoPrueba')
        alto = pg.evaluate("(() => { const e = document.querySelector('#datoPrueba'); e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(), x = r.left + r.width / 2; return [r.top - 5, r.bottom + 5].every(y => document.elementFromPoint(x, y) === e); })()")
        assert alto, nombre + ': el dato del mensaje es difícil de acertar con el dedo'
        dato.click()
        assert 'Lo clara que' in pg.inner_text('#chatBox .datoQue'), nombre + ': tocar un dato del mensaje no lo explica'
        assert pg.evaluate("document.querySelector('.datoQue').getBoundingClientRect().bottom <= document.querySelector('#chatBox').getBoundingClientRect().bottom + 1"), nombre + ': la explicación queda tapada'
        dato.click()
        assert not pg.locator('#chatBox .datoQue').count(), nombre + ': al volver a tocar no se quita la explicación'
        pg.evaluate("showTab('gestion')")
        espera("document.querySelector('#g-relay-chip').textContent==='● Conectado'")
        if nombre == 'pc':   # la lista de nodos se ordena tocando la cabecera, y se acuerda
            pg.evaluate("showTab('nodos')")
            pg.click('.nCab [data-orden=dist]')
            km = pg.evaluate("[...document.querySelectorAll('.nodo:not(.propio)')].filter(f => !f.querySelector('.nFav')).map(f => parseFloat(f.querySelector('.nKm').textContent.replace(',', '.'))).filter(n => !isNaN(n))")
            assert len(km) > 10 and km == sorted(km), f'no ordena por distancia: {km[:8]}'
            assert pg.evaluate("document.activeElement.dataset.orden==='dist'&&localStorage.getItem('meshcore-nodos-orden')==='\"dist\"'")
            for que in ('[data-orden=dist]', '.nodo[data-pk]'):   # al repintarse sola, no se pierde el sitio
                assert pg.evaluate("q => { const u = document.querySelector('#nodosLista'); u.querySelector(q).focus(); const a = document.activeElement; u._h = ''; pintarNodos(); return document.activeElement !== a && document.activeElement.matches(q); }", que), que
            pg.evaluate("showTab('chat')")
            assert pg.evaluate("() => { const u = document.querySelector('#ccLista'), b = u.querySelectorAll('.ccItem[data-canal]')[1]; b.focus(); u._h = ''; pintarContactos(); return document.activeElement !== b && document.activeElement.dataset.canal === b.dataset.canal; }"), 'el chat pierde el foco'
            pg.evaluate("showTab('nodos')")
            lee = "[...document.querySelectorAll('.nodo:not(.propio)')].filter(f => !f.querySelector('.nFav')).map(f => parseFloat(f.querySelector('.nKm').textContent.replace(',', '.')))"
            pg.click('.nCab [data-orden=dist]')   # otra vez: al revés, y los que no dicen dónde están siguen al final
            km = [k for k in pg.evaluate(lee) if k is not None]
            conocidos = [k for k in km if k == k]
            assert conocidos == sorted(conocidos, reverse=True) and km[:len(conocidos)] == conocidos, km[:8]
            pg.click('.nCab [data-orden=dist]')
            # Filtros: los números de las pestañas y la lista cuentan lo mismo; sin resultados, se quitan de un toque.
            pg.select_option('#nlOido', '1')
            n, texto = pg.evaluate("[document.querySelectorAll('.nodo:not(.propio)').length, document.querySelector('#nodosSub').textContent]")
            assert 0 < n < len(km) and ' nodos con estos filtros' in texto, (n, len(km), texto)
            pg.evaluate("() => { const z = document.querySelector('#nlZona'); z.selectedIndex = z.options.length - 1; z.onchange(); document.querySelector('#nlOido').value = '-30'; document.querySelector('#nlOido').onchange(); }")
            foto('filtros')
            pg.evaluate("document.querySelector('#nlQuitar')?.click() ?? (document.querySelector('#nlOido').value = document.querySelector('#nlZona').value = '', pintarNodos())")
            assert pg.evaluate(lee + '.length') > n and pg.evaluate("!document.querySelector('.nodosBusca .puesto')")   # la red inventada se mueve sola
            assert pg.evaluate("esMio(CFG.wios[2].nombre)&&esMio(REP_NOMBRE)&&!esMio('intruso-'+CFG.wios[2].nombre)&&!esMio('')")
            assert pg.evaluate("document.querySelector('#nodosTabs').scrollWidth-document.querySelector('#nodosTabs').clientWidth") <= 1, 'un grupo de Nodos se corta'
            pg.evaluate("avisoMapa('Prueba')")
            pg.click('nav.tabs [data-tab=stats]')
            assert pg.evaluate("document.querySelector('#mapHint').hidden"), 'el aviso se queda al cambiar de pestaña'
            assert 'Analítica · ' in pg.title(), pg.title()
        # ¿Llega a un repetidor? Con un monte en medio dice qué falta, y subir la antena lo recalcula.
        pg.evaluate("abrirEnlace(nodosUnidos(WIOS).find(n => n.name === 'RPT-LLANO'))")
        espera("/El terreno tapa la señal/.test(document.querySelector('#enVer').textContent)&&/repetidor/.test(document.querySelector('#enSitioTxt').textContent)")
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
    # Teléfono que se gira con la hoja movida: tumbado, el mapa y el panel van al lado, los mensajes se ven y la letra no encoge.
    for corto, largo in ((390, 844), (430, 932)):
        pg = b.new_context(viewport={'width': corto, 'height': largo}, has_touch=True, is_mobile=True).new_page()
        pg.goto(URL, wait_until='domcontentloaded')
        pg.wait_for_selector('html:not(.cargando)', state='attached')
        for pest, hoja in (('equipos', '#tab-equipos .devWrap'), ('chat', '#card-chat')):
            medir = lambda: pg.evaluate("""s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return {
                izq: r.left / innerWidth, alto: r.height / innerHeight, puesto: e.style.height, ancho: innerWidth, lista: document.querySelector('#chatBox').clientHeight,
                esc: getComputedStyle(document.documentElement).getPropertyValue('--esc').trim(), sobra: document.documentElement.scrollWidth - innerWidth } }""", hoja)
            pg.evaluate("t => showTab(t)", pest)
            pg.click(hoja + ' .sheetAsa')
            pg.wait_for_timeout(500)
            de_pie = medir()
            pg.set_viewport_size({'width': corto, 'height': largo - 60})   # la barra del navegador que aparece: la hoja no se mueve de donde se dejó
            pg.wait_for_timeout(400)
            assert abs(medir()['alto'] - de_pie['alto']) < .03, (pest, de_pie, medir())
            pg.set_viewport_size({'width': largo, 'height': corto})
            pg.wait_for_timeout(900)
            t = medir()
            assert .4 < t['izq'] < .5 and t['alto'] > .8 and float(t['esc']) == 1 and t['ancho'] <= 860 and t['sobra'] <= 1, (largo, pest, t)
            assert pest != 'chat' or t['lista'] > 120, t
            pg.set_viewport_size({'width': corto, 'height': largo})
            pg.wait_for_timeout(900)
            v = medir()
            assert v['ancho'] == corto and v['izq'] == 0 and abs(v['alto'] - de_pie['alto']) < .02, (pest, de_pie, v)
        pg.context.close()
    b.close()
print('OK demostración y portada')
