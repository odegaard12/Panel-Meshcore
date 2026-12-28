// Demostración: el panel de verdad con una red INVENTADA. Este fichero hace de Raspberry y de WIO: sustituye
// fetch y contesta desde aquí. No hay servidor, ni radio, ni datos de nadie. Lo coloca generar.py en vez de config.js.
(() => {
  'use strict';
  const REPO = 'https://github.com/odegaard12/Panel-Meshcore';
  let s = 11;
  const az = () => (s = (s * 16807) % 2147483647) / 2147483647;            // siempre la misma red
  const entre = (a, b) => a + az() * (b - a);
  const gauss = (m, d) => m + d * Math.sqrt(-2 * Math.log(az() + 1e-9)) * Math.cos(2 * Math.PI * az());
  const seg = () => Math.floor(Date.now() / 1000), INICIO = seg();
  const espera = ms => new Promise(r => setTimeout(r, ms));

  // ---- la red ----
  const REP = { nombre: 'RPT-ERMITA', lat: 40.52, lon: -3.78 };
  window.PANEL_CONFIG = {
    titulo: 'Mesh<span>Core</span> Panel', subtitulo: 'Demostración', lugar: 'Red inventada', terminalUrl: '', mapaZoom: 10, zonaInicial: '',
    repetidor: { ...REP, antena: 'Omni 868 MHz · 6 dBi', banda: 'EU868' },
    wios: { 1: { nombre: 'WIO-MOCHILA', sitio: 'Mochila', lat: 40.47, lon: -3.69 }, 2: { nombre: 'WIO-CASA', sitio: 'Casa', lat: 40.44, lon: -3.72 } },
    infra: [{ name: 'RPT-CERRO-ALTO', lat: 40.66, lon: -3.92, tipo: 'Repetidor', radio: '869.618 MHz · BW 62.5 · SF7 · CR6', nota: 'Repetidor de referencia de esta red inventada.' }],
    comunidadHtml: '<p>Aquí va el enlace al grupo de tu comunidad. Se escribe en <code>config.js</code>.</p>',
    notasHtml: '<div class="wiki"><h2>Tus notas</h2><p>Lo que quieras apuntar de tu red: cambios de antena, revisiones, quién tiene la llave de la caseta.</p></div>',
  };
  const hex2 = n => (n & 255).toString(16).padStart(2, '0');
  const clave = i => Array.from({ length: 32 }, (_, k) => hex2(k ? i * 37 + k * 91 + (i * k) % 17 : 16 + i * 5)).join('');
  // nombre, latitud, longitud, tipo (1 persona, 2 repetidor, 3 sala), saltos
  const NODOS = [[REP.nombre, REP.lat, REP.lon, 2, 0], ['RPT-CERRO-ALTO', 40.66, -3.92, 2, 1], ['RPT-DEPOSITO', 40.41, -3.55, 2, 1], ['RPT-MIRADOR', 40.33, -3.84, 2, 1],
    ['RPT-PINAR', 40.74, -3.61, 2, 2], ['RPT-ANTENA-SUR', 40.18, -3.68, 2, 2], ['RPT-LA-PRESA', 40.58, -3.34, 2, 2], ['RPT-MOLINO', 40.47, -4.12, 2, 2],
    ['RPT-COLLADO', 40.87, -3.87, 2, 3], ['RPT-VEGA', 40.12, -3.36, 2, 3], ['RPT-LLANO', 39.98, -3.95, 2, 4],
    ['Ana', 40.49, -3.62, 1, 1], ['Bruno', 40.38, -3.71, 1, 2], ['Carmen', 40.62, -3.75, 1, 1], ['Diego', 40.29, -3.58, 1, 3], ['Elena', 40.55, -3.45, 1, 2],
    ['Fermín', 40.43, -3.93, 1, 2], ['Gloria', 40.71, -3.98, 1, 3], ['Hugo móvil', 0, 0, 1, null], ['Sala de avisos', 40.45, -3.66, 3, 1], ['Sala del monte', 40.68, -3.83, 3, 2]]
    .map(([name, lat, lon, advType, hops], i) => ({ pubkey: clave(i), advType, name, lat, lon, hops, lastAdvert: INICIO - Math.floor(entre(120, 9000)) }));
  for (let i = 0; i < 34; i++) {
    const r = az() < .45;
    NODOS.push({ pubkey: clave(i + 21), advType: r ? 2 : 1, name: (r ? 'RPT-' : 'Nodo ') + (100 + i * 7), lat: +entre(39.9, 41).toFixed(3), lon: +entre(-4.4, -3.1).toFixed(3),
      hops: az() < .2 ? null : 1 + Math.floor(az() * 5), lastAdvert: INICIO - Math.floor(entre(600, 5 * 86400)) });
  }
  // Lejos: lo que separan los botones de zona del mapa y del chat.
  [['RPT-PLANALTO', 41.49, -6.27, 2, 6], ['RPT-RIBEIRA', 41.16, -8.52, 2, 8], ['RPT-BEIRA', 40.53, -7.27, 2, 7], ['Tiago', 41.2, -8.4, 1, 8], ['RPT-MESETA', 41.64, -4.74, 2, 5], ['RPT-RIBERA-ALTA', 41.6, -0.95, 2, 7]]
    .forEach(([name, lat, lon, advType, hops], i) => NODOS.push({ pubkey: clave(i + 70), advType, name, lat, lon, hops, lastAdvert: INICIO - Math.floor(entre(600, 90000)) }));
  const REPKEY = NODOS[0].pubkey, porNombre = n => NODOS.find(c => c.name === n);
  const FICHAS = { [porNombre('Ana').pubkey]: { apodo: 'Ana, la de la ermita', nota: 'Omni de 5 dBi en el tejado. Escucha por las tardes.', fav: true }, [porNombre('RPT-CERRO-ALTO').pubkey]: { nota: 'Placa solar. Lo lleva Bruno.', fav: true } };
  const repes = NODOS.filter(c => c.advType === 2).slice(1, 9);

  // Oídos por radio pero fuera de la agenda del WIO: los apunta la Raspberry.
  const AIRE = [['RPT-ALMENARA', 40.93, -3.51, 2, 3], ['Irene', 40.35, -3.95, 1, 2], ['Jaime', 40.64, -3.52, 1, 3], ['Refugio', 40.81, -4.05, 3, 4]]
    .map(([name, lat, lon, advType, hops], i) => ({ pubkey: clave(i + 60), advType, name, lat, lon, hops, idx: 2, lastAdvert: INICIO - Math.floor(entre(600, 30000)) }));

  // ---- medidas: ocho días de paquetes y cinco del repetidor ----
  const RX = [];
  for (let t = INICIO - 8 * 86400; t < INICIO;) {
    const h = new Date(t * 1000).getHours();
    t += -Math.log(az() + 1e-9) * 3600 / (12 + 30 * Math.max(0, Math.sin((h - 7) / 16 * Math.PI)));
    if (t > INICIO) break;
    // Casi todo entra por el repetidor propio; algo por otros dos, y lo de al lado, directo.
    const todos = NODOS.concat(AIRE), quien = az() < .12 ? todos[1 + Math.floor(az() * (todos.length - 1))] : null;
    const cerca = az() < .6, sale = cerca ? (az() < .06 && (!quien || quien.hops === 1) ? null : NODOS[0]) : NODOS[az() < .75 ? 1 : 2], medio = NODOS.filter(c => c.advType === 2 && c !== sale);
    const camino = sale ? Array.from({ length: quien ? Math.max(0, (quien.hops ?? 3) - 1) : Math.floor(az() * 3) }, (_, k) => medio[(quien ? parseInt(quien.pubkey.slice(0, 2), 16) + k * 5 : Math.floor(az() * 99)) % medio.length]).concat(sale) : [];
    RX.push({ pt: quien ? 4 : 0, rt: 1, hs: 2, ph: quien ? quien.pubkey.slice(0, 8) : '00000000', path: camino.map(c => c.pubkey.slice(0, 4)).join(''),
      at: Math.round(t * 10) / 10, idx: 2, snr: Math.round(Math.max(-18, Math.min(16, cerca ? gauss(11, 2.5) : gauss(-2, 4.5))) * 4) / 4,
      rssi: Math.round(Math.max(-130, Math.min(-40, cerca ? gauss(-66, 5) : gauss(-108, 7)))), len: Math.floor(entre(20, 120)) });
  }
  const HIST = [];
  let rf = 0, rd = 0, ar = 0, tx = 0;
  for (let t = INICIO - 5 * 86400, up = 3 * 86400; t < INICIO - 300; t += 900, up += 900) {
    const sol = Math.max(0, Math.sin((new Date(t * 1000).getHours() - 7) / 12 * Math.PI));
    rf += Math.floor(8 + 28 * sol + az() * 6); rd += Math.floor(3 + 11 * sol + az() * 3);
    ar += 900 * (.03 + .06 * sol + az() * .01); tx += 900 * (.004 + .012 * sol);
    if (t > INICIO - 3.4 * 86400 && t < INICIO - 3.2 * 86400) continue;       // un hueco, como los de verdad
    HIST.push({ at: t, bat_mv: Math.round(4020 + 150 * sol + gauss(0, 6)), duty_cycle: .4 + .8 * sol + az() * .2, uptime: up, noise_floor: -112 + Math.floor(az() * 5) - 2,
      nb_recv: rf + rd, nb_sent: Math.floor(up / 60), recv_flood: rf, recv_direct: rd, dups_flood: Math.floor(rf * .55), dups_direct: Math.floor(rd * .1),
      airtime_rx: Math.floor(ar), airtime_tx: Math.floor(tx), pubkey: REPKEY });
  }

  // ---- el chat ----
  const CANALES = { 0: 'Public', 1: '#montaña', 2: '#pruebas' };
  const LOG = [], cola = [];
  let seq = 1000, base = 1000, caduca = 0;
  const nuevo = x => { cola.push({ seq: ++seq, ...x }); };
  const hms = ms => new Date(ms).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  // Cada mensaje oído deja su paquete en el registro de radio: así «Por dónde llegó» también funciona.
  function oido(kind, quien, texto, at, saltos, snr, entra) {   // entra: el primer repetidor que lo recoge
    const ph = hex2(az() * 256) + hex2(az() * 256) + hex2(az() * 256) + hex2(az() * 256);
    const camino = n => { const p = [...repes].sort(() => az() - .5).slice(0, n); if (entra && n) p[0] = porNombre(entra); return p.map(c => c.pubkey.slice(0, 4)).join(''); }, via = camino(saltos);
    const paq = (seg_, n, x) => ({ at: at / 1000 + seg_, idx: 2, snr: x, rssi: Math.round(-100 + x), len: 40 + texto.length, ph, pt: kind === 'priv' ? 2 : 5, rt: 1, hs: 2, path: n === saltos ? via : camino(n) });
    RX.push(paq(1, saltos, snr));
    if (saltos) RX.push(paq(2.4, saltos + 1, Math.max(-12, snr - 6.5)));
    return { ...(kind === 'priv' ? { pk: porNombre(quien).pubkey.slice(0, 12) } : {}), cls: 'in', who: kind === 'priv' ? quien : 'Canal ' + kind.slice(4), text: kind === 'priv' ? texto : quien + ': ' + texto, kind, at, rxat: at + 1000, hops: saltos, snr, ...(saltos ? { camino: via.match(/.{4}/g).slice(0, 3).join(' ') } : {}),
      dedupKey: kind + '|' + at + '|' + texto, meta: hms(at) + ' · SNR ' + String(snr).replace('.', ',') + ' dB · vía WIO-CASA' };
  }
  const yo = (kind, a, texto, at, ms) => ({ ...(kind === 'priv' ? { pk: porNombre(a).pubkey.slice(0, 12), a } : {}), cls: 'out', who: null, text: texto, kind, at, dedupKey: null, meta: hms(at) + ' · enviado por WIO-CASA' + (kind === 'priv' ? ' · a ' + a : ' · ' + CANALES[kind.slice(4)]),
    ...(ms ? { ack: 'a0' + hex2(at / 1000), entregado: ms } : {}) });
  const hace = min => Date.now() - min * 60000;
  LOG.push(
    oido('chan0', 'Carmen', 'Buenos días. El repetidor de la ermita ya está arriba otra vez', hace(1720), 1, 9.5),
    oido('chan0', 'Bruno', '@[Carmen] lo oigo a 2 saltos desde el sur, antes ni llegaba', hace(1712), 2, 4.25),
    yo('chan0', '', 'Le cambié la antena ayer por la tarde. Contadme qué tal', hace(1700)),
    oido('chan0', 'Gloria', 'Desde la sierra entra a 3 saltos, justo pero entra', hace(1655), 3, -5.75),
    oido('chan1', 'Elena', 'Sábado subimos al collado, salimos a las 9 del aparcamiento', hace(1490), 2, 6.5),
    oido('chan1', 'Fermín', 'Me apunto. Llevo el nodo de la mochila y vamos probando cobertura', hace(1481), 2, 3.75),
    oido('priv', 'Ana', '¿Me pasas la configuración de radio que usáis?', hace(1210), 1, 10.25),
    yo('priv', 'Ana', '869.618, ancho 62.5, SF7, CR6. Y hash de 1 byte', hace(1206), 1400),
    oido('priv', 'Ana', 'Perfecto, ya os veo', hace(1195), 1, 10.5),
    oido('chan0', 'Diego', 'Alguien oye esto desde el valle?', hace(196), 3, -8.25),
    oido('chan0', 'Ana', '@[Diego] fuerte y claro', hace(193), 1, 11),
    oido('chan0', 'Tiago', 'Boa tarde a todos, aqui da Ribeira', hace(150), 8, -6.5, 'RPT-RIBEIRA'),
    oido('chan0', 'Inês', 'Boa tarde Tiago, chega bem aqui à serra', hace(147), 7, -4.25, 'RPT-BEIRA'),
    oido('chan0', 'Marta', 'Buenas desde Valladolid, os leo a 5 saltos', hace(120), 5, -2, 'RPT-MESETA'),
    oido('chan2', 'Hugo móvil', 'prueba desde el tren', hace(95), 4, -11.5),
    oido('chan2', 'Hugo móvil', 'prueba 2, pasando el puente', hace(88), 2, 2),
    oido('chan0', 'Bruno', 'Hoy hay mucha menos interferencia que ayer', hace(41), 2, 5.5),
    oido('chan1', 'Elena', 'El tiempo da sol el sábado', hace(17), 2, 7.25));
  function llega(e) { LOG.push(e); nuevo({ idx: 2, entrada: e }); }
  // Lo que va llegando mientras miras.
  [[14, 'chan0', 'Carmen', '¿Cómo va la batería de la ermita con estas nubes?', 1, 9.75], [40, 'priv', 'Ana', 'Oye, ¿vienes el sábado?', 1, 10.75],
    [75, 'chan1', 'Fermín', 'Llevo antena de repuesto por si acaso', 2, 4], [130, 'chan0', 'Gloria', 'Aquí en la sierra ya está despejando', 3, -4.5],
    [210, 'chan2', 'Hugo móvil', 'prueba 3, llegando a la estación', 1, 8.25]]
    .forEach(([t, k, q, x, h, n]) => setTimeout(() => llega(oido(k, q, x, Date.now(), h, n)), t * 1000));
  setInterval(() => { const c = az() < .5; RX.push({ at: Date.now() / 1000, idx: 2, snr: Math.round((c ? gauss(11, 2) : gauss(-3, 4)) * 4) / 4, rssi: Math.round(c ? gauss(-66, 5) : gauss(-108, 6)), len: 60 }); }, 20000);

  // ---- los WIO: el mismo protocolo que habla el panel con los de verdad ----
  const u32 = n => { n = Math.trunc(n); return [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255]; };
  const deHex = h => (h.match(/../g) || []).map(x => parseInt(x, 16));
  const txt = (t, n) => { const b = [...new TextEncoder().encode(t)].slice(0, n); return b.concat(Array(n - b.length).fill(0)); };
  const b64 = a => btoa(String.fromCharCode(...a.map(x => x & 255)));
  const deB64 = t => Array.from(atob(t), c => c.charCodeAt(0));
  const WIOS = {
    1: { name: 'WIO-MOCHILA', on: false, pausado: false, auto: 0, tx: 14, freq: 869.618, bw: 62.5, sf: 7, cr: 6, mv: 3720, modelo: 'Seeed T1000-E' },
    2: { name: 'WIO-CASA', on: true, pausado: false, auto: 0, tx: 22, freq: 869.618, bw: 62.5, sf: 7, cr: 6, mv: 3985, modelo: 'Seeed Wio Tracker L1' } };
  const pushes = { 1: {}, 2: {} };
  const avisa = (i, tipo, frame) => { pushes[i][tipo] = { at: Date.now() / 1000, frame: b64(frame) }; };
  let nAck = 0;
  const estado = i => { const w = WIOS[i]; return { idx: i, name: w.name, state: w.on ? 'ready' : 'offline', connected: w.on, ready: w.on, pausado: w.pausado, device_id: 'demo-' + i, error: '',
    last_failure: w.on ? '' : 'no responde: ¿apagado o sin batería?', push_seq: 0, transport: 'relay', puente: 'Raspberry' }; };
  const contacto = c => [3, ...deHex(c.pubkey), c.advType, c.pubkey === REPKEY ? 1 : 0, c.hops == null ? 255 : c.hops, ...Array(64).fill(0), ...txt(c.name, 32), ...u32(c.lastAdvert),
    ...u32(Math.round(c.lat * 1e6)), ...u32(Math.round(c.lon * 1e6)), ...u32(c.lastAdvert)];
  const PRIVADAS = ['¡Recibido! Te oigo a un salto', 'Vale, luego te cuento', 'Por aquí todo bien, buena señal'];
  const CANAL = [['Ana', 'Te recibo a 1 salto, muy bien', 1, 11.25], ['Bruno', 'Por el sur llegas perfecto', 2, 5], ['Carmen', 'Recibido, buena señal', 1, 9]];
  let nResp = 0;
  function trama(i, f) {
    const w = WIOS[i];
    if (!w.on) throw [503, 'WIO' + i + ' no conectado (está apagado)'];
    switch (f[0]) {
      case 0x01: return [5, 1, w.tx, 22, ...deHex(clave(90 + i)), ...u32(0), ...u32(0), 0, 0, 0, 0, ...u32(Math.round(w.freq * 1000)), ...u32(w.bw * 1000), w.sf, w.cr, ...new TextEncoder().encode(w.name)];
      case 0x14: return [12, w.mv & 255, w.mv >> 8];
      case 0x05: return [9, ...u32(seg())];
      case 0x1F: return [18, f[1], ...txt(CANALES[f[1]] || '', 32), ...Array(16).fill(0)];
      case 0x17: throw [403, 'En la demostración no hay clave que exportar'];
      case 0x03: { const r = CANAL[nResp++ % 3], k = 'chan' + f[2]; setTimeout(() => llega(oido(k, r[0], '@[' + w.name + '] ' + r[1], Date.now(), r[2], r[3])), 5000); return [0]; }
      case 0x02: {
        const pre = f.slice(7, 13).map(hex2).join(''), c = NODOS.find(x => x.pubkey.startsWith(pre)), ack = [0xd0, 0xe0, 0, ++nAck & 255], h = ack.map(hex2).join('');
        setTimeout(() => { const e = LOG.find(x => x.ack === h); if (e) e.entregado = 1300; nuevo({ ack: h, entregado: 1300 }); }, 1300);
        if (c && c.advType === 1) setTimeout(() => llega(oido('priv', c.name, PRIVADAS[nResp++ % 3], Date.now(), c.hops || 1, 8.5)), 5500);
        return [6, 1, ...ack, ...u32(5000)];
      }
    }
    return [0];
  }
  const RADIO = { freq: '869.618', bw: '62.5', sf: '7', cr: '6' };
  const CLI = { 'get name': REP.nombre, 'get radio': '869.618,62.5,7,6', 'get tx': '22', 'get freq': '869.618', 'get repeat': 'on', 'get role': 'repeater', 'get lat': String(REP.lat), 'get lon': String(REP.lon),
    'get af': '1.0', 'get flood.max': '64', 'get advert.interval': '120', 'get flood.advert.interval': '12', 'get rxdelay': '0', 'get txdelay': '0.5', 'get direct.txdelay': '0.2', 'get agc.reset.interval': '0',
    'get int.thresh': '0', 'get multi.acks': '1', 'get allow.read.only': 'off', 'get owner.info': 'Red de demostración', 'get path.hash.mode': '0', ver: 'v1.19.0 (Build: 3 Dec 2026)', board: 'RAK 4631' };
  function consola(cmd) {
    if (cmd === 'clock') return new Date().toISOString().slice(11, 16) + ' - ' + new Date().toISOString().slice(0, 10) + ' UTC';
    if (cmd in CLI) return '> ' + CLI[cmd];
    const m = /^set (\S+) (.+)$/.exec(cmd);
    if (m) { CLI['get ' + m[1]] = m[2]; return 'OK'; }
    return /^get /.test(cmd) ? '??: ' + cmd.slice(4) : 'OK';
  }
  function binaria(tipo, tag, clave_) {
    const cab = [0x8c, 0, ...tag], h = HIST[HIST.length - 1], u16 = n => [n & 255, (n >> 8) & 255];
    if (tipo === 1) return [...cab, ...u16(h.bat_mv), ...u16(0), ...u16(h.noise_floor), ...u16(-71), ...u32(h.nb_recv), ...u32(h.nb_sent), ...u32(h.airtime_tx), ...u32(h.uptime), ...u32(h.nb_sent * .7),
      ...u32(h.nb_sent * .3), ...u32(h.recv_flood), ...u32(h.recv_direct), ...u16(0), ...u16(43), ...u16(h.dups_direct), ...u16(h.dups_flood), ...u32(h.airtime_rx)];
    if (tipo === 3) return [...cab, 1, 116, h.bat_mv / 10 >> 8, h.bat_mv / 10 & 255, 1, 103, 0, 187];
    const c = NODOS.find(x => x.pubkey === clave_) || NODOS[0];
    const cerca = NODOS.filter(x => x.advType === 2 && x !== c && x.lat).map(x => [Math.hypot(x.lat - c.lat, (x.lon - c.lon) * .76) * 111, x]).sort((a, b) => a[0] - b[0]).slice(0, 7).filter(x => x[0] < 55);
    return [...cab, cerca.length, 0, cerca.length, 0, ...cerca.flatMap(([km, x]) => [...deHex(x.pubkey.slice(0, 8)), ...u32(300 + km * 40), Math.round((13 - km / 3) * 4) & 255])];
  }
  // Un terreno de mentira: lomas suaves y una sierra al noroeste.
  // Terreno inventado: lomas, una sierra al noroeste y un cerro bajo cada repetidor, que es donde se ponen.
  const CERROS = NODOS.filter(c => c.advType === 2).map((c, i) => [c.lat, c.lon, 190 + (i * 53) % 130]);
  const altura = (a, o) => Math.round(640 + 60 * Math.sin(a * 31) + 45 * Math.cos(o * 43) + 700 * Math.exp(-((a - 40.78) ** 2 + (o + 4) ** 2) * 28)
    + CERROS.reduce((s, [la, lo, h]) => s + h * Math.exp(-((a - la) ** 2 + ((o - lo) * .76) ** 2) / .00022), 0));

  // ---- lo que contestaría la Raspberry ----
  async function responde(ruta, q, metodo, b) {
    const w = /^\/wio\/(\d)\/(\w+)$/.exec(ruta);
    if (w) {
      const i = +w[1], W = WIOS[i];
      if (!W) throw [404, 'no existe'];
      if (w[2] === 'pushes') return { ok: true, pushes: { ...pushes[i] } };
      if (w[2] === 'pausa') { W.pausado = b.on; if (b.on) W.on = false; return { ok: true }; }
      if (w[2] === 'connect') { await espera(1200); W.on = true; W.pausado = false; return { ok: true, ...estado(i) }; }
      if (!W.on) throw [503, 'WIO' + i + ' no conectado (está apagado)'];
      await espera(w[2] === 'contacts' ? 700 : 120);
      switch (w[2]) {
        case 'command': return { ok: true, frame: b64(trama(i, deB64(b.frame || ''))), ...estado(i) };
        case 'contacts': return { ok: true, frames: [[2, ...u32(NODOS.length)], ...NODOS.map(contacto), [4, 0, 0, 0, 0]].map(b64) };
        case 'hora': return { ok: true, dispositivo: seg(), servidor: seg(), desvio_s: 0, ajustada: false };
        case 'agenda': if (metodo === 'POST') W.auto = b.reemplazar ? 1 : 0; return { ok: true, reemplazar: !!W.auto, config: W.auto, saltos: 0 };
        case 'modelo': return { ok: true, fw_code: 11, max_contactos: 350, max_canales: 40, compilado: '03-Dec-2026', modelo: W.modelo, version: i === 2 ? 'v1.19.0' : 'v1.15.0', path_hash_mode: 0 };
        case 'ajuste': {
          if (b.nombre) W.name = String(b.nombre).slice(0, 31);
          if (b.tx_power != null) W.tx = +b.tx_power;
          for (const k of ['freq', 'bw', 'sf', 'cr']) { const v = b[k] ?? (b.radio || {})[k]; if (v != null) W[k] = +v; }
          return { ok: true, hechos: Object.keys(b).filter(k => k !== 'confirmed') };
        }
        case 'borrar_contactos': { const n = NODOS.length; for (let k = NODOS.length; k--;) if ((b.pubkeys || []).includes(NODOS[k].pubkey)) NODOS.splice(k, 1); return { ok: true, pedidos: b.pubkeys.length, borrados: n - NODOS.length, fallos: 0 }; }
        case 'anadir_contacto': {
          const k = AIRE.findIndex(c => c.pubkey === b.pubkey);
          if (k < 0) throw [404, 'ese nodo no se ha oído por radio'];
          NODOS.push(AIRE.splice(k, 1)[0]);
          return { ok: true };
        }
        case 'login': setTimeout(() => avisa(i, 0x85, [0x85, 0]), 1500); return { ok: true, ...estado(i) };
        case 'remote_cmd': setTimeout(() => nuevo({ idx: i, cli: true, de: b.pubkey.slice(0, 12), texto: consola(String(b.cmd).trim()) }), 900); return { ok: true, ...estado(i) };
        case 'binary_req': {
          const datos = deHex(b.data || ''), tag = [1, 2, 3, 4].map(() => Math.floor(Math.random() * 256));
          setTimeout(() => avisa(i, 0x8c, binaria(b.req_type, tag, b.pubkey)), 1200 + datos.length * 0);
          return { ok: true, tag: tag.map(hex2).join(''), ...estado(i) };
        }
        case 'trace': {
          const hs = deHex(b.path || ''), snr = [44, 26, 9, -12, 18];
          setTimeout(() => avisa(i, 0x89, [0x89, 0, hs.length, 0, ...u32(b.tag), 0, 0, 0, 0, ...hs.flatMap((x, k) => [x, snr[k % 5] & 255]), 30]), 1500);
          return { ok: true, tag: b.tag, ...estado(i) };
        }
      }
      throw [404, 'no existe'];
    }
    switch (ruta) {
      case '/status': return { ok: true, relay: true, relay_since: INICIO - 5400, puentes: [{ nombre: 'Raspberry', desde: INICIO - 5400, wios: [1, 2].filter(i => estado(i).connected) }], msg_seq: seq, wios: [estado(1), estado(2)], devices: {} };
      case '/chat':
        if (metodo === 'GET') return { ok: true, log: LOG.slice().sort((x, y) => x.at - y.at), seq, sordo: [[INICIO - 8700, INICIO - 7260]], canales: { 2: CANALES }, borrado: 0, caduca };
        for (const e of b.entries || []) if (!LOG.some(x => x.at === e.at && x.text === e.text && x.kind === e.kind)) { LOG.push(e); if (e.cls !== 'in') nuevo({ entrada: e }); }
        return { ok: true, n: LOG.length };
      case '/chat/borrar': {
        const fuera = e => b.todo || (b.canal ? e.kind === b.canal : e.kind === 'priv' && (e.cls === 'in' ? e.who : e.a || (/ · a (.+)$/.exec(e.meta || '') || [])[1]) === b.conv && (b.pk == null || (e.pk || '') === b.pk)), n = LOG.length;
        for (let k = LOG.length; k--;) if (fuera(LOG[k])) LOG.splice(k, 1);
        cola.length = 0; base = ++seq;
        return { ok: true, borrados: n - LOG.length };
      }
      case '/chat/caducidad': caduca = b.dias; return { ok: true, dias: caduca, borrados: 0 };
      case '/mensajes': { const d = +q.get('desde'); return d < base || d > seq ? { ok: true, seq, resync: true, mensajes: [] } : { ok: true, sordo: INICIO - 7260, seq, resync: false, mensajes: cola.filter(m => m.seq > d) }; }
      case '/vecinos': return { ok: true, vecinos: { 2: { ts: INICIO * 1000, contacts: NODOS } }, nuevos: { [porNombre('Hugo móvil').pubkey.slice(0, 12)]: INICIO - 2 * 86400, [porNombre('RPT-LLANO').pubkey.slice(0, 12)]: INICIO - 5 * 86400 }, aire: AIRE };
      case '/fichas': return { ok: true, fichas: FICHAS };
      case '/dispositivos': return { ok: true, devices: { 1: { name: WIOS[1].name }, 2: { name: WIOS[2].name } }, max: 4 };
      case '/rxlog': if (q.get('anuncios')) return { ok: true, total: RX.length, max: 30000, samples: RX.filter(m => m.pt === 4 && m.ph === q.get('anuncios').slice(0, 8)) };
        return { ok: true, total: RX.length, max: 30000, samples: RX.filter(m => m.at >= +(q.get('desde') || 0)).sort((x, y) => x.at - y.at).slice(-(+q.get('limit') || 2000)) };
      case '/rxlog/horas': {
        const por = {};
        for (const m of RX) (por[Math.floor(m.at / 3600) * 3600] ||= []).push(m.snr);
        return { ok: true, desde: RX[0].at, total: RX.length, horas: Object.keys(por).map(Number).sort((x, y) => x - y).map(t => ({ t, n: por[t].length, snr: por[t].sort((x, y) => x - y)[por[t].length >> 1] })) };
      }
      case '/history': if (metodo === 'POST') return { ok: true, n: 0 }; return { ok: true, target: { idx: 2, pubkey: REPKEY }, every_seconds: 900, last_sample_at: HIST[HIST.length - 1].at, last_error: '', samples: HIST.slice(-(+q.get('limit') || 500)) };
      case '/history/sample': return { ok: true, last_error: '', last_sample_at: HIST[HIST.length - 1].at };
      case '/caja': return { ok: true, temp: '23.4', usb: 'on' };
      case '/elevation': { const o = q.get('lons').split(','); return { elevation: q.get('lats').split(',').map((a, k) => altura(+a, +o[k])) }; }
    }
    if (ruta.startsWith('/ficha/')) {
      const pk = ruta.slice(7), f = Object.fromEntries(Object.entries({ ...FICHAS[pk], ...b }).filter(([, v]) => v));
      delete FICHAS[pk]; if (Object.keys(f).length) FICHAS[pk] = f;
      return { ok: true, ficha: f };
    }
    if (/^\/vecinos\/\d$/.test(ruta)) return { ok: true, n: NODOS.length };
    throw [503, 'Esto no está en la demostración'];
  }
  window.fetch = async (url, o = {}) => {
    const u = new URL(url, location.href), metodo = (o.method || 'GET').toUpperCase();
    const da = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
    if (u.pathname === '/api/auth/whoami') return da({ ok: true, user: 'demo', abierta: INICIO, caduca: INICIO + 7 * 86400, accesos: [{ at: INICIO, user: 'demo', ip: '192.0.2.10', ok: true }, { at: INICIO - 90000, user: '(usuario desconocido)', ip: '198.51.100.7', ok: false }] });
    if (u.pathname === '/api/auth/logout') return da({ ok: true });
    if (!u.pathname.startsWith('/api/ble/')) return da({ error: 'La demostración no se conecta a nada' }, 503);
    try { return da(await responde(u.pathname.slice(8), u.searchParams, metodo, o.body ? JSON.parse(o.body) : {})); }
    catch (e) { return Array.isArray(e) ? da({ error: e[1] }, e[0]) : (console.error(e), da({ error: 'fallo de la demostración' }, 500)); }
  };
  // Los mapas y ajustes que guarda el navegador no se mezclan entre visitas.
  try { Object.keys(localStorage).filter(k => /^(meshcore|mc)-/.test(k)).forEach(k => localStorage.removeItem(k)); localStorage.setItem('meshcore-chat-visto', String(hace(60))); } catch (e) { /* navegación privada */ }

  document.addEventListener('DOMContentLoaded', () => {
    const p = document.createElement('p');
    p.id = 'demoAviso';
    p.innerHTML = '<b>Demostración</b> <span>Red y mensajes inventados: nada sale por radio.</span> <a href="../">Cómo funciona</a> <a href="' + REPO + '" rel="noopener">Código</a>';
    document.body.append(p);
    const c = document.querySelector('#rakRemotePassword, #rak-remote-pass, #tab-gestion input[type=password]');
    if (c) c.placeholder = 'vale cualquiera, no se envía';
  });
})();
