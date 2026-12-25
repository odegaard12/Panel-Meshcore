// Alturas reales (m) de la línea Madrid, Bola del Mundo, Segovia: 47 + 21,7 km. Copernicus DEM vía Open-Meteo.
const COTAS=[666,671,661,664,664,674,671,667,677,648,640,647,649,641,638,644,646,657,621,620,625,611,596,598,600,606,605,602,596,600,598,605,606,604,617,620,622,614,606,608,624,638,643,629,648,651,658,651,642,626,660,660,674,686,699,701,713,724,745,763,743,742,830,887,887,863,860,884,861,876,904,923,976,1011,1019,1023,1061,1140,1171,1162,1140,1063,1040,1015,999,963,945,929,922,918,922,931,946,956,947,945,917,920,934,947,960,976,999,998,1000,1019,1031,1074,1128,1190,1270,1378,1493,1571,1567,1624,1770,2025,2171,2070,2096,2121,2164,2242,2191,2026,1880,1818,1728,1634,1622,1571,1494,1476,1453,1415,1415,1464,1501,1437,1362,1317,1275,1261,1277,1301,1293,1305,1306,1354,1359,1373,1437,1407,1346,1272,1244,1220,1200,1185,1170,1142,1123,1118,1111,1106,1106,1100,1096,1099,1084,1074,1062,1056,1051,1044,1023,1009,1002,1000,1004];
const N=COTAS.length-1, KM=68.7, MASTIL=12, CIMA=123, $=q=>document.querySelector(q), quieto=matchMedia('(prefers-reduced-motion:reduce)').matches;
const X=i=>i/N*1000, Y=m=>1000-(m-380)/(2242-380)*860, coma=(v,d=1)=>v.toFixed(d).replace('.',','), espera=ms=>new Promise(r=>setTimeout(r,ms));

// El monte: es el mismo dibujo en la portada y en el cierre.
const monte='M-300 1002 L-300 '+Y(COTAS[0])+' '+COTAS.map((m,i)=>'L'+X(i).toFixed(1)+' '+Y(m).toFixed(1)).join(' ')+' L1300 '+Y(COTAS[N])+' L1300 1002Z';
$('#tierra').setAttribute('d',monte); $('#tierra2').setAttribute('d',monte);

// Primer punto del terreno que corta la recta entre dos antenas, contando la curvatura de la Tierra; null si hay paso.
function tapa(a,b){
  const paso=a<b?1:-1, ha=COTAS[a]+MASTIL, hb=COTAS[b]+MASTIL, km=KM/N;
  for(let i=a+paso;i!==b;i+=paso){
    const d1=Math.abs(i-a)*km, d2=Math.abs(b-i)*km;
    if(COTAS[i]+d1*d2/(12.75*1.33)>ha+(hb-ha)*d1/(d1+d2)) return i;
  }
  return null;
}
// Lo que ocupa en el aire un texto con el ajuste de la red: SF7, 62,5 kHz, CR 4/6 (segundos por salto).
function enElAire(texto,saltos){
  const bytes=6+16*Math.ceil((5+new TextEncoder().encode(texto).length)/16)+saltos, sim=128/62500;
  return (20.25+8+Math.max(Math.ceil((8*bytes-28+44)/28)*6,0))*sim;
}

