// Conversaciones, sin leer y exportación del chat (funciones puras de panel-principal.js).
// El destino de un privado se compara entero: «· a Ana» no es «· a Anabel» (1.30.1: borrar el chat de Ana borraba lo de Anabel).
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../bridge/panel-principal.js', 'utf8').replace(/\r\n/g, '\n');
const trozo = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert(i > 0 && j > i, 'no encuentro ' + a); return src.slice(i, j); };
const guardado = {}, agenda = [];
const localStorage = { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; } };
const red = [];
const f = new Function('localStorage', 'WIOS', 'contactosChat', 'nodosUnidos', 'const REPEATER_POS=[42.6,-8.7], esMio=n=>n==="YO", $=()=>({}), rehacerChat=()=>{};' + trozo('const ZONAS=[', '// Sin elección guardada') + 'const loadChatLog=()=>JSON.parse(localStorage.getItem("log")), leeLocal=k=>JSON.parse(localStorage.getItem(k)), guardaLocal=(k,v)=>localStorage.setItem(k,JSON.stringify(v));' +
  trozo('// Una conversación es', 'function etiquetaDia') + trozo('const textoSaltos=', 'function datosHtml') + trozo('function chatATexto', 'function abrirExportar') + trozo('const CABEN_WIO=', 'function ratoSordo') +
  'return {ratosMudos,textoSordo,resumenSordo,situador,verZona:(z,l)=>{ zonaChat=z; situa=situador(l); return l.filter(seVe).map(e=>e.text); },mirarRepes,nombreConv,destinoDe,convDe,nombreCanal,sinLeer,marcarLeida,chatATexto,chatACsv};')(localStorage, [1, 2], () => agenda, () => red);


// Zona de un mensaje: la del primer repetidor conocido; si no, la de otros mensajes suyos. Lo tuyo, los privados y lo que te menciona se ven siempre.
red.push({ advType: 2, pubkey: 'aa01', lat: 41.1, lon: -8.6, dist: 1 }, { advType: 2, pubkey: 'bb01', lat: 43.3, lon: -8.4, dist: 1 }, { advType: 2, pubkey: 'cc01', lat: 43.5, lon: -5.6, dist: 1 },
  { advType: 2, pubkey: 'dd01', lat: 41.1, lon: -8.6, dist: 1 }, { advType: 2, pubkey: 'dd02', lat: 43.3, lon: -8.4, dist: 1 }, { advType: 1, pubkey: 'ee01', lat: 43.3, lon: -8.4, dist: 1 });
const ch = (text, camino, mas) => ({ cls: 'in', kind: 'chan0', text, hops: 3, ...(camino ? { camino } : {}), ...mas });
const zl = [ch('Rui: 1', 'aa01 bb01'), ch('Rui: 2'), ch('Uxia: 3', '9999 bb01'), ch('Pelayo: 4', 'cc01'), ch('Nadie: 5', 'dd ee01'), ch('Cerca: 6', '', { hops: 0 }), ch('Rui: 7 @[YO]', 'aa01'),
  { cls: 'out', kind: 'chan0', text: '8' }, { cls: 'in', kind: 'priv', who: 'Rui', text: '9' }];
const deZona = f.situador(zl), solo = z => f.verZona(z, zl).map(t => t.match(/\d/)[0]).join('');
assert.deepStrictEqual(zl.map(deZona), ['por', 'por', 'gal', 'ast', '', 'gal', 'por', '', '']);
assert.deepStrictEqual(['', 'gal', 'esp', 'por'].map(solo), ['123456789', '36789', '346789', '12789']);
f.verZona('', zl);
// Horas sin radio en 7 días: lo de antes no cuenta, y de un rato a caballo solo la parte de dentro.
const hoy = 1e9, dia_ = 86400;
// Lo que el WIO guardó y entregó después no se anuncia como perdido; lo mío enviado no cuenta como oído.
assert.deepStrictEqual(f.ratosMudos([[10, 20], [30, 40]], [{ cls: 'in', at: 15000 }, { cls: 'out', at: 35000 }]), [[30, 40]]);
// Con la memoria del WIO llena (256) sí se dice, aunque llegaran mensajes: los primeros se perdieron.
assert.deepStrictEqual(f.ratosMudos([[10, 20, 255], [30, 40, 256]], [{ cls: 'in', at: 15000 }, { cls: 'in', at: 35000 }]), [[30, 40, 256]]);
assert(/se le llenó la memoria/.test(f.textoSordo([30, 40, 256])) && /no llegó nada/.test(f.textoSordo([10, 20, 0])));
assert(f.resumenSordo([[hoy - 5400, hoy - 1800, 218]], hoy).endsWith('218 mensajes; le caben 256.') && !/guardado de una vez/.test(f.resumenSordo([[hoy - 5400, hoy - 1800]], hoy)));
assert(f.resumenSordo([], hoy).startsWith('Ningún rato'));
assert(f.resumenSordo([[hoy - 9 * dia_, hoy - 8 * dia_], [hoy - 8 * dia_, hoy - 7 * dia_ + 3600], [hoy - 5400, hoy - 1800]], hoy).startsWith('2 h en 2 ratos.'));
assert(f.resumenSordo([[hoy - 1500, hoy]], hoy).startsWith('25 min en 1 rato.'));
// De un repetidor que no está en la agenda, la zona sale de los que van pegados a él: dos veces o más y 4 de cada 5 iguales.
guardado['meshcore-juntos'] = JSON.stringify({ f001: { aa01: 4, cc01: 1 }, f002: { aa01: 1 }, f003: { aa01: 1, bb01: 1 }, f004: { '9999': 9 } });
assert.deepStrictEqual(['f001', 'f002', 'f003', 'f004', 'f001 bb01'].map((c, i) => f.situador([ch('X' + i + ': a', c)])(ch('X' + i + ': a', c))), ['por', '', '', '', 'por']);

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
guardado['meshcore-canales'] = JSON.stringify({ 2: { 0: 'Public', 3: '#sierra' } });
assert.strictEqual(f.nombreCanal('chan3'), '#sierra');

