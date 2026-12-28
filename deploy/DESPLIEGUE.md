# Despliegue en Raspberry Pi

Probado en una Raspberry Pi 4B con Debian 13 (trixie), headless. Puede compartir la Pi con
otros servicios. El gateway no usa Bluetooth: recibe a los puentes,
que pueden ser la propia Pi (`bridge/instalar-puente-pi.sh`), un PC o los dos.

## Servicios y puertos

| Servicio | Puerto | Función |
|---|---|---|
| `nginx` | **443** | TLS + login del panel (auth_request contra el gateway). Única vía al panel |
| `nginx` | **7443** | TLS + el mismo login delante de la terminal web |
| `meshcore-panel` | 8765 (solo `127.0.0.1`) | `http.server` que entrega `www/`. Detrás de nginx |
| `meshcore-ble-gateway` | 8780 (`MESHCORE_BIND`) | API, histórico, registro de radio y login. Exige `X-MeshCore-Token`. Solo escucha en la Pi: el relay entra por nginx con `wss://` |
| `meshcore-terminal` | 7681 (solo `127.0.0.1`) | `ttyd`: shell de la Pi. Solo por nginx 7443 |

Pensado para tu red local. Si lo expones a internet, ponlo detrás de una capa de acceso
(VPN, Cloudflare Access...): la terminal da acceso total a la Pi.

### Terminal web: contraseña propia

Desde la 1.39.0 la terminal (`:7443`) pide, además de la sesión del panel, su propia contraseña:

```
sudo htpasswd -cB /etc/nginx/meshcore-tls/terminal.htpasswd <usuario>
sudo chgrp www-data /etc/nginx/meshcore-tls/terminal.htpasswd && sudo chmod 640 /etc/nginx/meshcore-tls/terminal.htpasswd
```

Sin ese fichero la terminal no abre (nginx da 500), nunca queda abierta.

### `MESHCORE_BIND`

Dirección en la que escucha el gateway (variable de entorno del servicio
`meshcore-ble-gateway`). `install-pi.sh` la deja en `127.0.0.1`: el relay del PC
entra por nginx con TLS (`wss://<IP-de-la-Pi>/api/ble/relay`, solo desde
`MESHCORE_RELAY_IP`) y el puerto 8780 no se ve desde la red. En una instalación
anterior que aún escuche en la LAN:

```bash
sudo systemctl edit meshcore-ble-gateway    # [Service] Environment=MESHCORE_BIND=127.0.0.1
sudo systemctl restart meshcore-ble-gateway
```

## Seguridad

- **Login**: `bridge/meshcore_auth.py` valida contra `/etc/nginx/meshcore-tls/htpasswd`
  (bcrypt `$2y$` o apr1) y firma una cookie de sesión (HMAC-SHA256, 7 días; `MESHCORE_SESSION_HOURS` lo cambia). Bloqueo de 5 min
  tras 8 fallos por IP, y nginx limita el login a 10 intentos/min por IP (429). Las sesiones de
  un usuario caducan al borrarlo del `htpasswd`.
- **La terminal pide dos cosas**: una sesión del panel abierta hace menos de 2 h y su propia contraseña
  (`terminal.htpasswd`). Con una cookie robada no se entra.
- **Cuidado con la terminal**: el shell es de tu usuario; si tiene `sudo` sin contraseña, quien
  entre controla la Pi. `ttyd` corre con `-O` (check-origin): solo acepta WebSocket del mismo
  origen.
- **Cabeceras** en panel y terminal: `Content-Security-Policy`, `Strict-Transport-Security`
  (HSTS), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`. Leaflet se carga con SRI.
- **`client_max_body_size`** acotado en nginx: no acepta cuerpos grandes.
- **`X-Real-IP`** solo se cree si la petición viene de nginx (127.0.0.1); desde fuera se ignora,
  así no se puede falsear la IP para saltarse el bloqueo de login.
- El token del gateway solo se acepta por cabecera (nunca `?token=`, acabaría en logs).
- Comandos al repetidor filtrados por `politica_cli` (catálogo, límites legales con validación
  numérica estricta y confirmación). Los comandos crudos pasan por una allowlist.
- Todo texto que llega de la radio se escapa antes de pintarlo; la exportación CSV neutraliza
  fórmulas.
- No hay base de datos SQL: histórico, registro de radio y sesiones son ficheros.

Cambiar la contraseña (bcrypt; la pide por teclado, no queda en `ps` ni en el historial):
```bash
sudo htpasswd -B /etc/nginx/meshcore-tls/htpasswd TU_USUARIO
```

## Estructura en la Pi

```
~/panel-meshcore/                   <- el repo
~/meshcore-panel/www/
  index.html                        <- copia de dashboard.html
  config.js                         <- TU configuración (no va al repo)
  login.html, *.js
