// node test_gateway_js.js  — ejercita meshcore-ble-gateway.js con un fetch falso.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

globalThis.window = globalThis;
globalThis.WIOS = [1, 2, 3, 4];           // los define panel-principal.js
globalThis.activo = (i) => i <= 2;
globalThis.document = { hidden: false, addEventListener() {}, getElementById: () => null, querySelector: () => null };
globalThis.$ = () => null;
globalThis.localStorage = { setItem() {} };
globalThis.setInterval = () => 0;
globalThis.setWConnectedUI = () => {};
globalThis.wNodes = {};
const realSetImmediate = setImmediate;
globalThis.setTimeout = (f) => realSetImmediate(f);

let pushes = {};           // tipo -> {frame, at}
let medido = null, estado = null;
let alPedir = () => {};    // que pasa tras cada consulta de /pushes
const b64 = (arr) => Buffer.from(arr).toString('base64');
const resp = (obj) => ({ ok: true, status: 200, text: async () => JSON.stringify(obj) });

globalThis.fetch = async (url, opts = {}) => {
  if (url.includes('/history')) return resp({ target: medido ? { idx: 1, pubkey: medido } : null });
  if (url.endsWith('/status')) return resp(estado || { wios: [{ idx: 1, connected: false }, { idx: 2, connected: false }] });
  if (url.includes('/pushes')) { const r = resp({ pushes: JSON.parse(JSON.stringify(pushes)) }); alPedir(); return r; }
  if (url.includes('/binary_req')) return resp({ ok: true, tag: '41424344' });
  if (url.includes('/trace')) return resp({ ok: true });
  if (url.includes('/login')) return resp({ ok: true });
  throw new Error('url inesperada ' + url);
};

eval(fs.readFileSync(path.join(__dirname, 'meshcore-ble-gateway.js'), 'utf8'));

