<p align="center">
  <img src="web/logo.svg" width="96" alt="Panel MeshCore">
</p>

<h1 align="center">Panel MeshCore</h1>

<p align="center">
  Panel web autoalojado para tu propio equipo <a href="https://meshcore.co.uk">MeshCore</a> LoRa:
  un repetidor y uno o dos companion, desde cualquier navegador (móvil incluido), sin Web Bluetooth.
</p>

<p align="center">
  <img alt="Licencia MIT" src="https://img.shields.io/badge/licencia-MIT-3fd67a">
  <img alt="Raspberry Pi" src="https://img.shields.io/badge/Raspberry%20Pi-gateway-c51a4a">
  <img alt="Python" src="https://img.shields.io/badge/python-3.11%2B-3776ab">
  <img alt="EU868" src="https://img.shields.io/badge/LoRa-EU868-0f151f">
  <a href="https://github.com/odegaard12/Panel-Meshcore/actions/workflows/tests.yml"><img alt="Pruebas" src="https://github.com/odegaard12/Panel-Meshcore/actions/workflows/tests.yml/badge.svg"></a>
</p>

<p align="center"><b><a href="https://odegaard12.github.io/Panel-Meshcore/">Ver cómo funciona</a> · <a href="https://odegaard12.github.io/Panel-Meshcore/demo/">Probar la demostración</a></b><br>La demostración es el panel entero con una red y unos mensajes inventados: no se conecta a nada.</p>

<p align="center"><img src="web/img/panel.webp" alt="Pestaña Panel" width="860"></p>

## Qué hace

| | |
|---|---|
| **Panel** | El mapa con tu repetidor, tus companion y los vecinos por saltos, y encima el estado: batería con tendencia, duty cycle, ruido, paquetes y (opcional) la temperatura de la caja. La Raspberry mide el repetidor por radio cada 15 min aunque nadie tenga el panel abierto. Un WIO apagado se marca «en pausa» y el relay deja de buscarlo |
| **Gestión remota** | Login y comandos CLI al repetidor por LoRa, con política de seguridad (bloquea lo destructivo, pide confirmación en lo arriesgado, no deja salirse de la banda legal) y comprobación de legalidad ERC/REC 70-03 |
| **Chat** | Canales y privados, con historial, separadores por día y pantalla completa. Se abre donde lo dejaste («N mensajes nuevos»); puedes responder con mención, buscar en todo el historial y borrar una conversación, un canal o todo. Dos contactos con el mismo nombre no se mezclan, y el contador va en lo que de verdad cabe por radio |
| **Mapa** (dentro del Panel) | Capas, vecinos por radio, comprobación de enlace con el terreno que hay en medio y la altura de antena que haría falta, traceroute, alcance por regiones y exportación a CSV |
| **Zonas y contactos** | Filtra los vecinos del mapa por región (las 17 comunidades y Portugal; cajas aproximadas por la posición que anuncia cada nodo), cuenta cuántos hay en cada una y avisa si la agenda del WIO (350 contactos) está llena. «Liberar contactos lejanos…» quita los repetidores a más de 200 km para hacer sitio |
| **Nodos** | Todo lo que oyen tus companion, quepa o no en su agenda, con buscador y filtros, y los que aparecen por primera vez esta semana marcados. Al tocar uno se abre su ficha: cómo te llega (días, ruta y señal), apodo, nota, favorito, ocultar, escribirle, verlo en el mapa, comprobar el enlace o administrarlo si tienes su contraseña |
| **Analítica** | Cuatro secciones: **Resumen** (cifras comparadas con el periodo anterior y avisos), **Señal** (SNR, RSSI, por qué repetidores te entra la red y señal por hora del día), **Tráfico** (mapa de calor de 7 días, actividad, inundación/directo/duplicados, vecinos) y **Repetidor** (batería y si la placa solar repone lo que gasta, emisión, ocupación del aire y ruido de fondo con sus picos) |
| **Gestión** | Lo que cambia cosas, aparte del Panel (que solo mira): sesión de administración del repetidor con consola y comprobación de legalidad, acciones de cada WIO (pausa, posición, copia de clave), tu sesión y la terminal, y tus datos (copia de seguridad, chat, CSV, preferencias) |
| **Terminal** | Terminal web opcional de la Raspberry, tras el mismo login |

<table>
  <tr>
    <td><img src="web/img/nodos.webp" alt="Nodos"></td>
    <td><img src="web/img/analitica.webp" alt="Analítica"></td>
    <td><img src="web/img/chat.webp" alt="Chat"></td>
  </tr>
  <tr align="center"><td>Nodos</td><td>Analítica</td><td>Chat</td></tr>
