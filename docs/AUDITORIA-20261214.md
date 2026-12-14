# Auditoría del Panel MeshCore — 14/12/2026

Informe de lo medido y de lo que queda. Cada punto dice si es **medido** (con datos reales) o **propuesta**.

## 1. Chats: por qué llega tanto de Portugal

Medido sobre `rxlog` (23.524 paquetes, 11/10–14/12) y el chat guardado (64 mensajes).

- El canal «Public» (canal 0) es el **canal nacional portugués**: los mensajes llegan con 6–20 saltos (mediana ~14) y la gente se presenta desde Leiria, Seixal, Braga… Es tráfico de larga distancia que atraviesa toda la red.
- El 2/12 por la noche hubo una **tertulia portuguesa en directo** (MeshTalk): casi todo el chat guardado es de esa noche. No es una noche normal.
- Los mensajes de España son pocos, pero **sí llegan** (VINHAO, 6–12 saltos, SNR ~12 dB). La recepción no es el problema.
- Contactos que conoce el WIO2: **328 repetidores, 277 portugueses, 36 gallegos, 5 del resto de España** (Asturias), según la posición que anuncia cada nodo.
- La malla gallega es más pequeña: menos nodos y menos gente escribiendo en el canal público. No he podido comprobar si la comunidad gallega usa **otro canal** (hashtag) en vez del público; hay que preguntarlo en el Telegram de mesh.gal.
- **Tabla de contactos llena: 350 de 350.** Los repetidores nuevos (también gallegos) pueden no guardarse. El panel lo avisa en Gestión → Equipos y en el resumen del mapa.
- Hueco de datos: no hay paquetes entre el 4 y el 13/12 (relay o WIO apagados). Las estadísticas de saltos solo cubren los días con captura.
- El 94 % de las filas del `rxlog` no guardan la ruta (formato antiguo), así que las estadísticas de saltos usan solo ~1.400 paquetes recientes.

**Hecho (v1.45–1.46):** botón «Liberar contactos lejanos…» (el 14/12 bajó el WIO2 de 350 a 90 contactos: se quitaron 260 repetidores a más de 200 km) y filtro de zona «Solo Galicia» (y las demás comunidades). **Pendiente:** preguntar a mesh.gal qué canal/preset usa Galicia.

## 2. Hash de 2 bytes y firmware 1.19

- Medido: de los paquetes con ruta, **65 % llega ya con hash de 2 bytes** (939), 34 % con 1 byte (486) y 9 con 3 bytes. La red ya está mayoritariamente en 2 bytes (un bot portugués lo anunció el 2/12).
- El WIO2 lleva firmware **1.15.0** y hash de **1 byte** para lo que emite. Con 328+ repetidores y solo 256 valores posibles, los hashes de 1 byte **colisionan seguro**: la ruta de un mensaje puede salir ambigua.
- Vale la pena actualizar a 1.19.0 y pasar a 2 bytes **si** tu zona es 1.14 o superior. No se puede hacer en remoto (el bootloader pide USB). Mientras tanto el WIO2 sigue funcionando.

## 3. Diseño, móvil y botones

Medido con Playwright en 390×844 (móvil) y 1300×900 (escritorio), sobre datos de ejemplo.

- Sin desbordes horizontales, sin identificadores duplicados, todos los botones con nombre.
- Corregido en 1.43.1: «Responder» y «Ruta» del chat (21 px → 36 px en táctil) y botones de lectura del repetidor (30 → 36 px).
- Pendiente (propuesta): las pestañas superiores y los botones +/− del mapa miden 30 px; en móvil conviene 36 px.
- «Terminal →» ya no se muestra por el dominio externo (apuntaba a la IP de casa).
- El carrusel de la pestaña «Red» se desliza en horizontal a propósito; no es un error.

## 4. Mapa

- El mapa pinta vecinos hasta 1.200 km: con ~330 repetidores, casi todos portugueses, se llena de pines y «Ver todo» aleja el mapa hasta Lisboa.
- Hecho: resumen por zonas junto a los controles (Galicia / Portugal / resto de España / sin posición) y aviso de tabla llena.
- Hecho: filtro de zona (17 comunidades más Portugal, cajas aproximadas por la posición anunciada) y «Solo cercanos (<150 km)». Pendiente: agrupar pines (clusters).
- Posición del propio WIO: está en 0,0 (el panel lo avisa). No saldrá en los mapas de la red hasta que se le ponga posición; es decisión tuya (privacidad).

## 5. Carga y rendimiento

Medido: Pi con carga 0,45, disco 23 %, API 2–25 ms. Por el dominio externo, Cloudflare añade ~45 ms de conexión.

- Corregido: nginx no comprimía nada detrás de Cloudflare y el JSON no estaba en `gzip_types`.
- Pesos con gzip: `index` 32 KB, `panel-principal.js` 64 KB, `leaflet.js` 43 KB, `rxlog` 35 KB (237 KB sin comprimir).
- Hecho: las imágenes y la librería del mapa (273 KB) se cachean un día en el navegador. El código y los datos siguen sin caché a propósito (tras cerrar sesión, «Atrás» no debe enseñar el panel).
- Medido: `rxlog` no se pide al cargar, solo al abrir el diálogo «Ruta» y ya con `desde`; al cargar solo se piden `chat` y `vecinos`.
- Hecho (1.46.2): la pantalla de carga ya no espera a los mosaicos del mapa (de ~8,6 s a ~1,6 s con mosaicos lentos o bloqueados).

## 6. Seguridad e integridad

Medido: API con 401 sin sesión, relay solo desde la IP fija del PC (reservada en el router, comprobada), acceso externo detrás de Cloudflare Access (solo admin), cabeceras estrictas, secretos con permisos 600, datos sin líneas corruptas.

## 7. Tests

- e2e completo y test de iPhone: **pasan**.
- Arreglados dos tests antiguos que esperaban una distribución de Analítica ya cambiada.
- Pendiente (anterior): `test_auth_bcrypt.py` falla por una ruta; `test_repeater.py` se salta si falta `meshcore-py`.

## 8. Lista de mejoras, por orden

1. ~~Liberar contactos lejanos del WIO2~~ (hecho).
2. Preguntar a mesh.gal el canal/preset de Galicia.
3. Actualizar WIO2 a 1.19.0 y pasar a hash de 2 bytes.
4. ~~Caché de estáticos~~ (hecho).
5. ~~Filtro «Solo Galicia»~~ (hecho); clusters en el mapa.
6. Objetivos táctiles de 36 px en pestañas y zoom del mapa.
7. Telemetría/GPS por suscripción (necesita equipo real con sensor).
