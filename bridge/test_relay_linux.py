"""El relay en Linux (la propia Raspberry): conecta con el aparato entero que da el escaneo, empareja con PIN
solo a sus WIO, rehace el vínculo perdido y suelta un enlace que quedó cogido."""
import asyncio
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshcore_ble_relay as r  # noqa: E402

r.WINDOWS = False
r.ADDR_FILE = Path(tempfile.mkdtemp()) / 'addr.json'
MAC = 'DD:E0:AE:00:00:01'
RUTA = '/org/bluez/hci0/dev_' + MAC.replace(':', '_')
hechos = []


class Escaner:
    visible = True

    @staticmethod
    async def find_device_by_address(addr, timeout):
        return Escaner._dev() if Escaner.visible and addr == MAC else None

    @staticmethod
    async def discover(timeout):
        return [Escaner._dev()] if Escaner.visible else []

    @staticmethod
    def _dev():
        return r.BLEDevice(MAC, 'MeshCore-CASA', {'path': RUTA})


class Cliente:
    falla = ''

    def __init__(self, device, timeout=0, pair=False):
        assert device.details['path'] == RUTA      # sin la ruta, BlueZ no puede conectar
        self.pair, self.is_connected = pair, False

    async def connect(self):
        hechos.append(('conecta', self.pair, r.se_empareja(RUTA), r.se_empareja(RUTA[:-1] + '9')))
        self.is_connected = True

    async def start_notify(self, *_a):
        if Cliente.falla:
            Cliente.falla, motivo = '', Cliente.falla
            raise RuntimeError(motivo)

    async def disconnect(self):
        self.is_connected = False

    async def unpair(self):
        hechos.append('olvida')


async def soltar(addr):
    hechos.append(('suelta', addr))


async def main():
    r.BleakScanner, r.BleakClient, r.soltar_bluez = Escaner, Cliente, soltar
    w = r.Wio(1, ('MeshCore-CASA', 'CASA'))
    await w.connect()
    assert w.connected and w.state == r.CONNECTED and hechos == [('conecta', True, True, False)], hechos
    assert not r.EMPAREJANDO and r._known_addresses() == {'1': MAC}
    await w.disconnect()

    # El WIO perdió su lado del vínculo: el intento siguiente lo olvida y empareja de nuevo.
    hechos.clear()
    Cliente.falla = '[org.bluez.Error.NotPermitted] not permitted'
    try:
        await w.connect()
        raise SystemExit('tenía que fallar')
    except RuntimeError:
        pass
    assert w.rehacer_vinculo and not w.connected and not r.EMPAREJANDO
    await w.connect()
    assert w.connected and hechos[1] == 'olvida' and not w.rehacer_vinculo, hechos
    await w.disconnect()

    # Apagado: no se intenta conectar a ciegas, y se suelta por si BlueZ lo tenía cogido.
    hechos.clear()
    Escaner.visible = False
    try:
        await w.connect()
        raise SystemExit('tenía que fallar')
    except RuntimeError as e:
        assert 'no encontrado' in str(e)
    assert hechos == [('suelta', MAC)] and w.state == r.OFFLINE and not w.visto
    print('OK relay en Linux')


asyncio.run(main())
