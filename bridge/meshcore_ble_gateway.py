#!/usr/bin/env python3
"""Gateway MeshCore, modo relay-only.

La Raspberry expone la API HTTP/WebSocket. Un ordenador cercano es el dueno
fisico del enlace BLE con WIO1/WIO2 y se engancha aqui como relay. La Pi no
escanea ni abre BLE en este modo, evitando la contienda con BlueZ.

Autenticacion: este proceso escucha en 0.0.0.0:8780 y valida X-MeshCore-Token.
La frontera real de cara al usuario es nginx (TLS + auth basic); el token solo
impide que alguien llame al gateway saltandose nginx.
"""
from __future__ import annotations

import asyncio
import binascii
import collections
import base64
import contextlib
import json
import math
import os
import re
import secrets
import shutil
import struct
import time
from pathlib import Path

import aiohttp
from aiohttp import web

import meshcore_anuncio
import meshcore_auth as auth_mod
import meshcore_repeater as rep

# Sub-banda g3 de ERC/REC 70-03 (CNAF UN-30 en Espana): 869,40-869,65 MHz,
# 500 mW PRA y 10 % de ciclo de trabajo. Con 62,5 kHz de ancho, el centro
# tiene que quedar a 31,25 kHz de cada borde.
BANDA_MHZ = (869.40 + 0.03125, 869.65 - 0.03125)
TX_MAX_DBM = 22  # tope del SX1262 del RAK4630 y de los WIO
# Consultas `get` de solo lectura que puede pedir el panel. Antes pasaba cualquier `get *`,
# y según el firmware eso incluye claves (get prv.key) o contraseñas de invitado.
GET_PERMITIDOS = re.compile(r'get (name|radio|tx|freq|repeat|lat|lon|af|role|public\.key|dutycycle'
                            r'|advert\.interval|flood\.advert\.interval|flood\.max|rxdelay|txdelay'
                            r'|direct\.txdelay|multi\.acks|int\.thresh|agc\.reset\.interval'
                            r'|allow\.read\.only|owner\.info|path\.hash\.mode|loop\.detect|bridge\.[a-z.]+)')


def politica_cli(cmd: str, confirmed: bool):
    """None si se puede mandar; si no, (codigo HTTP, motivo)."""
    c = cmd.strip()
    if not c:
        return 400, 'comando vacio'
    # Un salto de línea o un tabulador dentro del comando podía colar un segundo
    # comando detrás de uno permitido.
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in c):
        return 400, 'el comando lleva caracteres de control'
    partes = c.split()
    # Python lee «９» o un espacio duro como si nada; el firmware, no: leería otro valor.
    if partes[:1] == ['set'] and partes[1:2] != ['name'] and not c.isascii():
        return 400, 'el comando lleva caracteres raros'
    if c.startswith(('set af ', 'set dutycycle ', 'set tx ', 'set freq ')) and len(partes) > 2:
        # float() de Python acepta '1_0' (=10), 'inf' o '1e3', pero el atof
        # del firmware lee '1_0' como 1 (50 % de ciclo): solo decimales simples.
        if not re.fullmatch(r'-?\d+(\.\d+)?', partes[2]):
            return 400, f'valor no valido: {partes[2]}'
        if not math.isfinite(float(partes[2])):
            return 400, f'valor no valido: {partes[2]}'
    # Los dos ajustes que limitan el ciclo de trabajo: se dejan pasar solo si
    # lo dejan dentro del 10 % legal (duty = 1/(1+af); af 9 = 10 %).
    if c.startswith(('set af ', 'set dutycycle ')):
        try:
            valor = float(partes[2])
        except (IndexError, ValueError):
            return 400, 'falta el valor numerico'
        legal = valor >= 9 if partes[1] == 'af' else 0 < valor <= 10
        if not legal:
            return 403, (f'{c} dejaria el ciclo de trabajo por encima del 10 % legal '
                         '(usa af >= 9 o dutycycle <= 10)')
        return None if confirmed else (409, f'CONFIRMAR: {c} - cambia el ciclo de trabajo del repetidor')
    info = rep.classify(c)
    if info is None:
        # Las consultas de solo lectura fuera del catalogo (get radio,
        # get name, get repeat...) no cambian nada en el nodo.
        if c.startswith('get '):
            return None if GET_PERMITIDOS.fullmatch(c) else (403, f'consulta no permitida desde el panel: {c!r}')
        return 403, f'comando no permitido desde el panel: {c!r} (fuera del catalogo)'
    if info.risk == rep.BLOCKED:
        return 403, f'bloqueado desde el panel: {info.cli} ({info.note})'
    if info.cli == 'set tx':
        try:
            dbm = float(partes[2])
        except (IndexError, ValueError):
            return 400, 'set tx necesita la potencia en dBm, p. ej. set tx 20'
        if dbm > TX_MAX_DBM:
            return 403, f'set tx {dbm:g} dBm supera el maximo del equipo ({TX_MAX_DBM} dBm)'
    if info.cli == 'set freq':
        try:
            mhz = float(partes[2])
        except (IndexError, ValueError):
            return 400, 'set freq necesita la frecuencia en MHz'
        if not BANDA_MHZ[0] <= mhz <= BANDA_MHZ[1]:
            return 403, (f'{mhz} MHz se sale de la sub-banda 869,40-869,65 MHz '
                         '(la unica con 500 mW y 10 % de ciclo en EU868)')
    if info.risk == rep.CONFIRM and not confirmed:
        return 409, f'CONFIRMAR: {info.cli} - {info.note or info.label}'
    return None

PANEL_VERSION = '1.64.0'
PORT = int(os.getenv('MESHCORE_BLE_GATEWAY_PORT', '8780'))
# Solo la propia Pi por defecto: el relay del PC entra por nginx con wss://. Abrirlo a la
# LAN (MESHCORE_BIND=0.0.0.0) exige limitarlo con MESHCORE_ALLOWED_IPS.
BIND = os.getenv('MESHCORE_BIND', '127.0.0.1')

# Opcodes que el panel manda por /command (meshcore-ble-gateway.js y
# dashboard.html). Lo demas (reset de fabrica, cambiar clave, radio...) no
# tiene por que pasar por aqui: 403.
COMMAND_OPCODES = {
    0x01,  # APP_START
    0x02,  # SEND_TXT_MSG (solo PLAIN y CLI_DATA, ver command())
    0x03,  # SEND_CHANNEL_TXT_MSG
    0x04,  # GET_CONTACTS
    0x14,  # GET_BATTERY
    0x17,  # EXPORT_PRIVATE_KEY (copia de seguridad desde el panel)
}
TOKEN_FILE = Path(os.getenv('MESHCORE_BLE_TOKEN_FILE', str(Path.home() / '.meshcore-ble-token')))
TOKEN = os.getenv('MESHCORE_BLE_TOKEN', '')

# Tramas push que el nodo manda por su cuenta (bit 0x80). La mas importante es
# MESSAGES_WAITING: el panel la usa para saber que tiene que vaciar la cola.
PUSH_MESSAGES_WAITING = 0x83
PUSH_SEND_CONFIRMED = 0x82   # acuse de un privado: ack(4), ida y vuelta en ms(4)
APP_START = bytes([1, 3, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20]) + b'mccli'
# Órdenes que hacen emitir al nodo: texto, canal, advert, login, estado, traza y binaria.
TX_OPCODES = {0x02, 0x03, 0x07, 0x1A, 0x1B, 0x24, 0x32}
EMISION_MAX_MIN = int(os.getenv('MESHCORE_EMISION_MAX_MIN', '30'))


class LimiteEmision(RuntimeError):
    pass


def fallo(exc):
    """Error del relay o del nodo hacia el panel: el motivo útil, nunca detalles internos."""
    if isinstance(exc, LimiteEmision):
        return web.HTTPTooManyRequests(text=str(exc))
    if isinstance(exc, (RuntimeError, TimeoutError, asyncio.TimeoutError, ValueError, OSError)):
        return web.HTTPServiceUnavailable(text=(str(exc) or 'el WIO no contesta (timeout)')[:200])
    print(f'gateway: error interno ({type(exc).__name__}: {exc})', flush=True)
    return web.HTTPServiceUnavailable(text='error interno del gateway')
MAX_PUSH_HISTORY = 32


def token() -> str:
    global TOKEN
    if TOKEN:
        return TOKEN
    if TOKEN_FILE.exists():
        TOKEN = TOKEN_FILE.read_text().strip()
    if not TOKEN:
        TOKEN = secrets.token_urlsafe(32)
        TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
        # 0o600 desde la creacion: con write+chmod habia un instante legible por todos.
        fd = os.open(TOKEN_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'w') as fh:
            fh.write(TOKEN + '\n')
    return TOKEN


def _privado(path: Path) -> None:
    # El registro RF y el historico dicen cuando y que oye la radio: solo el dueno.
    with contextlib.suppress(OSError):
        path.chmod(0o600)


def auth(req) -> bool:
    # Solo por cabecera: en la URL (?token=) acabaria en logs e historiales.
    supplied = req.headers.get('X-MeshCore-Token', '')
    # En bytes: con str, una cabecera no ASCII hacía saltar TypeError (500).
    return secrets.compare_digest(supplied.encode('utf-8', 'surrogateescape'), token().encode())


def b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


def unb64(text: str) -> bytes:
    return base64.b64decode(text.encode(), validate=True)


# Canales relay: los dos WIO. El repetidor no anuncia Bluetooth: se gestiona
# por LoRa a traves de un WIO (login + CLI remoto, peticiones binarias).
CHANNELS = (1, 2, 3, 4)
PUENTES_MAX = 4

# Lista de dispositivos del panel (hasta 4 huecos): {"1": {"name": ..., "address": ...}}.
# El gateway la guarda y se la manda al relay del PC, que la sigue.
DEVICES_FILE = Path(os.getenv('MESHCORE_DEVICES_FILE', str(Path.home() / '.meshcore-devices.json')))
_MAC = re.compile(r'^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$')


def cargar_dispositivos() -> dict:
    with contextlib.suppress(Exception):
        d = json.loads(DEVICES_FILE.read_text(encoding='utf-8'))
        return {k: v for k, v in d.items() if k in {str(c) for c in CHANNELS} and isinstance(v, dict)}
    return {}


def _escribir(path: Path, texto: str) -> None:
    """Escribe entero o nada: un corte de luz a medias deja el fichero de antes, no uno truncado."""
    tmp = path.with_name(path.name + '.tmp')
    with tmp.open('w', encoding='utf-8') as fh:
        fh.write(texto)
        fh.flush()
        os.fsync(fh.fileno())
    _privado(tmp)
    tmp.replace(path)


def leer_lineas(path: Path) -> list:
    """Las líneas de un .jsonl. Tras un corte de luz la última puede acabar en basura: se salta esa, no el fichero entero."""
    return path.read_text(encoding='utf-8', errors='replace').split('\n')[:-1]


def cerrar_linea(path: Path) -> None:
    """Lo que quedó a medio escribir se cierra, para que la siguiente línea no se pegue a él y se pierdan las dos."""
    with contextlib.suppress(OSError), path.open('rb+') as fh:
        if fh.seek(0, 2) and fh.seek(-1, 2) >= 0 and fh.read(1) != b'\n':
            fh.write(b'\n')


def hora_sin_poner() -> bool:
    """La Raspberry no tiene pila de reloj: recién arrancada va con la hora de antes del corte hasta que la coge de la red."""
    return os.name == 'posix' and time.monotonic() < 180 and not Path('/run/systemd/timesync/synchronized').exists()


def guardar_dispositivos(d: dict) -> None:
    _escribir(DEVICES_FILE, json.dumps(d, indent=1))


# Push notifications relevantes para el login/CLI remotos (PacketType de
# meshcore_py): LOGIN_SUCCESS/LOGIN_FAILED confirman si la contraseña vale.
# La respuesta real de un comando CLI remoto llega por el canal normal de
# mensajes (SYNC_NEXT_MSG), no por aqui.
# 30000 paquetes (~ 1 semana con tráfico normal): el mapa de calor de Analítica enseña 7 días.
RX_LOG_MAX = 30000
# El registro RF vivia solo en memoria: cada reinicio del gateway lo vaciaba.
RX_LOG_FILE = Path(os.getenv('MESHCORE_RXLOG_FILE', str(Path.home() / '.meshcore-rxlog.jsonl')))
PUSH_LOG_RX_DATA = 0x88
ANUNCIO = 4   # tipo de paquete: un nodo dice quién es y dónde está


def carga(p: bytes) -> bytes:
    """Lo que lleva un paquete detrás de la cabecera y la ruta."""
    i = 5 if p[0] & 3 in (0, 3) else 1          # los de transporte llevan 4 bytes de codigos
    return p[i + 1 + (p[i] & 63) * ((p[i] >> 6) + 1):]


def paquete_ruta(p: bytes) -> dict:
    """Cabecera de un paquete de radio MeshCore: tipo, ruta (saltos) y huella del contenido.
    {} si no se entiende; el resto del panel no depende de ello."""
    try:
        ruta, tipo = p[0] & 3, (p[0] >> 2) & 15
        i = 5 if ruta in (0, 3) else 1
        n, tam = p[i] & 63, (p[i] >> 6) + 1
        camino = p[i + 1:i + 1 + n * tam]
        if len(camino) != n * tam:
            return {}
        return {'pt': tipo, 'rt': ruta, 'path': camino.hex(), 'hs': tam,
                'ph': carga(p)[:4].hex()}
    except IndexError:
        return {}
PUSH_LOGIN_SUCCESS = 0x85
PUSH_LOGIN_FAILED = 0x86


async def cuerpo(req) -> dict:
    """Cuerpo JSON de la peticion; 400 si no es un objeto JSON (antes: 500)."""
    if req.content_type != 'application/json':
        raise web.HTTPUnsupportedMediaType(text='el cuerpo tiene que ser application/json')
    try:
        body = await req.json()
        json.dumps(body, allow_nan=False)   # un infinito guardado sale como «Infinity» y ningún navegador vuelve a leer ese fichero
    except (ValueError, UnicodeDecodeError, RecursionError):
        raise web.HTTPBadRequest(text='el cuerpo no es JSON valido')
    if not isinstance(body, dict):
        raise web.HTTPBadRequest(text='el cuerpo tiene que ser un objeto JSON')
    return body


def lista(body: dict, clave: str) -> list:
    v = body.get(clave) or []
    if not isinstance(v, list):
        raise web.HTTPBadRequest(text=f'{clave} tiene que ser una lista')
    return v


def trama(texto) -> bytes:
    try:
        return unb64(str(texto))
    except (binascii.Error, ValueError):
        raise web.HTTPBadRequest(text='frame no es base64 valido')


def hexpad(pubkey_hex: str, length: int) -> bytes:
    try:
        raw = bytes.fromhex(pubkey_hex)
    except ValueError:
        raise ValueError('pubkey invalida')
    if len(raw) < length:
        raw = raw + bytes(length - len(raw))
    return raw[:length]


