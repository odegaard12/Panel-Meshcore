// node test_panel_pull.js — un mensaje que llega por el puente tiene que acabar en el chat.
// (Desde la 1.34.5 pullMessages lanzaba «wNodes.indexOf is not a function» y se perdía cada mensaje.)
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, 'panel-principal.js'), 'utf8');
const ini = src.indexOf('async function pullMessages(node){');
assert(ini > 0, 'no encuentro pullMessages');
let prof = 0, fin = -1;
for (let i = src.indexOf('{', ini); i < src.length; i++) {
  if (src[i] === '{') prof++;
  if (src[i] === '}' && --prof === 0) { fin = i + 1; break; }
}
const codigo = src.slice(ini, fin);

const nodo = { info: { name: 'MeshCore-PRUEBA' }, drainMessages: async () => [
  { kind: 'CHAN', channel: 0, ts: 1700000000, text: 'hola desde el canal publico', snr: 5 },
  { kind: 'PLAIN', from: 'abcdef123456', ts: 1700000001, text: 'privado de prueba' }] };
const chat = [];
const f = new Function('WIOS', 'wNodes', 'seenMsgs', 'chatAdd', 'nombreContacto', 'pintarContactos',
  'respuestaRepetidor', '$', 'updateChatBadge', 'notifyNewMessage', 'window', 'unreadChat',
  codigo + '; return pullMessages;')(
  [1, 2, 3, 4], { 1: null, 2: nodo, 3: null, 4: null }, new Set(),
  (...a) => chat.push(a), () => 'Alguien', () => {}, () => {},
  () => ({ classList: { contains: () => true } }), () => {}, () => {}, {}, 0);

(async () => {
  await f(nodo);
  assert.strictEqual(chat.length, 2, 'los dos mensajes tienen que llegar al chat: ' + chat.length);
  assert.strictEqual(chat[0][6], 'chan0');
  assert.strictEqual(chat[1][6], 'priv');
  await f(nodo);   // el mismo mensaje no se duplica
  assert.strictEqual(chat.length, 2);
  console.log('OK pullMessages: los mensajes llegan al chat');
})().catch(e => { console.error(e); process.exit(1); });
