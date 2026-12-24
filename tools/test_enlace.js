// El cálculo del enlace: qué altura hace falta y cuándo no hay mástil que valga. Se extrae tal cual del panel.
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../bridge/panel-principal.js', 'utf8');
const saca = n => { const i = src.indexOf('function ' + n + '('); return src.slice(i, src.indexOf('\n}', i) + 2); };
const [calcula, sitio] = new Function(saca('calculaEnlace') + saca('sitioRepetidor') + '\nreturn [calculaEnlace, sitioRepetidor];')();

// 10 km de llano: con 6 m la Tierra y la zona de Fresnel ya estorban, aunque en el mapa se vea todo plano.
const llano = Array(101).fill(100);
let r = calcula(llano, 10, 6, 6);
assert(!r.ok && r.km > 4 && r.km < 6 && r.cota === 100, JSON.stringify([r.ok, r.km, r.cota]));
// Lo que propone tiene que bastar, y un metro menos no.
assert(calcula(llano, 10, r.solo1, 6).ok && !calcula(llano, 10, r.solo1 - 1, 6).ok, 'altura propuesta para la tuya');
assert(calcula(llano, 10, 6, r.solo2).ok && !calcula(llano, 10, 6, r.solo2 - 1).ok, 'altura propuesta para la suya');

// Un monte de 1.500 m en medio: ni con 60 m; y señala dónde está lo más alto.
const monte = llano.slice(); monte[70] = 1500;
r = calcula(monte, 50, 6, 6);
assert(!r.ok && r.solo1 > 60 && r.solo2 > 60 && r.altoCota === 1500 && Math.abs(r.altoKm - 35) < 1e-9, JSON.stringify(r.altoKm));

// Con ese monte, el buen sitio es su cima: oye a los dos lados. Con dos montes iguales y un valle en medio no hay ninguno.
r = sitio(monte, 50, 6, 6);
assert(r && r.i === 70 && r.cota === 1500 && r.margen > 0, JSON.stringify(r));
const dos = llano.slice(); dos[30] = dos[70] = 1500; dos[50] = 200;
assert.strictEqual(sitio(dos, 50, 6, 6), null);

// Desde una cumbre se pasa sin problema, y el margen es positivo.
const cumbre = llano.slice(); cumbre[0] = 1200;
r = calcula(cumbre, 30, 6, 12);
assert(r.ok && r.margen > 0 && r.terreno.length === 101, r.margen);
console.log('OK enlace');