def blank(idx) -> dict:
    name = f'WIO{idx}'
    return {'idx': idx, 'state': 'offline', 'connected': False, 'ready': False,
            'name': name, 'transport': 'none', 'error': ''}


class RelayGateway:
    def __init__(self):
        self.ws = None              # el último puente que entró; None = no hay ninguno
        # Puentes Bluetooth a la vez (la propia Raspberry, un PC…). Un WIO solo admite un enlace: lo lleva
        # el que lo alcance, y si ese puente se va lo coge otro. nombre -> {'ws', 'desde', 'estado': {idx: ...}}
        self.puentes: dict[str, dict] = {}
        self.ultimo_puente = {'nombre': '', 'hasta': time.time()}   # sin nombre: no ha entrado ninguno desde el arranque
        self.status = {k: blank(k) for k in CHANNELS}
        self.pending: dict[str, asyncio.Future] = {}
        self.pending_ws: dict[str, object] = {}
        self.lock = asyncio.Lock()
        # contador monotono por canal: el panel compara con el que vio la ultima
        # vez para saber si hay avisos nuevos sin tener que sondear a ciegas.
        self.push_seq = {k: 0 for k in CHANNELS}
        self.messages_waiting = {k: False for k in CHANNELS}
        self.last_push_at = {k: 0.0 for k in CHANNELS}
        self.last_push_type = {k: None for k in CHANNELS}
        # Las respuestas a peticiones binarias (estado/telemetria de un nodo
        # remoto) llegan como push, no como respuesta al comando: hay que
        # guardar la trama entera, no solo su tipo, para poder parsearla.
        self.last_push_by_type = {k: {} for k in CHANNELS}
        # Cada paquete que el nodo oye por radio llega como push 0x88 con su
        # SNR y RSSI. Es el unico sitio donde hay medidas RF por paquete, asi
        # que se acumulan aqui: el panel solo veria las de su propia sesion.
        self.rx_log = collections.deque(maxlen=RX_LOG_MAX)
        self._rx_sin_recortar = 0
        self._rx_pendiente = []
        self._rx_volcado = time.time()
        self._tx_hechas = collections.deque()
        self._cargar_rx_log()
        self.relay_since = 0.0

    def _cargar_rx_log(self):
        cerrar_linea(RX_LOG_FILE)
        with contextlib.suppress(Exception):
            for linea in leer_lineas(RX_LOG_FILE):
                with contextlib.suppress(Exception):
                    self.rx_log.append(json.loads(linea))
            self._reescribir_rx_log()

    def _reescribir_rx_log(self):
        # Se recorta al maximo de la deque; se hace al arrancar y cada
        # RX_LOG_MAX paquetes, no en cada uno.
        with contextlib.suppress(Exception):
            _escribir(RX_LOG_FILE, ''.join(json.dumps(m, separators=(',', ':')) + '\n' for m in self.rx_log))
        self._rx_sin_recortar = 0
        self._rx_pendiente = []   # ya van en el fichero reescrito

    def _guardar_rx(self, m: dict):
        self.rx_log.append(m)
        self._rx_pendiente.append(m)
        if len(self._rx_pendiente) >= 50 or time.time() - self._rx_volcado > 15:
            self._volcar_rx()
        self._rx_sin_recortar += 1
        if self._rx_sin_recortar >= RX_LOG_MAX:
            self._reescribir_rx_log()

    def _volcar_rx(self):
        lote, self._rx_pendiente = self._rx_pendiente, []
        self._rx_volcado = time.time()
        with contextlib.suppress(Exception):
            with RX_LOG_FILE.open('a') as fh:
                fh.write(''.join(json.dumps(m, separators=(',', ':')) + '\n' for m in lote))

    def _emision(self, frame: bytes):
        if not frame or frame[0] not in TX_OPCODES:
            return
        ahora = time.time()
        while self._tx_hechas and ahora - self._tx_hechas[0] > 60:
            self._tx_hechas.popleft()
        if len(self._tx_hechas) >= EMISION_MAX_MIN:
            raise LimiteEmision(f'límite de emisión: {EMISION_MAX_MIN} envíos por minuto (ciclo de trabajo legal)')
        self._tx_hechas.append(ahora)

    async def attach(self, ws, quien: str = 'PC'):
        async with self.lock:
            # El mismo puente que vuelve a entrar sustituye a su enlace anterior, que suele estar medio muerto.
            old = self.puentes.pop(quien, {}).get('ws')
            if len(self.puentes) >= PUENTES_MAX:
                raise RuntimeError('demasiados puentes')
            self.puentes[quien] = {'ws': ws, 'desde': time.time(), 'estado': {}}
            self.ws, self.relay_since = ws, time.time()
            for idx in CHANNELS:
                if self.status[idx].get('puente') == quien:
                    self._elige(idx)     # lo que decía el enlace viejo ya no vale
            with contextlib.suppress(Exception):
                await ws.send_json({'op': 'config', 'devices': cargar_dispositivos()})
                # «Lo he apagado» se dijo con este puente fuera: que tampoco lo busque.
                for idx, on in {i: bool(e.get('pausado')) for q, p in self.puentes.items() if q != quien
                                for i, e in p['estado'].items()}.items():
                    await ws.send_json({'op': 'pausa', 'idx': idx, 'on': on})
            if old and old is not ws:
                self._cortar(old)
                try:
                    await old.close(code=1012, message=b'new relay')
                except Exception:
                    pass

    def _cortar(self, ws):
        """Lo que esperaba respuesta por ese enlace ya no la va a tener."""
        for rid, de in list(self.pending_ws.items()):
            fut = self.pending.get(rid)
            if de is ws and fut and not fut.done():
                fut.set_exception(RuntimeError('relay desconectado'))

    def _elige(self, idx):
        """Estado que se enseña de un WIO: el del puente que lo tiene; si ninguno, el que habló el último."""
        c = [(q, p['estado'][idx]) for q, p in self.puentes.items() if idx in p['estado']]
        if not c:
            name = self.status[idx].get('name') or blank(idx)['name']
            self.status[idx] = {**blank(idx), 'name': name, 'error': 'relay desconectado'}
            return
        quien, e = max(c, key=lambda x: (bool(x[1].get('connected')), bool(x[1].get('ready')), x[1]['_at']))
        if e.get('connected') and quien != self.status[idx].get('puente'):
            for d in (cuidador.hora, cuidador.repaso):   # enlace nuevo aunque no se haya visto el corte: se le saluda otra vez
                d.pop(idx, None)
        self.status[idx] = {k: v for k, v in e.items() if k != '_at'} | {'idx': idx, 'transport': 'relay', 'puente': quien}

    def _puente_de(self, idx):
        """Por dónde se le habla a ese WIO: el puente que lo tiene enlazado; si ninguno, el último que entró."""
        e = self.status[idx]
        return self.puentes[e['puente']]['ws'] if e.get('connected') and e.get('puente') in self.puentes else self.ws

    async def a_todos(self, msg: dict) -> int:
        n = 0
        for ws in [p['ws'] for p in self.puentes.values()] or [self.ws]:
            with contextlib.suppress(Exception):
                await ws.send_json(msg)
                n += 1
        return n

    @staticmethod
    def _key(raw_idx):
        key = int(raw_idx)
        if key not in CHANNELS:
            raise ValueError(f'canal desconocido: {key}')
        return key

    @staticmethod
    def _limpio(entry) -> dict:
        # Un relay comprometido podía meter claves y textos de cualquier tamaño en el estado.
        if not isinstance(entry, dict):
            return {}
        out = {}
        for k, v in list(entry.items())[:40]:
            if isinstance(v, str):
                v = v[:200]
            elif v is not None and not isinstance(v, (bool, int, float)):
                continue
            out[str(k)[:40]] = v
        return out

    async def detach(self, ws):
        async with self.lock:
            quien = next((q for q, p in self.puentes.items() if p['ws'] is ws), None)
            if quien is None and self.ws is not ws:
                return
            if quien is not None:
                self.ultimo_puente = {'nombre': quien, 'hasta': time.time()}
            suyos = {i for i, e in self.puentes.pop(quien, {'estado': {}})['estado'].items() if e.get('connected')}
            self._cortar(ws)
            ultimo = max(self.puentes.values(), key=lambda p: p['desde'], default=None)
            self.ws, self.relay_since = (ultimo['ws'], ultimo['desde']) if ultimo else (None, 0.0)
            for idx in CHANNELS:
                self._elige(idx)
                if ultimo and idx not in suyos:
                    continue
                # Lo recibido del relay anterior no vale para el siguiente: sin esto,
                # tras reconectar se servían tramas viejas como si fueran de ahora.
                self.last_push_by_type[idx] = {}
                self.messages_waiting[idx] = False
                self.last_push_type[idx] = None

    async def receive(self, msg: dict, ws=None):
        op = msg.get('op')
        if op in ('hello', 'status'):
            p = next((p for p in self.puentes.values() if p['ws'] is ws), None)
            for idx, entry in [(e['idx'], e) for e in msg.get('wios', [])] if op == 'hello' else [(msg['idx'], msg['status'])]:
                key = self._key(idx)
                if p is None:
                    self.status[key] = {**self._limpio(entry), 'idx': key, 'transport': 'relay'}
                    continue
                p['estado'][key] = {**self._limpio(entry), '_at': time.monotonic()}
                self._elige(key)
            return
        if op == 'push':
            idx = self._key(msg['idx'])
            raw = unb64(msg.get('frame', ''))
            if raw and raw[0] in MENSAJES:
                cuidador.tardio(idx, raw)
                return
            # push_seq avisa al panel de que vacie la cola de mensajes: con
            # cada paquete oido (0x88) la vaciaba sin parar y para nada.
            if not raw or raw[0] != PUSH_LOG_RX_DATA:
                self.push_seq[idx] += 1
            self.last_push_at[idx] = time.time()
            self.last_push_type[idx] = raw[0] if raw else None
            if raw:
                self.last_push_by_type[idx][raw[0]] = {'frame': b64(raw), 'at': time.time()}
            if raw and raw[0] == PUSH_LOG_RX_DATA and len(raw) >= 3:
                snr = int.from_bytes(raw[1:2], 'little', signed=True) / 4
                rssi = int.from_bytes(raw[2:3], 'little', signed=True)
                m = {'at': round(time.time(), 1), 'idx': idx, 'snr': snr, 'rssi': rssi, 'len': len(raw) - 3,
                     **paquete_ruta(raw[3:])}
                if m.get('pt') == ANUNCIO:
                    with contextlib.suppress(Exception):   # un anuncio raro no puede cortar el enlace
                        aire.oir(m, carga(raw[3:]))
                self._guardar_rx(m)
            if raw and raw[0] == PUSH_MESSAGES_WAITING:
                self.messages_waiting[idx] = True
                cuidador.avisar.set()
            if raw and raw[0] == PUSH_SEND_CONFIRMED and len(raw) >= 9:
                chat.entregado(raw[1:5].hex(), int.from_bytes(raw[5:9], 'little'))
            return
        if op == 'reply':
            fut = self.pending.get(str(msg.get('id')))
            if fut and not fut.done():
                if msg.get('ok'):
                    if 'frames' in msg:
                        fut.set_result([unb64(f) for f in msg.get('frames', [])])
                    else:
                        fut.set_result(unb64(msg.get('frame', '')))
                else:
                    fut.set_exception(RuntimeError(str(msg.get('error', 'relay error'))))
            elif msg.get('ok') and 'idx' in msg and (raw := unb64(msg.get('frame', ''))) and raw[0] in MENSAJES:
                # Ya nadie espera esta respuesta, pero el nodo ha soltado el mensaje: se guarda igual.
                cuidador.tardio(self._key(msg['idx']), raw)

    async def command(self, idx, frame: bytes, timeout: float = 20, stream_until: set[int] | None = None):
        # Más que lo peor del relay (10 s de cola + 7 de respuesta): si se deja de esperar antes, el
        # mensaje sale igual y quien lo mandó lo repite.
        ws = self._puente_de(idx)
        if not ws:
            raise RuntimeError('relay BLE no conectado')
        self._emision(frame)
        rid = secrets.token_hex(8)
        fut = asyncio.get_running_loop().create_future()
        self.pending[rid], self.pending_ws[rid] = fut, ws
        msg = {'op': 'cmd', 'id': rid, 'idx': idx, 'frame': b64(frame)}
        if stream_until:
            msg['stream_until'] = list(stream_until)
        try:
            # Dentro del try: si el envio falla, el futuro no se queda en pending.
            await ws.send_json(msg)
            return await asyncio.wait_for(fut, timeout)
        finally:
            self.pending.pop(rid, None)
            self.pending_ws.pop(rid, None)

    def wio(self, idx: int) -> dict:
        return {**self.status[idx],
                'push_seq': self.push_seq[idx],
                'messages_waiting': self.messages_waiting[idx],
                'last_push_at': self.last_push_at[idx],
                'last_push_type': self.last_push_type[idx]}

    def _hay_segundo(self) -> bool:
        """Con un solo WIO (MESHCORE_WIO2_NAME='-') ningún puente habla del 2: no se enseña uno que no existe."""
        estados = [p['estado'] for p in self.puentes.values() if p['estado']]
        return not estados or any(2 in e for e in estados)

    def snapshot(self) -> dict:
        devs = cargar_dispositivos()
        # Los huecos 3 y 4 solo existen cuando el panel los ha añadido.
        return {'ok': True, 'relay': bool(self.ws), 'relay_since': self.relay_since, 'msg_seq': chat.seq,
                'puentes': [{'nombre': q, 'desde': p['desde'],
                             'wios': sorted(i for i, e in p['estado'].items() if e.get('connected'))} for q, p in self.puentes.items()],
                'ultimo_puente': None if self.puentes else self.ultimo_puente,
                'wios': [self.wio(k) for k in CHANNELS if k == 1 or str(k) in devs or k == 2 and self._hay_segundo()],
                'devices': devs}


g = RelayGateway()


def parse_status_bytes(data: bytes, offset: int = 0) -> dict:
    """Contadores de un repetidor (mismo layout que parse_status de meshcore_py)."""
    def u16(o): return int.from_bytes(data[offset+o:offset+o+2], 'little')
    def i16(o): return int.from_bytes(data[offset+o:offset+o+2], 'little', signed=True)
    def u32(o): return int.from_bytes(data[offset+o:offset+o+4], 'little')
    uptime, air_tx = u32(20), u32(16)
    return {
        'bat_mv': u16(0), 'tx_queue': u16(2), 'noise_floor': i16(4), 'last_rssi': i16(6),
        'nb_recv': u32(8), 'nb_sent': u32(12), 'airtime_tx': air_tx, 'uptime': uptime,
        'sent_flood': u32(24), 'sent_direct': u32(28),
        'recv_flood': u32(32), 'recv_direct': u32(36),
        'last_snr': i16(42) / 4, 'dups_direct': u16(44), 'dups_flood': u16(46),
        'airtime_rx': u32(48),
        'duty_cycle': (air_tx / uptime * 100) if uptime else None,
    }


