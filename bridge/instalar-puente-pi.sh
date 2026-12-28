#!/bin/bash
# La propia Raspberry habla por Bluetooth con los WIO: sin PC encendido. Convive con el relay del PC.
#   MESHCORE_WIO1_NAME='MeshCore-UNO' MESHCORE_WIO2_NAME='-' bash bridge/instalar-puente-pi.sh
#       ('-' = no hay segundo WIO; MESHCORE_BLE_PIN si no es 123456). La próxima vez ya no hace falta repetirlos.
#   bash bridge/instalar-puente-pi.sh --medir    no instala nada: dice con qué señal oye la Raspberry a cada WIO
#       (conectados no se anuncian: se los pide un minuto al PC y se los devuelve)
#   bash bridge/instalar-puente-pi.sh --quitar   lo deja como estaba
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UNIDAD=/etc/systemd/system/meshcore-ble-relay.service
TOKEN_FILE="$HOME/.meshcore-ble-token"

if [ "${1:-}" = --quitar ]; then
  sudo systemctl disable --now meshcore-ble-relay.service || true
  sudo rm -f "$UNIDAD"   # /var/lib/meshcore-relay (direcciones Bluetooth de los WIO) se queda
  sudo systemctl daemon-reload
  echo 'Quitado. Los WIO los vuelve a llevar solo el PC.'
  exit 0
fi

if [ "${1:-}" = --medir ]; then
  exec "$ROOT/bridge/.venv/bin/python" - <<'PY'
import asyncio, json, statistics, urllib.request
from pathlib import Path
from bleak import BleakScanner

oido, otros = {}, set()

def api(ruta, cuerpo=None):
    r = urllib.request.Request('http://127.0.0.1:8780/api/ble' + ruta, None if cuerpo is None else json.dumps(cuerpo).encode(),
                               {'X-MeshCore-Token': (Path.home() / '.meshcore-ble-token').read_text().strip(), 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(r, timeout=15))

def pausa(idx, on):
    try:
        api(f'/wio/{idx}/pausa', {'on': on})
    except Exception as e:
        print(f'WIO{idx}: no se pudo ' + ('soltar' if on else 'devolver: en el panel, «Lo he encendido»') + f' ({e})')

def anuncio(disp, a):
    nombre = a.local_name or disp.name or disp.address
    if 'meshcore' in nombre.lower() or any(u.lower().startswith('6e400001') for u in a.service_uuids):
        oido.setdefault(nombre, []).append(a.rssi)
    else:
        otros.add(disp.address)

async def main():
    try:
        cogidos = [w['idx'] for w in api('/status')['wios'] if w.get('connected')]
    except Exception:
        cogidos = []   # sin el gateway en marcha se mide igual
    try:
        for i in cogidos:
            pausa(i, True)
        if cogidos:
            await asyncio.sleep(6)
        print('Escuchando 20 segundos...', flush=True)
        async with BleakScanner(anuncio):
            await asyncio.sleep(20)
    finally:
        for i in cogidos:
            pausa(i, False)
    for nombre, v in sorted(oido.items()):
        s = statistics.median(v)
        print(f'{nombre}: {s:.0f} dBm, ' + ('llega bien' if s >= -78 else 'llega justo: se cortará a ratos, acércalos' if s >= -88 else 'demasiado lejos para este Bluetooth'))
    if not oido:
        print('No se oye ningún WIO' + (f', y sí otros {len(otros)} aparatos: el Bluetooth funciona. ' if otros else ' ni ningún otro aparato: puede que falle el Bluetooth. ')
              + 'Si el WIO está encendido, o queda lejos o lo tiene cogido la app del móvil (conectado no se anuncia).')

asyncio.run(main())
PY
fi

[ -s "$TOKEN_FILE" ] || { echo "Falta $TOKEN_FILE: instala antes el gateway (bridge/install-pi.sh)." >&2; exit 1; }
[ -x "$ROOT/bridge/.venv/bin/python" ] || { echo 'Falta bridge/.venv: instala antes el gateway (bridge/install-pi.sh).' >&2; exit 1; }
[ -d /sys/class/bluetooth/hci0 ] || { echo 'Esta Raspberry no tiene Bluetooth activo (no hay hci0).' >&2; exit 1; }

# Nombres Bluetooth y PIN de los WIO: fuera de la unidad, que la puede leer cualquiera con cuenta en la Raspberry.
AJUSTES="$HOME/.meshcore-relay.env"
if [ -n "${MESHCORE_WIO1_NAME:-}${MESHCORE_WIO2_NAME:-}${MESHCORE_BLE_PIN:-}" ]; then
  for v in MESHCORE_WIO1_NAME MESHCORE_WIO2_NAME MESHCORE_BLE_PIN; do   # lo que no se repite, se conserva
    [ -n "${!v:-}" ] || printf -v "$v" '%s' "$(sed -n "s/^$v=\"\(.*\)\"\$/\1/p" "$AJUSTES" 2>/dev/null)"
  done
  ( umask 077; for v in MESHCORE_WIO1_NAME MESHCORE_WIO2_NAME MESHCORE_BLE_PIN; do
      [ -z "${!v:-}" ] || printf '%s="%s"\n' "$v" "${!v}"; done > "$AJUSTES" )
elif [ ! -s "$AJUSTES" ]; then
  echo "Di cómo se llaman tus WIO por Bluetooth (mira la cabecera de $0)." >&2; exit 1
fi

# Lee el token del mismo fichero que el gateway y entra por 127.0.0.1: nada sale a la red.
sudo tee "$UNIDAD" >/dev/null <<EOF
[Unit]
Description=Panel MeshCore - puente Bluetooth de la Raspberry
After=bluetooth.service meshcore-ble-gateway.service
Wants=bluetooth.service
StartLimitIntervalSec=0

[Service]
Type=simple
User=$(id -un)
SupplementaryGroups=bluetooth
WorkingDirectory=$ROOT
Environment=MESHCORE_BLE_TOKEN_FILE=$TOKEN_FILE
Environment=MESHCORE_GATEWAY_WS=ws://127.0.0.1:8780/api/ble/relay
Environment=MESHCORE_RELAY_ID=Raspberry
# Lo único que escribe: va a /var/lib/meshcore-relay, porque la carpeta personal la ve de solo lectura.
StateDirectory=meshcore-relay
StateDirectoryMode=0700
Environment=MESHCORE_BLE_ADDR_FILE=/var/lib/meshcore-relay/direcciones.json
Environment=MESHCORE_RELAY_PAUSA_FILE=/var/lib/meshcore-relay/pausa.json
EnvironmentFile=$AJUSTES
ExecStart=$ROOT/bridge/.venv/bin/python $ROOT/bridge/meshcore_ble_relay.py
Restart=always
RestartSec=10
TimeoutStopSec=20
MemoryMax=96M
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=read-only
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_BLUETOOTH
RestrictSUIDSGID=yes
LockPersonality=yes
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
EOF
sudo chmod 644 "$UNIDAD"
sudo systemctl daemon-reload
sudo systemctl enable meshcore-ble-relay.service
sudo systemctl restart meshcore-ble-relay.service
sleep 4
systemctl is-active --quiet meshcore-ble-relay.service || { journalctl -u meshcore-ble-relay.service -n 20 --no-pager; exit 1; }
echo 'Puente en marcha. En el panel sale en Gestión → Equipos → Puente Bluetooth.'