(async () => {
  // 1) Traceroute: antes lanzaba "Assignment to constant variable".
  let n = 0;
  pushes = {};
  const TAG = 0x01020304;
  const origRandom = Math.random; Math.random = () => TAG / 0xFFFFFFFF;
  alPedir = () => {
    n++;
    const tagLE = [4, 3, 2, 1];
    pushes['137'] = { frame: b64([0x89, 0, 1, 0, ...(n === 1 ? [9, 9, 9, 9] : tagLE), 0, 0, 0, 0, 0xAB, 8, 12]), at: 100 + n };
  };
  const tr = await rakSendTrace(1, 'ab', 60000);
  Math.random = origRandom;
  assert.strictEqual(tr.hops.length, 1);
  assert.strictEqual(tr.hops[0].hash, 'ab');
  console.log('traceroute ok:', JSON.stringify(tr));

  // 2) Estado: una 0x8C ajena (otro tag) no se toma como respuesta.
  n = 0; pushes = {};
  alPedir = () => {
    n++;
    const tag = n === 1 ? [0x5a, 0x5a, 0x5a, 0x5a] : [0x41, 0x42, 0x43, 0x44];
    const cuerpo = new Array(58).fill(0); cuerpo[0] = n === 1 ? 0x10 : 0x74; cuerpo[1] = 0x0e;
    pushes['140'] = { frame: b64([0x8C, 0, ...tag, ...cuerpo]), at: 200 + n };
  };
  const st = await rakRequestStatus(1, 'aa'.repeat(32), 60000);
  assert.strictEqual(st.bat_mv, 0x0e74, 'cogio la respuesta ajena: ' + st.bat_mv);
  console.log('estado ok: bat_mv', st.bat_mv);

  // 3) Login: un exito de antes no vale, y el 0x88 no pisa el veredicto.
  alPedir = () => {};
  pushes = { '133': { frame: '', at: 50 } };
  await rakRemoteLogin(1, 'aa'.repeat(32), 'x');
  let v = rakLoginPushVerdict(await rakGetWioStatus(1));
  assert.strictEqual(v, null, 'login viejo tomado como bueno');
  pushes['133'] = { frame: '', at: 60 }; pushes['136'] = { frame: '', at: 61 };
  v = rakLoginPushVerdict(await rakGetWioStatus(1));
  assert.strictEqual(v, 'success');
  pushes['134'] = { frame: '', at: 70 };
  v = rakLoginPushVerdict(await rakGetWioStatus(1));
  assert.strictEqual(v, 'failed');
  console.log('login ok');

  // 4) La contraseña de administrador va al repetidor de casa y no a uno que se llame parecido.
  const guardado = {}; localStorage.getItem = (k) => guardado[k] ?? null; localStorage.setItem = (k, v) => { guardado[k] = v; };
  const A = 'a1'.repeat(32), B = 'b2'.repeat(32), rep = (name, pubkey) => ({ name, pubkey, advType: 2 });
  let agenda = [], pregunta = null, contesta = false;
  wNodes[1].getContacts = async () => agenda; wNodes[1].device.gatt.connected = true;
  globalThis.preguntar = async (t, x) => { pregunta = x; return contesta; };
  const busca = (n) => rakFindPubkey(1, n).then((c) => c.pubkey, (e) => 'ERROR ' + e.message);
  agenda = [rep('Monte Alto 2', B), rep('Monte Alto', A)];
  assert.strictEqual(await busca('monte alto'), A, 'el nombre exacto, no el primero que lo contiene');
  agenda = [rep('Monte Alto 2', B)];
  assert.match(await busca('Monte Alto'), /^ERROR .*hay uno parecido, «Monte Alto 2»/);
  agenda = [rep('Monte Alto', A), rep('Monte Alto', B)];
  assert.match(await busca('Monte Alto'), /^ERROR .*hay 2 repetidores que se llaman/);
  medido = B;
  assert.strictEqual(await busca('Monte Alto'), B, 'con dos iguales, el que ya mide la Raspberry');
  agenda = [rep('Monte Alto', A)];
  assert.match(await busca('Monte Alto'), /^ERROR .*no se ha mandado nada/);
  assert.ok(pregunta.includes('a1a1a1a1') && pregunta.includes('b2b2b2b2'), pregunta);
  contesta = true;
  assert.strictEqual(await busca('Monte Alto'), A);
  assert.strictEqual(guardado['meshcore-mi-clave'], A, 'dicho una vez, no se vuelve a preguntar');
  pregunta = null; await busca('Monte Alto'); assert.strictEqual(pregunta, null);
  assert.match(await busca(''), /^ERROR/);
  // Con el WIO2 quitado, el 3 es el segundo de la lista.
  estado = { wios: [{ idx: 1, connected: true, name: 'uno' }, { idx: 3, connected: true, name: 'tres' }] };
  assert.strictEqual((await rakGetWioStatus(3)).name, 'tres');
  estado = null;
  console.log('repetidor ok');
  // Ajustes esperados por WIO: solo se comparan los campos que el usuario fijó.
  const info = { name: 'WIO-1', tx_power: 14, freq: 869.525, bw: 250, sf: 11, cr: 5 };
  assert.deepStrictEqual(window.wioDiferencias(info, {}), []);
  assert.deepStrictEqual(window.wioDiferencias(info, undefined), []);
  assert.deepStrictEqual(window.wioDiferencias(info, { nombre: 'WIO-1', tx_power: 14, freq: 869.525, bw: 250, sf: 11, cr: 5 }), []);
  assert.strictEqual(window.wioDiferencias(info, { freq: 869.5254 }).length, 0, 'tolerancia de redondeo');
  const d = window.wioDiferencias(info, { nombre: 'OTRO', tx_power: 20, sf: 8 });
  assert.strictEqual(d.length, 3);
  assert.ok(d[0].startsWith('nombre es WIO-1') && d[1].includes('potencia') && d[2].includes('SF'));
  console.log('esperado ok');
  // Potencia radiada y límite legal UE (869,4–869,65 MHz: 27 dBm ERP; resto: 14).
  assert.strictEqual(window.wioErp(20, 5, 0.5), 22.4);
  assert.strictEqual(window.limiteErp(869.525), 27);
  assert.strictEqual(window.limiteErp(868.1), 14);
  assert.ok(window.wioErp(22, 8, 0) > window.limiteErp(869.525));
  assert.strictEqual(window.placaDe('Seeed Wio Tracker L1').marca, 'Seeed');
  assert.strictEqual(window.placaDe('Heltec V3').conector, 'IPEX');
  assert.ok(window.placaDe('LilyGo T-Beam 1W').pa);
  assert.deepStrictEqual(window.placaDe('placa rara'), {});
  assert.strictEqual(window.wioApodo(1), 'WIO1');
  console.log('antena ok');
  console.log('OK');
})().catch((e) => { console.error('FALLO', e); process.exit(1); });