def muestra_limpia(m):
    """Una medida del repetidor que vuelve de una copia: solo sus campos y solo números; None si no vale."""
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    if not isinstance(m, dict) or not num(m.get('at')) or not num(m.get('bat_mv')) or not 1.5e9 < m['at'] < time.time() + 600:
        return None
    out = {k: m[k] for k in parse_status_bytes(bytes(52)) if num(m.get(k)) or k in m and m[k] is None}
    out['at'] = m['at']
    if isinstance(m.get('pubkey'), str) and re.fullmatch(r'[0-9a-f]{12,64}', m['pubkey']):
        out['pubkey'] = m['pubkey']
    return out


class Monitor:
    """Serie temporal del repetidor: la Pi esta 24/7, el movil no.

    Cada SAMPLE_EVERY pide STATUS por LoRa al objetivo aprendido desde el panel
    y anade una linea al JSONL. Asi hay historico de bateria y duty cycle sin
    depender de que alguien tenga el panel abierto.
    """
    SAMPLE_EVERY = float(os.getenv('MESHCORE_MONITOR_SECONDS', '900'))
    MAX_LINES = 20000  # ~7 meses a 15 min; se recorta por el principio

    def __init__(self):
        self.path = Path(os.getenv('MESHCORE_HISTORY_FILE', str(Path.home() / '.meshcore-history.jsonl')))
        self.target_file = Path(str(self.path) + '.target')
        self.target = None  # {'idx': 1|2, 'pubkey': hex}
        self.last_sample_at = 0.0
        self.last_error = ''
        cerrar_linea(self.path)
        if self.target_file.exists():
            with contextlib.suppress(Exception):
                self.target = json.loads(self.target_file.read_text())

    def remember(self, idx, pubkey_hex: str):
        pubkey_hex = (pubkey_hex or '').strip()
        if len(pubkey_hex) < 12:
            return
        new = {'idx': idx, 'pubkey': pubkey_hex}
        if new != self.target:
            self.target = new
            with contextlib.suppress(Exception):
                _escribir(self.target_file, json.dumps(new))

    def append(self, sample: dict):
        line = json.dumps(sample, separators=(',', ':'))
        with contextlib.suppress(Exception):
            with self.path.open('a') as fh:
                fh.write(line + '\n')
            _privado(self.path)
            self._trim()

    def recuperar(self, muestras: list) -> int:
        """Añade las medidas que falten, en su sitio por fecha. Nunca pisa las que hay ni echa a una más nueva."""
        hay = self.read(self.MAX_LINES * 2)
        tengo = {m.get('at') for m in hay}
        nuevas = {m['at']: m for m in map(muestra_limpia, muestras) if m and m['at'] not in tengo}
        todas = sorted([*hay, *nuevas.values()], key=lambda m: m.get('at') or 0)[-self.MAX_LINES:]
        n = sum(m.get('at') in nuevas for m in todas)
        if n:
            _escribir(self.path, ''.join(json.dumps(m, separators=(',', ':')) + '\n' for m in todas))
        return n

    def _trim(self):
        with contextlib.suppress(Exception):
            lines = leer_lineas(self.path)
            if len(lines) > self.MAX_LINES * 1.1:   # con margen: recortar en cada muestra eran 8 MB a la tarjeta cada 15 min
                _escribir(self.path, '\n'.join(lines[-self.MAX_LINES:]) + '\n')

    def read(self, limit: int = 500) -> list:
        if not self.path.exists():
            return []
        out = []
        with contextlib.suppress(Exception):
            for line in leer_lineas(self.path)[-limit:]:
                with contextlib.suppress(Exception):
                    out.append(json.loads(line))
        return out

    async def sample_once(self):
        if not self.target:
            return
        if not g.ws:
            self.last_error = 'relay BLE no conectado'
            return
        pubkey = self.target['pubkey']
        # El repetidor es el mismo lo pregunte quien lo pregunte: si el WIO
        # aprendido esta caido se usa el otro, en vez de dejar el historico
        # parado sin avisar.
        preferido = self.target['idx']
        candidatos = [preferido] + [i for i in CHANNELS if i != preferido]
        idx = next((i for i in candidatos if g.status.get(i, {}).get('connected')), None)
        if idx is None:
            self.last_error = 'ningun WIO conectado para preguntar al repetidor'
            return
        # Tras reiniciarse (p. ej. sin bateria) el WIO no manda avisos hasta el
        # saludo APP_START, y la respuesta del repetidor llega como aviso. Antes
        # solo saludaba el panel: sin nadie mirando, el historico se paraba.
        with contextlib.suppress(Exception):
            await g.command(idx, bytes([1, 3, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20]) + b'mccli')
        seen_before = g.last_push_by_type[idx].get(0x8C, {}).get('at', 0)
        frame = bytes([0x32]) + hexpad(pubkey, 32) + bytes([1])
        try:
            enviado = await g.command(idx, frame)
        except Exception as exc:
            # TimeoutError no trae texto: sin esto el panel veia un error vacio.
            self.last_error = str(exc) or 'el WIO no contesta (timeout)'
            return
        # RESP_SENT: 6, flood, tag(4), timeout(4). Sin tag no se puede casar, y valdría la
        # respuesta de otro repetidor: una batería falsa en el histórico, y hasta un aviso.
        if not enviado or enviado[0] != 6 or len(enviado) < 6:
            self.last_error = 'el WIO no aceptó la pregunta al repetidor'
            return
        tag = enviado[2:6]
        # La respuesta llega como push: se espera a que aparezca una nueva.
        for _ in range(20):
            await asyncio.sleep(1.5)
            entry = g.last_push_by_type[idx].get(0x8C)
            if entry and entry['at'] > seen_before:
                raw = unb64(entry['frame'])
                if raw[2:6] != tag:
                    continue
                if len(raw) >= 58:
                    sample = parse_status_bytes(raw[6:])
                    # Recien reiniciado el repetidor, airtime/uptime da duties
                    # absurdos: la muestra vale (bateria) pero sin duty. El
                    # panel ya ignora duty_cycle null.
                    if sample['uptime'] < 3600:
                        sample['duty_cycle'] = None
                    sample['at'] = time.time()
                    sample['pubkey'] = pubkey
                    self.append(sample)
                    self.last_sample_at = sample['at']
                    self.last_error = ''
                return
        self.last_error = 'sin respuesta del repetidor'

    async def loop(self):
        # Primera muestra al minuto de arrancar: esperando los 15 min enteros,
        # cada reinicio (cada despliegue) retrasaba la medida y un día con
        # varios despliegues se quedó 23 h sin medir el repetidor.
        await asyncio.sleep(min(60.0, self.SAMPLE_EVERY))
        while True:
            with contextlib.suppress(Exception):
                await self.sample_once()
            with contextlib.suppress(Exception):
                await avisos.revisar(self.read(20)[-1:])   # 20: la última línea puede haber quedado cortada
            # Si falló (p. ej. tras arrancar aún no hay WIO), reintenta al minuto.
            await asyncio.sleep(min(60.0, self.SAMPLE_EVERY) if self.last_error else self.SAMPLE_EVERY)


