// Cálculos de Analítica que no se ven a simple vista: contadores del repetidor que dan la vuelta o se
// reinician, picos de ruido y tramos con huecos. Se extraen de dashboard.html tal cual están.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../dashboard.html', 'utf8') + '\n' + fs.readFileSync(__dirname + '/../bridge/panel-principal.js', 'utf8');
function extrae(nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  if (i < 0) throw new Error('no encuentro la función ' + nombre);
  let n = 0, k = src.indexOf('{', i);
  for (; k < src.length; k++) { if (src[k] === '{') n++; else if (src[k] === '}') { n--; if (!n) break; } }
  return src.slice(i, k + 1);
}
const nombres = ['mediana', 'percentil', 'deltasRepetidor', 'tramos', 'detectarPicos', 'tendenciaBateria', 'bateriaTxt', 'saltosDe', 'resumenAnuncios', 'porDonde'];
const f = new Function('const BAT_REP={baja:3500,justa:3700};' + nombres.map(extrae).join('\n') + '\nreturn {' + nombres.join(',') + '};')();
const cortas = ['segSordo', 'sinOirEn', 'posSaltos'];
const q = new Function(cortas.map(n => src.match(new RegExp('^const ' + n + '=.*$', 'm'))[0]).join('\n') + '\nreturn {' + cortas.join(',') + '};')();
let fallos = 0;
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FALLO:', msg, '->', JSON.stringify(a), 'esperado', JSON.stringify(b)); fallos++; } };

// ratos sin escuchar: solo cuenta la parte de dentro, y una hora es «sin escuchar» desde la mitad
const mudos = [[0, 1000, 5], [5000, 6800]];
igual([q.segSordo(mudos, 500, 5600), q.segSordo([], 0, 9)], [1100, 0], 'segundos sin escuchar');
igual([q.sinOirEn(mudos, 3600, 7200), q.sinOirEn(mudos, 5001, 9000), q.sinOirEn(mudos, 9000, 9000)], [true, false, false], 'media hora o más');
igual([0, 1, 5, 6, 20, 21, 30, 31, 63].map(q.posSaltos), [0, 1, 1, 2, 4, 5, 5, 6, 6], 'barra de cada número de saltos');

// percentiles
igual(f.percentil([1, 2, 3, 4, 5], .5), 3, 'mediana');
igual(f.percentil([1, 2, 3, 4, 5], .25), 2, 'primer cuartil');
igual(f.percentil([], .5), null, 'vacío');

// cómo te llega un nodo: las copias del mismo anuncio cuentan una vez, por el camino más corto
const hoy = new Date(2026, 9, 28, 15).getTime() / 1000, an = (d, path, snr = 1, hs = 1) => ({ at: hoy - d, path, snr, hs });
let w = f.resumenAnuncios([an(100, 'aa', 1), an(130, 'aabb'), an(160, 'ccaabb'), an(5 * 86400, '', 6), an(20 * 86400, 'aabb'), an(4 * 86400, '', 8), an(3 * 86400, 'aa')], hoy);
igual([w.n, w.directos, w.snr, w.camino.path, w.desde], [5, 2, 7, 'aa', hoy - 20 * 86400], 'anuncios agrupados');
igual(w.dias, [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1], 'uno por día, con cambio de hora en medio');
igual([f.resumenAnuncios([], hoy).n, f.resumenAnuncios([an(0, '')], hoy).camino], [0, undefined], 'sin anuncios y solo directo');

// por dónde entra la red: el último salto; las rutas fijas no cuentan
const pq = (path, hs, snr, rt = 1) => ({ path, hs, snr, rt });
w = f.porDonde([pq('01aa', 1, 10), pq('0102aabb', 2, 12), pq('aabb', 2, 11), pq('cc', 1, -6), pq('', 1, 5), pq('dd', 1, 9, 2), { snr: 3 }]);
igual([w.total, w.filas.map(x => [x.h, x.n, x.pct, x.snr])], [5, [['aabb', 3, 60, 11], ['cc', 1, 20, -6], ['', 1, 20, 5]]], 'el mismo repetidor con 1 y 2 bytes se junta');
w = f.porDonde([pq('aa', 1, 1), pq('aa01', 2, 1), pq('aa02', 2, 1)]);
igual(w.filas.length, 3, 'con dos candidatos no se adivina');


