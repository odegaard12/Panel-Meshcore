// node test_panel_pull.js — lo que recoge la Raspberry acaba en el chat una sola vez, y las respuestas de consola no.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, 'panel-principal.js'), 'utf8').replace(/\r\n/g, '\n');
const trozo = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert(i > 0 && j > i, 'no encuentro ' + a); return src.slice(i, j); };
const codigo = trozo('let msgSeq=null;', '(async function sincronizarServidor');

const crear = (local, servidor, enChat) => {
  const est = { log: local, chat: [], cli: [], avisos: 0, posts: [], rehecho: 0, entregado: null };
  const srv = async (ruta, metodo, cuerpo) => { if (metodo === 'POST') { est.posts.push(...cuerpo.entries); return { ok: true }; } return servidor(ruta); };
  const f = new Function('est', 'srv', '$', 'CSS', 'window',
    'let historial=[{text:"viejo"}]; const chatBusca="", caja={}, guardaLocal=(k,v)=>{caja[k]=v;}, leeLocal=k=>caja[k], nombreCanal=k=>k, CHAT_LOG_MAX=300, loadChatLog=()=>est.log.slice(), saveChatLog=l=>{est.log=l;}, rehacerChat=()=>{est.rehecho++;},' +
    'notifyNewMessage=()=>{est.avisos++;}, seVe=e=>!/^Rui/.test(e.text),' +
    'respuestaRepetidor=m=>est.cli.push(m), chatAdd=(cls,who,text,meta,p,dk,kind,at,extra,subir)=>{est.chat.push(text); est.log.push({cls,who,text,meta,kind,at,...extra}); est.subir=subir;};' +
    codigo + ';return {sincronizarChat,recogerMensajes,buscado:()=>historial.map(x=>x.text)};');
  const acuse = { classList: { add() {} }, set textContent(t) { est.entregado = t; } };
  return [est, f(est, srv, s => s.includes('acuse') ? acuse : { classList: { contains: () => enChat } }, { escape: x => x }, {})];
};
const e = (at, text, mas = {}) => ({ cls: 'in', who: 'Canal 0', kind: 'chan0', at, text, ...mas });

(async () => {
  // Al abrir: manda la Raspberry. Lo borrado allí no vuelve; un envío que no se guardó, sí sube.
  let [est, p] = crear([e(10, 'borrado en otro sitio'), e(20, 'mío viejo', { cls: 'out', who: null }), e(90, 'mío sin subir', { cls: 'out', who: null })],
    ruta => ruta === '/chat' ? { log: [e(60, 'nuevo'), e(40, 'ya leído')], seq: 7, borrado: 80 }
      : { seq: 9, resync: false, mensajes: [{ seq: 8, idx: 2, entrada: e(100, 'recién llegado') }, { seq: 9, cli: true, de: 'ab', texto: '-> ok' }] }, false);
  await p.sincronizarChat();
  assert.deepStrictEqual(est.log.map(x => x.text), ['ya leído', 'nuevo', 'mío sin subir']);
  assert.deepStrictEqual(est.posts.map(x => x.text), ['mío sin subir']);
  assert.deepStrictEqual(p.buscado().sort(), ['mío sin subir', 'nuevo', 'ya leído'], 'con la búsqueda abierta, también se pone al día');
  await p.recogerMensajes(9);
  assert.deepStrictEqual(est.chat, ['recién llegado']);
  assert.deepStrictEqual(est.cli, [{ from: 'ab', text: '-> ok' }]);
  assert.strictEqual(est.subir, false, 'no se devuelve a la Raspberry lo que ella ha dado');
  assert.strictEqual(est.avisos, 1);
  await p.recogerMensajes(9);
  assert.strictEqual(est.chat.length, 1, 'sin novedades no se repite');

  // Al volver de un rato sin radio se relee el chat, para que salga el aviso.
  let leidas=0;
  [est, p] = crear([], ruta => ruta === '/chat' ? (leidas++, { log: [], seq: 5, borrado: 0, sordo: leidas>1 ? [[1, 2000]] : [] }) : { seq: 6, sordo: 2000, resync: false, mensajes: [] }, false);
  await p.sincronizarChat();
  await p.recogerMensajes(6);
  assert.strictEqual(leidas, 2);
  await p.recogerMensajes(6);
  assert.strictEqual(leidas, 2, 'una vez vale');

  // Uno de una zona que no se quiere ver: se guarda, con su camino, pero no suena.
  [est, p] = crear([], ruta => ruta === '/chat' ? { log: [], seq: 1, borrado: 0 }
    : { seq: 2, resync: false, mensajes: [{ seq: 2, entrada: e(100, 'Rui: olá', { camino: 'aa01 bb01' }) }] }, false);
  await p.sincronizarChat();
  await p.recogerMensajes(2);
  assert.deepStrictEqual([est.log[0].camino, est.avisos], ['aa01 bb01', 0]);

  // Historial lleno: lo que la Raspberry ya soltó por viejo no se le vuelve a subir.
  const lleno = Array.from({ length: 2000 }, (_, i) => e(1000 + i, 'm' + i));
  [est, p] = crear([e(500, 'mío de hace mucho', { cls: 'out', who: null }), e(500, 'privado viejo', { cls: 'out', who: null, kind: 'priv' }), e(9000, 'mío de ahora', { cls: 'out', who: null })],
    ruta => ({ log: lleno, seq: 1, borrado: 0 }), false);
  await p.sincronizarChat();
  assert.deepStrictEqual(est.posts.map(x => x.text), ['privado viejo', 'mío de ahora']);

  // Mi propio envío vuelve como novedad: no se duplica, y el acuse se pinta.
  const mio = e(95, 'hola', { cls: 'out', who: null, kind: 'priv', ack: '01020304' });
  [est, p] = crear([mio], ruta => ruta === '/chat' ? { log: [mio], seq: 1, borrado: 0 }
    : { seq: 3, resync: false, mensajes: [{ seq: 2, entrada: mio }, { seq: 3, ack: '01020304', entregado: 1800 }] }, true);
  await p.sincronizarChat();
  await p.recogerMensajes(3);
  assert.strictEqual(est.chat.length, 0);
  assert.strictEqual(est.entregado, '✓ entregado en 1,8 s');
  assert.strictEqual(est.log[0].entregado, 1800);
  console.log('OK el chat del panel sigue al de la Raspberry');
})().catch(x => { console.error(x); process.exit(1); });