~/.meshcore-ble-token               <- token del gateway (600)
~/.meshcore-history.jsonl           <- histórico del repetidor (cada 15 min)
~/.meshcore-rxlog.jsonl             <- registro de radio (últimos 30000 paquetes)
/etc/nginx/meshcore-tls/            <- cert, key y htpasswd
```

## Detalles que costaron

- **Una config de nginx vacía es válida**: por eso `apply-nginx.sh` comprueba el contenido
  antes y el servicio después, con backup y vuelta atrás.
- **El companion necesita el saludo `APP_START`** tras reiniciarse para mandar avisos; el
  gateway lo envía antes de cada medida, así el histórico no depende de tener el panel abierto.
- **Bluetooth con PIN**: el firmware companion exige emparejar con PIN (123456 de fábrica);
  el relay lo hace con WinRT. Sin PIN el UART da `Insufficient Authentication`.
- **Pueden trabajar dos puentes a la vez** (Raspberry y PC): cada WIO va por el que lo tenga enlazado. Dos con el
  mismo nombre no: el nuevo sustituye al anterior.
- **`ttyd` no está en apt de Debian 13**: se instala el binario estático de las releases.

## Actualizar

Desde la Pi, en el repo. Tu `config.js`, el histórico y el chat no se tocan:

```bash
git pull
cp dashboard.html ~/meshcore-panel/www/index.html
cp bridge/*.js bridge/login.html pwa/* ~/meshcore-panel/www/
cp -r vendor/leaflet ~/meshcore-panel/www/
sudo systemctl restart meshcore-ble-gateway
```

nginx, solo si el `CHANGELOG` dice que cambia: `bash deploy/apply-nginx.sh`. Se queda con las IP que ya
tenías puestas; para cambiarlas, `MESHCORE_RELAY_IP=<IP>` o `MESHCORE_PROXY_IP=<IP>` delante (vacío, la quita).

## Copia y recuperación

Todo lo que no se puede volver a leer de los nodos está en `~/.meshcore-*` (chat, histórico, fichas, agenda, llaves) y
en `config.js`. Son unos pocos MB. Mételos en tu copia diaria, **cifrados**: llevan mensajes de otras personas y el
token del gateway.

```bash
cd ~ && cp meshcore-panel/www/config.js .panel-meshcore-config.js
tar cz .meshcore-* .panel-meshcore-config.js | age -R clave.pub > meshcore.tgz.age      # age, o el cifrado que uses
```

En una Raspberry nueva: instala el panel como la primera vez y, antes de usarlo, pon encima los ficheros de la copia.

```bash
sudo systemctl stop meshcore-ble-gateway
age -d -i clave.txt meshcore.tgz.age | tar xz -C ~
cp ~/.panel-meshcore-config.js ~/meshcore-panel/www/config.js
bash deploy/apply-nginx.sh                      # el token recuperado es otro: nginx tiene que llevar el mismo
sudo systemctl start meshcore-ble-gateway
```

El usuario y la contraseña de entrada no van en esa copia: se ponen otra vez al instalar. Los puentes siguen
valiendo si el token es el de antes, pero comprueban el certificado: dales la huella del nuevo.

## Diagnóstico

```bash
systemctl is-active meshcore-panel meshcore-ble-gateway meshcore-terminal nginx
curl -s http://127.0.0.1:8780/healthz          # "relay": true si hay algún puente enganchado
sudo ss -tlnp | grep -E ':7681|:8765|:7443'    # ttyd y http.server solo en 127.0.0.1
tail -3 ~/.meshcore-history.jsonl               # últimas medidas del repetidor
```
