"""El relay se sube a sí mismo a prioridad «por encima de lo normal» en Windows (con el PC cargado se paraba el bucle).
Uso: bridge/.venv/Scripts/python.exe bridge/test_relay_prioridad.py   (en otros sistemas no hace nada y sale bien)"""
import ctypes
import importlib.util
import os
import sys
from pathlib import Path

if os.name != 'nt':
    print('OK (solo aplica a Windows)')
    sys.exit(0)
os.environ.setdefault('MESHCORE_BLE_TOKEN', 'x')
spec = importlib.util.spec_from_file_location('relay', Path(__file__).with_name('meshcore_ble_relay.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
k = ctypes.windll.kernel32
k.GetCurrentProcess.restype = ctypes.c_void_p
k.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
k.GetPriorityClass.argtypes = [ctypes.c_void_p]
k.SetPriorityClass(k.GetCurrentProcess(), 0x4000)          # simula heredar BelowNormal
m.subir_prioridad()
assert k.GetPriorityClass(k.GetCurrentProcess()) == 0x8000, 'no subió a AboveNormal'
print('OK: el relay se pone en AboveNormal')