let rep=CIMA, turno=0;
const pon=(q,i)=>{ const e=$(q); e.style.left=X(i)/10+'%'; e.style.top=Y(COTAS[i])/10+'%'; };
const altura=i=>COTAS[i]+MASTIL, asta=()=>34/$('.linea').clientHeight*1000;   // lo que mide la antena dibujada
function onda(q,a,b){
  const c=tapa(a,b), t=c===null?1:(c-a)/(b-a), y=altura(a)+(altura(b)-altura(a))*t, s=asta();
  $(q).setAttribute('d','M'+X(a)+' '+(Y(altura(a))-s)+' L'+X(a+(b-a)*t)+' '+(Y(y)-s));
  $(q).classList.toggle('tapada',c!==null);
  return c;
}
function coloca(i){
  rep=Math.abs(i-CIMA)<=2?CIMA:i; turno++;
  $('#pulso').hidden=true; $('#llega').hidden=true;
  pon('#rep',rep);
  const c1=onda('#onda1',0,rep), c2=onda('#onda2',rep,N), km=v=>Math.round(v*KM/N);
  const sitio=rep===CIMA?'Desde la Bola del Mundo':'En el km '+km(rep)+', a '+COTAS[rep].toLocaleString('es-ES',{useGrouping:'always'})+' m,';
  $('#sitio').setAttribute('aria-valuetext','kilómetro '+km(rep)+', a '+COTAS[rep]+' metros');
  return c1===null&&c2===null?sitio+(rep===CIMA?' se ven Madrid y Segovia. Mueve el repetidor y prueba en otro sitio.':' se ven las dos ciudades. Prueba a enviar.')
    :sitio+(c1!==null&&c2!==null?' no se ve ni Madrid ni Segovia.':c1!==null?' no se ve Madrid: tapa el terreno del km '+km(c1)+'.':' se ve Madrid, pero la sierra tapa Segovia en el km '+km(c2)+'.');
}
async function vuela(a,b,hasta,seg,mio){
  const p=$('#pulso'), t0=performance.now(), dura=seg*1000*2.2, t1=hasta===null?1:(hasta-a)/(b-a); // al doble de lento, para verlo
  p.hidden=false;
  for(;;){
    if(mio!==turno) return false;
    const t=Math.min((performance.now()-t0)/dura,1)*t1;
    p.style.left=X(a+(b-a)*t)/10+'%'; p.style.top='calc('+Y(altura(a)+(altura(b)-altura(a))*t)/10+'% - 34px)';
    if(t>=t1) return hasta===null;
    await new Promise(requestAnimationFrame);
  }
}
async function envia(){
  coloca(rep);
  const mio=turno, texto=$('#texto').value.trim(), di=t=>{ $('#dicho').textContent=t; };
  if(!texto){ di('Escribe algo antes de enviarlo.'); $('#texto').focus(); return; }
  const s1=enElAire(texto,0), s2=enElAire(texto,1), c1=tapa(0,rep), c2=tapa(rep,N);
  if(!quieto){
    di('Saliendo de Madrid…');
    if(await vuela(0,rep,c1,s1,mio)){ di('El repetidor lo ha oído y lo repite.'); await espera(260); if(mio===turno) await vuela(rep,N,c2,s2,mio); }
    if(mio!==turno) return;
  }
  $('#pulso').hidden=true;
  if(c1!==null) return di('Se ha quedado en el km '+Math.round(c1*KM/N)+': hay un monte en medio y el repetidor no lo ha oído. Ponlo más arriba.');
  if(c2!==null) return di('El repetidor lo ha oído, pero la sierra tapa Segovia. Hace falta un sitio que vea las dos ciudades.');
  $('#llega').textContent=texto; $('#llega').hidden=false;
  di('Entregado en Segovia, a 69 km. Ha ocupado la radio '+coma(s1+s2)+' segundos, sin tocar internet.');
}
pon('#madrid',0); pon('#segovia',N); coloca(CIMA);
addEventListener('resize',()=>{ onda('#onda1',0,rep); onda('#onda2',rep,N); });
$('#sitio').oninput=e=>{ $('#dicho').textContent=coloca(+e.target.value); };
$('#manda').onsubmit=e=>{ e.preventDefault(); envia(); };
// El dibujo también se arrastra: mueve el mismo mando.
const arrastra=e=>{ const r=$('.linea').getBoundingClientRect(), m=$('#sitio'); m.value=Math.round((e.clientX-r.left)/r.width*N); m.dispatchEvent(new Event('input')); };
$('#sierra').onpointerdown=e=>{ e.currentTarget.setPointerCapture(e.pointerId); arrastra(e); };
$('#sierra').onpointermove=e=>{ if(e.currentTarget.hasPointerCapture(e.pointerId)) arrastra(e); };

// Pantallas del panel
const FOTOS={
  panel:['Mapa oscuro con los nodos de la red y, a la izquierda, el estado del repetidor','El mapa con todo lo que oye tu red y, al lado, la batería, el ruido y el tiempo de emisión del repetidor.'],
  chat:['Conversación privada con el acuse de entrega de un mensaje','Canales y privados, con la señal y los saltos de cada mensaje, buscador, avisos y exportación.'],
  nodos:['Lista de nodos con filtros y buscador','Todo lo que oyen tus nodos. Filtra por personas, repetidores o salas y ordena por cercanía o por lo último visto.'],
  analitica:['Gráficas de señal y de tráfico por horas','Cada paquete medido: qué calidad de señal tienes, a qué horas hay tráfico y si la batería del repetidor aguanta.'],
  gestion:['Ajustes de los dos nodos y del repetidor','Aquí se cambian las cosas: nombre, radio y agenda de tus nodos, y el repetidor por radio, con freno para lo peligroso.'],
};
const lengüetas=[...document.querySelectorAll('.pestanas button')];
function elige(b,foco){
  const k=b.dataset.foto, img=$('#foto img');
  for(const x of lengüetas){ x.setAttribute('aria-selected',x===b); x.tabIndex=x===b?0:-1; }
  $('#foto source').srcset='img/m-'+k+'.webp'; img.src='img/'+k+'.webp'; [img.alt,$('#foto figcaption').textContent]=FOTOS[k];
  $('#foto').setAttribute('aria-labelledby',b.id); if(foco) b.focus();
  if(!quieto) img.animate([{opacity:.25,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.2,.7,.2,1)'});
}
lengüetas.forEach((b,i)=>{
  b.onclick=()=>elige(b);
  b.onkeydown=e=>{ const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key]; if(d){ e.preventDefault(); elige(lengüetas[(i+d+lengüetas.length)%lengüetas.length],true); } };
});

// Entrada de cada parte al llegar a ella. Sin guion o con movimiento reducido, todo está puesto desde el principio.
if(!quieto&&'IntersectionObserver' in window){
  const ve=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('ya'); ve.unobserve(e.target); } }),{rootMargin:'0px 0px -8% 0px'});
  document.querySelectorAll('.dice>*,.viaje>div>*,.pestanas button,figure,.par>*,.dos>h2,.dos>div>*,.piezas li,.fin b,.fin span').forEach(e=>{
    e.style.setProperty('--d',[...e.parentNode.children].indexOf(e)*70+'ms'); e.classList.add('sube'); ve.observe(e);
  });
  setTimeout(envia,1100);
}
