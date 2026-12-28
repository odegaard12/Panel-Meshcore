#!/usr/bin/env python3
"""Relay BLE de MeshCore: el puente entre los WIO (Bluetooth) y el gateway (WebSocket).

Corre en la propia Raspberry (bridge/instalar-puente-pi.sh), en un PC, o en los dos a la
vez: un WIO solo admite un enlace y lo lleva el puente que lo alcance. En cada equipo es el
unico programa que toca el Bluetooth de los WIO.

Tres reglas que este fichero tiene que respetar si o si:

1. Las tramas push del nodo (primer byte con el bit 0x80) NO son respuesta a
   ningun comando: son avisos espontaneos, sobre todo MESSAGES_WAITING (0x83).
   Van por una cola aparte y se reenvian al gateway. Mezclarlas con las
   respuestas hacia que se descartaran y que el chat entrante no llegara nunca.
2. Antes de escribir un comando se vacia solo la cola de RESPUESTAS, nunca la de
   push, y se deja constancia en el log de cuantas se tiraron. Una respuesta
   huerfana de un comando que expiro desincroniza el emparejamiento
   peticion/respuesta si se queda ahi.
3. Todo lo que toca el cliente BLE (connect, command, disconnect) pasa por el
   mismo lock. Sin eso el bucle de reconexion cerraba el cliente en mitad de un
   comando en vuelo.
"""
from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import logging
import logging.handlers
import os
import platform
import re
import signal
import socket
import sys
import time
import urllib.parse
from pathlib import Path

import aiohttp
from bleak import BleakClient, BleakScanner
from bleak.backends.device import BLEDevice

UART_WRITE = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'
UART_NOTIFY = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'

NAMES = {
    # Nombre BLE de cada WIO (MESHCORE_WIO1_NAME / MESHCORE_WIO2_NAME). Se acepta
    # tambien sin el prefijo MeshCore-, que algunos firmwares no anuncian.
    1: (os.getenv('MESHCORE_WIO1_NAME', 'MeshCore-WIO1'), os.getenv('MESHCORE_WIO1_NAME', 'MeshCore-WIO1').replace('MeshCore-', '')),
    2: (os.getenv('MESHCORE_WIO2_NAME', 'MeshCore-WIO2'), os.getenv('MESHCORE_WIO2_NAME', 'MeshCore-WIO2').replace('MeshCore-', '')),
    # El repetidor (RAK) no esta aqui: no anuncia Bluetooth, se gestiona por
    # LoRa a traves de un WIO. Buscarlo solo ocupaba la radio con escaneos.
}

GATEWAY_WS = os.getenv('MESHCORE_GATEWAY_WS', 'wss://raspberrypi.local/api/ble/relay')
TOKEN = os.getenv('MESHCORE_BLE_TOKEN', '')
TOKEN_FILE = Path(os.getenv('MESHCORE_BLE_TOKEN_FILE', str(Path.home() / '.meshcore-ble-token')))
WINDOWS = os.name == 'nt'
# Como se llama este puente en el panel. Dos a la vez necesitan nombres distintos.
RELAY_ID = os.getenv('MESHCORE_RELAY_ID') or ('PC' if WINDOWS else platform.node() or 'Linux')
# wss:// por nginx con certificado autofirmado: se fija su huella SHA-256
# (openssl x509 -in cert.pem -noout -fingerprint -sha256). Sin huella, wss://
# verifica el certificado como cualquier web.
_HUELLA = os.getenv('MESHCORE_GATEWAY_FINGERPRINT', '').replace(':', '').strip()
GATEWAY_SSL = aiohttp.Fingerprint(bytes.fromhex(_HUELLA)) if _HUELLA else True
PAIR = os.getenv('MESHCORE_BLE_PAIR', '1') == '1'
SCAN_SECONDS = float(os.getenv('MESHCORE_BLE_SCAN_SECONDS', '6'))
RETRY = float(os.getenv('MESHCORE_BLE_RECONNECT_SECONDS', '3'))
BACKOFF_MAX = float(os.getenv('MESHCORE_BLE_BACKOFF_MAX_SECONDS', '60'))
PAIR_TIMEOUT = float(os.getenv('MESHCORE_BLE_PAIR_TIMEOUT_SECONDS', '30'))
# El firmware companion de MeshCore protege el UART con un PIN fijo (123456 de
# fabrica). bleak solo sabe emparejar "sin PIN" (Just Works): el vinculo queda
# en nivel 2 y el UART contesta Insufficient Authentication. Ver pair_with_pin.
BLE_PIN = os.getenv('MESHCORE_BLE_PIN', '123456')
ADDR_FILE = Path(os.getenv('MESHCORE_BLE_ADDR_FILE', str(Path.home() / '.meshcore-ble-addresses.json')))
# WIO en pausa («lo he apagado» desde el panel): no se buscan hasta que se
# reanudan. Se guarda para que un reinicio del PC no lo olvide.
PAUSA_FILE = Path(os.getenv('MESHCORE_RELAY_PAUSA_FILE', str(Path.home() / '.meshcore-relay-pausa.json')))


def _pausas() -> dict:
    with contextlib.suppress(Exception):
        return json.loads(PAUSA_FILE.read_text(encoding='utf-8'))
    return {}