</table>

<p align="center"><img src="web/img/gestion.webp" alt="Página Gestión" width="860"></p>

<sub>Capturas con la configuración y los datos de ejemplo.</sub>

## Cómo funciona

```
navegador ──HTTPS──> nginx (TLS + login) ──> gateway 127.0.0.1:8780 (Raspberry)
                                                   ▲ token (y TLS si viene de otro equipo)
                 puente Bluetooth (la Raspberry, un PC o los dos) ──BLE──> companion 1 / 2
                                                                       │ LoRa
                                                                 tu repetidor
```

- El **navegador no usa Bluetooth**: todo pasa por el gateway de la Raspberry.
- El **puente** (relay) corre en la propia Raspberry, en un PC con Bluetooth o en los dos a la vez.
  Cada companion lo lleva el puente que lo alcance; si ese se va, lo coge el otro.
- El **repetidor** se gestiona por LoRa a través de un companion: no necesita Bluetooth.

Versión actual: **1.65.0** · cambios en [`CHANGELOG.md`](CHANGELOG.md).

## Requisitos

- **Raspberry Pi** con Debian o Raspberry Pi OS (probado en una Pi 4B con Debian 13).
- **Bluetooth cerca de los companion**: el de la propia Raspberry o el de un PC con Windows
  (en otro Linux o en macOS, a mano: ver paso 4).
- **1 o 2 companion MeshCore** con firmware *companion BLE* (PIN por defecto `123456`).
- **Un repetidor MeshCore**: se gestiona por LoRa a través de un companion, sin Bluetooth.
- **Python 3.11+** en la Pi (y en el PC, si lo usas de puente). **Node** solo para pasar los tests.

El preset de radio y las regiones del mapa vienen preparados para España y Portugal;
se cambian en `config.js`.

## Instalación

**1. Raspberry Pi: gateway y token**

```bash
git clone https://github.com/odegaard12/Panel-Meshcore.git panel-meshcore
cd panel-meshcore
./bridge/install-pi.sh
```

**2. Panel, terminal, TLS y nginx**

```bash
PANEL_PASS='tu-contraseña' ./deploy/install.sh
```

**3. Tu configuración**

Edita `~/meshcore-panel/www/config.js` (lo crea el instalador a partir de
[`config.example.js`](config.example.js)): nombre y posición de tu repetidor, nombres de tus
companion, infraestructura de referencia de tu zona y tus notas.
Si quieres que el panel te avise cuando un WIO no tiene los ajustes de tu red, añade `esperado` a ese WIO
(potencia, frecuencia, ancho, SF y CR; ver el ejemplo). El reloj se pone en hora solo al conectar, y los
ajustes se cambian desde Gestión sin tocar la app del fabricante.
El panel detecta la placa (Seeed, RAK, Heltec, LilyGo…) y su potencia máxima. Con `antena: { dbi, perdidas }`
o desde el propio panel calcula la potencia radiada y no deja pasar del límite legal de la UE
(27 dBm ERP en 869,4–869,65 MHz). Sirve cualquier placa con firmware MeshCore Companion BLE.

**4. El puente Bluetooth**

*En la propia Raspberry* (si tiene los companion a su alcance, no hace falta ningún PC).
La primera orden solo mide con qué señal los oye (si los lleva un PC, se los pide un minuto y se los devuelve);
la segunda instala el puente:

```bash
bash bridge/instalar-puente-pi.sh --medir
MESHCORE_WIO1_NAME='nombre-BLE-del-companion-1' MESHCORE_WIO2_NAME='-' \
  bash bridge/instalar-puente-pi.sh        # --quitar para deshacerlo
```

Se empareja sola con el PIN (`MESHCORE_BLE_PIN` si no es `123456`). Un companion admite una sola
conexión: suelta antes la app del móvil.

*En un PC con Windows*, además o en su lugar. Copia el token de la Pi al PC:

```bash
scp usuario@<IP-de-tu-Pi>:~/.meshcore-ble-token ~/.meshcore-ble-token
```

En Windows, desde `bridge/`:

```powershell
.\install-windows.ps1                 # entorno del relay
$env:MESHCORE_GATEWAY_WS = 'wss://<IP-de-tu-Pi>/api/ble/relay'
$env:MESHCORE_GATEWAY_FINGERPRINT = '<huella SHA-256 del certificado de la Pi>'
$env:MESHCORE_WIO1_NAME  = 'nombre-BLE-del-companion-1'
$env:MESHCORE_WIO2_NAME  = 'nombre-BLE-del-companion-2'   # '-' si solo tienes uno
.\instalar-vigilante.ps1              # tarea que lo mantiene vivo
```

