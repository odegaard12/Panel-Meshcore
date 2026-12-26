#!/usr/bin/env bash
# Reaplicar los instaladores a secas conserva lo que ya estaba puesto. No instala nada: ejecuta
# solo las líneas que leen lo anterior, sobre ficheros de prueba.
set -euo pipefail
cd "$(dirname "$0")/.."
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
falla() { echo "FALLA: $*" >&2; exit 1; }

nginx() {   # las líneas de apply-nginx.sh que deciden qué IP se ponen
  local DST="$T/available" LINK="$T/enabled"; printf '%s' "$1" > "$LINK"; echo 'allow 192.0.2.99;' > "$DST"
  sudo() { "$@"; }   # sobre ficheros de prueba no hace falta
  eval "$(grep -E '^(ACTIVA|PUESTA|ANTES_RELAY|ANTES_PROXY|RELAY_IP|PROXY_IP)=' deploy/apply-nginx.sh)"
  echo "$RELAY_IP/$PROXY_IP"
}
unset MESHCORE_RELAY_IP MESHCORE_PROXY_IP
CONF="$(sed -e 's/allow __RELAY_IP__;/allow 192.0.2.7;\n        allow 192.0.2.8;/' \
            -e 's/__REAL_IP__/set_real_ip_from 192.0.2.9;/' deploy/nginx-meshcore-panel.conf)"
[ "$(nginx "$CONF")" = '192.0.2.7,192.0.2.8/192.0.2.9' ] || falla "nginx no conserva: $(nginx "$CONF")"
[ "$(nginx '')" = '127.0.0.1/' ] || falla "primera instalación sin PC: $(nginx '')"
[ "$(MESHCORE_PROXY_IP='' nginx "$CONF")" = '192.0.2.7,192.0.2.8/' ] || falla 'vacío a propósito no quita la IP'
[ "$(MESHCORE_RELAY_IP=192.0.2.1 nginx "$CONF")" = '192.0.2.1/192.0.2.9' ] || falla 'lo que se dice no manda'

# Cambiar solo el PIN del puente no borra los nombres de los WIO.
AJUSTES="$T/relay.env"
printf 'MESHCORE_WIO1_NAME="MeshCore-Mi casa"\nMESHCORE_WIO2_NAME="-"\n' > "$AJUSTES"
( MESHCORE_BLE_PIN=654321; eval "$(sed -n '/^if \[ -n "\${MESHCORE_WIO1_NAME/,/^elif/p' bridge/instalar-puente-pi.sh | sed '$d')"$'\nfi' )
[ "$(cat "$AJUSTES")" = $'MESHCORE_WIO1_NAME="MeshCore-Mi casa"\nMESHCORE_WIO2_NAME="-"\nMESHCORE_BLE_PIN="654321"' ] || falla "puente: $(cat "$AJUSTES")"

# Los ajustes de «systemctl edit» no se pisan.
! grep -q 'tee .*override\.conf' bridge/install-pi.sh || falla 'install-pi.sh escribe override.conf'
for f in bridge/*.sh deploy/*.sh; do bash -n "$f"; done
echo 'OK los instaladores conservan lo puesto'