def _guardar_pausa(idx, on: bool) -> None:
    p = _pausas()
    p[str(idx)] = bool(on)
    with contextlib.suppress(Exception):
        PAUSA_FILE.write_text(json.dumps(p), encoding='utf-8')

# Con MESHCORE_LOG_FILE el log va a su propio fichero UTF-8 con rotacion. Antes
# PowerShell lo redirigia en UTF-16 al mismo fichero que las lineas del
# supervisor (UTF-8): salia mezclado y no se podia ni buscar en el.
_log_file = os.getenv('MESHCORE_LOG_FILE', '').strip()
logging.basicConfig(level=os.getenv('MESHCORE_LOG_LEVEL', 'INFO'),
                    format='%(asctime)s %(levelname)s %(message)s',
                    handlers=[logging.handlers.RotatingFileHandler(
                        _log_file, maxBytes=2_000_000, backupCount=3, encoding='utf-8')]
                    if _log_file else None)
log = logging.getLogger('meshcore-ble-relay')

# Estados publicados al panel. La UI debe pintar exactamente esto y no inventar
# un "conectado" propio cuando solo existe el objeto de javascript.
OFFLINE = 'offline'
SCANNING = 'scanning'
CONNECTING = 'connecting'
CONNECTED = 'connected'
READY = 'ready'
ERROR = 'error'
RECONNECTING = 'reconnecting'

PUSH_QUEUE_MAX = 500


def _known_addresses() -> dict:
    try:
        return json.loads(ADDR_FILE.read_text(encoding='utf-8'))
    except Exception:
        return {}


def _remember_address(key, address: str, nombre: str = '') -> None:
    known = _known_addresses()
    # Con el nombre al lado: el hueco 3 puede ser hoy otro WIO, y la dirección del de antes no sirve.
    nueva = {str(key): address, f'{key}n': nombre} if nombre else {str(key): address}
    if all(known.get(k) == v for k, v in nueva.items()):
        return
    known.update(nueva)
    with contextlib.suppress(Exception):
        ADDR_FILE.write_text(json.dumps(known, indent=1), encoding='utf-8')


async def agente_bluez():
    """Contesta el PIN cuando BlueZ (Linux) lo pide al emparejar; sin un «agente», falla siempre.

    Solo dice el PIN para los WIO que este relay esta conectando y rechaza todo lo demas: nadie
    puede aprovecharlo para emparejarse con la Raspberry. Devuelve el bus: hay que conservarlo vivo.
    """
    from dbus_fast import BusType, DBusError, Message, MessageType
    from dbus_fast.aio import MessageBus
    from dbus_fast.service import ServiceInterface, method

    def pin(device):
        if not se_empareja(device):
            raise DBusError('org.bluez.Error.Rejected', 'no es un WIO de este relay')
        return BLE_PIN

    def no():
        raise DBusError('org.bluez.Error.Rejected', 'este relay solo empareja con PIN')

    class Agente(ServiceInterface):
        @method()
        def Release(self):
            pass

        @method()
        def Cancel(self):
            pass

        @method()
        def RequestPinCode(self, device: 'o') -> 's':
            return pin(device)

        @method()
        def RequestPasskey(self, device: 'o') -> 'u':
            return int(pin(device))

        @method()
        def RequestConfirmation(self, device: 'o', passkey: 'u'):
            no()

        @method()
        def RequestAuthorization(self, device: 'o'):
            no()

        @method()
        def AuthorizeService(self, device: 'o', uuid: 's'):
            no()

    bus = await MessageBus(bus_type=BusType.SYSTEM).connect()
    ruta = '/meshcore/agente'
    bus.export(ruta, Agente('org.bluez.Agent1'))
    for miembro, firma, cuerpo in (('RegisterAgent', 'os', [ruta, 'KeyboardOnly']), ('RequestDefaultAgent', 'o', [ruta])):
        r = await bus.call(Message(destination='org.bluez', path='/org/bluez', interface='org.bluez.AgentManager1',
                                   member=miembro, signature=firma, body=cuerpo))
        if r.message_type is MessageType.ERROR:
            raise RuntimeError(f'BlueZ no acepta el agente ({miembro}): {r.body}')
    return bus


# Direcciones que se estan conectando ahora mismo: las unicas a las que se les da el PIN.
EMPAREJANDO: set[str] = set()


def se_empareja(ruta: str) -> bool:
    """ruta: /org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF, como la nombra BlueZ."""
    return ruta.rpartition('dev_')[2].replace('_', ':').upper() in EMPAREJANDO