// ¿aguanta la batería? Cada 15 min, con sol de 10 a 18 h; `noche(d)` es a cuánto llega el amanecer del día d
const placa = (nDias, noche, hasta = 24) => { const s = []; for (let d = 0; d < nDias; d++) for (let q = 0; q < 96; q++) { const h = q / 4; if (d === nDias - 1 && h >= hasta) break;
  s.push({ at: new Date(2026, 9, 20 + d, 0, q * 15).getTime() / 1000, bat_mv: Math.round(noche(d) + (h > 10 && h < 18 ? 150 : h <= 10 ? (10 - h) * 5 : 60)) }); } return s; };
const bat = (s, tarde = 0) => f.tendenciaBateria(s, 3700, s[s.length - 1].at + tarde);
let b = bat(placa(8, () => 4000));   // pasa por el cambio de hora de octubre
igual([b.mv, b.min, b.dias], [0, 4000, null], 'se repone cada día');
igual(/aguanta/.test(f.bateriaTxt(b)), true, 'texto de que aguanta');
b = bat(placa(8, d => 4000 - 30 * d));
igual([b.mv, b.min, b.dias], [-30, 3790, 3], 'baja 30 mV por noche: 90 mV hasta 3,70 V');
igual(f.bateriaTxt(b), 'Cada amanecer llega con 30 mV menos: el sol no repone lo que gasta. A este ritmo estará a 3,70 V en unos 3 días.', 'texto de que no aguanta');
b = bat(placa(6, d => 4000 - 30 * d, 6));
igual([b.mv, b.noches], [-30, 5], 'la mañana de hoy a medias no cuenta');
igual(bat(placa(2, () => 4000)), null, 'con dos noches no se dice nada');
igual(bat(placa(8, () => 4000), 3 * 86400), null, 'medidas de hace tres días: tampoco');
igual(bat(placa(8, d => 3690 - 30 * d)).dias, null, 'ya por debajo: no hay cuenta atrás');

// contadores del repetidor
const m = (at, up, o) => Object.assign({ at, uptime: up, recv_flood: 0, recv_direct: 0, dups_flood: 0, dups_direct: 0, airtime_rx: 0, airtime_tx: 0 }, o);
let d = f.deltasRepetidor([
  m(0, 100, { recv_flood: 10, recv_direct: 5, dups_flood: 65530, airtime_rx: 10, airtime_tx: 1 }),
  m(900, 1000, { recv_flood: 30, recv_direct: 9, dups_flood: 4, dups_direct: 2, airtime_rx: 40, airtime_tx: 3 }),
]);
igual(d.length, 1, 'un par de medidas, una diferencia');
igual([d[0].flood, d[0].direct, d[0].dup, d[0].rx, d[0].tx, d[0].up], [20, 4, 12, 30, 2, 900], 'diferencias (con vuelta de u16 en duplicados)');
igual(f.deltasRepetidor([m(0, 5000, {}), m(900, 50, {})]).length, 0, 'reinicio del repetidor: no se compara');
igual(f.deltasRepetidor([m(0, 100, {}), m(9000, 9100, {})]).length, 0, 'hueco de más de 2 h: no se compara');
d = f.deltasRepetidor([m(0, 100, { recv_flood: 50 }), m(900, 1000, { recv_flood: 10 })]);
igual(d[0].flood, null, 'un contador de 32 bits que baja no inventa números');

// tramos
const t = f.tramos([{ at: 0 }, { at: 100 }, { at: 5000 }, { at: 5100 }], 1000);
igual(t.map(x => x.length), [2, 2], 'tramos separados por un hueco');

// picos de ruido
const T = 1800000000;
const realNow = Date.now; Date.now = () => T * 1000;
const hist = [];
for (let i = 0; i < 30; i++) hist.push({ at: T - 86400 + i * 900, noise_floor: -112 });
hist[10].noise_floor = -103; hist[11].noise_floor = -104;      // un mismo pico (seguidos)
hist[25].noise_floor = -105;                                    // otro pico, más tarde
let r = f.detectarPicos(hist);
igual(r.base, -112, 'ruido normal');
igual(r.picos.length, 2, 'dos picos');
igual(r.picos[0].v, -103, 'el mayor primero');
igual(f.detectarPicos(hist.slice(0, 4)).picos.length, 0, 'con pocas medidas no se afirma nada');
Date.now = realNow;

if (fallos) process.exit(1);
console.log('OK');