// Sin leer: cuenta por conversación; leer una no toca las otras.
guardado['meshcore-chat-visto'] = String(at);
assert.deepStrictEqual(f.sinLeer(log), { chan0: 1, 'p:Ana': 1, chan3: 1 });
f.marcarLeida('p:Ana');
assert.deepStrictEqual(f.sinLeer(log), { chan0: 1, chan3: 1 });

const txt = f.chatATexto(log);
assert(txt.includes('== Privado con Ana ==') && txt.includes('[13:05] Pepe: hola; "qué" tal') && txt.includes('] Yo: -1') && txt.includes('== Canal #sierra =='), txt);
const csv = f.chatACsv(log).split('\r\n');
assert.strictEqual(csv.length, 5);
assert(csv[1].includes('"Pepe";"hola; ""qué"" tal";"2";"-2,5"'), csv[1]);
assert(csv[2].includes('"\'=HYPERLINK('), 'una fórmula que manda alguien por radio no debe ejecutarse en Excel: ' + csv[2]);
assert(csv[3].endsWith('"1,2"'), csv[3]);
// Dos que se llaman igual: cada uno su conversación. Uno solo, la de siempre (y lo leído sigue leído).
const pv = (cls, quien, pk, mas) => ({ cls, kind: 'priv', who: cls === 'in' ? quien : null, ...(cls === 'out' ? { a: quien } : {}), pk, text: 'x', at, rxat: at, ...mas });
const dos = [pv('in', 'Ana', 'a1b2c3d4e5f6'), pv('out', 'Ana', 'a1b2c3d4e5f6'), pv('in', 'Eva · a Ana ', 'ffff00001111'), pv('out', 'Eva · a Ana ', 'ffff00001111', { meta: 'x · a Eva · a Ana ' })];
f.mirarRepes(dos);
assert.deepStrictEqual(dos.map(f.convDe), ['p:Ana', 'p:Ana', 'p:Eva · a Ana ', 'p:Eva · a Ana '], 'nombre con espacio o con «· a » dentro');
agenda.push({ name: 'Ana', pubkey: '99887766aabb' + '0'.repeat(52) });
f.mirarRepes(dos);
const [una, otra] = [f.convDe(dos[0]), f.convDe(pv('in', 'Ana', '99887766aabb'))];
assert.notStrictEqual(una, otra);
assert.strictEqual(f.convDe(dos[1]), una, 'lo que le mando a Ana va con lo que me dice ella');
assert.strictEqual(f.nombreConv(una), 'Ana (a1b2)');
guardado['meshcore-chat-leido'] = JSON.stringify({ base: 1, 'p:Ana': at });
assert.deepStrictEqual(f.sinLeer([dos[0]]), {}, 'lo ya leído no vuelve a salir como nuevo al separarse');
assert(f.chatATexto(dos).includes('== Privado con Ana (a1b2) =='));
console.log('OK conversaciones, sin leer y exportación');

// Sin idioma fijo, la hora sale como la tenga el equipo («01:05 PM») en un panel en español.
for (const js of ['panel-principal.js', 'meshcore-ble-gateway.js'])
  assert.deepStrictEqual(fs.readFileSync(__dirname + '/../bridge/' + js, 'utf8').match(/toLocale(Date|Time)?String\((?!'es-ES')[^)]*\)/g), null, js);
