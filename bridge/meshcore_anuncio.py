"""Anuncios de nodos MeshCore (paquete de tipo 4), leídos del aire.

Carga: clave pública 32 · hora 4 · firma 64 · datos (tipo, posición y nombre). El WIO entrega estos paquetes
tal cual, sin comprobar la firma, y la radio es de cualquiera: aquí se comprueba, para que nadie se haga pasar por otro.
La comprobación es la de referencia de la RFC 8032 (Ed25519): solo maneja datos públicos, así que da igual que no sea
de tiempo constante, y evita instalar una dependencia. Unos milisegundos por anuncio.
"""
import hashlib
import struct

_P = 2 ** 255 - 19
_Q = 2 ** 252 + 27742317777372353535851937790883648493
_D = -121665 * pow(121666, _P - 2, _P) % _P
_RAIZ = pow(2, (_P - 1) // 4, _P)


def _suma(a, b):
    m, n = (a[1] - a[0]) * (b[1] - b[0]) % _P, (a[1] + a[0]) * (b[1] + b[0]) % _P
    c, d = 2 * a[3] * b[3] * _D % _P, 2 * a[2] * b[2] % _P
    e, f, g, h = n - m, d - c, d + c, n + m
    return e * f % _P, g * h % _P, f * g % _P, e * h % _P


def _por(k, a):
    r = (0, 1, 1, 0)
    while k:
        if k & 1:
            r = _suma(r, a)
        a, k = _suma(a, a), k >> 1
    return r


def _punto(b):
    y = int.from_bytes(b, 'little')
    signo, y = y >> 255, y & (1 << 255) - 1
    if y >= _P:
        return None
    x2 = (y * y - 1) * pow(_D * y * y + 1, _P - 2, _P) % _P
    x = pow(x2, (_P + 3) // 8, _P)
    if (x * x - x2) % _P:
        x = x * _RAIZ % _P
    if (x * x - x2) % _P or (not x and signo):
        return None
    if x & 1 != signo:
        x = _P - x
    return x, y, 1, x * y % _P


_G = _punto((4 * pow(5, _P - 2, _P) % _P).to_bytes(32, 'little'))


def firma_vale(clave: bytes, mensaje: bytes, firma: bytes) -> bool:
    if len(clave) != 32 or len(firma) != 64:
        return False
    a, r, s = _punto(clave), _punto(firma[:32]), int.from_bytes(firma[32:], 'little')
    if a is None or r is None or s >= _Q:
        return False
    h = int.from_bytes(hashlib.sha512(firma[:32] + clave + mensaje).digest(), 'little') % _Q
    m, n = _por(s, _G), _suma(r, _por(h, a))
    return not ((m[0] * n[2] - n[0] * m[2]) % _P or (m[1] * n[2] - n[1] * m[2]) % _P)


def leer(c: bytes) -> dict | None:
    """{pubkey, ts, advType, lat, lon, name} de la carga de un anuncio; None si no se entiende o la firma no es suya."""
    if len(c) < 102:
        return None
    que, i, lat, lon = c[100], 101, 0, 0
    if que & 0x10:
        if len(c) < 109:
            return None
        lat, lon = (v / 1e6 for v in struct.unpack_from('<ii', c, 101))
        i = 109
        if abs(lat) > 90 or abs(lon) > 180:
            lat = lon = 0
    i += 2 * bool(que & 0x20) + 2 * bool(que & 0x40)   # reservados por el protocolo
    nombre = c[i:].split(b'\0')[0].decode('utf-8', 'ignore') if que & 0x80 else ''
    nombre = ' '.join(''.join(x if x.isprintable() or x == '\u200d' else ' ' for x in nombre).split())[:32]
    if not nombre or not 1 <= que & 15 <= 4 or not firma_vale(c[:32], c[:36] + c[100:], c[36:100]):
        return None
    return {'pubkey': c[:32].hex(), 'ts': int.from_bytes(c[32:36], 'little'),
            'advType': que & 15, 'lat': lat, 'lon': lon, 'name': nombre}
