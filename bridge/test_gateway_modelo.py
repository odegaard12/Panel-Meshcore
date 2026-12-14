"""DEVICE_INFO: version de firmware y modo de hash de ruta (byte 81, firmware v10+)."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ['MESHCORE_BLE_TOKEN'] = 't'
os.environ['MESHCORE_HISTORY_FILE'] = os.path.join(tempfile.mkdtemp(), 'h.jsonl')
import meshcore_ble_gateway as gw  # noqa: E402


def trama(largo, modo=None):
    r = bytearray(largo)
    r[0], r[1], r[2], r[3] = 0x0D, 10, 175, 40
    r[8:20] = b'1 Dec 2026'.ljust(12, b'\0')
    r[20:60] = b'Seeed Wio Tracker L1 Pro'.ljust(40, b'\0')
    r[60:80] = b'v1.19.0'.ljust(20, b'\0')
    if modo is not None:
        r[81] = modo
    return bytes(r)


i = gw.parse_device_info(trama(82, 1))
assert i['version'] == 'v1.19.0' and i['path_hash_mode'] == 1 and i['modelo'].startswith('Seeed')
assert gw.parse_device_info(trama(80))['path_hash_mode'] is None          # firmware antiguo
assert gw.parse_device_info(trama(82, 3))['path_hash_mode'] is None       # 3 = no usar
print('OK modelo: firmware y modo de hash')
