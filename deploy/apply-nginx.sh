#!/bin/bash
# Instala la config de nginx del panel de forma segura.
#
# Existe porque un sed mal escapado dejo la config a cero bytes, nginx recargo
# feliz (una config vacia es sintacticamente valida) y el panel se quedo sin
# listener en 443. nginx -t no protege de eso: hay que comprobar el contenido
# antes y el servicio despues.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$REPO_DIR/deploy/nginx-meshcore-panel.conf"
DST=/etc/nginx/sites-available/meshcore-panel.conf
LINK=/etc/nginx/sites-enabled/meshcore-panel.conf
TOKEN_FILE="${MESHCORE_BLE_TOKEN_FILE:-$HOME/.meshcore-ble-token}"
PI_IP="${PI_IP:-$(hostname -I | awk '{print $1}')}"
# Lo que no se diga se conserva de la config puesta: reaplicarla a secas quitaba la IP real de
# los visitantes sin avisar. Para quitar un valor de verdad, ponlo vacio (MESHCORE_PROXY_IP=).
# La que manda es la de sites-enabled: si se editó ahí a mano y no es un enlace, la de
# sites-available puede ser vieja y se perdería lo añadido.
ACTIVA="$DST"; sudo test -f "$LINK" && ACTIVA="$LINK"
PUESTA="$(sudo cat "$ACTIVA" 2>/dev/null || true)"
ANTES_RELAY="$(sed -n '/location = \/api\/ble\/relay/,/}/s/^ *allow \(.*\);.*$/\1/p' <<<"$PUESTA" | paste -sd, -)"
ANTES_PROXY="$(sed -n 's/^ *set_real_ip_from \(.*\);.*$/\1/p' <<<"$PUESTA" | head -n1)"
# IP del PC del relay: la unica que puede entrar por wss:// a /api/ble/relay. Sin PC (los WIO los
# lleva la propia Raspberry) nadie entra por ahi: solo ella misma.
RELAY_IP="${MESHCORE_RELAY_IP-$ANTES_RELAY}"
RELAY_IP="${RELAY_IP:-127.0.0.1}"
PROXY_IP="${MESHCORE_PROXY_IP-$ANTES_PROXY}"
echo "relay desde: $RELAY_IP; IP real detras de: ${PROXY_IP:-nadie}"
TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT

[ -f "$SRC" ] || { echo "ERROR: no existe $SRC" >&2; exit 1; }
[ -s "$TOKEN_FILE" ] || { echo "ERROR: token vacio o ausente en $TOKEN_FILE" >&2; exit 1; }
TOKEN=$(tr -d '\n' < "$TOKEN_FILE")

# Sustitucion con python: sed se rompe con las barras y comillas del token.
python3 - "$SRC" "$TMP" "$PI_IP" "$TOKEN" "$RELAY_IP" "$PROXY_IP" <<'PY'
import ipaddress, sys
src, dst, ip, token, relay, proxy = sys.argv[1:7]
for r in relay.split(','):
    ipaddress.ip_address(r.strip())   # solo IP: nada que se pueda colar en nginx
text = open(src, encoding='utf-8').read()
allow = ''.join('allow %s;\n        ' % r.strip() for r in relay.split(',')).rstrip()
text = text.replace('allow __RELAY_IP__;', allow)
real = ''
if proxy:
    ipaddress.ip_address(proxy)
    real = 'set_real_ip_from %s;\nreal_ip_header CF-Connecting-IP;' % proxy
text = text.replace('__REAL_IP__', real)
text = text.replace('__PI_IP__', ip).replace('__GATEWAY_TOKEN__', '"%s"' % token)
open(dst, 'w', encoding='utf-8').write(text)
PY

# Comprobaciones de cordura sobre el resultado ANTES de instalarlo.
for needed in 'listen 443 ssl' 'location /' 'proxy_pass'; do
  grep -q "$needed" "$TMP" || { echo "ERROR: la config generada no contiene '$needed'" >&2; exit 1; }
done
grep -q '__PI_IP__\|__GATEWAY_TOKEN__\|__RELAY_IP__\|__REAL_IP__' "$TMP" && { echo "ERROR: quedan placeholders sin sustituir" >&2; exit 1; }
[ "$(wc -l < "$TMP")" -ge 20 ] || { echo "ERROR: config sospechosamente corta" >&2; exit 1; }

BACKUP=/etc/nginx/meshcore-panel.conf.$(date +%Y%m%d-%H%M%S).bak
sudo test -f "$ACTIVA" && sudo cp "$ACTIVA" "$BACKUP" && sudo chmod 600 "$BACKUP" && echo "backup: $BACKUP"

sudo install -m 600 -o root -g root "$TMP" "$DST"   # lleva el token interno: solo root
sudo ln -sf "$DST" "$LINK"

rollback() {
  echo "ERROR: fallo al aplicar; volviendo atras" >&2
  # Sin copia (primera vez) se retira: enlazada, una config mala no deja arrancar nginx al reiniciar.
  if [ -f "$BACKUP" ]; then sudo cp "$BACKUP" "$DST"; else sudo rm -f "$LINK"; fi
  sudo nginx -t && sudo systemctl reload nginx
  exit 1
}

sudo nginx -t || rollback
sudo systemctl reload nginx || rollback
sleep 2

# nginx puede recargar con exito y aun asi no estar sirviendo el panel.
sudo ss -tln | grep -q ':443 ' || rollback
CODE=$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1/" || echo 000)
case "$CODE" in
  200|302|401) echo "nginx OK (panel responde $CODE)" ;;
  *) echo "panel responde $CODE" >&2; rollback ;;
esac

# Terminal web (7443): solo cambia la IP; mismas comprobaciones y vuelta atras.
TSRC="$REPO_DIR/deploy/nginx-meshcore-terminal.conf"
TDST=/etc/nginx/sites-available/meshcore-terminal.conf
TLINK=/etc/nginx/sites-enabled/meshcore-terminal.conf
if [ -f "$TSRC" ]; then
  sed "s/__PI_IP__/$PI_IP/" "$TSRC" > "$TMP"
  grep -q 'listen 7443 ssl' "$TMP" && grep -q 'auth_request' "$TMP" && ! grep -q '__PI_IP__' "$TMP" \
    || { echo "ERROR: config de la terminal incompleta" >&2; exit 1; }
  TBACKUP=/etc/nginx/meshcore-terminal.conf.$(date +%Y%m%d-%H%M%S).bak
  [ -f "$TDST" ] && sudo cp "$TDST" "$TBACKUP" && echo "backup: $TBACKUP"
  sudo cp "$TMP" "$TDST"
  sudo ln -sf "$TDST" "$TLINK"
  trollback() {
    echo "ERROR: fallo en la terminal; volviendo atras" >&2
    if [ -f "$TBACKUP" ]; then sudo cp "$TBACKUP" "$TDST"; else sudo rm -f "$TLINK"; fi
    sudo nginx -t && sudo systemctl reload nginx
    exit 1
  }
  sudo nginx -t || trollback
  sudo systemctl reload nginx || trollback
  sleep 2
  # Sin sesion tiene que mandar al login (302), nunca abrir la terminal (200).
  TCODE=$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1:7443/" || echo 000)
  [ "$TCODE" = 302 ] && echo "terminal OK (sin sesion -> login)" || { echo "terminal responde $TCODE" >&2; trollback; }
fi
