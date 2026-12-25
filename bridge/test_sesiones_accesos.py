"""«Cerrar todas las sesiones», registro de accesos y cuerpos mal formados (400, nunca 500)."""
import asyncio
import json
import os
import pathlib
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
tmp = pathlib.Path(tempfile.mkdtemp())
h = subprocess.run(['openssl', 'passwd', '-apr1', '-salt', 'TestSalt', '-stdin'], input=b'secreta123',
                   capture_output=True).stdout.decode().strip()
(tmp / 'htpasswd').write_text(f'ana:{h}\n')
os.environ.update(MESHCORE_BLE_TOKEN='t', MESHCORE_HTPASSWD=str(tmp / 'htpasswd'),
                  MESHCORE_SESSION_SECRET_FILE=str(tmp / 'secreto'), MESHCORE_REVOKED_FILE=str(tmp / 'rev.json'),
                  MESHCORE_ACCESOS_FILE=str(tmp / 'accesos.json'), MESHCORE_HISTORY_FILE=str(tmp / 'h.jsonl'),
                  MESHCORE_CHAT_FILE=str(tmp / 'chat.json'), MESHCORE_VECINOS_FILE=str(tmp / 'vec.json'))
from aiohttp.test_utils import TestClient, TestServer  # noqa: E402
import meshcore_auth as am  # noqa: E402
import meshcore_ble_gateway as gw  # noqa: E402

H = {'X-MeshCore-Token': 't', 'X-Real-IP': '203.0.113.5'}


async def main():
    async with TestClient(TestServer(gw.app)) as c:
        async def entra(u, p):
            return (await c.post('/api/auth/login', headers=H, json={'username': u, 'password': p})).status
        assert await entra('ana', 'mala') == 401
        assert await entra('mi-clave-por-error', 'x') == 401
        assert await entra('ana', 'secreta123') == 200
        a = am.make_session('ana')
        am.SESSION_HOURS += 1   # en el mismo segundo saldrían dos sesiones idénticas
        b = am.make_session('ana')
        ck = lambda s: {'Cookie': f'{am.COOKIE_NAME}={s}'}
        c.session.cookie_jar.clear()
        j = await (await c.get('/api/auth/whoami', headers=ck(a))).json()
        assert [x['ok'] for x in j['accesos']] == [True, False, False], j
        assert j['accesos'][0]['ip'] == '203.0.113.5'
        assert 'mi-clave-por-error' not in (tmp / 'accesos.json').read_text(), 'guarda lo tecleado como usuario'
        assert 'accesos' not in await (await c.get('/api/auth/whoami')).json(), 'los accesos se ven sin sesión'
        # Sin sesión válida nadie puede echar a los demás.
        assert (await c.post('/api/auth/logout?todas=1')).status == 401
        assert am.read_session(b) == 'ana'
        # Salir normal cierra solo la propia; «todas» cierra también las demás.
        assert (await c.post('/api/auth/logout', headers=ck(a))).status == 200
        assert am.read_session(a) is None and am.read_session(b) == 'ana'
        # Cerrada es cerrada: base64 se salta los caracteres raros, y una copia retocada seguía valiendo.
        for copia in (a + '.', a[:9] + '!' + a[9:], a + '\n', a.rstrip('=') + '===='):
            assert am.read_session(copia) is None, copia
            assert am.read_session(b + '.') is None
        # Sin sesión no se apunta nada: con cookies inventadas el fichero crecía sin fin.
        antes = (tmp / 'rev.json').read_text()
        for i in range(5):
            falsa = am.base64.urlsafe_b64encode(b'x|9999999999|' + b'A' * (900 + i)).decode()
            assert (await c.post('/api/auth/logout', headers=ck(falsa))).status == 200
        assert (tmp / 'rev.json').read_text() == antes
        am.SESSION_HOURS += 1
        d = am.make_session('ana')
        assert (await c.post('/api/auth/logout?todas=1', headers=ck(d))).status == 200
        assert am.read_session(b) is None and am.read_session(d) is None
        assert am.read_session(am.make_session('ana')) == 'ana', 'después se puede volver a entrar'
        # Entradas mal formadas.
        for m, u, k in (('post', '/api/ble/chat', 'entries'), ('put', '/api/ble/vecinos/1', 'contacts')):
            r = await getattr(c, m)(u, headers=H, json={k: {'a': 1}})
            assert r.status == 400, (u, r.status)
        r = await c.post('/api/ble/wio/1/login', headers=H, json={'pubkey': 'aa' * 32, 'password': 'x' * 16})
        assert r.status == 400, r.status
    for i in range(60):
        am.anotar_acceso('ana', '::1', True)
    assert len(json.loads((tmp / 'accesos.json').read_text())) == am.ACCESOS_MAX

asyncio.run(main())
print('OK sesiones y accesos')