En otro Linux o en macOS, a mano (o con tu propio servicio systemd/launchd):

```bash
cd bridge && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
MESHCORE_BLE_TOKEN="$(cat ~/.meshcore-ble-token)" \
MESHCORE_GATEWAY_WS='wss://<IP-de-tu-Pi>/api/ble/relay' \
MESHCORE_GATEWAY_FINGERPRINT='<huella SHA-256 del certificado de la Pi>' \
MESHCORE_WIO1_NAME='nombre-BLE-del-companion-1' \
MESHCORE_WIO2_NAME='nombre-BLE-del-companion-2' \
MESHCORE_RELAY_ID='portatil' \
.venv/bin/python meshcore_ble_relay.py
```

Cada puente necesita un nombre distinto (`MESHCORE_RELAY_ID`; de fábrica, «PC» en Windows y el nombre
del equipo en Linux): el que entra con un nombre repetido sustituye al anterior.

**5. Comprobar**

```bash
curl -s http://127.0.0.1:8780/healthz    # en la Pi: "relay": true y "version"
```

Abre `https://<IP-de-tu-Pi>/` e inicia sesión.

Avisos al móvil (opcional): pon en el servicio del gateway
`MESHCORE_NTFY_URL=https://tu-ntfy/tu-tema` (y `MESHCORE_NTFY_TOKEN` si hace falta)
y te llegará un aviso si la batería del repetidor baja de 3,8 V o si deja de
haber datos durante 3 h. En Gestión → Datos puedes activar también el de mensajes privados y menciones
(dice quién escribe, no lo que pone).

**El relay de un PC entra cifrado y solo desde tu PC.** El gateway escucha solo en la
propia Pi (`MESHCORE_BIND=127.0.0.1`) y el relay llega por nginx con TLS
(`wss://<IP-de-tu-Pi>/api/ble/relay`), comprobando la huella del certificado
autofirmado. Saca la huella en la Pi con
`openssl x509 -in /etc/nginx/meshcore-tls/cert.pem -noout -fingerprint -sha256`.
nginx solo deja pasar la IP de tu PC (`MESHCORE_RELAY_IP=<IP-de-tu-PC>` al
ejecutar `deploy/install.sh` o `deploy/apply-nginx.sh`). **Si cambias de PC**,
vuelve a aplicar nginx con la IP nueva (varias separadas por comas); lo que no
le digas se queda como estaba. Fija esa IP
en el router (reserva DHCP) para que no cambie.

Si publicas el panel por un túnel de Cloudflare, añade `MESHCORE_PROXY_IP=<IP-desde-la-que-llega-cloudflared>`
al aplicar nginx: así el freno a intentos y «Últimas entradas» ven la IP real de cada visitante.

Temperatura de la caja (opcional, con Home Assistant): `MESHCORE_HA_URL`,
`MESHCORE_HA_TOKEN`, `MESHCORE_HA_CAJA=sensor.tu_sensor` y, si el repetidor se
alimenta por un enchufe inteligente, `MESHCORE_HA_USB=switch.tu_enchufe`.