def problemas(ultima: dict | None, ahora: float, bat_min_mv: int, sin_datos_s: float) -> dict:
    """Qué va mal según la última muestra del repetidor: {clave: texto}."""
    if not ultima:
        return {}
    out = {}
    edad = ahora - float(ultima.get('at') or 0)
    if sin_datos_s > 0 and edad > sin_datos_s:  # 0 = aviso apagado
        out['sin_datos'] = 'Sin datos del repetidor hace %d h (¿puente o WIO apagados?)' % (edad // 3600)
    mv = ultima.get('bat_mv')
    if isinstance(mv, (int, float)) and 0 < mv < bat_min_mv:
        out['bateria'] = ('Batería del repetidor baja: %.2f V' % (mv / 1000)).replace('.', ',')
    return out


class Avisos:
    """Avisa por ntfy al empezar y al acabar cada problema, no en cada muestra.

    Apagado si no hay MESHCORE_NTFY_URL (URL completa del tema).
    """

    def __init__(self):
        self.url = os.getenv('MESHCORE_NTFY_URL', '')
        self.token = os.getenv('MESHCORE_NTFY_TOKEN', '')
        self.bat_min = int(os.getenv('MESHCORE_ALERT_BAT_MV', '3800'))
        self.sin_datos = float(os.getenv('MESHCORE_ALERT_STALE_HOURS', '3')) * 3600
        # Persistido: sin esto cada reinicio (cada despliegue) repetía el aviso.
        self.estado = Path(os.getenv('MESHCORE_HISTORY_FILE', str(Path.home() / '.meshcore-history.jsonl')) + '.avisos')
        self.activos: dict = {}
        with contextlib.suppress(Exception):
            self.activos = json.loads(self.estado.read_text())

    async def revisar(self, muestras: list):
        if not self.url:
            return
        ahora_mal = problemas(muestras[-1] if muestras else None, time.time(), self.bat_min, self.sin_datos)
        antes = dict(self.activos)
        try:
            # Se apunta cada uno al salir: si ntfy falla, ese (y solo ese) se vuelve a intentar.
            for clave, texto in ahora_mal.items():
                if clave not in self.activos:
                    await self._enviar(texto, 'warning')
                self.activos[clave] = texto
            for clave in set(self.activos) - set(ahora_mal):
                await self._enviar('Resuelto: ' + self.activos[clave], 'white_check_mark')
                del self.activos[clave]
        finally:
            if self.activos != antes:
                with contextlib.suppress(Exception):
                    _escribir(self.estado, json.dumps(self.activos))

    async def _enviar(self, texto: str, etiqueta: str):
        headers = {'Title': 'Panel MeshCore', 'Tags': etiqueta}
        if self.token:
            headers['Authorization'] = 'Bearer ' + self.token
        async with aiohttp.ClientSession() as s:
            await s.post(self.url, data=texto.encode(), headers=headers, timeout=aiohttp.ClientTimeout(total=15),
                         raise_for_status=True)   # un token caducado no es un aviso enviado


avisos = Avisos()


monitor = Monitor()


async def guard(req):
    if not auth(req):
        raise web.HTTPUnauthorized(text='bad token')


async def status(req):
    await guard(req)
    return web.json_response(g.snapshot())


async def connect(req):
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    # APP_START hace de handshake y de sonda: si contesta, el enlace sirve.
    frame = bytes([1, 3, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20]) + b'mccli'
    await g.a_todos({'op': 'busca', 'idx': idx})   # el que lo tenga cerca puede no ser el último que entró
    try:
        await g.command(idx, frame)
    except Exception as exc:
        raise fallo(exc)
    # No se fuerza connected=True a mano: se devuelve lo que el relay reporta,
    # que es la unica fuente de verdad del estado del enlace.
    return web.json_response(g.wio(idx))


async def command(req):
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    body = await cuerpo(req)
    frame = trama(body.get('frame', ''))
    if not frame or frame[0] not in COMMAND_OPCODES:
        raise web.HTTPForbidden(text=f'opcode no permitido por /command: {frame[0] if frame else None}')
    if frame[0] == 0x17 and os.getenv('MESHCORE_ALLOW_KEY_EXPORT') != '1':
        # Con solo la cookie (o el token) se podía sacar la clave privada del WIO.
        raise web.HTTPForbidden(text='exportar la clave privada está desactivado (MESHCORE_ALLOW_KEY_EXPORT=1 en el gateway)')
    if frame[0] == 2 and (len(frame) < 2 or frame[1] not in (0, 1)):
        # txt_type 0 = texto normal, 1 = CLI_DATA; el resto no lo usa el panel.
        raise web.HTTPForbidden(text='tipo de mensaje no permitido')
    if frame[0] == 2 and frame[1] == 1:
        # Formato: 2, txt_type, intento, ts(4), destino(6), texto.
        veto = politica_cli(frame[13:].decode('utf-8', 'replace'), bool(body.get('confirmed')))
        if veto:
            code, motivo = veto
            error = {400: web.HTTPBadRequest, 403: web.HTTPForbidden, 409: web.HTTPConflict}[code]
            raise error(text=motivo)
    try:
        out = await g.command(idx, frame)
    except Exception as exc:
        raise fallo(exc)
    return web.json_response({'ok': True, 'frame': b64(out), **g.wio(idx)})


async def contacts(req):
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    # GET_CONTACTS (0x04) contesta con START, N x CONTACT, END: se para en END (tipo 4).
    try:
        frames = await g.command(idx, bytes([0x04]), timeout=30, stream_until={4})
    except Exception as exc:
        raise fallo(exc)
    return web.json_response({'ok': True, 'frames': [b64(f) for f in frames]})


async def wio_login(req):
    """SEND_LOGIN (26): manda la contraseña de admin a un contacto remoto (el
    RAK) por LoRa, a traves de este WIO. Asi es como la app oficial de
    MeshCore gestiona un repetidor sin tocar su Bluetooth: nunca hace falta
    emparejar el RAK, solo tener un companion (un WIO) ya conectado.
    """
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    body = await cuerpo(req)
    try:
        dst = hexpad(str(body.get('pubkey', '')), 32)
    except ValueError as exc:
        raise web.HTTPBadRequest(text=str(exc))
    password = str(body.get('password', ''))
    if len(password.encode('utf-8')) > 15:   # tope del firmware: más largo se recortaría sin avisar
        raise web.HTTPBadRequest(text='la contraseña del repetidor tiene como mucho 15 caracteres')
    frame = bytes([26]) + dst + password.encode('utf-8')
    try:
        out = await g.command(idx, frame)
    except Exception as exc:
        raise fallo(exc)
    if out and out[0] == 1:
        raise web.HTTPBadRequest(text='el nodo rechazo el envio del login')
    # Solo confirma que el mensaje salio; LOGIN_SUCCESS/FAILED llega despues
    # como push (ver last_push_type en /status).
    return web.json_response({'ok': True, **g.wio(idx)})


async def wio_binary_req(req):
    """CMD_SEND_BINARY_REQ (0x32): pide a un nodo remoto su estado, telemetria,
    vecinos o ACL por LoRa. No hace falta login: son datos publicos del nodo.

    Formato: 0x32 + pubkey destino (32 bytes) + tipo de peticion (1 byte).
    La respuesta NO vuelve como reply al comando: llega despues como push
    (STATUS_RESPONSE 0x87 o BINARY_RESPONSE 0x8C), por eso el panel consulta
    last_push_by_type en /status despues de mandar esto.
    """
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    body = await cuerpo(req)
    try:
        dst = hexpad(str(body.get('pubkey', '')), 32)
    except ValueError as exc:
        raise web.HTTPBadRequest(text=str(exc))
    try:
        req_type = int(body.get('req_type', 1))
    except (TypeError, ValueError):
        raise web.HTTPBadRequest(text='req_type debe ser un entero')
    if req_type not in (1, 2, 3, 4, 5, 6):
        raise web.HTTPBadRequest(text='tipo de peticion binaria desconocido')
    # NEIGHBOURS y similares llevan parametros extra detras del tipo.
    extra = b''
    if body.get('data'):
        try:
            extra = bytes.fromhex(str(body['data'])[:256])
        except ValueError:
            raise web.HTTPBadRequest(text='campo data no es hex valido')
    frame = bytes([0x32]) + dst + bytes([req_type]) + extra
    try:
        out = await g.command(idx, frame)
    except Exception as exc:
        raise fallo(exc)
    if out and out[0] == 1:
        raise web.HTTPBadRequest(text='el nodo rechazo la peticion binaria')
    # El panel "ensena" al gateway a quien vigilar: la primera consulta manual
    # fija el objetivo del muestreo periodico que alimenta el historico.
    if req_type == 1:
        monitor.remember(idx, body.get('pubkey', ''))
    # El tag de RESP_SENT (6, flood, tag(4), ...) viaja en la respuesta
    # 0x8C: el panel lo usa para no confundirla con la de otra peticion.
    tag = out[2:6].hex() if out and out[0] == 6 and len(out) >= 6 else None
    return web.json_response({'ok': True, 'tag': tag, **g.wio(idx)})


async def elevation(req):
    """Proxy de altitudes (Open-Meteo). Va por la Pi para no depender de CORS
    ni de que el navegador tenga salida a internet; solo reenvia coordenadas.
    """
    await guard(req)
    try:
        lat_v = [float(x) for x in req.query.get('lats', '').split(',')]
        lon_v = [float(x) for x in req.query.get('lons', '').split(',')]
    except ValueError:
        raise web.HTTPBadRequest(text='lats/lons deben ser numeros separados por comas')
    if not lat_v or len(lat_v) != len(lon_v) or len(lat_v) > 100 \
            or not all(-90 <= a <= 90 for a in lat_v) or not all(-180 <= o <= 180 for o in lon_v):
        raise web.HTTPBadRequest(text='coordenadas fuera de rango o mas de 100 puntos')
    # 4 decimales (~10 m): el terreno de Open-Meteo va a 90 m, no hace falta decirle el punto exacto.
    lats = ','.join(f'{a:.4f}' for a in lat_v)
    lons = ','.join(f'{o:.4f}' for o in lon_v)
    url = f'https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}'
    try:
        async with aiohttp.ClientSession() as sess:
            async with sess.get(url, timeout=aiohttp.ClientTimeout(total=20)) as resp:
                data = await resp.json()
    except Exception as exc:
        raise web.HTTPBadGateway(text='el servicio de altitudes no responde; prueba en un rato')
    return web.json_response(data)


# Temperatura de la caja del repetidor y su USB, leidas de Home Assistant.
# Opcional: sin estas variables la ruta responde ok:false y el panel la oculta.
HA_URL = os.getenv('MESHCORE_HA_URL', '').rstrip('/')
HA_TOKEN = os.getenv('MESHCORE_HA_TOKEN', '')
HA_CAJA = os.getenv('MESHCORE_HA_CAJA', '')
HA_USB = os.getenv('MESHCORE_HA_USB', '')
_caja = {'at': 0.0, 'data': None}


async def caja(req):
    """{ok, temp, at, usb} de Home Assistant, guardado 60 s para no preguntar en cada recarga."""
    await guard(req)
    if not (HA_URL and HA_TOKEN and HA_CAJA):
        return web.json_response({'ok': False, 'motivo': 'sin Home Assistant configurado'})
    if time.time() - _caja['at'] > 60 or _caja['data'] is None:
        out = {'ok': True}
        try:
            async with aiohttp.ClientSession(headers={'Authorization': 'Bearer ' + HA_TOKEN},
                                             timeout=aiohttp.ClientTimeout(total=8)) as s:
                for clave, ent in (('temp', HA_CAJA), ('usb', HA_USB)):
                    if not ent:
                        continue
                    async with s.get(f'{HA_URL}/api/states/{ent}') as r:
                        if r.status != 200:
                            continue
                        j = await r.json()
                        out[clave] = j.get('state')
                        if clave == 'temp':
                            out['at'] = j.get('last_updated')
        except Exception as e:
            print(f'caja: Home Assistant no responde ({type(e).__name__})', flush=True)
            out = {'ok': False, 'motivo': 'Home Assistant no responde'}
        _caja.update(at=time.time(), data=out)
    return web.json_response(_caja['data'])


async def wio_pausa(req):
    """«Lo he apagado» / «lo he encendido»: el relay deja de buscar o vuelve a buscar ese WIO."""
    await guard(req)
    idx = int(req.match_info['idx'])
    body = await cuerpo(req)
    if not g.ws:
        raise web.HTTPServiceUnavailable(text='relay BLE no conectado')
    if not await g.a_todos({'op': 'pausa', 'idx': idx, 'on': bool(body.get('on'))}):
        raise web.HTTPServiceUnavailable(text='el relay se desconectó a mitad')
    return web.json_response({'ok': True})


# ---- Copia del chat y de los vecinos en la Pi (1.40) -------------------------
# Antes vivian solo en el localStorage de cada navegador: otro navegador o cerrar
# sesion los dejaba vacios aunque el WIO estuviera recibiendo.
CHAT_FILE = Path(os.getenv('MESHCORE_CHAT_FILE', str(Path.home() / '.meshcore-chat.json')))
CANALES_FILE = CHAT_FILE.with_suffix('.canales')
CADUCA_FILE = CHAT_FILE.with_suffix('.caduca')
SORDO_FILE = CHAT_FILE.with_suffix('.sordo')     # ratos sin poder hablar con ningún WIO: {oyo, ratos: [[desde, hasta, mensajes que tenía guardados]], vacio: {wio: hora}}
AVISAR_FILE = CHAT_FILE.with_suffix('.avisar')   # avisar por ntfy de privados y menciones; apagado de fábrica
CADUCA_DIAS = (0, 30, 90, 180, 365)   # días que se guardan los mensajes; 0 = siempre (lo normal)
FICHAS_FILE = Path(os.getenv('MESHCORE_FICHAS_FILE', str(Path.home() / '.meshcore-fichas.json')))
FICHAS_MAX = 1000
VEC_FILE = Path(os.getenv('MESHCORE_VECINOS_FILE', str(Path.home() / '.meshcore-vecinos.json')))
CHAT_MAX = 2000    # mensajes de canales
PRIV_MAX = 1000    # los privados van aparte: un canal con mucho tráfico no los echa
VEC_MAX = 500


def _leer_json(path: Path, defecto):
    """Sin fichero, el valor por defecto. Uno roto se aparta y se tira de la copia; si no se puede leer
    (permisos, tarjeta), falla: dar «vacío» hacía que el siguiente mensaje borrase todo el historial."""
    for p in (path, path.with_name(path.name + '.bak')):
        try:
            return json.loads(p.read_text(encoding='utf-8'))
        except FileNotFoundError:
            continue
        except ValueError as exc:
            aparte = path.with_name(f'{p.name}.corrupto-{int(time.time())}')
            p.replace(aparte)
            print(f'{p.name} estaba roto ({exc}): apartado como {aparte.name}', flush=True)
    return defecto


def _escribir_json(path: Path, datos) -> None:
    _escribir(path, json.dumps(datos, separators=(',', ':')))


def _msg_limpio(e):
    """Un mensaje del chat con sus campos acotados; None si no vale."""
    if not isinstance(e, dict) or e.get('cls') not in ('in', 'out'):
        return None
    at = e.get('at')
    if not isinstance(at, (int, float)) or isinstance(at, bool):
        return None
    txt = lambda k, n: (str(e[k])[:n] if e.get(k) is not None else None)
    num = lambda k: (e[k] if isinstance(e.get(k), (int, float)) and not isinstance(e.get(k), bool) else None)
    # De quién es un privado: el principio de su clave y, en los míos, el nombre con el que se abrió la conversación.
    quien = {k: v for k, v in (('pk', txt('pk', 12)), ('a', txt('a', 80))) if v} if e.get('kind') == 'priv' else {}
    if txt('camino', 24):
        quien['camino'] = txt('camino', 24)
    return {**quien, 'rxat': num('rxat'), 'hops': num('hops'), 'snr': num('snr'), 'cls': e['cls'], 'who': txt('who', 80), 'text': str(e.get('text', ''))[:2000],
            'meta': txt('meta', 300), 'dedupKey': txt('dedupKey', 300), 'ack': txt('ack', 8), 'entregado': num('entregado'),
            'kind': str(e.get('kind') or 'out')[:12], 'at': int(at)}


def poner_caminos(mensajes: list, rx) -> int:
    """Apunta en cada mensaje los tres primeros repetidores por los que pasó: el primero está junto a quien escribe
    y dice de qué zona viene. Se casa por hora, señal y saltos, y se guarda porque el registro de radio dura días.

    El paquete suena antes de recoger el mensaje, nunca después. De lo que el WIO guardó sin conexión no hay paquete:
    buscarlo daba la ruta de otro que sonaba al recogerlos todos de golpe."""
    por = collections.defaultdict(list)
    for m in rx:
        if m.get('pt') in (2, 5) and m.get('path') and m.get('hs'):
            por[m.get('snr'), len(m['path']) // 2 // m['hs']].append(m)
    n = 0
    for e in mensajes:
        if e['cls'] != 'in' or not e.get('rxat') or not e.get('hops'):
            continue
        if e['rxat'] - e.get('at', e['rxat']) > 600_000:
            n += e.pop('camino', None) is not None   # las que se pusieron mal antes de la 1.64
            continue
        if e.get('camino'):
            continue
        cerca = [m for m in por[e.get('snr'), e['hops']] if -45 <= m['at'] - e['rxat'] / 1000 <= 2]
        if cerca:
            m = min(cerca, key=lambda m: abs(m['at'] - e['rxat'] / 1000))
            t = m['hs'] * 2
            e['camino'] = ' '.join(m['path'][i:i + t] for i in range(0, min(len(m['path']), 3 * t), t))
            n += 1
    return n


def repetidores_juntos(quiero: set, rx) -> dict:
    """Con qué repetidores va pegado cada uno de los pedidos en las rutas oídas: {hash: {vecino: veces}}.

    De un repetidor que no está en la agenda no se sabe dónde está, pero sí al lado de quién. Cada mensaje cuenta
    una vez aunque se oiga repetido, y los hash de un byte no valen: los comparten demasiados."""
    vistos, junto = set(), collections.defaultdict(collections.Counter)
    for m in rx:
        t = (m.get('hs') or 0) * 2
        if t < 4 or m.get('pt') not in (2, 5):
            continue
        p = [m['path'][i:i + t] for i in range(0, len(m.get('path') or ''), t)]
        for a, b in zip(p, p[1:]):
            for x, y in ((a, b), (b, a)):
                if x in quiero and x != y and (m.get('ph'), x, y) not in vistos:
                    vistos.add((m.get('ph'), x, y))
                    junto[x][y] += 1
    return {x: dict(c.most_common(12)) for x, c in junto.items()}


def _clave_msg(m):
    return (m['at'], m['kind'], m['who'], m['text'])


def leer_mensaje(b: bytes) -> dict | None:
    """Respuesta de SYNC_NEXT_MESSAGE: canal (8, y 17 con SNR) o privado (7, y 16 con SNR)."""
    u32 = lambda i: int.from_bytes(b[i:i + 4], 'little')
    saltos = lambda n: None if n == 255 else n & 63
    texto = lambda i: b[i:].decode('utf-8', 'replace').rstrip('\0')
    tipo = b[0] if b else None
    snr = int.from_bytes(b[1:2], 'little', signed=True) / 4 if tipo in (16, 17) else None
    d = b[3:] if tipo in (16, 17) else b   # los v3 llevan SNR y 2 bytes reservados delante
    b = bytes([0]) + d[1:]
    if tipo in (8, 17) and len(b) >= 8:
        return {'canal': b[1], 'saltos': saltos(b[2]), 'txt': b[3], 'ts': u32(4), 'texto': texto(8), 'snr': snr}
    if tipo in (7, 16) and len(b) >= 13:
        return {'de': b[1:7].hex(), 'saltos': saltos(b[7]), 'txt': b[8], 'ts': u32(9),
                'texto': texto(17 if b[8] == 2 else 13), 'snr': snr}
    return None


MENSAJES = (7, 8, 16, 17)   # los tipos que entiende leer_mensaje


AVISO_CADA = 60   # segundos entre avisos de mensajes al móvil


class Chat:
    """El historial vive aquí y no en cada navegador: todos ven lo mismo y lo borrado no vuelve."""

    def __init__(self):
        # Desde la hora en ms: tras reiniciar el gateway el contador nunca repite un número.
        self.seq = self.base = int(time.time() * 1000)
        self.cola: collections.deque = collections.deque()
        self.acuses: dict[str, int] = {}
        self._aviso, self._avisado, self._por_avisar = None, -1e9, {}

    def _novedad(self, item: dict):
        self.seq += 1
        self.cola.append({'seq': self.seq, **item})
        while len(self.cola) > 300:
            self.base = self.cola.popleft()['seq']

    def novedades(self, desde: int) -> dict:
        if not self.base <= desde <= self.seq:
            return {'seq': self.seq, 'resync': True, 'mensajes': []}
        return {'seq': self.seq, 'resync': False, 'mensajes': [m for m in self.cola if m['seq'] > desde]}

    def recibir(self, idx: int, nodo: str, mensajes: list, al_dia: bool = False, vacio: float = 0) -> int:
        """Guarda lo que ha dado el WIO. Lo que oyen dos WIO a la vez se apunta una sola vez.
        al_dia: el WIO no tenía nada atrasado, así que lo que da es de ahora aunque su remitente diga otra hora.
        vacio: cuándo se le vació la cola por última vez; lo que da ahora no puede ser de antes."""
        log = _leer_json(CHAT_FILE, [])
        nombres = None
        avisos_, nuevos = [], 0
        for m in mensajes:
            if m.get('txt') == 1:   # respuesta de consola de un repetidor: no es charla
                avisos_.append({'idx': idx, 'cli': True, 'de': m.get('de', ''), 'texto': m['texto']})
                continue
            ahora = time.time()
            # Un nodo con el reloj mal pondría su mensaje en 2024 o en el futuro.
            desde = ahora - 600 if al_dia else max(ahora - 30 * 86400, vacio - 600)
            ts = m['ts'] if desde < m['ts'] < ahora + 600 else int(ahora)
            clave = f"{'CHAN' if 'canal' in m else 'PRIV'}|{m['ts']}|{m['texto']}"
            if 'canal' in m:
                kind, who = f"chan{m['canal']}", f"Canal {m['canal']}"
            else:
                if nombres is None:
                    nombres = {c.get('pubkey', ''): c.get('name') for v in _leer_json(VEC_FILE, {}).values() for c in v.get('contacts', [])}
                kind, who = 'priv', next((n for k, n in nombres.items() if n and k.startswith(m['de'])), m['de'][:8])
            if any(e['kind'] == kind and e['text'] == m['texto'][:2000] and e['cls'] == 'in' and (kind != 'priv' or (e['who'] == who and e.get('pk', m['de']) == m['de']))
                   and (e.get('dedupKey') == clave or abs(e['at'] / 1000 - ts) <= (90 if len(m['texto']) >= 12 else 0)) for e in log[-300:]):
                continue
            snr = '' if m['snr'] is None else f" · SNR {m['snr']:g} dB".replace('.', ',')
            e = _msg_limpio({
                'cls': 'in', 'who': who, 'text': m['texto'], 'kind': kind, 'at': ts * 1000, 'rxat': int(ahora * 1000),
                'hops': m['saltos'], 'snr': m['snr'], 'dedupKey': clave, 'pk': m.get('de'),
                'meta': time.strftime('%d/%m/%Y, %H:%M:%S', time.localtime(ts)) + snr + ' · vía ' + nodo})
            poner_caminos([e], g.rx_log)
            log.append(e)
            avisos_.append({'idx': idx, 'entrada': e})
            nuevos += 1
        if nuevos:
            self._guardar(log)
        for a in avisos_:     # después de guardar: si falla, no se enseña algo que se va a esfumar
            self._novedad(a)
        self._avisar_movil([a['entrada'] for a in avisos_ if 'entrada' in a])
        return nuevos

    def _avisar_movil(self, entradas: list):
        """Quién escribe, nunca el texto: el aviso pasa por un servidor que puede no ser tuyo."""
        if not entradas or not avisos.url or not _leer_json(AVISAR_FILE, False):
            return
        mios = [str(s.get('name') or '').removeprefix('MeshCore-') for s in g.status.values()]
        de = []
        for e in entradas:
            if e['kind'] == 'priv':
                de.append(e['who'])
            elif any(n and f'@[{n}]' in e['text'] for n in mios):
                de.append(e['text'].partition(':')[0][:32] + ' (te menciona)')
        if not de:
            return
        # Uno por minuto como mucho: cualquiera que te mencione sin parar en un canal hacía sonar el móvil sin parar.
        self._por_avisar.update(dict.fromkeys(de))
        if self._aviso and not self._aviso.done():
            return

        async def manda():
            await asyncio.sleep(max(0, self._avisado + AVISO_CADA - time.monotonic()))
            nombres, self._por_avisar, self._avisado = list(self._por_avisar), {}, time.monotonic()
            resto = f' y {len(nombres) - 5} más' if len(nombres) > 5 else ''
            with contextlib.suppress(Exception):
                await avisos._enviar('Mensaje de ' + ', '.join(nombres[:5]) + resto, 'speech_balloon')
        self._aviso = asyncio.ensure_future(manda())

    def anadir(self, entradas: list) -> int:
        """Lo que manda un navegador (sus envíos), sin duplicar; los demás navegadores se enteran."""
        log = _leer_json(CHAT_FILE, [])
        vistos, nuevas = {_clave_msg(m) for m in log}, []
        for m in entradas:
            if _clave_msg(m) in vistos:
                continue
            vistos.add(_clave_msg(m))
            if m['ack'] in self.acuses:   # el acuse puede llegar antes que esto
                m['entregado'] = self.acuses[m['ack']]
            log.append(m)
            nuevas.append(m)
        n = self._guardar(log)
        caben = {id(m) for m in self._recorta(log)}   # uno más viejo que todo lo guardado no es novedad
        nuevas = [m for m in nuevas if id(m) in caben]
        if any(m['cls'] == 'in' for m in nuevas):   # un navegador solo sube lo suyo: esto es una copia que se recupera, y no se anuncia
            self._releer()
        else:
            for m in nuevas:
                self._novedad({'entrada': m})
        return n

    def entregado(self, ack: str, ms: int):
        self.acuses[ack] = ms
        while len(self.acuses) > 200:
            self.acuses.pop(next(iter(self.acuses)))
        log = _leer_json(CHAT_FILE, [])
        for e in log[-300:]:
            if e.get('ack') == ack:
                e['entregado'] = ms
                self._guardar(log)
                self._novedad({'ack': ack, 'entregado': ms})

    def _releer(self):
        """Quien pida novedades desde antes de esto tiene que volver a leer /chat entero."""
        self.cola.clear()
        self.seq += 1
        self.base = self.seq

    def borrar(self, quita, hasta: float | None = None) -> int:
        """hasta (ms): los navegadores tiran sus envíos sin subir anteriores a eso; sin decirlo, ahora."""
        log = _leer_json(CHAT_FILE, [])
        quedan = [e for e in log if not quita(e)]
        self._guardar(quedan)
        for p in CHAT_FILE.parent.glob(CHAT_FILE.name + '.*'):   # la copia y los rotos también lo tienen
            if p.name.endswith('.bak') or '.corrupto-' in p.name:
                p.unlink()
        marca = CHAT_FILE.with_suffix('.borrado')
        _escribir_json(marca, max(_leer_json(marca, 0), int(time.time() * 1000 if hasta is None else hasta)))
        self._releer()
        return len(log) - len(quedan)

    def caducar(self) -> int:
        """Borra lo más viejo que el plazo elegido en Gestión → Datos. Sin plazo no toca nada."""
        dias = _leer_json(CADUCA_FILE, 0)
        if dias not in CADUCA_DIAS[1:]:
            return 0
        limite = (time.time() - dias * 86400) * 1000
        viejo = lambda e: e['at'] < limite
        return self.borrar(viejo, limite) if any(map(viejo, _leer_json(CHAT_FILE, []))) else 0

    @staticmethod
    def _recorta(log) -> list:
        # Se ordena antes de cortar: si no, uno viejo recién llegado echaba a otro más nuevo.
        log = sorted(log, key=lambda m: m['at'])
        privados = [m for m in log if m['kind'] == 'priv'][-PRIV_MAX:]
        return sorted([m for m in log if m['kind'] != 'priv'][-CHAT_MAX:] + privados, key=lambda m: m['at'])

    @staticmethod
    def _guardar(log) -> int:
        log = Chat._recorta(log)
        copia = CHAT_FILE.with_name(CHAT_FILE.name + '.bak')
        if CHAT_FILE.exists() and (not copia.exists() or time.time() - copia.stat().st_mtime > 86400):
            shutil.copyfile(CHAT_FILE, copia)
            _privado(copia)
        _escribir_json(CHAT_FILE, log)
        return len(log)


chat = Chat()


class Cuidador:
    """Atiende a los WIO aunque no haya ningún navegador abierto: al conectar los saluda y los pone
    en hora (al apagarse pierden el reloj), y recoge los mensajes en cuanto llegan. Antes lo hacía
    el panel: con dos abiertos cada mensaje salía solo en uno, y sin ninguno se quedaban en el nodo."""

    HORA_CADA = 6 * 3600
    CONTACTOS_CADA = 6 * 3600
    CONTACTOS_PRISA = 1800   # si se oye a alguien que no está en la copia de la agenda
    REPASO = 120   # por si se perdió un aviso
    SORDO_MIN = 1200   # más de esto sin hablar con ningún WIO se dice en el chat; siempre por encima de SORDO_CADA
    SORDO_CADA = 900

    def __init__(self):
        self.avisar = asyncio.Event()
        self.hora: dict[int, float] = {}      # sin entrada = recién conectado
        self.repaso: dict[int, float] = {}
        self.espera: dict[int, float] = {}
        self.contactos: dict[int, float] = {}  # cuándo toca mirar la agenda
        self.pendientes: dict[int, list] = {}  # sacados del nodo y aún sin guardar
        self.prisa: set[int] = set()           # agendas cuya copia se sabe vieja
        s = _leer_json(SORDO_FILE, {})
        self.oyo, self.ratos, self._oyo_guardado = s.get('oyo', 0), s.get('ratos', []), s.get('oyo', 0)
        self.vacio = s.get('vacio', {})        # por WIO: última vez que se le vació la cola
        self.sacados: dict[int, int] = {}      # por WIO: mensajes sacados desde la última vez que se le vació

    def oye(self, ahora: float, guardaba: int = 0):
        """Un WIO acaba de contestar. Si llevaba rato sin hacerlo ninguno (PC dormido, puente o WIO apagado), se apunta:
        si el WIO estaba apagado, el chat no puede hacer como si nadie hubiera hablado. Con cuántos mensajes guardaba:
        le caben 256 y, llena la memoria, tira los más antiguos sin decirlo."""
        rato = self.oyo and ahora - self.oyo > self.SORDO_MIN
        if rato:
            self.ratos = (self.ratos + [[int(self.oyo), int(ahora), guardaba]])[-100:]
        self.oyo = max(self.oyo, ahora)
        if rato or self.oyo - self._oyo_guardado > self.SORDO_CADA:
            self.guardar_oye()

    def guardar_oye(self):
        with contextlib.suppress(OSError):   # con la tarjeta llena, primero los mensajes
            _escribir_json(SORDO_FILE, {'oyo': int(self.oyo), 'ratos': self.ratos, 'vacio': self.vacio})
            self._oyo_guardado = self.oyo

    def releer(self, idx: int):
        if idx not in self.prisa:
            self.prisa.add(idx)
            self.contactos.pop(idx, None)

    def tardio(self, idx: int, raw: bytes):
        """Un mensaje que llegó cuando ya no se esperaba su respuesta."""
        m = leer_mensaje(raw)
        if m:
            self.pendientes.setdefault(idx, []).append(m)
            self.avisar.set()

    def volcar(self, idx: int):
        lote = self.pendientes.get(idx)
        if lote:
            chat.recibir(idx, str(g.status[idx].get('name') or f'WIO{idx}').removeprefix('MeshCore-'), lote,
                         al_dia=idx in self.repaso, vacio=self.vacio.get(str(idx), 0))
            self.pendientes[idx] = []

    async def atender(self, idx: int):
        if not g.status[idx].get('connected'):
            for d in (self.hora, self.repaso, self.espera, self.contactos):
                d.pop(idx, None)
            with contextlib.suppress(Exception):
                self.volcar(idx)
            return
        ahora = time.time()
        if ahora < self.espera.get(idx, 0):
            return
        try:
            self.volcar(idx)
            if idx not in self.hora:
                await g.command(idx, bytes([0x16, 0x03]))   # versión 3: los mensajes traen SNR
                await g.command(idx, APP_START)
                await self.leer_canales(idx)
            if ahora - self.hora.get(idx, 0) > self.HORA_CADA:
                h = await poner_en_hora(idx)
                self.hora[idx] = ahora
                if h['ajustada']:
                    print(f"WIO{idx}: reloj corregido ({h['desvio_s']} s)", flush=True)
            if g.messages_waiting[idx] or ahora - self.repaso.get(idx, 0) > self.REPASO:
                g.messages_waiting[idx] = False
                await self.recoger(idx)
                self.repaso[idx] = ahora
                self.vacio[str(idx)] = int(ahora)
                self.oye(ahora, self.sacados.pop(idx, 0))
        except Exception as exc:
            self.espera[idx] = ahora + 20
            self.repaso.pop(idx, None)
            print(f'WIO{idx}: no atiende ({str(exc) or type(exc).__name__}), se reintenta', flush=True)
            return
        if ahora > self.contactos.get(idx, 0):
            self.contactos[idx] = ahora + 600    # si falla, los mensajes no esperan por esto
            try:
                self.contactos[idx] = await self.leer_contactos(idx)
            except Exception as exc:
                print(f'WIO{idx}: no ha dado los contactos ({str(exc) or type(exc).__name__})', flush=True)

    async def leer_contactos(self, idx: int) -> float:
        """Guarda la agenda del WIO si la copia es vieja; antes solo se guardaba con un panel abierto.
        Devuelve cuándo toca volver a mirar."""
        guardado = (_leer_json(VEC_FILE, {}).get(str(idx)) or {}).get('ts', 0) / 1000
        ahora = time.time()
        cada = self.CONTACTOS_PRISA if idx in self.prisa else self.CONTACTOS_CADA
        if not 0 <= ahora - guardado < cada:
            await copiar_agenda(idx)
            self.prisa.discard(idx)
            return ahora + self.CONTACTOS_CADA
        return guardado + cada

    async def leer_canales(self, idx: int):
        """Los nombres de los canales que tiene el WIO. La clave viene en la misma respuesta y no sale de aquí."""
        nombres = {}
        for n in range(8):   # ponytail: el firmware admite hasta 40; subirlo si alguien usa más de 8
            r = await g.command(idx, bytes([0x1F, n]))
            if not r or r[0] != 18:
                break
            nombre = r[2:34].split(b'\0')[0].decode('utf-8', 'replace').strip()
            if nombre:
                nombres[str(n)] = nombre
        if nombres:
            canales = _leer_json(CANALES_FILE, {})
            canales[str(idx)] = nombres
            _escribir_json(CANALES_FILE, canales)

    async def recoger(self, idx: int):
        self.volcar(idx)     # si no se puede guardar falla aquí y no se saca nada más: el nodo hace de almacén
        try:
            for _ in range(300):
                r = await g.command(idx, bytes([0x0A]))
                if not r or r[0] in (0x0A, 1):   # no hay más, o error
                    break
                self.sacados[idx] = self.sacados.get(idx, 0) + 1
                m = leer_mensaje(r)   # None: un tipo que el panel no usa; el nodo ya lo ha sacado de su cola
                if m:
                    self.pendientes.setdefault(idx, []).append(m)
                if len(self.pendientes.get(idx, ())) >= 20:
                    self.volcar(idx)
        finally:
            # Lo sacado del nodo ya no está en él: se guarda aunque el resto falle.
            self.volcar(idx)

    async def loop(self):
        repasado = 0.0
        reloj = time.time() - time.monotonic()
        while True:
            salto = time.time() - time.monotonic() - reloj
            if abs(salto) > 5:
                # La Pi arranca con la hora atrasada hasta que hay red: lo que se le puso al WIO antes no vale.
                reloj += salto
                self.hora = {i: 1.0 for i in self.hora}   # 1.0 = saludado, pero hay que ponerlo en hora ya
                self.espera.clear()
            if time.time() - repasado > 3600:
                repasado = time.time()
                with contextlib.suppress(Exception):
                    chat.caducar()
            self.avisar.clear()
            if not hora_sin_poner():   # lo recogido ahora se quedaría con una hora falsa; el WIO lo guarda
                for idx in CHANNELS:
                    await self.atender(idx)
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(self.avisar.wait(), 3)


cuidador = Cuidador()


async def chat_get(req):
    await guard(req)
    log, seq = _leer_json(CHAT_FILE, []), chat.seq
    situados = [c['pubkey'] for c in [c for v in _leer_json(VEC_FILE, {}).values() for c in v.get('contacts', [])] + aire.lista()
                if c.get('advType') != 1 and (c.get('lat') or c.get('lon'))]
    quiero = {h for e in log for h in e.get('camino', '').split() if len(h) >= 4}
    quiero -= {k[:n] for k in situados for n in (4, 6)}
    juntos = await asyncio.to_thread(repetidores_juntos, quiero, list(g.rx_log)) if quiero else {}
    r = web.json_response({'ok': True, 'log': log, 'seq': seq, 'juntos': juntos, 'sordo': cuidador.ratos,
                           'canales': _leer_json(CANALES_FILE, {}), 'caduca': _leer_json(CADUCA_FILE, 0),
                           'avisar': bool(_leer_json(AVISAR_FILE, False)) if avisos.url else None,
                           'borrado': _leer_json(CHAT_FILE.with_suffix('.borrado'), 0)})
    r.enable_compression()   # con el historial lleno pasa de 800 KB
    return r


async def mensajes_get(req):
    """Lo nuevo desde un número de secuencia; resync = vuelve a leer /chat entero."""
    await guard(req)
    try:
        desde = int(req.query.get('desde', ''))
    except ValueError:
        raise web.HTTPBadRequest(text='falta «desde»')
    return web.json_response({'ok': True, 'sordo': cuidador.ratos[-1][1] if cuidador.ratos else 0, **chat.novedades(desde)})


async def chat_post(req):
    """Anade mensajes nuevos sin duplicar los que ya estan."""
    await guard(req)
    body = await cuerpo(req)
    nuevos = [m for m in (_msg_limpio(e) for e in lista(body, 'entries')[:CHAT_MAX]) if m]
    return web.json_response({'ok': True, 'n': chat.anadir(nuevos)})


async def chat_borrar(req):
    """Borra una conversación ({conv}, y {pk} si hay dos que se llaman igual), un canal ({canal}) o todo ({todo: true}).

    Antes el navegador mandaba su copia (300 mensajes) y sustituía el historial (2000)."""
    await guard(req)
    body = await cuerpo(req)
    conv, canal, pk = body.get('conv'), body.get('canal'), body.get('pk')
    if isinstance(conv, str) and conv:
        quien = lambda e: e['who'] if e['cls'] == 'in' else e.get('a') or (e['meta'] or '').rpartition('· a ')[2].strip()
        quita = lambda e: e['kind'] == 'priv' and quien(e) == conv and (pk is None or (e.get('pk') or '') == pk)
    elif isinstance(canal, str) and re.fullmatch(r'chan\d{1,2}', canal):
        quita = lambda e: e['kind'] == canal
    elif body.get('todo') is True:
        quita = lambda e: True
    else:
        raise web.HTTPBadRequest(text='di qué borrar: conv, canal o todo')
    return web.json_response({'ok': True, 'borrados': chat.borrar(quita)})


async def chat_avisar(req):
    """Avisar por ntfy de los privados y las menciones: {on}."""
    await guard(req)
    on = (await cuerpo(req)).get('on')
    if not isinstance(on, bool):
        raise web.HTTPBadRequest(text='falta «on» (true o false)')
    _escribir_json(AVISAR_FILE, on)
    return web.json_response({'ok': True, 'on': on})


async def chat_caducidad(req):
    """Cuántos días se guardan los mensajes ({dias}); lo que ya pase del plazo se borra al momento."""
    await guard(req)
    dias = (await cuerpo(req)).get('dias')
    if isinstance(dias, bool) or dias not in CADUCA_DIAS:
        raise web.HTTPBadRequest(text='días no válidos: ' + ', '.join(map(str, CADUCA_DIAS)))
    _escribir_json(CADUCA_FILE, dias)
    chat._releer()   # los demás navegadores ven el plazo nuevo
    return web.json_response({'ok': True, 'dias': dias, 'borrados': chat.caducar()})


def _contacto_limpio(c):
    if not isinstance(c, dict):
        return None
    out = {}
    for k, v in list(c.items())[:20]:
        if isinstance(v, str):
            v = v[:100]
        elif v is not None and not isinstance(v, (bool, int, float)):
            continue
        out[str(k)[:30]] = v
    return out


VISTOS_FILE = VEC_FILE.with_suffix('.vistos')   # {principio de la clave: cuándo se oyó por primera vez; 0 = ya estaba}


def _nodos_nuevos() -> dict:
    """Los que se oyeron por primera vez en los últimos 7 días."""
    aire.apuntar()
    return {k: t for k, t in _leer_json(VISTOS_FILE, {}).items() if t > time.time() - 7 * 86400}


def _apuntar_vistos(contactos: list, estreno: bool):
    """estreno: primera lista de ese WIO. Lo que ya traía en la agenda no es nuevo."""
    vistos = _leer_json(VISTOS_FILE, None)
    if vistos is None:   # la primera vez, lo que ya está en las agendas cuenta como visto
        vistos = {str(c.get('pubkey') or '')[:12]: 0 for v in _leer_json(VEC_FILE, {}).values() for c in v.get('contacts', [])}
    faltan = [k for k in dict.fromkeys(str(c.get('pubkey') or '')[:12] for c in contactos) if k and k not in vistos]
    if faltan:
        cuando = 0 if estreno else int(time.time())
        vistos.update(dict.fromkeys(faltan, cuando))
        _escribir_json(VISTOS_FILE, dict(list(vistos.items())[-5000:]))


class Aire:
    """Los nodos que se oyen por radio, estén o no en la agenda de un WIO (que se llena a los 350).
    Se apunta solo, también con el panel cerrado, y con la hora de aquí: la del anuncio la pone el reloj del otro."""

    MAX = 1000

    def __init__(self):
        self.nodos: dict[str, dict] = _leer_json(AIRE_FILE, {})   # por orden: el último oído, al final
        self._volcado, self._sucio = time.time(), False
        self._nuevos: dict[str, bool] = {}   # {clave: estreno} oídos por primera vez y aún sin apuntar en el disco

    def oir(self, m: dict, c: bytes):
        a = meshcore_anuncio.leer(c)
        if not a:
            return
        ahora, saltos = int(m['at']), len(m['path']) // 2 // m['hs']
        pk = a.pop('pubkey')
        v = self.nodos.pop(pk, None)
        if v and ahora - v['lastAdvert'] < 600:    # copia del mismo anuncio por otro camino: vale el más corto
            saltos = min(saltos, v['hops'])
        self.nodos[pk] = {**a, 'hops': saltos, 'idx': m['idx'], 'lastAdvert': ahora}
        while len(self.nodos) > self.MAX:
            del self.nodos[next(iter(self.nodos))]
        self._sucio = True
        if agendas.get(m['idx']) and pk not in agendas[m['idx']]:
            cuidador.releer(m['idx'])    # lo normal es que el WIO lo acabe de guardar: sin esto salía «sin guardar» horas
        if v is None:
            # Nuevo de verdad: ni en el registro de radio (que lleva semanas) ni con el registro recién empezado.
            log = g.rx_log
            self._nuevos[pk] = bool(len(log) < RX_LOG_MAX and (not log or log[0].get('at', 0) > ahora - 2 * 86400)
                            or any(x.get('pt') == ANUNCIO and x.get('ph') == pk[:8] for x in log))
        # Nunca en cada anuncio: con claves inventadas, un extraño haría escribir en la tarjeta sin parar.
        if time.time() - self._volcado > 60:
            self.volcar()

    def apuntar(self):
        nuevos, self._nuevos = self._nuevos, {}
        for estreno in (True, False):
            _apuntar_vistos([{'pubkey': k} for k, e in nuevos.items() if e is estreno], estreno)

    def volcar(self):
        self.apuntar()
        if self._sucio:
            _escribir_json(AIRE_FILE, self.nodos)
            self._volcado, self._sucio = time.time(), False

    def olvidar(self):
        self.nodos, self._sucio = {}, False
        AIRE_FILE.unlink(missing_ok=True)
        self._nuevos.clear()

    def lista(self) -> list:
        return [{'pubkey': k, **{c: x for c, x in v.items() if c != 'ts'}} for k, v in self.nodos.items()]


AIRE_FILE = VEC_FILE.with_suffix('.aire')
aire = Aire()
agendas: dict[int, set] = {int(i): {c.get('pubkey') for c in v.get('contacts', [])} for i, v in _leer_json(VEC_FILE, {}).items()}


async def vecinos_get(req):
    await guard(req)
    r = web.json_response({'ok': True, 'vecinos': _leer_json(VEC_FILE, {}), 'nuevos': _nodos_nuevos(), 'aire': aire.lista()})
    r.enable_compression()
    return r


async def copiar_agenda(idx: int) -> set:
    """Lee la agenda del WIO, guarda la copia y devuelve las claves que tiene."""
    tramas = await g.command(idx, bytes([0x04]), timeout=30, stream_until={4})
    lista_ = [leer_contacto(f) for f in tramas if f[:1] == b'\x03' and len(f) >= 144]
    if lista_:
        guardar_vecinos(idx, lista_)
    return {c['pubkey'] for c in lista_}


async def wio_anadir_contacto(req):
    """ADD_UPDATE_CONTACT (0x09) con un nodo oído por radio: sin estar en la agenda del WIO no se le puede escribir.
    No emite nada. La hora es la del propio anuncio: con otra, el WIO daría por viejos los siguientes.
    Con la agenda llena no se manda: si tiene puesto reemplazar, el WIO echaría al más antiguo sin decir a quién."""
    await guard(req)
    idx, pk = int(req.match_info['idx']), str((await cuerpo(req)).get('pubkey'))
    n = aire.nodos.get(pk)
    if not n:
        raise web.HTTPNotFound(text='ese nodo no se ha oído por radio')
    trama_ = (b'\x09' + bytes.fromhex(pk) + bytes([n['advType'], 0, 0xFF]) + bytes(64)   # 0xFF: ruta sin conocer
              + n['name'].encode()[:31].decode('utf-8', 'ignore').encode().ljust(32, b'\0')
              + struct.pack('<Iii', n['ts'], round(n['lat'] * 1e6), round(n['lon'] * 1e6)))
    try:
        tiene = await copiar_agenda(idx)
        if pk in tiene:
            return web.json_response({'ok': True, 'ya': True})
        if len(tiene) >= parse_device_info(await g.command(idx, bytes([0x16, 0x03]))).get('max_contactos', 1 << 16):
            return web.json_response({'ok': False, 'llena': True})
        r = await g.command(idx, trama_)
    except Exception as exc:
        raise fallo(exc)
    if r[:1] != b'\x00':
        return web.json_response({'ok': False, 'llena': r[:2] == b'\x01\x03'})
    return web.json_response({'ok': True})


def leer_contacto(f: bytes) -> dict:
    """Una trama CONTACT (3) con los mismos campos que parseContact() en el panel."""
    lat, lon = struct.unpack_from('<ii', f, 136)
    # Vale la hora que apuntó el WIO al oírlo; la del anuncio la pone el reloj del otro nodo, que a menudo está mal. 0: no se sabe.
    horas = (int.from_bytes(f[144:148], 'little'), int.from_bytes(f[132:136], 'little'))
    return {'pubkey': f[1:33].hex(), 'advType': f[33], 'hops': None if f[35] == 255 else f[35] & 0x3F,
            'name': f[100:132].split(b'\0')[0].decode('utf-8', 'replace'),
            'lastAdvert': next((t for t in horas if 1735689600 < t < time.time() + 120), 0), 'lat': lat / 1e6, 'lon': lon / 1e6}


def guardar_vecinos(idx: int, contactos: list, ts: int | None = None):
    datos = _leer_json(VEC_FILE, {})
    if contactos:   # antes de guardar la lista: compara con lo que había
        # Tras más de dos días sin leer esa agenda no se sabe cuándo entró cada uno: no son novedad de hoy.
        v = datos.get(str(idx)) or {}
        aire.apuntar()   # antes: lo recién oído por radio no es «lo que ya traía la agenda»
        _apuntar_vistos(contactos, not v.get('contacts') or (v.get('ts') or 0) / 1000 < time.time() - 2 * 86400)
    datos[str(idx)] = {'ts': int(time.time() * 1000) if ts is None else ts, 'contacts': contactos}
    _escribir_json(VEC_FILE, datos)
    agendas[idx] = {c.get('pubkey') for c in contactos}
    if not any(v.get('contacts') for v in datos.values()):   # se borraron los contactos: tampoco queda esto
        VISTOS_FILE.unlink(missing_ok=True)
        aire.olvidar()


async def vecinos_put(req):
    await guard(req)
    idx = int(req.match_info['idx'])
    body = await cuerpo(req)
    contactos = [c for c in (_contacto_limpio(c) for c in lista(body, 'contacts')[:VEC_MAX]) if c]
    ts = body.get('ts')
    guardar_vecinos(idx, contactos, int(ts) if isinstance(ts, (int, float)) and not isinstance(ts, bool) else None)
    return web.json_response({'ok': True, 'n': len(contactos), 'nuevos': _nodos_nuevos(), 'aire': aire.lista()})


async def fichas(req):
    """Lo que apuntas tú de cada nodo: apodo, nota, favorito y oculto. No sale de aquí."""
    await guard(req)
    return web.json_response({'ok': True, 'fichas': _leer_json(FICHAS_FILE, {})})


async def ficha_put(req):
    """Cambia solo los campos que lleguen; una ficha sin nada se borra."""
    await guard(req)
    pk, b = req.match_info['pk'].lower(), await cuerpo(req)
    datos = _leer_json(FICHAS_FILE, {})
    f = dict(datos.get(pk, {}))
    for campo, largo in (('apodo', 32), ('nota', 500)):
        if campo in b:
            if not isinstance(b[campo], str):
                raise web.HTTPBadRequest(text=f'«{campo}» tiene que ser texto')
            quita = r'[\s\x00-\x1f\x7f]+' if campo == 'apodo' else r'[\x00-\x09\x0b-\x1f\x7f]+'
            f[campo] = re.sub(quita, ' ', b[campo]).strip()[:largo]
    for campo in ('fav', 'oculto'):
        if campo in b:
            if not isinstance(b[campo], bool):
                raise web.HTTPBadRequest(text=f'«{campo}» tiene que ser true o false')
            f[campo] = b[campo]
    f = {k: v for k, v in f.items() if v}
    if f and pk not in datos and len(datos) >= FICHAS_MAX:
        raise web.HTTPBadRequest(text=f'ya hay {FICHAS_MAX} fichas')
    datos.pop(pk, None)
    if f:
        datos[pk] = f
    _escribir_json(FICHAS_FILE, datos)
    return web.json_response({'ok': True, 'ficha': f})


async def dispositivos(req):
    await guard(req)
    return web.json_response({'ok': True, 'devices': cargar_dispositivos(), 'max': len(CHANNELS)})


async def dispositivo_set(req):
    """Añade o cambia el dispositivo de un hueco: nombre BLE y, opcional, dirección."""
    await guard(req)
    idx = int(req.match_info['idx'])
    body = await cuerpo(req)
    name = str(body.get('name', '')).strip()[:40]
    addr = str(body.get('address', '')).strip().upper()
    if not name or not re.fullmatch(r'[\w .\-]+', name):
        raise web.HTTPBadRequest(text='nombre no válido')
    if addr and not _MAC.match(addr):
        raise web.HTTPBadRequest(text='dirección BLE no válida (AA:BB:CC:DD:EE:FF)')
    d = cargar_dispositivos()
    d[str(idx)] = {'name': name, **({'address': addr} if addr else {})}
    guardar_dispositivos(d)
    await _enviar_config()
    return web.json_response({'ok': True, 'devices': d})


async def dispositivo_del(req):
    await guard(req)
    idx = int(req.match_info['idx'])
    d = cargar_dispositivos()
    d.pop(str(idx), None)
    guardar_dispositivos(d)
    await _enviar_config()
    return web.json_response({'ok': True, 'devices': d})


async def _enviar_config():
    if g.ws:
        await g.a_todos({'op': 'config', 'devices': cargar_dispositivos()})


# ---- Ajustes del dispositivo (1.37) ----------------------------------------
# Opcodes del companion: GET_DEVICE_TIME 5 (-> 9 + u32), SET_DEVICE_TIME 6,
# SET_ADVERT_NAME 8, SET_RADIO_PARAMS 11, SET_RADIO_TX_POWER 12, SET_ADVERT_LATLON 14.
# Respuesta 0 = OK, 1 = error. El panel NO manda estas tramas en crudo por
# /command (403): solo por /hora y /ajuste, que validan los valores.
DRIFT_MAX_S = 30
BW_VALIDOS = {62500, 125000, 250000, 500000}


def validar_ajuste(body: dict) -> list[tuple[str, bytes]]:
    """Convierte los cambios pedidos en tramas, o lanza ValueError con el motivo."""
    tramas: list[tuple[str, bytes]] = []
    if 'nombre' in body:
        nombre = str(body['nombre']).strip()
        raw = nombre.encode('utf-8')
        if not 1 <= len(raw) <= 31 or any(ord(c) < 32 for c in nombre):
            raise ValueError('el nombre tiene que tener de 1 a 31 bytes y sin caracteres de control')
        tramas.append(('nombre', bytes([0x08]) + raw))
    if 'lat' in body or 'lon' in body:
        try:
            lat, lon = float(body['lat']), float(body['lon'])
        except (KeyError, TypeError, ValueError):
            raise ValueError('lat y lon van juntas y tienen que ser números')
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError('coordenadas fuera de rango')
        tramas.append(('coordenadas', bytes([0x0E]) + int(round(lat * 1e6)).to_bytes(4, 'little', signed=True)
                       + int(round(lon * 1e6)).to_bytes(4, 'little', signed=True)))
    if 'tx_power' in body:
        try:
            tx = int(body['tx_power'])
        except (TypeError, ValueError):
            raise ValueError('la potencia tiene que ser un número entero')
        if not 1 <= tx <= 22:
            raise ValueError('potencia fuera de rango (1 a 22 dBm)')
        tramas.append(('potencia', bytes([0x0C, tx])))
    radio = body.get('radio')
    if radio is not None:
        if not isinstance(radio, dict):
            raise ValueError('radio tiene que ser un objeto')
        try:
            freq = round(float(radio['freq']) * 1000)   # MHz -> kHz
            bw = round(float(radio['bw']) * 1000)       # kHz -> Hz
            sf, cr = int(radio['sf']), int(radio['cr'])
        except (KeyError, TypeError, ValueError):
            raise ValueError('radio necesita freq (MHz), bw (kHz), sf y cr')
        lo, hi = (863000, 870000) if os.getenv('MESHCORE_BANDA_LIBRE') == '1' else (869400, 869650)
        if not (lo <= freq - bw / 2000 and freq + bw / 2000 <= hi):
            raise ValueError(f'la señal se sale de {lo / 1000:g}-{hi / 1000:g} MHz con ese ancho '
                             '(sub-banda de 500 mW y 10 %; MESHCORE_BANDA_LIBRE=1 abre 863-870)')
        if bw not in BW_VALIDOS:
            raise ValueError('ancho de banda no válido (62.5, 125, 250 o 500 kHz)')
        if not (5 <= sf <= 12 and 5 <= cr <= 8):
            raise ValueError('SF de 5 a 12 y CR de 5 a 8')
        tramas.append(('radio', bytes([0x0B]) + freq.to_bytes(4, 'little') + bw.to_bytes(4, 'little') + bytes([sf, cr])))
    if not tramas:
        raise ValueError('no hay nada que cambiar')
    return tramas


async def poner_en_hora(idx: int) -> dict:
    """Pone en hora el WIO si va más de DRIFT_MAX_S segundos desviado: con el reloj viejo, los
    demás descartan sus mensajes por repetidos."""
    r = await g.command(idx, bytes([0x05]))
    if not r or r[0] != 0x09 or len(r) < 5:
        raise RuntimeError('respuesta de hora inesperada')
    dev = int.from_bytes(r[1:5], 'little')
    ahora = int(time.time())
    out = {'ok': True, 'dispositivo': dev, 'servidor': ahora, 'desvio_s': dev - ahora, 'ajustada': False}
    if abs(dev - ahora) > DRIFT_MAX_S:
        r2 = await g.command(idx, bytes([0x06]) + ahora.to_bytes(4, 'little'))
        if r2[:1] == b'\x00':
            out['ajustada'] = True
        else:
            out['motivo'] = 'el nodo no acepta esa hora (suele rechazar retroceder el reloj)'
    return out


async def wio_hora(req):
    await guard(req)
    try:
        return web.json_response(await poner_en_hora(int(req.match_info['idx'])))
    except Exception as exc:
        raise fallo(exc)


async def leer_agenda(idx: int) -> dict:
    """GET_AUTOADD_CONFIG (0x3B): bit 0 = con la agenda llena, reemplaza al que lleva más sin oírse."""
    r = await g.command(idx, bytes([0x3B]))
    if len(r) < 3 or r[0] != 25:
        raise RuntimeError('este firmware no tiene ese ajuste')
    return {'ok': True, 'reemplazar': bool(r[1] & 1), 'config': r[1], 'saltos': r[2]}


async def wio_agenda(req):
    await guard(req)
    try:
        return web.json_response(await leer_agenda(int(req.match_info['idx'])))
    except Exception as exc:
        raise fallo(exc)


async def wio_agenda_set(req):
    """Activa o quita el reemplazo. Al activarlo, tu repetidor queda como favorito: esos no se reemplazan."""
    await guard(req)
    idx = int(req.match_info['idx'])
    on = (await cuerpo(req)).get('reemplazar')
    if not isinstance(on, bool):
        raise web.HTTPBadRequest(text='falta «reemplazar» (true o false)')
    try:
        antes = await leer_agenda(idx)
        if on and monitor.target:
            mio = hexpad(monitor.target['pubkey'], 32)
            for f in await g.command(idx, bytes([0x04]), timeout=30, stream_until={4}):
                # La trama de contacto y ADD_UPDATE_CONTACT (9) llevan los campos en el mismo orden.
                if f[:1] == b'\x03' and f[1:33] == mio and len(f) >= 148 and not f[34] & 1:
                    await g.command(idx, bytes([9]) + f[1:34] + bytes([f[34] | 1]) + f[35:148])
        r = await g.command(idx, bytes([0x3A, antes['config'] | 1 if on else antes['config'] & ~1, antes['saltos']]))
        if r[:1] != b'\x00':
            raise RuntimeError('el WIO no ha aceptado el cambio')
        return web.json_response(await leer_agenda(idx))
    except Exception as exc:
        raise fallo(exc)


def parse_device_info(r: bytes) -> dict:
    """RESP_DEVICE_INFO (0x0D): versión, fecha de compilación, fabricante/modelo y versión.
    El PIN BLE (bytes 4-7) no se devuelve nunca."""
    if not r or r[0] != 0x0D or len(r) < 2:
        raise ValueError('respuesta de modelo inesperada')
    txt = lambda b: b.split(b'\x00', 1)[0].decode('utf-8', 'replace').strip()
    out = {'fw_code': r[1]}
    if len(r) >= 4:
        out['max_contactos'] = r[2] * 2
        out['max_canales'] = r[3]
    if len(r) > 8:
        out['compilado'] = txt(r[8:20])
        out['modelo'] = txt(r[20:60])
        out['version'] = txt(r[60:80])
        out['path_hash_mode'] = r[81] if len(r) > 81 and r[81] in (0, 1, 2) else None   # 0=1 byte, 1=2, 2=3
    return out


BORRAR_MAX = 400


def claves_a_borrar(lista) -> list:
    """Valida la lista de claves públicas (64 hex) que el panel quiere quitar de la agenda del WIO."""
    if not isinstance(lista, list) or not lista or len(lista) > BORRAR_MAX:
        raise ValueError(f'hay que mandar de 1 a {BORRAR_MAX} claves')
    out = []
    for k in lista:
        if not isinstance(k, str) or not re.fullmatch(r'[0-9a-f]{64}', k):
            raise ValueError('clave pública no válida')
        out.append(bytes.fromhex(k))
    return out


async def wio_borrar_contactos(req):
    """REMOVE_CONTACT (0x0F) de cada clave: libera sitio en la agenda del WIO (el nodo se vuelve a guardar si vuelve a anunciarse).
    Exige confirmación y se para si fallan 3 seguidas."""
    await guard(req)
    idx = int(req.match_info['idx'])
    body = await cuerpo(req)
    if body.get('confirmed') is not True:
        raise web.HTTPConflict(text='falta confirmar el borrado')
    try:
        claves = claves_a_borrar(body.get('pubkeys'))
    except ValueError as exc:
        raise web.HTTPBadRequest(text=str(exc))
    borrados = fallos = seguidos = 0
    for k in claves:
        try:
            r = await g.command(idx, bytes([0x0F]) + k)
            ok = r[:1] == b'\x00'
        except Exception:
            ok = False
        borrados += ok
        fallos += not ok
        seguidos = 0 if ok else seguidos + 1
        if seguidos >= 3:
            break
    return web.json_response({'ok': True, 'pedidos': len(claves), 'borrados': borrados, 'fallos': fallos})


async def wio_modelo(req):
    """Pregunta al WIO qué placa y firmware es (DEVICE_QUERY 0x16), sin el PIN."""
    await guard(req)
    idx = int(req.match_info['idx'])
    try:
        info = parse_device_info(await g.command(idx, bytes([0x16, 0x03])))
    except Exception as exc:
        raise fallo(exc)
    return web.json_response({'ok': True, **info})


async def callar_ubicacion(idx: int) -> dict:
    """El WIO deja de decir dónde está: ni en sus anuncios, ni a quien le pide telemetría, ni guardado dentro.
    Los demás ajustes que van en la misma orden (SET_OTHER_PARAMS, 38) se devuelven tal como estaban."""
    try:
        s = await g.command(idx, APP_START)
        if len(s) < 48 or s[0] != 5:
            raise RuntimeError('el WIO no ha dicho cómo está configurado')
        for frame in (bytes([0x26, s[47], s[46] & 0x33, 0, s[44]]), bytes([0x0E]) + bytes(8)):
            if (await g.command(idx, frame))[:1] != b'\x00':
                raise RuntimeError('el WIO ha rechazado el cambio')
        s = await g.command(idx, APP_START)
    except Exception as exc:
        raise fallo(exc)
    # Con GPS, la posición guardada puede volver; lo que cuenta es que no salga.
    return {'ok': len(s) > 47 and s[0] == 5 and s[45] == 0 and not s[46] & 0x0C}


async def wio_ajuste(req):
    """Cambia nombre, coordenadas, potencia o radio de un WIO. Exige confirmed=true.
    Un valor de radio equivocado lo deja fuera de la red: por eso solo valores validados."""
    await guard(req)
    idx = int(req.match_info['idx'])
    body = await cuerpo(req)
    if body.get('confirmed') is not True:
        raise web.HTTPConflict(text='confirma el cambio (confirmed=true)')
    if body.get('ubicacion') is False:
        return web.json_response(await callar_ubicacion(idx))
    try:
        tramas = validar_ajuste(body)
    except ValueError as exc:
        raise web.HTTPBadRequest(text=str(exc))
    hechos = []
    for que, frame in tramas:
        try:
            r = await g.command(idx, frame)
        except Exception as exc:
            motivo = str(exc) or 'el WIO no contesta (timeout)'
            raise web.HTTPServiceUnavailable(text=f'{que}: {motivo}' + (f" (sí se cambió: {', '.join(hechos)})" if hechos else ''))
        if r[:1] != b'\x00':
            return web.json_response({'ok': False, 'fallo': que, 'hechos': hechos, 'error': f'el WIO ha rechazado {que}'
                                      + (f" (sí se cambió: {', '.join(hechos)})" if hechos else '')}, status=502)
        hechos.append(que)
    return web.json_response({'ok': True, 'hechos': hechos})



async def history(req):
    """Serie temporal del repetidor recogida por la Pi (bateria, duty cycle...)."""
    await guard(req)
    try:
        limit = max(1, min(int(req.query.get('limit', '500')), 20000))
    except ValueError:
        limit = 500
    return web.json_response({
        'ok': True,
        'target': monitor.target,
        'every_seconds': monitor.SAMPLE_EVERY,
        'last_sample_at': monitor.last_sample_at,
        'last_error': monitor.last_error,
        'samples': monitor.read(limit),
    })


async def history_recuperar(req):
    """Vuelve a poner las medidas de una copia de seguridad."""
    await guard(req)
    return web.json_response({'ok': True, 'n': monitor.recuperar(lista(await cuerpo(req), 'samples')[:1000])})


async def history_sample_now(req):
    """Fuerza una muestra ya, sin esperar al siguiente ciclo."""
    await guard(req)
    await monitor.sample_once()
    return web.json_response({'ok': True, 'last_error': monitor.last_error,
                              'last_sample_at': monitor.last_sample_at})


async def wio_pushes(req):
    """Ultimas tramas push recibidas por tipo, para leer respuestas asincronas."""
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    return web.json_response({'ok': True, 'pushes': {str(k): v for k, v in g.last_push_by_type[idx].items()}})


async def wio_trace(req):
    """CMD_SEND_TRACE_PATH (36): traceroute real de MeshCore. Se manda por el
    WIO propio (no a un contacto remoto) y la malla lo reenvia en flood; cada
    repetidor que lo toca añade su hash+SNR. La respuesta llega despues como
    push TRACE_DATA (0x89), igual que las peticiones binarias.

    Formato: 0x24 + tag(4 LE) + auth_code(4 LE) + flags(1) [+ path]. El
    firmware rechaza en silencio si el paquete no supera 10 bytes exactos
    (MyMesh.cpp:1620), asi que sin 'path' se rellena a 11 con un 0x00.
    """
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    body = await cuerpo(req)
    try:
        tag = int(body.get('tag', 0)) & 0xFFFFFFFF
    except (TypeError, ValueError):
        raise web.HTTPBadRequest(text='tag debe ser un entero')
    # El firmware manda el paquete por sendDirect() con la ruta que le des —
    # no la descubre solo. Sin repetidores en la ruta nunca vuelve nada.
    path_hex = str(body.get('path', ''))
    try:
        path_bytes = bytes.fromhex(path_hex) if path_hex else b''
    except ValueError:
        raise web.HTTPBadRequest(text='path no es hex valido')
    if len(path_bytes) > 64:
        raise web.HTTPBadRequest(text='path demasiado largo (max. 64 saltos)')
    frame = bytes([36]) + tag.to_bytes(4, 'little') + (0).to_bytes(4, 'little') + bytes([0]) + path_bytes
    if len(frame) <= 10:
        frame += bytes([0])
    try:
        out = await g.command(idx, frame)
    except Exception as exc:
        raise fallo(exc)
    if out and out[0] == 1:
        raise web.HTTPBadRequest(text='el nodo rechazo el traceroute')
    return web.json_response({'ok': True, 'tag': tag, **g.wio(idx)})


async def wio_remote_cmd(req):
    """SEND_TXT_MSG (2) con TxtType.CLI_DATA: un comando CLI de texto dirigido
    a un contacto remoto ya logueado. La respuesta llega como mensaje privado
    normal (se lee con el chat / SYNC_NEXT_MSG), no aqui.
    """
    await guard(req)
    idx = int(req.match_info['idx'])
    if idx not in CHANNELS:
        raise web.HTTPNotFound()
    body = await cuerpo(req)
    try:
        dst = hexpad(str(body.get('pubkey', '')), 6)
    except ValueError as exc:
        raise web.HTTPBadRequest(text=str(exc))
    # Se envía exactamente lo que se ha comprobado (antes iba sin strip).
    cmd = str(body.get('cmd', ''))[:120].strip()
    veto = politica_cli(cmd, bool(body.get('confirmed')))
    if veto:
        code, motivo = veto
        error = {400: web.HTTPBadRequest, 403: web.HTTPForbidden, 409: web.HTTPConflict}[code]
        raise error(text=motivo)
    ts = int(time.time())
    frame = bytes([2, 1, 0]) + ts.to_bytes(4, 'little') + dst + cmd.encode('utf-8')
    try:
        out = await g.command(idx, frame)
    except Exception as exc:
        raise fallo(exc)
    if out and out[0] == 1:
        raise web.HTTPBadRequest(text='el nodo rechazo el envio del comando')
    return web.json_response({'ok': True, **g.wio(idx)})


async def relay(req):
    if not auth(req):
        raise web.HTTPUnauthorized()
    # Latido de 120 s (espera del pong: 60 s): conectar por Bluetooth en Windows bloquea
    # el bucle hasta 15-55 s y con 20 s el enlace se cortaba cada minuto (22/10/2026).
    ws = web.WebSocketResponse(heartbeat=120)
    await ws.prepare(req)
    # Los relés de antes de la 1.50 no dicen quién son: eran siempre el del PC.
    await g.attach(ws, re.sub(r'[^\w -]', '', req.headers.get('X-Relay-Id', ''))[:24].strip() or 'PC')
    try:
        async for msg in ws:
            if msg.type is web.WSMsgType.TEXT:
                try:
                    await g.receive(json.loads(msg.data), ws)
                except Exception as e:
                    print(f'relay: mensaje descartado ({type(e).__name__}: {e})', flush=True)
    finally:
        await g.detach(ws)
    return ws


async def health(_req):
    return web.json_response({'ok': True, 'mode': 'relay-only', 'relay': bool(g.ws),
                              'version': PANEL_VERSION})



# ---------------------------------------------------------------- autenticacion
# nginx delega aqui con auth_request en vez de usar auth_basic, para poder servir
# un formulario propio en lugar del popup del navegador.

_sem_login = None


def _verificando():
    # Cada intento lanza htpasswd (bcrypt): como mucho 2 a la vez para que una lluvia
    # de intentos no deje sin hilos al resto del gateway.
    global _sem_login
    if _sem_login is None:
        _sem_login = asyncio.Semaphore(2)
    return _sem_login


def _client_ip(req) -> str:
    # El primer valor de X-Forwarded-For lo escribe el propio cliente: con el
    # cambiandolo en cada intento nunca saltaba el bloqueo por IP. X-Real-IP
    # lo pone nginx con $remote_addr y machaca lo que mande el cliente, pero
    # solo vale si quien llama ES nginx (loopback): llamando directo a :8780
    # cualquiera podria inventarse la IP y saltarse el bloqueo.
    if req.remote in ('127.0.0.1', '::1'):
        return req.headers.get('X-Real-IP') or req.remote
    return req.remote or '-'


async def auth_login(req):
    # Solo por nginx (que inyecta el token): el puerto 8780 escucha en la LAN
    # para el rele, y sin esto se podia probar contrasenas sin pasar por nginx.
    await guard(req)
    if req.content_type != 'application/json':
        return web.json_response({'error': 'peticion invalida'}, status=415)
    try:
        body = await req.json()
    except (ValueError, UnicodeDecodeError):
        # Solo JSON malo: el 413 de client_max_size tiene que salir como 413.
        return web.json_response({'error': 'peticion invalida'}, status=400)
    if not isinstance(body, dict):
        return web.json_response({'error': 'peticion invalida'}, status=400)
    ip = _client_ip(req)
    user = str(body.get('username', ''))
    if auth_mod.locked_out(ip, user):
        return web.json_response(
            {'error': 'Demasiados intentos fallidos. Espera unos minutos.'}, status=429)
    # openssl/htpasswd tardan: en un hilo para no parar el bucle (y el relay).
    try:
        async with _verificando():
            ok = await asyncio.to_thread(auth_mod.check_password, user, str(body.get('password', ''))[:64], ip)
    except auth_mod.NoSePudoComprobar as exc:
        print(f'auth: no se pudo comprobar la contraseña ({exc})', flush=True)
        return web.json_response({'error': 'No se ha podido comprobar la contraseña: fallo de la Raspberry, no tuyo. Prueba otra vez.'}, status=503)
    quien = auth_mod.anotar_acceso(user, ip, ok)
    if not ok:
        print(f'auth: intento fallido usuario={quien!r} ip={ip}', flush=True)
        return web.json_response({'error': 'Usuario o contraseña incorrectos.'}, status=401)
    print(f'auth: sesion iniciada usuario={user[:64]!r} ip={ip}', flush=True)
    resp = web.json_response({'ok': True, 'user': user})
    resp.set_cookie(auth_mod.COOKIE_NAME, auth_mod.make_session(user),
                    max_age=auth_mod.cookie_max_age(), httponly=True,
                    secure=True, samesite='Strict', path='/')
    return resp


async def auth_verify(req):
    """Subpeticion interna de nginx: 200 deja pasar, 401 manda al login."""
    # ?max_horas=N (la pone nginx para la terminal): sesión abierta hace menos de N h.
    try:
        max_h = float(req.query.get('max_horas', ''))
    except ValueError:
        max_h = None
    if max_h is not None and not (0 < max_h < 10000):
        max_h = None
    user = auth_mod.read_session(req.cookies.get(auth_mod.COOKIE_NAME),
                                 max_age_s=max_h * 3600 if max_h else None)
    if not user:
        raise web.HTTPUnauthorized()
    return web.Response(text='', headers={'X-MeshCore-User': user})


async def auth_logout(req):
    # La cookie robada dejaba de valer solo a los 7 días: ahora queda anulada al salir.
    cookie = req.cookies.get(auth_mod.COOKIE_NAME)
    if req.query.get('todas') == '1':
        # «Cerrar todas las sesiones»: solo quien tiene una sesión válida puede echar a las demás.
        if not auth_mod.read_session(cookie):
            raise web.HTTPUnauthorized(text='sesión requerida')
        auth_mod.cerrar_todas()
    auth_mod.revoke(cookie)
    resp = web.json_response({'ok': True})
    resp.del_cookie(auth_mod.COOKIE_NAME, path='/')
    return resp


async def auth_whoami(req):
    info = auth_mod.session_info(req.cookies.get(auth_mod.COOKIE_NAME))
    if not info:
        return web.json_response({'ok': False, 'user': None})
    return web.json_response({'ok': True, **info, 'accesos': auth_mod.accesos()[-10:][::-1]})


async def rxlog_horas(req):
    """Paquetes oídos agrupados por hora, para el mapa de calor de Analítica: no se
    manda el registro entero (decenas de miles de líneas) para pintar 168 casillas."""
    await guard(req)
    try:
        dias = max(1, min(int(req.query.get('dias', 7)), 30))
    except ValueError:
        dias = 7
    desde = time.time() - dias * 86400
    por_hora: dict[int, list] = {}
    primero = None
    for m in g.rx_log:
        at = m.get('at')
        if not isinstance(at, (int, float)):
            continue
        if primero is None or at < primero:
            primero = at
        if at >= desde:
            por_hora.setdefault(int(at // 3600) * 3600, []).append(m.get('snr'))
    horas = []
    for t, snrs in sorted(por_hora.items()):
        v = sorted(x for x in snrs if isinstance(x, (int, float)))
        horas.append({'t': t, 'n': len(snrs), 'snr': v[len(v) // 2] if v else None})
    return web.json_response({'ok': True, 'desde': primero, 'total': len(g.rx_log), 'horas': horas})


async def rxlog(req):
    """Medidas RF por paquete oido (SNR/RSSI), acumuladas desde el arranque."""
    await guard(req)
    try:
        limit = int(req.query.get('limit', 2000))
    except ValueError:
        limit = 2000
    limit = max(1, min(limit, RX_LOG_MAX))
    try:
        desde = float(req.query.get('desde', 0))
    except ValueError:
        desde = 0
    try:
        hasta = float(req.query.get('hasta', 'inf'))
    except ValueError:
        hasta = float('inf')
    if ph := req.query.get('anuncios'):   # los de un nodo (principio de su clave): su historia, en todo el registro
        samples = [m for m in g.rx_log if m.get('pt') == ANUNCIO and m.get('ph') == ph[:8]][-limit:]
    else:
        samples = [m for m in list(g.rx_log)[-limit:] if desde <= m.get('at', 0) <= hasta]
    r = web.json_response({'ok': True, 'total': len(g.rx_log),
                           'max': RX_LOG_MAX, 'samples': samples})
    r.enable_compression()   # dos días de paquetes pasan de 1 MB sin comprimir
    return r


def ips_permitidas() -> set:
    return {ip.strip() for ip in os.getenv('MESHCORE_ALLOWED_IPS', '').split(',') if ip.strip()}


@web.middleware
async def solo_ips_permitidas(req, handler):
    """Con MESHCORE_ALLOWED_IPS, el puerto del gateway solo atiende a esas IP
    (el PC del relay) y a la propia Pi (nginx). Sin ella, a todos (con token)."""
    permitidas = ips_permitidas()
    if permitidas and req.remote not in ('127.0.0.1', '::1') and req.remote not in permitidas:
        raise web.HTTPForbidden(text='IP no permitida (MESHCORE_ALLOWED_IPS)')
    return await handler(req)


@web.middleware
async def mismo_origen(req, handler):
    """Un POST que el navegador marca como de otra web se rechaza (Sec-Fetch-Site),
    y nada de /api/ se guarda en caché."""
    sitio = req.headers.get('Sec-Fetch-Site')
    if req.method not in ('GET', 'HEAD', 'OPTIONS') and sitio and sitio not in ('same-origin', 'none'):
        raise web.HTTPForbidden(text='petición desde otra web')
    # Todo POST de la API va en JSON: un formulario o un text/plain de otra web no lleva
    # preflight CORS y llegaba con la cookie (aunque el manejador no lea el cuerpo).
    if req.method == 'POST' and req.path.startswith('/api/ble/') and req.content_type != 'application/json':
        raise web.HTTPUnsupportedMediaType(text='las peticiones de la API van en application/json')
    resp = await handler(req)
    if req.path.startswith('/api/') and not resp.prepared:
        resp.headers['Cache-Control'] = 'no-store'
    return resp


app = web.Application(client_max_size=256 * 1024,  # la agenda llena de un WIO (350 contactos) pasa de 64 KB
                      middlewares=[solo_ips_permitidas, mismo_origen])
# El registro RF va a disco por tandas: lo pendiente se escribe al parar el servicio.
async def _volcar_al_parar(_app):
    g._volcar_rx()
    aire.volcar()
    if cuidador.oyo:
        cuidador.guardar_oye()
    # Sin cerrar el enlace del relé, la parada lo esperaba 60 s y systemd acababa matando el proceso.
    for p in list(g.puentes.values()):
        with contextlib.suppress(Exception):
            await asyncio.wait_for(p['ws'].close(code=1001), 3)


app.on_shutdown.append(_volcar_al_parar)
app.router.add_get('/api/ble/status', status)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/connect', connect)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/command', command)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/contacts', contacts)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/login', wio_login)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/remote_cmd', wio_remote_cmd)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/pausa', wio_pausa)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/hora', wio_hora)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/ajuste', wio_ajuste)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/modelo', wio_modelo)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/borrar_contactos', wio_borrar_contactos)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/anadir_contacto', wio_anadir_contacto)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/binary_req', wio_binary_req)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/trace', wio_trace)
app.router.add_get('/api/ble/wio/{idx:[1-4]}/pushes', wio_pushes)
app.router.add_get('/api/ble/chat', chat_get)
app.router.add_post('/api/ble/chat', chat_post)
app.router.add_post('/api/ble/chat/borrar', chat_borrar)
app.router.add_post('/api/ble/chat/caducidad', chat_caducidad)
app.router.add_post('/api/ble/chat/avisar', chat_avisar)
app.router.add_get('/api/ble/mensajes', mensajes_get)
app.router.add_get('/api/ble/wio/{idx:[1-4]}/agenda', wio_agenda)
app.router.add_post('/api/ble/wio/{idx:[1-4]}/agenda', wio_agenda_set)
app.router.add_get('/api/ble/vecinos', vecinos_get)
app.router.add_put('/api/ble/vecinos/{idx:[1-4]}', vecinos_put)
app.router.add_get('/api/ble/fichas', fichas)
app.router.add_put('/api/ble/ficha/{pk:[0-9a-fA-F]{64}}', ficha_put)
app.router.add_get('/api/ble/dispositivos', dispositivos)
app.router.add_put('/api/ble/dispositivo/{idx:[1-4]}', dispositivo_set)
app.router.add_delete('/api/ble/dispositivo/{idx:[1-4]}', dispositivo_del)
app.router.add_get('/api/ble/rxlog', rxlog)
app.router.add_get('/api/ble/rxlog/horas', rxlog_horas)
app.router.add_get('/api/ble/history', history)
app.router.add_get('/api/ble/caja', caja)
app.router.add_get('/api/ble/elevation', elevation)
app.router.add_post('/api/ble/history', history_recuperar)
app.router.add_post('/api/ble/history/sample', history_sample_now)


async def _start_monitor(app_):
    with contextlib.suppress(Exception):   # los mensajes de antes de la 1.57, mientras su paquete siga en el registro
        log = _leer_json(CHAT_FILE, [])
        if poner_caminos(log, g.rx_log):
            chat._guardar(log)
    app_['tareas'] = [asyncio.create_task(monitor.loop()), asyncio.create_task(cuidador.loop())]


async def _stop_monitor(app_):
    for task in app_.get('tareas', []):
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


app.on_startup.append(_start_monitor)
app.on_cleanup.append(_stop_monitor)
app.router.add_get('/api/ble/relay', relay)
app.router.add_get('/healthz', health)
app.router.add_post('/api/auth/login', auth_login)
app.router.add_get('/api/auth/verify', auth_verify)
app.router.add_post('/api/auth/logout', auth_logout)
app.router.add_get('/api/auth/whoami', auth_whoami)

if __name__ == '__main__':
    token()
    print(f'MeshCore relay-only gateway listening on {BIND}:{PORT}', flush=True)
    web.run_app(app, host=BIND, port=PORT, shutdown_timeout=5)