async def soltar_bluez(address: str) -> None:
    """Si el relay murio de golpe, BlueZ sigue conectado al WIO: este no se anuncia y no se le vuelve a ver."""
    with contextlib.suppress(Exception):
        p = await asyncio.create_subprocess_exec('bluetoothctl', 'disconnect', address,
                                                 stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
        await asyncio.wait_for(p.wait(), 10)


async def pair_with_pin(address: str, label: str, forzar: bool = False) -> None:
    """Deja el vinculo de Windows en nivel 3 (cifrado + autenticacion) con el PIN.

    Si ya lo esta no hace nada. Si hay un vinculo flojo (nivel <= 2, el que deja
    bleak) lo deshace y lo rehace con PIN. Con forzar lo rehace aunque Windows lo
    vea en nivel 3: pasa cuando el nodo pierde su lado del vinculo (p. ej. al
    quedarse sin bateria) y Windows no se entera. Fuera de Windows no aplica.
    """
    try:
        from winrt.windows.devices.bluetooth import BluetoothLEDevice
        from winrt.windows.devices.enumeration import DeviceInformation, DevicePairingKinds
    except ImportError:
        return
    dev = await BluetoothLEDevice.from_bluetooth_address_async(int(address.replace(':', ''), 16))
    if dev is None:
        return
    info = await DeviceInformation.create_from_id_async(dev.device_id)
    if info.pairing.is_paired and int(info.pairing.protection_level) >= 3 and not forzar:
        return
    if forzar:
        log.info('%s: vinculo no reconocido por el nodo, se rehace con PIN', label)
    if info.pairing.is_paired:
        await info.pairing.unpair_async()
        info = await DeviceInformation.create_from_id_async(dev.device_id)

    def on_request(_sender, args):
        if args.pairing_kind == DevicePairingKinds.PROVIDE_PIN:
            args.accept_with_pin(BLE_PIN)
        else:
            args.accept()

    custom = info.pairing.custom
    token = custom.add_pairing_requested(on_request)
    try:
        result = await custom.pair_async(
            DevicePairingKinds.CONFIRM_ONLY | DevicePairingKinds.PROVIDE_PIN
            | DevicePairingKinds.CONFIRM_PIN_MATCH | DevicePairingKinds.DISPLAY_PIN)
    finally:
        custom.remove_pairing_requested(token)
    estado = int(result.status)
    if estado not in (0, 3):   # PAIRED y ALREADY_PAIRED; todo lo demás es un fallo
        raise RuntimeError(f'Windows no lo empareja (código {estado})')
    log.info('%s: emparejado con PIN', label)


async def _buscar(addr: str, names: tuple[str, ...], segundos: float) -> BLEDevice | None:
    if addr:
        with contextlib.suppress(Exception):
            found = await BleakScanner.find_device_by_address(addr, timeout=segundos)
            if found:
                return found
    oidos = await BleakScanner.discover(timeout=segundos)
    return next((d for d in oidos if _se_llama(d.name, names)), None) \
        or next((d for d in oidos if _se_llama(d.name, names, con_cola=True)), None)


def _se_llama(nombre: str | None, names: tuple[str, ...], con_cola: bool = False) -> bool:
    """¿Es uno de los nombres? Con cola vale «CASA-1» por «CASA», pero nunca «CASA2», que es otro."""
    nombre = (nombre or '').strip().lower()
    return any(nombre == n.lower() or (con_cola and re.match(re.escape(n.lower()) + r'(?![^\W_])', nombre)) for n in names)


def _escanear(addr: str, names: tuple[str, ...], segundos: float) -> tuple[str, str] | None:
    """Escaneo BLE en el hilo que lo llama: devuelve (dirección, nombre) o None."""
    dev = asyncio.run(_buscar(addr, names, segundos))
    return (dev.address, dev.name or names[0]) if dev else None


def b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode('ascii')


def unb64(text: str) -> bytes:
    return base64.b64decode(text.encode('ascii'), validate=True)


RADIO = asyncio.Lock()


# Respuestas que son un mensaje de alguien (privados y canales, con y sin SNR): el nodo ya lo ha
# sacado de su cola, asi que si llegan tarde no se tiran.
MENSAJES = (7, 8, 16, 17)
COLA_MAX = 10.0      # segundos esperando turno; despues el gateway ya no espera la respuesta
MUDO_MAX = 5         # comandos seguidos sin contestar: se rehace el enlace


class Wio:
    def __init__(self, idx: int, names: tuple[str, ...]):
        self.idx = idx
        self.names = names
        self.client: BleakClient | None = None
        self.device = None
        self.state = OFFLINE
        self.last_error = ''
        # El motivo del ultimo fallo sobrevive a los estados de paso
        # (scanning/connecting) de cada reintento, hasta que conecte.
        self.last_failure = ''
        # Fallos ya apuntados en el registro (y desde cuándo): ver set_state().
        self.dichos, self.dicho_en, self.callados = set(), 0.0, 0
        self.rehacer_vinculo = False
        # ¿El último escaneo lo oyó? Con el WIO apagado no se toca su vínculo:
        # se deshacía el bueno y ya no se podía rehacer (22/12/2026).
        self.visto = True
        self.responses: asyncio.Queue[bytes] = asyncio.Queue()
        # Con tope: sin gateway la cola crecia sin fin y al reconectar
        # soltaba avisos de hace horas.
        self.pushes: asyncio.Queue[bytes] = asyncio.Queue(maxsize=PUSH_QUEUE_MAX)
        self.lock = asyncio.Lock()
        self.on_change = None
        # Fallos seguidos y aviso para cortar la espera: ver keep().
        self.fallos = 0
        self.mudos = 0
        self.despertar = asyncio.Event()
        self.pausado = bool(_pausas().get(str(idx), False))

    @property
    def label(self) -> str:
        return f'WIO{self.idx}'

    @property
    def connected(self) -> bool:
        return bool(self.client and self.client.is_connected)

    def set_state(self, state: str, error: str = '') -> None:
        if state == self.state and error == self.last_error:
            return
        self.state = state
        self.last_error = error
        self._apuntar(state, error)
        if self.on_change:
            self.on_change(self.idx)

    def _apuntar(self, state: str, error: str) -> None:
        """Un WIO apagado repetía seis líneas por minuto y tapaba lo demás: el mismo fallo se
        apunta una vez por hora, con los intentos, y sus pasos intermedios se callan."""
        ahora = time.monotonic()
        if state in (CONNECTED, READY):
            if self.dichos:
                log.info('%s: responde de nuevo (%d intentos desde el último apunte)', self.label, self.callados)
            self.dichos, self.callados = set(), 0
        elif self.dichos:
            if ahora - self.dicho_en > 3600 and error:
                log.info('%s sigue igual: %s (%d intentos más)', self.label, error, self.callados)
                self.dicho_en, self.callados = ahora, 0
                self.dichos.add(error)
                return
            if not error or error in self.dichos:
                self.callados += state == SCANNING
                return
        if error:
            self.dichos.add(error)
            self.dicho_en = ahora
        log.info('%s -> %s%s', self.label, state, f' ({error})' if error else '')

    def status(self) -> dict:
        return {
            'idx': self.idx,
            'state': self.state,
            'pausado': self.pausado,
            # connected = enlace BLE real, no el resultado del ultimo comando: con
            # el estado, un timeout dejaba ERROR, el gateway dejaba de mandar
            # comandos y el estado ya no volvia nunca a READY (16/10/2026).
            'connected': self.connected and self.state != OFFLINE,
            'ready': self.state == READY,
            'name': getattr(self.device, 'name', None) or self.names[0],
            'device_id': getattr(self.device, 'address', None),
            'error': self.last_error,
            'last_failure': self.last_failure,
        }

    def _notify(self, _sender, data: bytearray) -> None:
        raw = bytes(data)
        if not raw:
            return
        if raw[0] & 0x80:
            self._avisar(raw)
        else:
            self.responses.put_nowait(raw)

    def _avisar(self, raw: bytes) -> None:
        if self.pushes.full():
            # Se tira el mas viejo: el aviso nuevo es el que importa.
            with contextlib.suppress(asyncio.QueueEmpty):
                self.pushes.get_nowait()
        self.pushes.put_nowait(raw)

    async def _respuesta(self, frame: bytes, timeout: float) -> bytes:
        """La siguiente respuesta; un mensaje que contesta a un comando anterior va aparte y no vale por esta."""
        loop = asyncio.get_running_loop()
        fin = loop.time() + timeout
        while True:
            raw = await asyncio.wait_for(self.responses.get(), fin - loop.time())
            if raw[0] not in MENSAJES or frame[:1] == b'\x0a':
                return raw
            self._avisar(raw)

    def _mudo(self, motivo: str) -> None:
        """Enlazado pero sin contestar: tras varios seguidos se corta y keep() lo enlaza de nuevo."""
        self.set_state(ERROR, motivo)
        self.mudos += 1
        if self.mudos >= MUDO_MAX:
            self.mudos = 0
            log.warning('%s: %d comandos seguidos sin respuesta, se rehace el enlace', self.label, MUDO_MAX)
            self._corte = asyncio.create_task(self.disconnect())

    async def discover(self):
        self.set_state(SCANNING)
        env_key = f'MESHCORE_WIO{self.idx}_ADDRESS'
        sabidas = _known_addresses()
        de_quien = sabidas.get(f'{self.idx}n')
        addr = os.getenv(env_key, '').strip() or (
            sabidas.get(str(self.idx), '') if not de_quien or de_quien in self.names else '')
        if not WINDOWS:
            # En Linux el aparato lleva dentro su ruta de BlueZ: hace falta entero para conectar.
            dev = await _buscar(addr, self.names, SCAN_SECONDS)
            self.visto = bool(dev)
            if not dev and addr:
                await soltar_bluez(addr)
            return dev
        # El escaneo de WinRT llegaba a congelar el bucle 43 s (22/10/2026): el
        # gateway no recibía el pong del heartbeat y cortaba el enlace cada
        # minuto. En un hilo con su propio bucle ya no puede parar al resto.
        with contextlib.suppress(Exception):
            hallado = await asyncio.wait_for(
                asyncio.to_thread(_escanear, addr, self.names, SCAN_SECONDS), SCAN_SECONDS * 3 + 20)
            if hallado:
                self.visto = True
                return BLEDevice(hallado[0], hallado[1], None)
        self.visto = False
        # Si Windows ya tiene el nodo conectado, este deja de anunciarse y
        # ningun escaneo lo ve: por direccion WinRT lo alcanza igual.
        if addr:
            return BLEDevice(addr, self.names[0], None)
        return None

    async def connect(self) -> None:
        # Se arregla solo: cada 3 fallos seguidos con el WIO a la vista se rehace
        # el emparejamiento con Windows. Si no se le oye está apagado o lejos.
        try:
            await self._conectar()
        except Exception:
            if not self.visto:
                raise
            self.fallos_seguidos = getattr(self, 'fallos_seguidos', 0) + 1
            if self.fallos_seguidos % 3 == 0:
                self.rehacer_vinculo = True
                log.info('%s: %d fallos seguidos, se rehace el emparejamiento', self.label, self.fallos_seguidos)
            raise
        self.fallos_seguidos = 0

    async def _conectar(self) -> None:
        # BlueZ no lleva bien buscar un WIO mientras conecta otro (org.bluez.Error.InProgress): de uno en uno.
        async with contextlib.nullcontext() if WINDOWS else RADIO:
            await self._conectar_solo()

    async def _conectar_solo(self) -> None:
        async with self.lock:
            if self.connected:
                return
            device = await self.discover()
            if not device:
                self.set_state(OFFLINE, 'no encontrado en el escaneo')
                raise RuntimeError(f'{self.label} no encontrado')
            self.set_state(CONNECTING)
            log.log(logging.DEBUG if self.dichos else logging.INFO, '%s: %s (%s)', self.label, device.name, getattr(device, 'address', '?'))
            self.pair_fallido = False
            # rehacer_vinculo sin verlo: contestó hace nada y pidió autenticarse.
            if WINDOWS and PAIR and (self.visto or self.rehacer_vinculo):
                try:
                    # Sin tope, un pair_async de Windows que no termina dejaba
                    # este lock cogido para siempre y el relay entero colgado
                    # (socket del gateway en CLOSE_WAIT, 08/10/2026).
                    await asyncio.wait_for(
                        pair_with_pin(device.address, self.label, forzar=self.rehacer_vinculo),
                        PAIR_TIMEOUT)
                except Exception as exc:
                    self.pair_fallido = True
                    log.warning('%s: emparejamiento con PIN fallido: %s', self.label, exc or 'sin respuesta')
                self.rehacer_vinculo = False
            if not WINDOWS:
                await self._enlazar_bluez(device)
                return
            # Windows guarda los servicios GATT del WIO; si cambian (reinicio a
            # medias, firmware) el UART "no existe" (19/10/2026). Leerlos siempre
            # del propio aparato lo evita; en Linux/macOS la opción se ignora.
            try:
                client = BleakClient(device, timeout=30, pair=False, winrt={'use_cached_services': False})
            except TypeError:
                client = BleakClient(device, timeout=30, pair=False)
            await client.connect()
            try:
                await client.start_notify(UART_NOTIFY, self._notify)
            except Exception as exc:
                with contextlib.suppress(Exception):
                    await client.disconnect()
                # Sin UART o sin autenticacion con un vinculo "bueno" segun
                # Windows: el nodo ha olvidado el suyo. El siguiente intento lo rehace.
                texto = str(exc)
                if 'not found' in texto or 'Authentication' in texto:
                    self.rehacer_vinculo = True
                raise
            self.client, self.device = client, device
            self.last_failure = ''
            _remember_address(self.idx, device.address, self.names[0])
            self.set_state(CONNECTED)

    async def _enlazar_bluez(self, device) -> None:
        """Linux: BlueZ empareja y conecta de una vez, y agente_bluez() le da el PIN."""
        if self.rehacer_vinculo:
            self.rehacer_vinculo = False
            log.info('%s: vinculo no reconocido por el nodo, se rehace con PIN', self.label)
            with contextlib.suppress(Exception):
                await BleakClient(device).unpair()
            device = await self.discover()     # al olvidarlo hay que volver a encontrarlo
            if not device:
                raise RuntimeError(f'{self.label} no encontrado')
            self.set_state(CONNECTING)
        EMPAREJANDO.add(device.address.upper())
        client = BleakClient(device, timeout=30, pair=PAIR)
        try:
            await client.connect()
            await client.start_notify(UART_NOTIFY, self._notify)
        except Exception as exc:
            with contextlib.suppress(Exception):
                await client.disconnect()
            if any(x in str(exc) for x in ('not found', 'Authentication', 'NotPermitted', 'NotAuthorized')):
                self.rehacer_vinculo = True
            raise
        finally:
            EMPAREJANDO.discard(device.address.upper())
        self.client, self.device = client, device
        self.last_failure = ''
        _remember_address(self.idx, device.address, self.names[0])
        self.set_state(CONNECTED)

    async def disconnect(self) -> None:
        # Con el lock: si no, el bucle de reconexion cierra el cliente mientras
        # hay un comando escrito y esperando respuesta.
        async with self.lock:
            client, self.client, self.device = self.client, None, None
            if client:
                with contextlib.suppress(Exception):
                    await client.disconnect()
            if self.state != OFFLINE:
                self.set_state(OFFLINE)

    async def command(self, frame: bytes, timeout: float = 7.0, stream_until: set[int] | None = None):
        """Envia un comando. Sin stream_until, espera UNA respuesta y la devuelve.

        Con stream_until, GET_CONTACTS y similares contestan con varias tramas
        seguidas (START, N x dato, END) en vez de una sola: se acumulan todas
        hasta ver una trama cuyo primer byte esta en stream_until, y se
        devuelve la lista completa (incluida esa ultima).
        """
        loop = asyncio.get_running_loop()
        pedido = loop.time()
        async with self.lock:
            if loop.time() - pedido > COLA_MAX:
                # Quien lo pidio ya no espera: emitirlo ahora mandaria el mensaje dos veces.
                raise RuntimeError(f'{self.label} ocupado: no se ha enviado, prueba otra vez')
            if not self.connected:
                raise RuntimeError(f'{self.label} no conectado ({self.state})')
            stale = 0
            while not self.responses.empty():
                vieja = self.responses.get_nowait()
                if vieja[0] in MENSAJES:
                    self._avisar(vieja)
                else:
                    stale += 1
            if stale:
                log.warning('%s: descartadas %d respuestas huerfanas antes del comando',
                            self.label, stale)
            await self.client.write_gatt_char(UART_WRITE, frame, response=False)
            if stream_until is None:
                try:
                    reply = await self._respuesta(frame, timeout)
                except asyncio.TimeoutError:
                    self._mudo('timeout esperando respuesta')
                    raise
                self.mudos = 0
                if self.state in (CONNECTED, ERROR, READY):
                    self.set_state(READY)
                return reply
            frames: list[bytes] = []
            deadline = loop.time() + timeout
            while True:
                remaining = deadline - loop.time()
                try:
                    reply = await self._respuesta(frame, remaining)
                except asyncio.TimeoutError:
                    self._mudo('timeout esperando respuesta (stream)')
                    raise
                self.mudos = 0
                frames.append(reply)
                if reply and reply[0] in stream_until:
                    break
                if len(frames) > 1000:
                    break  # cordura: un nodo hablando sin parar no debe colgar esto para siempre
            # Tambien desde ERROR: un timeout suelto dejaba el error pegado
            # (connected=False en el panel) aunque el enlace siguiera vivo.
            if self.state in (CONNECTED, ERROR, READY):
                self.set_state(READY)
            return frames


async def pump_pushes(wio: Wio, ws, stop: asyncio.Event) -> None:
    """Reenvia al gateway los avisos espontaneos del nodo."""
    while not stop.is_set():
        raw = await wio.pushes.get()
        try:
            await ws.send_json({'op': 'push', 'idx': wio.idx, 'frame': b64(raw)})
        except Exception:
            if raw[0] in MENSAJES:   # se cayó el gateway: se guarda para la próxima conexión
                wio._avisar(raw)
                return


async def keep(wio: Wio, stop: asyncio.Event) -> None:
    """Mantiene el enlace vivo sin pisar comandos en vuelo."""
    first = True
    while not stop.is_set():
        if wio.pausado:
            # «Lo he apagado»: ni se busca (no compite por el Bluetooth) hasta
            # que el panel diga «lo he encendido».
            wio.set_state(OFFLINE, 'en pausa: no se busca')
            wio.despertar.clear()
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(wio.despertar.wait(), 3600)
            first = True
            continue
        motivo = ''
        try:
            if not first:
                wio.set_state(RECONNECTING)
            await wio.connect()
            first = False
            wio.fallos = 0
            while wio.connected and not stop.is_set():
                await asyncio.sleep(2)
            if not stop.is_set():
                log.info('%s: enlace caido', wio.label)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            motivo = str(exc) or type(exc).__name__
            # Por direccion un nodo apagado no da "no encontrado": da un timeout
            # sin texto. Se traduce a algo que el panel pueda ensenar.
            if getattr(wio, 'pair_fallido', False):
                # Visto el 17/10: el PIN no se acepta y luego todo es timeout.
                motivo = 'no empareja con el PIN: quítalo del Bluetooth de Windows y vuelve a emparejarlo'
            elif isinstance(exc, (asyncio.TimeoutError, TimeoutError)) or 'Timeout' in motivo:
                motivo = 'no responde: ¿apagado o sin batería?'
            elif 'not powered on' in motivo or 'POWERED_OFF' in motivo:
                motivo = f'el Bluetooth está apagado en {RELAY_ID}'
            elif 'was not found' in motivo and '6e4000' in motivo:
                # Visto el 19/10: conecta pero no aparece el servicio UART de MeshCore
                # (Windows guarda los servicios viejos, o el WIO está a medio arrancar).
                motivo = 'conecta pero no da el servicio de MeshCore: apágalo y enciéndelo; si sigue, quítalo del Bluetooth de Windows y vuelve a emparejarlo'
            elif 'No Bluetooth adapters' in motivo or 'No powered Bluetooth' in motivo or 'NO_BLUETOOTH' in motivo:
                motivo = f'no hay Bluetooth en {RELAY_ID}'
            wio.set_state(ERROR, motivo)
        await wio.disconnect()
        # disconnect() deja OFFLINE sin motivo; se conserva el del fallo para
        # que el panel lo vea en vez de un "connecting" eterno.
        if motivo:
            wio.last_failure = motivo
            wio.set_state(OFFLINE, motivo)
            wio.fallos += 1
        # Un nodo que no aparece (un WIO apagado o sin
        # bateria) se buscaba cada 9 s: 6 s de escaneo cada vez en la misma
        # radio que usan los WIO conectados. Ahora la espera se dobla hasta
        # BACKOFF_MAX, y un comando del panel para ese nodo la corta.
        espera = min(RETRY * 2 ** min(wio.fallos, 10), BACKOFF_MAX) if wio.fallos > 1 else RETRY
        wio.despertar.clear()
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(wio.despertar.wait(), espera)


def ip_de_salida(url: str) -> str:
    """Con qué IP sale este equipo hacia la Raspberry (sin mandar nada)."""
    u = urllib.parse.urlsplit(url)
    with contextlib.suppress(OSError), socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect((u.hostname, u.port or 443))
        return s.getsockname()[0]
    return '?'


def motivo_gateway(exc: Exception) -> tuple[str, float]:
    """Qué decir y cuánto esperar cuando la Raspberry no deja entrar o no contesta."""
    if isinstance(exc, aiohttp.WSServerHandshakeError) and exc.status == 403:
        # Visto el 26/12/2026: el PC pasó de la wifi al cable, cambió de IP y el puente quedó fuera sin decir por qué.
        return ('la Raspberry rechaza a este equipo (403): sale con la IP %s y no está entre las permitidas. '
                'Si ha cambiado de wifi a cable, añádela con MESHCORE_RELAY_IP en deploy/apply-nginx.sh' % ip_de_salida(GATEWAY_WS), 30)
    if isinstance(exc, aiohttp.ClientConnectorError):   # su texto trae el objeto TLS entero y no dice nada
        return f'la Raspberry no contesta en {exc.host}:{exc.port} (¿apagada, o este equipo en otra red?)', RETRY
    return str(exc) or type(exc).__name__, RETRY


async def session(wios: dict[int, Wio], stop: asyncio.Event, http: aiohttp.ClientSession) -> None:
    # Latido de 120 s (espera del pong: 60 s): conectar por Bluetooth en Windows bloquea
    # el bucle hasta 15-55 s y con 20 s el enlace se cortaba cada minuto (22/10/2026).
    if GATEWAY_WS.startswith('ws://') and not GATEWAY_WS.startswith(('ws://127.', 'ws://localhost')):
        # Con ws:// el token maestro viajaba en claro por la LAN: ya no se conecta.
        raise SystemExit('el token viajaria sin cifrar (ws://): usa wss:// por nginx '
                         '(MESHCORE_GATEWAY_WS=wss://<pi>/api/ble/relay)')
    async with http.ws_connect(GATEWAY_WS, headers={'X-MeshCore-Token': TOKEN, 'X-Relay-Id': RELAY_ID}, heartbeat=120,
                               ssl=GATEWAY_SSL if GATEWAY_WS.startswith('wss://') else True) as ws:
        log.info('gateway conectado: %s', GATEWAY_WS)

        async def _enviar_estado(idx: int) -> None:
            # El fallo de envío va dentro de la task: antes salía como
            # «Task exception was never retrieved» al cerrarse el socket.
            with contextlib.suppress(Exception):
                await ws.send_json({'op': 'status', 'idx': idx, 'status': wios[idx].status()})

        def announce(idx: int) -> None:
            asyncio.create_task(_enviar_estado(idx))

        async def vigia_bucle() -> None:
            # Si algo bloquea el bucle más de unos segundos, el gateway no recibe
            # el pong del heartbeat y corta: así queda escrito quién lo bloqueó.
            loop = asyncio.get_running_loop()
            while True:
                t = loop.time()
                await asyncio.sleep(1)
                retraso = loop.time() - t - 1
                if retraso > 2:
                    log.warning('bucle parado %.1f s (estados: %s)', retraso,
                                ', '.join(f'{w.label}={w.state}' for w in wios.values()))

        for wio in wios.values():
            wio.on_change = announce
            # Lo acumulado sin gateway ya es viejo: el panel no lo quiere.
            # Menos los mensajes: el nodo ya los soltó y no los vuelve a dar.
            for raw in [wio.pushes.get_nowait() for _ in range(wio.pushes.qsize())]:
                if raw[0] in MENSAJES:
                    wio.pushes.put_nowait(raw)

        async def atender(req: dict) -> None:
            # Cada comando en su task: un WIO reconectando (lock cogido) ya no
            # bloquea los comandos del otro WIO.
            idx = int(req['idx'])
            rid = str(req['id'])
            stream_until = req.get('stream_until')
            try:
                if idx not in wios:
                    raise RuntimeError('WIO%s no configurado en este relay' % idx)
                if wios[idx].pausado:
                    raise RuntimeError('WIO%s en pausa (marcado como apagado)' % idx)
                if not wios[idx].connected:
                    wios[idx].despertar.set()
                if stream_until:
                    frames = await wios[idx].command(
                        unb64(req['frame']), timeout=15, stream_until=set(stream_until))
                    resp = {'op': 'reply', 'id': rid, 'ok': True, 'frames': [b64(f) for f in frames]}
                else:
                    out = await wios[idx].command(unb64(req['frame']))
                    # idx: si el gateway ya no espera esto y es un mensaje, sabe de que WIO era.
                    resp = {'op': 'reply', 'id': rid, 'ok': True, 'idx': idx, 'frame': b64(out)}
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.info('WIO%s comando fallido: %s', idx, exc)
                resp = {'op': 'reply', 'id': rid, 'ok': False, 'error': str(exc) or 'el WIO no contesta (timeout)'}
            try:
                await ws.send_json(resp)
            except Exception:
                raw = unb64(resp.get('frame', ''))
                if raw and raw[0] in MENSAJES:   # el nodo ya lo soltó: sale con la próxima conexión
                    wios[idx]._avisar(raw)

        en_vuelo: set[asyncio.Task] = set()
        por_wio: dict[int, list[asyncio.Task]] = {}

        def arrancar(w: Wio) -> None:
            w.on_change = announce
            por_wio[w.idx] = [asyncio.create_task(keep(w, stop)),
                              asyncio.create_task(pump_pushes(w, ws, stop))]
            tasks.extend(por_wio[w.idx])

        def aplicar_config(devices: dict) -> None:
            # Lista de dispositivos del panel (hasta 4 huecos). Los huecos 1 y 2
            # siguen viniendo del entorno si el panel no dice nada de ellos.
            vistos = set()
            for k, d in list(devices.items())[:4]:
                try:
                    idx = int(k)
                except ValueError:
                    continue
                if idx not in (1, 2, 3, 4) or not isinstance(d, dict) or not str(d.get('name', '')).strip():
                    continue
                vistos.add(idx)
                nombre = str(d['name']).strip()[:40]
                nombres = (nombre, nombre.replace('MeshCore-', ''))
                if d.get('address'):
                    _remember_address(idx, str(d['address'])[:17], nombre)
                if idx in wios:
                    wios[idx].names = nombres
                else:
                    wios[idx] = Wio(idx, nombres)
                    arrancar(wios[idx])
                    log.info('%s: añadido desde el panel (%s)', wios[idx].label, nombre)
                    announce(idx)
            for idx in [i for i in wios if i > 2 and i not in vistos]:
                w = wios.pop(idx)
                w.on_change = None
                for t in por_wio.pop(idx, []):
                    t.cancel()
                asyncio.create_task(w.disconnect())
                log.info('%s: quitado desde el panel', w.label)

        tasks = []
        for w in wios.values():
            arrancar(w)
        tasks.append(asyncio.create_task(vigia_bucle()))
        await ws.send_json({'op': 'hello', 'wios': [w.status() for w in wios.values()]})
        try:
            async for msg in ws:
                if msg.type is not aiohttp.WSMsgType.TEXT:
                    continue
                req = json.loads(msg.data)
                if req.get('op') == 'config':
                    aplicar_config(req.get('devices') or {})
                    continue
                if req.get('op') == 'busca':
                    w = wios.get(int(req.get('idx', 0)))
                    if w and not w.connected:
                        w.despertar.set()
                    continue
                if req.get('op') == 'pausa':
                    w = wios.get(int(req.get('idx', 0)))
                    if w:
                        w.pausado = bool(req.get('on'))
                        _guardar_pausa(w.idx, w.pausado)
                        log.info('%s: %s', w.label, 'en pausa (no se busca)' if w.pausado else 'se vuelve a buscar')
                        if w.pausado:
                            asyncio.create_task(w.disconnect())
                        w.despertar.set()
                        announce(w.idx)
                    continue
                if req.get('op') != 'cmd':
                    continue
                t = asyncio.create_task(atender(req))
                en_vuelo.add(t)
                t.add_done_callback(en_vuelo.discard)
            log.info('gateway cerró el enlace: código %s %s', ws.close_code, ws.exception() or '')
        finally:
            for wio in wios.values():
                wio.on_change = None
            tasks += list(en_vuelo)
            for task in tasks:
                task.cancel()
            # Con tope: una llamada de WinRT que ignora la cancelacion (o un
            # lock cogido por ella) colgaba aqui y el relay no volvia a
            # conectar con el gateway nunca.
            await asyncio.wait(tasks, timeout=10)
            for wio in wios.values():
                with contextlib.suppress(Exception):
                    await asyncio.wait_for(wio.disconnect(), 5)


def subir_prioridad() -> None:
    """En Windows el relay puede heredar prioridad «por debajo de lo normal» de quien lo lanza (tarea, supervisor...).
    Con el PC cargado (tests, vídeo, compilaciones) el bucle se paraba 5-18 s y el WIO «no contestaba».
    Se pone por encima de lo normal: gasta muy poca CPU y necesita atender a tiempo."""
    if os.name != 'nt':
        return
    try:
        import ctypes
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = ctypes.c_void_p
        k.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        if k.SetPriorityClass(k.GetCurrentProcess(), 0x00008000):   # ABOVE_NORMAL_PRIORITY_CLASS
            log.info('prioridad del relay: por encima de lo normal')
    except Exception as exc:
        log.warning('no se pudo subir la prioridad: %s', exc)


async def main() -> None:
    global TOKEN
    subir_prioridad()
    if not TOKEN:
        with contextlib.suppress(OSError):
            TOKEN = TOKEN_FILE.read_text(encoding='utf-8').strip()
    if not TOKEN:
        raise SystemExit('Falta MESHCORE_BLE_TOKEN')
    if sys.platform.startswith('linux'):
        # systemd para con SIGTERM: se sale cerrando los enlaces y otro puente puede coger los WIO al momento.
        asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, asyncio.current_task().cancel)
        agente = await agente_bluez()   # noqa: F841  (si se suelta la referencia, BlueZ se queda sin PIN)
    # MESHCORE_WIO2_NAME='' (vacío) = solo un companion: ni se busca el segundo.
    # Sin segundo companion: MESHCORE_WIO2_NAME='-' (o 'off'). En PowerShell
    # poner '' borra la variable y volvía el nombre por defecto (19/10/2026).
    wios = {idx: Wio(idx, names) for idx, names in NAMES.items()
            if names[0] and names[0].strip().lower() not in ('-', 'off', 'no', 'ninguno')}
    stop = asyncio.Event()
    ultimo = ''
    async with aiohttp.ClientSession() as http:
        while not stop.is_set():
            try:
                await session(wios, stop, http)
                ultimo = ''
            except Exception as exc:
                motivo, espera = motivo_gateway(exc)
                if motivo != ultimo:   # el mismo fallo, una vez: cada 3 s llenaba el registro y tapaba lo demás
                    log.warning('gateway: %s', motivo)
                ultimo = motivo
            else:
                espera = RETRY
            await asyncio.sleep(espera)


if __name__ == '__main__':
    with contextlib.suppress(KeyboardInterrupt, asyncio.CancelledError):
        asyncio.run(main())
