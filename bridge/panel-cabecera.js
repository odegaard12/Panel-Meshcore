/* Antes de pintar nada: se oculta la interfaz y se calcula la escala, para que no se vea cómo se recolocan los menús */
(function(){var d=document.documentElement;d.classList.add('cargando');
d.style.setProperty('--esc',(innerWidth<=860?1:Math.max(.6,Math.min(1,innerWidth/1550))).toFixed(3));
/* Si falta un fichero o el panel no arranca, se dice: antes se quedaba en «Cargando» para siempre. */
var falta='';
addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='SCRIPT'&&!falta)falta=t.src.split('/').pop().split('?')[0];},true);
addEventListener('load',function(){setTimeout(function(){
var s=document.getElementById('splash');if(!s||!d.classList.contains('cargando'))return;
s.className='falla';s.setAttribute('role','alert');
s.querySelector('.spT').textContent='El panel no ha podido arrancar'+(falta?': no llega el fichero '+falta:'')+'. Recarga la página. Si sigue igual, entra por la dirección de tu red de casa: puede que algo lo bloquee por el camino.';
var b=document.createElement('button');b.type='button';b.textContent='Recargar';b.onclick=function(){location.reload();};s.firstElementChild.appendChild(b);
},falta?0:6000);});})();