**Como app en el móvil.** Abre el panel en el navegador y elige «Añadir a la pantalla de inicio»: queda con su icono y sin barra del navegador. En iPhone funciona con el certificado autofirmado del instalador; en Android, Chrome solo ofrece el acceso directo completo con un certificado de confianza (por ejemplo, desde una VPN como Tailscale o con Let's Encrypt). La app no guarda datos del panel: si no hay conexión muestra un aviso con «Reintentar».

Para no recibir el aviso de «sin datos» (si no tienes un puente siempre encendido):
`MESHCORE_ALERT_STALE_HOURS=0`. El de batería baja sigue activo.

Detalle del montaje, seguridad y diagnóstico: [`deploy/DESPLIEGUE.md`](deploy/DESPLIEGUE.md).

## Problemas comunes

- **El relay no conecta**: en el PC, `Get-NetTCPConnection -RemotePort 8780`. Si sale en
  `CLOSE_WAIT` o hay dos conexiones, tienes dos relays en ese PC: deja solo uno.
- **La Raspberry no alcanza al companion**: `journalctl -u meshcore-ble-relay -n 30`. Si dice «no encontrado»
  con el companion encendido, está lejos o lo tiene cogido la app del móvil.
- **`Insufficient Authentication`**: el companion no está emparejado con PIN. Emparéjalo
  desde el sistema (PIN `123456` si no lo cambiaste).
- **Apps empaquetadas (MSIX, p. ej. Python de la Microsoft Store)**: escriben AppData en una
  copia virtual que el Programador de tareas no ve. Define `MESHCORE_RELAY_DIR` con una ruta
  real antes de `instalar-vigilante.ps1`.
- **El histórico no avanza**: ningún companion está conectado al gateway; mira `healthz`.

- **«Conecta pero no da el servicio de MeshCore»** (en el log del relay, `Characteristic 6e400003… was not found`): Windows guarda los servicios viejos del companion o este está a medio arrancar. Apágalo y enciéndelo; si sigue, quítalo de Configuración → Bluetooth y vuelve a emparejarlo con su PIN.
- **«No empareja con el PIN»**: igual, quítalo del Bluetooth de Windows y vuelve a emparejarlo.
- **El Panel marca el repetidor «sin señal»**: lleva más de una hora sin medirse; casi siempre es que no hay ningún companion conectado por el que preguntarle.

## Privacidad

El panel no lleva publicidad, estadísticas de visitas ni rastreadores. Qué guarda y dónde (también en Gestión → Datos):

| Dónde | Qué | Hasta cuándo |
|---|---|---|
| Cookie `meshcore_session` | tu sesión, firmada | 7 días o al cerrar sesión |
| Tu navegador | copia del chat, contactos, posiciones y preferencias | al cerrar sesión |
| Raspberry | 2000 mensajes de canales y 1000 privados | siempre o el plazo que elijas (1, 3, 6 o 12 meses); se borran por conversación o todos |
| Raspberry | nodos que se oyen por radio, con su nombre, posición y cuándo (hasta 1000 fuera de la agenda) | hasta que los borres; los que sigan en la agenda de un WIO se vuelven a leer al conectarlo |
| Raspberry | registro de radio: hora, señal y ruta de los últimos 30 000 a 60 000 paquetes, sin el texto | se renueva solo |
| Raspberry | los 50 últimos intentos de entrada, con usuario e IP | se renueva solo |
| Raspberry | registros de nginx y del sistema: IP y hora de cada petición | lo que marquen `logrotate` y `journald` |

Fuera de tu red salen solo estas peticiones: las teselas del mapa, que pide tu navegador a Esri, OpenStreetMap u
OpenTopoMap (ven tu IP y la zona que miras; OpenStreetMap, además, la dirección del panel, que exige para servirlas),
y las alturas del terreno, que pide la Raspberry a Open-Meteo al analizar un enlace. Si configuras avisos, también tu
servidor de ntfy.

**Datos de otras personas.** Los mensajes, nombres y posiciones que se oyen por radio son de alguien. En casa y para ti
es un uso doméstico, fuera del RGPD (art. 2.2.c). Si lo usa una asociación, das acceso a más gente o publicas esos datos,
pasas a ser responsable de su tratamiento: hay que informar, tener una base legal y atender a quien pida que lo borres.
La cookie es técnica e imprescindible, así que no necesita consentimiento (LSSI, art. 22.2). Esto es orientación, no
asesoramiento legal.

Tu `config.js` no se sube nunca (está en `.gitignore`): ahí van tus coordenadas, direcciones y
nombres. Antes de proponer cambios, pasa `python tools/check_privado.py`, que falla si encuentra
IP privadas, coordenadas precisas o enlaces de invitación en el repo.

## Pruebas

```bash
PYTHON=bridge/.venv/bin/python bash tools/run-tests.sh      # lógica, gateway, relay, estructura de la página
```

Pruebas de navegador: abren el panel con datos **inventados** (`tools/e2e`), pulsan todos los botones
—también con nombres y mensajes que intentan inyectar código—, comprueban cada pantalla y sección, que no
se desborde en móvil, «reducir movimiento» y la accesibilidad (axe-core). Corren solas en la CI.

```bash
pip install playwright && python -m playwright install chromium
npm ci --prefix tools/e2e
python tools/e2e/test_e2e.py            # E2E_CANAL=msedge para usar Edge en Windows
python tools/e2e/test_zonas.py           # zonas y filtro «Solo …» del mapa
python tools/e2e/test_letras.py          # nada se corta en el móvil con letras más anchas
python tools/e2e/test_chat_raro.py       # mensajes difíciles: enormes, emojis, HTML inyectado, saltos de línea
bridge/.venv/Scripts/python.exe bridge/test_relay_prioridad.py   # (Windows) el relay se sube a prioridad alta
python tools/e2e/servidor_ejemplo.py    # el panel con datos de ejemplo en http://127.0.0.1:8111
python tools/e2e/capturas.py            # regenera las fotos de este README y de la portada (web/img)
```

## Licencia

MIT. El panel se probó con el preset estrecho de la península (869,618 MHz · 62,5 kHz · SF7 · CR6),
pero vale para cualquier preset EU868.
