// wioRevision: avisos de configuracion (se carga el JS del panel con un DOM minimo)
global.window={}; global.document={getElementById:()=>null,addEventListener(){}}; global.localStorage={getItem:()=>null,setItem(){}};
let src=require('fs').readFileSync(__dirname+'/meshcore-ble-gateway.js','utf8');
const i=src.indexOf('const FW_ULTIMO'), j=src.indexOf('window.wioRevisar=');
const k=src.indexOf('window.wioRevision='); 
const f=new Function('window','const verNum=s=>{const m=/(\\d+)\\.(\\d+)\\.(\\d+)/.exec(s||"");return m?(+m[1])*1e6+(+m[2])*1e3+(+m[3]):null;};'+src.slice(k,j)+';');
f(window);
const ok=(a,b)=>{ if(!a) {console.error('FALLA',b); process.exit(1);} };
ok(window.wioRevision({lat:0,lon:0,tx_power:10,max_tx_power:22},{version:'v1.19.0',path_hash_mode:1}).length===0,'sin posicion no es un fallo');
ok(window.wioRevision({lat:42,lon:-8,tx_power:10,max_tx_power:22},{version:'v1.19.0',path_hash_mode:0}).length===1,'hash 1 byte');
ok(window.wioRevision({lat:42,lon:-8,tx_power:22,max_tx_power:22},{version:'v1.18.0',path_hash_mode:1}).length===0,'limpio');
const u=window.wioUbicacion;
ok(!u({lat:0,lon:0,loc_anuncio:0,loc_telemetria:0}).mal&&!u({lat:0,lon:0,loc_anuncio:0,loc_telemetria:0}).guardada,'no comparte');
ok(u({lat:42,lon:-8,loc_anuncio:0,loc_telemetria:0}).guardada,'guardada sin enviar');
ok(u({lat:0,lon:0,loc_anuncio:1,loc_telemetria:0}).mal,'con GPS comparte aunque no haya posicion guardada');
ok(u({lat:0,lon:0,loc_anuncio:0,loc_telemetria:2}).mal,'por telemetria');
console.log('OK revision');
