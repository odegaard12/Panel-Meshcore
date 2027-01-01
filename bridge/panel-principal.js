const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));
// Todo texto que venga de la radio (nombres de nodo, pubkeys) pasa por aqui
// antes de acabar en HTML: el nombre lo elige quien emite, no nosotros.
const txtMHz=f=>Number(f).toLocaleString('es-ES',{minimumFractionDigits:3,maximumFractionDigits:4})+' MHz';
const txtBat=(p,mv)=>p+'\u00a0% ('+(mv/1000).toFixed(2).replace('.',',')+'\u00a0V)';
const txtRadio=r=>String(r.bw).replace('.',',')+' / SF'+r.sf+' / CR'+r.cr;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Todo lo propio de cada despliegue (nombres, posiciones, enlaces) vive en
// config.js, que no va al repo: ver config.example.js. Sin él, valores neutros.
const CFG=Object.assign({
  titulo:'Mesh<span>Core</span> Panel', subtitulo:'Panel de equipos', lugar:'', terminalUrl:'',
  repetidor:{nombre:'MI-REPETIDOR', lat:40.4168, lon:-3.7038, antena:'', banda:'EU868'},
  wios:{1:{nombre:'MeshCore-WIO1', sitio:'Casa 1', lat:40.42, lon:-3.70}, 2:{nombre:'MeshCore-WIO2', sitio:'Casa 2', lat:40.41, lon:-3.71}},
  infra:[], mapaZoom:10, comunidadHtml:'', notasHtml:''
}, window.PANEL_CONFIG||{});
// Hasta 4 dispositivos. 1 y 2 vienen de config.js; 3 y 4 se añaden desde el panel
// (Gestión > Dispositivos) y su nombre y dirección los guarda la Raspberry.
const WIOS=[1,2,3,4];
for(const i of [3,4]) if(!CFG.wios[i]) CFG.wios[i]={nombre:'MeshCore-WIO'+i, sitio:'Casa '+i, lat:CFG.repetidor.lat+0.004*(i-2), lon:CFG.repetidor.lon+0.004};
const DEVS={};   // dispositivos que la Raspberry tiene guardados (por hueco)
const activo=i=>i<=2||!!DEVS[i];
const COL_WIO={1:'#3fd67a',2:'#4aa3ff',3:'#f2b23a',4:'#c78bff'};
const REPEATER_POS=[CFG.repetidor.lat, CFG.repetidor.lon];
const REP_NOMBRE=CFG.repetidor.nombre;
const PANEL_VERSION='1.65.0';
$('#panelVersion').textContent='v'+PANEL_VERSION;
// Sin config.js propio el panel funciona, pero con nombres de ejemplo que no
// cuadran con ninguna radio: avisarlo para que no parezca un fallo.
if(!window.PANEL_CONFIG || REP_NOMBRE==='MI-REPETIDOR') $('#cfgAviso').hidden=false;
// Puntos de partida de los WIO (arrastra la chincheta al sitio exacto: queda en
// este navegador y NO se emite por radio).
const NODE_SITES=Object.fromEntries(WIOS.map(i=>[i,{label:CFG.wios[i].sitio, lat:CFG.wios[i].lat, lon:CFG.wios[i].lon}]));
// Infraestructura ajena de referencia; la primera es el objetivo de enlace.
const INFRA=CFG.infra;
// Nombres propios (los WIO y el repetidor) para marcarlos como "tuyos".
const MIOS=[REP_NOMBRE, ...WIOS.map(i=>CFG.wios[i].nombre)].map(x=>String(x).toLowerCase());
// El nombre exacto, con o sin «MeshCore-»: con que acabara igual, un extraño salía como tuyo y desaparecía de la lista.
const esMio=n=>{ n=String(n||'').toLowerCase().replace(/^meshcore-/,''); return !!n&&MIOS.some(m=>m.replace(/^meshcore-/,'')===n); };
(function aplicarConfig(){
  $('#cfg-titulo').innerHTML=CFG.titulo;
  $('#cfg-subtitulo').textContent=CFG.subtitulo;
  document.title=CFG.titulo.replace(/<[^>]+>/g,'');
  // El terminal (7443) solo existe en la red de casa: por el dominio externo no se ofrece un enlace roto.
  window.terminalAccesible=()=>{ try{ return !!CFG.terminalUrl && new URL(CFG.terminalUrl).hostname===location.hostname; }catch(e){ return false; } };
  if(window.terminalAccesible()){ const t=$('#cfg-terminal'); t.href=CFG.terminalUrl; t.hidden=false; }
  $$('.cfg-rep').forEach(e=>e.textContent=REP_NOMBRE);
  WIOS.forEach(i=>$$('.cfg-wio'+i).forEach(e=>e.textContent=CFG.wios[i].nombre));
  $$('.cfg-lugar').forEach(e=>e.textContent=CFG.lugar);
  $('#cfg-coords').textContent=REPEATER_POS[0].toFixed(5)+', '+REPEATER_POS[1].toFixed(5);
  if(CFG.repetidor.antena) $('#mapAnt').textContent=CFG.repetidor.antena;
  if(CFG.comunidadHtml) $('#cfg-comunidad').innerHTML=CFG.comunidadHtml;
  if(CFG.notasHtml){ $('#red-notas').innerHTML=CFG.notasHtml; }
})();

// Distancia en km entre dos puntos (haversine)
function bearingDeg(a,b){
  const r=x=>x*Math.PI/180, dLon=r(b[1]-a[1]);
  const y=Math.sin(dLon)*Math.cos(r(b[0]));
  const x=Math.cos(r(a[0]))*Math.sin(r(b[0]))-Math.sin(r(a[0]))*Math.cos(r(b[0]))*Math.cos(dLon);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
}
function rumbo(d){
  const dirs=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSO','SO','OSO','O','ONO','NO','NNO'];
  return dirs[Math.round(d/22.5)%16];
}
function distKm(a,b){
  const R=6371, rad=x=>x*Math.PI/180;
  const dLat=rad(b[0]-a[0]), dLon=rad(b[1]-a[1]);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2;
  return R*2*Math.asin(Math.sqrt(h));
}

// Declarados aqui arriba a proposito: el mapa (refreshMarkers/placeMarker) los
// consulta al arrancar, y al ser const daban ReferenceError por zona muerta
// temporal, lo que mataba el resto del script y dejaba los botones sin listener.
const wNodes={1:null,2:null,3:null,4:null};
const leeLocal=k=>{ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } };
const guardaLocal=(k,v)=>{ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){} };
let fichas={}, fichasOk=false;   // lo que has apuntado tú de cada nodo, por su clave (ver «Nodos»)
const fichaDe=pk=>fichas[pk]||{}, nombreVisto=n=>fichaDe(n.pubkey).apodo||n.name||'(sin nombre)';

// ============ Pestañas ============
let unreadChat=0;
function showTab(name){
  if(name==='red') name='dudas';   // enlaces viejos
  if(name==='mapa'){ name='equipos'; setTimeout(()=>document.querySelector('.devTab[data-dev="mapa"]')?.click(),0); }
  document.querySelectorAll('nav.tabs button').forEach(b=>{ const on=b.dataset.tab===name; b.classList.toggle('on',on); b.setAttribute('aria-current',on?'page':'false'); });
  document.querySelectorAll('.tabview').forEach(v=>v.classList.toggle('on',v.id==='tab-'+name));
  document.body.dataset.tab=name;
  if(name==='chat'){ fitChatCardToViewport(); requestAnimationFrame(()=>rehacerChat()); }
  // Un solo mapa (el completo, con sus capas y herramientas): vive en el
  // Panel y se lleva al Chat cuando se abre.
  if(name==='equipos'||name==='chat'){
    const destino=document.getElementById('tab-'+name), m=$('#map');
    if(m && m.parentNode!==destino) destino.prepend(m);
    setTimeout(pintarEqMap,30);
  }
  if(name==='stats'){ statsAnimaKpis=true; renderStats(true); pintarHistoricoRak(); }
  if(name==='gestion') gestionAlAbrir();
  if(name==='nodos'){ pintarNodos(); if(Date.now()-aireLeido>300000) srv('/vecinos','GET').then(ponerNuevos); }
  updateChatBadge();   // el título de la pestaña del navegador dice dónde estás
  try{ history.replaceState(null,'',name==='equipos'?location.pathname+location.search:'#'+name); }catch(e){}
}
// Al recargar se vuelve a la pestaña en la que estabas (va en la URL: #mapa…).
window.addEventListener('load',()=>{
  const t=(location.hash||'').slice(1);
  if(t && (t==='red'||document.querySelector('nav.tabs button[data-tab="'+t+'"]'))) showTab(t);
  cargarFichas();
});
function fitChatCardToViewport(){
  const card=$('.chatcard');
  if(!card||innerWidth<=860) return;   // en el teléfono manda la hoja: esto le quitaba la altura elegida al abrir el teclado
  const top=card.getBoundingClientRect().top;
  card.style.height=Math.max(500,window.innerHeight-top-16)+'px';
}
window.addEventListener('resize',()=>{
  if($('#tab-chat').classList.contains('on')) fitChatCardToViewport();
});
const TITULO_BASE=document.title;
function updateChatBadge(){
  // Con la pestaña del navegador en segundo plano, el numero se ve en el titulo.
  const t=$('nav.tabs button.on[data-tab]')?.firstChild.textContent;
  document.title=(unreadChat>0?'('+unreadChat+') ':'')+(t&&t!=='Panel'?t+' · ':'')+TITULO_BASE;
  const b=$('#chatBadge');
  if(unreadChat>0){ b.style.display='inline-block'; b.textContent=unreadChat>99?'99+':unreadChat; }
  else b.style.display='none';
}
document.querySelectorAll('nav.tabs button').forEach(b=>b.onclick=()=>{
  const h=$('#mapHint'); if(h&&!placingIdx&&!measuring) h.hidden=true;   // el aviso de una pestaña no se queda en la siguiente
  showTab(b.dataset.tab); });

// ============ Estado persistente de cada nodo ============
// Guarda lo último visto de cada WIO para poder mirar el estado sin conectar.
function saveNodeState(idx,data){
  const prev=loadNodeState(idx)||{};
  try{ localStorage.setItem('meshcore-w'+idx+'-state',JSON.stringify({...prev,...data,seen:Date.now()})); }catch(e){}
}
function loadNodeState(idx){
  try{ return JSON.parse(localStorage.getItem('meshcore-w'+idx+'-state')||'null'); }
  catch(e){ return null; }
}
function duracionTxt(s){
  if(s<60) return s+' s';
  if(s<3600) return Math.floor(s/60)+' min';
  if(s<86400) return Math.floor(s/3600)+' h';
  const d=Math.floor(s/86400);
  return d+(d===1?' día':' días');
}
function humanAgo(ts){
  if(!ts) return 'nunca';
  const s=Math.floor((Date.now()-ts)/1000);
  // La hora de un anuncio la pone el reloj del OTRO nodo: si lo tiene
  // adelantado sale en el futuro ("hace -74116 s"). Se dice tal cual.
  if(s<-120) return 'reloj del nodo adelantado '+duracionTxt(-s);
  if(s<5) return 'ahora';
  return 'hace '+duracionTxt(s);
}

// ================= MAP =================
// Arranca alrededor del repetidor; "Ver todo" enseña la red entera.
const map=L.map('map',{scrollWheelZoom:true,zoomControl:true}).setView(REPEATER_POS,CFG.mapaZoom);
// «Corriente» en los enlaces (idea de clarared.es): las rayas avanzan por el enlace, hacia el repetidor.
// Se puede apagar con el botón del mapa; con «reducir movimiento» del sistema nunca se anima.
(function(){
  let on=true; try{ on=localStorage.getItem('mc-flujo')!=='0'; }catch(e){}
  const aplicar=()=>document.body.classList.toggle('sin-flujo',!on);
  aplicar();
  document.addEventListener('visibilitychange',()=>document.body.classList.toggle('pestana-oculta',document.hidden));
  const Flujo=L.Control.extend({onAdd(){
    const b=L.DomUtil.create('button','flujoBtn'); b.type='button'; b.textContent='≋';
    const pon=()=>{ b.setAttribute('aria-pressed',on); const t=on?'Enlaces animados: pulsa para pararlos':'Enlaces quietos: pulsa para animarlos'; b.title=t; b.setAttribute('aria-label',t); };
    pon(); L.DomEvent.disableClickPropagation(b);
    b.onclick=()=>{ on=!on; try{ localStorage.setItem('mc-flujo',on?'1':'0'); }catch(e){} aplicar(); pon(); };
    return b;
  }});
  new Flujo({position:'topleft'}).addTo(map);
})();
window.map=map;
// Fondo oscuro por defecto (el claro de OSM deslumbraba junto al panel), con
// selector para calles, satelite o relieve; se recuerda la eleccion.
const ESRI='&copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>', OSM='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const FONDOS={
  // CARTO ya pide clave de API; el gris oscuro de Esri no, y trae rotulos aparte.
  'Oscuro':L.layerGroup([
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {attribution:ESRI+', HERE, Garmin, '+OSM,maxZoom:16}),
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {maxZoom:16,pane:'overlayPane'})]),
  'Calles':L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    // Sin remitente OpenStreetMap contesta «Access denied»; la cabecera del panel (same-origin) lo quita.
    {attribution:OSM,maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin'}),
  'Satélite':L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {attribution:ESRI+', Maxar, Earthstar Geographics',maxZoom:19}),
  'Relieve':L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    {attribution:OSM+', SRTM · &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)',maxZoom:17}),
};
let fondoGuardado='Oscuro';
try{ const f=localStorage.getItem('meshcore-map-fondo'); if(f && FONDOS[f]) fondoGuardado=f; }catch(e){}
map.attributionControl.setPrefix(false);
FONDOS[fondoGuardado].addTo(map);
L.control.layers(FONDOS,null,{position:'topright'}).addTo(map);
map.on('baselayerchange',e=>{ try{ localStorage.setItem('meshcore-map-fondo',e.name); }catch(err){} });
// Iconos propios: iguales en todos los aparatos y del color del texto que los rodea.
const ICONOS={
  repetidor:'<path d="M8 7.2V14M5.4 14h5.2M5.6 9.4a3.4 3.4 0 0 1 0-4.8M10.4 4.6a3.4 3.4 0 0 1 0 4.8M3.5 11.5a6.4 6.4 0 0 1 0-9M12.5 2.5a6.4 6.4 0 0 1 0 9"/><circle cx="8" cy="7" r="1.3" class="ll"/>',
  wio:'<path d="M4.5 4.5h7v10h-7zM10 4.5v-3M6.6 7h2.8M6.6 11.8h2.8"/>',
  persona:'<circle cx="8" cy="5" r="2.7"/><path d="M2.8 14c.5-3 2.5-4.4 5.2-4.4s4.7 1.4 5.2 4.4"/>',
  sala:'<path d="M2 3h12v8H7.5L4.5 13.8V11H2z"/>',
  sensor:'<path d="M6.4 9.2V3.4a1.6 1.6 0 0 1 3.2 0v5.8a3 3 0 1 1-3.2 0z"/><circle cx="8" cy="11.6" r="1" class="ll"/>',
  torre:'<path d="M8 2 4 14M8 2l4 12M5.6 9.5h4.8M6.8 6h2.4"/>',
  nodo:'<circle cx="8" cy="8" r="4"/>',
};
const icono=n=>'<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">'+(ICONOS[n]||ICONOS.nodo)+'</svg>';
const TIPOS_NODO={0:['nodo','Nodo'],1:['persona','Persona'],2:['repetidor','Repetidor'],3:['sala','Sala'],4:['sensor','Sensor']};
const tipoNodo=t=>TIPOS_NODO[t]||TIPOS_NODO[0];
// Leyenda: que es cada simbolo y que significa el color del borde.
const leyenda=L.control({position:'bottomleft'});
leyenda.onAdd=()=>{
  const d=L.DomUtil.create('div','mapLegend');
  d.innerHTML='<details'+(window.innerWidth<700?'':' open')+'><summary>Leyenda</summary>'+
    '<div><span class="lg" style="border-color:#3fd67a;background:#17452f">'+icono('repetidor')+'</span>Tu repetidor</div>'+
    '<div><span class="lg" style="border-color:#7d8983">'+icono('wio')+'</span>Tus WIO</div>'+
    '<div><span class="lg" style="border-color:#5aaef0">'+icono('torre')+'</span>Infraestructura ajena</div>'+
    '<div class="lgSep">Vecinos (color = saltos)</div>'+
    '<div><span class="lgDot" style="background:#3fd67a"></span>directo</div>'+
    '<div><span class="lgDot" style="background:#cbd8d1"></span>1–2 saltos</div>'+
    '<div><span class="lgDot" style="background:#f2b23a"></span>3 o más</div>'+
    '<div><span class="lgDot" style="background:#7d8983"></span>sin ruta fija (flood)</div></details>';
  L.DomEvent.disableClickPropagation(d);
  return d;
};
leyenda.addTo(map);
// Una capa por tipo de aparato: el selector de la tarjeta del mapa solo
// muestra/oculta cada capa entera, no toca los marcadores uno a uno.
// Con teclado el mapa es una parada, no una por nodo: los vecinos están en la pestaña Nodos.
map.on('layeradd',e=>{ if(e.layer._path) e.layer._path.setAttribute('tabindex','-1'); });
const layerRak=L.layerGroup().addTo(map);
const layerWio=L.layerGroup().addTo(map);
const layerInfra=L.layerGroup().addTo(map);
const layerNeighbors=L.layerGroup().addTo(map);
const layerFresnel=L.layerGroup().addTo(map);

// Un emoji suelto sobre el tile claro de OSM se ve fatal y sin ancla queda
// descolocado del punto real. Fondo circular + borde + sombra + centrado.
function mapPin(ico,size,bg,border,nombre){
  const s=size||30;
  return L.divIcon({
    html:'<div style="width:'+s+'px;height:'+s+'px;border-radius:50%;color:#f0f3f1;background:'+(bg||'#1c2429')+
      ';border:2px solid '+(border||'#3a464e')+';'+
      'display:flex;align-items:center;justify-content:center;font-size:'+Math.round(s*0.55)+'px">'+icono(ico)+'</div>'+(nombre?'<span class="pinN">'+esc(nombre)+'</span>':''),
    className:'pin',iconSize:[s,s],iconAnchor:[s/2,s/2],popupAnchor:[0,-s/2]
  });
}
const rakIcon=mapPin('repetidor',32,'#17452f','#3fd67a',REP_NOMBRE);
L.marker(REPEATER_POS,{icon:rakIcon,title:REP_NOMBRE,rango:0}).addTo(layerRak).bindPopup('<b>'+esc(REP_NOMBRE)+'</b><br>Tu repetidor');
// Cobertura orientativa, no una promesa: SF7/BW62.5 en llano da unos 3-5 km,
// con línea de vista despejada (como a un monte cercano) puede llegar mucho más lejos.
L.circle(REPEATER_POS,{radius:4000,color:'#3fd67a',weight:1,opacity:.4,fillOpacity:.04,dashArray:'4,6'})
  .addTo(layerRak).bindTooltip('Alcance orientativo ~4 km (terreno llano, SF7)',{permanent:false});

const wMarkers={};
let placingIdx=null;
// Aviso flotante sobre el mapa (colocar y medir). Se crea al hacer falta y se esconde solo.
function avisoMapa(texto,color){
  let h=document.getElementById('mapHint');
  if(!h){
    h=document.createElement('div'); h.id='mapHint'; h.setAttribute('role','status');
    h.style.position='fixed'; h.style.left='50%'; h.style.bottom='34px';
    document.body.appendChild(h);
  }
  h.textContent=texto||''; h.hidden=!texto; h.style.color=color||'';
  clearTimeout(h._t);
  if(texto) h._t=setTimeout(()=>{ if(!placingIdx && !measuring) h.hidden=true; },9000);
}
function loadSavedPos(idx){
  const raw=localStorage.getItem('meshcore-w'+idx+'-pos');
  if(!raw) return null;
  try{ return JSON.parse(raw); }catch(e){ return null; }
}
function markerPopup(idx,aprox){
  const st=loadNodeState(idx)||{};
  const online = wNodes[idx] && wNodes[idx].device && wNodes[idx].device.gatt.connected && wNodes[idx]._hydrated;
  let h='<b>'+esc(st.name||('WIO'+idx))+'</b><br>';   // el nombre viene del nodo y de localStorage
  h+= online ? '<span style="color:#3fd67a">● conectado ahora</span><br>'
             : '<span style="color:#a9b4ae">○ visto '+humanAgo(st.seen)+'</span><br>';
  if(st.batt!=null) h+='Batería: <b>'+st.batt+'%</b> ('+(st.mv/1000).toFixed(2).replace('.',',')+'V)<br>';
  if(st.freq)      h+='Radio: '+txtMHz(st.freq)+' · SF'+st.sf+'<br>';
  if(st.tx!=null)  h+='TX: '+st.tx+' dBm';
  h+='<br><span style="color:#a9b4ae">'+esc(NODE_SITES[idx].label)+'</span>';
  const pos=wMarkers[idx];
  if(pos){
    const d=distKm([pos.getLatLng().lat,pos.getLatLng().lng],REPEATER_POS);
    h+='<br>A '+d.toFixed(2).replace('.',',')+' km del repetidor';
  }
  if(aprox) h+='<br><i style="color:#f2b23a">Posición aproximada (centro del municipio).<br>Arrástrala al portal exacto.</i>';
  return h;
}
function placeMarker(idx,lat,lon,aprox){
  const pos=[parseFloat(lat),parseFloat(lon)];
  if(isNaN(pos[0])||isNaN(pos[1])) return;
  const existing = wMarkers[idx];
  if(existing) map.removeLayer(existing);
  const online = wNodes[idx] && wNodes[idx].device && wNodes[idx].device.gatt.connected;
  const quien=String(CFG.wios[idx].nombre||'WIO'+idx).replace(/^MeshCore-/,'');
  const ic=mapPin('wio',30,online?'#17452f':'#1c2429',online?COL_WIO[idx]:'#7d8983',quien);
  const m=L.marker(pos,{icon:ic,draggable:true,title:quien,rango:.5}).addTo(layerWio).bindPopup(markerPopup(idx,aprox));
  m.on('dragend',()=>{
    const p=m.getLatLng();
    try{ localStorage.setItem('meshcore-w'+idx+'-pos',JSON.stringify({lat:p.lat,lon:p.lng})); }catch(e){}
    m.setPopupContent(markerPopup(idx,false));
    // Bug real: al arrastrar solo se guardaba la posicion, la linea al
    // repetidor se quedaba donde estaba antes de mover el pin.
    drawLink(idx,[p.lat,p.lng],online);
  });
  wMarkers[idx]=m;
  drawLink(idx,pos,online);
}

const links={};
function drawLink(idx,pos,online){
  if(links[idx]) map.removeLayer(links[idx]);
  const d=distKm(pos,REPEATER_POS);
  links[idx]=L.polyline([pos,REPEATER_POS],{
    color: online?'#3fd67a':'#7d8983', weight:2, dashArray:'6,6', opacity:.8, className: online?'enlace-flujo':''
  }).addTo(layerWio).bindTooltip(d.toFixed(2).replace('.',',')+' km al repetidor',{permanent:false});
}
// Redibuja marcadores usando la última posición conocida (anunciada o fijada a mano)
function refreshMarkers(){
  for(const idx of WIOS.filter(activo)){
    const st=loadNodeState(idx);
    const manual=loadSavedPos(idx);
    // Prioridad: posicion fijada a mano > posicion anunciada por el nodo
    let lat = (manual&&manual.lat) || (st&&st.lat);
    let lon = (manual&&manual.lon) || (st&&st.lon);
    let aprox=false;
    // Si nunca se ha visto el nodo, no inventamos nada
    if(!lat||!lon){
      // Sin posicion conocida: partimos del sitio declarado (centro del municipio)
      lat=NODE_SITES[idx].lat; lon=NODE_SITES[idx].lon; aprox=true;
    }
    if(lat&&lon) placeMarker(idx,lat,lon,aprox);
  }
}
WIOS.forEach(idx=>{
  // Rellenar tarjeta con lo último que supimos, sin necesidad de conectar
  const st=loadNodeState(idx);
  if(st){
    if(st.batt!=null){ $('#w'+idx+'-batt').textContent=txtBat(st.batt,st.mv); setBattBar(idx,st.batt); }
    if(st.freq)     $('#w'+idx+'-freq').textContent=txtMHz(st.freq);
    if(st.sf)       $('#w'+idx+'-radio').textContent=txtRadio(st);
    if(st.name)     $('#w'+idx+'-name').textContent=st.name;
    if(st.tx!=null) $('#w'+idx+'-tx').textContent=st.tx+' dBm';
    $('#w'+idx+'-seen').textContent=humanAgo(st.seen);
    $('#devpanel-w'+idx)?.classList.add('stale');
    $('#w'+idx+'-log').textContent='Último estado conocido ('+humanAgo(st.seen)+'). Pulsa "Conectar" para datos en vivo.';
  }
  const saved=loadSavedPos(idx);
  if(saved) placeMarker(idx,saved.lat,saved.lon);
  $('#btn-w'+idx+'-place').onclick=()=>{
    showTab('equipos');   // el mapa está en el Panel (también si se pulsa desde Gestión)
    if(placingIdx===idx){ placingIdx=null; map.getContainer().style.cursor=''; avisoMapa('Colocar cancelado: sigue donde estaba.'); return; }
    placingIdx=idx;
    avisoMapa('Modo colocar activo para WIO'+idx+': toca el mapa donde está. Para dejarlo, pulsa otra vez «Colocar en mapa».','var(--warn)');
    map.getContainer().style.cursor='crosshair';
  };
});
// Infraestructura de referencia: repetidores ajenos que nos interesan
INFRA.forEach(n=>{
  const pos=[n.lat,n.lon];
  const d=distKm(REPEATER_POS,pos), b=bearingDeg(REPEATER_POS,pos);
  L.marker(pos,{icon:mapPin('torre',30,'#1c2429','#5aaef0',n.name),title:n.name,rango:1}).addTo(layerInfra).bindPopup(()=>{
    // «Última vez visto»: se cruza con los contactos que guardan los WIO (por posición, a menos de 1,5 km, o por nombre).
    const nn=String(n.name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    let hit=null, via='';
    for(const idx of WIOS){ const sv=loadNeighbors(idx); if(!sv||!sv.contacts) continue;
      for(const c of sv.contacts){ if(c.advType!==2) continue;
        const cn=String(c.name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
        const cerca=(c.lat||c.lon)&&distKm(pos,[c.lat,c.lon])<1.5, nombre=nn.length>=4&&cn.length>=4&&(cn.includes(nn)||nn.includes(cn));
        if((cerca||nombre)&&(!hit||(c.lastAdvert||0)>(hit.lastAdvert||0))){ hit=c; via='WIO'+idx; } } }
    const visto=hit?(hit.lastAdvert?'<b>'+humanAgo(hit.lastAdvert*1000)+'</b> · vía '+via+(hit.hops==null?'':hit.hops===0?' · directo':' · '+hit.hops+' salto'+(hit.hops===1?'':'s')):'está en la lista de '+via+', sin hora anotada')
      :'<span style="color:#f2b23a">ningún WIO lo tiene en su lista todavía</span> (no se ha oído su anuncio)';
    return '<b>'+esc(n.name)+'</b><br><span style="color:#a9b4ae">'+esc(n.tipo)+' · ajeno</span><br>'+
      esc(n.radio)+'<br><b>A '+d.toFixed(2).replace('.',',')+' km</b> · rumbo '+b.toFixed(0)+'° ('+rumbo(b)+')<br>'+
      '<span style="color:#a9b4ae">Última vez visto:</span> '+visto+'<br>'+
      '<i style="color:#a9b4ae">'+esc(n.nota)+'</i>';
  });
  L.polyline([REPEATER_POS,pos],{color:'#5aaef0',weight:2.5,opacity:.7})
    .addTo(layerInfra).bindTooltip(n.name+' · '+d.toFixed(2).replace('.',',')+' km',{permanent:false});
});

refreshMarkers();

// Botones de capa: togglean su propia clase .on y entran/salen la capa Leaflet,
// sin recalcular nada — los marcadores siguen ahi, solo se ven o no.
const LAYER_MAP={rak:layerRak,wio:layerWio,infra:layerInfra,neighbors:layerNeighbors,fresnel:layerFresnel};
// Los grupos del mapa recuerdan si los dejaste abiertos o cerrados.
$$('.mapSidebar .mapGroup').forEach(d=>{
  const k='meshcore-mapgroup-'+d.dataset.g;
  const guardado=localStorage.getItem(k);
  if(guardado!==null) d.open = guardado==='1';
  d.addEventListener('toggle',()=>{
    try{ localStorage.setItem(k, d.open?'1':'0'); }catch(e){}
  });
});
$$('.mapSidebar .layer-toggle').forEach(btn=>{
  btn.onclick=()=>{
    btn.classList.toggle('on');
    const on=btn.classList.contains('on');
    const key=btn.dataset.layer;
    if(key==='near'){ renderAllNeighbors(); return; } // no es una capa Leaflet, es el filtro <150km
    const layer=LAYER_MAP[key];
    if(layer) on ? map.addLayer(layer) : map.removeLayer(layer);
  };
});

// Qué se ve en el mapa cuando hay muchos nodos: primero lo tuyo y tus favoritos, luego repetidores y los de menos saltos.
// El que cae encima de otro más importante se queda en un punto, y solo llevan nombre los que caben sin pisar nada.
const letraPin=document.createElement('canvas').getContext('2d'); letraPin.font='600 12px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
function rotular(){
  const t=map.getSize(), puestos=[], cajas=[], pisa=(a,l)=>l.some(b=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]);
  for(const capa of [layerRak,layerWio,layerInfra,layerNeighbors]) capa.eachLayer(m=>{
    if(!m._icon||m.options.rango==null) return;
    const p=map.latLngToContainerPoint(m.getLatLng()), s=m.options.icon.options.iconSize[0]/2;
    if(p.x<-20||p.y<-20||p.x>t.x+20||p.y>t.y+20) return;
    puestos.push([m.options.rango,m,p,s]);
  });
  puestos.sort((a,b)=>a[0]-b[0]);
  for(const f of puestos){
    const [r,m,p,s]=f, k=s*.55, c=[p.x-k,p.y-k,p.x+k,p.y+k]; f[4]=r>0&&pisa(c,cajas);
    m._icon.classList.toggle('mini',f[4]); m.setZIndexOffset(Math.round((25-r)*200));   // el importante, siempre encima
    if(!f[4]) cajas.push([p.x-s,p.y-s,p.x+s,p.y+s]);
  }
  for(const [,m,p,s,mini] of puestos){
    const e=m._icon.querySelector('.pinN'); if(!e) continue;
    const w=Math.min(150,letraPin.measureText(e.textContent).width+8)/2, c=[p.x-w,p.y+s+1,p.x+w,p.y+s+18], cabe=!mini&&!pisa(c,cajas);
    e.classList.toggle('on',cabe); if(cabe) cajas.push(c);
  }
}
let rotulaT=0; const rotularLuego=()=>{ rotulaT=rotulaT||setTimeout(()=>{ rotulaT=0; rotular(); },60); };   // sin reiniciar la espera: con cambios seguidos no se colocaban nunca
map.on('moveend zoomend resize layeradd layerremove',rotularLuego);
// Lo que tapan las columnas: el mapa se encuadra y se centra en lo que queda a la vista.
const TUMBADO=matchMedia('(min-width:600px) and (max-width:860px) and (max-height:500px)');
function huecoMapa(){
  const m=$('#map').getBoundingClientRect(), c=s=>{ const e=$(s); return e&&e.offsetParent!==null?e.getBoundingClientRect():null; };
  if(innerWidth<=860&&!TUMBADO.matches) return {i:0,d:0,b:Math.round(m.height*.45)};
  const izq=TUMBADO.matches?null:c('#tab-equipos.on .devWrap'), der=c('#tab-chat.on .chatcard:not(.chat-full)')||c(TUMBADO.matches?'#tab-equipos.on .devWrap':'#tab-equipos.on #statusBar');
  return {i:izq?Math.max(0,izq.right-m.left):0,d:der?Math.max(0,m.right-der.left):0,b:0};
}
const margenes=()=>{ const h=huecoMapa(); return {paddingTopLeft:[h.i+30,130],paddingBottomRight:[h.d+30,h.b+50]}; };
function fitMapToEverything(){
  const pts=[REPEATER_POS,...INFRA.map(n=>[n.lat,n.lon])];
  for(const m of Object.values(wMarkers)) if(m) pts.push(m.getLatLng());
  // Los vecinos leidos por los WIO pueden estar a cientos de km (red iberica):
  // sin esto, "Ver todo" se queda solo con tu zona y no los incluye.
  layerNeighbors.eachLayer(m=>{ if(m.getLatLng) pts.push(m.getLatLng()); });
  map.fitBounds(pts,margenes());
}
$('#btn-map-fit').onclick=fitMapToEverything;

// Analizador de vecinos: GET_CONTACTS trae cada nodo que el WIO conoce con su
// nº de saltos (out_path_len).
// Borde por saltos (verde directo, claro 1-2, ambar 3+, gris flood) y los
// repetidores algo mas grandes: de un vistazo se ve la columna de la malla.
const neighborIcon=(c)=>mapPin(
  tipoNodo(c.advType)[0],
  c.advType===2?26:21,'#1c2429',
  c.hops==null?'#7d8983':c.hops===0?'#3fd67a':c.hops<=2?'#cbd8d1':'#f2b23a',nombreVisto(c)
);
// Lo leido por cada WIO se guarda aparte (sobrevive a recargas, como el
// chat) y el mapa siempre pinta la union de ambos, no solo el ultimo escaneo.
const NEIGHBORS_KEY_PREFIX='meshcore-neighbors-';
function saveNeighbors(idx,contacts,ts){
  ts=ts||Date.now();
  try{ localStorage.setItem(NEIGHBORS_KEY_PREFIX+idx, JSON.stringify({ts,contacts})); }
  catch(e){}
  return ts;
}
// Copia en la Pi (1.40): otro navegador o una sesion nueva recuperan chat y vecinos.
function srv(path,metodo,cuerpo){
  return fetch('/api/ble'+path,{method:metodo,cache:'no-store',headers:{'Content-Type':'application/json'},
    body:cuerpo?JSON.stringify(cuerpo):undefined}).then(async r=>r.ok?r.json():(r.status===401&&sesionCaducada(await r.text()),null)).catch(()=>null);
}
// La sesión dura unos días. Con la app abierta, al caducar parecía una avería: se va a la entrada y se guarda lo que escribías.
function sesionCaducada(cuerpo){
  if(!/sesion requerida/.test(cuerpo)||sesionCaducada._ya) return;   // solo el 401 de la entrada, no cualquier otro
  sesionCaducada._ya=true;
  try{ sessionStorage.setItem('meshcore-borrador',JSON.stringify([convSel,convPk,canalSel,$('#chatInput').value])); }catch(e){}
  location.replace('/login.html');
}
function loadNeighbors(idx){
  try{ return JSON.parse(localStorage.getItem(NEIGHBORS_KEY_PREFIX+idx)); }
  catch(e){ return null; }
}
const DIST_MAX_MAPA=1200;
// Aquí arriba: al arrancar ya se usan para rellenar «Comprobar enlace», y un const más abajo aún no existiría.
const saltosTxt=h=>h==null?'sin ruta fija':h===0?'directo':h+(h===1?' salto':' saltos');
const kmTxt=d=>d==null?'sin posición':d>DIST_MAX_MAPA?'posición rara':d.toFixed(1).replace('.',',')+' km';
const marcadorVecino=new Map(); // pubkey -> marcador, para ir a el desde la tabla
// Lo que la Raspberry ha oído por radio, esté o no en la agenda de un WIO (que se llena a los 350).
let nodosAire=leeLocal('meshcore-aire')||[];
// Un nodo que ven varios WIO es UN nodo, no dos: se agrupa por clave y se queda con la mejor ruta y lo último oído.
// `aire`: se ha oído, pero no está en ninguna agenda, así que no se le puede escribir.
function nodosUnidos(idxs){
  const nodos=new Map();
  for(const idx of idxs) for(const c of ((loadNeighbors(idx)||{}).contacts||[])){
    const k=c.pubkey||('n:'+(c.name||'')), n=nodos.get(k);
    if(!n){ nodos.set(k,{...c,via:new Set([idx]),visto:c.lastAdvert||0}); continue; }
    n.via.add(idx);
    if(c.hops!=null&&(n.hops==null||c.hops<n.hops)) n.hops=c.hops;
    if(!(n.lat||n.lon)){ n.lat=c.lat; n.lon=c.lon; }
    if((c.lastAdvert||0)>n.visto) n.visto=c.lastAdvert;
  }
  for(const c of nodosAire){
    if(!idxs.includes(c.idx)) continue;
    const n=nodos.get(c.pubkey);
    if(!n) nodos.set(c.pubkey,{...c,via:new Set([c.idx]),visto:c.lastAdvert,aire:true});
    else if(c.lastAdvert>n.visto||n.visto>Date.now()/1000+120) n.visto=c.lastAdvert;   // esta hora es la nuestra; la otra la pone el reloj del nodo
  }
  for(const n of nodos.values()) n.dist=(n.lat||n.lon)?distKm(REPEATER_POS,[n.lat,n.lon]):null;
  return [...nodos.values()];
}
// Días desde su último anuncio. La hora la pone SU reloj: si falta o está en el futuro, no se sabe (null).
function edadDias(visto){ const d=(Date.now()/1000-visto)/86400; return visto&&d>-0.1?d:null; }
let edadSel=+(leeLocal('meshcore-edad')||0);   // días; 0 = todos
let zonasEnMapa=[];   // zona de cada nodo que pasa los demás filtros: las cifras de los botones
function plotNeighbors(nodos,maxKm){
  const sitios=new Map(); zonasEnMapa=[];
  for(const c of nodos){
    // La malla iberica no pasa de 1200 km: mas lejos es una posicion mal
    // anunciada (un nodo salia debajo de Africa) y solo estropea "Ver todo".
    if(c.dist==null || c.dist>DIST_MAX_MAPA || (maxKm!=null && c.dist>maxKm)) continue;
    const dias=edadDias(c.visto);
    if(edadSel && (dias==null||dias>edadSel)) continue;
    const ficha=fichaDe(c.pubkey); if(ficha.oculto) continue;
    const zona=zonaDe(c.lat,c.lon); zonasEnMapa.push(zona);
    if(!enGrupo(zona,zonaSel)) continue;
    const fuera=!zonaSel&&zonaCasa&&paisDe(zona)!==paisDe(zonaCasa);   // con todo a la vista, lo de otro país va apagado
    // Varios en el mismo punto: se abren en corro (unos 30 m) para poder tocarlos todos.
    const sitio=c.lat.toFixed(4)+','+c.lon.toFixed(4), k=sitios.get(sitio)||0; sitios.set(sitio,k+1);
    const pos=k?[c.lat+0.0003*Math.sin(k*1.05),c.lon+0.0004*Math.cos(k*1.05)]:[c.lat,c.lon];
    const tipo = tipoNodo(c.advType)[1];
    const hopsTxt = c.hops==null ? 'flood (sin ruta fija)' : c.hops===0 ? '<b style="color:#3fd67a">directo</b>' : c.hops+' salto'+(c.hops===1?'':'s');
    // Interconexion: a 0 saltos es contacto de radio directo con tu repetidor,
    // asi que trazamos el enlace real, no solo el pin.
    if(c.hops===0){
      L.polyline([REPEATER_POS,pos],{color:'#3fd67a',weight:1.5,opacity:.55,dashArray:'4,8',className:'enlace-flujo inv'})
        .addTo(layerNeighbors).bindTooltip('Enlace directo · '+esc(c.name||'nodo'),{permanent:false});
    }
    const fila=(a,b)=>'<tr><td style="color:#a9b4ae;padding-right:8px">'+a+'</td><td>'+b+'</td></tr>';
    const popup=
      '<b>'+esc(nombreVisto(c))+(ficha.fav?' ★':'')+'</b>'+'<br>'+(ficha.nota?'<span class="popNota">'+esc(ficha.nota)+'</span>':'')+
      '<span style="color:#a9b4ae">'+tipo+(ficha.apodo?' · '+esc(c.name):'')+' · lo oye '+[...c.via].map(i=>'WIO'+i).join(' y ')+'</span>'+
      '<table style="margin-top:6px;font-size:12px;border-collapse:collapse">'+
      fila('Distancia','<b>'+c.dist.toFixed(2).replace('.',',')+' km</b>')+fila('Saltos',hopsTxt)+
      fila('Última vez visto',c.visto?humanAgo(c.visto*1000):'desconocido')+'</table>'+
      (c.pubkey?'<div class="popBt">'+(c.advType!==2&&c.name?'<button type="button" class="escribirle" data-pk="'+esc(c.pubkey)+'" data-nombre="'+esc(c.name)+'">Escribirle</button>':'')+'<button type="button" class="verFicha" data-pk="'+esc(c.pubkey)+'">Ficha</button></div>':'');
    const mk=L.marker(pos,{keyboard:false,icon:neighborIcon(c),title:nombreVisto(c)||tipo,rango:ficha.fav?1:(c.advType===2?2:6)+(dias==null||dias>7?8:0)+(c.hops??4),opacity:ficha.fav?1:dias>7?.45:fuera?.55:1}).addTo(layerNeighbors).bindPopup(popup);
    mk.on('click',e=>{ if(measuring||placingIdx){ mk.closePopup(); map.fire('click',{latlng:mk.getLatLng(),originalEvent:e.originalEvent}); } });
    if(c.pubkey) marcadorVecino.set(c.pubkey,mk);
  }
}
document.addEventListener('click',e=>{
  const v=e.target.closest('.verFicha'); if(v) return abrirFicha(v.dataset.pk);
  const b=e.target.closest('.escribirle'); if(!b) return;
  map.closePopup(); showTab('chat'); elegirConv(b.dataset.nombre,b.dataset.pk); $('#chatInput').focus();
});
// Selector (que WIO) + casilla (solo cercanos): filtran sin re-escanear,
// solo repintan lo ya guardado en localStorage.
// Zonas por posición anunciada. Son CAJAS aproximadas (latitud mín/máx, longitud mín/máx), no fronteras: en el borde
// entre dos regiones un nodo puede caer en la vecina. Se evalúan en orden: la primera que encaja gana.
const ZONAS=[
  ['mad','Madrid',39.85,41.2,-4.6,-3.0],['can','Cantabria',42.75,43.55,-4.55,-3.15],['ast','Asturias',42.9,43.6,-7.0,-4.55],
  ['pva','País Vasco',42.45,43.45,-3.45,-1.75],['rio','La Rioja',41.9,42.7,-3.2,-1.7],['nav','Navarra',41.9,43.3,-2.5,-0.7],
  ['cat','Cataluña',40.5,42.9,0.15,3.35],['bal','Baleares',38.6,40.1,1.2,4.4],['val','C. Valenciana',37.8,40.8,-1.6,0.75],
  ['mur','Murcia',37.4,38.8,-2.4,-0.6],['gal','Galicia',41.9,43.9,-9.4,-6.7],
  ['por','Portugal',36.9,42.2,-9.6,-6.1],
  ['ext','Extremadura',37.9,40.5,-7.55,-4.6],['and','Andalucía',36.0,38.75,-7.55,-1.6],['arg','Aragón',39.8,42.95,-2.2,0.8],
  ['clm','Castilla-La Mancha',38.0,41.3,-5.4,-0.9],['cyl','Castilla y León',40.0,43.2,-7.1,-1.7],['cnr','Canarias',27.5,29.5,-18.5,-13.3]
];
function zonaDe(lat,lon){
  if(!lat&&!lon) return 'sin';
  // Galicia limita con Portugal por el Miño: al sur de 42,1 y al oeste de -8,2 ya es Portugal.
  if(lat<42.1&&lon<-8.2&&lat>=41.9&&lon>=-9.6) return 'por';
  for(const z of ZONAS) if(lat>=z[2]&&lat<=z[3]&&lon>=z[4]&&lon<=z[5]) return z[0];
  return 'otra';
}
// Botones de zona del mapa y del chat: la de tu repetidor, el país entero, el de al lado y todo.
const PAISES={esp:'España',por:'Portugal'}, paisDe=z=>z==='por'?'por':ZONAS.some(x=>x[0]===z)?'esp':'';
const enGrupo=(z,g)=>!g||z===g||paisDe(z)===g;
const zonaCasa=(z=>paisDe(z)?z:'')(zonaDe(REPEATER_POS[0],REPEATER_POS[1]));
const GRUPOS=[...new Set([zonaCasa,'esp','por',''])].filter((g,i,t)=>g||i===t.length-1);
const botonesZona=(sel,n)=>GRUPOS.map(g=>'<button type="button" data-z="'+g+'" class="'+(g===sel?'on':'')+'" aria-pressed="'+(g===sel)+'">'+(g?zonaNombre(g):'Todos')+' <span>'+(n[g]||0)+'</span></button>').join('');
function contarGrupos(zs){ const n={}; for(const g of GRUPOS) n[g]=zs.filter(z=>enGrupo(z,g)).length; return n; }
const zonaNombre=id=>PAISES[id]||(id==='sin'?'sin posición':id==='otra'?'otras':(ZONAS.find(z=>z[0]===id)||[0,id])[1]);
// Sin elección guardada: la zona de tu repetidor (el mapa no se llena de Portugal). «Toda la red» guardada a mano se respeta.
let zonaSel=''; try{ const g=localStorage.getItem('meshcore-zona'); zonaSel=g!==null?g:((typeof CFG!=='undefined'&&CFG.zonaInicial)||zonaDe(REPEATER_POS[0],REPEATER_POS[1])||''); }catch(e){}
if(zonaSel==='otra'||zonaSel==='sin') zonaSel='';
(function zonaSelector(){
  const sel=document.getElementById('zona-filtro'); if(!sel) return;
  sel.innerHTML='<option value="">Zona: toda la red</option><option value="esp">Solo España</option>'+ZONAS.map(z=>'<option value="'+z[0]+'">Solo '+z[1]+'</option>').join('');
  sel.value=zonaSel; sel.onchange=()=>{ zonaSel=sel.value; try{ localStorage.setItem('meshcore-zona',zonaSel); }catch(e){} renderAllNeighbors(); };
  const f=document.createElement('div'); f.id='mapaZonas'; f.className='zonas'; f.setAttribute('role','group'); f.setAttribute('aria-label','Nodos de qué zona ver en el mapa');
  $('#map').append(f); L.DomEvent.disableClickPropagation(f); L.DomEvent.disableScrollPropagation(f);
  f.onclick=e=>{ const b=e.target.closest('button'); if(!b) return; sel.value=b.dataset.z; sel.onchange(); fitMapToEverything(); };
})();
function resumenZonas(idxs){
  const el=document.getElementById('zonas-red'); if(!el) return;
  const vistos=nodosUnidos(idxs); let llena='';
  for(const idx of idxs){ const sv=loadNeighbors(idx); if(!sv||!sv.contacts) continue;
    const mx=(window.maxContactos||{})[idx]; if(mx&&sv.contacts.length>=mx) llena+=' · WIO'+idx+': agenda llena ('+sv.contacts.length+'/'+mx+'): los nodos nuevos se ven, pero no se les puede escribir'; }
  const zs=vistos.map(c=>zonaDe(c.lat,c.lon)), n={}; for(const z of zs) n[z]=(n[z]||0)+1;
  const lista=Object.entries(n).sort((a,b)=>b[1]-a[1]).map(([z,k])=>zonaNombre(z)+' '+k).join(' · ');
  el.textContent=vistos.length?((zonaSel?'Mostrando solo '+zonaNombre(zonaSel)+'. En toda la red: ':'')+lista+llena):'';
}
function pintarZonasMapa(){ const m=zonasEnMapa; repintar($('#mapaZonas'),m.length?botonesZona(zonaSel,contarGrupos(m)):''); }
function renderAllNeighbors(){
  layerNeighbors.clearLayers();
  marcadorVecino.clear();
  const via=$('#neighbors-via-select')?.value||'both';
  const near=$('.layer-toggle[data-layer=near]')?.classList.contains('on');
  const idxs = via==='both' ? WIOS : [+via];
  plotNeighbors(nodosUnidos(idxs),near?150:null);
  resumenZonas(idxs); pintarZonasMapa();
  if($('#tab-nodos').classList.contains('on')) pintarNodos();
}
$('#neighbors-via-select').onchange=renderAllNeighbors;
$('#edad-filtro').value=String(edadSel);
$('#edad-filtro').onchange=e=>{ edadSel=+e.target.value; guardaLocal('meshcore-edad',edadSel); renderAllNeighbors(); };
// Hacer sitio en la agenda de un WIO (350 contactos). Si uno de los quitados vuelve a anunciarse, se guarda otra vez.
const LEJOS_KM=200, CALLADO_DIAS=30;
// Lo que se puede quitar: repetidores que no son tuyos, no oyes directos y no has marcado (favorito, apodo o nota). Primero, el que lleva más sin oírse.
function prescindibles(idx){
  return nodosUnidos([idx]).filter(n=>{ const f=fichaDe(n.pubkey); return n.pubkey&&!n.aire&&n.advType===2&&n.hops!==0&&!esMio(n.name)&&!f.fav&&!f.apodo&&!f.nota; })
    .sort((a,b)=>(a.visto||Infinity)-(b.visto||Infinity)||0);   // sin hora fiable, al final
}
$('#btn-limpiar-lejanos').onclick=async()=>{
  const sel=$('#neighbors-via-select').value, idx=sel==='both'?WIOS.find(wioEnlazado):+sel, sv=idx&&loadNeighbors(idx);
  if(!sv||!sv.contacts||!wioEnlazado(idx)) return avisoMapa('Conecta un WIO y pulsa «Actualizar vecinos» antes de hacer sitio.');
  if(!fichasOk) return avisoMapa('No he podido leer tus favoritos y notas: la Raspberry no contesta. Sin eso no quito nada.','var(--warn)');
  const sobran=prescindibles(idx), callado=n=>n.visto&&n.visto<Date.now()/1000-CALLADO_DIAS*86400, lejos=n=>n.dist>LEJOS_KM;
  const grupos=[['callados','Los que no se oyen hace '+CALLADO_DIAS+' días',sobran.filter(callado)],['lejos','Los que están a más de '+LEJOS_KM+' km',sobran.filter(lejos)],
    ['ambos','Solo los que cumplen las dos cosas',sobran.filter(n=>callado(n)&&lejos(n))]].filter(g=>g[2].length);
  if(!grupos.length) return avisoMapa('No hay repetidores lejanos ni callados que quitar.');
  const que=await preguntar('¿Hacer sitio en la agenda de WIO'+idx+'?','Tiene '+sv.contacts.length+' contactos. Se quitan solo repetidores: ni los tuyos, ni los que oyes directos, ni los que tienen favorito, apodo o nota. No cambia lo que oye ni lo que repite.','Quitar repetidores','peligro',
    grupos.map(([k,t,l])=>[k,t,l.length+(l.length===1?' repetidor':' repetidores')]));
  if(!que) return;
  const van=grupos.find(g=>g[0]===que)[2];
  avisoMapa('Quitando '+van.length+(van.length===1?' repetidor':' repetidores')+' de WIO'+idx+'…');
  const r=await srv('/wio/'+idx+'/borrar_contactos','POST',{confirmed:true,pubkeys:van.map(c=>c.pubkey)});
  if(!r||!r.ok) return avisoMapa('No se pudo borrar: el WIO no contestó. No se ha cambiado nada seguro; actualiza vecinos para ver cómo quedó.');
  avisoMapa('Quitados '+r.borrados+' de '+r.pedidos+(r.fallos?' ('+r.fallos+' fallaron)':'')+'.',r.fallos?'var(--warn)':undefined);
  scanNeighbors(idx);
};
renderAllNeighbors();
rellenarDestinosEnlace();
// Al enlazar un WIO se leen sus vecinos solos si no hay datos o son viejos:
// un navegador limpio (o tras cerrar sesión) ya no se queda con el mapa vacío.
function autoVecinos(idx){
  const d=loadNeighbors(idx);
  if(d && d.ts && Date.now()-d.ts<15*60000) return;
  if(autoVecinos._en && autoVecinos._en[idx]) return;
  (autoVecinos._en=autoVecinos._en||{})[idx]=true;
  scanNeighbors(idx).finally(()=>{ autoVecinos._en[idx]=false; });
}
// Devuelve por qué no ha podido, o nada si ha ido bien.
async function scanNeighbors(idx){
  const mapStatus=$('#neighborsMapStatus');
  const n=wNodes[idx];
  if(!n||!n.device||!n.device.gatt.connected){
    if(mapStatus) mapStatus.textContent='WIO'+idx+' no conectado';
    return 'WIO'+idx+' no está conectado.';
  }
  if(mapStatus) mapStatus.textContent='Consultando WIO'+idx+'...';
  try{
    const contacts=await n.getContacts();
    if(!contacts.length){
      if(mapStatus) mapStatus.textContent='WIO'+idx+': sin contactos aún';
      return 'WIO'+idx+' todavía no tiene contactos: déjalo un rato escuchando.';
    }
    const tsV=saveNeighbors(idx,contacts);
    const copia=srv('/vecinos/'+idx,'PUT',{ts:tsV,contacts}); copia.then(ponerNuevos);
    renderAllNeighbors();
    rellenarDestinosEnlace();
    const withPos=contacts.filter(c=>c.lat||c.lon).length;
    if(mapStatus) mapStatus.textContent='WIO'+idx+': '+contacts.length+' vecinos, '+withPos+' con posición · '+new Date().toLocaleTimeString('es-ES')+(await copia?'':' · la Raspberry no los ha guardado: en otros navegadores verás los de antes');
  }catch(e){
    const t='WIO'+idx+' no ha dado los vecinos: '+e.message; if(mapStatus) mapStatus.textContent=t;
    return t;
  }
}
WIOS.forEach(i=>{ $('#btn-scan-w'+i+'-map').onclick=()=>scanNeighbors(i); });

// ===== Lista de vecinos con saltos (el informe que antes quedaba oculto) =====
// Poligonos aproximados [lon,lat]: suficiente para contar nodos por region.
function renderAlcance(){
  // Un nodo que ven varios WIO cuenta una vez; sin posicion o con una
  // imposible (>1200 km) no se puede situar.
  const nodos=nodosUnidos(WIOS).filter(c=>c.dist!=null&&c.dist<=DIST_MAX_MAPA&&!esMio(c.name)).map(c=>({...c,d:c.dist,region:zonaNombre(zonaDe(c.lat,c.lon))}));
  const grid=$('#alcanceGrid');
  if(!nodos.length){
    $('#alcanceResumen').textContent='';
    grid.innerHTML='<div class="cardsub">Sin vecinos con posición: usa «Vecinos por radio» primero.</div>';
    return;
  }
  const grupos={};
  for(const n of nodos) (grupos[n.region]=grupos[n.region]||[]).push(n);
  const orden=Object.entries(grupos).sort((a,b)=>b[1].length-a[1].length);
  $('#alcanceResumen').textContent=nodos.length+' nodos con posición en '+orden.length+' regiones';
  grid.innerHTML=orden.map(([reg,ns])=>{
    const lejos=ns.reduce((a,b)=>b.d>a.d?b:a);
    const reps=ns.filter(n=>n.advType===2).length;
    const directos=ns.filter(n=>n.hops===0).length;
    return '<div class="alcanceReg"><div class="k">'+esc(reg)+'</div><div class="n">'+ns.length+'</div>'+
      '<div class="d">'+reps+(reps===1?' repetidor · ':' repetidores · ')+directos+(directos===1?' directo':' directos')+'<br>Más lejano: '+esc(lejos.name||'?')+
      ' ('+lejos.d.toFixed(0)+' km)</div></div>';
  }).join('');
}
$('#btn-alcance').onclick=()=>{
  $('#alcancePanel').style.display='';
  renderAlcance();
  $('#alcancePanel').scrollIntoView({block:'nearest'});
};
$('#alcanceClose').onclick=()=>{ $('#alcancePanel').style.display='none'; };

// ===== Nodos: la lista entera, y la ficha de cada uno, que es donde se edita =====
// Lo que apuntas tú (apodo, nota, favorito, oculto) vive en la Raspberry y lo ven todos tus navegadores.
const VER_NODOS=[['todos','Todos',()=>true],['personas','Personas',n=>!n.advType||n.advType===1],['repetidores','Repetidores',n=>n.advType===2],
  ['salas','Salas y sensores',n=>n.advType>2],['directos','Directos',n=>n.hops===0],['nuevos','Nuevos',n=>nodoNuevo(n.pubkey)],['favoritos','Favoritos',n=>fichaDe(n.pubkey).fav],['aire','Sin guardar',n=>n.aire],['ocultos','Ocultos',n=>fichaDe(n.pubkey).oculto]];
let nodosVer='todos', nodosReves=false;
// Los que se han oído por primera vez esta semana: lo apunta la Raspberry, así vale para todos tus navegadores.
let nodosNuevos=leeLocal('meshcore-nodos-nuevos')||{};
const nodoNuevo=pk=>nodosNuevos[(pk||'').slice(0,12)]||0;
let aireLeido=0;
function ponerNuevos(r){
  if(!r||!r.nuevos) return;
  nodosNuevos=r.nuevos; guardaLocal('meshcore-nodos-nuevos',nodosNuevos);
  if(r.aire&&JSON.stringify(r.aire)!==JSON.stringify(nodosAire)){ nodosAire=r.aire; guardaLocal('meshcore-aire',nodosAire); renderAllNeighbors(); rellenarDestinosEnlace(); }
  else if($('#tab-nodos').classList.contains('on')) pintarNodos();
  aireLeido=Date.now();
}
const wioEnlazado=i=>!!(wNodes[i]&&wNodes[i].device&&wNodes[i].device.gatt.connected);
const COLS_NODOS=[['name','Nombre'],['dist','Distancia'],['hops','Saltos'],['visto','Oído'],['','Lo oye']];
if(COLS_NODOS.some(c=>c[0]&&c[0]===leeLocal('meshcore-nodos-orden'))) $('#nlSort').value=leeLocal('meshcore-nodos-orden');
// Repinta sin perder el foco: al llegar algo por radio, quien iba con el teclado volvía al principio de la página.
function repintar(caja,html){
  if(caja._h===html) return;
  const ficha=e=>JSON.stringify(e.dataset), a=caja.contains(document.activeElement)?ficha(document.activeElement):'{}';
  caja.innerHTML=html; caja._h=html;
  if(a!=='{}') [...caja.querySelectorAll('button')].find(e=>ficha(e)===a)?.focus({preventScroll:true});
}
function pintarNodos(){
  const red=nodosUnidos(WIOS), modo=$('#nlSort').value, q=plano($('#nlFilter').value.trim());
  // Zonas: solo las que hay, con cuántos. La elegida se queda aunque se vacíe, para que se vea por qué no sale nada.
  const enZona={}; for(const n of red){ const z=zonaDe(n.lat,n.lon); enZona[z]=(enZona[z]||0)+1; }
  const selZ=$('#nlZona'), zona=selZ.value; if(zona) enZona[zona]=enZona[zona]||0;
  const enEsp=red.filter(n=>enGrupo(zonaDe(n.lat,n.lon),'esp')).length; delete enZona.esp;
  const optZ='<option value="">Todas las zonas</option>'+(enEsp||zona==='esp'?'<option value="esp">España, entera ('+enEsp+')</option>':'')+Object.entries(enZona).sort((a,b)=>b[1]-a[1]).map(([z,k])=>'<option value="'+z+'">'+(z==='sin'?'Sin posición':z==='otra'?'Otras zonas':zonaNombre(z))+' ('+k+')</option>').join('');
  if(selZ._h!==optZ){ selZ.innerHTML=optZ; selZ.value=zona; selZ._h=optZ; }
  const oido=+$('#nlOido').value, filtrado=!!(zona||oido);
  selZ.classList.toggle('puesto',!!zona); $('#nlOido').classList.toggle('puesto',!!oido);
  const todos=red.filter(n=>{ if(!enGrupo(zonaDe(n.lat,n.lon),zona)) return false;
    if(!oido) return true; const d=edadDias(n.visto); return d!=null&&(oido>0?d<=oido:d>-oido); });
  const van=k=>{ const f=VER_NODOS.find(v=>v[0]===k)[2]; return todos.filter(n=>f(n)&&(k==='ocultos'||!fichaDe(n.pubkey).oculto)); };
  if(/ocultos|nuevos|aire|directos|salas/.test(nodosVer)&&!van(nodosVer).length) nodosVer='todos';
  const tabs=$('#nodosTabs'), donde=tabs.scrollLeft;   // en el móvil la fila se desliza: repintarla no la devuelve al principio
  repintar(tabs,VER_NODOS.map(([k,t])=>{ const n=van(k).length; return /ocultos|salas|nuevos|aire|directos/.test(k)&&!n?'':
    '<button type="button" data-ver="'+k+'" class="'+(k===nodosVer?'on':'')+'" aria-pressed="'+(k===nodosVer)+'">'+t+' <span>'+n+'</span></button>'; }).join(''));
  tabs.scrollLeft=donde;
  let filas=van(nodosVer);
  if(nodosVer==='todos'&&!q) filas=filas.filter(n=>!esMio(n.name));   // lo tuyo ya sale arriba
  if(q) filas=filas.filter(n=>plano([n.name,fichaDe(n.pubkey).apodo,fichaDe(n.pubkey).nota].join(' ')).includes(q));
  const lim=Date.now()/1000+120, visto=n=>n.visto<lim?n.visto:0;   // una hora en el futuro es un reloj mal puesto, no «lo más reciente»
  // Favoritos arriba; lo que no se sabe, al final en los dos sentidos.
  const valor=n=>modo==='dist'?n.dist:modo==='hops'?n.hops:-visto(n)||null, giro=nodosReves?-1:1;
  filas.sort((a,b)=>(!!fichaDe(b.pubkey).fav-!!fichaDe(a.pubkey).fav)||
    (modo==='name'?giro*nombreVisto(a).localeCompare(nombreVisto(b),'es'):(valor(a)==null)-(valor(b)==null)||giro*((valor(a)??0)-(valor(b)??0))));
  const propios=nodosVer!=='todos'||q||filtrado?'':'<li class="nSec">Tus equipos</li>'+[0,...WIOS.filter(i=>!document.body.classList.contains('sin-w'+i))].map(i=>
    '<li><button type="button" class="nodo propio" data-eq="'+i+'"><span class="nIco" aria-hidden="true">'+icono(i?'wio':'repetidor')+'</span><span class="nNom"><b>'+esc(i?String(CFG.wios[i].nombre).replace(/^MeshCore-/,''):REP_NOMBRE)+'</b><small>'+
    (i?(wioEnlazado(i)?'Conectado':'Sin conectar'):'Tu repetidor')+'</small></span><span class="nIr">Ajustes</span></button></li>').join('');
  const cab='<li class="nCab'+(nodosReves?' alReves':'')+'"><span></span>'+COLS_NODOS.map(([k,t])=>k?'<button type="button" data-orden="'+k+'" aria-pressed="'+(k===modo)+'"'+(k===modo?' title="Púlsalo otra vez para darle la vuelta"':'')+'>'+t+'</button>':'<span>'+t+'</span>').join('')+'</li>';
  const fila=n=>{
    const f=fichaDe(n.pubkey), [ico,tipo]=tipoNodo(n.advType), v=n.visto?humanAgo(n.visto*1000):'—';
    const sub=[f.apodo?n.name:'',f.nota?f.nota.split('\n')[0]:''].filter(Boolean).join(' · ');
    return '<li><button type="button" class="nodo'+(edadDias(n.visto)>7?' viejo':'')+'" data-pk="'+esc(n.pubkey||'')+'"'+(n.pubkey?'':' disabled')+'><span class="nIco" role="img" aria-label="'+tipo+'">'+icono(ico)+'</span>'+
      '<span class="nNom"><b class="nMarca"><span>'+esc(nombreVisto(n))+'</span>'+(f.fav?' <i class="nFav" role="img" aria-label="Favorito">★</i>':'')+(esMio(n.name)?' <i class="nlMine">tuyo</i>':nodoNuevo(n.pubkey)?' <i class="nlMine" title="Oído por primera vez '+humanAgo(nodoNuevo(n.pubkey)*1000)+'">nuevo</i>':'')+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+
      '<small class="nMov">'+saltosTxt(n.hops)+' · '+v+'</small></span>'+
      '<span class="nKm">'+kmTxt(n.dist)+'</span><span class="nPc'+(n.hops===0?' dir':'')+'">'+saltosTxt(n.hops)+'</span><span class="nPc">'+v+'</span><span class="nPc">'+[...n.via].map(i=>'WIO'+i).join(' y ')+'</span></button></li>';
  };
  const h=propios+(filas.length?cab:'')+(filas.map(fila).join('')||'<li class="nVacio">'+(!red.length?'Aún no hay nodos. Conecta un WIO y pulsa «Actualizar».':filtrado?'Ninguno con estos filtros. <button type="button" id="nlQuitar">Quitar filtros</button>':q?'Ningún nodo coincide con «'+esc($('#nlFilter').value.trim())+'».':
    nodosVer==='favoritos'?'Abre un nodo y toca la estrella para tenerlo siempre arriba.':'No hay ninguno.')+'</li>');
  repintar($('#nodosLista'),h);
  const ts=Math.max(0,...WIOS.map(i=>(loadNeighbors(i)||{}).ts||0));
  $('#nodosSub').textContent=red.length?(filtrado?todos.length+' de '+red.length+' nodos con estos filtros':'Toca uno para abrir su ficha y editarlo')+'. Lista leída '+humanAgo(ts)+'.':'Lo que oyen tus WIO por radio.';
}
$('#nodosTabs').addEventListener('click',e=>{ const b=e.target.closest('[data-ver]'); if(b){ nodosVer=b.dataset.ver; pintarNodos(); $('#nodosTabs .on')?.focus(); } });
$('#nlSort').onchange=()=>{ nodosReves=false; guardaLocal('meshcore-nodos-orden',$('#nlSort').value); pintarNodos(); };
$('#nodosLista').addEventListener('click',e=>{ const b=e.target.closest('[data-orden]'); if(!b) return;
  if($('#nlSort').value===b.dataset.orden){ nodosReves=!nodosReves; pintarNodos(); }
  else{ $('#nlSort').value=b.dataset.orden; $('#nlSort').onchange(); }
  $('#nodosLista [data-orden="'+b.dataset.orden+'"]').focus(); });
$('#nlFilter').oninput=$('#nlOido').onchange=$('#nlZona').onchange=pintarNodos;
$('#nodosLista').addEventListener('click',e=>{ if(e.target.id!=='nlQuitar') return;
  $('#nlOido').value=$('#nlZona').value=''; pintarNodos(); $('#nlOido').focus(); });
$('#btn-neighbors-list').onclick=()=>showTab('nodos');
$('#nodosActualizar').onclick=async e=>{
  const i=WIOS.find(wioEnlazado), b=e.currentTarget;
  if(!i){ $('#nodosSub').textContent='Ningún WIO conectado: no se puede actualizar ahora. Ves la última lista guardada.'; return; }
  b.disabled=true; b.textContent='Leyendo…';
  let fallo;
  try{ fallo=await scanNeighbors(i); }finally{ b.disabled=false; b.textContent='Actualizar'; pintarNodos(); }
  if(fallo) $('#nodosSub').textContent=fallo+' Ves la última lista guardada.';
};
$('#nodosLista').addEventListener('click',e=>{
  const b=e.target.closest('.nodo'); if(!b) return;
  if(b.dataset.eq!=null) irAEquipo(+b.dataset.eq); else abrirFicha(b.dataset.pk);
});
// Ajustes de lo tuyo: 0 = el repetidor.
function irAEquipo(i){
  showTab('gestion'); gestionIr(i?'equipos':'repetidor');
  if(i){ const d=$('#g-w'+i+'-aj'); if(d){ d.open=true; d.scrollIntoView({block:'center'}); } }
}
async function cargarFichas(){
  const r=await srv('/fichas','GET'); if(!r||!r.fichas) return false;
  fichas=r.fichas; fichasOk=true; trasFicha(); return true;
}
setInterval(()=>{ if(!fichasOk&&!document.hidden) cargarFichas(); },30000);   // la primera vez pudo fallar
function trasFicha(){ renderAllNeighbors(); if($('#tab-chat').classList.contains('on')) rehacerChat(); }
// Se manda solo lo que cambia: dos navegadores abiertos no se pisan.
async function guardarFicha(pk,cambio){
  const r=await srv('/ficha/'+pk,'PUT',cambio); if(!r||!r.ok) return false;
  if(Object.keys(r.ficha).length) fichas[pk]=r.ficha; else delete fichas[pk];
  trasFicha(); return true;
}
function verEnMapa(pk){
  if(!marcadorVecino.has(pk)){   // lo tapa un filtro: se quitan
    zonaSel=''; $('#zona-filtro').value=''; edadSel=0; $('#edad-filtro').value='0'; $('#neighbors-via-select').value='both';
    $('.layer-toggle[data-layer=near]')?.classList.remove('on'); renderAllNeighbors();
  }
  const m=marcadorVecino.get(pk); if(!m) return;
  showTab('mapa'); if(!map.hasLayer(layerNeighbors)) map.addLayer(layerNeighbors);
  setTimeout(()=>{ map.invalidateSize(); map.setView(m.getLatLng(),Math.max(map.getZoom(),12)); m.openPopup(); },280);
}
function abrirFicha(pk){
  const n=nodosUnidos(WIOS).find(x=>x.pubkey===pk); if(!n) return;
  let dlg=$('#dlgNodo');
  if(!dlg){
    dlg=document.createElement('dialog'); dlg.id='dlgNodo'; dlg.className='dlgBorrar dlgNodo'; dlg.setAttribute('aria-labelledby','fnT');
    document.body.appendChild(dlg);
    dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); });
  }
  const f=fichaDe(pk), [ico,tipo]=tipoNodo(n.advType), mio=esMio(n.name), habla=n.advType!==2, conPos=n.dist!=null&&n.dist<=DIST_MAX_MAPA;
  const suyos=loadChatLog().filter(e=>e.cls==='in'&&autorYTexto(e)[0]===n.name), snr=mediana(suyos.map(e=>e.snr).filter(Number.isFinite));
  const agenda=n.aire?[]:[...n.via].filter(wioEnlazado), pon=n.aire&&!mio&&(wioEnlazado(n.idx)?n.idx:WIOS.find(wioEnlazado));
  const dato=(a,b)=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>';
  dlg.innerHTML='<div class="fnCab"><span class="nIco" aria-hidden="true">'+icono(ico)+'</span><div><h3 id="fnT" tabindex="-1" autofocus>'+esc(nombreVisto(n))+'</h3><p>'+tipo+(mio?' · tuyo':'')+(f.apodo?' · se anuncia como '+esc(n.name):'')+'</p></div>'+
      '<button type="button" id="fnFav" aria-pressed="'+!!f.fav+'" aria-label="Favorito" title="Favorito: sale siempre arriba">'+(f.fav?'★':'☆')+'</button><button type="button" id="fnX" aria-label="Cerrar">✕</button></div>'+
    '<dl class="fnDatos">'+dato('A tu repetidor',kmTxt(n.dist)+(conPos&&n.dist>.05?' '+rumbo(bearingDeg(REPEATER_POS,[n.lat,n.lon])):''))+dato('Ruta',saltosTxt(n.hops))+dato('Visto',n.visto?humanAgo(n.visto*1000):'—')+
      dato('Lo oye',[...n.via].map(i=>'WIO'+i).join(' y '))+(suyos.length?dato('Mensajes suyos',suyos.length+(snr==null||isNaN(snr)?'':' · señal '+snr.toFixed(1).replace('.',',')+' dB')):'')+
      dato('Clave','<button type="button" id="fnClave" title="Copiar la clave entera"><code>'+esc(pk.slice(0,12))+'…</code> Copiar</button>')+'</dl>'+
    '<div class="fnOye" id="fnOye" hidden></div>'+
    (n.aire&&!mio?'<p class="fnAire" id="fnAire" role="status">Se le oye por radio, pero no está en la agenda de tus WIO: para '+(habla?'escribirle':'administrarlo')+' hay que añadirlo.'+(pon?'':' Conecta uno primero.')+'</p>':'')+
    '<div class="fnAcc">'+(pon?'<button type="button" class="p" id="fnPon">Añadir a la agenda de WIO'+pon+'</button>':'')+(habla&&!n.aire?'<button type="button" class="p" id="fnEsc">Escribirle</button>':'')+(conPos?'<button type="button" id="fnMapa">Ver en el mapa</button>':'')+
      (n.advType===2&&conPos&&!mio?'<button type="button" id="fnEnl">Comprobar enlace</button>':'')+((n.advType===2||n.advType===3)&&(mio||!n.aire)?'<button type="button" id="fnAdm">'+(mio?'Entrar para cambiarlo':'Administrar')+'</button>':'')+'</div>'+
    '<div class="fnEd"><div class="gcampo"><label for="fnApodo">Apodo</label><input type="text" id="fnApodo" maxlength="32" autocomplete="off" placeholder="'+esc(n.name||'')+'"></div>'+
      '<div class="gcampo"><label for="fnNota">Nota</label><textarea id="fnNota" rows="3" maxlength="500" placeholder="Quién es, dónde está, qué antena lleva…"></textarea></div>'+
      '<label class="fnOc"><input type="checkbox" id="fnOculto"'+(f.oculto?' checked':'')+'><span>Ocultar en el mapa y en la lista</span></label>'+
      '<p id="fnEstado" role="status">Se guarda solo, en tu Raspberry. Nadie más lo ve: no se manda por radio.</p></div>'+
    (agenda.length&&!mio?'<button type="button" class="fnQuitar" id="fnQuitar">Quitar de la agenda de '+agenda.map(i=>'WIO'+i).join(' y ')+'…</button>':'');
  const el=q=>dlg.querySelector(q), ap=el('#fnApodo'), no=el('#fnNota'); ap.value=f.apodo||''; no.value=f.nota||'';
  if(!fichasOk){   // sin saber lo que ya hay apuntado, guardar lo de ahora lo borraría
    [ap,no,el('#fnOculto'),el('#fnFav')].forEach(x=>x.disabled=true); el('#fnEstado').textContent='No he podido leer tus notas: la Raspberry no contesta. Reintentando…';
    cargarFichas().then(ok=>{ if(!dlg.open||!el('#fnApodo')?.disabled) return; if(ok) abrirFicha(pk); else el('#fnEstado').textContent='No he podido leer tus notas: la Raspberry no contesta. Cierra y vuelve a abrir la ficha.'; });
  }
  const oye=el('#fnOye');
  srv('/rxlog?anuncios='+pk+'&limit=3000','GET').then(r=>{ if(r&&r.samples) pintarAnuncios(oye,r.samples); });
  if(pon) el('#fnPon').onclick=async e=>{
    const b=e.currentTarget, t=b.textContent; b.disabled=true; b.textContent='Añadiendo…';
    const anade=()=>srv('/wio/'+pon+'/anadir_contacto','POST',{pubkey:pk});
    let r=await anade(), quitado='';
    if(r&&r.llena) await scanNeighbors(pon);   // para proponer a quien sigue ahí: el WIO cambia su agenda solo
    const sale=r&&r.llena&&fichasOk&&prescindibles(pon).find(c=>c.visto);
    if(sale){   // agenda llena: se cambia por el repetidor que lleva más sin oírse
      if(!await preguntar('La agenda de WIO'+pon+' está llena','Para añadir a '+nombreVisto(n)+' hay que quitar a otro. El repetidor que lleva más sin oírse es '+(sale.name||'uno sin nombre')+(sale.visto?' ('+humanAgo(sale.visto*1000)+')':'')+'. Si vuelve a anunciarse, se podrá guardar otra vez.','Quitarlo y añadir')){ b.disabled=false; b.textContent=t; return; }
      const q=await srv('/wio/'+pon+'/borrar_contactos','POST',{confirmed:true,pubkeys:[sale.pubkey]});
      if(q&&q.borrados){ quitado=sale.name||'uno sin nombre'; r=await anade(); }
      else r=null;
    }
    if(r&&r.ok){ await scanNeighbors(pon); if(dlg.open) abrirFicha(pk); return; }
    b.disabled=false; b.textContent=t;
    el('#fnAire').textContent=quitado?'Ya hay sitio (he quitado a '+quitado+'), pero WIO'+pon+' no lo ha añadido. Vuelve a pulsar.':r&&r.llena?'La agenda de WIO'+pon+' está llena. Quita algún contacto desde su ficha y vuelve a probar.':'WIO'+pon+' no lo ha añadido: no contesta. Inténtalo otra vez.';
  };
  const guarda=async c=>{ el('#fnEstado').textContent='Guardando…'; const ok=await guardarFicha(pk,c);
    if(el('#fnEstado')) el('#fnEstado').textContent=ok?'Guardado.':'No se ha guardado: la Raspberry no contesta. Vuelve a intentarlo.'; if(ok) el('#fnT').textContent=nombreVisto(n); return ok; };
  const textos=()=>{ const c={}, g=fichaDe(pk); if(ap.value.trim()!==(g.apodo||'')) c.apodo=ap.value; if(no.value.trim()!==(g.nota||'')) c.nota=no.value; return c; };
  ap.onchange=no.onchange=()=>{ const c=textos(); if(Object.keys(c).length) guarda(c); };
  ap.onkeydown=e=>{ if(e.key==='Enter') ap.blur(); };
  el('#fnOculto').onchange=async e=>{ const b=e.currentTarget; if(!await guarda({oculto:b.checked})) b.checked=!b.checked; };
  el('#fnFav').onclick=async e=>{ const b=e.currentTarget, on=!fichaDe(pk).fav; if(await guarda({fav:on})){ b.textContent=on?'★':'☆'; b.setAttribute('aria-pressed',on); } };
  el('#fnX').onclick=()=>dlg.close();
  el('#fnClave').onclick=async e=>{ const b=e.currentTarget; try{ await navigator.clipboard.writeText(pk); b.lastChild.textContent=' Copiada'; }catch(x){ b.firstChild.textContent=pk; b.lastChild.textContent=''; } };
  // Cerrar con el texto a medias también lo guarda.
  dlg.onclose=()=>{ const c=textos(); if(Object.keys(c).length) guardarFicha(pk,c).then(ok=>{ if(!ok) avisoMapa('La ficha de '+n.name+' no se ha guardado: la Raspberry no contesta.','var(--warn)'); }); };
  const pulsa=(q,fn)=>{ const b=el(q); if(b) b.onclick=()=>{ dlg.close(); fn(); }; };
  pulsa('#fnEsc',()=>{ showTab('chat'); elegirConv(n.name,pk); $('#chatInput').focus(); });
  pulsa('#fnMapa',()=>{ if(fichaDe(pk).oculto) avisoMapa('Está oculto en el mapa: desmárcalo en su ficha.','var(--warn)'); verEnMapa(pk); });
  pulsa('#fnEnl',()=>abrirEnlace(n));
  pulsa('#fnAdm',()=>{ irAEquipo(0); administrar(mio?null:n); });
  pulsa('#fnQuitar',async()=>{
    if(!await preguntar('¿Quitar a '+nombreVisto(n)+' de la agenda?','Deja de estar en '+agenda.map(i=>'WIO'+i).join(' y ')+' y no podrás escribirle hasta que se vuelva a anunciar. Tu apodo y tu nota se conservan.','Quitar')) return;
    for(const i of agenda){ const r=await srv('/wio/'+i+'/borrar_contactos','POST',{confirmed:true,pubkeys:[pk]}); avisoMapa(r&&r.ok&&r.borrados?'Quitado de WIO'+i+'.':'WIO'+i+' no lo ha quitado: no contesta.',r&&r.borrados?undefined:'var(--warn)'); await scanNeighbors(i); }
    pintarNodos();
  });
  if(!dlg.open) dlg.showModal();
  dlg.scrollTop=0;
}

// Cómo te llega un nodo, por los anuncios suyos que hay en el registro de radio.
function resumenAnuncios(ms,ahora,cuantos=14){
  const g=[];
  for(const m of [...ms].sort((a,b)=>a.at-b.at)){   // el mismo anuncio llega por varios caminos: cuenta una vez, por el más corto
    const u=g[g.length-1];
    if(u&&m.at-u.at<600){ if(saltosDe(m)<saltosDe(u.m)) u.m=m; } else g.push({at:m.at,m});
  }
  const dia=t=>new Date(t*1000).setHours(0,0,0,0), dias=Array(cuantos).fill(0), por={};
  for(const {at,m} of g){
    const k=cuantos-1-Math.round((dia(ahora)-dia(at))/864e5); if(k>=0&&k<cuantos) dias[k]++;
    (por[m.path||'']||=[]).push(m);
  }
  const directos=por['']||[], camino=Object.entries(por).filter(([p])=>p).sort((a,b)=>b[1].length-a[1].length)[0];
  return {n:g.length,desde:g.length?g[0].at:0,dias,directos:directos.length,snr:mediana(directos.map(m=>m.snr)),camino:camino&&camino[1][0]};
}
function pintarAnuncios(caja,ms){
  const r=resumenAnuncios(ms,Date.now()/1000); if(!r.n) return;
  const max=Math.max(...r.dias), hace=k=>k===13?'hoy':k===12?'ayer':'hace '+(13-k)+' días', db=x=>x.toFixed(1).replace('.',',')+' dB';
  caja.innerHTML='<h4>Cómo te llega</h4>'+
    (max?'<div class="fnTira" role="img" aria-label="Anuncios oídos cada día, las dos últimas semanas">'+r.dias.map((n,k)=>'<i title="'+hace(k)+': '+(n?n+(n===1?' anuncio':' anuncios'):'nada')+'"'+(n?' class="si" style="height:'+Math.round(30+70*n/max)+'%"':'')+'></i>').join('')+'</div><div class="fnEje"><span>hace dos semanas</span><span>hoy</span></div>':'')+
    '<p>'+(r.n===1?'Se ha anunciado una vez, el ':'Se ha anunciado '+r.n+' veces desde el ')+new Date(r.desde*1000).toLocaleDateString('es-ES',{day:'numeric',month:'long'})+'.'+
      (r.directos?' '+(r.directos===r.n?'Siempre directo':'Directo '+(r.directos===1?'una vez':r.directos+' veces'))+', sin repetidores, con '+db(r.snr)+'.':'')+
      (r.camino?' Suele llegar por '+textoCamino(r.camino)+'.':'')+'</p>';
  caja.hidden=false;
}

// ===== Analisis de enlace: perfil de terreno, linea de vista y Fresnel =====
// Es lo que de verdad decide si un enlace a un monte funciona: no basta con
// "verse" en el mapa, la 1a zona de Fresnel tiene que ir despejada al 60%.
function pintarObjetivo(){
  const box=$('#cfg-objetivo-box');
  if(!INFRA.length){ if(box) box.hidden=true; return; }
  const o=INFRA[0], p=[o.lat,o.lon];
  $('#cfg-objetivo').textContent=o.name+' a '+distKm(REPEATER_POS,p).toFixed(2).replace('.',',')+' km '+rumbo(bearingDeg(REPEATER_POS,p));
}
function rellenarDestinosEnlace(){
  const sel=$('#link-target');
  if(!sel) return;
  const actual=sel.value;
  pintarObjetivo();
  const opts=INFRA.length?['<option value="__infra0">→ '+esc(INFRA[0].name)+' (objetivo)</option>']:[];
  for(const c of nodosUnidos(WIOS).sort((a,b)=>a.dist-b.dist)){
    if(c.advType!==2 || !c.pubkey || c.dist==null || c.dist<0.2 || c.dist>120) continue; // ni el propio nodo ni cosas absurdamente lejos
    opts.push('<option value="'+esc(c.pubkey)+'">→ '+esc(c.name||'repetidor')+' ('+kmTxt(c.dist)+(c.hops!=null?' · '+saltosTxt(c.hops):'')+')</option>');
  }
  sel.innerHTML=opts.join('');
  if(actual) sel.value=actual;
}
function puntoDestinoEnlace(){
  const v=$('#link-target').value;
  if(v==='__infra0' && INFRA.length) return {name:INFRA[0].name, lat:INFRA[0].lat, lon:INFRA[0].lon};
  const c=v&&nodosUnidos(WIOS).find(x=>x.pubkey===v);
  return c?{name:c.name||'repetidor', lat:c.lat, lon:c.lon, hops:c.hops}:null;
}
$('#btn-trace').onclick=async()=>{
  const btn=$('#btn-trace'), out=$('#traceOut');
  if(typeof rakSendTrace!=='function'){ avisoMapa('El puente con los WIO no ha cargado: recarga la página.','var(--warn)'); return; }
  const via=[...WIOS].reverse().find(wioEnlazado);
  if(!via){ avisoMapa('Ningún WIO conectado: no se puede enviar el traceroute.','var(--warn)'); return; }
  const destVal=$('#link-target').value;
  if(!destVal || destVal==='__infra0'){
    avisoMapa('Elige un repetidor de tus contactos en "Análisis de enlace": la infraestructura de referencia no tiene clave conocida y el traceroute necesita indicarle la ruta.','var(--warn)');
    return;
  }
  const pathHex=destVal.slice(0,2); // 1 byte de prefijo (flags=0), el firmware manda por sendDirect con esta ruta
  const dest=puntoDestinoEnlace()||{name:'el destino'};
  btn.disabled=true; out.style.display='';
  // La ruta es solo el propio destino: si no es vecino directo nadie lo reenvia.
  out.textContent='Enviando traceroute vía WIO'+via+' con ruta a '+dest.name+'...'+
    (dest.hops!=null && dest.hops>0 ? '\nEstá a '+dest.hops+' saltos: el traceroute solo llega a vecinos directos, lo normal es que no vuelva.' : '');
  try{
    const r=await rakSendTrace(via,pathHex);
    if(!r.hops.length){
      out.textContent='Respuesta recibida sin saltos registrados (SNR final '+r.finalSnr+' dB).';
    }else{
      const lineas=r.hops.map((h,i)=>'  '+(i+1)+'. hash '+h.hash+' · SNR '+h.snr+' dB');
      out.textContent='Ruta confirmada ('+r.hops.length+' salto'+(r.hops.length===1?'':'s')+'):\n'+lineas.join('\n')+
        (r.finalSnr!=null?'\n  SNR final: '+r.finalSnr+' dB':'');
    }
  }catch(e){
    out.textContent='Sin respuesta: '+e.message+'. Si "Analizar enlace" da Obstruido para este destino, es coherente: el paquete no llega, no es fallo del traceroute.';
  }
  finally{ btn.disabled=false; }
};

// Todo el cálculo del enlace, sin tocar la página. elev: cota de cada punto (m), del repetidor al destino; D en km.
function calculaEnlace(elev,D,h1,h2){
  const N=elev.length-1, a=elev[0], b=elev[N], terreno=[], los=[], fres=[];
  let margen=Infinity, km=0, cota=0, solo1=0, solo2=0, alto=0;
  for(let i=0;i<=N;i++){
    const t=i/N, d1=D*t, d2=D-d1;
    // Con la refracción normal (k=4/3) la Tierra "sube" hacia el centro del camino aunque el mapa la pinte plana.
    const ter=elev[i]+d1*d2/(12.75*1.33), linea=a+h1+(b+h2-a-h1)*t, r=0.6*17.31*Math.sqrt(d1*d2/(0.869618*D));
    terreno.push(ter); los.push(linea); fres.push(linea-r);
    if(!i||i===N) continue;
    if(linea-r-ter<margen){ margen=linea-r-ter; km=d1; cota=elev[i]; }
    // Altura que haría falta subiendo solo una de las dos antenas.
    solo1=Math.max(solo1,(ter+r-(b+h2)*t)/(1-t)-a); solo2=Math.max(solo2,(ter+r-(a+h1)*(1-t))/t-b);
    if(elev[i]>elev[alto]||!alto) alto=i;
  }
  return {ok:margen>=0,margen,km,cota,solo1:Math.ceil(solo1),solo2:Math.ceil(solo2),altoKm:D*alto/N,altoCota:elev[alto],terreno,los,fres};
}
// Mejor sitio del camino para un repetidor que oiga a los dos extremos: el que más margen deja. null si no hay ninguno.
function sitioRepetidor(elev,D,h1,h2,h=6){
  const N=elev.length-1; let mejor=null;
  for(let i=2;i<=N-2;i++){
    const a=calculaEnlace(elev.slice(0,i+1),D*i/N,h1,h); if(!a.ok) continue;
    const b=calculaEnlace(elev.slice(i),D*(N-i)/N,h,h2); if(!b.ok) continue;
    const margen=Math.min(a.margen,b.margen); if(!mejor||margen>mejor.margen) mejor={i,km:D*i/N,cota:elev[i],margen};
  }
  return mejor;
}
const ANTENAS={h1:6,h2:6}, MASTIL_MAX=60, layerSitio=L.layerGroup().addTo(map);
$('#btn-link-analyze').onclick=()=>{
  const dst=puntoDestinoEnlace();
  if(dst) abrirEnlace(dst); else avisoMapa('No encuentro el destino del enlace: elígelo de nuevo.','var(--warn)');
};
async function abrirEnlace(dst){
  const A=REPEATER_POS, B=[dst.lat,dst.lon], D=distKm(A,B), km=v=>v.toFixed(1).replace('.',','), m=v=>Math.round(v).toLocaleString('es-ES',{useGrouping:'always'})+' m';
  if(D<0.2||D>120){ avisoMapa('Está a más de 120 km o encima de tu repetidor: no hay enlace que calcular.','var(--warn)'); return; }
  let dlg=$('#dlgEnlace');
  if(!dlg){
    dlg=document.createElement('dialog'); dlg.id='dlgEnlace'; dlg.className='dlgBorrar dlgNodo dlgEnlace'; dlg.setAttribute('aria-labelledby','enT');
    document.body.appendChild(dlg);
    dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); });
  }
  const mando=(k,t)=>'<label for="en-'+k+'">'+t+' <output id="en-'+k+'-v"></output><input type="range" id="en-'+k+'" min="1" max="'+MASTIL_MAX+'" value="'+ANTENAS[k]+'"></label>';
  dlg.innerHTML='<div class="fnCab"><div><h3 id="enT" tabindex="-1" autofocus>¿Llega a '+esc(dst.name)+'?</h3><p>'+km(D)+' km al '+rumbo(bearingDeg(A,B))+', desde '+esc(REP_NOMBRE)+'</p></div><button type="button" id="enX" aria-label="Cerrar">✕</button></div>'+
    '<p id="enVer" role="status">Midiendo el terreno…</p><p id="enSitio" hidden><span id="enSitioTxt"></span> <button type="button" id="enSitioVer">Ver el sitio en el mapa</button></p><svg id="enSvg" role="img" aria-label="Perfil del terreno entre las dos antenas"></svg>'+
    '<div class="enAnt">'+mando('h1','Tu antena, a')+mando('h2','La suya, a')+'</div>'+
    '<p class="enLey">La línea une las dos antenas. La franja de debajo es el hueco que la señal necesita libre. El terreno ya lleva la curvatura de la Tierra; no cuenta árboles ni casas.</p>';
  const el=q=>dlg.querySelector(q); el('#enX').onclick=()=>dlg.close();
  if(!dlg.open) dlg.showModal();
  const N=Math.min(300,Math.max(100,Math.ceil(D/.25)));   // un punto cada 250 m: con menos se escapa un monte entero
  const abierto=el('#enSvg'); let elev;
  try{
    if(typeof rakElevations!=='function') throw new Error('recarga la página');
    elev=await rakElevations(Array.from({length:N},(_,i)=>[A[0]+(B[0]-A[0])*i/(N-1),A[1]+(B[1]-A[1])*i/(N-1)]));
    if(elev.length!==N||!elev.every(Number.isFinite)) throw new Error('faltan alturas');
  }catch(e){ if(abierto.isConnected) el('#enVer').textContent='No se ha podido medir el terreno: '+e.message+'.'; return; }
  if(!abierto.isConnected) return;   // mientras medía se abrió otro
  const pinta=()=>{
    ANTENAS.h1=+el('#en-h1').value; ANTENAS.h2=+el('#en-h2').value;
    el('#en-h1-v').textContent=ANTENAS.h1+' m'; el('#en-h2-v').textContent=ANTENAS.h2+' m';
    const r=calculaEnlace(elev,D,ANTENAS.h1,ANTENAS.h2), cabe=[r.solo1<=MASTIL_MAX&&'con la tuya a '+r.solo1+' m',r.solo2<=MASTIL_MAX&&'con la suya a '+r.solo2+' m'].filter(Boolean);
    el('#enVer').innerHTML=r.ok?'<b class="si">Hay paso.</b> En el punto más justo, el km '+km(r.km)+', sobran '+m(r.margen)+'.'
      :'<b class="no">El terreno tapa la señal.</b> En el km '+km(r.km)+' (a '+m(r.cota)+' de altitud) faltan '+m(-r.margen)+'. '+
        (cabe.length?'Pasaría '+cabe.join(' o ')+'.':'Subir las antenas no basta.');
    // Un repetidor por el medio: solo se busca si hace falta, y se puede ver el sitio en el mapa.
    const s=r.ok?null:sitioRepetidor(elev,D,ANTENAS.h1,ANTENAS.h2), t=s&&s.i/(N-1), ps=s&&[A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t];
    el('#enSitio').hidden=r.ok;
    el('#enSitioTxt').textContent=s?'Un repetidor en el km '+km(s.km)+', a '+m(s.cota)+' de altitud y con la antena a 6 m, oiría a los dos.'
      :'Por el camino recto no hay un punto con paso limpio hacia los dos: harían falta dos repetidores, o un monte a un lado.';
    el('#enSitioVer').hidden=!s;
    el('#enSitioVer').onclick=()=>{ dlg.close(); showTab('mapa'); layerSitio.clearLayers();
      const pin=L.circleMarker(ps,{radius:9,color:'#3fd67a',weight:3,fillOpacity:.35}).addTo(layerSitio).bindPopup('<b>Buen sitio para un repetidor</b><br>Oiría a '+esc(REP_NOMBRE)+' y a '+esc(dst.name)+'.<br>'+m(s.cota)+' de altitud<br>'+ps.map(v=>v.toFixed(5)).join(', '));
      setTimeout(()=>{ map.invalidateSize(); map.setView(ps,13); pin.openPopup(); },280); };
    dibujarPerfil(el('#enSvg'),r,D,s);
    // La misma respuesta queda pintada en el mapa; si se repite el destino, sustituye a la anterior.
    layerFresnel.eachLayer(l=>{ if(l._fresnelDst===dst.name) layerFresnel.removeLayer(l); });
    const linea=L.polyline([A,B],{color:r.ok?'#3fd67a':'#f26b6b',weight:3,opacity:.85,dashArray:r.ok?null:'8,6'}).addTo(layerFresnel).bindTooltip((r.ok?'Hay paso a ':'Tapado: ')+esc(dst.name)+' · '+km(D)+' km',{sticky:true});
    linea._fresnelDst=dst.name;
  };
  el('#en-h1').oninput=el('#en-h2').oninput=pinta; pinta();
}
function dibujarPerfil(svg,r,D,sitio){
  const W=Math.max(280,svg.clientWidth), H=svg.clientHeight||230, n=r.terreno.length-1, color=r.ok?'#11161a':'#a3271b';
  const min=Math.min(...r.terreno,...r.fres), max=Math.max(...r.terreno,...r.los), pie=22;
  const x=i=>(W*i/n).toFixed(1), y=v=>(14+(H-pie-24)*(1-(v-min)/((max-min)||1))).toFixed(1), pts=a=>a.map((v,i)=>x(i)+','+y(v)).join(' ');
  const peor=Math.round(r.km/D*n), km=v=>v.toFixed(D<10?1:0).replace('.',',')+' km';
  svg.setAttribute('viewBox','0 0 '+W+' '+H);
  svg.innerHTML='<polygon fill="'+(r.ok?'#1f7a4d':color)+'" opacity=".18" points="'+pts(r.los)+' '+pts(r.fres).split(' ').reverse().join(' ')+'"/>'+
    '<polygon fill="#11161a" points="'+pts(r.terreno)+' '+W+','+(H-pie)+' 0,'+(H-pie)+'"/>'+
    '<polyline fill="none" stroke="'+color+'" stroke-width="2"'+(r.ok?'':' stroke-dasharray="6 6"')+' points="'+pts(r.los)+'"/>'+
    (sitio?'<polyline fill="none" stroke="#1f7a4d" stroke-width="3" points="0,'+y(r.los[0])+' '+x(sitio.i)+','+(y(r.terreno[sitio.i])-12)+' '+W+','+y(r.los[n])+'"/><circle cx="'+x(sitio.i)+'" cy="'+(y(r.terreno[sitio.i])-12)+'" r="6" fill="#1f7a4d"/>':'')+
    '<circle cx="'+x(peor)+'" cy="'+y(r.terreno[peor])+'" r="4.5" fill="'+color+'"/>'+
    '<path fill="#11161a" d="M0 '+(H-pie-.5)+'h'+W+'v'+(pie+1)+'H0z"/><g fill="#cbd8d1" font-size="13"><text x="8" y="'+(H-6)+'">0 km</text><text x="'+(W/2)+'" y="'+(H-6)+'" text-anchor="middle">'+km(D/2)+'</text><text x="'+(W-8)+'" y="'+(H-6)+'" text-anchor="end">'+km(D)+'</text></g>';
}

// Grafo de malla: pregunta a cada repetidor conocido a quien oye DIRECTAMENTE
// (peticion binaria NEIGHBOURS) y dibuja esas aristas. Es topologia real, no
// la lista de contactos de tu propio WIO.
const layerMeshGraph=L.layerGroup().addTo(map);
$('#btn-mesh-graph').onclick=async()=>{
  const btn=$('#btn-mesh-graph'), status=$('#neighborsMapStatus');
  if(layerMeshGraph.getLayers().length){ layerMeshGraph.clearLayers(); btn.textContent='Grafo de malla'; status.textContent=''; return; }
  if(typeof rakRequestNeighbours!=='function'){ status.textContent='Puente no cargado'; return; }
  // Antes, con "WIO1 + WIO2" siempre iba por WIO2 aunque estuviera apagado.
  const conectado=i=>!!(wNodes[i]&&wNodes[i].device&&wNodes[i].device.gatt.connected);
  const pedido=$('#neighbors-via-select').value;
  const via = pedido!=='both' ? (conectado(+pedido)?+pedido:null) : ([...WIOS].reverse().find(conectado)||null);
  if(!via){ status.textContent='Ningún WIO conectado'+(pedido!=='both'?' (el elegido está desconectado)':''); return; }
  btn.disabled=true;
  try{
    // Repetidores con posicion conocida, de lo ya escaneado.
    const situados=nodosUnidos(WIOS).filter(c=>c.advType===2&&c.pubkey&&(c.lat||c.lon)), reps=situados.filter(c=>!c.aire);   // preguntar, solo a los de la agenda
    if(!reps.length){ status.textContent='Sin repetidores con posición: pulsa Actualizar primero'; return; }
    layerMeshGraph.clearLayers();
    let enlaces=0, consultados=0;
    // Indice por prefijo de 4 bytes, que es lo que devuelve NEIGHBOURS.
    const porPrefijo={};
    for(const c of situados) porPrefijo[c.pubkey.slice(0,8)]=c;
    // Techo de 8 (cada consulta tarda segundos): los mas faciles de alcanzar,
    // por saltos y luego distancia. Antes eran 8 cualesquiera, a veces de Portugal.
    reps.sort((a,b)=>((a.hops??99)-(b.hops??99)) ||
      (distKm(REPEATER_POS,[a.lat,a.lon])-distKm(REPEATER_POS,[b.lat,b.lon])));
    const trazados=new Set();
    for(const rep of reps.slice(0,8)){
      status.textContent='Preguntando a '+(rep.name||'repetidor')+' ('+(consultados+1)+'/'+Math.min(reps.length,8)+')...';
      try{
        const r=await rakRequestNeighbours(via, rep.pubkey);
        consultados++;
        for(const n of r.neighbours){
          const otro=porPrefijo[n.pubkey];
          if(!otro || otro.pubkey===rep.pubkey) continue; // sin posicion conocida: no hay donde trazarlo
          const par=[rep.pubkey,otro.pubkey].sort().join('|');
          if(trazados.has(par)) continue; // A oye a B y B oye a A: una sola linea
          trazados.add(par);
          L.polyline([[rep.lat,rep.lon],[otro.lat,otro.lon]],
            {color:'#5aaef0',weight:2,opacity:.7})
            .addTo(layerMeshGraph)
            .bindTooltip(esc(rep.name||'?')+' ↔ '+esc(otro.name||'?')+' · SNR '+esc(n.snr)+' dB');
          enlaces++;
        }
      }catch(e){ /* ese repetidor no contesto: seguimos con el resto */ }
    }
    status.textContent='Grafo: '+enlaces+' enlaces directos de '+consultados+' repetidores consultados'+
      (enlaces===0?' (ninguno reporta vecinos; muchos firmwares no llevan esa tabla)':'');
  }catch(e){ status.textContent='Error: '+e.message; }
  finally{ btn.disabled=false; if(layerMeshGraph.getLayers().length) btn.textContent='Quitar el grafo'; }
};
// Compartir contactos con la comunidad (mismo espiritu que HopRadar/analyzer):
// CSV de todo lo guardado de ambos WIO, tal cual esta en localStorage.
$('#btn-export-contacts').onclick=()=>{
  const rows=[['wio','nombre','tipo','saltos','lat','lon','pubkey']];
  const TIPOS={0:'nodo',1:'chat',2:'repetidor',3:'sala',4:'sensor'};
  for(const idx of WIOS){
    const saved=loadNeighbors(idx);
    if(!saved || !saved.contacts) continue;
    for(const c of saved.contacts){
      rows.push([idx,c.name||'',TIPOS[c.advType]||c.advType,c.hops??'',c.lat||'',c.lon||'',c.pubkey||'']);
    }
  }
  for(const c of nodosUnidos(WIOS)) if(c.aire) rows.push([c.idx,c.name,TIPOS[c.advType]||c.advType,c.hops??'',c.lat||'',c.lon||'',c.pubkey]);
  if(rows.length===1){ avisoMapa('No hay contactos guardados todavía. Pulsa "Actualizar vía WIO1/2" primero.','var(--warn)'); return; }
  // Los nombres los pone cualquiera en la malla: entre comillas (comas y
  // saltos de linea no parten la fila) y sin =,+,-,@ al principio, que Excel
  // ejecutaria como formula. El BOM hace que Excel lea bien las tildes.
  const celda=v=>{
    let t=String(v??'');
    if(/^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t="'"+t;
    return /[",\n\r;]/.test(t) ? '"'+t.replace(/"/g,'""')+'"' : t;
  };
  bajar('contactos','csv','\ufeff'+rows.map(r=>r.map(celda).join(',')).join('\r\n'));
};
function bajar(que,ext,datos){
  const a=document.createElement('a'), d=new Date();
  a.href=URL.createObjectURL(new Blob([datos],{type:{txt:'text/plain',csv:'text/csv',json:'application/json'}[ext]+';charset=utf-8'}));
  a.download='meshcore-'+que+'-'+[d.getFullYear(),d.getMonth()+1,d.getDate()].map(x=>String(x).padStart(2,'0')).join('-')+'.'+ext;
  a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

// Medir distancia entre dos puntos cualquiera (tu repetidor, un vecino, un
// monte...): dos clics, linea y km. No requiere que el destino tenga contacto.
let measuring=false, measurePts=[], measureLine=null, measureMarkers=[];
function measureReset(){
  measurePts=[];
  if(measureLine){ map.removeLayer(measureLine); measureLine=null; }
  measureMarkers.forEach(m=>map.removeLayer(m)); measureMarkers=[];
}
$('#btn-measure').onclick=()=>{
  measuring=!measuring;
  measureReset();
  const btn=$('#btn-measure');
  btn.style.background = measuring ? '#182130' : '';
  btn.style.borderColor = measuring ? '#cbd8d1' : '';
  avisoMapa(measuring ? 'Modo medir: toca dos puntos del mapa.' : '', measuring ? 'var(--warn)' : '');
  map.getContainer().style.cursor = measuring ? 'crosshair' : '';
};
map.on('click',(e)=>{
  if(placingIdx){
    const {lat,lng}=e.latlng;
    placeMarker(placingIdx,lat,lng);
    try{ localStorage.setItem('meshcore-w'+placingIdx+'-pos',JSON.stringify({lat,lon:lng})); }catch(e){}
    avisoMapa('WIO'+placingIdx+' colocado. Puedes arrastrar el pin para ajustar, o «Colocar en mapa» (en Gestión) para cambiarlo.','var(--dim)');
    map.getContainer().style.cursor='';
    placingIdx=null;
    return;
  }
  if(measuring){
    const p=[e.latlng.lat,e.latlng.lng];
    measurePts.push(p);
    measureMarkers.push(L.circleMarker(p,{radius:5,color:'#f2b23a',fillColor:'#f2b23a',fillOpacity:1}).addTo(map));
    if(measurePts.length===2){
      const d=distKm(measurePts[0],measurePts[1]);
      const b=bearingDeg(measurePts[0],measurePts[1]);
      if(measureLine) map.removeLayer(measureLine);
      measureLine=L.polyline(measurePts,{color:'#f2b23a',weight:2,dashArray:'6,4'}).addTo(map)
        .bindTooltip(d.toFixed(2).replace('.',',')+' km · rumbo '+b.toFixed(0)+'° ('+rumbo(b)+')',{permanent:true,direction:'center'}).openTooltip();
      $('#mapHint').textContent='Distancia: '+d.toFixed(2).replace('.',',')+' km · rumbo '+b.toFixed(0)+'° ('+rumbo(b)+'). Toca para medir otra vez.';
      measurePts=[]; measureMarkers.forEach(m=>map.removeLayer(m)); measureMarkers=[];
    }
    return;
  }
});

// Registro de la tarjeta del repetidor (diagnóstico y gestión remota).
function rlog(t){ const e=$('#rak-log'); e.textContent=(e.textContent+'\n'+t).split('\n').slice(-8).join('\n'); gLog(t); }

// ============ WIO: utilidades de la tarjeta ============
// Todo el Bluetooth lo lleva el relay del PC a traves del gateway de la Pi
// (meshcore-ble-gateway.js); el navegador no usa Web Bluetooth ni Web Serial.

function setBattBar(idx,pct){
  const fill=$('#w'+idx+'-battfill');
  fill.style.width=Math.max(0,Math.min(100,pct))+'%';
  fill.style.background = pct<20 ? 'var(--err)' : pct<45 ? 'var(--warn)' : 'var(--acc)';
}
function setWConnectedUI(idx,connected){
  const dot=$('#dot-w'+idx);
  if(!dot) return; // nodos sin tarjeta propia (ej. RAK por BLE) no tienen dot-w*
  dot.classList.toggle('on',connected);
  $('#devtabdot-w'+idx)?.classList.toggle('on',connected);
  $('#devpanel-w'+idx)?.classList.toggle('online',connected);
  if(connected) $('#devpanel-w'+idx)?.classList.remove('stale');
  else if(loadNodeState(idx)) $('#devpanel-w'+idx)?.classList.add('stale');
  const btn=$('#btn-w'+idx+'-connect');
  btn.textContent = connected ? 'Desconectar' : 'Conectar';
  btn.classList.toggle('p',!connected);
}
function setWDeviceStatus(idx,text,ok){
  const el=$('#w'+idx+'-device-status');
  if(el){ el.textContent=text; el.classList.toggle('mal', ok===false); }
}






// Conectar/desconectar lo hace connectWisblock de meshcore-ble-gateway.js (puente).
WIOS.forEach(i=>{ $('#btn-w'+i+'-connect').onclick=()=>connectWisblock(i); });

// ============ Gestión remota del RAK por LoRa (LOGIN + CLI, sin BLE) ============
// Mismo mecanismo que usa la app oficial: manda la contraseña de admin a
// través de un WIO ya conectado, la malla la lleva hasta el repetidor.
let rakRemotePubkey=null, rakRemoteVia=null;
// A quién se le manda la contraseña: el tuyo, o el que elijas en su ficha. Al cambiar se cierra la sesión y se vacía la contraseña.
let adminDestino=null;
function administrar(n){
  adminDestino=n; rakRemotePubkey=null; $('#rak-remote-pass').value=''; setRakRemoteReady(false);
  $('#g-admin-quien').textContent=n?nombreVisto(n):REP_NOMBRE; $('#g-admin-mio').hidden=!n;
  $('#btn-rak-legal').title=n?'Usa la antena de tu repetidor: solo vale para el tuyo':'';
  $('#g-sesion-estado').hidden=true; if(n) $('#rak-remote-pass').focus();
}
async function buscaAdmin(via){
  if(!adminDestino) return rakFindPubkey(via,REP_NOMBRE);
  const c=(await wNodes[via].getContacts()).find(x=>x.pubkey===adminDestino.pubkey);
  if(!c) throw new Error('«'+adminDestino.name+'» no está en la agenda de WIO'+via+': prueba con otro WIO.');
  return c;
}
function setRakRemoteReady(ready){
  $('#rak-remote-cmd').disabled=!ready; $('#btn-rak-remote-send').disabled=!ready;
  $$('.quick-rak-cmd').forEach(b=>b.disabled=!ready);
  $('#btn-rak-legal').disabled=!ready||!!adminDestino;
  gestionRepetidorEstado();
}
// Las respuestas CLI del repetidor llegan como mensajes privados suyos: quien
// espera una se engancha aqui (una a la vez) en vez de leer el chat a mano.
let esperaCli=null;
function respuestaRepetidor(m){
  if(!rakRemotePubkey) return;
  const a=String(m.from||'').toLowerCase(), b=rakRemotePubkey.toLowerCase();
  const n=Math.min(a.length,b.length,12);
  if(!n || a.slice(0,n)!==b.slice(0,n)) return;
  // Una respuesta que llega tarde a la pregunta anterior (por LoRa pasa) no
  // debe tomarse por la de esta: get radio leido como get tx daba 869 dBm.
  if(!esperaCli || (esperaCli.acepta && !esperaCli.acepta(m.text))){ rlog('Respuesta: '+m.text); return; }
  const r=esperaCli; esperaCli=null; clearTimeout(r.timer); r.resolve(m.text);
}
function preguntarRepetidor(cmd,ms=25000,acepta=null){
  return new Promise(async (resolve,reject)=>{
    const espera={resolve,acepta,timer:setTimeout(()=>{ if(esperaCli===espera) esperaCli=null;
      reject(new Error('sin respuesta en '+ms/1000+' s')); },ms)};
    esperaCli=espera;
    try{ await rakRemoteCmd(rakRemoteVia,rakRemotePubkey,cmd,false); }
    catch(e){ clearTimeout(espera.timer); if(esperaCli===espera) esperaCli=null; reject(e); }
  });
}
// La coma separa valores (get radio: 869.618,62.5,7,6); el decimal es siempre punto.
const numerosDe=t=>(String(t).match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
// Antena del repetidor (config.js: repetidor.antenaDbi y perdidaDb): con ella
// se pasa de potencia de salida a PRA. Sin poner nada, 6,5 dBi y sin pérdidas.
const RPT=typeof CFG!=='undefined'&&CFG.repetidor||{}, ANTENA_DBI=RPT.antenaDbi??6.5, PERDIDA_CABLE_DB=RPT.perdidaDb??0;
function veredictoLegal(radio,tx,af,dutyMedido){
  const coma=v=>String(v).replace('.',',');
  const lineas=[], faltan=[]; let ok=true;
  const [f,bw,sf,cr]=radio;
  if(f==null || bw==null) faltan.push('frecuencia y ancho (get radio)');
  if(tx==null) faltan.push('potencia (get tx)');
  if(f!=null && bw!=null){
    const lo=f-bw/2000, hi=f+bw/2000, dentro=lo>=869.4-1e-9 && hi<=869.65+1e-9;
    ok=ok&&dentro;
    lineas.push((dentro?'Bien:':'Mal:')+' frecuencia '+coma(f)+' MHz, ancho '+coma(bw)+' kHz: ocupa '+coma(lo.toFixed(4))+'–'+coma(hi.toFixed(4))+' MHz '+
      (dentro?'(dentro de 869,40–869,65)':'(¡se sale de la sub-banda 869,40–869,65!)'));
    const red=Math.abs(f-869.618)<0.001 && bw==62.5 && sf==7 && cr==6;
    lineas.push((red?'Bien:':'Ojo:')+' SF'+sf+' CR'+cr+(red?': es el preset Portugal 868'
      :': distinto del preset Portugal 868 (869,618 · 62,5 · SF7 · CR6), no hablaría con esa red'));
  }
  if(tx!=null){
    const pra=tx+ANTENA_DBI-PERDIDA_CABLE_DB-2.15, mw=Math.pow(10,pra/10), bien=pra<=27+1e-9;
    ok=ok&&bien;
    lineas.push((bien?'Bien:':'Mal:')+' potencia '+tx+' dBm: con antena de '+coma(ANTENA_DBI)+' dBi ≈ '+pra.toFixed(1).replace('.',',')+' dBm PRA ('+mw.toFixed(0)+' mW, límite 500 mW)');
  }
  if(af!=null){
    const max=100/(1+af);
    // El limite legal es el ciclo real; af solo pone el techo que permite el firmware.
    lineas.push((max<=10+1e-9?'Bien:':'Ojo:')+' Airtime factor '+af+': el firmware permitiría hasta '+max.toFixed(1).replace('.',',')+' % de emisión'+
      (max<=10+1e-9?'':' (con mucho tráfico podría pasar del 10 %; recomendado «set af 9»)'));
  }
  if(dutyMedido!=null){
    const bien=dutyMedido<=10; ok=ok&&bien;
    lineas.push((bien?'Bien:':'Mal:')+' ciclo de trabajo medido: '+dutyMedido.toFixed(2).replace('.',',')+' % (límite 10 %)');
  }
  return {ok:ok&&!faltan.length,lineas,faltan};
}
$('#btn-rak-legal').onclick=async()=>{
  const btn=$('#btn-rak-legal'), out=$('#rak-legal-out');
  if(!rakRemotePubkey){ rlog('Inicia sesión remota primero.'); return; }
  btn.disabled=true; out.style.display='';
  out.textContent='Preguntando al repetidor por radio (hasta 75 s)...';
  const r={};
  const uno=(lo,hi)=>t=>{ const n=numerosDe(t); return n.length===1 && n[0]>=lo && n[0]<=hi; };
  const preguntas=[
    ['radio','get radio',t=>{ const n=numerosDe(t); return n.length>=4 && n[0]>100 && n[0]<1100; }],
    ['tx','get tx',uno(-10,40)],
    ['af','get af',uno(0,100)],
  ];
  try{
    for(const [clave,cmd,acepta] of preguntas){
      try{ r[clave]=await preguntarRepetidor(cmd,25000,acepta); out.textContent+='\n· '+cmd+' → '+r[clave]; }
      catch(e){ out.textContent+='\n· '+cmd+' → '+e.message; }
    }
  }finally{ btn.disabled=!rakRemotePubkey; }
  let dutyMedido=null, dutyEdad='';
  try{
    const s=((await rakHistory(1)).samples||[]).slice(-1)[0];
    if(s && s.duty_cycle!=null){
      dutyMedido=s.duty_cycle;
      const h=(Date.now()/1000-s.at)/3600;
      dutyEdad=h<1?' (muestra de hace '+Math.round(h*60)+' min)':' (muestra de hace '+h.toFixed(h<10?1:0)+' h)';
    }
  }catch(e){}
  const radio=numerosDe(r.radio||'');
  const v=veredictoLegal(radio.slice(0,4), numerosDe(r.tx||'')[0], numerosDe(r.af||'')[0], dutyMedido);
  const titulo=v.faltan.length?'Sin veredicto: falta '+v.faltan.join(' y ')+'. Vuelve a probar.'
    :(v.ok?'Cumple':'Revisar');
  out.textContent+='\n\n'+titulo+' · ERC/REC 70-03, sub-banda 869,40–869,65 MHz (500 mW PRA, 10 %)\n'+v.lineas.join('\n')+
    (dutyEdad?'\n  (ciclo de trabajo: media desde el último arranque'+dutyEdad+')':'');
};

async function sendRemoteCmd(cmd,confirmed=false){
  if(!cmd) return;
  if(!rakRemotePubkey){ rlog('Inicia sesión remota primero.'); return; }
  try{
    await rakRemoteCmd(rakRemoteVia,rakRemotePubkey,cmd,confirmed);
    rlog('Enviado: '+cmd+' · la respuesta sale aquí en unos segundos.');
    return true;
  }catch(e){
    // El gateway decide qué es arriesgado; aquí solo se pregunta al usuario.
    if(!confirmed && /^CONFIRMAR:/.test(e.message)){
      if(await preguntar('¿Enviar «'+cmd+'» al repetidor?',e.message.replace(/^CONFIRMAR:\s*/,''),'Enviar'))
        return sendRemoteCmd(cmd,true);
      rlog('Cancelado: '+cmd);
      return;
    }
    rlog('No enviado: '+e.message);
  }
}
$$('.quick-rak-cmd').forEach(b=>b.onclick=()=>sendRemoteCmd(b.dataset.cmd));
// Telemetria remota (CayenneLPP): voltaje y temperatura reales del repetidor.
$('#btn-rak-telemetry').onclick=async()=>{
  const btn=$('#btn-rak-telemetry'), out=$('#rak-telemetry-out');
  const via=+$('#rak-status-via').value;
  if(typeof rakRequestTelemetry!=='function'){ rlog('Telemetría no disponible (falta el puente).'); return; }
  btn.disabled=true; out.style.display=''; out.textContent='Pidiendo telemetría por LoRa...';
  try{
    const target=await rakFindPubkey(via,REP_NOMBRE);
    const lpp=await rakRequestTelemetry(via,target.pubkey);
    if(!lpp.length){ out.textContent='El nodo no devolvió telemetría (puede no tener sensores configurados).'; return; }
    const NOMBRES=window.LPP_NOMBRES||{};
    out.textContent=lpp.map(x=>'· canal '+x.channel+' — '+(NOMBRES[x.type]||('tipo '+x.type))+': '+
      (x.value==null?'(no interpretado)':x.value+' '+x.unit)).join('\n');
  }catch(e){ out.textContent='Error: '+e.message; }
  finally{ btn.disabled=false; }
};

// Historico recogido por la Pi cada 15 min: el movil no puede hacer esto.
$('#btn-rak-history').onclick=async()=>{
  const btn=$('#btn-rak-history'), box=$('#rak-history-box'), info=$('#rak-history-info');
  if(typeof rakHistory!=='function'){ rlog('Histórico no disponible (falta el puente).'); return; }
  btn.disabled=true; box.style.display=''; info.textContent='Cargando histórico...';
  try{
    const h=await rakHistory(500);
    const s=(h.samples||[]).filter(x=>x.duty_cycle!=null && x.uptime>=3600);
    if(!s.length){
      info.textContent='Aún no hay muestras. La Pi toma una cada '+Math.round((h.every_seconds||900)/60)+
        ' min desde que consultas el estado una vez (así aprende a quién vigilar).';
      $('#rak-history-chart').innerHTML='';
      return;
    }
    const desde=new Date(s[0].at*1000).toLocaleString('es-ES');
    info.textContent=s.length+' muestras desde '+desde+' · cada '+Math.round((h.every_seconds||900)/60)+
      ' min · línea verde = batería (V), ámbar = duty cycle (%)';
    drawHistoryChart(s);
  }catch(e){ info.textContent='Error: '+e.message; }
  finally{ btn.disabled=false; }
};
// Grafica sin librerias: dos series normalizadas sobre el mismo lienzo.
function drawHistoryChart(samples){
  const W=600,H=140,P=6;
  const serie=(get)=>{
    const vals=samples.map(get);
    const min=Math.min(...vals), max=Math.max(...vals);
    const span=(max-min)||1;
    return vals.map((v,i)=>{
      const x=P+(W-2*P)*(samples.length>1? i/(samples.length-1):0.5);
      const y=H-P-(H-2*P)*((v-min)/span);
      return x.toFixed(1)+','+y.toFixed(1);
    }).join(' ');
  };
  const bat=serie(x=>x.bat_mv), duty=serie(x=>x.duty_cycle);
  $('#rak-history-chart').innerHTML=
    '<polyline fill="none" stroke="#3fd67a" stroke-width="2" points="'+bat+'"/>'+
    '<polyline fill="none" stroke="#f2b23a" stroke-width="2" points="'+duty+'"/>';
}

// Diagnostico remoto: contadores del repetidor por LoRa, sin login ni BLE.
$('#btn-rak-status').onclick=async()=>{
  const btn=$('#btn-rak-status');
  const via=+$('#rak-status-via').value;
  if(typeof rakRequestStatus!=='function'){ rlog('Diagnóstico remoto no disponible (falta el puente).'); return; }
  btn.disabled=true;
  try{
    rlog('Buscando el repetidor en los contactos de WIO'+via+'...');
    const target=await rakFindPubkey(via,REP_NOMBRE);
    rlog('Pidiendo estado a '+(target.name||'el repetidor')+' por LoRa...');
    const s=await rakRequestStatus(via,target.pubkey);
    const horas=(s.uptime/3600);
    $('#rs-bat').textContent=(s.bat_mv/1000).toFixed(2).replace('.',',')+' V';
    $('#rs-uptime').textContent= horas>48 ? (horas/24).toFixed(1).replace('.',',')+' días' : horas.toFixed(1).replace('.',',')+' h';
    const duty=s.uptime>=3600 ? s.duty_cycle : null; // recien reiniciado: duty sin sentido
    $('#rs-duty').textContent= duty==null ? '—' : duty.toFixed(2).replace('.',',')+' %';
    $('#rs-duty').className='v '+(duty==null?'':(duty>10?'bad':duty>5?'mid':'ok'));
    $('#rs-queue').textContent=s.tx_queue;
    $('#rs-recv').textContent=s.nb_recv.toLocaleString('es-ES');
    $('#rs-sent').textContent=s.nb_sent.toLocaleString('es-ES');
    $('#rs-noise').textContent=s.noise_floor+' dBm';
    $('#rs-rssi').textContent=s.last_rssi+' dBm / '+s.last_snr+' dB';
    $('#rs-flood').textContent=s.sent_flood.toLocaleString('es-ES')+' / '+s.recv_flood.toLocaleString('es-ES');
    $('#rs-dups').textContent=s.dups_flood+' flood · '+s.dups_direct+' dir';
    $('#rak-status-metrics').style.display='';
    rlog('Estado recibido · '+new Date().toLocaleTimeString('es-ES'));
  }catch(e){ rlog('Error pidiendo estado: '+e.message); }
  finally{ btn.disabled=false; }
};

// Estado de «Abrir sesión» justo debajo del botón (antes solo salía en la caja «Respuestas», al final de la tarjeta Consola).
let viaTocado=false;
function est(t,tipo){ rlog(t); const e=$('#g-sesion-estado'); if(!e) return; delete e.dataset.previo; e.hidden=false; e.className='gsub gestado'+(tipo?' '+tipo:''); e.textContent=t; }
const VIAS=['#rak-remote-via','#rak-status-via'].map(q=>$(q));
VIAS.forEach(s=>s.addEventListener('change',()=>{ viaTocado=true; }));
// Mientras no lo cambies tú, el desplegable apunta al primer WIO que está conectado (no a un WIO1 apagado).
setInterval(()=>{ if(viaTocado) return; const k=WIOS.find(q=>{ const n=wNodes[q]; return n&&n.device&&n.device.gatt.connected&&n._hydrated; }); if(k) VIAS.forEach(s=>{ s.value=String(k); }); },2000);

$('#btn-rak-remote-login').onclick=async()=>{
  if(typeof rakFindPubkey!=='function'){ est('Gestión remota no disponible (falta el puente).','err'); return; }
  const via=+$('#rak-remote-via').value;
  const pass=$('#rak-remote-pass').value;
  if(!pass){ est('Escribe la contraseña de admin del repetidor.','err'); return; }
  const nv=wNodes[via];
  if(!(nv&&nv.device&&nv.device.gatt.connected&&nv._hydrated)){
    const otro=WIOS.find(k=>{ const q=wNodes[k]; return q&&q.device&&q.device.gatt.connected&&q._hydrated; });
    est('WIO'+via+' no está conectado ahora.'+(otro?' Elige WIO'+otro+' en el desplegable.':' Enciende un WIO y espera a que ponga «Conectado».'),'err');
    if(otro){ $('#rak-remote-via').value=String(otro); viaTocado=true; }
    return;
  }
  const btn=$('#btn-rak-remote-login'); btn.disabled=true; btn.textContent='Abriendo…';
  const chip=$('#g-sesion-chip'); if(chip){ chip.className='gchip warn'; chip.textContent='● Abriendo…'; }
  try{
    est('Buscando el repetidor en los contactos de WIO'+via+'...');
    const target=await buscaAdmin(via);
    est('Encontrado: '+(target.name||'(sin nombre)')+'. Enviando login por LoRa...');
    await rakRemoteLogin(via,target.pubkey,pass);
    est('Login enviado. Esperando confirmación del repetidor (puede tardar unos segundos)...');
    let verdict=null;
    for(let i=0;i<10 && !verdict;i++){
      await new Promise(r=>setTimeout(r,1500));
      const st=await rakGetWioStatus(via);
      verdict=rakLoginPushVerdict(st);
    }
    if(verdict==='success'){
      rakRemotePubkey=target.pubkey; rakRemoteVia=via;
      est('Sesión abierta con '+(target.name||'el repetidor')+'. Ya puedes usar la consola.','ok');
      setRakRemoteReady(true);
    }else if(verdict==='failed'){
      est('Contraseña incorrecta: el repetidor ha rechazado el acceso.','err');
    }else{
      est('Sin confirmación del repetidor todavía. Puede que esté fuera de alcance por radio ahora mismo; prueba a enviar un comando igualmente, a veces el aviso de éxito se pierde mientras la confirmación en sí llega bien.');
      rakRemotePubkey=target.pubkey; rakRemoteVia=via;
      setRakRemoteReady(true);
    }
  }catch(e){ est(/timeout|no contesta|no responde/i.test(e.message)?'El WIO no responde ahora (el puente Bluetooth va cargado o el WIO está lejos). Inténtalo de nuevo en unos segundos.':'No se pudo abrir la sesión: '+e.message,'err'); }
  finally{ btn.disabled=false; btn.textContent='Abrir sesión'; gestionRepetidorEstado(); }
};
$('#g-admin-mio').onclick=()=>administrar(null);
$('#g-admin-quien').textContent=REP_NOMBRE;
$('#btn-rak-remote-send').onclick=async()=>{
  const cmd=$('#rak-remote-cmd').value.trim();
  const btn=$('#btn-rak-remote-send'); btn.disabled=true;
  if(await sendRemoteCmd(cmd)) $('#rak-remote-cmd').value='';
  btn.disabled=false;
};
$('#rak-remote-cmd').onkeydown=e=>{ if(e.key==='Enter') $('#btn-rak-remote-send').click(); };

// ==================== CHAT ====================
// El chat vivia solo en memoria: recargar la pagina (o que el kiosko de la Pi
// se reinicie) lo borraba entero aunque los mensajes siguieran en el nodo.
// Se guarda en localStorage de este navegador para que sobreviva a recargas.
const CHAT_LOG_KEY='meshcore-chat-log';
const CHAT_LOG_MAX=3000;
function loadChatLog(){
  try{ return JSON.parse(localStorage.getItem(CHAT_LOG_KEY))||[]; }
  catch(e){ return []; }
}
function saveChatLog(log){
  try{ localStorage.setItem(CHAT_LOG_KEY, JSON.stringify(log.slice(-CHAT_LOG_MAX))); }
  catch(e){ /* localStorage lleno o bloqueado: el chat sigue funcionando, solo no persiste */ }
}
// Una conversación es un canal ('chan0'…) o un privado ('p:Nombre'). Dos personas pueden llamarse
// igual: entonces detrás va su clave, y cada una tiene su conversación.
const SEP='\u0001';
let repes=new Set();
function mirarRepes(log){
  const de=new Map(), pon=(n,pk)=>{ if(n&&pk){ if(!de.has(n)) de.set(n,new Set()); de.get(n).add(pk.slice(0,12)); } };
  contactosChat().forEach(c=>pon(c.name,c.pubkey));
  for(const e of log) if(e.kind==='priv') pon(e.cls==='in'?e.who:e.a,e.pk);
  repes=new Set([...de].filter(([,s])=>s.size>1).map(([n])=>n));
}
const claveConv=(nombre,pk)=>'p:'+nombre+(pk&&repes.has(nombre)?SEP+pk.slice(0,12):'');
let convSel=null, convPk=null, canalSel='0';   // privado abierto (nombre y clave) o canal
const borradores=new Map();   // lo que dejaste a medias en cada conversación: no se va a otra
let enviando=false;
// Los de antes de la 1.53 no guardan a quién iban: sale del «… · a Nombre» del final del meta. Entero: «a Ana» no es «a Anabel».
function destinoDe(meta){ const m=String(meta||''), i=m.lastIndexOf('· a '); return i<0?'':m.slice(i+4).trim(); }
function convDe(e){ return e.kind==='priv'?claveConv(e.cls==='in'?e.who:e.a??destinoDe(e.meta),e.pk):e.kind; }
function convActual(){ return convSel?claveConv(convSel,convPk):'chan'+canalSel; }
// Los nombres de los canales los da cada WIO. ponytail: si dos WIO tienen canales distintos en el mismo
// hueco, manda el primero; para separarlos habría que guardar el WIO en cada mensaje.
function nombreCanal(kind){
  const n=String(kind).replace('chan',''), cs=leeLocal('meshcore-canales')||{};
  for(const i of WIOS) if(cs[i]&&cs[i][n]) return cs[i][n];
  return n==='0'?'Public':'Canal '+n;
}
function nombreConv(k){
  if(!k.startsWith('p:')) return nombreCanal(k);
  const [n,pk]=k.slice(2).split(SEP); return n+(pk?' ('+pk.slice(0,4)+')':'');
}
// Hasta dónde has leído cada conversación, con la hora de llegada que pone la Raspberry.
function leidos(){
  let l=leeLocal('meshcore-chat-leido');
  if(!l||!l.base){ l={base:+localStorage.getItem('meshcore-chat-visto')||Date.now()}; guardaLocal('meshcore-chat-leido',l); }
  return l;
}
const llegada=e=>e.rxat||e.at||0, leidoHasta=(l,k)=>l[k]||l[k.split(SEP)[0]]||l.base;
let zonaHash=()=>'';
// De qué zona viene cada mensaje de canal: la del primer repetidor que lo recogió (el que está junto a quien escribe) y,
// si no se conoce, la de otros mensajes suyos. De un repetidor que no está en la agenda se deduce por los que van pegados
// a él en las rutas (4 de cada 5 en la misma zona; medido: acierta en 219 de 220). Aproximado: quien viaja sale donde se le oyó la última vez.
function situador(log){
  const reps=nodosUnidos(WIOS).filter(c=>c.advType!==1&&c.pubkey&&c.dist!=null).map(c=>[c.pubkey,zonaDe(c.lat,c.lon)]), memo={}, autores=new Map(), juntos=leeLocal('meshcore-juntos')||{}, memo2={};
  const directa=h=>memo[h]??=(z=>z.size===1?[...z][0]:'')(new Set(reps.filter(r=>r[0].startsWith(h)).map(r=>r[1])));
  const deducida=h=>{ const n={}; let s=0; for(const [v,k] of Object.entries(juntos[h]||{})){ const z=directa(v); if(z){ n[z]=(n[z]||0)+k; s+=k; } }
    const m=Object.entries(n).sort((a,b)=>b[1]-a[1])[0]; return m&&s>1&&m[1]>=s*.8?m[0]:''; };
  const deHash=zonaHash=h=>memo2[h]??=directa(h)||deducida(h);
  const propio=e=>e.hops===0?zonaCasa:e.camino?e.camino.split(' ').map(deHash).find(Boolean)||'':'';
  for(const e of log) if(e.cls==='in'&&e.kind!=='priv'){ const z=propio(e); if(z) autores.set(autorYTexto(e)[0],z); }
  return e=>e.cls!=='in'||e.kind==='priv'?'':propio(e)||autores.get(autorYTexto(e)[0])||'';
}
let zonaChat=leeLocal('meshcore-chat-zona')||'', situa=()=>''; if(!GRUPOS.includes(zonaChat)) zonaChat='';
const meNombra=e=>[...String(e.text).matchAll(/@\[([^\]\n]{1,40})\]/g)].some(m=>esMio(m[1]));
// Lo tuyo, los privados y lo que te menciona se ven siempre.
const seVe=e=>!zonaChat||e.cls!=='in'||e.kind==='priv'||meNombra(e)||enGrupo(situa(e),zonaChat);
function sinLeer(log){
  const l=leidos(), n={};
  for(const e of log) if(e.cls==='in'&&seVe(e)){ const k=convDe(e); if(llegada(e)>leidoHasta(l,k)) n[k]=(n[k]||0)+1; }
  return n;
}
function marcarLeida(k){
  const l=leidos(), u=Math.max(0,...loadChatLog().filter(e=>e.cls==='in'&&convDe(e)===k).map(llegada));
  if(u>leidoHasta(l,k)){ l[k]=u; guardaLocal('meshcore-chat-leido',l); }
}
function viendoChat(){ return $('#tab-chat').classList.contains('on')&&document.visibilityState==='visible'; }
function colorDe(t){ let h=0; for(const c of String(t)) h=(h*31+c.charCodeAt(0))>>>0; return 'hsl('+(h%360)+',58%,74%)'; }
function etiquetaDia(at){
  const d=new Date(at), x=new Date(at), hoy=new Date();
  x.setHours(0,0,0,0); hoy.setHours(0,0,0,0);
  const dif=Math.round((hoy-x)/86400000);
  return dif===0?'Hoy':dif===1?'Ayer':d.toLocaleDateString('es-ES', {weekday:'long',day:'numeric',month:'long'});
}
// Los guardados antes de este cambio no traen hora: se saca de su "meta".
function atDesdeMeta(meta){
  const m=String(meta||'').match(/(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})/);
  return m?new Date(+m[3],m[2]-1,+m[1],+m[4],+m[5]).getTime():null;
}
// Texto de un mensaje: escapado y con las menciones @[nombre] como etiqueta y los
// enlaces http(s) pulsables (siempre en pestaña nueva y sin pasar datos).
function cuerpoHtml(t){
  let h=esc(t);
  h=h.replace(/@\[([^\]\n]{1,40})\]/g,'<span class="mencion">@$1</span>');
  h=h.replace(/https?:\/\/[^\s<]+/g,u=>{
    let corte=u.search(/&quot;|&#39;|&lt;|&gt;/); let url=corte>=0?u.slice(0,corte):u, resto=corte>=0?u.slice(corte):'';
    const m=url.match(/[.,;:!?)\]]+$/); if(m){ resto=m[0]+resto; url=url.slice(0,-m[0].length); }
    return '<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+url+'</a>'+resto;
  });
  return h;
}
const IC_RESP='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v3"/></svg>';
const IC_RUTA='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>';
const textoSaltos=n=>n==null?'':n===0?'directo':n+(n===1?' salto':' saltos');
const horaCorta=at=>new Date(at).toLocaleTimeString('es-ES', {hour:'2-digit',minute:'2-digit'});
// En un canal MeshCore el texto llega como «Nombre: mensaje».
function autorYTexto(e){
  const m=e.cls==='in'&&String(e.kind).startsWith('chan')&&String(e.text).match(/^([^:\n]{1,32}):\s*([\s\S]*)$/);
  return m?[m[1],m[2]]:[e.cls==='in'?e.who||'?':null,e.text];
}
function datosHtml(e,at){
  const chip=(t,c,ti)=>'<span class="dato'+(c?' '+c:'')+'"'+(ti?' title="'+esc(ti)+'"':'')+'>'+esc(t)+'</span>', m=String(e.meta||'');
  let h=at?'<time>'+horaCorta(at)+'</time>':'';
  if(e.cls==='in'){
    const snr=e.snr!=null?e.snr:(m.match(/SNR (-?\d+(?:[.,]\d+)?)/)||[])[1], via=(m.match(/· vía (.+)$/)||[])[1];
    const z=situa(e); if(z) h+=chip(zonaNombre(z),'zona','Zona aproximada: la del primer repetidor que lo recogió');
    if(e.hops!=null) h+=chip(textoSaltos(e.hops),'','Repetidores por los que pasó hasta tu WIO');
    if(snr!=null){ const v=+String(snr).replace(',','.'); h+=chip(String(v).replace('.',',')+' dB',v>=5?'bien':v>=0?'justo':'mal','Lo clara que le llegó la señal a tu WIO (SNR). Más de 5 es muy buena; menos de 0, justa'); }
    if(via) h+=chip(via,'via','WIO que lo oyó');
  }else{
    const por=(m.match(/enviado por ([^·]+)/)||[])[1];
    if(por) h+=chip('por '+por.trim());
    if(e.ack) h+='<span class="acuse'+(e.entregado!=null?' si':'')+'" data-ack="'+esc(e.ack)+'" title="El equipo del destinatario confirma cuando lo recibe">'+textoAcuse(e.entregado)+'</span>'+(e.entregado==null&&at&&Date.now()-at>60000?'<button type="button" class="resp reenviar" title="No ha llegado confirmación: puede que no lo recibiera">Reenviar</button>':'');
  }
  return h;
}
// Panel abierto de un día para otro: lo de «Hoy» ya es «Ayer».
let diaPintado=new Date().toDateString();
setInterval(()=>{ const h=new Date().toDateString(); if(h!==diaPintado){ diaPintado=h; if(!chatBusca) rehacerChat(); } },60000);
function separarDia(at){
  const box=$('#chatBox'), dia=at&&new Date(at).toDateString(); if(!dia||box.dataset.lastDay===dia) return;
  box.dataset.lastDay=dia;
  box.insertAdjacentHTML('beforeend','<div class="msg sys daysep"><span>'+esc(etiquetaDia(at))+'</span></div>');
}
// Ratos sin poder hablar con ningún WIO. Si siguió encendido guarda los mensajes (hasta 256) y los da al volver:
// solo se dicen los ratos de los que no llegó nada, que es cuando no se sabe si nadie habló o si estaba apagado,
// y aquellos en que se le llenó la memoria: entonces tira los más antiguos.
const CABEN_WIO=256, seLleno=r=>(r[2]||0)>=CABEN_WIO;
const ratosMudos=(ratos,log)=>ratos.filter(r=>seLleno(r)||!log.some(e=>e.cls==='in'&&e.at>=r[0]*1000&&e.at<=r[1]*1000));
function textoSordo(r){
  const [a,b]=r;
  const hora=t=>new Date(t*1000).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}), dia=t=>new Date(t*1000).toLocaleDateString('es-ES',{day:'numeric',month:'long'});
  const cuando=dia(a)===dia(b)?'De '+hora(a)+' a '+hora(b):'Desde las '+hora(a)+' del '+dia(a)+' hasta las '+hora(b)+' del '+dia(b);
  return cuando+(seLleno(r)?' el WIO estuvo sin conexión y se le llenó la memoria ('+CABEN_WIO+' mensajes): pueden faltar los primeros de ese rato.':' no llegó nada: el WIO estaba sin conexión, quizá apagado.');
}
// Segundos sin hablar con ningún WIO entre dos horas.
const segSordo=(ratos,ini,fin)=>ratos.reduce((s,r)=>s+Math.max(0,Math.min(r[1],fin)-Math.max(r[0],ini)),0);
// Cuánto se ha estado sin hablar con el WIO en una semana: dice si el PC que hace de puente se duerme.
function resumenSordo(ratos,ahora){
  const desde=ahora-7*86400, l=ratos.filter(r=>r[1]>desde), m=Math.round(segSordo(ratos,desde,ahora)/60), mas=Math.max(0,...l.map(r=>r[2]||0));
  if(!l.length) return 'Ningún rato de más de 20 minutos apuntado.';
  return (m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':''))+' en '+l.length+(l.length===1?' rato':' ratos')+'. Si el WIO sigue encendido guarda los mensajes y los entrega al volver; las medidas de radio y del repetidor de esos ratos se pierden.'+
    (mas?' Lo más que ha guardado de una vez: '+mas+(mas===1?' mensaje':' mensajes')+'; le caben '+CABEN_WIO+'.':'');
}
function ratoSordo(r){ $('#chatBox').insertAdjacentHTML('beforeend','<div class="msg sys sordo" title="Encendido y sin conexión, el WIO guarda los mensajes y los entrega después">'+textoSordo(r)+'</div>'); }
// Añade una burbuja (o un aviso) al final de la conversación abierta.
function burbuja(e,nuevo){
  const box=$('#chatBox'), at=e.at||atDesdeMeta(e.meta), d=document.createElement('div');
  if(e.cls==='sys'){ d.className='msg sys'; d.textContent=e.text; box.appendChild(d); return d; }
  separarDia(at);
  const [quien,cuerpo]=autorYTexto(e), prev=box.lastElementChild;
  d.className='msg '+e.cls+(e.kind==='priv'?' priv':'')+(nuevo?' nuevo':'');
  d.dataset.kind=e.kind; d.dataset.quien=quien||''; if(at) d.dataset.at=at;
  if(e.rxat){ d.dataset.rxat=e.rxat; if(e.rxat-at>600000) d.dataset.tarde=1; if(e.hops!=null) d.dataset.hops=e.hops; if(e.snr!=null) d.dataset.snr=e.snr; if(e.camino) d.dataset.camino=e.camino; }
  // Mensajes seguidos del mismo remitente (menos de 5 min): sin repetir el nombre.
  if(prev&&prev.classList.contains(e.cls)&&prev.dataset.quien===d.dataset.quien&&at&&at-prev.dataset.at<300000) d.classList.add('cont');
  if(quien) d.style.setProperty('--autor',colorDe(quien));
  d.innerHTML=(quien?'<div class="who"><b'+(e.cls==='in'?' role="button" tabindex="0" title="Situar en el mapa"':'')+'>'+esc(quien)+'</b></div>':'')+'<div class="body">'+cuerpoHtml(cuerpo)+'</div><div class="meta">'+datosHtml(e,at)+
    (e.cls==='in'?'<span class="acc"><button type="button" class="resp" title="Responder a '+esc(quien)+'">'+IC_RESP+'<span>Responder</span></button>'+
      (e.rxat?'<button type="button" class="resp ruta" title="Por dónde llegó este mensaje">'+IC_RUTA+'<span>Ruta</span></button>':'')+'</span>':'')+'</div>';
  if(chatBusca) resaltar(d,plano(chatBusca));
  box.appendChild(d);
  return d;
}
function chatAdd(cls,who,text,meta,persist=true,dedupKey=null,kind='out',at=null,extra=null,subir=true){
  if(at==null&&persist) at=Date.now();
  const box=$('#chatBox'), e={cls,who,text,meta,dedupKey,kind,at,...(extra||{})};
  if(cls!=='sys') situa=situador([...loadChatLog(),e]);
  if(persist&&cls!=='sys'){
    const log=loadChatLog(); log.push(e); saveChatLog(log); historial?.push(e);
    if(subir) srv('/chat','POST',{entries:[e]});
    if(kind==='priv'){ const n=repes.size; mirarRepes(log); if(repes.size!==n&&!chatBusca) return rehacerChat(); }   // ha aparecido otro con ese nombre
  }
  if(cls!=='sys'&&!seVe(e)){ if(convDe(e)===convActual()&&!chatBusca) pintarZonasChat(loadChatLog().filter(x=>convDe(x)===convActual())); }
  else if(cls==='sys'||(convDe(e)===convActual()&&!chatBusca)){
    box.querySelector('.vacio')?.remove();
    const pegado=box.scrollHeight-box.scrollTop-box.clientHeight<140;   // si estabas leyendo arriba, no te arrastra
    burbuja(e,persist);
    while(box.children.length>600) box.firstElementChild.remove();   // días de chat abierto
    if(pegado||cls!=='in') box.scrollTop=box.scrollHeight;
    if(cls==='in'&&viendoChat()){ if(pegado) marcarLeida(convActual()); else nuevosAbajo++; }
    actualizarAlFinal();
    if(cls!=='sys'&&persist) pintarCabecera(loadChatLog().filter(x=>convDe(x)===convActual()));
  }
  if(cls!=='sys'&&persist) pintarContactos();
}
// Pinta la conversación abierta: lo último, con una línea donde empieza lo que no habías leído.
const VER_DE_GOLPE=150;
let chatVer=VER_DE_GOLPE, chatBusca='', historial=null;   // historial: el entero de la Raspberry, solo mientras buscas
const plano=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function resaltar(el,q){
  const w=document.createTreeWalker(el.querySelector('.body'),NodeFilter.SHOW_TEXT), ns=[]; while(w.nextNode()) ns.push(w.currentNode);
  for(const n of ns){
    const i=plano(n.data).indexOf(q); if(i<0||i+q.length>n.length) continue;
    const r=n.splitText(i), m=document.createElement('mark'); r.splitText(q.length); r.replaceWith(m); m.append(r);
  }
}
// Botones de zona del canal abierto y, con uno puesto, cuántos mensajes deja fuera.
function pintarZonasChat(todos){
  const de=convSel||chatBusca?[]:todos.filter(e=>e.cls==='in'), zs=de.map(situa), hay=zs.some(Boolean)||(zonaChat&&de.length);
  $('#chatZonas').hidden=!hay; $('#chatFuera').hidden=!hay||!zonaChat; if(!hay) return;
  repintar($('#chatZonas'),botonesZona(zonaChat,contarGrupos(zs)));
  const fuera=de.filter(e=>!seVe(e)), sin=fuera.filter(e=>!situa(e)).length, otros=fuera.length-sin;
  $('#chatFuera').textContent=!fuera.length?'No se queda ningún mensaje fuera.':'No se ven: '+[otros?otros+' de otras zonas':'',sin?sin+' sin situar':''].filter(Boolean).join(' y ')+'.';
}
$('#chatZonas').onclick=e=>{ const b=e.target.closest('button'); if(!b) return; zonaChat=b.dataset.z; guardaLocal('meshcore-chat-zona',zonaChat); chatVer=VER_DE_GOLPE; rehacerChat(); };
// Cabecera: qué conversación es y qué hay en ella.
function pintarCabecera(todos){
  pintarZonasChat(todos);
  const gente=new Set(todos.filter(e=>e.cls==='in').map(e=>autorYTexto(e)[0])).size, c=convSel&&contactoSel();
  if(c) $('#chatTitulo').innerHTML='<button type="button" class="titFicha" title="Abrir su ficha">'+esc(nombreVisto(c))+'</button>';
  else $('#chatTitulo').textContent=nombreConv(convActual());
  $('#chatSub').textContent=convSel?'Privado'+(repes.has(convSel)&&convPk?' · clave '+convPk.slice(0,4)+'…':'')+(c?' · '+(textoSaltos(c.hops)||'sin ruta fija'):''):
    !todos.length?'Canal':(gente?gente+(gente===1?' persona':' personas')+' · ':'')+todos.length+(todos.length===1?' mensaje':' mensajes');
  $('#chatDownload').disabled=$('#chatClear').disabled=!todos.length;
}
function rehacerChat(){
  mirarRepes(loadChatLog());
  const q=plano(chatBusca), fuente=q&&historial||loadChatLog(); situa=situador(fuente);
  if(!$('#tab-chat').classList.contains('on')) return pintarContactos(), refreshChatUI();   // sin verlo no se monta: showTab lo rehace al abrirlo
  const casa=e=>plano(e.text).includes(q)||plano(e.who||'').includes(q);
  const box=$('#chatBox'), k=convActual(), todos=fuente.filter(e=>convDe(e)===k), l=leidos();
  const nuevos=q?[]:todos.filter(e=>e.cls==='in'&&seVe(e)&&llegada(e)>leidoHasta(l,k));
  const casan=q?todos.filter(casa):todos.filter(seVe);
  const log=casan.slice(-Math.max(chatVer,nuevos.length+20));
  box.innerHTML=''; delete box.dataset.lastDay;
  if(casan.length>log.length) box.innerHTML='<button type="button" class="verMas">Ver '+Math.min(VER_DE_GOLPE,casan.length-log.length)+' anteriores</button>';
  if(!log.length) box.innerHTML='<div class="vacio">'+(q?'Nada con «'+esc(chatBusca)+'» en esta conversación.':
    convSel&&!convPk&&repes.has(convSel)?'Hay varios contactos que se llaman «'+esc(convSel)+'».<br>Elige cuál en «+ Privado».':convSel?'Aún no habéis hablado. Escribe abajo para empezar.':todos.length?'Ningún mensaje de esta zona todavía.':'Aún no ha llegado nada a este canal.<br>Los mensajes se recogen solos, también con el panel cerrado.')+'</div>';
  let linea=null;
  const ratos=q||convSel||!log.length?[]:ratosMudos(leeLocal('meshcore-sordo')||[],fuente).filter(r=>r[0]*1000>=(log[0].at||0));
  for(const e of log){
    while(ratos.length&&(e.at||0)>=ratos[0][0]*1000) ratoSordo(ratos.shift());
    if(e===nuevos[0]&&viendoChat()){
      separarDia(e.at);
      box.insertAdjacentHTML('beforeend','<div id="chatNuevos" class="msg sys daysep"><span>'+nuevos.length+(nuevos.length===1?' mensaje nuevo':' mensajes nuevos')+'</span></div>');
      linea=box.lastElementChild;
    }
    burbuja(e);
  }
  ratos.forEach(ratoSordo);
  if(q){   // lo que hay en las demás, para saltar a ellas sin repetir la búsqueda
    const otras=new Map(); for(const e of fuente){ const c=convDe(e); if(c!==k&&c!=='p:'&&casa(e)){ const o=otras.get(c)||{n:0}; o.n++; if(e.pk) o.pk=e.pk; otras.set(c,o); } }
    if(otras.size) box.insertAdjacentHTML('beforeend','<div class="enOtras"><span>También sale en</span>'+[...otras].sort((a,b)=>b[1].n-a[1].n).slice(0,8).map(([c,o])=>'<button type="button" data-k="'+esc(c)+'" data-pk="'+esc(o.pk||'')+'">'+esc(nombreConv(c))+' <b>'+o.n+'</b></button>').join('')+'</div>');
  }
  box.scrollTop=linea?Math.max(0,linea.offsetTop-box.offsetTop-16):box.scrollHeight;
  nuevosAbajo=0; actualizarAlFinal();
  if(viendoChat()) marcarLeida(k);
  pintarCabecera(todos);
  $('#chatBuscarN').textContent=q?casan.length+(casan.length===1?' mensaje':' mensajes'):'';
  pintarContactos(); refreshChatUI();
}
$('#chatBox').addEventListener('click',e=>{
  const otra=e.target.closest('.enOtras button');
  if(otra){
    const q=chatBusca, h=historial, c=otra.dataset.k;
    if(c.startsWith('p:')) elegirConv(c.slice(2).split(SEP)[0],otra.dataset.pk); else elegirCanal(c.slice(4));
    historial=h; $('#chatBuscarT').value=q; chatBusca=q; buscarEnChat(true); rehacerChat(); return;
  }
  if(!e.target.closest('.verMas')) return;
  const box=$('#chatBox'), abajo=box.scrollHeight-box.scrollTop;
  chatVer+=VER_DE_GOLPE; rehacerChat(); box.scrollTop=box.scrollHeight-abajo;   // sin moverte de donde leías
});
// Buscar: en la conversación abierta, y dice en qué otras sale. Mira el historial entero, no solo lo que guarda el navegador.
function buscarEnChat(abrir){
  $('#chatBuscar').hidden=!abrir; $('#chatBuscarB').setAttribute('aria-expanded',String(abrir));
  const habia=chatBusca; if(abrir){ $('#chatBuscarT').focus(); if(!historial) srv('/chat','GET').then(r=>{ if(r&&Array.isArray(r.log)&&!$('#chatBuscar').hidden){ historial=r.log; if(chatBusca) rehacerChat(); } }); }
  else{ $('#chatBuscarT').value=''; chatBusca=''; historial=null; if(habia) rehacerChat(); }
}
$('#chatBuscarB').onclick=()=>buscarEnChat($('#chatBuscar').hidden);
$('#chatBuscarT').oninput=()=>{ chatBusca=$('#chatBuscarT').value.trim(); rehacerChat(); };
$('#chatBuscarT').onkeydown=e=>{ if(e.key==='Escape'){ e.stopPropagation(); buscarEnChat(false); $('#chatBuscarB').focus(); } };
// Botón «Ir al final» cuando estás leyendo mensajes antiguos.
let nuevosAbajo=0;
function actualizarAlFinal(){
  const box=$('#chatBox'), b=$('#chatAlFinal'); if(!box||!b) return;
  const falta=box.scrollHeight-box.scrollTop-box.clientHeight;
  if(nuevosAbajo&&falta<60&&viendoChat()){ nuevosAbajo=0; marcarLeida(convActual()); pintarContactos(); }   // has bajado hasta lo nuevo
  b.hidden = falta<260&&!nuevosAbajo;
  b.textContent=nuevosAbajo?'↓ '+nuevosAbajo+(nuevosAbajo===1?' mensaje nuevo':' mensajes nuevos'):'↓ Ir al final';
}
// Dos pestañas del panel comparten la copia: la que no lo recibió también lo pinta.
window.addEventListener('storage',e=>{ if(e.key===CHAT_LOG_KEY&&!chatBusca&&$('#tab-chat').classList.contains('on')) rehacerChat(); else if(e.key===CHAT_LOG_KEY) pintarContactos(); });
// Al volver a la ventana con el chat abierto, lo que llegó mientras tanto queda señalado y leído.
document.addEventListener('visibilitychange',()=>{ if(viendoChat()&&!chatBusca&&sinLeer(loadChatLog())[convActual()]) rehacerChat(); });
function chatAviso(t){
  document.getElementById('chatAvisoUno')?.remove();
  chatAdd('sys',null,t,'',false);
  const l=$('#chatBox').lastElementChild; if(l) l.id='chatAvisoUno';
}
// ---- Exportar: la conversación abierta o todo, para leer (texto), para Excel (CSV) o para otro programa (JSON). ----
function chatATexto(log){
  let conv=null, dia=null, s='';
  const orden=[...new Set(log.map(convDe))];
  for(const e of orden.flatMap(k=>log.filter(x=>convDe(x)===k))){
    const k=convDe(e), d=new Date(e.at).toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'}), [quien,cuerpo]=autorYTexto(e);
    if(k!==conv){ s+=(s?'\n\n':'')+'== '+(k.startsWith('p:')?'Privado con ':'Canal ')+nombreConv(k)+' ==\n'; conv=k; dia=null; }
    if(d!==dia){ s+='\n'+d+'\n'; dia=d; }
    s+='['+horaCorta(e.at)+'] '+(quien||'Yo')+': '+cuerpo+'\n';
  }
  return s;
}
function chatACsv(log){
  // Un texto que empiece por = + - @ lo ejecutaría Excel como fórmula, y lo escribe cualquiera de la malla.
  const c=v=>{ const s=String(v??''); return '"'+(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(,\d+)?$/.test(s)?"'":'')+s.replace(/"/g,'""')+'"'; };
  const num=v=>v==null?'':String(v).replace('.',',');
  const filas=log.map(e=>{
    const d=new Date(e.at), [quien,cuerpo]=autorYTexto(e);
    return [d.toLocaleDateString('es-ES'),d.toLocaleTimeString('es-ES'),nombreConv(convDe(e)),quien||'Yo',cuerpo,e.hops,num(e.snr),num(e.entregado==null?null:e.entregado/1000)].map(c).join(';');
  });
  return '\ufeff'+['Fecha;Hora;Conversación;Quién;Mensaje;Saltos;SNR (dB);Entregado en (s)',...filas].join('\r\n');
}
function abrirExportar(todo){
  let dlg=document.getElementById('dlgExportar');
  if(!dlg){
    dlg=document.createElement('dialog'); dlg.id='dlgExportar'; dlg.className='dlgBorrar'; dlg.setAttribute('aria-labelledby','dlgExpT');
    const op=(n,v,txt,sub)=>'<label><input type="radio" name="'+n+'" value="'+v+'"><span>'+txt+(sub?'<small>'+sub+'</small>':'')+'</span></label>';
    dlg.innerHTML='<h3 id="dlgExpT">Exportar el chat</h3><form method="dialog"><fieldset><legend>Qué</legend>'+op('que','conv','Solo «<b id="expConv"></b>»')+op('que','todo','Todo el chat')+
      '</fieldset><fieldset><legend>Formato</legend>'+op('fmt','txt','Texto','para leer o compartir')+op('fmt','csv','Excel (CSV)','una fila por mensaje, con saltos y señal')+op('fmt','json','JSON','todos los datos, para otro programa')+
      '</fieldset><div class="dlgBt"><button type="button" id="expNo">Cancelar</button><button type="button" id="expSi" class="p">Descargar</button></div></form>';
    document.body.appendChild(dlg);
    dlg.querySelector('[name=fmt]').checked=true;
    dlg.querySelector('#expNo').onclick=()=>dlg.close();
    dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); });
    dlg.querySelector('#expSi').onclick=async()=>{
      const f=dlg.querySelector('form'), k=convActual(), que=f.que.value, fmt=f.fmt.value; dlg.close();
      const r=await srv('/chat','GET');   // el historial entero está en la Raspberry
      const log=((r&&r.log)||loadChatLog()).filter(e=>que==='todo'||convDe(e)===k);
      const datos=fmt==='txt'?chatATexto(log):fmt==='csv'?chatACsv(log):JSON.stringify(log,null,1);
      bajar(que==='todo'?'chat':plano(nombreConv(k)).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'chat',fmt,datos);
    };
  }
  dlg.querySelector('#expConv').textContent=nombreConv(convActual());
  dlg.querySelector('[name=que][value='+(todo?'todo':'conv')+']').checked=true;
  dlg.showModal();
}
$('#chatDownload').onclick=()=>abrirExportar(false);
function alcanceBorrado(){
  const k=convActual();
  return {titulo:(convSel?'':'el canal ')+'«'+nombreConv(k)+'»', cuantos:loadChatLog().filter(e=>convDe(e)===k), resto:e=>convDe(e)!==k, conv:!!convSel, que:convSel?{conv:convSel,...(repes.has(convSel)?{pk:(convPk||'').slice(0,12)}:{})}:{canal:k}};
}
function alcanceTodo(){ return {titulo:'todo el chat', cuantos:loadChatLog(), resto:()=>false, que:{todo:true}}; }
function abrirBorrado(todo){
  const a=todo?alcanceTodo():alcanceBorrado(), n=a.cuantos.length;
  let dlg=document.getElementById('dlgBorrar');
  if(!dlg){
    dlg=document.createElement('dialog'); dlg.id='dlgBorrar'; dlg.className='dlgBorrar';
    dlg.innerHTML='<h3></h3><p></p><div class="dlgBt"><button type="button" id="dlgNo" autofocus>Cancelar</button><button type="button" id="dlgSi" class="peligro"></button></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('#dlgNo').onclick=()=>dlg.close();
    dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); });
  }
  dlg.querySelector('h3').textContent=n?('¿Borrar '+a.titulo+'?'):'No hay nada que borrar';
  dlg.querySelector('p').textContent=n?(n+(n===1?' mensaje guardado':' mensajes guardados')+' (en este navegador y en la Raspberry). No se borra nada de los nodos: si llegan de nuevo, volverán a aparecer.'):'En esta vista no hay mensajes guardados.';
  const si=dlg.querySelector('#dlgSi'); si.textContent=n?'Borrar mensajes':'Cerrar';
  si.onclick=async()=>{
    dlg.close();
    if(!n) return;
    if(!await srv('/chat/borrar','POST',a.que)){ chatAviso('No se ha borrado: la Raspberry no contesta. Inténtalo otra vez.'); return; }
    saveChatLog(loadChatLog().filter(a.resto)); if(historial) historial=historial.filter(a.resto);   // también de la búsqueda abierta
    if(a.conv) elegirCanal('0'); else rehacerChat();
  };
  dlg.showModal();
}
$('#chatClear').onclick=()=>abrirBorrado(false);
// ==================== ANALITICA DE RADIO ====================
// Las medidas RF (SNR/RSSI por paquete) las da el nodo en el aviso 0x88 y las
// acumula el gateway en la Pi: aqui solo se agrupan y se dibujan.
// Cada grafica se dibuja al tamaño real de su hueco (viewBox = pixeles): con un
// viewBox fijo estirado el texto salia diminuto en pantallas anchas.
const G_TXT='#a9b4ae', G_DIM='#7d8983', G_GRID='#20292e';
function svgTam(el,alto){
  const w=Math.max(260,Math.round(el.getBoundingClientRect().width||el.parentNode.clientWidth||320));
  el.setAttribute('viewBox','0 0 '+w+' '+alto);
  el.style.width='100%'; el.style.height=alto+'px';
  return w;
}
function pasoBonito(max,n){
  const raw=max/(n||4), p=Math.pow(10,Math.floor(Math.log10(raw||1))), f=raw/p;
  return (f<=1?1:f<=2?2:f<=5?5:10)*p;
}
function svgVacio(el,w,h,texto){
  el.innerHTML='<text x="'+(w/2)+'" y="'+(h/2)+'" font-size="12.5" fill="'+G_DIM+'" text-anchor="middle">'+texto+'</text>';
}
// buckets: [{label,n,actual?}] · opts: {color (str o fn(b,i)), unidad, eje, alto}
// Tramos en los que no había ningún WIO conectado: rayados, para que no parezcan silencio en la red.
const RAYAS=id=>'<defs><pattern id="'+id+'" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="'+G_DIM+'" stroke-opacity=".45" stroke-width="1.4"/></pattern></defs>';
// El rato que dura ahora mismo aún no está apuntado: va desde lo último que se oyó.
function ratosSinOir(ultimo){
  const l=[...(leeLocal('meshcore-sordo')||[])], hay=WIOS.some(i=>$('#devpanel-w'+i).classList.contains('online'));
  return hay||!ultimo?l:[...l,[Math.max(ultimo,...l.map(r=>r[1])),Date.now()/1000]];
}
const sinOirEn=(mudos,ini,fin)=>fin>ini&&segSordo(mudos,ini,fin)>=(fin-ini)/2;
const posSaltos=h=>h<1?0:h<=20?Math.ceil(h/5):h<=30?5:6;
function statBars(sel,buckets,opts){
  opts=opts||{};
  const el=$(sel); if(!el||oculto(el)) return;
  const H=opts.alto||210, W=svgTam(el,H);
  const marcas=(opts.marcas||[]).filter(m=>m.k!=null);
  const L=36,R=6,T=marcas.length?32:20,B=opts.eje?42:26;
  const total=buckets.reduce((a,b)=>a+b.n,0);
  if(!total){ svgVacio(el,W,H,opts.vacio||'Sin datos todavía'); return; }
  const max=Math.max(1,...buckets.map(b=>b.n));
  const paso=Math.max(1,pasoBonito(max,4)), tope=Math.ceil(max/paso)*paso;
  const Y=v=>T+(H-T-B)*(1-v/tope);
  let s=RAYAS(el.id+'Rayas');
  for(let v=0;v<=tope;v+=paso){
    s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="'+G_GRID+'"'+(v?' stroke-dasharray="3,4"':'')+'/>'+
       '<text x="'+(L-7)+'" y="'+(Y(v)+3.5).toFixed(1)+'" font-size="12" fill="'+G_DIM+'" text-anchor="end">'+v+'</text>';
  }
  const n=buckets.length, ancho=W-L-R;
  const gap=Math.max(2,Math.min(12,ancho/n*0.2)), bw=(ancho-gap*(n-1))/n;
  // Rotulos del eje x que caben sin pisarse (cada 1, 2, 3... barras)
  const cada=Math.max(1,Math.ceil(n/Math.max(1,Math.floor(ancho/(opts.rotulo||44)))));
  let nums='';   // las cifras van encima de los umbrales: la línea discontinua las tachaba
  buckets.forEach((b,i)=>{
    const x=L+i*(bw+gap), y=Y(b.n), h=H-B-y;
    const col=typeof opts.color==='function'?opts.color(b,i):opts.color;
    const pct=Math.round(100*b.n/total);
    s+='<g class="gbar" style="--d:'+(i*28)+'ms"><title>'+esc(b.label+(opts.unidad?' '+opts.unidad:''))+': '+(b.mudo&&!b.n?'sin escuchar, no había ningún WIO conectado':b.n+' ('+pct+' %)')+'</title>';
    s+='<rect x="'+x.toFixed(1)+'" y="'+T+'" width="'+bw.toFixed(1)+'" height="'+(H-T-B)+'" fill="'+(b.mudo?'url(#'+el.id+'Rayas)':'transparent')+'"/>';
    s+= b.n ? '<rect x="'+x.toFixed(1)+'" y="'+Math.min(y,H-B-2).toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+Math.max(h,2).toFixed(1)+'" fill="'+col+'"'+
              (b.actual?' stroke="#f0f3f1" stroke-opacity=".55" stroke-width="1.2"':'')+'/>'
            : '<rect x="'+x.toFixed(1)+'" y="'+(H-B-2)+'" width="'+bw.toFixed(1)+'" height="2" fill="'+col+'" opacity=".25"/>';
    if(b.n && bw>=String(max).length*7+2) nums+='<text class="cifra" x="'+(x+bw/2).toFixed(1)+'" y="'+(y-6).toFixed(1)+'" font-size="12" font-weight="700" fill="#dfe5e2" text-anchor="middle">'+b.n+'</text>';
    if(i%cada===0) s+='<text x="'+(x+bw/2).toFixed(1)+'" y="'+(H-B+16)+'" font-size="12" fill="'+(b.actual?'#f0f3f1':G_TXT)+
                      '"'+(b.actual?' font-weight="700"':'')+' text-anchor="middle">'+esc(b.label)+'</text>';
    s+='</g>';
  });
  // Umbrales: línea discontinua vertical con su etiqueta (k = posición en barras, con decimales).
  marcas.forEach(m=>{
    const x=L+m.k*(bw+gap)-gap/2, col=m.color||'#f2b23a', t=esc(m.texto), tw=t.length*6.3+14;
    const ax=Math.max(2,Math.min(W-tw-2,m.anchor==='end'?x-tw-3:x+3));   // sin salirse del gráfico (en móvil la etiqueta de la izquierda se cortaba)
    s+='<line x1="'+x.toFixed(1)+'" x2="'+x.toFixed(1)+'" y1="19" y2="'+(H-B)+'" stroke="'+col+'" stroke-width="1.4" stroke-dasharray="4 3" opacity=".9"/>'
     + '<rect x="'+ax.toFixed(1)+'" y="1" width="'+tw.toFixed(1)+'" height="18" fill="#11161a"/>'
     + '<text x="'+(ax+tw/2).toFixed(1)+'" y="14" font-size="12" font-weight="600" fill="'+col+'" text-anchor="middle">'+t+'</text>';
  });
  s+=nums;
  if(opts.eje) s+='<text x="'+(L+ancho/2).toFixed(1)+'" y="'+(H-6)+'" font-size="12" fill="'+G_DIM+'" text-anchor="middle">'+esc(opts.eje)+'</text>';
  el.innerHTML=s;
}
// Posición (en barras) de un valor dentro de un histograma con bordes e[0..]; null si cae fuera.
function posBarra(v,e){
  if(v==null||isNaN(v)||v<e[0]||v>=e[e.length-1]) return null;
  for(let j=0;j<e.length-1;j++) if(v>=e[j]&&v<e[j+1]) return (j+1)+(v-e[j])/(e[j+1]-e[j]);
  return null;
}
function mediana(a){
  if(!a.length) return null;
  const s=[...a].sort((x,y)=>x-y), m=s.length>>1;
  return s.length%2 ? s[m] : (s[m-1]+s[m])/2;
}
function kpi(k,v,sub,color,delta){
  return '<div class="kpi"><div class="kpiK">'+k+'</div><div class="kpiV"'+
    (color?' style="color:'+color+'"':'')+'>'+v+'</div>'+
    (sub?'<div class="kpiS">'+sub+'</div>':'')+(delta||'')+'</div>';
}
// Variación frente al periodo anterior. mejorSiSube: true/false pinta verde/rojo; null = neutro.
function deltaKpi(v,unidad,mejorSiSube,umbral,dec){
  if(v==null||isNaN(v)) return '';
  const igual=Math.abs(v)<umbral;
  const cls=igual||mejorSiSube==null?'eq':((v>0)===mejorSiSube?'up':'dn');
  const n=(+Math.abs(v).toFixed(dec)===0?'':v>0?'+':'−')+Math.abs(v).toFixed(dec).replace('.',',');
  return '<div class="kpiD '+cls+'">'+(igual?'<span>igual que antes</span>':(v>0?'▲':'▼')+' '+n+unidad+' <span>que antes</span>')+'</div>';
}
// Cada llamada lleva su numero: si llega la respuesta de una vieja (cambio de
// rango rapido) despues de una nueva, no pinta encima.
let renderStatsSeq=0, histRakSeq=0;
const BAT_REP={baja:3500, justa:3700};   // mV del repetidor: por debajo, rojo y ámbar en todo el panel
// forzar: pedir datos nuevos (si no, se reutilizan los de hace menos de 30 s al cambiar de sección).
// silencioso: sin animaciones (al redimensionar la ventana).
async function renderStats(forzar,silencioso){
  const mi=++renderStatsSeq;
  $('#tab-stats').classList.toggle('sinanim',!!silencioso);
  const sub=$('#statsSub');
  const horas=+$('#statsRange').value;
  let muestras=[], total=0, hist=[], horasRx=null, fallo=false, falloTxt='';
  // Dos periodos: el que se ve y el anterior, para comparar.
  const desdeRx=horas>0?Date.now()/1000-2*horas*3600-600:0;
  const reciente=!forzar && statsCache && Date.now()-statsCache.t<30000 && statsCache.desdeRx<=desdeRx;
  if(reciente){ ({muestras,total,hist,horasRx}=statsCache); }
  else{
    // Esqueleto brillante mientras llegan los datos (solo en las gráficas aún vacías).
    document.querySelectorAll('#tab-stats .statSvg').forEach(s=>{ if(!s.firstChild) s.classList.add('cargando'); });
    // A la vez: registro de radio, historial del repetidor (ruido, tráfico, aire) y paquetes por hora (mapa de calor).
    const [rx,hi,ho]=await Promise.allSettled([rakRxLog(30000,desdeRx),rakHistory(1500),rakRxHoras(7)]);
    if(mi!==renderStatsSeq) return;
    if(rx.value){ muestras=rx.value.samples||[]; total=rx.value.total||muestras.length; }
    else{ fallo=true; falloTxt=rx.reason.message; }
    hist=(hi.value&&hi.value.samples)||[]; horasRx=ho.value||null;
    if(!fallo) statsCache={t:Date.now(),desdeRx,muestras,total,hist,horasRx};
    else if(statsCache) ({muestras,total,hist,horasRx}=statsCache);   // mejor lo último que se leyó que ceros
  }
  const ahoraS=Date.now()/1000;
  const mudos=ratosSinOir(muestras.length?muestras[muestras.length-1].at:0);
  const todas=muestras;   // sin recortar: hace falta para comparar con el periodo anterior
  if(horas>0) muestras=muestras.filter(m=>m.at>=ahoraS-horas*3600);
  const snr=muestras.map(m=>m.snr).filter(v=>v!=null);
  const rssi=muestras.map(m=>m.rssi).filter(v=>v!=null);
  // Sin paquetes, decir por que: con los dos WIO apagados no llega nada.
  const algunWio=WIOS.some(i=>wNodes[i]&&wNodes[i].device&&wNodes[i].device.gatt.connected);
  const vacio = fallo ? 'No se pudo leer el registro' : algunWio ? 'Sin paquetes en este periodo' : 'Ningún WIO conectado: no llega nada por radio';

  // KPIs
  const medSnr=mediana(snr), medRssi=mediana(rssi);
  const debiles=snr.filter(v=>v<0).length;
  const pctDebil=snr.length?Math.round(100*debiles/snr.length):0;
  // Ritmo sobre el periodo que se tiene de verdad: con "24 h" pero solo 13 min
  // guardados (gateway recien reiniciado) salian 263/h con 58 paquetes.
  let porHora='—', ritmoSub='paquetes por hora';
  if(muestras.length>1){
    const desde=horas>0?Math.max(muestras[0].at,ahoraS-horas*3600):muestras[0].at;
    const span=(ahoraS-desde-segSordo(mudos,desde,ahoraS))/3600;   // sin contar lo que no se escuchó
    if(span>=0.25){
      porHora=Math.round(muestras.length/span)+'/h';
      if(horas>0 && span<horas*0.9) ritmoSub='en '+(span<1?'los '+Math.round(span*60)+' min':'las '+span.toFixed(1).replace('.',',')+' h')+' que se escuchó';
    }
  }
  // Periodo anterior (mismo largo, justo antes): solo si el registro llega hasta entonces.
  let prev=null;
  // Los dos periodos tienen que estar casi enteros: con el WIO apagado medio día salía «+1000 %».
  const trozo=horas>1?3600:600, lleno=(a,b)=>new Set(todas.filter(m=>m.at>=a&&m.at<b).map(m=>Math.floor((m.at-a)/trozo))).size>=.8*(b-a)/trozo;
  if(horas>0 && lleno(ahoraS-2*horas*3600,ahoraS-horas*3600) && lleno(ahoraS-horas*3600,ahoraS)){
    const pm=todas.filter(m=>m.at>=ahoraS-2*horas*3600 && m.at<ahoraS-horas*3600);
    if(pm.length>=10){
      const ps=pm.map(m=>m.snr).filter(v=>v!=null);
      prev={n:pm.length,snr:mediana(ps),deb:ps.length?Math.round(100*ps.filter(v=>v<0).length/ps.length):null};
    }
  }
  // Ruido de fondo y duplicados del repetidor (al menos 6 h para que haya medidas).
  const hv=horas>0?Math.max(horas,6):24;
  const enVentana=(a,b)=>hist.filter(x=>x.at>=ahoraS-a*3600 && x.at<ahoraS-b*3600);
  const medRuido=arr=>{ const v=arr.map(x=>x.noise_floor).filter(n=>typeof n==='number'&&n>-150&&n<-50); return v.length>=2?mediana(v):null; };
  const pctDup=(a,b)=>{
    let rx=0,du=0;
    for(const x of deltasRepetidor(hist)){ if(x.at>=ahoraS-a*3600 && x.at<ahoraS-b*3600 && x.flood!=null && x.direct!=null){ rx+=x.flood+x.direct; du+=x.dup; } }
    return rx>=50?Math.min(100,100*du/rx):null;
  };
  const cubre=hist.length && hist[0].at<=ahoraS-2*hv*3600+1800;
  const ruidoAhora=medRuido(enVentana(hv,-1)), ruidoAntes=cubre?medRuido(enVentana(2*hv,hv)):null;
  const dupAhora=pctDup(hv,-1), dupAntes=cubre?pctDup(2*hv,hv):null;
  const sinOir=Math.round(segSordo(mudos,ahoraS-horas*3600,ahoraS)/3600);
  const batU=[...hist].reverse().find(x=>x.bat_mv), dutyU=[...hist].reverse().find(x=>x.duty_cycle!=null);
  $('#statsKpis').innerHTML=
    kpi('Paquetes oídos',muestras.length.toLocaleString('es-ES'),horas>0?('en '+horas+' h · '+(sinOir?sinOir+' h sin escuchar':total.toLocaleString('es-ES')+' guardados')):(total.toLocaleString('es-ES')+' guardados'),null,
        prev?deltaKpi(100*(muestras.length-prev.n)/prev.n,' %',null,1,0):'')+
    kpi('Ritmo',porHora,ritmoSub)+
    kpi('SNR mediana',medSnr==null?'—':medSnr.toFixed(1).replace('.',',')+' dB',
        medSnr==null?'':(medSnr>5?'buena':medSnr>0?'aceptable':'al límite'),
        medSnr==null?null:(medSnr>5?'#3fd67a':medSnr>0?'#f2b23a':'#f26b6b'),
        prev&&medSnr!=null&&prev.snr!=null?deltaKpi(medSnr-prev.snr,' dB',true,0.5,1):'')+
    kpi('RSSI mediana',medRssi==null?'—':medRssi+' dBm','potencia típica')+
    kpi('Al límite',snr.length?pctDebil+' %':'—','paquetes con SNR < 0 dB',pctDebil>50?'#f2b23a':null,
        prev&&snr.length&&prev.deb!=null?deltaKpi(pctDebil-prev.deb,' pts',false,2,0):'')+
    kpi('Ruido de fondo',ruidoAhora==null?'—':Math.round(ruidoAhora)+' dBm','mediana · últimas '+hv+' h',null,
        ruidoAhora!=null&&ruidoAntes!=null?deltaKpi(ruidoAhora-ruidoAntes,' dB',false,1,0):'')+
    kpi('Duplicados',dupAhora==null?'—':Math.round(dupAhora)+' %','de lo que recibe el repetidor',null,
        dupAhora!=null&&dupAntes!=null?deltaKpi(dupAhora-dupAntes,' pts',null,2,0):'')+
    kpi('Batería',batU?(batU.bat_mv/1000).toFixed(2).replace('.',',')+' V':'—',batU?'última medida '+humanAgo(batU.at*1000):'del repetidor',!batU?null:batU.bat_mv<BAT_REP.baja?'#f26b6b':batU.bat_mv<BAT_REP.justa?'#f2b23a':null)+
    kpi('Emisión',dutyU?dutyU.duty_cycle.toFixed(2).replace('.',',')+' %':'—','del tiempo · límite legal 10 %',dutyU?(dutyU.duty_cycle<=10?'#3fd67a':'#f26b6b'):null);
  [...$('#statsKpis').children].forEach((k,i)=>{ k.dataset.g=KPI_G[i]||''; });
  kpiAncha();
  pintarAlertas({muestras,hist,snr:snr.length,pctDebil});
  if(statsAnimaKpis){ statsAnimaKpis=false; contarKpis(); }

  const leido=statsCache?new Date(statsCache.t).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}):'';
  if(fallo) sub.textContent='No se pudo leer el registro de radio ('+falloTxt+').'+(leido?' Lo que ves es de las '+leido+'.':'');
  else if(muestras.length) sub.textContent='Cada paquete que oye tu nodo, medido de verdad. Actualizado a las '+leido+'.';
  else if(!algunWio) sub.textContent='Ningún WIO conectado: las gráficas de radio se llenan en cuanto conectes uno.';

  // SNR
  const snrB=[{label:'<-10',n:0},{label:'-10…-5',n:0},{label:'-5…0',n:0},{label:'0…5',n:0},
              {label:'5…10',n:0},{label:'10…15',n:0},{label:'>15',n:0}];
  for(const v of snr){
    if(v<-10) snrB[0].n++; else if(v<-5) snrB[1].n++; else if(v<0) snrB[2].n++;
    else if(v<5) snrB[3].n++; else if(v<10) snrB[4].n++; else if(v<15) snrB[5].n++; else snrB[6].n++;
  }
  statBars('#snrChart',snrB,{vacio,color:(b,i)=>i<2?'#f26b6b':i<3?'#f2b23a':'#3fd67a',unidad:'dB',eje:'SNR (dB) · rojo = al límite, verde = holgado',
    marcas:(()=>{
      // Límite de demodulación según el factor de dispersión (SF) del companion; SF7 si no se sabe.
      const sf=(()=>{ for(const i of WIOS){ try{ const st=loadNodeState(i); if(st&&st.sf) return +st.sf; }catch(e){} } return 7; })();
      const lim={7:-7.5,8:-10,9:-12.5,10:-15,11:-17.5,12:-20}[sf];
      const e=[-10,-5,0,5,10,15];
      return [{k:posBarra(lim,e),texto:'límite SF'+sf+' · '+String(lim).replace('.',',')+' dB',color:'#f26b6b',anchor:'end'},
              {k:posBarra(0,e),texto:'0 dB · justo',color:'#f2b23a',anchor:'start'}];
    })()});

  // RSSI: mas fuerte = azul mas intenso
  const rssiB=[{label:'<-125',n:0},{label:'-125…-115',n:0},{label:'-115…-105',n:0},{label:'-105…-95',n:0},
               {label:'-95…-85',n:0},{label:'-85…-70',n:0},{label:'>-70',n:0}];
  for(const v of rssi){
    if(v<-125) rssiB[0].n++; else if(v<-115) rssiB[1].n++; else if(v<-105) rssiB[2].n++;
    else if(v<-95) rssiB[3].n++; else if(v<-85) rssiB[4].n++; else if(v<-70) rssiB[5].n++; else rssiB[6].n++;
  }
  statBars('#rssiChart',rssiB,{vacio,color:(b,i)=>'rgba(203,216,209,'+(0.34+0.66*i/6).toFixed(2)+')',unidad:'dBm',
    eje:'RSSI (dBm) · a la derecha, más fuerte',rotulo:62,
    marcas:(window.rakEstado&&window.rakEstado.noise!=null)?[{k:posBarra(window.rakEstado.noise,[-125,-115,-105,-95,-85,-70]),texto:'ruido de fondo '+window.rakEstado.noise+' dBm',color:'#cbd8d1',anchor:'start'}]:[]});

  // Actividad por hora (la hora en curso resaltada)
  // En la última hora, tramos de 10 minutos: una sola barra por hora salía casi vacía a las 10:03.
  const min10=horas===1, paso=min10?600000:3600000, ahora=new Date();
  ahora.setMinutes(min10?Math.floor(ahora.getMinutes()/10)*10:0,0,0);
  const nH = horas===1||horas===6 ? 7 : 24;   // 7: el primer tramo empieza a medias
  const actB=[];
  for(let i=nH-1;i>=0;i--){
    const h=new Date(ahora.getTime()-i*paso);
    actB.push({label:min10?horaCorta(h):String(h.getHours()).padStart(2,'0')+'h',n:0,_ini:h.getTime()/1000,actual:i===0});
  }
  for(const m of muestras){
    for(let i=actB.length-1;i>=0;i--){
      if(m.at>=actB[i]._ini){ actB[i].n++; break; }
    }
  }
  for(const b of actB) b.mudo=sinOirEn(mudos,b._ini,Math.min(b._ini+paso/1000,ahoraS));
  const top=actB.map(b=>b.n).sort((a,b)=>b-a)[2]||1;
  statBars('#actChart',actB,{vacio,color:b=>b.n>=top&&b.n>0?'#f2b23a':'#4a5760',unidad:'',eje:min10?'tramos de 10 minutos · en ámbar, los 3 con más tráfico':'hora del día · en ámbar, las 3 horas con más tráfico',rotulo:40});

  // Por cuántos repetidores pasó lo que se oye. En los de ruta fija (rt 2 y 3) el camino es lo que falta, no lo andado.
  const hopsB=['directo','1–5','6–10','11–15','16–20','21–30','31+'].map(label=>({label,n:0}));
  const saltos=muestras.filter(m=>m.path!=null&&m.rt<=1).map(saltosDe);
  for(const h of saltos) hopsB[posSaltos(h)].n++;
  statBars('#hopsChart',hopsB,{vacio,color:(b,i)=>i===0?'#3fd67a':'#cbd8d1',unidad:'',eje:'repetidores por los que pasó'});
  $('#hopsExtra').innerHTML=saltos.length?'Lo normal: <b>'+textoSaltos(Math.round(mediana(saltos)))+'</b> · lo más lejos: <b>'+textoSaltos(Math.max(...saltos))+'</b>':'';

  // Gráficas nuevas: cada una por separado, para que un fallo no tumbe el resto.
  for(const f of [()=>pintarPorDonde(muestras),()=>pintarSnrHora(muestras,vacio),()=>pintarMapaCalor(horasRx),()=>pintarTrafico(hist),
                  ()=>pintarAire(hist),()=>pintarRuido(hist)]){
    try{ f(); }catch(e){ console.error('Analítica:',e); }
  }
  document.querySelectorAll('#tab-stats .statSvg.cargando').forEach(s=>s.classList.remove('cargando'));
  ['#snrChart','#rssiChart','#snrHoraChart','#actChart','#hopsChart','#mapaCalorChart','#traficoChart','#aireChart','#ruidoChart'].forEach(q=>animarSvg($(q)));
}

// ---- Gráficas de Analítica añadidas en la 1.30 ----
const DIAS_ES=['dom','lun','mar','mié','jue','vie','sáb'];
const hh2=n=>String(n).padStart(2,'0');
function percentil(a,p){
  if(!a.length) return null;
  const s=[...a].sort((x,y)=>x-y), i=(s.length-1)*p, lo=Math.floor(i), hi=Math.ceil(i);
  return s[lo]+(s[hi]-s[lo])*(i-lo);
}
// Límite de demodulación según el SF del companion (SF7 si no se sabe).
function limiteSf(){
  let sf=7;
  for(const i of WIOS){ try{ const st=loadNodeState(i); if(st&&st.sf){ sf=+st.sf; break; } }catch(e){} }
  return {sf,lim:{7:-7.5,8:-10,9:-12.5,10:-15,11:-17.5,12:-20}[sf]};
}
// Etiqueta redondeada sobre el gráfico (se queda dentro del ancho).
function pildora(cx,cy,t,col,W){
  const tw=t.length*6.4+16, x=Math.max(2,Math.min(W-tw-2,cx-tw/2));
  return '<rect x="'+x.toFixed(1)+'" y="'+(cy-10)+'" width="'+tw.toFixed(1)+'" height="20" fill="#11161a" stroke="'+col+'" stroke-opacity=".6"/>'+
         '<text x="'+(x+tw/2).toFixed(1)+'" y="'+(cy+3.6)+'" font-size="12" font-weight="600" fill="'+col+'" text-anchor="middle">'+esc(t)+'</text>';
}
// El último que repitió cada paquete antes de que lo oyera tu WIO: por ahí te entra la red, y a ese tramo pertenece la señal medida.
function porDonde(ms){
  const g=new Map(); let total=0;
  for(const m of ms){
    if(m.path==null||m.rt>1) continue;   // con ruta fija, la lista es de lo que falta por andar, no de por dónde ha venido
    const h=m.path.slice(-2*(m.hs||1)), x=g.get(h)||{h,n:0,snr:[]};
    x.n++; x.snr.push(m.snr); g.set(h,x); total++;
  }
  // El mismo repetidor sale con uno o con varios bytes de su clave según quién empezó el paquete: se junta si no hay duda.
  for(const [h,x] of [...g]) if(h.length===2){
    const l=[...g.values()].filter(y=>y.h.length>2&&y.h.startsWith(h));
    if(l.length===1){ l[0].n+=x.n; l[0].snr.push(...x.snr); g.delete(h); }
  }
  return {total,filas:[...g.values()].sort((a,b)=>b.n-a.n).map(x=>({h:x.h,n:x.n,pct:100*x.n/total,snr:mediana(x.snr)}))};
}
function pintarPorDonde(ms){
  const {total,filas}=porDonde(ms), top=filas.slice(0,6), resto=filas.slice(6).reduce((a,f)=>a+f.pct,0);
  const pct=x=>(x<1?'<1':Math.round(x))+' %';
  const nombre=f=>{ const nom=f.h?nombresDeHash(f.h):[]; return !f.h?'Directo, sin repetidor':nom.length?nom.slice(0,2).join(' o '):'Repetidor sin identificar ('+f.h+')'; };
  const via=filas.find(f=>f.h);
  $('#porDondePie').textContent=!via||total<20?'':via.pct>=70?'Casi todo entra por '+nombre(via)+(esMio(nombre(via))?', que es el tuyo':'')+': si se apaga, te quedas casi sin red.':via.pct>=40?'Dependes sobre todo de '+nombre(via)+', pero si se apaga seguirías oyendo parte de la red.':'Te llega por varios sitios: si uno se apaga, sigues oyendo la red.';
  $('#porDonde').innerHTML=total?top.map(f=>{
    const quien=nombre(f);
    return '<li><span class="q">'+esc(quien)+'</span><b>'+pct(f.pct)+'</b><span class="s" style="color:'+(f.snr>=0?'#3fd67a':f.snr>=-5?'#f2b23a':'#f26b6b')+'">'+f.snr.toFixed(1).replace('.',',')+' dB</span><i><u style="width:'+Math.max(1,f.pct).toFixed(1)+'%"></u></i></li>'; }).join('')+
    (resto?'<li><span class="q">Otros '+(filas.length-6)+'</span><b>'+pct(resto)+'</b></li>':''):'<li class="nVacio">Sin paquetes con ruta en este periodo.</li>';
}
// Los contadores del repetidor suman desde que arrancó: lo útil es la diferencia entre
// dos medidas seguidas. Un hueco largo o un reinicio (uptime que baja) no se compara.
function deltasRepetidor(s){
  const out=[];
  for(let i=1;i<s.length;i++){
    const a=s[i-1], b=s[i], dt=b.at-a.at;
    if(!(dt>0) || dt>7200 || !(b.uptime>a.uptime)) continue;
    const dif=(k,mod)=>{ if(a[k]==null||b[k]==null) return null; let v=b[k]-a[k]; if(v<0&&mod) v+=mod; return v<0?null:v; };
    out.push({at:b.at,up:b.uptime-a.uptime,flood:dif('recv_flood'),direct:dif('recv_direct'),
              dup:(dif('dups_flood',65536)||0)+(dif('dups_direct',65536)||0),rx:dif('airtime_rx'),tx:dif('airtime_tx')});
  }
  return out;
}
// Tramos continuos de una serie con huecos: [[p,p,...],[p,...]]
function tramos(puntos,huecoS){
  const out=[]; let cur=[];
  for(const p of puntos){
    if(cur.length && p.at-cur[cur.length-1].at>huecoS){ out.push(cur); cur=[]; }
    cur.push(p);
  }
  if(cur.length) out.push(cur);
  return out;
}

// B · SNR por hora del día: mediana y 50 % central.
function pintarSnrHora(muestras,vacio){
  const el=$('#snrHoraChart'); if(!el||oculto(el)) return;
  const H=210, W=svgTam(el,H);
  const por=Array.from({length:24},()=>[]);
  for(const m of muestras) if(m.snr!=null) por[new Date(m.at*1000).getHours()].push(m.snr);
  const hs=[]; for(let h=0;h<24;h++) if(por[h].length>=3) hs.push(h);
  if(hs.length<4){ svgVacio(el,W,H,muestras.length?'Hace falta más tiempo de datos (4 horas del día con 3 paquetes o más)':vacio); return; }
  const med={}, q1={}, q3={};
  for(const h of hs){ med[h]=percentil(por[h],.5); q1[h]=percentil(por[h],.25); q3[h]=percentil(por[h],.75); }
  const {sf,lim}=limiteSf();
  const ymin=Math.min(Math.floor((Math.min(...hs.map(h=>q1[h]))-1)/5)*5,-5);
  const ymax=Math.max(Math.ceil((Math.max(...hs.map(h=>q3[h]))+1)/5)*5,5);
  const L=36,R=10,T=18,B=28;
  const X=h=>L+(W-L-R)*h/23, Y=v=>T+(H-T-B)*(1-(v-ymin)/(ymax-ymin));
  let s='';
  const paso=(ymax-ymin)>30?10:5;
  for(let v=Math.ceil(ymin/paso)*paso;v<=ymax;v+=paso)
    s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="'+G_GRID+'"/>'+
       '<text x="'+(L-7)+'" y="'+(Y(v)+3.5).toFixed(1)+'" font-size="12" fill="'+G_DIM+'" text-anchor="end">'+v+'</text>';
  const peor=hs.reduce((a,h)=>med[h]<med[a]?h:a,hs[0]), izq=peor>11;   // los límites se rotulan al otro lado de «peor a las…»
  const marca=(v,col,t)=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="'+col+'" stroke-opacity=".6" stroke-dasharray="4 4"/>'+
    '<text x="'+(izq?L+4:W-R-2)+'" y="'+(Y(v)-4).toFixed(1)+'" font-size="12" fill="'+col+'" text-anchor="'+(izq?'start':'end')+'">'+t+'</text>';
  s+=marca(0,'#f2b23a','0 dB · justo');
  if(lim>=ymin) s+=marca(lim,'#f26b6b','límite SF'+sf+' · '+String(lim).replace('.',',')+' dB');
  // tramos de horas seguidas con datos
  let seg=[];
  const cierra=()=>{
    if(!seg.length) return;
    if(seg.length>1){
      s+='<path d="M'+seg.map(h=>X(h).toFixed(1)+','+Y(q3[h]).toFixed(1)).join(' L')+' L'+[...seg].reverse().map(h=>X(h).toFixed(1)+','+Y(q1[h]).toFixed(1)).join(' L')+'Z" fill="#5aaef0" fill-opacity=".16"/>';
      s+='<path d="M'+seg.map(h=>X(h).toFixed(1)+','+Y(med[h]).toFixed(1)).join(' L')+'" fill="none" stroke="#5aaef0" stroke-width="2" stroke-linejoin="round"/>';
    }else s+='<circle cx="'+X(seg[0]).toFixed(1)+'" cy="'+Y(med[seg[0]]).toFixed(1)+'" r="3" fill="#5aaef0"/>';
    seg=[];
  };
  for(let h=0;h<24;h++){ if(por[h].length>=3) seg.push(h); else cierra(); }
  cierra();
  for(const h of hs){
    s+='<g class="gbar"><title>'+hh2(h)+' h · mediana '+med[h].toFixed(1).replace('.',',')+' dB · '+por[h].length+' paquetes</title>'+
       '<rect x="'+(X(h)-(W-L-R)/46).toFixed(1)+'" y="'+T+'" width="'+((W-L-R)/23).toFixed(1)+'" height="'+(H-T-B)+'" fill="transparent"/></g>';
  }
  if(hs.length>=6){
    const mejor=Math.max(...hs.map(h=>med[h]));
    if(mejor-med[peor]>=3) s+=pildora(Math.min(Math.max(X(peor),L+55),W-R-55),Math.max(T+8,Y(med[peor])-20),'peor a las '+hh2(peor)+' h','#f2b23a',W);
  }
  for(let h=0;h<24;h+=3) s+='<text x="'+X(h).toFixed(1)+'" y="'+(H-8)+'" font-size="12" fill="'+G_TXT+'" text-anchor="middle">'+hh2(h)+'h</text>';
  el.innerHTML=s;
}

// A · mapa de calor: 7 días x 24 horas, con los paquetes por hora que da el gateway.
function pintarMapaCalor(datos){
  const el=$('#mapaCalorChart'); if(!el||oculto(el)) return;
  const H=214, W=svgTam(el,H);
  const mapa=new Map(); let max=0;
  for(const h of ((datos&&datos.horas)||[])){ mapa.set(h.t,h); if(h.n>max) max=h.n; }
  if(!max){ svgVacio(el,W,H,'Aún no hay paquetes guardados'); return; }
  const desde=datos.desde||0, ahoraS=Date.now()/1000, mudos=ratosSinOir(Math.max(...mapa.keys())+3600);
  const L=34,R=4,T=4,B=22, ch=(H-T-B)/7-3, cw=(W-L-R)/24;
  const hoy=new Date(); hoy.setHours(0,0,0,0);
  let s=RAYAS('calorRayas');
  for(let r=0;r<7;r++){
    const dia=new Date(hoy); dia.setDate(hoy.getDate()-(6-r));
    const y=T+r*(ch+3), nom=DIAS_ES[dia.getDay()];
    s+='<text x="'+(L-7)+'" y="'+(y+ch/2+3.5).toFixed(1)+'" font-size="12" fill="'+(r===6?'#f0f3f1':G_TXT)+'"'+(r===6?' font-weight="700"':'')+' text-anchor="end">'+nom+'</text>';
    for(let h=0;h<24;h++){
      const ini=new Date(dia.getFullYear(),dia.getMonth(),dia.getDate(),h).getTime()/1000;
      const fin=new Date(dia.getFullYear(),dia.getMonth(),dia.getDate(),h+1).getTime()/1000;
      let e=null;   // las horas repetidas del cambio de octubre se suman en una casilla
      for(let t=Math.floor(ini/3600)*3600;t<fin;t+=3600){ const q=mapa.get(t); if(q) e=e?{n:e.n+q.n,snr:q.n>e.n?q.snr:e.snr}:q; }
      const x=(L+h*cw).toFixed(1);
      const base='x="'+x+'" y="'+y.toFixed(1)+'" width="'+(cw-2).toFixed(1)+'" height="'+ch.toFixed(1)+'"';
      const cuando=nom+' '+dia.getDate()+'/'+(dia.getMonth()+1)+' · '+hh2(h)+' h';
      if(ini>ahoraS) s+='<rect '+base+' fill="none" stroke="'+G_GRID+'"/>';
      else if(e) s+='<rect '+base+' class="cel" style="animation-delay:'+(h*16+r*30)+'ms" fill="#3fd67a" fill-opacity="'+(0.14+0.8*Math.sqrt(e.n/max)).toFixed(2)+'"><title>'+cuando+' · '+e.n+(e.n===1?' paquete':' paquetes')+(e.snr!=null?' · SNR mediana '+e.snr.toFixed(1).replace('.',',')+' dB':'')+'</title></rect>';
      else if(ini+3600<=desde||sinOirEn(mudos,ini,Math.min(fin,ahoraS)))
        s+='<rect '+base+' fill="url(#calorRayas)"><title>'+cuando+(ini+3600<=desde?' · sin datos guardados':' · sin escuchar: no había ningún WIO conectado')+'</title></rect>';
      else s+='<rect '+base+' fill="#3fd67a" fill-opacity=".05"><title>'+cuando+' · ningún paquete</title></rect>';
    }
  }
  for(let h=0;h<24;h+=3) s+='<text x="'+(L+h*cw+(cw-2)/2).toFixed(1)+'" y="'+(H-6)+'" font-size="12" fill="'+G_TXT+'" text-anchor="middle">'+hh2(h)+'h</text>';
  el.innerHTML=s;
  const pie=$('#mapaCalorPie');
  if(pie){
    const dd=new Date(desde*1000);
    pie.textContent='Toca una casilla (o pasa el ratón) para ver el detalle. En las rayadas no se estaba escuchando'+
      (desde>ahoraS-7*86400?' (el registro empieza el '+dd.getDate()+'/'+(dd.getMonth()+1)+').':'.');
  }
}

// D · tráfico por hora: inundación y directo apilados, y % de duplicados.
function pintarTrafico(hist){
  const el=$('#traficoChart'); if(!el||oculto(el)) return;
  const H=210, W=svgTam(el,H), extra=$('#traficoExtra');
  const ahoraS=Date.now()/1000, ini=Math.floor(ahoraS/3600)*3600-23*3600;
  const b=Array.from({length:24},()=>({fl:0,di:0,du:0}));
  for(const d of deltasRepetidor(hist)){
    if(d.flood==null||d.direct==null) continue;
    const i=Math.floor((d.at-ini)/3600); if(i<0||i>23) continue;
    b[i].fl+=d.flood; b[i].di+=d.direct; b[i].du+=d.dup;
  }
  const totFl=b.reduce((a,x)=>a+x.fl,0), totDi=b.reduce((a,x)=>a+x.di,0), totDu=b.reduce((a,x)=>a+x.du,0);
  if(!(totFl+totDi)){ svgVacio(el,W,H,'Aún sin medidas del repetidor en las últimas 24 h'); if(extra) extra.textContent=''; return; }
  if(extra) extra.innerHTML='<b>'+(totFl+totDi).toLocaleString('es-ES')+'</b> recibidos · <b>'+Math.round(100*totFl/(totFl+totDi))+' %</b> por inundación · duplicados <b>'+Math.min(100,Math.round(100*totDu/(totFl+totDi)))+' %</b>';
  const L=36,R=46,T=26,B=26, bw=(W-L-R)/24;
  const max=Math.max(1,...b.map(x=>x.fl+x.di)), paso=Math.max(1,pasoBonito(max,4)), tope=Math.ceil(max/paso)*paso;
  const Y=v=>T+(H-T-B)*(1-v/tope), YP=p=>T+(H-T-B)*(1-p/100);
  let s='';
  for(let v=0;v<=tope;v+=paso)
    s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="'+G_GRID+'"'+(v?' stroke-dasharray="3,4"':'')+'/>'+
       '<text x="'+(L-7)+'" y="'+(Y(v)+3.5).toFixed(1)+'" font-size="12" fill="'+G_DIM+'" text-anchor="end">'+v+'</text>';
  for(const p of [0,50,100]) s+='<text x="'+(W-R+6)+'" y="'+(YP(p)+3.5).toFixed(1)+'" font-size="12" fill="#f2b23a" fill-opacity=".8">'+p+' %</text>';
  const pts=[];
  b.forEach((x,i)=>{
    const xx=L+i*bw, h=new Date((ini+i*3600)*1000).getHours(), tot=x.fl+x.di, pd=tot?Math.min(100,100*x.du/tot):null;
    s+='<g class="gbar" style="--d:'+(i*22)+'ms"><title>'+hh2(h)+' h · '+x.fl+' a todos (inundación) · '+x.di+' directos'+(pd!=null?' · '+Math.round(pd)+' % duplicados':'')+'</title>'+
       '<rect x="'+xx.toFixed(1)+'" y="'+T+'" width="'+bw.toFixed(1)+'" height="'+(H-T-B)+'" fill="transparent"/>';
    if(x.fl) s+='<rect x="'+xx.toFixed(1)+'" y="'+Y(x.fl).toFixed(1)+'" width="'+(bw-3).toFixed(1)+'" height="'+(Y(0)-Y(x.fl)).toFixed(1)+'" fill="#cbd8d1"/>';
    if(x.di) s+='<rect x="'+xx.toFixed(1)+'" y="'+Y(x.fl+x.di).toFixed(1)+'" width="'+(bw-3).toFixed(1)+'" height="'+(Y(x.fl)-Y(x.fl+x.di)).toFixed(1)+'" fill="#5aaef0"/>';
    s+='</g>';
    if(pd!=null) pts.push((pts.length?'L':'M')+(xx+(bw-3)/2).toFixed(1)+','+YP(pd).toFixed(1));
    if(i%3===0) s+='<text x="'+(xx+bw/2).toFixed(1)+'" y="'+(H-8)+'" font-size="12" fill="'+G_TXT+'" text-anchor="middle">'+hh2(h)+'h</text>';
  });
  if(pts.length>1) s+='<path d="'+pts.join(' ')+'" fill="none" stroke="#f2b23a" stroke-width="2" stroke-linejoin="round"/>';
  s+='<rect x="'+L+'" y="6" width="9" height="9" fill="#cbd8d1"/><text x="'+(L+14)+'" y="14.5" font-size="12" fill="'+G_TXT+'">inundación (a todos)</text>'+
     '<rect x="'+(L+150)+'" y="6" width="9" height="9" fill="#5aaef0"/><text x="'+(L+164)+'" y="14.5" font-size="12" fill="'+G_TXT+'">directo</text>'+
     '<rect x="'+(L+222)+'" y="9" width="14" height="3" fill="#f2b23a"/><text x="'+(L+241)+'" y="14.5" font-size="12" fill="'+G_TXT+'">duplicados</text>';
  el.innerHTML=s;
}

// E · ocupación del aire: lo que oye y lo que emite el repetidor, en % del tiempo.
function pintarAire(hist){
  const el=$('#aireChart'); if(!el||oculto(el)) return;
  const H=210, W=svgTam(el,H), extra=$('#aireExtra');
  const ahoraS=Date.now()/1000, t0=ahoraS-24*3600;
  const pts=deltasRepetidor(hist).filter(d=>d.at>=t0&&d.rx!=null&&d.tx!=null&&d.up>0)
    .map(d=>({at:d.at,rx:100*d.rx/d.up,tx:100*d.tx/d.up}));
  if(pts.length<3){ svgVacio(el,W,H,'Aún sin medidas del repetidor en las últimas 24 h'); if(extra) extra.textContent=''; return; }
  const mRx=pts.reduce((a,p)=>a+p.rx,0)/pts.length, mTx=pts.reduce((a,p)=>a+p.tx,0)/pts.length;
  if(extra) extra.innerHTML='Media 24 h: oye <b>'+mRx.toFixed(1).replace('.',',')+' %</b> · emite <b style="color:'+(mTx<=10?'#3fd67a':'#f26b6b')+'">'+mTx.toFixed(1).replace('.',',')+' %</b> (límite 10 %)';
  const L=36,R=10,T=26,B=26;
  const ymax=Math.max(12,Math.ceil(Math.max(...pts.map(p=>Math.max(p.rx,p.tx)))*1.15/5)*5);
  const X=at=>L+(W-L-R)*((at-t0)/(24*3600)), Y=v=>T+(H-T-B)*(1-v/ymax);
  let s='';
  const paso=ymax>40?10:5;
  for(let v=0;v<=ymax;v+=paso)
    s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="'+G_GRID+'"'+(v?' stroke-dasharray="3,4"':'')+'/>'+
       '<text x="'+(L-7)+'" y="'+(Y(v)+3.5).toFixed(1)+'" font-size="12" fill="'+G_DIM+'" text-anchor="end">'+v+' %</text>';
  s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(10).toFixed(1)+'" y2="'+Y(10).toFixed(1)+'" stroke="#f26b6b" stroke-opacity=".6" stroke-dasharray="4 4"/>'+
     '<text x="'+(W-R-2)+'" y="'+(Y(10)-4).toFixed(1)+'" font-size="12" fill="#f26b6b" text-anchor="end">límite legal de emisión · 10 %</text>';
  for(const tr of tramos(pts,5400)){
    if(tr.length>1){
      s+='<path d="M'+X(tr[0].at).toFixed(1)+','+Y(0).toFixed(1)+' '+tr.map(p=>'L'+X(p.at).toFixed(1)+','+Y(p.rx).toFixed(1)).join(' ')+' L'+X(tr[tr.length-1].at).toFixed(1)+','+Y(0).toFixed(1)+'Z" fill="#5aaef0" fill-opacity=".22"/>';
      s+='<path d="'+tr.map((p,i)=>(i?'L':'M')+X(p.at).toFixed(1)+','+Y(p.rx).toFixed(1)).join(' ')+'" fill="none" stroke="#5aaef0" stroke-width="1.6"/>';
      s+='<path d="'+tr.map((p,i)=>(i?'L':'M')+X(p.at).toFixed(1)+','+Y(p.tx).toFixed(1)).join(' ')+'" fill="none" stroke="#3fd67a" stroke-width="2"/>';
    }
  }
  for(const p of pts){
    const f=new Date(p.at*1000);
    s+='<circle cx="'+X(p.at).toFixed(1)+'" cy="'+Y(p.rx).toFixed(1)+'" r="6" fill="transparent"><title>'+hh2(f.getHours())+':'+hh2(f.getMinutes())+' · oye '+p.rx.toFixed(1).replace('.',',')+' % · emite '+p.tx.toFixed(1).replace('.',',')+' %</title></circle>';
  }
  const h0=new Date(t0*1000); h0.setMinutes(0,0,0);
  for(let k=1;k<=24;k++){
    const t=h0.getTime()/1000+k*3600, hr=new Date(t*1000).getHours();
    if(hr%3===0 && t>=t0 && t<=ahoraS) s+='<text x="'+X(t).toFixed(1)+'" y="'+(H-8)+'" font-size="12" fill="'+G_TXT+'" text-anchor="middle">'+hh2(hr)+'h</text>';
  }
  s+='<rect x="'+L+'" y="9" width="14" height="3" fill="#5aaef0"/><text x="'+(L+19)+'" y="14.5" font-size="12" fill="'+G_TXT+'">el aire ocupado (oír)</text>'+
     '<rect x="'+(L+158)+'" y="9" width="14" height="3" fill="#3fd67a"/><text x="'+(L+177)+'" y="14.5" font-size="12" fill="'+G_TXT+'">lo que emite tu repetidor</text>';
  el.innerHTML=s;
}

// C · ruido de fondo del repetidor, 7 días, con los picos marcados.
function pintarRuido(hist){
  const el=$('#ruidoChart'); if(!el||oculto(el)) return;
  const H=210, W=svgTam(el,H), extra=$('#ruidoExtra');
  const t1=Date.now()/1000;
  const {pts,base,picos}=detectarPicos(hist);
  if(pts.length<6){ svgVacio(el,W,H,'Aún sin medidas suficientes del repetidor'); if(extra) extra.textContent=''; return; }
  const top=picos.slice(0,3);
  if(extra) extra.innerHTML='Normal: <b>'+Math.round(base)+' dBm</b> · '+(picos.length?'<b style="color:#f26b6b">'+picos.length+(picos.length===1?' pico':' picos')+'</b> de interferencia':'sin picos de interferencia')+' en 7 días';
  const lo=Math.floor((Math.min(base-4,...pts.map(p=>p.v))-1)/5)*5, hi=Math.ceil((Math.max(base+8,...pts.map(p=>p.v))+1)/5)*5;
  const L=40,R=10,T=26,B=26;
  const tIni=pts[0].at, X=at=>L+(W-L-R)*((at-tIni)/((t1-tIni)||1)), Y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo));
  let s='';
  for(let v=Math.ceil(lo/5)*5;v<=hi;v+=5)
    s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="'+G_GRID+'"'+(v?' stroke-dasharray="3,4"':'')+'/>'+
       '<text x="'+(L-7)+'" y="'+(Y(v)+3.5).toFixed(1)+'" font-size="12" fill="'+G_DIM+'" text-anchor="end">'+v+'</text>';
  s+='<rect x="'+L+'" y="'+Y(base+2).toFixed(1)+'" width="'+(W-L-R)+'" height="'+(Y(base-2)-Y(base+2)).toFixed(1)+'" fill="#3fd67a" fill-opacity=".08"/>'+
     '<text x="'+(L+4)+'" y="'+(Y(base+2)-3).toFixed(1)+'" font-size="12" fill="#3fd67a">zona normal</text>';
  for(const tr of tramos(pts,7200)){
    if(tr.length>1) s+='<path d="'+tr.map((p,i)=>(i?'L':'M')+X(p.at).toFixed(1)+','+Y(p.v).toFixed(1)).join(' ')+'" fill="none" stroke="#cbd8d1" stroke-width="1.6" stroke-linejoin="round"/>';
    else s+='<circle cx="'+X(tr[0].at).toFixed(1)+'" cy="'+Y(tr[0].v).toFixed(1)+'" r="2" fill="#cbd8d1"/>';
  }
  for(const p of pts){
    const f=new Date(p.at*1000);
    s+='<circle cx="'+X(p.at).toFixed(1)+'" cy="'+Y(p.v).toFixed(1)+'" r="5" fill="transparent"><title>'+DIAS_ES[f.getDay()]+' '+f.getDate()+'/'+(f.getMonth()+1)+' '+hh2(f.getHours())+':'+hh2(f.getMinutes())+' · '+p.v+' dBm</title></circle>';
  }
  for(const k of top){
    const f=new Date(k.at*1000);
    s+='<circle cx="'+X(k.at).toFixed(1)+'" cy="'+Y(k.v).toFixed(1)+'" r="3.6" fill="#f26b6b"/>'+
       pildora(X(k.at),Math.max(T-6,Y(k.v)-18),'+'+Math.round(k.v-base)+' dB · '+DIAS_ES[f.getDay()]+' '+hh2(f.getHours())+' h','#f26b6b',W);
  }
  // un rótulo por día, en mitad de su tramo
  const dia=new Date(tIni*1000); dia.setHours(0,0,0,0);
  for(let d=new Date(dia);d.getTime()/1000<t1;d.setDate(d.getDate()+1)){
    const a=Math.max(d.getTime()/1000,tIni), b2=Math.min(d.getTime()/1000+86400,t1);
    if(X(b2)-X(a)>26) s+='<text x="'+((X(a)+X(b2))/2).toFixed(1)+'" y="'+(H-8)+'" font-size="12" fill="'+G_TXT+'" text-anchor="middle">'+DIAS_ES[d.getDay()]+'</text>';
  }
  el.innerHTML=s;
}

// ---- Analítica por secciones y animaciones (1.31) ----
const oculto=el=>!el.getClientRects().length;
const SIN_MOVIMIENTO=()=>!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
// En qué secciones sale cada tarjeta de cifras, en el orden en que se pintan.
const KPI_G=['resumen trafico','trafico','resumen senal','senal','senal','resumen repetidor','resumen trafico','repetidor','repetidor'];
let statsCache=null, statsAnimaKpis=true;

// Picos de ruido de fondo en 7 días: grupos seguidos (menos de 1 h entre medidas) a +6 dB de lo normal.
function detectarPicos(hist){
  const t0=Date.now()/1000-7*86400;
  const pts=hist.filter(x=>x.at>=t0&&typeof x.noise_floor==='number'&&x.noise_floor>-150&&x.noise_floor<-50).map(x=>({at:x.at,v:x.noise_floor}));
  if(pts.length<6) return {pts,base:null,picos:[]};
  const base=mediana(pts.map(p=>p.v)), picos=[]; let cur=null;
  for(const p of pts){
    if(p.v-base>=6){
      if(cur&&p.at-cur.ult<=3600){ cur.ult=p.at; if(p.v>cur.v){ cur.v=p.v; cur.at=p.at; } }
      else{ cur={at:p.at,ult:p.at,v:p.v}; picos.push(cur); }
    }
  }
  picos.sort((a,b)=>b.v-a.v);
  return {pts,base,picos};
}

// ¿Aguanta la batería? Con placa solar lo que cuenta es a cuánto llega cada amanecer: si baja de un día
// para otro, el sol no repone lo que gasta. Recta por los mínimos de las últimas 7 mañanas.
function tendenciaBateria(s,tope,ahora=Date.now()/1000){
  if(!s.length||ahora-s[s.length-1].at>2*86400) return null;   // sin medidas recientes no se dice nada de hoy
  const dias=new Map();
  for(const x of s){
    const d=new Date(x.at*1000), h=d.getHours(); if(!x.bat_mv||h<4||h>11) continue;
    d.setHours(0,0,0,0); const k=Math.round(d.getTime()/864e5), y=dias.get(k)||{k,min:1e9,n:0,ult:0};
    y.min=Math.min(y.min,x.bat_mv); y.n++; y.ult=Math.max(y.ult,h); dias.set(k,y);
  }
  const ps=[...dias.values()].filter(y=>y.n>=4&&y.ult>=9).sort((a,b)=>a.k-b.k), fin=ps.length?ps[ps.length-1].k:0;
  const u=ps.filter(y=>y.k>fin-7); if(u.length<3) return null;
  const mx=u.reduce((a,y)=>a+y.k,0)/u.length, my=u.reduce((a,y)=>a+y.min,0)/u.length;
  const mv=u.reduce((a,y)=>a+(y.k-mx)*(y.min-my),0)/u.reduce((a,y)=>a+(y.k-mx)**2,0), min=u[u.length-1].min;
  return {mv:Math.round(mv),min,noches:u.length,dias:mv<=-8&&min>tope?Math.ceil((min-tope)/-mv):null};
}
function bateriaTxt(t){
  const v=x=>(x/1000).toFixed(2).replace('.',',')+' V';
  if(t.mv<=-8) return 'Cada amanecer llega con '+(-t.mv)+' mV menos: el sol no repone lo que gasta.'+(t.dias==null?'':t.dias<=60?' A este ritmo estará a '+v(BAT_REP.justa)+' en unos '+t.dias+(t.dias===1?' día.':' días.'):'');
  if(t.mv>=8) return 'Cada amanecer llega con '+t.mv+' mV más: se va recuperando.';
  return 'Al amanecer baja hasta '+v(t.min)+' y durante el día lo repone: aguanta.';
}

// Avisos de la sección Resumen: solo lo que merece mirarse.
function pintarAlertas(c){
  const el=$('#statsAlertas'); if(!el) return;
  const a=[], al=(cls,ico,t)=>a.push('<div class="alerta '+cls+'"><span aria-hidden="true">'+ico+'</span><span>'+esc(t)+'</span></div>');
  if(!c.muestras.length&&!c.hist.length) al('info','ⓘ','Sin datos todavía: cuando un WIO esté encendido esto se va llenando.');
  const {base,picos}=detectarPicos(c.hist);
  if(picos.length){
    const k=picos[0], f=new Date(k.at*1000);
    al('warn','⚠',(picos.length===1?'1 pico de ruido':picos.length+' picos de ruido')+' en 7 días; el más alto, +'+Math.round(k.v-base)+' dB el '+DIAS_ES[f.getDay()]+' a las '+hh2(f.getHours())+' h');
  }
  const duty=[...c.hist].reverse().find(x=>x.duty_cycle!=null);
  if(duty){
    if(duty.duty_cycle>10) al('warn','⚠','La emisión del repetidor pasa del 10 % legal ('+duty.duty_cycle.toFixed(1).replace('.',',')+' %)');
    else al('ok','✓','Emisión dentro del 10 % legal ('+duty.duty_cycle.toFixed(2).replace('.',',')+' %)');
  }
  const bat=[...c.hist].reverse().find(x=>x.bat_mv);
  if(bat&&bat.bat_mv<BAT_REP.justa) al('warn','⚠','Batería del repetidor baja: '+(bat.bat_mv/1000).toFixed(2).replace('.',',')+' V');
  const tb=tendenciaBateria(c.hist,BAT_REP.justa);
  if(tb&&tb.dias!=null&&tb.dias<=14) al('warn','⚠','Batería del repetidor: '+bateriaTxt(tb));
  if(c.snr>=30&&c.pctDebil>=50) al('warn','⚠','El '+c.pctDebil+' % de los paquetes llega al límite (SNR por debajo de 0 dB)');
  const ult=c.hist.length?c.hist[c.hist.length-1].at:0;
  if(ult&&Date.now()/1000-ult>3*3600) al('warn','⚠','Última medida del repetidor '+humanAgo(ult*1000));
  if(!a.length) al('ok','✓','Todo en orden');
  el.innerHTML=a.join('');
}

// Las líneas se dibujan de izquierda a derecha (barras y áreas se animan por CSS).
function animarSvg(el){
  if(!el||oculto(el)||SIN_MOVIMIENTO()||$('#tab-stats').classList.contains('sinanim')) return;
  el.querySelectorAll('path[fill="none"][stroke]').forEach(p=>{
    try{
      const L=p.getTotalLength(); if(!(L>0)||L>20000) return;
      p.style.transition='none'; p.style.strokeDasharray=L; p.style.strokeDashoffset=L;
      p.getBoundingClientRect();
      p.style.transition='stroke-dashoffset .9s cubic-bezier(.2,.7,.2,1)'; p.style.strokeDashoffset=0;
      setTimeout(()=>{ p.style.strokeDasharray=''; p.style.strokeDashoffset=''; p.style.transition=''; },1000);
    }catch(e){}
  });
}

// Las cifras grandes suben hasta su valor (y acaban con el texto exacto de siempre).
function contarKpis(){
  if(SIN_MOVIMIENTO()) return;
  document.querySelectorAll('#statsKpis .kpiV').forEach(el=>{
    const t=el.textContent, m=t.match(/^([−-]?)(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?)(.*)$/);
    if(!m) return;
    const miles=/^\d{1,3}(\.\d{3})+$/.test(m[2]);
    const dec=miles?0:((m[2].split(/[.,]/)[1]||'').length), sep=/,/.test(m[2])?',':'.';
    const fin=miles?+m[2].replace(/\./g,''):parseFloat(m[2].replace(',','.'));
    if(!isFinite(fin)) return;
    const t0=performance.now(), D=650;
    const fmt=v=>m[1]+(miles?Math.round(v).toLocaleString('es-ES'):v.toFixed(dec).replace('.',sep))+m[3];
    const paso=now=>{
      const k=Math.min(1,(now-t0)/D), e=1-Math.pow(1-k,3);
      if(k<1){ el.textContent=fmt(fin*e); requestAnimationFrame(paso); } else el.textContent=t;
    };
    requestAnimationFrame(paso);
  });
}

// Secciones de Analítica: Resumen · Señal · Tráfico · Repetidor (se recuerda la última).
const STATS_SUBS=['resumen','senal','trafico','repetidor'];
function statsIr(g,foco){
  if(!STATS_SUBS.includes(g)) g='resumen';
  $('#tab-stats').dataset.sub=g;
  document.querySelectorAll('#statsTabs button').forEach(b=>{
    const on=b.dataset.sub===g;
    b.classList.toggle('on',on); b.setAttribute('aria-selected',on); b.tabIndex=on?0:-1;
    if(on&&foco) b.focus();
  });
  try{ localStorage.setItem('meshcore-stats-sub',g); }catch(e){}
}
// En el móvil las cifras van de dos en dos: si la última visible queda sola, ocupa la fila.
function kpiAncha(){
  const sub=$('#tab-stats').dataset.sub, v=[...$('#statsKpis').children].filter(k=>k.dataset.g.split(' ').includes(sub));
  v.forEach((k,i)=>k.classList.toggle('ancha',v.length%2===1&&i===v.length-1));
}
function statsRedibuja(){
  for(const q of ['#statsKpis','#statsAlertas','#tab-stats .statsGrid']){
    const e=document.querySelector(q); if(e){ e.classList.remove('subIn'); void e.offsetWidth; e.classList.add('subIn'); }
  }
  renderStats(); dibujarHistoricoRak(); setTimeout(()=>animarSvg($('#repHistChart')),30);
}
document.querySelectorAll('#tab-stats .statcard').forEach(c=>{
  const s=c.querySelector('svg.statSvg'), t=c.querySelector('.statName'), h=c.querySelector('.statHint');
  if(s&&t){ s.setAttribute('role','img'); s.setAttribute('aria-label',t.textContent.trim()+(h?'. '+h.textContent.trim():'')); }
});
document.querySelectorAll('#statsTabs button').forEach(b=>{
  b.onclick=()=>{ statsIr(b.dataset.sub); statsRedibuja(); };
  b.onkeydown=e=>{
    const bs=[...document.querySelectorAll('#statsTabs button')], i=bs.indexOf(b);
    const j=e.key==='ArrowRight'?(i+1)%bs.length:e.key==='ArrowLeft'?(i+bs.length-1)%bs.length:e.key==='Home'?0:e.key==='End'?bs.length-1:null;
    if(j!=null){ e.preventDefault(); statsIr(bs[j].dataset.sub,true); statsRedibuja(); }
  };
});
(function(){ let g='resumen'; try{ g=localStorage.getItem('meshcore-stats-sub')||'resumen'; }catch(e){} statsIr(g); })();

// ===== Gestión (1.33): lo que cambia cosas, separado de lo que solo mira =====
const GEST_SUBS=['repetidor','equipos','acceso','datos'];
const TERMINAL_MAX_H=2;   // la terminal (nginx) solo deja pasar una sesión abierta hace menos de 2 h
const PREFS_UI=['meshcore-chat-visto','meshcore-chat-leido','meshcore-devtab','meshcore-map-fondo','meshcore-stats-sub','meshcore-gestion-sub'];
let gSesion=null;

// Pregunta con nombre (en vez del confirm() del navegador): devuelve true si se acepta.
// Con `opciones` ([valor, título, detalle]) devuelve la elegida; sin ellas, sí o no.
function preguntar(titulo,texto,si,clase='peligro',opciones=null){
  return new Promise(res=>{
    let dlg=document.getElementById('dlgPregunta');
    if(!dlg){
      dlg=document.createElement('dialog'); dlg.id='dlgPregunta'; dlg.className='dlgBorrar'; dlg.setAttribute('aria-labelledby','dlgPreguntaT');
      dlg.innerHTML='<h3 id="dlgPreguntaT"></h3><p></p><div class="dlgBt"><button type="button" id="dlgPNo" autofocus>Cancelar</button><button type="button" id="dlgPSi"></button></div>';
      document.body.appendChild(dlg);
      dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close('no'); });
    }
    dlg.querySelector('h3').textContent=titulo; dlg.querySelector('p').textContent=texto; dlg.querySelector('#dlgPSi').textContent=si; dlg.querySelector('#dlgPSi').className=clase;
    dlg.querySelector('#dlgPNo').onclick=()=>dlg.close('no'); dlg.querySelector('#dlgPSi').onclick=()=>dlg.close('si');
    dlg.querySelector('fieldset')?.remove();
    if(opciones) dlg.querySelector('p').insertAdjacentHTML('afterend','<fieldset aria-labelledby="dlgPreguntaT">'+opciones.map(([v,t,d],i)=>'<label><input type="radio" name="dlgPOp" value="'+esc(v)+'"'+(i?'':' checked')+'><span>'+esc(t)+'<small>'+esc(d)+'</small></span></label>').join('')+'</fieldset>');
    dlg.onclose=()=>res(dlg.returnValue==='si'&&(!opciones||dlg.querySelector('input:checked').value));
    dlg.returnValue='no'; dlg.showModal();
  });
}

function gestionIr(g,foco){
  if(!GEST_SUBS.includes(g)) g='repetidor';
  $('#tab-gestion').dataset.sub=g;
  document.querySelectorAll('#gestionTabs button').forEach(b=>{
    const on=b.dataset.sub===g;
    b.classList.toggle('on',on); b.setAttribute('aria-selected',on); b.tabIndex=on?0:-1;
    if(on&&foco) b.focus();
  });
  try{ localStorage.setItem('meshcore-gestion-sub',g); }catch(e){}
}
$('#duda-ubi').onclick=()=>{ showTab('gestion'); gestionIr('equipos',true); };
// Los enlaces «Qué significa…» abren su pregunta en Dudas; el buscador deja solo las que llevan esas palabras.
document.querySelectorAll('[data-duda]').forEach(a=>a.onclick=e=>{
  e.preventDefault(); showTab('dudas'); $('#dudasFiltro').value=''; filtrarDudas();
  const d=document.getElementById(a.dataset.duda); d.open=true; d.scrollIntoView({block:'center'}); d.querySelector('summary').focus({preventScroll:true});
});
function filtrarDudas(){
  const pal=plano($('#dudasFiltro').value).split(/\s+/).filter(Boolean); let n=0;
  document.querySelectorAll('.dudas section').forEach(s=>{
    let hay=0; s.querySelectorAll('details').forEach(d=>{ const t=plano(d.textContent), si=pal.every(p=>t.includes(p)); d.hidden=!si; hay+=si; });
    s.hidden=!hay; n+=hay;
  });
  $('#dudasN').textContent=!pal.length?'':n===1?'1 pregunta':n?n+' preguntas':'Nada con esas palabras. Prueba con otra.';
}
$('#dudasFiltro').oninput=filtrarDudas;
function gestionAnima(){ const e=$('#gestionGrid'); e.classList.remove('subIn'); void e.offsetWidth; e.classList.add('subIn'); }
document.querySelectorAll('#gestionTabs button').forEach(b=>{
  b.onclick=()=>{ gestionIr(b.dataset.sub); gestionAnima(); gestionAlAbrir(); };
  b.onkeydown=e=>{
    const bs=[...document.querySelectorAll('#gestionTabs button')], i=bs.indexOf(b);
    const j=e.key==='ArrowRight'?(i+1)%bs.length:e.key==='ArrowLeft'?(i+bs.length-1)%bs.length:e.key==='Home'?0:e.key==='End'?bs.length-1:null;
    if(j!=null){ e.preventDefault(); gestionIr(bs[j].dataset.sub,true); gestionAnima(); gestionAlAbrir(); }
  };
});
(function(){ let g='repetidor'; try{ g=localStorage.getItem('meshcore-gestion-sub')||'repetidor'; }catch(e){} gestionIr(g); })();
document.querySelectorAll('[data-ir]').forEach(a=>a.addEventListener('click',e=>{ e.preventDefault(); showTab(a.dataset.ir); }));

// Respuestas del repetidor con su hora (lo mismo que sale en el Panel, pero aquí, donde se escribe).
function gLog(t){
  const c=$('#g-resp'); if(!c) return;
  c.querySelector('.vacio')?.remove();
  const f=new Date(), l=document.createElement('div'); l.className='l';
  l.innerHTML='<span class="t">'+hh2(f.getHours())+':'+hh2(f.getMinutes())+'</span><span class="r">'+esc(t)+'</span>';
  c.prepend(l);
  while(c.children.length>30) c.lastElementChild.remove();
}
function gestionRepetidorEstado(){
  const listo=!!rakRemotePubkey, c=$('#g-sesion-chip'), k=$('#g-consola-chip');
  if(!c||!k) return;
  c.className='gchip '+(listo?'ok':'off'); c.textContent=listo?'● Sesión abierta':'● Sin sesión';
  k.className='gchip '+(listo?'ok':'off'); k.textContent=listo?'Lista':'Se activa al abrir la sesión';
  $('#g-consola').classList.toggle('gdim',!listo);
}
new MutationObserver(()=>{
  const t=$('#rak-legal-out').textContent, c=$('#g-legal-chip');
  if(/^Cumple/m.test(t)){ c.className='gchip ok'; c.textContent='Todo en regla'; }
  else if(/^Revisar/m.test(t)){ c.className='gchip warn'; c.textContent='Revisar'; }
  else if(/^Sin veredicto/m.test(t)){ c.className='gchip warn'; c.textContent='Sin veredicto'; }
  else { c.className='gchip off'; c.textContent='Sin comprobar'; }
}).observe($('#rak-legal-out'),{childList:true,characterData:true,subtree:true});

// Estado de los WIO y del relay, copiado de lo que ya calcula el Panel (una sola fuente).
function gestionSync(){
  WIOS.forEach(i=>{
    const p=$('#devpanel-w'+i), cb=$('#btn-w'+i+'-connect'), txt=(($('#w'+i+'-device-status')||{}).textContent||'').trim();
    const pausa=p.classList.contains('pausado'), online=p.classList.contains('online');
    let cls='warn', t='● Sin conectar';
    if(pausa){ cls='off'; t='○ En pausa'; }
    else if(online){ cls='ok'; t='● Conectado'; }
    else if(/^Enlazado/.test(txt)){ t='● Enlazado, no contesta'; }
    const chip=$('#g-w'+i+'-chip'); chip.className='gchip '+cls; chip.textContent=t;
    $('#g-w'+i+'-estado').textContent=pausa?'En pausa: lo marcaste como apagado y no se busca.':(txt||'Sin datos todavía.');
    const gb=$('#g-w'+i+'-conectar'); gb.textContent=cb.textContent; gb.disabled=cb.disabled||pausa; gb.classList.toggle('p',/Conectar/.test(cb.textContent));
    // Lo que solo se sabe al conectar no ocupa una fila vacía mientras tanto.
    ['fw','hash','ubi','rev'].forEach(k=>{ const d=$('#g-w'+i+'-'+k); d.closest('.gfilak').hidden=/^Se (lee|hace|mira) al conectar/.test(d.textContent); });
    if(!online) $('#g-w'+i+'-agenda').closest('.gfilak').hidden=true;
    const pb=$('#btn-w'+i+'-pausa'), fila=pb.closest('.gfilak');
    if(fila){
      fila.hidden=pb.hidden;
      const enc=/encendido/.test(pb.textContent);
      fila.querySelector('.t').textContent=enc?'Lo he encendido':'Lo he apagado';
      fila.querySelector('.d').textContent=enc?'Vuelve a buscarlo ahora.':'Se deja de buscar hasta que lo marques de nuevo.';
    }
  });
  const rel=(($('#status-relay')||{}).textContent||'—').trim(), rc=$('#g-relay-chip');
  $('#g-relay-txt').textContent=rel+(/^Ninguno/.test(rel)?'. '+QUE_MIRAR_PUENTE:'');
  $('#g-sordo').textContent=resumenSordo(leeLocal('meshcore-sordo')||[],Date.now()/1000);
  const ok=rel!=='—'&&!/^(Ninguno|sin conexión)/i.test(rel);
  rc.className='gchip '+(ok?'ok':(rel==='—'?'off':'warn')); rc.textContent=ok?'● Conectado':(rel==='—'?'—':'● Sin enlace');
  gestionRepetidorEstado();
  // Sin ningún WIO no se puede abrir sesión: se dice antes de escribir la contraseña.
  const e=$('#g-sesion-estado'), hay=WIOS.some(i=>$('#devpanel-w'+i).classList.contains('online'));
  if(!hay && (e.hidden||!e.textContent||e.dataset.previo)){ e.hidden=false; e.className='gsub gestado'; e.dataset.previo='1'; e.textContent=window.panelSinRed?'La Raspberry no contesta: hasta que vuelva no se puede abrir la sesión.':hayRelay?'Ahora no hay ningún WIO conectado: enciende uno para poder abrir la sesión.':'El PC del Bluetooth no está conectado: sin él no se puede hablar con el repetidor.'; }
  else if(hay && e.dataset.previo){ delete e.dataset.previo; e.hidden=true; e.textContent=''; }
}
function gestionDatos(){
  const log=loadChatLog();
  $('#g-chat-n').textContent=log.length?log.length+(log.length===1?' mensaje guardado':' mensajes guardados'):'No hay mensajes guardados';
  const ats=log.map(e=>e.at).filter(Number.isFinite);
  $('#g-chat-viejo').textContent=ats.length?'El más antiguo: '+humanAgo(Math.min(...ats))+'.':'Cuando lleguen mensajes, se guardan aquí.';
  $('#g-chat-borrar').disabled=!log.length; $('#g-chat-descargar').disabled=!log.length;
  const todos=nodosUnidos(WIOS);
  $('#g-contactos-n').textContent=todos.length?todos.length+(todos.length===1?' nodo guardado':' nodos guardados')+' ('+todos.filter(n=>n.dist!=null).length+' con posición)':'Aún no hay nodos guardados';
  $('#g-csv').disabled=$('#g-vecinos-borrar').disabled=!todos.length;
  $('#g-chat-caduca').value=String(chatCaduca);
  const v=$('#g-version'); v.textContent='Versión '+PANEL_VERSION; v.className='gchip ok';
}
async function gestionAcceso(){
  const t=$('#g-sesion-txt'), chip=$('#g-ses-chip'), card=$('#g-terminal-card');
  gSesion=null;
  try{
    const r=await fetch('/api/auth/whoami',{cache:'no-store'}), j=await r.json();
    if(j&&j.ok&&j.abierta) gSesion=j;
  }catch(e){}
  if(gSesion){
    const f=new Date(gSesion.caduca*1000).toLocaleString('es-ES',{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
    t.innerHTML='Entraste como <b>'+esc(gSesion.user)+'</b> '+humanAgo(gSesion.abierta*1000)+'. La sesión caduca el '+esc(f)+'.';
    chip.className='gchip ok'; chip.textContent='● Activa';
    $('#g-cookie-dias').textContent=Math.round((gSesion.caduca-gSesion.abierta)/86400)+' días';
  }else{
    t.textContent='No se pudo comprobar la sesión (puede que estés usando el panel sin pasar por el acceso).';
    chip.className='gchip off'; chip.textContent='Sin datos';
  }
  const acc=(gSesion&&gSesion.accesos)||[];
  $('#g-accesos').innerHTML=acc.length ? acc.map(a=>'<div class="gfilak"><div><div class="t">'+(a.ok?'Entrada correcta':'<span style="color:var(--warn)">Intento fallido</span>')+
    '</div><div class="d">'+esc(a.user)+' · '+esc(new Date(a.at*1000).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))+' · '+esc(a.ip)+'</div></div></div>').join('')
    : '<p class="gsub">Se apuntan desde esta versión: la próxima entrada saldrá aquí.</p>';
  // Terminal: solo si está configurada; y avisa si tu sesión es demasiado vieja para abrirla.
  if(typeof CFG!=='undefined' && window.terminalAccesible()){
    card.hidden=false; $('#g-terminal').href=CFG.terminalUrl;
    const tc=$('#g-term-chip'), tx=$('#g-term-txt');
    const edadH=gSesion?(Date.now()/1000-gSesion.abierta)/3600:null;
    if(edadH!=null && edadH>TERMINAL_MAX_H){
      tc.className='gchip warn'; tc.textContent='Vuelve a entrar';
      tx.textContent='Una consola con permisos de administrador. Pide haber entrado hace menos de '+TERMINAL_MAX_H+' horas y tu sesión es más vieja ('+humanAgo(gSesion.abierta*1000).replace('hace ','de hace ')+'): cierra sesión y vuelve a entrar para poder abrirla.';
    }else{
      tc.className='gchip ok'; tc.textContent='Puedes abrirla';
      tx.textContent='Una consola con permisos de administrador. Pide haber entrado hace menos de '+TERMINAL_MAX_H+' horas.';
    }
  }else card.hidden=true;
}
function gestionAlAbrir(){ pintarCopia(); gestionSync(); gestionDatos(); gestionAcceso(); }

WIOS.forEach(i=>{ $('#g-w'+i+'-conectar').onclick=()=>$('#btn-w'+i+'-connect').click(); });
$('#g-chat-descargar').onclick=()=>abrirExportar(true);
// Copia de seguridad: lo que no se puede volver a leer de los WIO. Va por las rutas de siempre, así que
// el servidor revisa lo que vuelve igual que si lo mandara un navegador. Recuperar solo añade: nunca pisa ni borra.
function pintarCopia(txt){
  const t=leeLocal('meshcore-copia');
  $('#g-copia-t').textContent=txt||(t?'La última desde este navegador, '+humanAgo(t)+'.':'Aún no has hecho ninguna desde este navegador.');
}
$('#g-copia').onclick=async()=>{
  pintarCopia('Preparando…');
  const [c,f,h]=await Promise.all([srv('/chat','GET'),srv('/fichas','GET'),srv('/history?limit=20000','GET')]);
  if(!c||!f||!h) return pintarCopia('No se ha hecho: la Raspberry no contesta.');
  bajar('copia','json',JSON.stringify({panel:'meshcore',version:PANEL_VERSION,fecha:Date.now(),chat:c.log,fichas:f.fichas,historico:h.samples}));
  guardaLocal('meshcore-copia',Date.now()); pintarCopia();
};
$('#g-copia-sube').onclick=()=>$('#g-copia-f').click();
$('#g-copia-f').onchange=async e=>{
  const fich=e.target.files[0]; if(!fich) return;
  let d=null; try{ if(fich.size<3e7) d=JSON.parse(await fich.text()); }catch(x){}
  e.target.value='';   // para poder elegir el mismo otra vez
  if(!d||d.panel!=='meshcore'||!Array.isArray(d.chat)||!d.fichas||typeof d.fichas!=='object') return pintarCopia('Ese fichero no es una copia de este panel.');
  const medidas=Array.isArray(d.historico)?d.historico:[];   // las copias de antes de la 1.61 no lo traen
  const pks=Object.keys(d.fichas).filter(k=>/^[0-9a-f]{64}$/.test(k)), cuantos=(n,s)=>n+' '+s+(n===1?'':'s');
  if(!await preguntar('¿Recuperar esta copia?','Es del '+new Date(d.fecha).toLocaleString('es-ES',{dateStyle:'long',timeStyle:'short'})+': '+cuantos(d.chat.length,'mensaje')+', '+cuantos(pks.length,'ficha')+' de nodos y '+cuantos(medidas.length,'medida')+' del repetidor. Se añade lo que falte; lo que ya tienes no se toca.','Recuperar','p')) return;
  pintarCopia('Recuperando…');
  const manda=async(...a)=>await srv(...a)||(await new Promise(r=>setTimeout(r,1500)),await srv(...a));   // muchas seguidas: el servidor puede pedir calma
  const [c,f,h]=await Promise.all([srv('/chat','GET'),srv('/fichas','GET'),srv('/history?limit=20000','GET')]);
  let bien=!!(c&&f&&h), n=0, nf=0, nm=0, sobran=0;
  if(bien){
    const hay=new Set(c.log.map(claveMsg)), faltan=d.chat.filter(m=>m&&!hay.has(claveMsg(m)));
    for(let i=0;i<faltan.length&&bien;i+=50){
      const r=await manda('/chat','POST',{entries:faltan.slice(i,i+50)}); bien=!!r; if(r) n=Math.max(0,r.n-c.log.length);
      pintarCopia('Recuperando… '+Math.min(i+50,faltan.length)+' de '+cuantos(faltan.length,'mensaje'));
    }
    sobran=faltan.length-n;
    for(const k of pks){
      if(!bien) break;
      const ya=f.fichas[k]||{}, falta=Object.fromEntries(['apodo','nota','fav','oculto'].filter(x=>d.fichas[k][x]&&!ya[x]).map(x=>[x,d.fichas[k][x]]));
      if(Object.keys(falta).length){ bien=!!await manda('/ficha/'+k,'PUT',falta); nf+=bien; }
    }
    const tengo=new Set(bien?h.samples.map(m=>m.at):[]), otras=medidas.filter(m=>m&&!tengo.has(m.at));
    for(let i=0;i<otras.length&&bien;i+=400){   // unos 130 KB por petición: el servidor admite 256
      pintarCopia('Recuperando… '+Math.min(i+400,otras.length)+' de '+cuantos(otras.length,'medida'));
      const r=await manda('/history','POST',{samples:otras.slice(i,i+400)}); bien=!!r; if(r) nm+=r.n;
    }
    await sincronizarChat(); await cargarFichas(); gestionDatos(); if(nm) pintarRakVivo();
  }
  pintarCopia(bien?(n||nf||nm?'Recuperado: '+cuantos(n,'mensaje')+', '+cuantos(nf,'ficha')+' y '+cuantos(nm,'medida')+'. '+(sobran>0?cuantos(sobran,'mensaje')+' no '+(sobran===1?'cabe: es':'caben: son')+' más viejos que el historial.':'Lo demás ya estaba.'):sobran>0?'No falta nada que quepa: lo de la copia es más viejo que el historial.':'Ya lo tenías todo: no faltaba nada.'):'Se ha quedado a medias: la Raspberry no contesta. Repítelo y seguirá por donde iba.');
};
$('#g-chat-borrar').onclick=()=>abrirBorrado(true);
$('#g-csv').onclick=()=>$('#btn-export-contacts').click();
$('#g-vecinos-borrar').onclick=async()=>{
  if(!await preguntar('¿Borrar los contactos guardados?','Nombres, claves y posiciones de los equipos que has oído, en este navegador y en la Raspberry. La agenda de tus WIO no se toca: los que sigan en ella vuelven a salir la próxima vez que uno se conecte.','Borrar contactos')) return;
  const ts=Date.now(), r=await Promise.all(WIOS.map(i=>srv('/vecinos/'+i,'PUT',{ts,contacts:[]})));
  if(r.some(x=>!x)){ $('#g-contactos-n').textContent='No se ha borrado: la Raspberry no contesta. Inténtalo otra vez.'; return; }
  WIOS.forEach(i=>saveNeighbors(i,[],ts)); nodosAire=[]; guardaLocal('meshcore-aire',nodosAire);
  renderAllNeighbors(); rellenarDestinosEnlace(); gestionDatos();
};
$('#g-chat-caduca').onchange=async ev=>{
  const sel=ev.target, dias=+sel.value, plazo=sel.selectedOptions[0].textContent.toLowerCase(), nota=$('#g-chat-caduca-d');
  if(dias){
    const c=await srv('/chat','GET'), n=c?c.log.filter(e=>e.at<Date.now()-dias*86400000).length:0;
    if(!c||!await preguntar('¿Guardar los mensajes solo '+plazo+'?',(n?'Ahora mismo se '+(n===1?'borra 1 mensaje más antiguo':'borran '+n+' mensajes más antiguos'):'Ahora no hay ninguno tan antiguo')+'. Desde hoy la Raspberry irá borrando sola los que pasen de ese plazo, y no se pueden recuperar.','Guardar '+plazo)){
      sel.value=String(chatCaduca); if(!c) nota.textContent='No se ha cambiado: la Raspberry no contesta.'; return;
    }
  }
  const r=await srv('/chat/caducidad','POST',{dias});
  if(!r){ sel.value=String(chatCaduca); nota.textContent='No se ha cambiado: la Raspberry no contesta.'; return; }
  nota.textContent=dias?'Guardado: lo que pase de '+plazo+' se borra solo.':'Guardado: no se borra nada solo.';
  await sincronizarChat(); gestionDatos();
};
$('#g-chat-avisar').onchange=async e=>{
  const on=e.target.value==='1', r=await srv('/chat/avisar','POST',{on});
  $('#g-chat-avisar-d').textContent=!r?'No se ha cambiado: la Raspberry no contesta.':on?'Activado. El aviso dice quién te escribe, no lo que pone.':'Desactivado.';
  if(!r) e.target.value=on?'0':'1';
};
$('#g-recargar').onclick=()=>location.reload();
async function salir(todas){
  try{
    const r=await fetch('/api/auth/logout'+(todas?'?todas=1':''),{method:'POST'});
    if(!r.ok&&r.status!==401) throw new Error('HTTP '+r.status);
  }catch(e){
    // Sin respuesta la cookie sigue valiendo: decir «fuera» sería mentira.
    $('#g-sesion-txt').textContent=(todas?'No se pudieron cerrar las sesiones (':'No se ha cerrado la sesión (')+e.message+'). Inténtalo otra vez.';
    $('#g-logout').disabled=false; return;
  }
  // en un PC compartido no deben quedar chat, posiciones ni vecinos del nodo
  try{ Object.keys(localStorage).filter(k=>/^(meshcore|mc)-/.test(k)).forEach(k=>localStorage.removeItem(k)); }catch(e){}
  location.href='/login.html';
}
$('#g-logout').onclick=()=>{ $('#g-logout').disabled=true; salir(false); };
$('#g-logout-todas').onclick=async()=>{
  if(await preguntar('¿Cerrar todas las sesiones?','Todos los navegadores, también este, tendrán que volver a poner la contraseña.','Cerrar todas')) salir(true);
};
$('#g-olvidar').onclick=async()=>{
  if(!await preguntar('¿Olvidar tus preferencias?','Se olvidan la sección que tenías abierta, el fondo del mapa y la marca de «mensajes nuevos». No se borran el chat, las notas ni las posiciones. El panel se recargará.','Olvidar y recargar')) return;
  PREFS_UI.forEach(k=>{ try{ localStorage.removeItem(k); }catch(e){} });
  location.reload();
};
setInterval(()=>{ if($('#tab-gestion').classList.contains('on')) gestionSync(); },1500);

// Historico del repetidor: dos paneles con el mismo eje de tiempo. Con las dos
// series en un solo panel y ejes a izquierda y derecha las curvas se montaban
// y no se sabia cual era cual.
let repHist=null;
async function pintarHistoricoRak(){
  const el=$('#repHistChart'); if(!el) return;
  const mi=++histRakSeq;
  let s=[];
  // uptime<3600: justo tras reiniciar el duty acumulado sale absurdo (pocos
  // segundos de base); se descarta aunque el backend ya lo filtre.
  try{ if(typeof rakHistory==='function') s=((await rakHistory(5000)).samples||[]).filter(x=>x.bat_mv && x.duty_cycle!=null && x.uptime>=3600); }
  catch(e){ $('#repHistInfo').textContent='No se pudo leer el histórico: '+e.message; }
  if(mi!==histRakSeq) return;
  repHist={s};
  dibujarHistoricoRak();
  if(s.length>=2){
    const tb=tendenciaBateria(s,BAT_REP.justa);
    const bat=s.map(x=>x.bat_mv/1000), maxDuty=Math.max(...s.map(x=>x.duty_cycle));
    $('#repHistInfo').innerHTML='<b>'+s.length+'</b> medidas · batería '+Math.min(...bat).toFixed(2).replace('.',',')+'–'+Math.max(...bat).toFixed(2).replace('.',',')+
      ' V · emisión máxima <b style="color:'+(maxDuty<=10?'#3fd67a':'#f26b6b')+'">'+maxDuty.toFixed(2).replace('.',',')+' %</b> '+
      (maxDuty<=10?'(dentro del 10 % legal)':'(¡por encima del 10 % legal!)')+
      (Date.now()/1000-s[s.length-1].at>3600?' · <b style="color:#e0b04a">última medida '+humanAgo(s[s.length-1].at*1000)+'</b>':'')+
      (tb?'<br><b style="color:'+(tb.mv<=-8?'#f2b23a':'#3fd67a')+'">'+bateriaTxt(tb)+'</b>':'');
  }
}
function dibujarHistoricoRak(){
  const el=$('#repHistChart'); if(!el || !repHist || oculto(el)) return;
  const s=repHist.s;
  const H=330, W=svgTam(el,H);
  if(s.length<2){ svgVacio(el,W,H,'Aún no hay suficientes medidas'); return; }
  const L=52,R=14,T=30,B=30,SEP=44;
  const util=H-T-B-SEP, hB=Math.round(util*0.55), hD=util-hB;
  const yB0=T, yD0=T+hB+SEP;
  // El eje llega hasta ahora: si no, con los WIO apagados la grafica acababa
  // hace dias y parecia al dia.
  const ultima=s[s.length-1].at, ahoraS=Date.now()/1000;
  const t0=s[0].at, t1=Math.max(ultima, ahoraS-ultima>3600 ? ahoraS : ultima);
  const X=at=>L+(W-L-R)*((at-t0)/((t1-t0)||1));
  const bat=s.map(x=>x.bat_mv/1000), duty=s.map(x=>x.duty_cycle);
  const bPaso=(Math.max(...bat)-Math.min(...bat))>0.3?0.1:0.05;
  const bLo=Math.floor((Math.min(...bat)-0.01)/bPaso)*bPaso, bHi=Math.ceil((Math.max(...bat)+0.01)/bPaso)*bPaso;
  const dMax=Math.max(...duty), dPaso=pasoBonito(Math.max(dMax,0.5)*1.15,2);
  const dHi=Math.max(dPaso,Math.ceil(dMax*1.15/dPaso)*dPaso);
  const YB=v=>yB0+hB*(1-(v-bLo)/((bHi-bLo)||1));
  const YD=v=>yD0+hD*(1-v/dHi);
  const f=v=>v.toFixed(1);
  // Tramos continuos: sin medidas durante mas de 1 h se corta la linea.
  const tramos=(vals,Yf)=>{
    const out=[]; let cur=[];
    s.forEach((x,i)=>{
      if(i && x.at-s[i-1].at>3600){ out.push(cur); cur=[]; }
      cur.push([X(x.at),Yf(vals[i])]);
    });
    out.push(cur);
    return out.filter(c=>c.length);
  };
  const camino=pts=>'M'+pts.map(p=>f(p[0])+','+f(p[1])).join('L');
  const serie=(vals,Yf,base,col)=>tramos(vals,Yf).map(pts=>pts.length>1
    ? '<path d="'+camino(pts)+'L'+f(pts[pts.length-1][0])+','+f(base)+'L'+f(pts[0][0])+','+f(base)+'Z" fill="'+col+'" fill-opacity=".13"/>'+
      '<path d="'+camino(pts)+'" fill="none" stroke="'+col+'" stroke-width="1.8" stroke-linejoin="round"/>'
    : '<circle cx="'+f(pts[0][0])+'" cy="'+f(pts[0][1])+'" r="2.5" fill="'+col+'"/>').join('');
  const txt=(x,y,v,anchor,col,extra)=>'<text x="'+f(x)+'" y="'+f(y)+'" font-size="12" fill="'+(col||G_TXT)+'" text-anchor="'+anchor+'"'+(extra||'')+'>'+v+'</text>';
  let svg='';
  // Rejilla de cada panel
  for(let v=bLo;v<=bHi+1e-9;v+=bPaso){
    svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+f(YB(v))+'" y2="'+f(YB(v))+'" stroke="'+G_GRID+'" stroke-dasharray="3,4"/>'+
         txt(L-8,YB(v)+3.5,v.toFixed(2).replace('.',',')+' V','end','#6fcf97');
  }
  for(let v=0;v<=dHi+1e-9;v+=dPaso){
    svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+f(YD(v))+'" y2="'+f(YD(v))+'" stroke="'+G_GRID+'"'+(v?' stroke-dasharray="3,4"':'')+'/>'+
         txt(L-8,YD(v)+3.5,String(+v.toFixed(2)).replace('.',',')+' %','end','#e0b04a');
  }
  if(dHi>=10) svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+f(YD(10))+'" y2="'+f(YD(10))+'" stroke="#f26b6b" stroke-dasharray="6,4"/>'+
                   txt(W-R-4,YD(10)-4,'límite legal 10 %','end','#f26b6b');
  // Marcas de tiempo: medianoches si hay varios dias, cada 6 h si no.
  const span=t1-t0, marcas=[];
  const d=new Date(t0*1000);
  if(span>36*3600){
    d.setHours(24,0,0,0);
    const dias=span/86400, saltoDias=Math.max(1,Math.ceil(dias/Math.max(1,Math.floor((W-L-R)/80))));
    for(;d.getTime()/1000<t1;d.setDate(d.getDate()+saltoDias))
      marcas.push([d.getTime()/1000,d.toLocaleDateString('es-ES', {weekday:'short',day:'numeric',month:'numeric'})]);
  }else{
    d.setMinutes(0,0,0); d.setHours(Math.ceil((d.getHours()+1)/6)*6);
    for(;d.getTime()/1000<t1;d.setHours(d.getHours()+6))
      marcas.push([d.getTime()/1000,String(d.getHours()).padStart(2,'0')+':00']);
  }
  for(const [at,et] of marcas){
    if(at<=t0) continue;
    const x=X(at);
    svg+='<line x1="'+f(x)+'" x2="'+f(x)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="'+G_GRID+'"/>'+txt(Math.min(x,W-et.length*3.2-2),H-B+17,et,'middle');
  }
  // Huecos largos: se sombrean en los dos paneles, rotulados una sola vez.
  for(let i=1;i<s.length;i++){
    if(s[i].at-s[i-1].at<6*3600) continue;
    const x0=X(s[i-1].at)+2, x1=X(s[i].at)-2;
    if(x1-x0<8) continue;
    svg+='<rect x="'+f(x0)+'" y="'+T+'" width="'+f(x1-x0)+'" height="'+(H-T-B)+'" fill="url(#rayas)" opacity=".9"/>';
    if(x1-x0>62){
      const h=Math.round((s[i].at-s[i-1].at)/3600), t=(x1-x0>110?'sin datos · '+h+' h':h+' h'), tw=t.length*6.4+14, cx=(x0+x1)/2, cy=yB0+hB+SEP/2;
      svg+='<rect x="'+f(cx-tw/2)+'" y="'+f(cy-8)+'" width="'+f(tw)+'" height="17" fill="#11161a" stroke="#f2b23a" stroke-opacity=".5"/>'
         + '<text x="'+f(cx)+'" y="'+f(cy+4)+'" text-anchor="middle" font-size="12" font-weight="600" fill="#f2b23a">'+t+'</text>';
    }
  }
  if(t1>ultima){
    const x0=X(ultima)+2, x1=W-R;
    if(x1-x0>4){
      svg+='<rect x="'+f(x0)+'" y="'+T+'" width="'+f(x1-x0)+'" height="'+(H-T-B)+'" fill="url(#rayas)" opacity=".9"/>';
      if(x1-x0>90) svg+=txt((x0+x1)/2,yB0+hB+SEP/2+4,'sin medidas desde '+humanAgo(ultima*1000),'middle','#e0b04a');
    }
  }
  svg='<defs><pattern id="rayas" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'+
      '<rect width="6" height="6" fill="#161c21"/><line x1="0" y1="0" x2="0" y2="6" stroke="#28323a" stroke-width="3"/></pattern></defs>'+svg;
  svg+=serie(bat,YB,yB0+hB,'#3fd67a');
  svg+=serie(duty,YD,yD0+hD,'#f2b23a');
  // Rotulos al final: si no, el rayado de un hueco los tapaba.
  const rotulo=(y,t,col)=>'<rect x="'+(L-2)+'" y="'+(y-12)+'" width="'+(t.length*6.6+10)+'" height="17" fill="#11161a" opacity=".85"/>'+
    txt(L+3,y,t,'start',col,' font-weight="700"');
  svg+=rotulo(T-10,'Batería','#3fd67a')+rotulo(yD0-14,'Emisión (duty cycle)','#f2b23a');
  svg+='<g id="repHover" style="pointer-events:none"></g>'+
       '<rect id="repHoverZona" x="'+L+'" y="'+T+'" width="'+(W-L-R)+'" height="'+(H-T-B)+'" fill="transparent"/>';
  el.innerHTML=svg;
  // Lectura al pasar el raton: punto mas cercano en el tiempo.
  const zona=el.querySelector('#repHoverZona'), capa=el.querySelector('#repHover');
  const mover=ev=>{
    const r=el.getBoundingClientRect();
    const x=(ev.touches?ev.touches[0].clientX:ev.clientX)-r.left;
    const at=t0+(x-L)/((W-L-R)||1)*(t1-t0);
    let k=0, best=Infinity;
    for(let i=0;i<s.length;i++){ const dd=Math.abs(s[i].at-at); if(dd<best){ best=dd; k=i; } }
    if(at>ultima+1800){ capa.innerHTML=''; return; }
    const p=s[k], px=X(p.at);
    const cuando=new Date(p.at*1000).toLocaleString('es-ES', {weekday:'short',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
    const l1=cuando, l2=(p.bat_mv/1000).toFixed(2).replace('.',',')+' V · '+p.duty_cycle.toFixed(2).replace('.',',')+' % emisión';
    const bw=Math.max(l1.length,l2.length)*6.4+18, bx=Math.min(Math.max(px+10,L),W-R-bw), by=T+4;
    capa.innerHTML='<line x1="'+f(px)+'" x2="'+f(px)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#f0f3f1" stroke-opacity=".35"/>'+
      '<circle cx="'+f(px)+'" cy="'+f(YB(bat[k]))+'" r="4" fill="#3fd67a" stroke="#0c1013" stroke-width="2"/>'+
      '<circle cx="'+f(px)+'" cy="'+f(YD(duty[k]))+'" r="4" fill="#f2b23a" stroke="#0c1013" stroke-width="2"/>'+
      '<rect x="'+f(bx)+'" y="'+by+'" width="'+f(bw)+'" height="40" fill="#28323a"/>'+
      txt(bx+9,by+16,esc(l1),'start','#dfe5e2',' font-weight="700"')+txt(bx+9,by+31,esc(l2),'start',G_TXT);
  };
  zona.addEventListener('mousemove',mover);
  zona.addEventListener('touchstart',mover,{passive:true});
  zona.addEventListener('touchmove',mover,{passive:true});
  zona.addEventListener('mouseleave',()=>{ capa.innerHTML=''; });
}
// Con el dedo no hay «pasar el ratón»: al tocar una barra o una casilla, su detalle (<title>) sale en una etiqueta.
const toque=document.body.appendChild(document.createElement('div'));
toque.id='toque'; toque.hidden=true; toque.setAttribute('role','status');
let toqueT=null;
document.addEventListener('click',e=>{
  toque.hidden=true; clearTimeout(toqueT);
  if(e.pointerType==='mouse'||!e.target.closest('#tab-stats svg')) return;
  let n=e.target, t=null;
  while(n&&n.tagName!=='svg'&&!(t=n.querySelector(':scope>title'))) n=n.parentElement;
  if(!t) return;
  toque.textContent=t.textContent; toque.hidden=false;
  const w=toque.offsetWidth, r=n.getBoundingClientRect(), y=Math.max(r.top,e.clientY-30);
  toque.style.left=Math.max(8,Math.min(innerWidth-w-8,e.clientX-w/2))+'px';
  toque.style.top=Math.max(8,y-toque.offsetHeight-8)+'px';
  toqueT=setTimeout(()=>{ toque.hidden=true; },4000);
});
addEventListener('scroll',()=>{ toque.hidden=true; },{passive:true});
// Al volver a la app, lo que se ve no puede ser de hace horas.
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&$('#tab-stats').classList.contains('on')&&statsCache&&Date.now()-statsCache.t>60000){ renderStats(true); pintarHistoricoRak(); } });
// Redibujar al cambiar el ancho: las graficas se hacen a tamaño real.
let statsResizeT=null;
window.addEventListener('resize',()=>{
  if(!$('#tab-stats').classList.contains('on')) return;
  clearTimeout(statsResizeT);
  statsResizeT=setTimeout(()=>{ renderStats(false,true); dibujarHistoricoRak(); },180);
});
$('#btn-stats-refresh').onclick=()=>{ statsAnimaKpis=true; renderStats(true); pintarHistoricoRak(); };
$('#statsRange').onchange=()=>renderStats();
// Pantalla completa del chat: igual que la del mapa, Esc para salir.
$('#btn-chat-full').onclick=()=>{
  const c=$('#card-chat'); c.classList.toggle('chat-full');
  const on=c.classList.contains('chat-full');
  $('#btn-chat-full span').textContent=on?'Reducir':'Ampliar';
  $('#btn-chat-full').title=on?'Salir de pantalla completa (Esc)':'Pantalla completa (Esc para salir)';
  document.body.style.overflow=on?'hidden':'';
  const b=$('#chatBox'); b.scrollTop=b.scrollHeight;
  if(on) $('#chatInput').focus();
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && $('#card-chat').classList.contains('chat-full')) $('#btn-chat-full').click();
});
// Por radio caben 160 bytes, y en un canal van dentro tu nombre y «: ». Lo que pasa de ahí lo corta el
// nodo sin avisar. Se cuentan bytes: una tilde ocupa 2 y un emoji, 4.
const enBytes=s=>new TextEncoder().encode(s).length;
function sobraEnChat(txt=$('#chatInput').value.trim()){
  const n=activeChatNode(), max=160-(convSel?0:enBytes(n&&n.info&&n.info.name||'x'.repeat(32))+2), hay=enBytes(txt);
  if(txt===$('#chatInput').value.trim()){
    $('#chatCount').textContent=hay>max?'sobran '+(hay-max):hay+'/'+max;
    $('#chatCount').classList.toggle('lleno',hay>max-10);
  }
  return Math.max(0,hay-max);
}
$('#chatInput').addEventListener('input',()=>sobraEnChat());

// «Ruta»: por qué repetidores pasó un mensaje. El nodo solo da nº de saltos y SNR; los
// repetidores salen del registro de paquetes de la Pi (hash de 1 byte por salto),
// casando el paquete por hora, SNR y nº de saltos, y buscando sus copias por otras rutas.
const TIPO_PAQ={0:'petición',1:'respuesta',2:'mensaje privado',3:'anuncio',4:'confirmación',5:'mensaje de canal',6:'dato de canal',7:'dato anónimo',8:'ruta',9:'traza'};
function nombresDeHash(h){
  return [...new Set(nodosUnidos(WIOS).filter(c=>c.pubkey&&c.pubkey.startsWith(h)&&c.name).map(c=>c.name))];
}
function saltosDe(m){ return (m.path||'').length/2/(m.hs||1); }
function textoCamino(m){
  const tam=(m.hs||1)*2, hs=[];
  for(let i=0;i<(m.path||'').length;i+=tam) hs.push(m.path.slice(i,i+tam));
  if(!hs.length) return '<b>directo</b> (sin repetidores)';
  return hs.map(h=>{ const nom=nombresDeHash(h); return '<b>'+esc(nom.length===1?nom[0]:nom.length?nom.slice(0,3).join(' o '):'¿'+h+'?')+'</b>'+(nom.length?'':(z=>z?' <span class="dim">('+zonaNombre(z)+')</span>':'')(zonaHash(h))); }).join(' → ');
}
// El camino de un mensaje, un repetidor por línea y agrupado por zona. Los km van en línea recta y solo entre dos
// repetidores seguros; con claves de 1 byte coinciden demasiados y un salto de más de 200 km es casi siempre otro nodo.
function listaSaltos(m,final){
  const tam=(m.hs||1)*2, red=nodosUnidos(WIOS).filter(c=>c.pubkey&&c.name), n=(m.path||'').length/tam;
  let zona='', ultimo=null, seguido=false, km=0, h='';
  for(let i=0;i<n;i++){
    const x=m.path.slice(i*tam,(i+1)*tam), cs=red.filter(c=>c.pubkey.startsWith(x)), nom=[...new Set(cs.map(c=>c.name))], z=zonaHash(x);
    const p=m.hs>1&&cs.length===1&&cs[0].dist!=null&&cs[0].dist<=DIST_MAX_MAPA?[cs[0].lat,cs[0].lon]:null;
    let salto=p&&ultimo?distKm(ultimo,p):null; if(salto>200) salto=null;
    if(z&&z!==zona){ h+='<li class="rutaZ">'+esc(zonaNombre(z))+'</li>'; zona=z; }
    h+='<li><span>'+esc(nom.length?nom.slice(0,3).join(' o '):'¿'+x+'?')+'</span>'+(salto!=null&&seguido?'<small>'+(salto<.05?'al lado':kmTxt(salto))+'</small>':'')+'</li>';
    km+=salto||0; seguido=!!p; if(p) ultimo=p;
  }
  return {km, html:'<ol class="rutaSaltos">'+(h||'<li class="rutaZ">Directo, sin repetidores</li>')+(final?'<li class="rutaFin">'+esc(final)+'</li>':'')+'</ol>'};
}
async function rutaMensaje(d){
  let dlg=document.getElementById('dlgRuta');
  if(!dlg){
    dlg=document.createElement('dialog'); dlg.id='dlgRuta'; dlg.className='dlgBorrar dlgRuta';
    dlg.innerHTML='<h3>Por dónde llegó</h3><div class="rutaCuerpo"></div><div class="dlgBt"><button type="button" autofocus>Cerrar</button></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('button').onclick=()=>dlg.close();
    dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); });
  }
  const cuerpo=dlg.querySelector('.rutaCuerpo'), rx=+d.dataset.rxat/1000;
  const hops=d.dataset.hops===undefined?null:+d.dataset.hops, snr=d.dataset.snr===undefined?null:+d.dataset.snr;
  cuerpo.innerHTML='<p class="dim">Buscando en el registro de la Raspberry…</p>';
  if(!dlg.open) dlg.showModal();
  const r=d.dataset.tarde?{}:await srv('/rxlog?limit=30000&desde='+Math.floor(rx-300)+'&hasta='+Math.ceil(rx+300),'GET');
  const ms=((r&&r.samples)||[]).filter(m=>m.ph!==undefined);
  const cand=ms.filter(m=>m.at-rx>=-45&&m.at-rx<=2&&(m.pt===5||m.pt===2)&&(snr==null||m.snr===snr)&&(hops==null||saltosDe(m)===hops))
               .sort((a,b)=>Math.abs(a.at-rx)-Math.abs(b.at-rx));
  let h='<p class="dim">'+(hops==null?'Saltos: sin dato':'Saltos: <b>'+(hops||'directo')+'</b>')+(snr==null?'':' · SNR <b>'+String(snr).replace('.',',')+' dB</b>')+'</p>';
  if(d.dataset.tarde) h+='<p>El WIO guardó este mensaje mientras no tenía conexión y lo entregó a las '+new Date(rx*1000).toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})+'. De esos solo se sabe cuántos saltos dieron, no por qué repetidores.</p>';
  else if(!r) h+='<p>La Raspberry no contesta: ahora no se puede mirar por dónde llegó. Prueba dentro de un momento.</p>';
  else if(!cand.length&&d.dataset.camino){
    const c=d.dataset.camino.split(' ');
    h+='<p class="rutaT">Primeros repetidores que lo recogieron</p>'+listaSaltos({hs:c[0].length/2,path:c.join('')},hops>c.length?'y '+(hops-c.length)+' más':'').html+'<p class="dim">El resto del camino ya no está en el registro de radio.</p>';
  }else if(!cand.length){
    h+='<p>No se sabe por qué repetidores pasó: su paquete no está en el registro de radio, que guarda solo los últimos días.</p>';
  }else{
    const ancla=cand[0];
    const copias=ms.filter(m=>m.ph===ancla.ph&&m.pt===ancla.pt&&Math.abs(m.at-ancla.at)<=240).sort((a,b)=>a.at-b.at);
    const wio=i=>window.wioApodo?window.wioApodo(i):'WIO'+i, fija=m=>m.rt===2||m.rt===3, l=listaSaltos(ancla,wio(ancla.idx)), otras=copias.filter(m=>m!==ancla&&!fija(m));
    // Por ruta fija cada repetidor se borra del paquete al pasarlo: el camino llega vacío aunque haya dado saltos.
    if(fija(ancla)) h+='<p>Vino por una ruta fija. En esos paquetes no queda escrito por qué repetidores pasó.</p>';
    else h+=(l.km>=1?'<p>Al menos <b>'+Math.round(l.km).toLocaleString('es-ES')+' km</b> de repetidor en repetidor.</p>':'')+l.html;
    if(otras.length) h+='<p class="rutaT">También llegó por '+(otras.length===1?'otro camino':'otros '+otras.length+' caminos')+'</p>'+otras.map(m=>'<details class="rutaOtra"><summary>'+new Date(m.at*1000).toLocaleTimeString('es-ES')+' · '+textoSaltos(saltosDe(m))+' · SNR '+String(m.snr).replace('.',',')+' dB</summary>'+listaSaltos(m,wio(m.idx)).html+'</details>').join('');
    h+='<p class="dim">'+esc((TIPO_PAQ[ancla.pt]||'paquete '+ancla.pt).replace(/^./,x=>x.toUpperCase()))+' · RSSI '+ancla.rssi+' dBm'+(fija(ancla)||!saltosDe(ancla)?'':'. El paquete solo lleva una abreviatura de cada repetidor: si la comparten dos salen los dos nombres, y si no es de ninguno conocido sale como ¿8caf?.')+'</p>';
  }
  cuerpo.innerHTML=h;
}
// El historial manda en la Raspberry: aquí solo hay una copia. Lo único que sube este navegador
// son los envíos que no llegaron a guardarse; lo borrado desde otro sitio no se vuelve a subir.
let msgSeq=null;
const claveMsg=e=>[e.at,e.kind,e.who,e.text].join('|');
let chatCaduca=0;   // días que guarda los mensajes la Raspberry; 0 = siempre
async function sincronizarChat(){
  const c=await srv('/chat','GET');
  if(!c||!Array.isArray(c.log)) return;
  chatCaduca=c.caduca||0; $('#g-chat-caduca').value=String(chatCaduca);
  $('#g-chat-avisar-f').hidden=c.avisar==null; $('#g-chat-avisar').value=c.avisar?'1':'0';
  guardaLocal('meshcore-canales',c.canales||{}); guardaLocal('meshcore-juntos',c.juntos||{}); guardaLocal('meshcore-sordo',c.sordo||[]);
  const sv=new Set(c.log.map(claveMsg)), loc=loadChatLog();
  // Con el historial lleno, la Raspberry suelta lo más viejo: volver a subirlo echaba a otros más nuevos.
  const desde=priv=>{ const l=c.log.filter(e=>(e.kind==='priv')===priv); return l.length>=(priv?1000:2000)?l[0].at:0; }, tope=[desde(false),desde(true)];
  const faltan=loc.filter(e=>e.cls==='out'&&(e.at||0)>Math.max(c.borrado||0,tope[+(e.kind==='priv')])&&!sv.has(claveMsg(e)));
  const nuevo=c.log.concat(faltan).sort((x,y)=>(x.at||0)-(y.at||0)).slice(-CHAT_LOG_MAX);
  if(JSON.stringify(nuevo.map(e=>[claveMsg(e),e.entregado,e.camino]))!==JSON.stringify(loc.map(e=>[claveMsg(e),e.entregado,e.camino])))saveChatLog(nuevo);
  if(historial) historial=c.log.concat(faltan);
  if(!chatBusca) rehacerChat();
  for(let i=0;i<faltan.length;i+=50) srv('/chat','POST',{entries:faltan.slice(i,i+50)});
  msgSeq=c.seq;
}
async function recogerMensajes(seq){
  if(seq==null||seq===msgSeq||recogerMensajes._en) return;
  recogerMensajes._en=true;
  try{
    if(msgSeq==null){ await sincronizarChat(); return; }   // la primera carga falló (mala cobertura)
    const r=await srv('/mensajes?desde='+msgSeq,'GET');
    if(!r) return;
    if(r.resync||(r.sordo||0)!==((leeLocal('meshcore-sordo')||[]).at(-1)||[0,0])[1]){ await sincronizarChat(); return; }
    if(r.mensajes.length>15){   // de vuelta tras horas: de uno en uno se congelaba el móvil
      r.mensajes.filter(m=>m.cli).forEach(recibirMensaje);
      await sincronizarChat();
      const n=r.mensajes.filter(m=>m.entrada&&m.entrada.cls==='in').length;
      if(n) notifyNewMessage(n+' mensajes nuevos','Ábrelo para leerlos');
      return;
    }
    msgSeq=r.seq;
    r.mensajes.forEach(recibirMensaje);
  }finally{ recogerMensajes._en=false; }
}
function recibirMensaje(m){
  if(m.cli){ respuestaRepetidor({from:m.de,text:m.texto}); return; }
  if(m.ack){ marcarEntregado(m.ack,m.entregado); return; }
  const e=m.entrada, k=claveMsg(e);
  if(loadChatLog().some(x=>claveMsg(x)===k)){ if(e.entregado!=null) marcarEntregado(e.ack,e.entregado); return; }   // lo envié yo desde aquí
  if(m.idx) window._chatUltimoWio=m.idx;
  const {rxat,hops,snr,ack,entregado,pk,a,camino}=e;
  chatAdd(e.cls,e.who,e.text,e.meta,true,e.dedupKey,e.kind,e.at,{rxat,hops,snr,ack,entregado,pk,a,camino},false);
  if(e.cls==='in'&&seVe(e)) notifyNewMessage(e.kind==='priv'?e.who:nombreCanal(e.kind),e.text);
}
// Privados: el equipo del destinatario confirma que lo ha recibido.
function textoAcuse(ms){ return ms==null?'sin confirmar':'✓ entregado'+(ms?' en '+(ms/1000).toFixed(1).replace('.',',')+' s':''); }
function marcarEntregado(ack,ms){
  const log=loadChatLog(), e=log.find(x=>x.ack===ack);
  if(e){ e.entregado=ms; saveChatLog(log); }
  const s=$('#chatBox .acuse[data-ack="'+CSS.escape(ack)+'"]');
  if(s){ s.textContent=textoAcuse(ms); s.classList.add('si'); s.parentElement?.querySelector('.reenviar')?.remove(); }
}
(async function sincronizarServidor(){
  await sincronizarChat();
  const vv=await srv('/vecinos','GET'); ponerNuevos(vv);
  if(vv&&vv.vecinos){
    let cambio=false;
    for(const i of WIOS){
      const sd=vv.vecinos[i], ld=loadNeighbors(i);
      if(sd&&sd.contacts&&(!ld||(ld.ts||0)<sd.ts))   /* vacío y más nuevo = se borraron desde otro navegador */{ saveNeighbors(i,sd.contacts,sd.ts); cambio=true; }
      else if(ld&&ld.contacts&&ld.contacts.length&&(!sd||(sd.ts||0)<ld.ts)) srv('/vecinos/'+i,'PUT',{ts:ld.ts,contacts:ld.contacts});
    }
    if(cambio){ renderAllNeighbors(); rellenarDestinosEnlace(); if(!chatBusca) rehacerChat(); }
  }
})();
function activeChatNode(){
  // Automático: por el WIO que oyó el último mensaje; si no, por el que esté listo.
  // Y siempre uno que tenga ese contacto o ese canal: el mismo número puede ser otro canal en cada WIO.
  const listos=WIOS.filter(i=>wNodes[i]&&wNodes[i].device&&wNodes[i].device.gatt.connected&&wNodes[i]._hydrated).reverse();
  const c=convSel&&contactoSel(), cs=leeLocal('meshcore-canales')||{}, nombre=nombreCanal('chan'+canalSel);
  const sirven=listos.filter(i=>convSel?c&&((loadNeighbors(i)||{}).contacts||[]).some(x=>x.pubkey===c.pubkey):!cs[i]||(cs[i][canalSel]||'')===nombre);
  const idx=sirven.includes(window._chatUltimoWio)?window._chatUltimoWio:sirven[0];
  return idx?wNodes[idx]:null;
}
function refreshChatUI(){
  const n=activeChatNode(), hayWio=connectedNodes().length;
  const inp=$('#chatInput');
  const mudo=convSel&&!contactoSel();   // alguien que ya no está en la agenda: se lee, no se contesta
  inp.disabled=!n||!!mudo;
  $('#chatSend').disabled=inp.disabled||enviando;
  $('#chatSend').textContent=enviando?'Enviando…':'Enviar';
  inp.placeholder=window.panelSinRed?'Solo lectura: sin conexión con la Raspberry':mudo?(!convPk&&repes.has(convSel)?'Elige cuál en «+ Privado»':convSel+' ya no está en la agenda'):!n?(!hayRelay?'Solo lectura: falta el puente':hayWio?'Solo lectura: el WIO conectado no tiene '+(convSel?'este contacto':'este canal'):'Solo lectura: ningún WIO contesta'):convSel?'Privado a '+convSel+'…':'Escribe en '+nombreConv(convActual())+'…';
  const punto=$('#dot-chat');
  punto.classList.toggle('on',!!n);
  punto.setAttribute('role','img');
  punto.setAttribute('aria-label',n?'Hay un WIO listo: puedes enviar':'Ningún WIO conectado: solo puedes leer');
  punto.title=punto.getAttribute('aria-label');
  if(!inp.disabled) sobraEnChat();   // el tope cambia con la conversación
  updateListening();
}

// ============ Notificaciones de escritorio ============
// Se pide solo desde su botón: preguntar al primer toque en cualquier sitio acaba en «bloquear».
(function(){
  const b=$('#chatAvisar'); if(!b||!('Notification' in window)) return;
  const pinta=()=>{ b.hidden=Notification.permission!=='default'; };
  b.onclick=async()=>{ await Notification.requestPermission(); pinta(); chatAviso(Notification.permission==='granted'?'Avisos activados en este navegador, mientras el panel siga abierto.':'Este navegador no deja avisar. Se cambia en sus ajustes del sitio.'); };
  pinta();
})();
function notifyNewMessage(who,text){
  if(!('Notification' in window) || Notification.permission!=='granted') return;
  // Si ya estás mirando el chat con la pestaña activa, no hace falta interrumpir.
  if(document.visibilityState==='visible' && $('#tab-chat').classList.contains('on')) return;
  const op={body:text,tag:'meshcore-chat'};
  // Android solo las acepta por el service worker; en el PC vale cualquiera de los dos.
  if(navigator.serviceWorker&&navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r=>r.showNotification('MeshCore · '+who,op)).catch(()=>{});
  else try{ new Notification('MeshCore · '+who,op); }catch(e){}
}

// Contactos que conocen los WIO (los guarda el escaneo de vecinos del Mapa).
function contactosChat(){
  const vistos=new Map();
  for(const i of WIOS){
    const d=loadNeighbors(i);
    for(const c of ((d&&d.contacts)||[])) if(c.pubkey&&c.name&&c.advType!==2&&!vistos.has(c.pubkey)) vistos.set(c.pubkey,c);
  }
  return [...vistos.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
// Sin clave y con dos que se llaman igual no se elige ninguno: un privado no puede ir a quien no es.
function contactoSel(){ const cs=contactosChat().filter(c=>convPk?c.pubkey.startsWith(convPk):c.name===convSel); return cs.length===1?cs[0]:undefined; }
// Lista de conversaciones: canales arriba y privados debajo, con lo último y lo que falta por leer.
// En el teléfono es una fila de pestañas; «+ Privado» la cambia por el buscador de contactos.
$('#chatTitulo').addEventListener('click',e=>{ const c=e.target.closest('.titFicha')&&contactoSel(); if(c) abrirFicha(c.pubkey); });
function pintarContactos(){
  const log=loadChatLog(); mirarRepes(log);
  const nuevos=sinLeer(log), ultimo=new Map(), claves=new Map();   // de quién es cada privado: el último que lo dice
  for(const e of log){ const c=convDe(e); ultimo.set(c,e); if(e.pk) claves.set(c,e.pk); }
  unreadChat=Object.values(nuevos).reduce((a,b)=>a+b,0); updateChatBadge();
  const caja=$('#chatContacts'), busca=caja.classList.contains('buscando'), q=plano($('#ccBuscar').value.trim()), k=convActual();
  const hora=at=>new Date(at).toDateString()===new Date().toDateString()?horaCorta(at):new Date(at).toLocaleDateString('es-ES', {day:'numeric',month:'short'});
  const item=(attrs,on,titulo,sub,at,n)=>'<button type="button" class="ccItem'+(on?' on':'')+'"'+(on?' aria-current="true"':'')+' '+attrs+'><span class="ccTop"><b>'+esc(titulo)+'</b>'+(at?'<i>'+esc(hora(at))+'</i>':'')+'</span>'+
    (sub||n?'<span class="ccSub"><span>'+esc(sub)+'</span>'+(n?'<em aria-label="'+n+' sin leer">'+(n>99?'99+':n)+'</em>':'')+'</span>':'')+'</button>';
  const conApodo=Object.values(fichas).some(f=>f.apodo)?contactosChat().filter(c=>fichaDe(c.pubkey).apodo):[];
  const conv=x=>{ const u=ultimo.get(x), p=x.startsWith('p:'), nombre=x.slice(2).split(SEP)[0], pk=claves.get(x)||(x===k&&convPk)||'';
    const c=p&&conApodo.find(c=>pk?c.pubkey.startsWith(pk):c.name===nombre&&!repes.has(nombre));
    return item(p?'data-conv="'+esc(nombre)+'" data-pk="'+esc(pk)+'"':'data-canal="'+esc(x.slice(4))+'"',x===k,c?fichaDe(c.pubkey).apodo:nombreConv(x),u?(u.cls==='out'?'Tú: ':'')+String(u.text).slice(0,60):'',u&&u.at,nuevos[x]); };
  let h='';
  if(!q&&!busca){
    const cs=leeLocal('meshcore-canales')||{}, canales=new Set(['chan0',...Object.values(cs).flatMap(c=>Object.keys(c).map(n=>'chan'+n)),...[...ultimo.keys()].filter(x=>/^chan\d+$/.test(x)),...(convSel?[]:[k])]);
    const privs=[...ultimo.keys()].filter(x=>x.startsWith('p:')&&x!=='p:'); if(convSel&&!privs.includes(k)) privs.push(k);
    const de=x=>(ultimo.get(x)||{at:9e15}).at||0;
    privs.sort((a,b)=>de(b)-de(a));
    h='<div class="ccSec">Canales</div>'+[...canales].sort((a,b)=>a.slice(4)-b.slice(4)).map(conv).join('')+'<div class="ccSec">Privados</div>'+
      (privs.map(conv).join('')||'<div class="ccVacio">Busca un contacto para escribirle.</div>')+'<button type="button" class="ccItem ccNuevo">+ Privado</button>';
  }else{
    const cs=contactosChat(), m=cs.filter(c=>plano(c.name+' '+(fichaDe(c.pubkey).apodo||'')).includes(q)).sort((a,b)=>!!fichaDe(b.pubkey).fav-!!fichaDe(a.pubkey).fav);
    h=(busca?'<button type="button" class="ccItem ccNuevo">← Volver a las conversaciones</button>':'')+'<div class="ccSec">Contactos</div>'+
      (m.map(c=>item('data-conv="'+esc(c.name)+'" data-pk="'+esc(c.pubkey)+'"',convSel===c.name&&(!convPk||c.pubkey.startsWith(convPk)),nombreVisto(c),[c.advType===3?'sala':'',repes.has(c.name)?'clave '+c.pubkey.slice(0,4)+'…':'',fichaDe(c.pubkey).apodo?c.name:''].filter(Boolean).join(' · '),null)).join('')||
      '<div class="ccVacio">'+(cs.length?'Nadie con ese nombre.':'Aún no hay contactos: actualiza los vecinos en Panel → Mapa.')+'</div>');
  }
  repintar($('#ccLista'),h);
}
function ponerBorrador(t){ const i=$('#chatInput'); i.value=t; i.dispatchEvent(new Event('input')); }
function elegirConv(nombre,pk,canal){
  borradores.set(convActual(),$('#chatInput').value);
  convSel=nombre; convPk=pk||null; if(canal!=null) canalSel=canal;
  chatVer=VER_DE_GOLPE; chatBusca=''; buscarEnChat(false);
  $('#ccBuscar').value=''; $('#chatContacts').classList.remove('buscando');
  ponerBorrador(borradores.get(convActual())||'');
  rehacerChat();
  $('#ccLista .on')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function elegirCanal(v){ elegirConv(null,null,v); }
$('#ccLista').addEventListener('click',e=>{
  const b=e.target.closest('.ccItem'); if(!b) return;
  if(b.classList.contains('ccNuevo')){
    $('#chatContacts').classList.toggle('buscando'); $('#ccBuscar').value=''; pintarContactos();
    if($('#chatContacts').classList.contains('buscando')) $('#ccBuscar').focus();
  }else if(b.dataset.canal) elegirCanal(b.dataset.canal);
  else elegirConv(b.dataset.conv,b.dataset.pk);
});
$('#ccBuscar').addEventListener('input',pintarContactos);

// Panel y mapa en uno (1.16): el mapa completo vive en el Panel, sus capas y
// herramientas pasan a la pestaña «Mapa» del panel izquierdo y se quita la
// pestaña Mapa de arriba. Se mueven los mismos nodos: sus manejadores siguen.
(function unirMapaAlPanel(){
  const panel=document.createElement('div'); panel.className='devPanel'; panel.id='devpanel-mapa';
  $('#devpanel-w'+WIOS[WIOS.length-1]).after(panel);
  const sb=$('.mapSidebar');
  if(sb){ while(sb.firstChild) panel.appendChild(sb.firstChild); sb.remove(); }
  $('#mapHint')?.remove();
  const btn=document.createElement('button'); btn.className='devTab'; btn.dataset.dev='mapa';
  btn.innerHTML='<span class="devTabInfo"><span class="devTabName">Mapa</span><span class="devTabSub">capas, vecinos y enlaces</span></span>';
  $('.devSidebar').appendChild(btn);
  // Al cambiar de ficha cambia el alto del panel: el mapa debe recolocarse o
  // deja rectángulos negros (visto en el teléfono, 19/10).
  document.querySelector('.devSidebar').addEventListener('click',()=>setTimeout(()=>{ if(typeof map!=='undefined') map.invalidateSize(); },60));
  btn.addEventListener('click',()=>{
    document.querySelectorAll('.devTab').forEach(x=>x.classList.toggle('on',x===btn));
    document.querySelectorAll('.devPanel').forEach(x=>x.classList.toggle('on',x===panel));
    try{ localStorage.setItem('meshcore-devtab','mapa'); }catch(e){}
  });
  try{ if(localStorage.getItem('meshcore-devtab')==='mapa') btn.click(); }catch(e){}
  // Orden (1.20): tres bloques en vez de seis secciones que se pisaban.
  const secc=[...panel.querySelectorAll('details')], de=t=>secc.find(d=>d.querySelector('summary')?.textContent.includes(t));
  const capas=de('Capas'), vec=de('Vecinos'), enl=de('Análisis'), alc=de('Alcance'), her=de('Herramientas'), est=de('Datos de la estación');
  const quick=panel.querySelector('.mapQuick');
  if(capas){ capas.querySelector('summary').textContent='Qué se ve en el mapa'; capas.open=false; }
  if(quick){ const vt=quick.querySelector('#btn-map-fit'); if(vt) vt.textContent='Encuadrar todo'; }
  if(vec){
    vec.querySelector('summary').textContent='Vecinos (lo que oyen tus WIO)';
    const w1=vec.querySelector('#btn-scan-w1-map'), w2=vec.querySelector('#btn-scan-w2-map');
    if(w1){
      // Un solo botón: escanea por el WIO que esté conectado (antes «vía WIO1» y «vía WIO2»).
      const uno=document.createElement('button'); uno.className='p'; uno.textContent='Actualizar vecinos'; uno.style.width='100%';
      uno.onclick=async()=>{ const n=WIOS.find(i=>wNodes[i]&&wNodes[i].device&&wNodes[i].device.gatt.connected)||1; uno.disabled=true; try{ await scanNeighbors(n); }finally{ uno.disabled=false; } };
      w1.before(uno); w1.hidden=true; if(w2) w2.hidden=true;
      const est=document.createElement('div'); est.id='vecEstado'; est.className='k'; est.style.margin='6px 0 2px';
      uno.after(est);
    }
    const csv=[...vec.querySelectorAll('button')].find(b=>b.textContent.includes('CSV'));
    if(csv) csv.textContent='Exportar a CSV';
    const ar=alc&&alc.querySelector('button');
    if(ar&&csv){ ar.textContent='Ver por regiones'; ar.className=csv.className; csv.after(ar); alc.remove(); }
  }
  if(enl){
    enl.querySelector('summary').textContent='Enlace con un nodo';
    const md=her&&her.querySelector('button'), tr=[...enl.querySelectorAll('button')].find(b=>b.textContent.includes('Traceroute'));
    if(md&&tr){ md.className=tr.className; tr.after(md); her.remove(); }
  }
  if(est){ est.open=false; est.classList.add('rakBox'); $('#devpanel-rak .devPanelBody')?.appendChild(est); }
  // Lo que abren «Ver por regiones» y «Analizar enlace»: seguía en la pestaña Mapa, que ya no se enseña.
  for(const q of ['#alcancePanel']){ const p=$(q); p.style.padding='14px 0'; panel.appendChild(p); }
  $('#tab-equipos').prepend($('#map'));
  $('#eqMap')?.remove(); $('.eqLeyenda')?.remove();
  document.querySelector('nav.tabs button[data-tab="mapa"]')?.remove();
})();

// Temperatura de la caja del repetidor (Home Assistant, opcional en el gateway).
window.cajaInfo=null;
async function pintarCaja(){
  let j=null;
  try{ j=window.cajaTemp ? await window.cajaTemp() : null; }catch(e){}
  const m=$('#rl-caja-m'); if(!m) return;
  const antes=JSON.stringify(window.cajaInfo);
  if(!j||!j.ok||j.temp==null||isNaN(+j.temp)){ m.hidden=true; window.cajaInfo=null; }
  else{
    window.cajaInfo=j; m.hidden=false;
    const t=+j.temp, usbOff=j.usb==='off';
    $('#rl-caja').textContent=t.toFixed(1).replace('.',',')+' °C'+(usbOff?' · USB cortado':'');
    $('#rl-caja').className='v '+(t>=45?'bad':(usbOff||t>=40)?'mid':'ok');
  }
  if(antes!==JSON.stringify(window.cajaInfo)) pintarEqMap();
}
setTimeout(pintarCaja,1500); setInterval(pintarCaja,60000);
// Web app: el service worker solo muestra «sin conexión» si el panel no responde (no guarda datos).
if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1')){
  navigator.serviceWorker.register('/sw.js').catch(()=>{});
}

// «Lo he apagado» / «lo he encendido»: el relay deja de buscar o vuelve a buscar ese WIO.
WIOS.forEach(i=>{
  const b=$('#btn-w'+i+'-pausa'); if(!b) return;
  b.onclick=async()=>{
    b.disabled=true;
    try{ await window.wioPausa(i,b.dataset.on==='1'); }
    catch(e){ const l=$('#w'+i+'-log'); if(l) l.textContent='No se pudo cambiar: '+e.message; }
    finally{ setTimeout(()=>{ b.disabled=false; },2000); }
  };
});

// (1.21) Hoja arrastrable en el teléfono, ayuda corta y Red y notas plegada.
(function(){
  // 1. Hojas del teléfono (Panel y Chat): barra para arrastrar, se quedan en varias alturas.
  //    La mínima deja casi todo el mapa a la vista; pulsar la barra va rotando entre alturas.
  const hoja=(wrap,alturas,i0,soloTitulo)=>{
    if(!wrap) return null;
    const asa=document.createElement('div'); asa.className='sheetAsa'; asa.title='Arrastra o pulsa: más mapa o más panel';
    asa.setAttribute('role','button'); asa.tabIndex=0; asa.setAttribute('aria-label','Subir o bajar el panel para ver más mapa');
    wrap.prepend(asa);
    let i=i0;
    const fija=v=>{ wrap.style.setProperty('height',v,'important'); wrap.style.setProperty('max-height',v,'important'); };
    const suelta=()=>{ wrap.style.removeProperty('height'); wrap.style.removeProperty('max-height'); wrap.classList.remove('hoja-min'); };
    const poner=k=>{ if(innerWidth>860||TUMBADO.matches) return suelta(); i=Math.max(0,Math.min(alturas.length-1,k)); fija((alturas[i]*100)+'%'); if(soloTitulo) wrap.classList.toggle('hoja-min',i===0); setTimeout(()=>{ if(typeof map!=='undefined') map.invalidateSize(); },300); };
    let y0=null, hIni=0;
    asa.addEventListener('pointerdown',e=>{ if(innerWidth>860) return; y0=e.clientY; hIni=wrap.getBoundingClientRect().height; asa.setPointerCapture(e.pointerId); wrap.style.transition='none'; });
    asa.addEventListener('pointermove',e=>{ if(y0==null) return; const H=wrap.parentElement.getBoundingClientRect().height; fija(Math.max(H*alturas[0],Math.min(H*alturas[alturas.length-1],hIni+(y0-e.clientY)))+'px'); });
    asa.addEventListener('pointerup',e=>{
      if(y0==null) return;
      const H=wrap.parentElement.getBoundingClientRect().height, fr=wrap.getBoundingClientRect().height/H, movido=Math.abs(e.clientY-y0)>6;
      wrap.style.transition=''; y0=null;
      if(!movido) return poner((i+1)%alturas.length);
      let mejor=0; alturas.forEach((a,k)=>{ if(Math.abs(a-fr)<Math.abs(alturas[mejor]-fr)) mejor=k; }); poner(mejor);
    });
    asa.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); poner((i+1)%alturas.length); } });
    // Al girar el teléfono, la altura puesta de pie no vale tumbado; al volver, se recupera.
    let tocada=false; asa.addEventListener('pointerdown',()=>{ tocada=true; });
    for(const q of [TUMBADO,matchMedia('(max-width:860px)')]) q.addEventListener('change',()=>{ if(tocada||wrap.style.height) poner(i); });
    return {poner,get i(){return i;}};
  };
  const hojaPanel=hoja($('#tab-equipos .devWrap'),[.13,.28,.62,.86],2);
  const hojaChat=hoja($('#tab-chat .chatcard'),[.16,.56,.8],1,true);
  // «Ampliar» (pantalla completa del chat) manda sobre la altura de la hoja.
  if(hojaChat) $('#btn-chat-full').addEventListener('click',()=>{
    const c=$('#card-chat');
    if(c.classList.contains('chat-full')){ c.style.removeProperty('height'); c.style.removeProperty('max-height'); } else hojaChat.poner(hojaChat.i);
  });
  // En la pestaña Mapa el panel baja solo al mínimo (mapa a pantalla completa); en las otras vuelve a su altura.
  if(hojaPanel){
    let previa=2;
    document.addEventListener('click',e=>{
      const t=e.target.closest('.devTab'); if(!t||innerWidth>860) return;
      if(t.dataset.dev==='mapa'){ if(hojaPanel.i>0) previa=hojaPanel.i; hojaPanel.poner(0); }
      else if(hojaPanel.i===0) hojaPanel.poner(previa);
    });
  }
  // 2. «¿Qué significa cada dato?»: una línea por dato con su resumen; el detalle al pulsar
  document.querySelectorAll('#devpanel-rak .rakAyuda dl').forEach(dl=>{
    const caja=document.createElement('div'); caja.className='ayudaCorta';
    dl.querySelectorAll('dt').forEach(dt=>{
      const dd=dt.nextElementSibling, d=document.createElement('details'), s=document.createElement('summary'), p=document.createElement('p');
      const txt=dd.textContent.trim(), corte=txt.search(/[.;](\s|$)/);
      const res=document.createElement('span'); res.className='ayudaRes';
      res.textContent=corte>0&&corte<110?txt.slice(0,corte+1):txt.slice(0,100)+'…';
      s.append(dt.textContent,res); p.textContent=txt; d.append(s,p); caja.append(d);
    });
    dl.replaceWith(caja);
  });
  // 3. Red y notas: cada apartado plegado
  document.querySelectorAll('.redContent .card').forEach(c=>{
    const head=c.querySelector(':scope > .cardhead'); if(!head) return;
    const cuerpo=document.createElement('div'); cuerpo.className='redCuerpo';
    while(head.nextSibling) cuerpo.appendChild(head.nextSibling);
    c.appendChild(cuerpo); head.classList.add('redPliega'); head.tabIndex=0; head.setAttribute('role','button');
    const abrir=on=>{ cuerpo.hidden=!on; head.classList.toggle('abierto',on); head.setAttribute('aria-expanded',on); };
    abrir(false);
    head.addEventListener('click',()=>abrir(cuerpo.hidden));
    head.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); abrir(cuerpo.hidden); } });
  });
})();

let avisoRak=null;
// «Actualizado hace X · N contactos» bajo «Actualizar vecinos» (ámbar si pasa de un día).
function pintarVecEstado(){
  const el=$('#vecEstado'); if(!el) return;
  let ts=0; const vistos=new Set();
  for(const i of WIOS){ const d=loadNeighbors(i); if(d&&d.ts>ts) ts=d.ts; for(const c of ((d&&d.contacts)||[])) vistos.add(c.pubkey); }
  if(!ts){ el.textContent='Aún no se han escaneado los vecinos.'; el.style.color='var(--warn)'; return; }
  el.textContent='Actualizado '+humanAgo(ts)+' · '+vistos.size+' contactos';
  el.style.color=(Date.now()-ts>86400000)?'var(--warn)':'';
}
function pintarEqMap(){
  pintarVecEstado();
  if(typeof map==='undefined' || !$('#map').offsetParent) return;
  map.invalidateSize();
  // Al pasar del Panel al Chat cambia la columna que tapa: lo que estabas mirando sigue a la vista.
  if(!$('#tab-chat.on .chat-full')){ const h=huecoMapa(), c=(h.i-h.d)/2, dx=(map._corrido??c)-c; map._corrido=c; if(dx) map.panBy([dx,0],{animate:false}); }
  const est=window.rakEstado, sinRak=!est||est.vieja;
  const usbOff=!!(window.cajaInfo&&window.cajaInfo.usb==='off');
  if(avisoRak){ map.removeLayer(avisoRak); avisoRak=null; }
  if(usbOff && !sinRak){
    avisoRak=L.marker(REPEATER_POS,{icon:mapPin('repetidor',38,'#2e2717','#f2b23a'),zIndexOffset:9000,interactive:false}).addTo(map)
      .bindTooltip(esc(REP_NOMBRE)+' · caja sin corriente'+(window.cajaInfo.temp?' · caja '+(+window.cajaInfo.temp).toFixed(1).replace('.',',')+' °C':''),
        {permanent:true,direction:'right',className:'eqTag eqAviso',offset:[18,0]});
  }
  if(sinRak){
    avisoRak=L.marker(REPEATER_POS,{icon:mapPin('repetidor',38,'#2e2717','#f2b23a'),zIndexOffset:9000,interactive:false}).addTo(map)
      .bindTooltip(esc(REP_NOMBRE)+' · sin señal del repetidor'+(est&&est.at?' · '+esc(humanAgo(est.at*1000)):'')+(usbOff?' · USB cortado':''),
        {permanent:true,direction:'right',className:'eqTag eqAviso',offset:[18,0]});
  }
  if(!map._centradoPanel){
    // Encuadre inicial: tu zona (repetidor, WIO, vecinos a menos de 30 km).
    const pts=[REPEATER_POS];
    for(const m of Object.values(wMarkers)) if(m) pts.push(m.getLatLng());
    layerNeighbors.eachLayer(m=>{ if(m.getLatLng && distKm(REPEATER_POS,[m.getLatLng().lat,m.getLatLng().lng])<=30) pts.push(m.getLatLng()); });
    map.fitBounds(L.latLngBounds(pts).pad(.12),{...margenes(),maxZoom:13});
    map._centradoPanel=true;
  }
}
window.addEventListener('resize',()=>{ if(typeof map!=='undefined') map.invalidateSize(); });
// Un teléfono grande tumbado pasa de 860 px y recibía la versión de ordenador encogida al 60 %: letra de 8 px. Se le da el
// ancho de un teléfono y el navegador lo ajusta. Se mira la pantalla y no la ventana: el teclado también deja una ventana baja.
function anchoTumbado(){
  const v=document.querySelector('meta[name=viewport]'), [corto,largo]=[screen.width,screen.height].sort((a,b)=>a-b);
  const si=matchMedia('(pointer:coarse)').matches&&corto<=500&&largo>860&&/^landscape/.test((screen.orientation||{}).type||'');
  const c=v.content.replace(/width=[^,]+/,si?'width=860':'width=device-width').replace(/,initial-scale=1/,'')+(si?'':',initial-scale=1');
  if(v.content!==c) v.content=c;
}
anchoTumbado(); window.addEventListener('resize',anchoTumbado);
// Si la pastilla de arriba no cabe entre los paneles laterales (pantalla
// estrecha o zoom del navegador al 125 %), los paneles bajan debajo de ella.
function colocarPaneles(){
  const h=document.querySelector('header'); if(!h) return;
  // Escala: a 1550 px útiles o más, tamaño normal; por debajo, todo (pastilla,
  // panel izquierdo, estado, leyenda) se reduce hasta un 60 % para que la pastilla
  // quepa ENTRE los dos paneles y a su misma altura.
  const esc=innerWidth<=860?1:Math.max(.6,Math.min(1,innerWidth/1550));
  document.documentElement.style.setProperty('--esc',esc.toFixed(3));
  document.body.classList.remove('pastilla-choca');
  if(innerWidth<=860) return;
  const a=h.getBoundingClientRect(), choca=el=>{ if(!el||!el.offsetParent) return false; const b=el.getBoundingClientRect(); return !(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top); };
  if(choca($('#tab-equipos .devWrap'))||choca($('#tab-equipos .equiposWrap .grid'))) document.body.classList.add('pastilla-choca');
}
window.addEventListener('resize',colocarPaneles);
window.addEventListener('load',()=>setTimeout(colocarPaneles,400));
setTimeout(colocarPaneles,1500);
// Fin de la pantalla de carga: ya cargó todo, se colocó el diseño y el mapa tiene su tamaño.
function listoCarga(){ document.documentElement.classList.remove('cargando'); setTimeout(()=>{ document.getElementById('splash')?.remove(); },600); }
// Se quita al estar el documento listo, NO en «load»: load espera a los mosaicos del mapa (internet) y con mala cobertura tapaba el panel varios segundos.
function pantallaLista(){ setTimeout(()=>{ try{ colocarPaneles(); if(typeof map!=='undefined') map.invalidateSize(); pintarEqMap(); }catch(e){} listoCarga(); },700); }
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',pantallaLista); else pantallaLista();
setTimeout(listoCarga,3500);   // por si algo tarda: nunca se queda tapado
window.addEventListener('load',()=>{ setTimeout(pintarEqMap,300); setTimeout(()=>{ if(typeof map!=='undefined') map.invalidateSize(); },1500); });
setInterval(pintarEqMap,60000);

// Chat: pulsar un mensaje sitúa en el mapa al nodo que lo envió.
$('#chatBox').addEventListener('scroll',actualizarAlFinal,{passive:true});
// Captura: se adelanta a los otros clics de la burbuja (mapa, elegir privado).
$('#chatBox').addEventListener('click',e=>{
  const rt=e.target.closest('.ruta');
  if(rt){ e.stopPropagation(); rutaMensaje(rt.closest('.msg')); return; }
  const re=e.target.closest('.reenviar');
  if(re){ e.stopPropagation(); enviarMensaje(re.closest('.msg').querySelector('.body').textContent); return; }
  const dt=e.target.closest('.dato[title]');   // en el móvil no hay ratón que enseñe el título: se dice al tocar
  if(dt){
    e.stopPropagation();
    const m=dt.closest('.msg'), ya=m.querySelector('.datoQue'), t=dt.textContent+': '+dt.title+'.', otra=ya?.textContent!==t;
    $('#chatBox .datoQue')?.remove();
    if(otra){ dt.closest('.meta').insertAdjacentHTML('afterend','<div class="datoQue" role="status">'+esc(t)+'</div>'); m.scrollIntoView({block:'nearest'}); }
    return;
  }
  const bt=e.target.closest('.resp'); if(!bt) return;
  e.stopPropagation();
  const m=bt.closest('.msg'); const quien=m.dataset.quien||m.querySelector('.who b')?.textContent||'';
  if(m.dataset.kind==='priv'){ $('#chatInput').focus(); return; }
  const inp=$('#chatInput'), tag='@['+quien+'] ';
  if(!inp.value.startsWith(tag)) inp.value=(tag+inp.value).slice(0,160);
  inp.dispatchEvent(new Event('input'));
  if(!inp.disabled){ inp.focus(); inp.setSelectionRange(inp.value.length,inp.value.length); }
  else chatAviso('Mención preparada para '+quien+'. Se podrá enviar cuando un WIO conteste.');
},true);
$('#chatAlFinal').addEventListener('click',()=>{ const b=$('#chatBox'); b.scrollTo({top:b.scrollHeight,behavior:'smooth'}); });
$('#chatBox').addEventListener('click',e=>{
  const b=e.target.closest('.msg.in'); if(!b) return;
  const nombre=(b.querySelector('.who b')?.textContent||'').trim(); if(!nombre) return;
  const c=nodosUnidos(WIOS).find(x=>x.name===nombre&&(x.lat||x.lon));
  if(!c){ chatAviso(nombre+' no anuncia su posición: no se puede situar en el mapa.'); return; }
  const z=Math.max(map.getZoom(),12), ancho=window.innerWidth>860;
  const off=ancho?[Math.min(720,window.innerWidth-32)/2,0]:TUMBADO.matches?[Math.round(window.innerWidth*.28),0]:[0,Math.round(window.innerHeight*.33)];
  map.flyTo(map.unproject(map.project([c.lat,c.lon],z).add(off),z),z,{duration:.8});
  const saltos=c.hops==null?'sin ruta fija':c.hops===0?'directo':c.hops+(c.hops===1?' salto':' saltos');
  L.popup({className:'popChat',autoPan:false}).setLatLng([c.lat,c.lon])
    .setContent('<b>'+esc(nombre)+'</b><br>'+saltos+' · '+distKm(REPEATER_POS,[c.lat,c.lon]).toFixed(1).replace('.',',')+' km de tu repetidor').openOn(map);
});
$('#chatBox').addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ')&&e.target.closest('.who b')){ e.preventDefault(); e.target.click(); } });
$('#chatSend').onclick=()=>enviarMensaje($('#chatInput').value.trim());
async function enviarMensaje(txt){
  const n=activeChatNode(), k=convActual();
  if(!n||!txt||enviando) return;
  const sobra=sobraEnChat(txt);
  if(sobra) return chatAviso('No cabe por radio: sobran '+sobra+(sobra===1?' letra':' letras')+'. Las tildes cuentan doble y un emoji, como cuatro.');
  enviando=true; refreshChatUI();
  try{
    if(chatBusca) buscarEnChat(false);
    const meta=new Date().toLocaleTimeString('es-ES')+' · enviado por '+(n.info?n.info.name:'nodo');
    if(convSel){
      const c=contactoSel(), a=convSel, pk=c.pubkey.slice(0,12), ack=await n.sendTxtMsg(pk,txt);
      chatAdd('out',null,txt,meta+' · a '+c.name,true,null,'priv',null,{pk,a,...(ack?{ack}:{})});
    }else{
      const canal=canalSel;
      await n.sendChannelMsg(+canal,txt);
      chatAdd('out',null,txt,meta,true,null,'chan'+canal);
    }
    // Solo se vacía si sigue siendo lo que se envió: mientras tanto has podido escribir más o cambiar de conversación.
    if(convActual()===k){ if($('#chatInput').value.trim()===txt) ponerBorrador(''); }
    else if((borradores.get(k)||'').trim()===txt) borradores.delete(k);
  }catch(e){
    chatAdd('sys',null,/timeout|no contesta/i.test(e.message)?'El WIO no ha confirmado el envío: puede que haya salido. Espera un momento antes de repetirlo.':'No se pudo enviar: '+e.message,'',false);
  }finally{ enviando=false; refreshChatUI(); $('#chatInput').focus(); }
}
$('#chatInput').onkeydown=e=>{ if(e.key==='Enter') $('#chatSend').click(); };


// wioExportKey vive en meshcore-ble-gateway.js (se carga después).
// Barra de estado del enlace: antes solo se veia entrando en cada tarjeta.
// Ademas avisa si el puente se cae del todo (no solo si falla un comando
// suelto) y recuerda exportar la clave si nunca se hizo o hace >30 dias.
let statusBarLastRelay=null, hayRelay=true, puenteIdo=null;
const BATERIA_BAJA=35;  // % (LiPo 1S: por debajo de ~3,6 V queda poco)
let rakResumen='', rakResumenColor='', rakVivo=false;
async function updateStatusBar(){
  const relayEl=$('#status-relay'), rakEl=$('#status-rak');
  if(!relayEl || typeof getGatewaySnapshot!=='function') return;
  try{
    const s=await getGatewaySnapshot();
    if(s.relay){
      relayEl.textContent=(s.puentes||[]).map(p=>p.nombre+(p.wios.length?' con '+p.wios.map(i=>window.wioApodo?window.wioApodo(i):'WIO'+i).join(' y '):'')).join(' · ')||'activo';
      relayEl.title='Puentes Bluetooth en línea y qué WIO lleva cada uno';
      relayEl.style.color='var(--acc)';
    }else{
      const u=puenteIdo=s.ultimo_puente;
      relayEl.textContent=!u?'Ninguno: ni la Raspberry ni el PC están buscando los WIO':u.nombre?'Ninguno: '+u.nombre+' se fue '+humanAgo(u.hasta*1000):'Ninguno desde que arrancó la Raspberry, '+humanAgo(u.hasta*1000);
      relayEl.style.color='var(--err)';
      if(statusBarLastRelay===true) chatAdd('sys',null,'No queda ningún puente Bluetooth: hasta que vuelva no entra ni sale nada.','',false);
    }
    statusBarLastRelay=s.relay;
    const wioDe=i=>(s.wios||[]).find(w=>w&&w.idx===i)||{};  // con un solo companion ya no van en orden
    const W=Object.fromEntries(WIOS.map(i=>[i,wioDe(i)]));
    // Un companion que el relay no tiene configurado no se enseña (ni pestaña,
    // ni fila de estado, ni opciones): con uno solo, el panel no muestra errores falsos.
    if(s.relay) document.body.classList.toggle('sin-w2', !(s.wios||[]).some(w=>w&&w.idx===2));
    aplicarDispositivos(s.devices||{});
    // Resumen de un WIO: conectado / no responde (motivo del relay) / visto hace X,
    // mas la bateria del ultimo estado guardado si esta baja.
    const resumenWio=(w,idx)=>{
      const st=loadNodeState(idx)||{};
      const bateria = st.batt!=null && st.batt<BATERIA_BAJA ? 'batería '+st.batt+' %' : '';
      let txt, color;
      if(!s.relay) return {txt:'sin puente',color:'var(--warn)',bateria,motivo:SIN_PUENTE};
      if(w.connected){ txt='conectado'; color='var(--acc)'; }
      else if(w.last_failure){ txt=/apagado o fuera/.test(motivoWio(w.last_failure))?'apagado o lejos':'no responde'; color='var(--warn)'; }
      else { txt = w.last_push_at ? 'visto '+humanAgo(w.last_push_at*1000) : 'desconectado'; color='var(--dim)'; }
      if(bateria){ txt+=' · '+bateria; if(!w.connected) color='var(--warn)'; }
      return {txt, color, bateria, motivo:motivoWio(w.last_failure)};
    };
    const R=Object.fromEntries(WIOS.map(i=>[i,resumenWio(W[i],i)]));
    WIOS.forEach(i=>{ const w=W[i], rr=R[i]; if(w.pausado){ rr.txt='en pausa'; rr.color='var(--dim)'; rr.motivo='Marcado como apagado: el relay no lo busca'; } });
    WIOS.forEach(i=>{ const el=$('#status-w'+i); if(el){ el.textContent=R[i].txt; el.style.color=R[i].color; el.title=R[i].motivo; } });
    WIOS.forEach(i=>{
      const w=W[i];
      document.getElementById('devpanel-w'+i)?.classList.toggle('pausado',!!w.pausado);
      document.getElementById('devtabdot-w'+i)?.classList.toggle('pausa',!!w.pausado);
    });
    // El repetidor solo se mide por LoRa (no tiene Bluetooth): su estado sale del historico.
    rakEl.textContent = rakResumen || 'sin medidas aún';
    rakEl.style.color = rakResumenColor || 'var(--dim2)';

    // Mismo dato, reflejado en el punto de estado de cada pestana de Equipos.
    const marcaTab=(idx,online,ultimo,extra)=>{
      const dot=$('#devtabdot-'+idx), sub=$('#devtabsub-'+idx);
      if(!dot) return;
      dot.classList.toggle('on', !!online);
      if(sub && sub.dataset.base===undefined) sub.dataset.base=sub.textContent;
      if(sub) sub.textContent = (online ? sub.dataset.base+' · conectado'
        : (ultimo ? sub.dataset.base+' · visto '+humanAgo(ultimo*1000) : sub.dataset.base))
        + (extra ? ' · '+extra : '');
    };
    // Verde solo si además contesta (ready); con enlace pero sin respuesta, ámbar.
    const vivo=w=>w.connected && w.ready!==false;
    WIOS.forEach(i=>{
      const w=W[i], rr=R[i];
      marcaTab('w'+i, vivo(w), w.last_push_at, vivo(w) ? rr.bateria : (w.connected ? 'enlazado, no contesta' : (rr.motivo ? 'no responde' : rr.bateria)));
      $('#devtabdot-w'+i)?.classList.toggle('warn', w.connected && !vivo(w));
      pintarSinWio(i,w,s.relay);
    });
    marcaTab('rak', rakVivo, null);
    $('#devtabdot-rak')?.classList.toggle('warn', !rakVivo && !!rakResumen);

  }catch(e){ relayEl.textContent='sin conexión con la Raspberry'; relayEl.style.color='var(--err)';
    WIOS.forEach(i=>{ const el=$('#status-w'+i); if(el){ el.textContent='no se sabe'; el.style.color='var(--dim)'; el.title='La Raspberry no contesta'; } });
  }
}
// La Raspberry no contesta: se dice en todas las pestañas, porque lo que se ve es lo último guardado. Un fallo suelto no cuenta.
let ultimaRed=Date.now();
function pintarSinRed(){
  const el=$('#sinRed');
  if(!window.panelSinRed){ ultimaRed=Date.now(); el.hidden=true; return; }
  if(!el.hidden||Date.now()-ultimaRed<10000) return;
  const d=new Date(ultimaRed), hora=d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
  el.hidden=false;
  el.textContent='Sin conexión con la Raspberry desde las '+hora+(d.toDateString()===new Date().toDateString()?'':' del '+d.toLocaleDateString('es-ES',{day:'numeric',month:'long'}));
}
// Con el WIO apagado la ficha se quedaba en blanco: qué hacer y qué se puede mirar mientras tanto.
function pintarSinWio(i,w,relay){
  const c=$('#devpanel-w'+i+' .devPanelBody'); if(!c) return;
  let d=c.querySelector('.sinWio'); if(!d){ d=document.createElement('div'); d.className='sinWio'; c.append(d); }
  const n=((loadNeighbors(i)||{}).contacts||[]).length;
  const h=w.connected||w.pausado?'':'<p>'+(relay?'Se busca solo: enciéndelo cerca del puente Bluetooth y aparece aquí sin tocar nada.'
      :'Los WIO vuelven solos en cuanto arranque un puente, en la Raspberry o en un PC. '+QUE_MIRAR_PUENTE)+'</p><p>Lo que ya oyó sigue guardado:</p>'+
    (n?'<button type="button" data-tab-ir="nodos">Ver sus '+n+' nodos</button>':'')+'<button type="button" data-tab-ir="chat">Leer los mensajes</button>';
  if(d._h!==h){ d.innerHTML=h; d._h=h; }
}
document.addEventListener('click',e=>{ const b=e.target.closest('[data-tab-ir]'); if(b) showTab(b.dataset.tabIr); });
updateStatusBar();
window.addEventListener('load',updateStatusBar);

async function pintarRakVivo(){
  if(typeof rakHistory!=='function') return;
  try{
    // 48 h a 15 min son ~200 muestras: con eso sale la tendencia y la minigrafica.
    const h=await rakHistory(220);
    const todas=(h.samples||[]).filter(x=>x.bat_mv);
    const s=todas.slice(-1)[0];
    if(!s){
      $('#rl-note').textContent=h.last_error ? 'Sin medidas: '+h.last_error : 'Aún no hay medidas del repetidor.';
      return;
    }
    const horas=s.uptime/3600, duty=s.uptime>=3600 ? s.duty_cycle : null; // recien reiniciado: duty sin sentido
    // Li-ion de 1 celda: ~3,3 V vacia, ~4,2 V llena (orientativo).
    const v=s.bat_mv/1000, pctBat=Math.round(Math.max(0,Math.min(100,(v-3.3)/0.9*100)));
    const hace24=todas.reduce((a,x)=>Math.abs(x.at-(s.at-86400))<Math.abs(a.at-(s.at-86400))?x:a,todas[0]);
    const dV=(Math.abs(hace24.at-(s.at-86400))<3*3600) ? v-hace24.bat_mv/1000 : null;
    const tend = dV==null ? '' : Math.abs(dV)<0.02 ? ' <span class="tend">como ayer</span>'
               : ' <span class="tend '+(dV>0?'sube':'baja')+'">'+(dV>0?'▲':'▼')+' '+Math.abs(dV).toFixed(2).replace('.',',')+' V</span>';
    $('#rl-bat').innerHTML=v.toFixed(2).replace('.',',')+' V <span class="pctBat">'+pctBat+' %</span>'+tend;
    $('#rl-bat').className='v '+(s.bat_mv<BAT_REP.baja?'bad':s.bat_mv<BAT_REP.justa?'mid':'ok');
    pintarSparkRak(todas.filter(x=>x.at>=s.at-48*3600), s.at);
    $('#rl-uptime').textContent= horas>48 ? (horas/24).toFixed(1).replace('.',',')+' días' : horas.toFixed(1).replace('.',',')+' h';
    $('#rl-duty').textContent= duty==null ? '—' : duty.toFixed(2).replace('.',',')+' %';
    $('#rl-duty').className='v '+(duty==null?'':(duty>10?'bad':duty>5?'mid':'ok'));
    $('#rl-noise').textContent=s.noise_floor+' dBm';
    $('#rl-pkts').textContent=s.nb_recv.toLocaleString('es-ES')+' / '+s.nb_sent.toLocaleString('es-ES');
    $('#rl-when').textContent=humanAgo(s.at*1000);
    const vieja = Date.now()/1000 - s.at > 3600;
    const antes = window.rakEstado && window.rakEstado.vieja;
    window.rakEstado = {vieja, at:s.at, noise:s.noise_floor};
    if(antes!==vieja && typeof pintarEqMap==='function') pintarEqMap();
    $('#rl-when').className='v '+(vieja?'mid':'');
    // Con la medida vieja los valores se atenuan: un 90 % en verde de hace
    // tres dias parecia el estado de ahora.
    $('#rak-live').classList.toggle('viejo',vieja);
    // El punto de la cabecera decia gris con el lateral en verde: los dos
    // siguen ahora a la misma medida por LoRa.
    $('#dot-rak')?.classList.toggle('on',!vieja);
    $('#dot-rak')?.classList.toggle('warn',vieja);
    $('#rl-note').textContent = vieja
      ? 'Sin medidas nuevas desde '+humanAgo(s.at*1000).replace(/^hace /,'hace ')+': '+motivoSinMedidas(h.last_error)
      : 'Medido por radio desde la Raspberry cada '+Math.round((h.every_seconds||900)/60)+' min. Límite legal del duty cycle: 10 %.';
    $('#rl-note').classList.toggle('avisoViejo',vieja);
    rakResumen=(s.bat_mv/1000).toFixed(2).replace('.',',')+' V · '+humanAgo(s.at*1000);
    rakResumenColor = vieja ? 'var(--warn)' : 'var(--acc)';
    rakVivo = !vieja;
    updateStatusBar();
  }catch(e){ $('#rl-note').textContent='No se pudo leer el histórico: '+e.message; }
}
// Bleak (Bluetooth del PC) da el fallo en inglés y con la dirección del aparato: se dice claro.
// Visto el 26/12/2026: el PC pasó de la wifi al cable y estuvo horas fuera sin que se notara.
const QUE_MIRAR_PUENTE='Si lo lleva un PC, mira que esté encendido y en la misma red: si ha pasado de wifi a cable tiene otra IP y la Raspberry no lo deja entrar hasta que se la permitas.';
const SIN_PUENTE='no hay ningún puente Bluetooth en línea (el que habla con los WIO: la Raspberry o un PC)';
function motivoWio(m){
  m=String(m||'');
  return /was not found/i.test(m)&&!/6e4000/i.test(m) ? 'apagado o fuera de alcance' : m;
}
// El gateway explica el fallo en texto tecnico y sin tildes: se traduce.
function motivoSinMedidas(err){
  err=String(err||'');
  if(/ningun WIO conectado/i.test(err)) return 'no hay ningún WIO encendido por el que preguntar al repetidor. Enciende uno y la Raspberry vuelve a medir sola.';
  if(/sin respuesta del repetidor/i.test(err)) return 'el repetidor no contesta por radio (¿fuera de alcance o apagado?).';
  if(/relay/i.test(err)) return SIN_PUENTE+'.';
  return err ? 'último error: '+err : 'no hay ningún WIO encendido por el que preguntar al repetidor.';
}
function pintarSparkRak(ms,ultimaAt){
  const wrap=$('#rak-spark-wrap'), el=$('#rak-spark');
  if(!wrap || ms.length<1){ if(wrap) wrap.hidden=true; return; }
  wrap.hidden=false;
  // Eje de 48 h completo (acaba en ahora, o en la última medida si es vieja):
  // los huecos sin datos se ven como franjas ámbar en vez de una línea cortada.
  const vieja=ultimaAt && Date.now()/1000-ultimaAt>3600;
  const t1=vieja?ultimaAt:Date.now()/1000, HUECO=3600;
  // Si el repetidor lleva medido menos de 48 h, el eje cubre solo lo medido (no una franja vacía fingiendo 48 h).
  const ventana=Math.max(2,Math.min(48,Math.ceil((t1-ms[0].at)/3600)+1)), t0=t1-ventana*3600;
  const W=Math.max(220,el.clientWidth||320), H=78, PX=8, TOP=8, BAJO=H-20;
  const vs=ms.map(x=>x.bat_mv/1000);
  let lo=Math.min(...vs), hi=Math.max(...vs);
  const span=Math.max(hi-lo,.1), mid=(hi+lo)/2; lo=mid-span/2; hi=mid+span/2;   // sin exagerar variaciones de centésimas
  const X=at=>PX+(W-2*PX)*((at-t0)/(t1-t0)), Y=v=>BAJO-(BAJO-TOP)*((v-lo)/(hi-lo));
  const huecos=[]; let ant=t0;
  ms.forEach(x=>{ if(x.at-ant>HUECO) huecos.push([ant,x.at]); ant=x.at; });
  if(t1-ant>HUECO) huecos.push([ant,t1]);
  // Hueco sin medidas: franja rayada tenue con una etiqueta que dice cuánto dura.
  let g='<defs><pattern id="rkHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#f2b23a" stroke-opacity=".30" stroke-width="1.4"/></pattern></defs>';
  huecos.forEach(([a,b])=>{
    const x0=X(Math.max(a,t0)), x1=X(Math.min(b,t1)), w=Math.max(1,x1-x0), horas=Math.round((Math.min(b,t1)-Math.max(a,t0))/3600);
    g+='<rect x="'+x0.toFixed(1)+'" y="'+TOP+'" width="'+w.toFixed(1)+'" height="'+(BAJO-TOP)+'" fill="url(#rkHatch)" stroke="#f2b23a" stroke-opacity=".28" stroke-dasharray="3 3"/>';
    const txt=w>96?'sin medir · '+horas+' h':(w>40?horas+' h':'');
    if(txt){
      const tw=txt.length*6.4+14, cx=(x0+x1)/2, cy=(TOP+BAJO)/2;
      g+='<rect x="'+(cx-tw/2).toFixed(1)+'" y="'+(cy-9).toFixed(1)+'" width="'+tw.toFixed(1)+'" height="18" fill="#11161a" stroke="#f2b23a" stroke-opacity=".55"/>'
       + '<text x="'+cx.toFixed(1)+'" y="'+(cy+3.6).toFixed(1)+'" text-anchor="middle" font-size="12" font-weight="500" fill="#f2b23a">'+txt+'</text>';
    }
  });
  let d='', prev=null;
  ms.forEach((x,i)=>{ d+=((!prev||x.at-prev.at>HUECO)?'M':'L')+X(x.at).toFixed(1)+','+Y(vs[i]).toFixed(1); prev=x; });
  g+='<path d="'+d+'" fill="none" stroke="#3fd67a" stroke-width="1.6" stroke-linejoin="round"/>';
  ms.forEach((x,i)=>{ g+='<circle cx="'+X(x.at).toFixed(1)+'" cy="'+Y(vs[i]).toFixed(1)+'" r="'+(i===ms.length-1?3.2:1.5)+'" fill="#3fd67a"/>'; });
  g+='<text x="'+PX+'" y="'+(H-4)+'" font-size="12" fill="#a9b4ae">hace '+ventana+' h</text>'
   + '<text x="'+(W-PX)+'" y="'+(H-4)+'" font-size="12" fill="#a9b4ae" text-anchor="end">'+(vieja?'última medida':'ahora')+'</text>'
   + '<text x="'+(W/2)+'" y="'+(H-4)+'" font-size="12" fill="#a9b4ae" text-anchor="middle">hace '+Math.round(ventana/2)+' h</text>';
  g+='<line id="rkCruz" y1="'+TOP+'" y2="'+BAJO+'" stroke="#dfe5e2" stroke-opacity=".55" stroke-dasharray="2 3" visibility="hidden"/><circle id="rkPunto" r="4.5" fill="#11161a" stroke="#dfe5e2" stroke-width="2" visibility="hidden"/>';
  el.setAttribute('viewBox','0 0 '+W+' '+H); el.setAttribute('preserveAspectRatio','xMidYMid meet');
  el.innerHTML=g;
  const ultV=vs[vs.length-1], pct=Math.round(Math.max(0,Math.min(100,(ultV-3.3)/0.9*100)));
  $('#rak-spark-rango').textContent='entre '+Math.min(...vs).toFixed(2).replace('.',',')+' y '+Math.max(...vs).toFixed(2).replace('.',',')+'\u00a0V';
  $('#rak-spark-wrap .rakSparkHead span').innerHTML='Batería <b>'+ultV.toFixed(2).replace('.',',')+' V · '+pct+' %</b> · '+(vieja?'hasta la última medida':'últimas '+ventana+' h'+(ventana<48?' (desde que empezó a medir)':''));
  // Al pasar el ratón (o tocar) enseña el valor de la medida más cercana y a qué hora fue.
  const tip=$('#rak-tip'), cruz=$('#rkCruz'), punto=$('#rkPunto');
  const fuera=()=>{ tip.hidden=true; cruz.setAttribute('visibility','hidden'); punto.setAttribute('visibility','hidden'); };
  const mover=ev=>{
    const r=el.getBoundingClientRect(), sc=W/r.width, px=((ev.touches?ev.touches[0].clientX:ev.clientX)-r.left)*sc;
    let k=0, dm=1e9; ms.forEach((x,i)=>{ const dd=Math.abs(X(x.at)-px); if(dd<dm){ dm=dd; k=i; } });
    const x=ms[k], cx=X(x.at), cy=Y(vs[k]);
    cruz.setAttribute('x1',cx); cruz.setAttribute('x2',cx); cruz.setAttribute('visibility','visible');
    punto.setAttribute('cx',cx); punto.setAttribute('cy',cy); punto.setAttribute('visibility','visible');
    const f=new Date(x.at*1000), hace=Math.round((Date.now()/1000-x.at)/3600);
    tip.innerHTML='<b>'+vs[k].toFixed(2).replace('.',',')+' V</b> · '+Math.round(Math.max(0,Math.min(100,(vs[k]-3.3)/0.9*100)))+' %<br>'+
      f.toLocaleDateString('es-ES',{weekday:'short',day:'numeric'})+' '+f.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})+(hace>=1?' · hace '+hace+' h':' · ahora');
    tip.hidden=false;
    const w=tip.offsetWidth, lado=(cx/sc)+w+14>r.width;
    tip.style.left=Math.max(0,Math.min(r.width-w,(cx/sc)-(lado?w+8:-8)))+'px';
  };
  el.onmousemove=mover; el.onmouseleave=fuera; el.ontouchstart=mover; el.ontouchmove=mover; el.ontouchend=()=>setTimeout(fuera,1800);
}
window.addEventListener('load',pintarRakVivo);
setInterval(pintarRakVivo,5*60*1000);
setInterval(updateStatusBar,10000);

function connectedNodes(){
  return WIOS.map(i=>wNodes[i]).filter(n=>n&&n.device&&n.device.gatt.connected&&n._hydrated);
}
// Refleja en la nota qué nodos están escuchando de verdad
function updateListening(){
  const ns=connectedNodes();
  const note=$('#chatNote'); note.classList.toggle('mal',!ns.length);
  if(!ns.length){
    const mudo=WIOS.find(i=>wNodes[i]&&wNodes[i].device&&wNodes[i].device.gatt.connected);
    note.textContent = window.panelSinRed
      ? 'La Raspberry no contesta: mira que esté encendida y en la red. A tus WIO no les pasa nada.'
      : !hayRelay
      ? 'No se puede enviar: '+(puenteIdo&&puenteIdo.nombre?'el puente ('+puenteIdo.nombre+') se desconectó '+humanAgo(puenteIdo.hasta*1000)+'. ¿Está dormido o apagado?':SIN_PUENTE+'.')+' Lo que oigan los WIO mientras tanto se lee cuando vuelva.'
      : mudo
      ? 'WIO'+mudo+' está enlazado pero no contesta. Apágalo y enciéndelo; si tienes la app MeshCore del móvil conectada a él, ciérrala.'
      : 'Ningún WIO contesta ahora mismo. Se sigue buscando solo; si está encendido y no vuelve en unos minutos, apágalo y enciéndelo.';
    return;
  }
  const nom=n=>n&&n.info?n.info.name:'nodo', sale=activeChatNode();
  note.textContent='Escuchando en '+ns.map(nom).join(' y ')+(sale?' · envías por '+nom(sale):'');
}
setInterval(updateListening,3000);

// Botones que antes llevaban onclick en el HTML: la CSP no deja código inline.
document.querySelectorAll('[data-wio-clave]').forEach(b=>b.addEventListener('click',()=>wioExportKey(+b.dataset.wioClave)));
document.querySelectorAll('[data-recargar]').forEach(b=>b.addEventListener('click',()=>location.reload()));

// ============ Dispositivos (hasta 4): lista guardada en la Raspberry ============
function aplicarDispositivos(devs){
  const igual=JSON.stringify(devs)===JSON.stringify(DEVS);
  for(const k of Object.keys(DEVS)) delete DEVS[k];
  Object.assign(DEVS,devs);
  if(igual && aplicarDispositivos._ya) return;
  aplicarDispositivos._ya=true;
  for(const n of [3,4]) document.body.classList.toggle('sin-w'+n,!activo(n));
  const abierta=/^w([34])$/.exec($('.devTab.on')?.dataset.dev||''); if(abierta&&!activo(+abierta[1])) $('.devTab[data-dev="rak"]').click();
  for(const i of WIOS){
    const d=DEVS[i];
    if(d&&d.name){
      CFG.wios[i].nombre=d.name;
      $$('.cfg-wio'+i).forEach(e=>e.textContent=d.name);
      const t=$('.devTab[data-dev="w'+i+'"] .devTabName'); if(t) t.textContent=d.name;
    }
  }
  MIOS.length=0; MIOS.push(String(REP_NOMBRE).toLowerCase(), ...WIOS.map(i=>String(CFG.wios[i].nombre).toLowerCase()));
  for(const id of ['rak-status-via','neighbors-via-select','rak-remote-via'])
    $$('#'+id+' option').forEach(o=>{ const v=+o.value; if(v>2) o.hidden=!activo(v); });
  pintarDispositivos();
}
function pintarDispositivos(){
  const caja=$('#disp-lista'); if(!caja) return;
  const libres=WIOS.filter(i=>!activo(i));
  caja.innerHTML=WIOS.filter(activo).map(i=>{
    const quitar=i>2?'<button data-quitar="'+i+'">Quitar</button>':'';
    return '<div class="gfilak"><div><div class="t">'+esc(CFG.wios[i].nombre)+'</div><div class="d">Hueco '+i+(DEVS[i]&&DEVS[i].address?' · '+esc(DEVS[i].address):'')+'</div></div>'+quitar+'</div>';
  }).join('');
  caja.querySelectorAll('[data-quitar]').forEach(b=>b.onclick=async()=>{
    const i=+b.dataset.quitar;
    if(!confirm('¿Quitar '+CFG.wios[i].nombre+' del panel? El dispositivo no se toca; solo deja de buscarse.')) return;
    try{ await window.dispositivoQuitar(i); location.reload(); }catch(e){ avisoMapa('No se pudo quitar: '+e.message,'var(--warn)'); }
  });
  const f=$('#disp-form'); if(f) f.hidden=!libres.length;
  const sel=$('#disp-hueco'); if(sel) sel.innerHTML=libres.map(i=>'<option value="'+i+'">Hueco '+i+'</option>').join('');
  const lleno=$('#disp-lleno'); if(lleno) lleno.hidden=!!libres.length;
}
$('#disp-anadir')?.addEventListener('click',async()=>{
  const nombre=$('#disp-nombre').value.trim(), dir=$('#disp-dir').value.trim(), est=$('#disp-estado');
  if(!nombre){ est.textContent='Escribe el nombre Bluetooth del dispositivo (el que sale en la app, p. ej. MeshCore-Amigo).'; return; }
  est.textContent='Guardando…';
  try{
    await window.dispositivoAnadir(+$('#disp-hueco').value,nombre,dir);
    est.textContent='Añadido. Se busca en unos segundos; enciéndelo y suelta la app del móvil.';
    $('#disp-nombre').value=''; $('#disp-dir').value='';
    setTimeout(()=>location.reload(),1200);
  }catch(e){ est.textContent='No se pudo añadir: '+e.message; }
});
aplicarDispositivos({});   // huecos 3 y 4 ocultos hasta que la Raspberry diga cuáles hay

rehacerChat();   // lo guardado en este navegador, mientras contesta la Raspberry

// Lo que escribías cuando caducó la sesión (ver sesionCaducada).
try{
  const b=JSON.parse(sessionStorage.getItem('meshcore-borrador')); sessionStorage.removeItem('meshcore-borrador');
  if(b&&b[3]){ elegirConv(b[0],b[1],b[2]); ponerBorrador(b[3]); }
}catch(e){}
