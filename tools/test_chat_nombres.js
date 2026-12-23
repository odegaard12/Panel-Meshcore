// Conversaciones, sin leer y exportación del chat (funciones puras de panel-principal.js).
// El destino de un privado se compara entero: «· a Ana» no es «· a Anabel» (1.30.1: borrar el chat de Ana borraba lo de Anabel).
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../bridge/panel-principal.js', 'utf8').replace(/\r\n/g, '\n');
const trozo = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert(i > 0 && j > i, 'no encuentro ' + a); return src.slice(i, j); };
const guardado = {};
const localStorage = { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; } };
const f = new Function('localStorage', 'WIOS', 'const loadChatLog=()=>JSON.parse(localStorage.getItem("log")), leeLocal=k=>JSON.parse(localStorage.getItem(k)), guardaLocal=(k,v)=>localStorage.setItem(k,JSON.stringify(v));' +
  trozo('// Una conversación es', 'function etiquetaDia') + trozo('const textoSaltos=', 'function datosHtml') + trozo('function chatATexto', 'function abrirExportar') +
  'return {destinoDe,convDe,nombreCanal,sinLeer,marcarLeida,chatATexto,chatACsv};')(localStorage, [1, 2]);

for (const [meta, a] of [['13:40 · enviado por WIO1 · a Ana', 'Ana'], ['13:40 · enviado por WIO1 · a Anabel', 'Anabel'],
  ['13:40 · enviado por WIO1 · a Ana María  ', 'Ana María'], ['13:40 · enviado por WIO1', ''], [null, '']])
  assert.strictEqual(f.destinoDe(meta), a);

const at = new Date(2026, 11, 22, 13, 5).getTime();
const log = [
  { cls: 'in', kind: 'chan0', who: 'Canal 0', text: 'Pepe: hola; "qué" tal', at, rxat: at + 1000, hops: 2, snr: -2.5 },
  { cls: 'in', kind: 'priv', who: 'Ana', text: '=HYPERLINK("http://x")', at: at + 60000, rxat: at + 61000, hops: 0, snr: 8 },
  { cls: 'out', kind: 'priv', who: null, text: '-1', at: at + 120000, meta: '13:07 · enviado por WIO2 · a Ana', entregado: 1200 },
  { cls: 'in', kind: 'chan3', who: 'Canal 3', text: 'sin nombre', at: at + 180000, rxat: at + 181000 },
];
guardado.log = JSON.stringify(log);
assert.deepStrictEqual(log.map(f.convDe), ['chan0', 'p:Ana', 'p:Ana', 'chan3']);

// Nombres de canal: los del WIO; sin ellos, Public y el número.
assert.strictEqual(f.nombreCanal('chan3'), 'Canal 3');
guardado['meshcore-canales'] = JSON.stringify({ 2: { 0: 'Public', 3: '#galicia' } });
assert.strictEqual(f.nombreCanal('chan3'), '#galicia');

// Sin leer: cuenta por conversación; leer una no toca las otras.
guardado['meshcore-chat-visto'] = String(at);
assert.deepStrictEqual(f.sinLeer(log), { chan0: 1, 'p:Ana': 1, chan3: 1 });
f.marcarLeida('p:Ana');
assert.deepStrictEqual(f.sinLeer(log), { chan0: 1, chan3: 1 });

const txt = f.chatATexto(log);
assert(txt.includes('== Privado con Ana ==') && txt.includes('[13:05] Pepe: hola; "qué" tal') && txt.includes('] Yo: -1') && txt.includes('== Canal #galicia =='), txt);
const csv = f.chatACsv(log).split('\r\n');
assert.strictEqual(csv.length, 5);
assert(csv[1].includes('"Pepe";"hola; ""qué"" tal";"2";"-2,5"'), csv[1]);
assert(csv[2].includes('"\'=HYPERLINK('), 'una fórmula que manda alguien por radio no debe ejecutarse en Excel: ' + csv[2]);
assert(csv[3].endsWith('"1,2"'), csv[3]);
console.log('OK conversaciones, sin leer y exportación');

// Sin idioma fijo, la hora sale como la tenga el equipo («01:05 PM») en un panel en español.
for (const js of ['panel-principal.js', 'meshcore-ble-gateway.js'])
  assert.deepStrictEqual(fs.readFileSync(__dirname + '/../bridge/' + js, 'utf8').match(/toLocale(Date|Time)?String\((?!'es-ES')[^)]*\)/g), null, js);
