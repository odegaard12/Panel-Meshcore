// Service worker mínimo: no guarda nada del panel (está tras login) ni toca la API,
// los WebSocket ni los mapas. Solo, si el panel no responde (sin red, Pi apagada o
// un túnel que contesta 5xx por ella),
// enseña una página clara en vez del error del navegador.
const PAGINA = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>Sin conexión</title><style>
:root{--cielo:#cbd8d1;--suelo:#11161a;--letra:#11161a;--corte:#a3271b}@media (prefers-color-scheme:dark){:root{--cielo:#20302a;--suelo:#0b0f12;--letra:#eef3f0;--corte:#ff9d8f}}
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:flex;flex-direction:column;background:var(--cielo);color:var(--letra);font:18px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{padding:clamp(28px,9vh,96px) clamp(20px,5vw,72px) 28px}h1{margin:0;font-size:clamp(36px,5vw,72px);line-height:1.02;letter-spacing:-.035em;font-weight:720;text-wrap:balance}p{max-width:38ch;margin:20px 0 26px}
button{font:inherit;font-weight:650;height:54px;padding:0 28px;border:0;background:#3fd67a;color:#0b1510;cursor:pointer}button:hover{background:#63e495}:focus-visible{outline:3px solid #2f8df0;outline-offset:3px}
svg{flex:1 0 190px;height:0;width:100%;display:block}path{vector-effect:non-scaling-stroke}</style>
<main><h1>El panel no contesta</h1><p>Mira que la Raspberry esté encendida y que este equipo tenga red (la de casa, tu VPN o internet, según por dónde entres). En cuanto responda, esta página vuelve sola.</p><button onclick="location.reload()">Reintentar</button></main>
<svg viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path fill="none" stroke="var(--corte)" stroke-width="3" d="M40 300L590 175"/><path fill="var(--suelo)" d="M0 340L130 348L250 344L350 318L425 262L470 300L540 304L590 250L620 150L640 130L665 30L700 170L745 215L785 205L820 250L860 232L905 275L1000 290V401H0Z"/></svg>
<script>setInterval(()=>fetch('/',{cache:'no-store',redirect:'manual'}).then(r=>r.status<500&&location.reload()).catch(()=>{}),8000)</script></html>`;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.mode !== 'navigate' || new URL(r.url).origin !== self.location.origin) return;
  const propia = () => new Response(PAGINA, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  e.respondWith(fetch(r).then(x => x.status >= 500 ? propia() : x, propia));
});
