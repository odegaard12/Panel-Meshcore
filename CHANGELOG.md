# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versiones
según [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

## [1.65.0] - 2027-01-01

### Arreglado

- «Por dónde llegó»: un privado que vino por ruta fija decía «directo» aunque hubiera dado saltos. Ahora dice que en esos paquetes no queda escrito el camino.
- Nodos: la marca «nuevo» se ve siempre. En los nombres largos se cortaba con el nombre.
- Chat en el móvil: el subtítulo («4 personas · 10 mensajes») ya no se corta, pasa a dos líneas.
- Nodos: tus equipos dicen solo «Conectado», «Sin conectar» o «Tu repetidor». Lo demás ya lo dice el botón «Ajustes».

### Cambiado

- «Por dónde llegó» pasa a ser una lista: un repetidor por línea, agrupados por zona, con los kilómetros de cada salto y el total. Los otros caminos del mismo mensaje salen plegados.

### Añadido

- `tools/e2e/test_letras.py`, enganchado a la CI: nada se corta en el móvil con tres letras de distinto ancho.

## [1.64.0] - 2027-01-01

### Arreglado

- Chat: un mensaje que el WIO guardó sin conexión y entregó después ya no enseña la ruta ni la zona de otro paquete que sonaba al recogerlo. Las que se guardaron mal se quitan solas, y «Por dónde llegó» explica por qué de esos no se sabe.
- Analítica: el ritmo ya no reparte los paquetes entre las horas en las que no había ningún WIO conectado (decía 13 por hora cuando eran 228).
- Analítica: las horas sin escuchar salen rayadas en «Cuándo hay más tráfico» y «Actividad por hora»; antes parecían horas de silencio en la red.
- Mapa en el móvil: la barra de zonas cabe entera con cualquier letra y el botón de capas ya no corta «Todos». Hasta 400 px de ancho solo se ve la cifra de la zona elegida.
- Nodos en el ordenador: las pestañas caben en una fila.

### Añadido

- Si al WIO se le llena la memoria estando sin conexión (256 mensajes), el chat avisa de que pueden faltar los primeros de ese rato. En Gestión → Equipos se ve cuántos es lo más que ha guardado.

### Cambiado

- Analítica: «Vecinos por saltos» pasa a ser «Saltos de lo que oyes», contado con los paquetes oídos. Casi ningún nodo tiene ruta fija y la gráfica salía con una sola barra.

## [1.63.3] - 2026-12-30

### Arreglado

- Mapa en el ordenador: los botones de zona (Galicia, España, Portugal, Todos) ya no quedan debajo del zoom en pantallas grandes ni encima del estado de los WIO en ventanas estrechas.

### Añadido

- En «Dudas»: qué quiere decir «16h» en un mensaje (saltos, no horas) y cómo se cuentan.

## [1.63.2] - 2026-12-30

### Arreglado

- En el móvil cuesta menos acertar con el dedo en los datos de un mensaje y en los enlaces a «Dudas»: la zona que responde es mayor.
- Sin puente Bluetooth, el chat dice cuál falta y desde cuándo, y en el móvil el aviso ya no se corta a la mitad.
- Mapa: los nombres se recolocan siempre tras un cambio. Con el equipo muy cargado podían quedarse unos encima de otros.
- Lectores de pantalla: la ayuda de los datos del repetidor se abre como el resto de desplegables, los apartados plegados dicen si están abiertos y en el móvil la página vuelve a tener título. La revisión automática mira ahora también «Dudas» y el tamaño de teléfono.

## [1.63.1] - 2026-12-29

### Añadido

- Buscador en «Dudas», y enlaces a la pregunta que toca desde Nodos y Analítica.
- En el chat, al tocar los saltos, la señal o la zona de un mensaje se dice qué significa. Antes solo salía con ratón.

## [1.63.0] - 2026-12-28

### Añadido

- Pestaña «Dudas»: cómo funciona MeshCore, cómo se escribe, cómo se leen las webs y mapas de la red, qué se sabe de ti y
  qué hacer cuando algo no va. Sustituye a Gestión → Ayuda.
- Gestión → Equipos dice si cada WIO comparte tu ubicación, en sus anuncios o por telemetría. Si lo hace, el panel avisa y
  se corta con un botón.

### Corregido

- La revisión del WIO daba por aviso no tener la posición puesta, cuando es lo más privado.

## [1.62.1] - 2026-12-28

### Cambiado

- Con el teclado, el mapa ya no obliga a pasar por cada vecino: se llega antes al chat.
- El chat no se monta hasta que se abre, así que el panel hace menos trabajo al arrancar.

### Corregido

- El mensaje de un nodo con el reloj atrasado unos días salía con esa fecha, enterrado entre los viejos. Si al WIO se le
  vació la cola después, sale con la hora de llegada.
- La hora y los datos de los mensajes enviados se leían mal sobre el verde.

## [1.62.0] - 2026-12-28

### Corregido

- Con el teléfono tumbado, el chat no enseñaba ningún mensaje. Ahora el mapa va a un lado y el chat o el panel al otro.
- Un teléfono grande tumbado recibía la versión de ordenador encogida, con letra diminuta.
- Al girar el teléfono se quedaba la altura del panel que tenía de pie.
- En el teléfono, el chat perdía la altura elegida al abrirse el teclado o esconderse la barra del navegador.
- Los filtros de Nodos salían con las esquinas recortadas («odos» en vez de «Todos») al ocupar dos filas.

## [1.61.1] - 2026-12-28

### Añadido

- Guía para guardar los datos del panel y volver a montarlo en otra Raspberry (`deploy/DESPLIEGUE.md`).

### Corregido

- Un número imposible (infinito) en una petición, por ejemplo al recuperar una copia estropeada, se guardaba y dejaba
  el chat sin abrir en todos los navegadores. Ahora se rechaza.

## [1.61.0] - 2026-12-28

### Añadido

- La copia de seguridad de Gestión → Datos lleva también el histórico del repetidor (batería, ruido, paquetes), y lo
  recupera sin repetir ni pisar nada. Las copias hechas con versiones anteriores siguen valiendo.

## [1.60.0] - 2026-12-28

### Añadido

- Gestión → Equipos → Puente Bluetooth: cuántas horas se ha estado sin conexión con el WIO en los últimos 7 días.
- Si la Raspberry deja de contestar con el panel abierto, una franja lo dice en todas las pestañas y desde qué hora es
  lo que se ve. Antes el chat aconsejaba apagar y encender el WIO, que no tenía la culpa.
- `instalar-puente-pi.sh --medir` pide los WIO al PC mientras mide y se los devuelve al acabar. Si no los oye, dice
  si oye otros aparatos: así se sabe si el WIO queda lejos o si falla el Bluetooth.

### Corregido

- El chat ya no dice «Pueden faltar mensajes» si no faltan: un WIO encendido guarda hasta 256 y los entrega al volver
  la conexión. Solo se señalan los ratos de los que no llegó nada.
- Tras un corte de luz, una línea a medio escribir en el histórico o en el registro de radio ya no los deja vacíos
  ni se lleva por delante la muestra siguiente.
- Recién arrancada, la Raspberry espera a tener la hora de la red antes de recoger mensajes: quedaban con la de antes
  del corte.
- Con la Raspberry apagada, entrando por un túnel sale la página propia (y vuelve sola) en vez de su error 5xx.
- El registro del puente dice que la Raspberry no contesta, sin volcar el error interno.

## [1.59.0] - 2026-12-28

### Añadido

- El chat dice los ratos en que no se pudo escuchar la radio (PC dormido, puente o WIO apagados): el WIO guarda pocos
  mensajes en su cola, y antes parecía que nadie había hablado. Cuenta desde 20 minutos seguidos.

## [1.58.0] - 2026-12-27

### Añadido

- Zona de los mensajes que entran por un repetidor que no está en la agenda: se deduce por los repetidores que van
  pegados a él en las rutas oídas.
- «Ruta» enseña los primeros repetidores de un mensaje aunque su paquete ya no esté en el registro de radio, y dice
  la zona de los que no tienen nombre.
- Nodos: filtro «España, entera», como en el mapa y en el chat.

## [1.57.0] - 2026-12-27

### Añadido

- Botones de zona en el mapa y en el chat: la de tu repetidor, España, Portugal y todos, cada uno con su cuenta.
  Con todo a la vista, los nodos del otro país salen más apagados.
- Cada mensaje de canal dice de qué zona viene. Es aproximado: la del primer repetidor conocido que lo recogió y,
  si no se sabe, la de otros mensajes de la misma persona.
- Filtrar el chat no borra nada: lo de otras zonas se esconde, no avisa ni cuenta como sin leer, y una línea dice
  cuántos mensajes no se ven. Lo tuyo, los privados y lo que te menciona se ven siempre.
- La Raspberry guarda con cada mensaje los tres primeros repetidores de su camino. Los anteriores a esta versión
  se completan mientras su paquete siga en el registro de radio.

### Cambiado

- Al encuadrar el mapa se deja sitio para los botones de arriba.
- El aviso de «configuración de ejemplo» baja un poco: tapaba esos botones en una instalación nueva.

## [1.56.2] - 2026-12-27

### Corregido

- Detrás de Cloudflare u otro cortafuegos, el panel podía quedarse en «Cargando» para siempre: muchos bloquean
  la ruta `/vendor/` por los escáneres, y de ahí salía el mapa. Ahora va en `/leaflet/`.
- Si no llega un fichero o el panel no arranca, la pantalla de carga dice qué falta y deja recargar.

## [1.56.1] - 2026-12-27

### Añadido

- La página de entrada explica qué hacer si la contraseña no vale: cuál es y cómo poner otra desde la
  Raspberry. Se abre sola al segundo fallo.

### Corregido

- «Añadir a la agenda» con la agenda llena y el reemplazo automático activado: el WIO echaba al contacto más
  antiguo sin decir a quién. Ahora se comprueba antes y el panel pregunta a quién quitar.
- Un nodo recién guardado por el WIO podía salir horas como «Sin guardar»: si se oye a alguien que no está en
  la copia de la agenda, la Raspberry la vuelve a leer (como mucho cada media hora).
- Al entrar se quitan los espacios que el móvil deja junto al usuario, y el aviso ya escribe bien «contraseña».

## [1.56.0] - 2026-12-27

### Añadido

- Nodos se puede filtrar por zona y por cuándo se oyó cada uno (24 horas, una semana, un mes o callados
  hace más de un mes). Hay dos grupos nuevos: «Directos» y «Sin guardar» (los que se oyen pero no están en la agenda).
- Tocar otra vez la cabecera de una columna de Nodos invierte el orden.
- El título de la pestaña del navegador dice en qué sección estás.

### Cambiado

- Accesibilidad: los títulos de cada sección son encabezados de verdad y un lector de pantalla puede saltar
  de uno a otro.

### Corregido

- En el móvil, los avisos tapaban el título de Nodos, Analítica y Gestión, y seguían ahí al cambiar de pestaña.
- En Nodos y en el Chat, al actualizarse la lista sola, quien usa teclado o lector de pantalla ya no pierde el sitio.
- Un nodo ajeno cuyo nombre acababa como el de tu WIO salía marcado como tuyo y desaparecía de la lista.

### Seguridad

- Fallar la contraseña a propósito desde varias direcciones ya no deja fuera al dueño: desde donde ya se ha
  entrado bien solo cuenta el tope de esa dirección.
- Avisos de mensajes al móvil: uno por minuto como mucho, con los nombres juntos. Antes, quien te mencionara
  sin parar en un canal lo hacía sonar sin parar.
- Los nodos nuevos oídos por radio se apuntan en el disco una vez por minuto, no en cada anuncio.

## [1.55.0] - 2026-12-27

### Añadido

- Si la agenda del WIO está llena, «Añadir a la agenda» propone cambiarlo por el repetidor que lleva más
  tiempo sin oírse. Antes solo decía que no cabía.
- «Hacer sitio en la agenda…» (antes «Liberar contactos lejanos…») deja elegir: los que no se oyen hace
  30 días, los que están a más de 200 km o los que cumplen las dos cosas.

### Corregido

- «Visto hace…» usa la hora a la que lo oyó tu WIO. Antes usaba la que anuncia el propio nodo, y los que
  tienen el reloj mal salían como vistos hace años. Si ninguna hora es fiable, no se inventa.
- Al hacer sitio ya no se quitan los que tienen favorito, apodo o nota, ni los tuyos, ni los que se oyen
  directos. Antes solo se miraba la distancia.

## [1.54.1] - 2026-12-27

### Corregido

- «Nuevos» ya no se llena de golpe cuando la Raspberry lee la agenda de un WIO tras días sin hacerlo:
  lo que aparece entonces no se cuenta como oído por primera vez hoy.

### Seguridad

- El servicio del gateway se instala mucho más cerrado: solo escribe en tu carpeta, no puede cambiar su
  propio código, ni leer tus claves SSH, ni usar Docker. En una instalación que ya existe, se aplica al
  volver a lanzar `bridge/install-pi.sh`.

## [1.54.0] - 2026-12-26

### Mejorado

- La Raspberry guarda sola la agenda de cada WIO al conectarlo y cada 6 horas. Antes solo lo hacía con
  un panel abierto, y podía quedarse vieja durante días.
- El registro del puente ya no repite seis líneas por minuto con un WIO apagado: apunta el fallo una vez
  y, cada hora, cuántos intentos van. Lo útil dura semanas en lugar de días.

## [1.53.2] - 2026-12-26

### Mejorado

- Si no queda ningún puente Bluetooth, el panel dice cuál fue el último, cuánto hace que se fue y qué
  comprobar (que el PC esté encendido y no haya cambiado de IP al pasar de wifi a cable).
- El resumen de conexiones cambia a la vez que la ficha del WIO; durante unos segundos decían lo contrario.
- Los scripts y ficheros de configuración conservan los finales de línea de Linux al descargar el repo
  en Windows: copiados desde ahí a la Raspberry, no arrancaban.

## [1.53.1] - 2026-12-26

### Corregido

- Si la Raspberry rechaza al puente porque el PC ha cambiado de IP (por ejemplo, de la wifi al
  cable), el registro dice con qué IP sale y cómo permitirla. Antes repetía un «403» cada 3
  segundos; ahora cada fallo se apunta una vez y ese se reintenta cada 30.
- `deploy/apply-nginx.sh` parte de la configuración activa (`sites-enabled`). Si se había editado ahí
  a mano, leía la de `sites-available`, que podía ser vieja, y la copia de seguridad era de esa.

### Mejorado

- Los datos del panel (JSON) viajan comprimidos.

## [1.53.0] - 2026-12-25

### Añadido
- **¿Aguanta la batería?** Analítica mira a cuánto llega el repetidor cada amanecer y dice si el sol repone lo que gasta o en cuántos días se quedará justa.
- **Buscar en todo el chat:** mira el historial entero de la Raspberry, no solo lo último, y enseña en qué otras conversaciones sale.
- **Nodos nuevos:** los que se oyen por primera vez esta semana salen marcados y tienen su pestaña.
- **Todos los nodos que se oyen, no solo los 350 que caben en un WIO.** La Raspberry lee cada anuncio que llega por radio, comprueba su firma y lo apunta: salen en la lista, en el mapa y en «Comprobar enlace», y con un botón se añaden a la agenda para escribirles.
- **Cómo te llega cada nodo:** su ficha enseña qué días se le ha oído, por qué repetidores viene y con qué señal cuando llega directo.
- **Por dónde te entra la red:** Analítica → Señal dice qué repetidores te pasan los paquetes y cuánto dependes de cada uno.
- **Copia de seguridad:** Gestión → Datos baja en un fichero el chat y tus apodos y notas, y los recupera sin pisar lo que ya haya.

### Seguridad
- **La contraseña del repetidor solo va al tuyo.** Antes valía el primero cuyo nombre contuviera el de `config.js`; ahora tiene que ser el que ya mides o llamarse exactamente igual, y si su clave ha cambiado te lo pregunta antes de mandar nada.
- Una cookie de sesión retocada ya no sigue valiendo después de «Cerrar sesión», y solo se apuntan cierres de sesiones de verdad.
- La consola del repetidor no acepta letras raras en los ajustes, salvo en el nombre.
- La contraseña que crea el instalador se enseña en cuanto se crea: si algo fallaba después, se perdía.

### Corregido
- **Dos contactos con el mismo nombre ya no comparten conversación.** Cada uno tiene la suya, con el principio de su clave, y no se puede escribir a uno creyendo que es el otro.
- **Un mensaje largo se cortaba sin avisar.** El contador va en lo que de verdad cabe por radio (las tildes cuentan doble) y, si sobra, lo dice antes de enviar.
- **Con el historial lleno**, abrir el panel en otro navegador volvía a subir mensajes viejos y echaba a otros más nuevos.
- Si las notas de los contactos no se habían podido leer, guardar una borraba lo que ya había apuntado.
- «Reenviar» borraba lo que estuvieras escribiendo.
- Sin conexión con la Raspberry, el chat seguía diciendo que escuchaba.
- Un WIO enlazado que no contesta retrasaba los mensajes del otro hasta 20 segundos.
- Los nodos propios salían grises o fuera de sitio en el mapa hasta recargar.
- «Actualizar» en Nodos no decía por qué fallaba, y la traza de ruta solo salía por los WIO 1 y 2.
- Quien solo tiene un WIO veía un segundo que no existe.
- Con el panel abierto de un día para otro salían dos «Hoy» en el chat.
- El puente podía enlazar un WIO con la dirección de otro, y perdía un mensaje si se cortaba justo al entregarlo.
- En «Cómo cambia la señal durante el día» dos etiquetas se pisaban.
- Los avisos al móvil dan los voltios con coma y sin suponer cómo está montado tu repetidor.
- Cambiar un solo ajuste de nginx o del puente borraba los demás.

### Cambiado
- La página pesa menos y, en una pestaña que no estás mirando, pregunta cada 15 segundos en vez de cada 3.

## [1.52.0] - 2026-12-24

### Añadido
- **Dónde poner un repetidor:** si el terreno tapa un enlace, «Comprobar enlace» busca el mejor punto del camino para uno que oiga a los dos extremos y lo enseña en el mapa.
- **Los nombres salen en el mapa**, sin pisarse: si dos nodos coinciden, manda el tuyo y el otro queda como un punto hasta que te acercas.
- **La lista de nodos se ordena por la cabecera** (nombre, distancia, saltos, oído) y recuerda el orden.

### Cambiado
- **El panel habla el mismo idioma que la portada:** colores planos, una barra arriba en vez de la pastilla, columnas pegadas a los bordes para dejarle más sitio al mapa, titulares grandes y bloques separados por aire en vez de por cajas.
- **Iconos propios** en el mapa, la leyenda, la lista y las fichas: antes eran emoji y cambiaban en cada aparato.
- **Con un WIO apagado**, su ficha dice que se busca solo y deja a mano lo que sí se puede hacer: ver sus nodos y leer los mensajes.
- El mapa se centra en el hueco que dejan las columnas, no detrás de ellas.
- **Analítica se lee mejor:** gráficas de colores planos con letra de 12 px, números que no se amontonan y comparaciones que dicen «+7 % que antes».
- **La Ayuda es un texto corto** con sus definiciones, y las ventanas (ficha, enlace, exportar, borrar) se distinguen del fondo.
- Letra mínima de 12 px donde había de 9,5 a 11, y botones de 44 px en el móvil.
- **Pantalla de entrada nueva**, con el dibujo de la portada y versión de día y de noche. La señal sale al comprobar la contraseña y se queda a medias si no vale.
- **«El panel no contesta»:** la página que sale con la Raspberry apagada tiene el mismo dibujo y, cuando vuelve a responder, se abre sola.
- La demostración tiene cerros donde están los repetidores: hay enlaces con paso, tapados y con sitio para otro repetidor.

### Corregido
- Gestión decía «Sin enlace» con el puente funcionando.
- «100 %» y la última fecha salían cortados en las gráficas.
- La potencia radiada se escribía con punto decimal.

## [1.51.0] - 2026-12-23

### Añadido
- **Página que explica cómo funciona** (`web/`), con el terreno real entre Madrid y Segovia para mover un repetidor y ver si el mensaje llega. La demostración pasa a `/demo/`.
- **Medir antes de instalar:** `bash bridge/instalar-puente-pi.sh --medir` dice con qué señal oye la Raspberry a cada WIO, sin tocar nada.

### Cambiado
- **«Comprobar enlace» se abre en su propia ventana**: dice si hay paso, dónde está lo que tapa y a qué altura habría que poner cada antena. Las alturas se cambian con un mando y el resultado se ve al momento.
- El terreno se mide cada 250 m (antes, 80 puntos para cualquier distancia: en un enlace largo se podía escapar un monte entero).
- Las fotos del README salen de la demostración.

## [1.50.0] - 2026-12-23

### Añadido
- **Pestaña «Nodos»** con todo lo que oyen tus WIO: personas, repetidores, salas, favoritos y ocultos, con buscador y orden. Sustituye a la tabla escondida en el mapa.
- **Ficha de cada nodo**, que se abre desde la lista, el mapa o el chat: apodo, nota, favorito y ocultar. Se guarda en la Raspberry y lo ven todos tus navegadores; no se manda por radio.
- **Administrar otros repetidores** desde su ficha. Gestión dice siempre a cuál va la contraseña.
- **La Raspberry habla por Bluetooth con los WIO** (`bridge/instalar-puente-pi.sh`): ya no hace falta un PC encendido. Puede convivir con el del PC: cada WIO lo lleva el puente que lo alcance y, si uno se va, lo coge el otro. El panel dice cuál lleva cada uno.
- **Aviso al móvil** de los privados y las menciones, por ntfy y con el panel cerrado (Gestión → Datos, apagado de fábrica). Dice quién escribe, no lo que pone.
- **Reenviar** un privado que se ha quedado sin confirmar.
- **Mapa:** «Escribirle» en la ficha de cada persona, filtro por la última vez que se oyó cada nodo (los de más de 7 días salen apagados) y «Quitar el grafo».
- Lo que dejas a medio escribir se guarda por conversación, también si caduca la sesión.

### Cambiado
- «Red y notas» pasa a **Gestión → Ayuda**. Arriba quedan Panel, Chat, Nodos, Analítica y Gestión.

### Corregido
- **Un texto escrito para una persona podía salir en el canal público** al cambiar de conversación antes de enviarlo.
- **La contraseña de administrador podía mandarse al repetidor de otra persona** si el tuyo no estaba en la agenda del WIO. Ahora se avisa y no se manda.
- **Mensajes que se perdían:** con el historial dañado, con la tarjeta llena o si el WIO contestaba tarde. Hay copia diaria del chat y, si no se puede guardar, los mensajes se quedan en el WIO hasta que se pueda.
- **Mensajes que salían dos veces** por insistir con el Bluetooth lento.
- Si fallaba la primera carga, el chat se quedaba mudo hasta recargar.
- La consola del repetidor no enseñaba las respuestas, y «Ver tabla», «Ver por regiones» y «Analizar enlace» no enseñaban nada.
- Tras un corte de red los WIO seguían saliendo desconectados, y el botón «Conectar» los desconectaba.
- Un WIO enlazado que deja de contestar se vuelve a enlazar solo.
- Con dos WIO se envía por el que tiene ese contacto o ese canal.
- Un mensaje de alguien con el reloj atrasado ya no se esconde entre los de hace días.
- Al caducar la sesión se va a la pantalla de entrada; antes parecía una avería.
- **Analítica:** cuenta todos los paquetes del periodo (antes, como mucho 4.000), dice a qué hora se leyó, no enseña ceros si falla la lectura y solo compara periodos completos.
- La batería del repetidor sale del mismo color en el Panel y en Analítica.
- Un nodo que oyen varios WIO sale una sola vez en el mapa, y los que comparten sitio se pueden tocar todos.
- La agenda llena de un WIO ya cabe al guardarla en la Raspberry.
- Un aviso de ntfy que no se pudo entregar se reintenta.

## [1.49.0] - 2026-12-23

### Añadido
- **[Demostración](https://odegaard12.github.io/Panel-Meshcore/)** del panel completo con una red inventada, sin servidor ni radio (`demo/`).
- **Privacidad y cookies** (Gestión → Datos y pantalla de entrada): qué se guarda, dónde, hasta cuándo y qué sale de tu red.
- **Cuánto se guardan los mensajes:** siempre (como hasta ahora) o 1, 3, 6 o 12 meses. Antes de activarlo dice cuántos borraría.
- **Borrar los contactos guardados**, con sus posiciones, del navegador y de la Raspberry.
- En el móvil, tocar una barra o una casilla de Analítica enseña su detalle; antes solo salía con ratón.
- `config.js`: `repetidor.antenaDbi` y `perdidaDb`. «Comprobar que es legal» daba por hecha una antena de 6,5 dBi.

### Corregido
- **El fondo «Calles» del mapa salía bloqueado:** OpenStreetMap rechaza las peticiones sin remitente y la cabecera de seguridad del panel lo quitaba.
- Con el PC del Bluetooth apagado o fuera de casa, el panel y el chat lo dicen; antes culpaban al WIO.
- Créditos de los mapas completos y con enlace, también en el móvil, donde quedaban tapados.
- El iPhone ya no amplía la página al tocar un campo.
- Las cifras de las gráficas no quedan tachadas por la línea del umbral, y la última tarjeta no se queda a media fila.
- Batería, frecuencia y radio con coma decimal y el mismo formato en todas partes; los cuatro WIO se describen igual.
- Gestión decía que los contactos solo estaban en el navegador: también hay copia en la Raspberry.
- Lo que alguien teclea como usuario y no existe ya no va tampoco al registro del sistema (a veces es la contraseña).
- Las alturas del terreno se piden con 4 decimales (unos 10 m), sin mandar el punto exacto.

## [1.48.1] - 2026-12-22

### Corregido
- Horas, fechas y cifras salen siempre en formato español. En un equipo en inglés, el chat y lo exportado mezclaban «01:05 PM» con el resto en español.

## [1.48.0] - 2026-12-22

### Añadido
- **La Raspberry recoge los mensajes sola**, haya o no un navegador abierto, y pone en hora a cada WIO al conectar y cada 6 h (al apagarse pierden el reloj).
- **Acuse de los privados:** «✓ entregado en 1,2 s» cuando el equipo del destinatario lo confirma.
- **Chat por conversaciones:** cada canal y cada privado con su último mensaje, la hora y cuántos faltan por leer; en el móvil, en pestañas. La cabecera dice qué conversación es, cuánta gente habla y cuántos mensajes hay.
- **Nombres de los canales** leídos del WIO (antes «Canal 1» y «Canal 2» fijos). La clave del canal no sale de la Raspberry.
- **Buscar** en la conversación, con o sin tildes, y «Ver anteriores» para llegar a todo el historial.
- **Exportar** la conversación o todo el chat, en texto, Excel (CSV) o JSON, desde el historial completo.
- Gestión → Equipos → **Agenda:** cuántos contactos lleva el WIO y si, llena, deja sitio a los nuevos quitando al que lleva más tiempo sin oírse. Al activarlo, tu repetidor queda de favorito.

### Cambiado
- Cada mensaje enseña los saltos, la señal (en verde, ámbar o rojo) y el WIO que lo oyó; el nombre lleva color propio.
- Se guardan 2000 mensajes de canales y, aparte, 1000 privados: un canal con mucho tráfico ya no los echa.
- El destino de lo que escribes es la conversación abierta; fuera el desplegable de canales.
- Analítica pide sus tres lecturas a la vez.

### Corregido
- Con dos navegadores abiertos cada mensaje salía solo en uno, y lo borrado volvía desde el otro.
- Borrar un canal recortaba el historial de la Raspberry a los 300 mensajes del navegador.
- Con el WIO apagado, el relé deshacía el emparejamiento bueno de Windows y al encenderlo tardaba más de un minuto en volver.
- En el móvil los avisos largos salían como un óvalo encima de «Enviar».
- Reiniciar el servicio de la Raspberry tardaba 90 s y podía perder lo último del registro de radio; ahora, un par de segundos.
- `GET /api/ble/chat` va comprimido. La cola de mensajes del WIO ya no se puede vaciar desde el navegador.

## [1.47.0] - 2026-12-22

### Seguridad
- **Cerrar todas las sesiones** (Gestión → Acceso): echa a todos los navegadores a la vez, para un móvil perdido o un PC ajeno.
- **Últimas entradas** (Gestión → Acceso): quién ha entrado o lo ha intentado, cuándo y desde qué IP. Un usuario que no existe no se guarda (a veces se teclea ahí la contraseña).
- nginx: la configuración generada, que lleva el token interno, ya solo la lee root. Con `MESHCORE_PROXY_IP` se toma la IP real del visitante detrás de Cloudflare; antes todos compartían la del túnel y el freno a intentos los contaba juntos.
- Listas mal formadas en el chat y los vecinos dan 400 (antes, error 500). La contraseña del repetidor se limita a los 15 caracteres del firmware.

### Cambiado
- **WIO apagado:** «apagado o fuera del alcance del PC» en vez del error en inglés con la dirección Bluetooth. Sin datos no sale la tabla de rayas, ni en Gestión las filas «Se lee al conectar».
- **Abrir sesión** avisa antes de escribir la contraseña si no hay ningún WIO encendido.
- **Red y notas:** fuera el menú lateral, que repetía los apartados, y la tarjeta que solo decía de qué iba la página.
- **Panel:** «Respuestas del repetidor» va dentro de «Leer el repetidor», junto a los botones que las producen.
- Coma decimal en todas las medidas (antes convivían «4.04 V» y «23,4 °C»).

### Corregido
- El título de Gestión quedaba a la altura del menú en escritorio.
- Gestión → Equipos tenía una fila «Copia de la clave» sin botón: la exportación está desactivada desde la 1.4.1.
- `test_chat_envio.js` fallaba desde que hay hasta 4 WIO. Pruebas nuevas: `test_sesiones_accesos.py` y `test_apagados.py`.

## [1.46.8] - 2026-12-15

### Cambiado
- **Batería del repetidor:** el título lleva ahora el valor actual («Batería 4,17 V · 97 % · últimas 48 h»), los huecos dicen «sin medir · N h» y al pasar el ratón (o tocar) sale el valor y la hora de cada medida.
- **Chat:** «Responder» y «Ruta» pasan a texto con icono, en una fila propia a todo el ancho en el móvil (antes eran dos píldoras que se partían). La hoja del chat en el móvil se abre al 46 % (antes 78 %, tapaba el mapa) y la lista de mensajes se encoge sin solaparse con el cuadro de escribir.
- **Gestión:** una sola familia de botones (alto 40, radio 10), primario verde sobrio, peligro en rojo suave y el estado desactivado neutro con borde discontinuo (antes un verde apagado y sucio).
- **Mapa:** por defecto solo se pintan los nodos de la zona de tu repetidor (el mapa ya no se llena de Portugal); «Toda la red» se elige en el selector y se recuerda. Las salas (room server) llevan 🗨️ y los usuarios 👤 en vez de 🏠 y 💬.
- **Estación de referencia (infra):** el popup enseña «Última vez visto» cruzándola con los contactos de los WIO (por posición o por nombre).

### Corregido
- **El WIO «no contestaba a los comandos» con el PC cargado.** El relay de Windows heredaba prioridad «por debajo de lo normal» y, con otros programas gastando CPU, su bucle se paraba 5-18 s (86 paradas en 15 min medidas; 0 tras el arreglo). Ahora el relay se pone solo en prioridad por encima de lo normal al arrancar (`test_relay_prioridad.py`).
- El mensaje de error del WIO ya no culpa al WIO: dice que lo habitual es un PC cargado o un WIO lejos.
- **«Abrir sesión» parecía no hacer nada:** sus pasos salían en la caja «Respuestas», al final de otra tarjeta. Ahora el estado sale justo debajo del botón (abriendo, contraseña incorrecta, WIO sin conectar...), el botón pone «Abriendo…» y el desplegable apunta por defecto al primer WIO conectado (antes WIO1, apagado).
- La gráfica de batería no finge 48 h cuando solo hay unas horas de datos: el eje cubre lo medido y el título lo dice.
- «Más acciones en Gestión» de cada WIO pasa de enlace subrayado pegado al estado a botón fantasma alineado a la derecha (móvil: fila propia).
- Al pulsar el círculo de «Alcance orientativo» salía un recuadro de foco del navegador.
- Tests: la carga de la página se reintenta si el navegador de pruebas se atasca; comprobaciones nuevas de batería, hoja del chat y botones de acción.

## [1.46.7] - 2026-12-15

### Corregido
- Analítica → Calidad de señal: la etiqueta «límite SF7 · -7,5 dB» se cortaba por el borde izquierdo en móvil. Las etiquetas de umbral de todas las gráficas se limitan ahora al área visible.
- Prueba nueva (`test_chat_raro.py`, en móvil y escritorio): ninguna etiqueta de umbral se sale de su gráfica.

## [1.46.6] - 2026-12-14

### Corregido
- Gestión → Equipos: el botón «Conectar» se queda a la derecha en todos los WIO aunque el texto de estado sea largo (en WIO1 caía debajo).

### Comprobado
- Teclado: los 152 elementos enfocados con Tab muestran indicador de foco y Escape cierra los diálogos.

## [1.46.5] - 2026-12-14

### Corregido
- Elementos con el atributo `hidden` que se veían igualmente porque su clase fijaba un `display`: el chip «Actualizar» de firmware (salía antes de leer nada, en los 4 WIO) y el botón «Mis notas» sin notas configuradas. Regla global `[hidden]{display:none!important}`.
- Prueba nueva en el e2e: ninguna pestaña enseña elementos marcados como `hidden`.

## [1.46.4] - 2026-12-14

### Corregido
- Los saltos de línea de un mensaje del chat se perdían («línea1 línea2»); ahora se respetan.

### Añadido
- `tools/e2e/test_chat_raro.py` (en la CI): mensajes enormes, URL larguísimas, emojis, HTML inyectado y saltos de línea, en móvil y escritorio.

## [1.46.3] - 2026-12-14

### Corregido
- En pantallas táctiles, los desplegables del Panel («¿Qué significa cada dato?», «Leer el repetidor…») miden 36 px de alto (antes 20).
- Informe de auditoría: `rxlog` no se pide al cargar, así que se quita la propuesta de hacerlo incremental.
- Comprobado: accesibilidad (axe-core) sin infracciones en las 14 pantallas.

## [1.46.2] - 2026-12-14

### Corregido
- La pantalla de carga ya no espera a los mosaicos del mapa (internet): se quitaba en `load`, que aguarda a todas las imágenes, y con mala cobertura tapaba el panel hasta 8 s. Ahora se quita al estar el documento listo (~1,6 s con los mosaicos bloqueados) y el tope de seguridad baja de 6 a 3,5 s.

## [1.46.1] - 2026-12-14

### Corregido
- En pantallas táctiles, las pestañas superiores, los botones +/− del mapa, el selector de zona y «Liberar contactos lejanos…» miden al menos 36 px.

## [1.46.0] - 2026-12-14

### Añadido
- Filtro de zona en los vecinos del mapa («Solo Galicia», «Solo Asturias»…): tabla de 17 regiones de España más Portugal, por la posición que anuncia cada nodo. Son cajas aproximadas, no fronteras. Se recuerda al recargar y se puede fijar con `zonaInicial` en `config.js`.
- El resumen junto al mapa cuenta los nodos por zona (antes solo Galicia/Portugal/resto).
- `tools/e2e/test_zonas.py`, enganchado a la CI.

## [1.45.0] - 2026-12-14

### Añadido
- Botón «Liberar contactos lejanos…» en el mapa: quita de la agenda del WIO los repetidores a más de 200 km (con confirmación). Endpoint `POST /api/ble/wio/N/borrar_contactos` (REMOVE_CONTACT, máx. 400 claves, se para tras 3 fallos).

## [1.44.0] - 2026-12-14

### Añadido
- Resumen por zonas junto a los vecinos del mapa: Galicia, Portugal, resto de España y sin posición.
- Aviso cuando la tabla de contactos de un WIO está llena (en Gestión → Equipos y en el resumen del mapa).

## [1.43.1] - 2026-12-14

### Corregido
- En móvil, los botones «Responder» y «Ruta» del chat y los botones de lectura del repetidor tienen al menos 36 px de alto (antes 21 y 30 px).
- El enlace «Terminal →» solo se muestra al entrar por la dirección de la Pi (en casa); por el dominio externo ya no sale un enlace roto.
- Tests e2e: ajustados a la distribución actual de Analítica y de la terminal.

## [1.43.0] - 2026-12-14

### Añadido
- **Revisión** de cada WIO en Gestión > Equipos: avisa si no tiene posición, si la potencia supera el máximo del equipo, si el firmware es el 1.17.0 (revisar `radio.fem.rxgain`) y si usa hash de 1 byte con firmware 1.19.

## [1.42.0] - 2026-12-14

### Añadido
- **Firmware de cada WIO** en Gestión > Equipos: modelo, versión y fecha de compilación, y si hay una más nueva (la última que conoce el panel es la 1.19.0 del 3-12-2026). Con una versión antigua sale una etiqueta «Actualizar» y un aviso al conectar.
- **Ruta de los paquetes**: cada WIO dice cuántos bytes de hash usa por salto (1, 2 o 3) y hasta cuántos saltos llega la inundación; se lee de `DEVICE_INFO` (byte 81, firmware v10+). El diálogo «Ruta» de un mensaje indica ahora el tamaño real del hash.
- `GET /api/ble/wio/{n}/modelo` incluye `path_hash_mode`.

## [1.41.0] - 2026-12-02

### Añadido
- **Ruta de cada mensaje**: en el chat, cada mensaje recibido tiene un botón «Ruta» que abre «Por dónde llegó»: saltos, SNR, RSSI, el camino por los repetidores (nombres de los vecinos escaneados, o el hash de 1 byte si no se conoce) y las demás copias del mismo mensaje que llegaron por otras rutas.
- El registro de paquetes de la Raspberry guarda ahora tipo, ruta y huella de cada paquete (`pt`, `rt`, `path`, `hs`, `ph`); `GET /api/ble/rxlog` acepta `desde`. Los mensajes guardan hora de llegada, saltos y SNR; el servidor los admite en la copia del chat.

### Cambiado
- Etiqueta «Dejar de buscarlo» / «Volver a buscarlo» en los WIO; gráfica de batería más alta y con los rótulos separados; animación de cierre de los diálogos; el mapa de calor sale solo en Resumen y el ruido de fondo solo en Repetidor.
- El relé corre con prioridad normal: con el PC cargado, la baja lo dejaba sin CPU y el WIO «no contestaba».

## [1.40.0] - 2026-11-25

### Añadido
- **Añadir dispositivo**: el panel admite hasta 4 dispositivos MeshCore (antes solo WIO1 y WIO2). En Gestión > Equipos hay una tarjeta «Dispositivos» con la lista, «Añadir dispositivo» (hueco, nombre Bluetooth y dirección opcional) y «Quitar» con confirmación. Los huecos 3 y 4 salen ocultos hasta que se añaden.
- La lista vive en la Raspberry (`~/.meshcore-devices.json`, solo el dueño) y vale para todos los navegadores. El gateway la manda al relay por el wss (`op: config`) y el relay del PC añade o quita el dispositivo sin reiniciarse; la dirección se guarda en `~/.meshcore-ble-addresses.json`.
- Cada dispositivo tiene su pestaña, su tarjeta de Gestión, su chincheta en el mapa (cada uno con su color), su estado en la barra y su opción en los selectores (chat, vecinos, repetidor).
- API: `GET /api/ble/dispositivos`, `PUT` y `DELETE /api/ble/dispositivo/{1-4}`; el estado (`/api/ble/status`) incluye `devices`.
- **Chat y vecinos guardados también en la Raspberry** (`~/.meshcore-chat.json`, `~/.meshcore-vecinos.json`, solo el dueño): otro navegador o una sesión nueva recuperan lo ya recibido. Al abrir, el panel une lo local con lo del servidor sin borrar nada; borrar mensajes quita las dos copias. API: `GET/POST/PUT /api/ble/chat`, `GET /api/ble/vecinos`, `PUT /api/ble/vecinos/{1-4}`.
- Al enlazar un WIO se leen sus vecinos solos si faltan o son viejos (antes solo con el botón de escanear).

### Corregido
- **El chat quedaba vacío** aunque el WIO recibiera mensajes: desde la 1.34.5 `pullMessages` fallaba (`wNodes.indexOf` sobre un objeto) y cada mensaje entrante se perdía. Test de regresión `test_panel_pull.js`.
- Limpieza de diseño: textos duplicados, animaciones de ventanas, leyenda del mapa solo en su pestaña, indicador de canal único, botón Responder al pasar el ratón, pie sin «recargar».

### Cambiado
- El gateway acepta los canales 1 a 4 (antes 1 y 2) y el panel recorre los huecos con una sola lista en vez de 2 fijos.
- «los dos WIO» pasa a «varios WIO» en la lista de vecinos.

### Pruebas
- Nuevas: `test_gateway_dispositivos.py` (alta, validación, baja y envío al relay) y `test_relay_config.py` (el relay sigue la lista).

## [1.39.1] - 2026-11-25

### Arreglado
- Terminal web (`:7443`): la contraseña propia ya no rebota al login del panel. El 401 de `/_auth` pasa a 403 (`@sin_sesion`) y solo ese lleva al login; el 401 de `auth_basic` saca el cuadro de contraseña. Con la sesión de más de 2 h, tras la contraseña se va al login.
- Cerrar sesión borra del navegador el chat, las posiciones y los vecinos guardados (`meshcore-*`, `mc-*`), para que no queden en un PC compartido.

## [1.39.0] - 2026-11-23

### Seguridad (dos auditorías completas)
- Login: la redirección tras entrar ya no se puede desviar a otra web (`?next=/.//otro.com`); bloqueo también por usuario y por red IPv6 /64, como mucho dos comprobaciones de contraseña a la vez, y cerrar sesión anula la cookie en el servidor (antes solo se borraba en el navegador). Cookie `SameSite=Strict`.
- Peticiones de otras webs: todo POST de la API tiene que ir en JSON y se rechaza el que el navegador marca como de otra web (`Sec-Fetch-Site`); antes, otra página de la misma Pi podía cambiar la radio con la sesión abierta. Las respuestas de `/api/` no se guardan en caché.
- Radio: tope de 30 emisiones por minuto (`MESHCORE_EMISION_MAX_MIN`), los ajustes de radio solo dentro de 869,40–869,65 MHz contando el ancho de banda (`MESHCORE_BANDA_LIBRE=1` lo abre), y los comandos al repetidor sin caracteres de control y con lista cerrada de consultas `get` (fuera `get prv.key` y similares).
- Gateway: escucha solo en la Pi por defecto, el relay se niega a mandar el token por `ws://` sin cifrar, el estado que manda el relay se limpia (solo canales 1 y 2, valores cortos), los errores no enseñan detalles internos, el registro de radio va a disco por tandas y el servicio se instala con `NoNewPrivileges`/`ProtectSystem`.
- nginx (plantilla): Leaflet servido desde la Pi (`vendor/`, misma huella SRI) y CSP sin unpkg y con solo los servidores de teselas, `/login.js` accesible sin sesión (sin eso el login no cargaba), freno de peticiones en la API, cifrados TLS de Mozilla, `server_tokens off`, nunca se sirven copias, ocultos ni datos (`.bak`, `.json`, `.log`…), `/api/auth/` solo con sus rutas y el panel no se queda en caché tras salir.
- Terminal web: además de la sesión del panel pide una contraseña propia (`terminal.htpasswd`) con freno de intentos: una cookie robada ya no da una shell.

## [1.38.0] - 2026-11-23

### Placa, antena y límite legal
- El panel pregunta a cada WIO qué placa y firmware es (`DEVICE_QUERY`, ruta `/api/ble/wio/N/modelo`, sin devolver el PIN Bluetooth) y lo muestra con marca, chip, radio y conector sacados de un catálogo de placas MeshCore (Seeed, RAK, Heltec, LilyGo, Elecrow, Unit Engineering).
- La potencia admitida en el formulario es la máxima que declara la propia placa, no 1–22 dBm para todas.
- Campos de antena (dBi) y pérdidas del cable (dB) por WIO: el panel calcula la potencia radiada (ERP) y no deja aplicar si pasa del límite de la UE (27 dBm ERP en 869,4–869,65 MHz, 14 dBm en el resto de 863–870). Avisa también al conectar. Las placas con amplificador de 1 W llevan su propia advertencia.
- Nombre en el panel (apodo local, no toca el equipo) separado del nombre en la red.

## [1.37.1] - 2026-11-23

### Documentación y pruebas
- `config.example.js` y el README explican `esperado` por WIO (potencia, frecuencia, ancho, SF y CR): cada usuario pone los valores de su red; sin él solo se comprueba el nombre.
- La comparación con lo esperado es una función propia (`wioDiferencias`) con prueba: solo compara los campos que fijó el usuario y tolera el redondeo.

## [1.37.0] - 2026-11-23

### Ajustes del dispositivo desde el panel
- Al conectar un WIO, el panel lee su reloj y lo corrige si va más de 30 s desviado (`POST /api/ble/wio/N/hora`). Sin reloj en hora, los repetidores descartan sus mensajes.
- Aviso si el WIO no coincide con lo esperado. Por defecto compara el nombre con `wios[N].nombre`; en `config.js` se puede añadir `esperado: {tx_power, freq, bw, sf, cr}` por WIO.
- Gestión → cada WIO → «Ajustes del dispositivo»: nombre, potencia, frecuencia, ancho, SF y CR (`POST /api/ble/wio/N/ajuste`). Dos pulsaciones para confirmar, valores validados (EU868, potencia 1-22 dBm), el valor anterior se guarda y hay botón «Volver al valor anterior». También «Poner en hora».
- Las tramas de ajuste siguen prohibidas por `/command` en crudo: solo entran por `/hora` y `/ajuste`. El endpoint admite también coordenadas, pero la interfaz no las ofrece (se emitirían por radio).

### Revisión
- El gateway anota en el registro los mensajes del relay que descarta y los fallos de Home Assistant, en vez de tragárselos.
- Auditoría completa del proyecto: sin fallos graves. Deudas anotadas: `panel-principal.js` demasiado grande, `unsafe-inline` en estilos y `MESHCORE_ALLOWED_IPS` vacío en la Pi.
- `meshcore_ble_relay_v2.py` y `meshcore_ble_gateway_v3.py` se quedan: el relé del PC aún usa el primero.

## [1.36.1] - 2026-11-20

### Documentación
- Capturas del README regeneradas con el panel actual (chat con Public / Canal 1 /
  Canal 2, botón de enlaces animados en el mapa).

## [1.36.0] - 2026-11-20

### Mejorado
- Mapa: los enlaces con «corriente», idea tomada de clarared.es (que mueve las
  rayas de sus líneas eléctricas). El enlace de cada WIO conectado y los
  enlaces directos con tu repetidor llevan ahora rayas que avanzan hacia el
  repetidor. Es solo CSS (`stroke-dashoffset`), sin JavaScript por fotograma.
- Botón `≋` bajo el zoom del mapa para pararlas o ponerlas (se recuerda).
  Con «reducir movimiento» del sistema no se animan nunca y el botón se oculta;
  con la pestaña del navegador oculta se pausan.

## [1.35.0] - 2026-11-20

### Mejorado
- Mapa a pantalla completa en el móvil: al entrar en la pestaña Mapa el panel
  inferior baja solo al mínimo y el mapa se ve entero; al pasar a otra pestaña
  vuelve a su altura.
- El Chat tiene ahora la misma barra de arrastre: tres alturas (solo título,
  media y alta) para ver el mapa de fondo cuando quieras. A altura mínima
  solo se ve el título y los botones.

### Corregido
- «Ampliar» el chat en el móvil salía descentrado y cortado, con la barra de
  navegación pisando el título. Ahora ocupa toda la pantalla y deja sitio a la
  barra y a la muesca.

## [1.34.11] - 2026-11-20

### Corregido
- Mapa y chat a pantalla completa de verdad: en estas pestañas la página medía
  96 px más que la pantalla, así que al deslizar hacia abajo se movía todo y el
  mapa se quedaba a medias. Ahora la página no se desliza en Panel/Mapa ni en
  Chat (móvil, iPad y PC); el contenido largo sigue desplazándose por dentro.

### Tests
- `test_e2e.py` comprueba que Panel y Chat no se desplazan en vertical (falla
  con el CSS anterior). `test_iphone.py` hace lo mismo con la muesca simulada.

## [1.34.10] - 2026-11-19

### Seguridad
- CSP: se quitan `fonts.googleapis.com` y `fonts.gstatic.com`, que el panel no
  usa (no carga ninguna fuente externa). Menos orígenes permitidos.

## [1.34.9] - 2026-11-19

### Mejorado
- nginx: se comprimen también los JS, CSS y SVG (`gzip_types` en el `server`
  del panel). Con el gzip global solo salía comprimido el HTML y los scripts
  (unos 340 KB) viajaban enteros: más lento en el móvil con poca cobertura.

### Auditoría 19/11/2026 (sin hallazgos que corregir)
- Sin secretos ni datos personales en el repo; el gateway da 401 sin token y
  el puerto 8765 solo escucha en local; cabeceras de seguridad y CSP correctas;
  Leaflet con SRI; el service worker no cachea (no hay JS viejo).
- Quedan sin uso en la CSP `fonts.googleapis.com` y `fonts.gstatic.com`.
- Se quitan tres imports que sobraban.

## [1.34.8] - 2026-11-19

### Corregido
- Chat: la elección automática del WIO de envío (1.34.6) no estaba aplicada en
  el código del panel; seguía usando el desplegable oculto. Ahora sí: envía por
  el WIO que oyó el último mensaje.

### Tests
- `tools/test_chat_envio.js` prueba la función real con 7 combinaciones de WIO
  conectados y se añade a `tools/run-tests.sh` (antes no corría en la CI).

## [1.34.7] - 2026-11-19

### Corregido
- Exportar la clave de un WIO: los fallos salían como ventana `alert()` (que
  se queda tapada en el móvil); ahora usan el aviso sobre el mapa, como el
  resto del panel. Se borra la copia muerta de la función en `panel-principal.js`.

## [1.34.6] - 2026-11-19

### Corregido
- Chat: los mensajes salían siempre por el mismo WIO aunque estuviera elegido
  el otro. Había dos versiones de la función que decide el WIO y mandaba la
  peor (solo miraba un desplegable oculto). Ahora es automático: envía por el
  WIO que oyó el último mensaje y, si no, por el que esté conectado. La nota
  del chat dice por cuál va a salir.

## [1.34.5] - 2026-11-18

### Cambiado
- Chat: se quita la entrada «Todo» de la lista de canales y del selector de
  móvil. El chat abre en «Public» y los otros canales (y los privados) se eligen
  aparte. «Borrar canal» borra el canal elegido; para borrar todo el chat sigue
  estando Gestión → Datos → «Borrar el chat…».

## [1.34.4] - 2026-11-13

### Corregido
- iPhone como app instalada: la barra de navegación quedaba pegada arriba,
  debajo del reloj y la isla dinámica, porque una regla posterior anulaba la que
  respeta la zona segura. Ahora baja lo que mide la muesca, y el contenido de
  Analítica, Gestión y Red y notas baja con ella.
- Gestión: en móvil la barra de navegación tapaba el título y la descripción.
- Mapa: los controles de capas ya no se mezclan con la barra de navegación en
  un móvil con muesca.
- Chat: el texto del campo de escribir sin WIO se cortaba en pantallas
  estrechas; ahora dice «Sin WIO: solo lectura».

### Añadido
- Prueba `tools/e2e/test_iphone.py` (también en la CI): simula la muesca de un
  iPhone y falla si la barra tapa un título o la página se desplaza en horizontal.

## [1.34.3] - 2026-11-13

### Cambiado
- Los avisos del Mapa (traceroute, análisis de enlace, contactos) y de la copia
  de clave de un WIO ya no usan `alert()` del navegador, que bloqueaba la página
  y no seguía el diseño del panel: salen como aviso en pantalla (`avisoMapa`),
  con textos que dicen qué hacer (antes «Error: respuesta tipo 14»).

### Añadido
- Prueba `tools/test_version.js`: falla si la versión del panel, el gateway, el
  README y la última entrada del CHANGELOG no coinciden.

## [1.34.2] - 2026-11-07

### Cambiado
- «Cómo funciona MeshCore» (Red y notas) reescrito en lenguaje sencillo: qué es
  la red, las piezas (WIO, RAK, room server, sensor), cómo viaja un mensaje,
  canal frente a privado, contactos y un glosario de SNR, RSSI, duty cycle y ruido
  de fondo. Antes era técnico («adverts», «hop», «CLI») y no definía los términos.

## [1.34.1] - 2026-11-07

### Corregido
- El punto de estado del chat no decía nada. Ahora explica si hay un WIO listo
  para enviar o si solo se puede leer (texto y `aria-label`).

## [1.34.0] - 2026-11-07

### Cambiado
- Seguridad: la CSP del panel ya no permite scripts inline (`script-src 'self'
  https://unpkg.com`). El código que estaba escrito dentro del HTML pasa a
  `bridge/panel-cabecera.js`, `panel-equipos.js`, `panel-principal.js` y `login.js`,
  y los tres botones que tenían `onclick` ahora se enlazan desde JavaScript.
  Así un script colado en la página ya no se ejecuta.
- `install-pi.sh` copia esos cuatro archivos a `www/`. **Al actualizar una Pi hay
  que copiarlos también**, si no el panel se queda sin scripts.
- Las pruebas de navegador usan la misma CSP que nginx (la leen de
  `deploy/nginx-meshcore-panel.conf`), así que cualquier script inline falla en la CI.

## [1.33.3] - 2026-10-25

### Corregido
- Acceso: el botón «Ver» de la contraseña se llamaba «Mostrar la contraseña» para
  un lector de pantalla y no coincidía con lo que se ve; ahora dice «Ver la
  contraseña» / «Ocultar la contraseña» (lo detectó axe-core 4.14).

### Cambiado
- axe-core de las pruebas de navegador sube a 4.14.0.

## [1.33.2] - 2026-10-24

### Cambiado
- Las capturas del README (Panel, Mapa, Analítica, Chat y Gestión) se regeneran
  con `python tools/e2e/capturas.py` a partir de los datos de ejemplo, así que
  siempre enseñan el diseño actual.
- Insignia de estado de las pruebas en el README y Dependabot vigila también
  las dependencias de las pruebas de navegador.

## [1.33.1] - 2026-10-24

### Añadido
- Pruebas de navegador en la CI (`tools/e2e`): abren el panel con datos
  inventados y pulsan todos los botones (también con nombres y mensajes que
  intentan inyectar código), comprueban cada pantalla y sección de Analítica y
  Gestión, que no se desborde en móvil, «reducir movimiento», la página de acceso
  y la accesibilidad con axe-core en 14 pantallas. Antes todo esto solo se
  probaba a mano.
- `tools/e2e/servidor_ejemplo.py`: el panel con datos de ejemplo, sin Raspberry
  ni nodos, para probar o hacer capturas.

## [1.33.0] - 2026-10-24

### Añadido
- Página **Gestión**: separa lo que cambia cosas de lo que solo mira (el Panel).
  Cuatro secciones, con el mismo selector que Analítica:
  - **Repetidor**: sesión de administración con su estado, consola con atajos
    separados en «leer» y «acción», respuestas con su hora y la comprobación de
    que el repetidor es legal, con su resultado a la vista.
  - **Equipos**: estado claro de cada WIO (conectado, sin responder, en pausa) con
    conectar, «lo he apagado / encendido», colocar en el mapa y copia de la
    clave; y el estado del relay del PC.
  - **Acceso**: tu sesión (quién eres, cuándo entraste y cuándo caduca), cerrar
    sesión, la terminal de la Raspberry (avisa si tu sesión es demasiado vieja
    para abrirla: pide haber entrado hace menos de 2 horas) y cómo cambiar la
    contraseña.
  - **Datos**: tu chat (descargar y borrar con confirmación), exportar contactos
    a CSV, olvidar preferencias y recargar el panel.
- `/api/auth/whoami` devuelve también cuándo se abrió la sesión y cuándo caduca.
- Pruebas: `tools/test_estructura.js` (ids únicos, lo que vive en Gestión,
  zonas y nombres para lectores de pantalla) y la de `whoami`.

### Cambiado
- El Panel ya no mezcla leer y cambiar: «Cambiar el repetidor» y la pausa, la
  posición y la copia de clave de los WIO pasan a Gestión (con enlaces desde el
  Panel). La ficha «Ajustes» se llama **Mapa**, que es lo que contiene.
- Las preguntas de lo arriesgado usan una ventana con nombre en lugar del
  `confirm()` del navegador.

### Corregido
- «Colocar en mapa» no funcionaba (daba un error y no llevaba al mapa) y la
  herramienta de medir fallaba igual: el aviso que buscaban ya no existía. Ahora
  «Colocar en mapa» lleva al mapa y avisa, y medir también avisa.
- Cinco pestañas caben en pantallas de 360 px.

### Accesibilidad
- Auditado con axe-core en las 14 pantallas y estados: cero fallos.
- Zona principal, nombre para las dos barras de navegación, enlace «Saltar al
  contenido», `aria-current` en la pestaña activa, nombre para 9 desplegables,
  nombre para las gráficas, un botón que contenía un enlace, y mejor contraste
  en las etiquetas de la consola. La página de acceso también tiene zona principal.

## [1.32.0] - 2026-10-24

### Cambiado
- Un solo lenguaje de formas en todo el panel: controles (botones, campos,
  desplegables) con esquina de 10 px, tarjetitas de 12 px, tarjetas de 16 px y
  píldoras donde ya las había. Antes mezclaba 6, 10, 12 y 16 px según la pantalla.
- Alturas iguales: botones de 34 px y campos de 38 px como mínimo.
- «Red y notas» ya tiene la misma cabecera de página que Analítica (título y
  subtítulo); la etiqueta repetida de la barra lateral se esconde en pantallas anchas.
- Página de acceso rediseñada con el mismo lenguaje que el panel: la marca del
  icono en vez de un emoji, la misma tipografía (sin letra monoespaciada), botón
  para ver u ocultar la contraseña, aviso de Bloq Mayús, entrada suave y una
  sacudida corta cuando la contraseña no vale.
- Chat: el aviso de la caja de texto cuando no hay WIO es más corto y cabe en el móvil.

### Añadido
- Los mensajes nuevos del chat y los diálogos entran con una transición corta
  (se apagan con «reducir movimiento»), y los botones se hunden un píxel al pulsarlos.
- Prueba de la página de acceso (`tools/test_login.js`): protege la defensa
  contra redirecciones abiertas, el autocompletado y que no cargue nada de fuera.

### Corregido
- En la pestaña Equipos, los botones de pestañas (WIO1, WIO2…) usaban otra
  esquina que el resto de controles.
- Las cuatro secciones de Analítica caben en pantallas de 320 px.

## [1.31.0] - 2026-10-24

### Cambiado
- Analítica ordenada en cuatro secciones: Resumen, Señal, Tráfico y Repetidor
  (el panel recuerda la última que abriste, y se maneja con el teclado: flechas,
  Inicio y Fin). Cada sección enseña solo sus cifras y sus gráficas, en vez de
  diez gráficas seguidas.
- Resumen: cuatro cifras con su flecha frente al periodo anterior y una franja
  de avisos que solo cuenta lo que merece mirarse (picos de ruido, emisión
  cerca del límite legal, batería baja, paquetes al límite, medida atrasada).
- Cifras nuevas: batería y emisión del repetidor.

### Añadido
- Animaciones suaves: las barras crecen, las líneas se dibujan, las casillas del
  mapa de calor aparecen en onda, las cifras suben hasta su valor, las pestañas
  cambian con un fundido y las gráficas muestran un esqueleto mientras cargan.
  Todo se apaga si el sistema pide «reducir movimiento».
- Pruebas de los cálculos (`tools/test_analitica_calculos.js`): contadores del
  repetidor que dan la vuelta o se reinician, picos de ruido y tramos con huecos.

### Mejorado
- Al cambiar de sección no se vuelven a pedir los datos (se reutilizan 30 s), y
  al redimensionar la ventana las gráficas se redibujan sin animación.

## [1.30.1] - 2026-10-24

### Corregido
- Chat: el aviso «N mensajes nuevos» se perdía si, antes de abrir el chat,
  pasabas por otra pestaña. Ahora el chat solo se marca como visto al salir de él.
- Chat: con contactos de nombre parecido (Ana y Anabel), borrar o filtrar la
  conversación de uno afectaba también a los mensajes enviados al otro. El
  destino ahora se compara entero. Prueba nueva: `tools/test_chat_nombres.js`.
- Mapa de calor: el domingo del cambio de hora de octubre (día de 25 h) las dos
  horas repetidas de las 02:00 se juntan en una casilla; antes la segunda no se veía.
- Red y notas: en pantallas de 320 px las tarjetas se salían por la derecha. La
  rejilla general pedía columnas de 320 px como mínimo.
- Batería del WIO: si la lectura falla seguido, el reintento se espacia
  (15 s, 30 s, 1 min, 2 min) en vez de mandar un comando al radio cada 15 s.

## [1.30.0] - 2026-10-24

### Añadido
- Analítica, seis gráficas nuevas con lo que el panel ya guardaba:
  - Resumen frente al periodo anterior: las tarjetas de arriba llevan una flecha
    (▲/▼) que dice si paquetes, SNR y paquetes al límite van mejor o peor que en
    el periodo anterior, y hay tarjetas nuevas de ruido de fondo y duplicados.
  - Cómo cambia la señal durante el día: mediana del SNR por hora del día con su
    banda central, las líneas de 0 dB y del límite del SF, y la peor hora.
  - Cuándo hay más tráfico: mapa de calor de 7 días por 24 horas, con detalle al
    pasar el ratón y las casillas sin datos rayadas.
  - Cómo se mueve el tráfico: paquetes por hora recibidos por inundación o
    directos, y el porcentaje de duplicados.
  - Cuánto aire ocupa la radio: lo que oye y lo que emite el repetidor, con la
    línea del 10 % legal.
  - Ruido de fondo del repetidor en 7 días, con los picos de interferencia
    marcados con su hora.
- Gateway: `/api/ble/rxlog/horas` devuelve los paquetes agrupados por hora (para
  el mapa de calor) sin mandar el registro entero.

### Cambiado
- El registro de paquetes oídos guarda hasta 30 000 (antes 4000): con tráfico
  normal son unos 7 días, los que enseña el mapa de calor.

## [1.29.2] - 2026-10-24

### Corregido
- `instalar-vigilante.ps1` seguía poniendo `ws://…:8780` por defecto: ahora
  usa `wss://` y pide la huella del certificado, igual que `install-windows.ps1`.
- El esquema del README refleja la entrada del relay por `wss://` y el gateway
  solo en la Pi.

### Pruebas
- Nueva `test_relay_escaneo_wss.py`: el escaneo Bluetooth ya no puede parar el
  bucle del relay (el fallo del 22/10) y la huella de `wss://` se interpreta bien.
- `test_gateway_seguridad.py` cubre los arreglos de la 1.28: token con tildes
  (401, no 500), sesión de la terminal limitada a 2 h, sesiones invalidadas al
  cambiar la contraseña, pausa sin 500 y estado limpio al caer el relay.
- `test_relay_estado.py` ya no lee la pausa real de quien lo ejecuta: fallaba
  en un PC con un WIO marcado en pausa.

## [1.29.1] - 2026-10-23

### Seguridad
- La ficha del mapa de cada WIO escapa el nombre y el sitio (vienen del nodo
  y del navegador): nada de HTML colado en el popup.
- La ficha solo dice «conectado ahora» si el WIO contesta, igual que el chat.
- Alertas de dependencias (Dependabot) activadas y revisión semanal de las
  dependencias de Python y de las actions de la CI.
- Las actions de la CI van fijadas por commit (SHA), no por etiqueta.

## [1.29.0] - 2026-10-23

### Seguridad
- El relay del PC habla con la Raspberry por `wss://` (TLS a través de nginx)
  en vez de `ws://` en claro: el token ya no viaja sin cifrar por la red de
  casa. El relay comprueba la huella SHA-256 del certificado autofirmado
  (`MESHCORE_GATEWAY_FINGERPRINT`); con otra huella no manda nada.
- El gateway solo escucha en la propia Pi (`MESHCORE_BIND=127.0.0.1`): el
  puerto 8780 ya no se ve desde la red.
- nginx solo deja entrar por `/api/ble/relay` a la IP del PC
  (`MESHCORE_RELAY_IP` en `deploy/apply-nginx.sh`, validada como IP).
- `install-windows.ps1` usa `wss://` por defecto y pide la huella.
- El relay avisa en su registro si se le configura `ws://` hacia otra máquina.

## [1.28.0] - 2026-10-22

### Seguridad
- Revisión a raíz de PHP2Shell (CVE-2026-109618/109619): el proyecto no usa
  PHP en ningún sitio, pero se buscaron los mismos tipos de fallo.
- Las sesiones quedan ligadas a la contraseña: al cambiarla, todas las
  sesiones abiertas dejan de valer (hay que volver a entrar una vez).
- La terminal web (con sudo) solo deja pasar sesiones abiertas hace menos de
  2 horas, y lleva su propia CSP y Permissions-Policy.
- Un usuario inexistente tarda lo mismo en fallar que uno real (antes se
  podía saber por el tiempo de respuesta qué usuarios existen).
- El registro de intentos fallidos ya no crece sin límite.
- Un token con caracteres no ASCII ya no provoca un error 500.
- Al caer el relay se borra lo que había mandado (avisos y tramas): el
  siguiente relay ya no hereda estado viejo.
- «Lo he apagado / encendido» ya no da 500 si el relay cae a mitad.
- `install-pi.sh` exige `MESHCORE_RELAY_IP`: el gateway solo atiende al PC
  del relay (o `*` para abrirlo, con aviso).
- CI con permisos de solo lectura.

### Corregido
- El relay perdía la conexión con la Raspberry cada minuto: el escaneo
  Bluetooth de Windows congelaba el relay hasta 55 s y la Pi cortaba por falta
  de respuesta al latido. El escaneo va ahora en su propio hilo y el latido
  admite hasta 60 s sin respuesta. El relay deja escrito si algo lo bloquea.

## [1.27.0] - 2026-10-21

### Añadido
- Chat: botón «Responder» en cada mensaje recibido. En un canal escribe la
  mención `@[nombre]` (como la app de MeshCore) y deja el canal elegido; en un
  privado abre la conversación con esa persona.

### Corregido
- El chat solo se activa cuando el WIO contesta de verdad. Antes bastaba con
  que el Bluetooth estuviera enlazado: en los segundos en que el relay aún lo
  intentaba se veía «Escuchando en WIO1» y no se podía enviar nada.
- Si ningún WIO contesta, la nota y la caja de texto lo dicen («enlazado pero
  no contesta: apágalo y enciéndelo») en vez de «Conéctalos en la pestaña
  Panel», que no tiene sentido con el puente.
- Pulsar varias veces un nombre ya no llena el chat de «no anuncia su
  posición»: hay un solo aviso a la vez.
- Al mirar una conversación, los días sin mensajes suyos ya no dejan el
  separador de fecha vacío.
- Los mensajes enviados ya no ponen el canal dos veces («Public · Public»).

## [1.26.1] - 2026-10-19

### Corregido
- La ficha del WIO se rellena con datos en vivo aunque la lectura de batería
  falle o tarde: antes, un fallo único tras conectar dejaba la ficha con la
  batería y la frecuencia guardadas de la última vez, sin reintentarlo.
- La batería se vuelve a leer cada 2 minutos (cada 15 s si falla, con la nota
  «sin leer ahora»), así que ya no se queda con la cifra de horas atrás.

### Cambiado
- README: capturas nuevas (con datos y mensajes de ejemplo inventados) y la
  versión actual bien escrita.

## [1.26.0] - 2026-10-19

### Cambiado
- Pantalla de carga: el panel se oculta tras una pantalla con tres nodos
  latiendo hasta que el diseño y el mapa están colocados, así los menús ya no
  se ven saltar ni redimensionarse al abrir.
- Chat: se abre donde lo dejaste, con una línea «N mensajes nuevos» antes de lo
  no visto (o al final si no hay nada nuevo). Los mensajes que llegan no te
  arrastran si estás leyendo arriba, y sale «Ir al final».
- WIO en pausa: estado «en pausa» en gris, punto hueco, ficha atenuada y un
  aviso que explica por qué.

### Añadido
- Borrar chats desde el botón del chat: una conversación, un canal o todo, con
  un diálogo que nombra lo que se borra y cuántos mensajes son.

## [1.25.0] - 2026-10-19

### Cambiado
- Analítica: umbrales marcados en las gráficas. SNR con una línea en 0 dB y otra
  en el límite de demodulación según el SF del companion (en SF7, −7,5 dB);
  RSSI con una línea en el ruido de fondo del repetidor. «El repetidor en el
  tiempo» rotula los huecos con «sin datos · N h», igual que la gráfica de
  batería.
- Chat: las menciones `@[nombre]` se ven como etiqueta, los enlaces http(s) se
  pueden pulsar (pestaña nueva, sin pasar datos) y el mismo mensaje largo
  recibido por dos caminos en menos de 90 s se cuenta una vez.

### Corregido
- Fuera las fotos de dispositivos del panel: estaban ocultas y no venían en
  el repositorio, así que una instalación nueva pedía dos archivos que no
  existían.

## [1.24.0] - 2026-10-19

### Añadido
- Web app instalable: manifiesto, iconos (192, 512 y el de iPhone), colores del
  sistema y márgenes para el notch del móvil. El service worker no guarda
  nada del panel ni toca la API: solo enseña «No hay conexión con el panel»
  con «Reintentar» si el panel no responde. `tools/check_pwa.py` lo comprueba.

### Cambiado
- Gráfica de batería: eje de 48 h completo, un punto por medida y, donde hay
  más de una hora sin datos, una franja rayada con «sin datos · N h» en vez de
  quedarse casi vacía.

## [1.23.0] - 2026-10-19

### Cambiado
- En el ordenador, la interfaz se reduce sola según el ancho de la ventana
  (a partir de 1550 px útiles va a tamaño normal y por debajo baja hasta un
  60 %): la pastilla de arriba, el panel izquierdo, el estado y la leyenda
  se escalan juntos, de modo que la pastilla queda entre los dos paneles y a
  su misma altura en vez de solaparse. Se recalcula al cambiar el tamaño o el
  zoom del navegador.

## [1.22.1] - 2026-10-19

### Corregido
- En el ordenador, si la pastilla de arriba no cabe entre los paneles
  laterales (pantalla estrecha o zoom del navegador al 125 % o más), los
  paneles bajan solos debajo de ella en vez de solaparse; se recalcula al
  cambiar el tamaño o el zoom. La ficha se llama «Ajustes» para que no se
  corte.

## [1.22.0] - 2026-10-19

### Seguridad
- nginx: cabecera Permissions-Policy (sin cámara, micrófono, ubicación, USB,
  Bluetooth, puerto serie ni pagos desde el navegador) y CSP más estricto
  (object-src 'none', form-action 'self').

### Añadido
- Ajustes del mapa: bajo «Actualizar vecinos», cuándo se escanearon por
  última vez y cuántos contactos hay (en ámbar si pasa de un día).

## [1.21.1] - 2026-10-19

### Corregido
- «Datos de la estación», ahora en la ficha del repetidor, con el mismo
  estilo de caja que los demás bloques.

## [1.21.0] - 2026-10-19

### Cambiado
- Teléfono: la hoja del Panel se arrastra con una barra y se queda en cuatro
  alturas (mínima con solo las fichas, baja, media y alta, siempre por debajo
  de la pastilla de arriba); tocar la barra va pasando de una a otra.
- «¿Qué significa cada dato?»: una línea por dato con su resumen y la
  explicación completa al pulsarlo.
- Red y notas: cada apartado plegado con su título y subtítulo (el primero
  abierto); el índice abre directamente el suyo.

## [1.20.1] - 2026-10-19

### Corregido
- Chat: los mensajes recibidos van pegados a la izquierda (arrastraban el
  hueco del círculo de la inicial, quitado antes).

### Cambiado
- Teléfono: la caja de escribir del chat cabe en una fila (canal, texto y
  Enviar) y en Analítica la cifra impar ocupa la fila entera.

## [1.20.0] - 2026-10-19

### Cambiado
- La ficha «Mapa» del panel pasa a llamarse «Ajustes del mapa» («Ajustes»
  en el teléfono) y se ordena en tres bloques: «Qué se ve en el mapa»,
  «Vecinos (lo que oyen tus WIO)», con un solo «Actualizar vecinos» por el
  WIO conectado y la tabla, el grafo, el CSV y las regiones juntos, y
  «Enlace con un nodo», con el traceroute y medir distancia. «Datos de la
  estación» pasa a la ficha del repetidor.
- Teléfono: el índice de Red y notas es una fila de botones en vez de ocupar
  la primera pantalla, y la página ya no se sale por la derecha.

### Corregido
- El mapa dejaba rectángulos negros al cambiar de ficha o al abrir la hoja
  en el teléfono: ahora se recoloca.
- Red y notas ya no remite a las pestañas «Equipos y Mapa», que no existen.

## [1.19.0] - 2026-10-19

### Añadido
- Botón en la ficha de cada WIO: «Lo he apagado: deja de buscarlo» y «Lo he
  encendido: búscalo». El relay deja ese companion en pausa (sin escanear ni
  competir por el Bluetooth) y lo recuerda tras reiniciar
  (~/.meshcore-relay-pausa.json); un WIO en pausa se ve en gris, no como
  error. Ruta nueva POST /api/ble/wio/{1|2}/pausa.

## [1.18.0] - 2026-10-19

### Cambiado
- Un companion que el relay no tiene configurado ya no aparece en el panel
  (ni pestaña, ni fila de estado, ni opciones): con uno solo no se ven
  errores falsos.
- Repetidor más claro: «Leer el repetidor (estado, telemetría, histórico)» y
  «Cambiar el repetidor (con su contraseña de admin)», y la caja de
  respuestas debajo de ambos, con su título.
- Fuera el botón «Exportar clave» de los WIO (desactivado por defecto desde
  1.4.1) y la ayuda de la batería ya no da por hecho una placa solar.

## [1.17.2] - 2026-10-19

### Corregido
- El relay se arregla solo cuando un companion conecta pero «no tiene» el
  servicio de MeshCore: siempre lee los servicios del propio aparato (no la
  copia que guarda Windows) y, cada 3 fallos seguidos, rehace el
  emparejamiento con el PIN sin que haya que tocar nada.

## [1.17.1] - 2026-10-19

### Corregido
- Relay: si el companion conecta pero no aparece el servicio de MeshCore
  (Characteristic 6e400003… was not found), el motivo lo explica y dice qué
  hacer (apagar y encender; si sigue, volver a emparejar en Windows).
- README al día: la pestaña Equipos es ahora el Panel con el mapa dentro, y
  «Problemas comunes» cubre el servicio BLE no encontrado, el PIN que no
  empareja y el repetidor «sin señal».

## [1.17.0] - 2026-10-19

### Añadido
- Temperatura de la caja del repetidor en el Panel, leída de Home Assistant
  por el gateway (ruta /api/ble/caja, protegida, consulta cada 60 s):
  verde por debajo de 40 °C, ámbar desde 40 °C o con el USB cortado, rojo
  desde 45 °C. Si su alimentación está cortada, el mapa lo marca junto al
  repetidor. Opcional: MESHCORE_HA_URL, MESHCORE_HA_TOKEN, MESHCORE_HA_CAJA
  (sensor de temperatura) y MESHCORE_HA_USB (enchufe que alimenta la caja);
  sin ellas la métrica no aparece.

## [1.16.0] - 2026-10-18

### Cambiado
- Panel y mapa en uno: el mapa completo (capas, líneas de enlace, traceroute)
  es el fondo del Panel, y sus capas y herramientas (vecinos por radio,
  análisis de enlace, alcance, herramientas) están en la pestaña «Mapa» del
  panel izquierdo. Se quita la pestaña Mapa de arriba.
- Los paneles laterales suben a la altura de la pastilla superior; en el
  teléfono el panel es una hoja inferior y se quitan controles que estorban.
- Chat: pulsar un mensaje lleva el mapa al nodo que lo envió (saltos y
  distancia a tu repetidor); si no anuncia posición, el chat lo dice.

## [1.15.0] - 2026-10-18

### Cambiado
- Sin barra superior: la marca y las pestañas van en una pastilla centrada
  que flota sobre el contenido; fuera el subtítulo.
- La pestaña Equipos pasa a llamarse Panel.
- Barras laterales flotantes en Mapa y Red y notas, como los paneles del
  Panel; el chat integra su lista de canales y contactos sin caja dentro de
  caja.

## [1.14.0] - 2026-10-18

### Cambiado
- Chat sobre el mapa: el mismo mapa de Equipos de fondo y la conversación
  (canales, privados y contactos) flotando a la derecha; en el móvil, hoja
  inferior.
- Cabecera del diseño nuevo: pestañas en pastillas, la activa resaltada.
- Si el repetidor lleva más de una hora sin medirse, en el mapa su icono y su
  etiqueta pasan a ámbar («sin señal del repetidor · hace X») y las líneas a
  los vecinos se vuelven grises y discontinuas.

### Corregido
- En Red y notas los enlaces de la barra lateral ya no muestran interruptores.

## [1.13.0] - 2026-10-18

### Cambiado
- Equipos sobre el mapa: el mapa (mismos fondos de Esri e iconos) llena la
  pestaña con el repetidor, los WIO y los vecinos coloreados por saltos, y
  encima flotan el panel del repetidor/WIO (con su diagnóstico y gestión
  remota de siempre), el estado y la leyenda. En el móvil el panel es una
  hoja inferior. El mapa completo con sus herramientas sigue en Mapa.

## [1.12.1] - 2026-10-17

### Quitado
- La portada de `docs/` (1.12.0): el proyecto se presenta en el propio
  repositorio. Queda en el historial de git.

## [1.12.0] - 2026-10-17

### Añadido
- Portada del proyecto en `docs/index.html` (lista para GitHub Pages): qué
  es, cómo llega la señal del navegador al mástil, qué hace, las pestañas con
  capturas reales, la instalación y las preguntas frecuentes. Incluye la
  comprobación de duty cycle legal (ERC 70-03) con la misma cuenta que el
  panel. Fotos de Wikimedia Commons con su crédito.

## [1.11.1] - 2026-10-17

### Corregido
- Un WIO enlazado por Bluetooth que no contesta a los comandos ya no sale
  en verde con «Conectado por el PC»: el punto se pone ámbar, el estado dice
  «Enlazado, pero no contesta (reintentando)» y el registro explica qué hacer.
- La lectura automática de cada WIO se guarda: al recargar ya no vuelve el
  «último estado conocido (hace 29 días)» si el WIO está vivo.
- La barra de estado busca cada WIO por su número (un solo companion).

## [1.11.0] - 2026-10-17

### Cambiado
- Equipos: junto a «Conectar» se ve el motivo real que da el relay
  («Sin conectar: no empareja con el PIN…», «no responde…»), en ámbar si hay
  problema, en vez de «Sin enlace (puente)». Barra de estado sin
  separadores desiguales en el móvil.

### Corregido
- Relay: si el emparejamiento con PIN falla, el motivo lo dice (quitar el
  WIO del Bluetooth de Windows y volver a emparejarlo) en vez de «no
  responde: ¿apagado o sin batería?».
- El panel busca cada WIO por su número en el estado del relay: con un solo
  companion configurado ya no se cruzaban.

## [1.10.0] - 2026-10-17

### Cambiado
- Revisión de diseño, aplicando lo que
  vale para un panel: sin sombras en reposo ni línea bajo la cabecera,
  monoespaciada solo en las salidas reales (ahora `<pre>`), ningún texto por
  debajo de 13 px, más contraste en los textos secundarios, sin emoji en los
  avisos («Bien:» / «Ojo:» en la comprobación legal) y 100dvh en móvil.
- Fuera el recordatorio de exportar la clave del WIO: está desactivado por
  defecto desde 1.4.1.

## [1.9.2] - 2026-10-17

### Cambiado
- Sin recuadros de 1 px ni líneas separadoras: tarjetas, métricas, barra de
  estado y barra del chat se separan por un escalón de tono. El contador del
  chat deja la monoespaciada. Lo elegido en la barra del chat se marca en
  tono neutro, no morado.

## [1.9.1] - 2026-10-17

### Corregido
- Si la medida del repetidor falla (p. ej. justo tras arrancar todavía no
  hay WIO conectado), se reintenta cada minuto en vez de esperar 15.

## [1.9.0] - 2026-10-17

### Cambiado
- Barra lateral del chat más clara: arriba los canales (Todo, Public,
  Canal 1, Canal 2), debajo solo las conversaciones privadas, y el resto de
  contactos solo al buscar. Lo que eliges queda marcado, filtra el chat
  (pulsar un privado muestra solo esa conversación) y es el destino del
  mensaje.

### Corregido
- El gateway pregunta al repetidor al minuto de arrancar. Antes esperaba
  15 min y cada reinicio volvía a empezar la cuenta: un día con varios
  despliegues se quedó 23 h sin medir.

## [1.8.0] - 2026-10-17

### Añadido
- Contactos del chat como lista de conversaciones: arriba quien te ha
  escrito o a quien escribiste, con el último mensaje («Tú: …») y la hora;
  se actualiza al recibir o enviar un privado.

## [1.7.0] - 2026-10-17

### Seguridad
- MESHCORE_ALLOWED_IPS: el puerto del gateway solo atiende a esas IP (el PC
  del relay) y a la propia Pi. El resto de la red recibe 403 aunque tenga el
  token. El README explica qué cambiar si se cambia de PC.

### Cambiado
- MESHCORE_ALERT_STALE_HOURS=0 apaga el aviso de «sin datos del repetidor».

## [1.6.0] - 2026-10-17

### Añadido
- Chat: columna de contactos con buscador (en pantallas anchas). Pulsar un
  contacto lo pone como destino privado y queda marcado. Los repetidores no
  salen como destino: a ellos se les habla por la gestión remota.

## [1.5.0] - 2026-10-17

### Añadido
- Chat: mensajes privados. El selector de destino lista los contactos que
  conocen los WIO («Privado a…»), y pulsar un privado recibido prepara la
  respuesta a esa persona.
- Los privados recibidos muestran el nombre del contacto en vez de los
  primeros caracteres de su clave.

## [1.4.1] - 2026-10-17

### Seguridad
- Exportar la clave privada de un WIO desde el panel queda desactivado por
  defecto (con la cookie o el token bastaba para sacarla). Se reactiva con
  MESHCORE_ALLOW_KEY_EXPORT=1 en el gateway.
- La sesión del panel dura 7 días en vez de 30 (MESHCORE_SESSION_HOURS).
- El comando CLI remoto se envía tal cual se ha comprobado, sin espacios
  delante que la política no veía.

## [1.4.0] - 2026-10-17

### Cambiado
- Los archivos pierden el número de versión en el nombre:
  `bridge/meshcore_ble_gateway.py` y `bridge/meshcore_ble_relay.py`.
  Los nombres viejos (`_v3`, `_v2`) se quedan como puente que lanza los
  nuevos, así que los servicios y tareas ya instalados siguen funcionando.

## [1.3.1] - 2026-10-17

### Seguridad
- El instalador verifica por defecto el sha256 oficial de ttyd 1.7.7: si la
  descarga no coincide, se para.

## [1.3.0] - 2026-10-17

### Añadido
- Avisos por ntfy desde el gateway: batería del repetidor baja
  (MESHCORE_ALERT_BAT_MV, 3800 por defecto) o sin datos del repetidor
  (MESHCORE_ALERT_STALE_HOURS, 3 h). Un aviso al empezar y otro al resolverse,
  sin repetirse aunque se reinicie el gateway. Apagado si no hay
  MESHCORE_NTFY_URL (URL completa del tema; token opcional en
  MESHCORE_NTFY_TOKEN).

## [1.2.1] - 2026-10-17

### Cambiado
- El segundo companion es opcional: con MESHCORE_WIO2_NAME vacío el relay
  ni lo busca, y un comando a un WIO no configurado da un error claro.

## [1.2.0] - 2026-10-17

### Cambiado
- Chat: se envía por el WIO que esté conectado, sin tener que elegirlo;
  en el compositor solo queda el canal.
- Analítica: menos colores. SNR en rojo/ámbar/verde, actividad en gris con
  las 3 horas de más tráfico en ámbar, saltos en dos tonos.

## [1.1.4] - 2026-10-17

### Cambiado
- Vuelven los iconos de antes en los marcadores y la leyenda del mapa.

## [1.1.3] - 2026-10-17

### Cambiado
- Mapa: los marcadores son puntos lisos del color de cada tipo, sin emoji;
  la leyenda igual. Tu repetidor se ve algo más grande.

## [1.1.2] - 2026-10-17

### Cambiado
- Fuera los emoji de botones, títulos y capas del mapa, y los cuadros de
  icono de Equipos. El filtro por WIO del chat se oculta (casi nunca hacía
  falta). Capturas del README al día.

## [1.1.1] - 2026-10-16

### Cambiado
- Aspecto más sobrio: sin cuadros de icono, sin franjas laterales ni sombras
  flotantes. Los botones del chat llevan texto (Descargar, Borrar, Ampliar)
  y desaparece el atajo a Analítica desde el chat.
- El repositorio pasa a llamarse Panel-Meshcore.

## [1.1.0] - 2026-10-16

### Cambiado
- Piel nueva del panel: tipografía y colores coherentes, pestañas más limpias,
  métricas legibles, chat tipo mensajería (mensajes seguidos agrupados,
  compositor fijo), mapa con interruptores de capas y popups con el tema,
  analítica con gráficas más finas.

### Corregido
- El relay se quedaba en «error» tras un timeout y el gateway dejaba de
  preguntar al repetidor para siempre: «conectado» refleja ahora el enlace
  Bluetooth real.
- Motivo legible si el Bluetooth del PC está apagado o no hay adaptador.

## [1.0.1] - 2026-10-16

### Corregido
- Sesiones que a veces no valían recién creadas (~5 % de las veces): el
  secreto de sesión se guarda ahora en hexadecimal; al releer los antiguos en
  bruto se recortaban bytes de los extremos. Los secretos ya existentes se
  siguen leyendo igual, nadie pierde la sesión.

## [1.0.0] - 2026-10-16

Primera versión pública.

### Añadido

- **Equipos**: estado de companion y repetidor (batería con tendencia, duty cycle, ruido,
  paquetes), medido por radio cada 15 min aunque nadie tenga el panel abierto.
- **Gestión remota** del repetidor por LoRa con política legal: bloquea lo destructivo, pide
  confirmación en lo arriesgado y no deja salirse de la banda ERC/REC 70-03.
- **Chat** de canales y privados con historial.
- **Mapa**: vecinos, análisis de enlace con perfil y Fresnel, traceroute, grafo y regiones.
- **Analítica**: SNR/RSSI por paquete, actividad por hora e histórico.
- **Terminal** web opcional tras el mismo login.
- **Relay** BLE para PC con reconexión automática; el gateway de la Pi es solo relay.
- **Login** con bcrypt y cookie firmada.
- **`config.js` privado** fuera del repo y **guardia de privacidad** (`tools/check_privado.py`).

### Seguridad y correcciones de esta versión

- Token del gateway solo por cabecera, nunca en la URL.
- Límite de intentos de login.
- Cabeceras CSP y HSTS.
- Allowlist de comandos crudos al repetidor.
- Validación numérica estricta en los límites legales.
- Las sesiones caducan al borrar el usuario.
- SRI en Leaflet.
- `ttyd` con comprobación de origen.
- El relay no se cuelga con emparejamientos colgados ni se queda en error tras un timeout.
- Cola de avisos acotada.
- El chat vuelve tras reiniciar un companion.

[1.0.0]: https://github.com/odegaard12/panel-meshcore/releases/tag/v1.0.0
