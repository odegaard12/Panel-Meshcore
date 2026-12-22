// Configuración de TU despliegue. Copia este fichero a config.js (junto a
// index.html) y cambia los valores. config.js no se sube al repo: no subas
// nunca tus coordenadas, direcciones ni nombres a un repositorio público.
window.PANEL_CONFIG = {
  titulo: 'Mesh<span>Core</span> Panel',      // admite <span> para el color del logo
  subtitulo: 'Panel de equipos — Mi pueblo',
  lugar: 'Mi pueblo, Mi provincia',             // texto bajo el mapa
  terminalUrl: '',                              // p. ej. 'https://<IP-de-tu-Pi>:7443' (vacío = sin enlace)
  mapaZoom: 10,
  zonaInicial: '',                              // filtro de vecinos al abrir: '' = toda la red, o 'gal', 'ast', 'cat', 'and'… (ver ZONAS en panel-principal.js)

  // Tu repetidor (el nombre debe coincidir con el que anuncia por radio).
  // antenaDbi y perdidaDb (cable): ganancia real de tu antena, para «Comprobar que es legal».
  repetidor: { nombre: 'MI-REPETIDOR', antenaDbi: 6.5, perdidaDb: 0, lat: 40.4168, lon: -3.7038,
               antena: 'Omni 868 MHz · 6 dBi', banda: 'EU868' },

  // Tus dos companion. "sitio" es solo el punto de partida en el mapa:
  // arrastra la chincheta al sitio real (se guarda en tu navegador).
  wios: {
    1: { nombre: 'MeshCore-WIO1', sitio: 'Casa 1', lat: 40.42, lon: -3.70 },
    // Opcional: lo que ESPERAS de ese dispositivo. Si no coincide, el panel avisa al conectarlo y
    // Gestión → Ajustes del dispositivo permite corregirlo. Pon los de TU red (los mismos en todos
    // tus nodos), por ejemplo: esperado: { tx_power: 14, freq: 869.525, bw: 250, sf: 11, cr: 5 },
    // Antena de ese WIO para calcular la potencia radiada (ERP) y el límite legal; se puede
    // cambiar luego en el panel: antena: { dbi: 2, perdidas: 0 },
    2: { nombre: 'MeshCore-WIO2', sitio: 'Casa 2', lat: 40.41, lon: -3.71 },
  },

  // Infraestructura ajena de referencia (datos públicos). La primera es el
  // objetivo por defecto del análisis de enlace.
  infra: [
    { name: 'REPETIDOR-DEL-MONTE', lat: 40.45, lon: -3.65, tipo: 'Repetidor',
      radio: '869.618 MHz · BW 62.5 · SF7 · CR6', nota: 'Repetidor de referencia de la zona.' },
  ],

  // HTML opcional: enlace al grupo de tu comunidad y notas propias (pestaña Red).
  comunidadHtml: '',
  notasHtml: '',
};
