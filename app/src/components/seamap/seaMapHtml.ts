/**
 * Mapa del agua de una regata (Carta / Viento / Flota), como los bocetos de Miguel. Es una página con Leaflet que
 * corre en un iframe (web) o en un WebView (celular), igual que el planeta.
 *
 * - Carta: carta náutica. Fondo oceánico de Esri con profundidades y las marcas de OpenSeaMap (boyas, balizas, faros).
 * - Viento: imagen satelital con el viento de la zona (Open-Meteo, vía la API de MSAIL) en colores y partículas.
 * - Flota: imagen satelital con el recorrido de cada barco (GPS de la carrera) y su posición, rumbo y velocidad.
 *
 * Mensajes de la app (ToSeaMap en types.ts): view, mode, wind, fleet, focusBoat. Respuestas: ready, boat.
 */
import { WIND_SCALE } from '@/components/globe/globeHtml';

const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist';

export type SeaMapTiles = { satellite: string; satelliteAttribution: string };

export function seaMapHtml({ background, tiles }: { background: string; tiles: SeaMapTiles }) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="${LEAFLET}/leaflet.css">
<style>
  html, body, #map { margin: 0; height: 100%; background: ${background}; font-family: -apple-system, system-ui, sans-serif; }
  .leaflet-container { background: ${background}; }
  .leaflet-control-attribution { background: rgba(5,11,24,.6) !important; color: #9fb0cc !important; font-size: 9px !important; }
  .leaflet-control-attribution a { color: #9cc8ff !important; }
  canvas.wind { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 450; }
  /* Escala en millas náuticas, abajo a la izquierda (como en el boceto). */
  .nm-scale { color: #0b1730; font: 600 11px system-ui, sans-serif; background: rgba(255,255,255,.75); border-radius: 6px; padding: 3px 8px 4px; }
  .nm-scale .bar { height: 4px; border: 2px solid #0b1730; border-top: 0; margin-top: 2px; }
  body.dark .nm-scale { color: #e6edf7; background: rgba(5,11,24,.7); }
  body.dark .nm-scale .bar { border-color: #e6edf7; }
  /* Barcos de la flota: una vela que apunta al rumbo, con el nombre y la velocidad al lado. */
  .boat { position: relative; }
  .boat svg { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; filter: drop-shadow(0 2px 3px rgba(0,0,0,.6)); }
  .boat .tag { position: absolute; left: 16px; top: -24px; white-space: nowrap; background: rgba(5,11,24,.88); color: #e6edf7;
    border: 1px solid var(--c); border-radius: 8px; padding: 3px 7px; font-size: 11px; font-weight: 700; }
  .boat .tag span { color: #9fb0cc; font-weight: 600; }
  .boat.dim { opacity: .55; }
  .boat.focus .tag { font-size: 13px; padding: 5px 9px; border-width: 2px; }
</style>
</head>
<body>
<div id="map"></div>
<script src="${LEAFLET}/leaflet.js"></script>
<script>
(function () {
  var native = !!window.ReactNativeWebView;
  var WIND_SCALE = ${JSON.stringify(WIND_SCALE)};
  function send(msg) {
    if (native) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    else window.parent.postMessage({ source: 'msail-seamap', msg: msg }, '*');
  }
  if (!window.L) { document.body.innerHTML = '<p style="color:#9fb0cc;text-align:center;margin-top:40%">No se pudo cargar el mapa.</p>'; return; }

  var map = L.map('map', { zoomControl: false, attributionControl: true, worldCopyJump: true }).setView([0, 0], 2);
  map.attributionControl.setPrefix('');

  // Capas de fondo
  var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  var chart = L.layerGroup([
    L.tileLayer(esri + 'Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 13, maxZoom: 17, attribution: 'Esri, GEBCO, NOAA' }),
    L.tileLayer(esri + 'Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 13, maxZoom: 17 }),
    L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© <a href="https://www.openseamap.org">OpenSeaMap</a>' }),
  ]);
  var satellite = L.tileLayer(${JSON.stringify(tiles.satellite)}, { maxNativeZoom: 18, maxZoom: 18, attribution: ${JSON.stringify(tiles.satelliteAttribution)} });
  var mode = 'chart';
  chart.addTo(map);

  // ---------- Escala en millas náuticas
  var NmScale = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd: function () { this.el = L.DomUtil.create('div', 'nm-scale'); return this.el; },
    update: function () {
      var y = map.getSize().y / 2;
      var a = map.containerPointToLatLng([0, y]), b = map.containerPointToLatLng([100, y]);
      var nmPer100 = a.distanceTo(b) / 1852;
      var steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
      var nm = steps[0];
      steps.forEach(function (s) { if (s <= nmPer100 * 1.3) nm = s; });
      var px = Math.round(100 * nm / nmPer100);
      this.el.innerHTML = '0 &nbsp;' + nm + ' NM<div class="bar" style="width:' + px + 'px"></div>';
    },
  });
  var scale = new NmScale().addTo(map);
  map.on('zoomend moveend resize', function () { scale.update(); });

  // ---------- Viento: campo de colores y partículas
  var wind = { cells: null, step: 0.25 };
  var canvas = L.DomUtil.create('canvas', 'wind', map.getContainer());
  var ctx = canvas.getContext('2d');
  var field = null, particles = [], animating = false;

  function colorFor(kn) {
    var c = WIND_SCALE[0].color;
    WIND_SCALE.forEach(function (s) { if (kn >= s.knots) c = s.color; });
    return c;
  }
  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

  // Viento en un punto: promedio pesado por distancia de las 4 celdas más cercanas (u, v en nudos hacia donde sopla).
  function sample(lat, lng) {
    if (!wind.cells) return null;
    var near = [];
    wind.cells.forEach(function (c) {
      if (c.speed == null || c.direction == null) return;
      var d = (c.lat - lat) * (c.lat - lat) + (c.lng - lng) * (c.lng - lng);
      near.push([d, c]);
    });
    near.sort(function (a, b) { return a[0] - b[0]; });
    near = near.slice(0, 4);
    if (!near.length) return null;
    var su = 0, sv = 0, sw = 0;
    near.forEach(function (n) {
      var w = 1 / (n[0] + 1e-6);
      var rad = (n[1].direction + 180) * Math.PI / 180; // viene de -> va hacia
      su += w * n[1].speed * Math.sin(rad);
      sv += w * n[1].speed * Math.cos(rad);
      sw += w;
    });
    return { u: su / sw, v: sv / sw };
  }

  // Grilla en pantalla cada 16 px (se recalcula al mover el mapa): de ahí leen los colores y las partículas.
  var CELL = 16;
  function buildField() {
    var size = map.getSize();
    canvas.width = size.x; canvas.height = size.y;
    canvas.style.width = size.x + 'px'; canvas.style.height = size.y + 'px';
    if (mode !== 'wind' || !wind.cells) { field = null; ctx.clearRect(0, 0, size.x, size.y); return; }
    var cols = Math.ceil(size.x / CELL) + 1, rows = Math.ceil(size.y / CELL) + 1;
    var data = new Array(cols * rows);
    var img = document.createElement('canvas'); img.width = cols; img.height = rows;
    var ictx = img.getContext('2d'), pixels = ictx.createImageData(cols, rows);
    for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
      var ll = map.containerPointToLatLng([x * CELL, y * CELL]);
      var s = sample(ll.lat, ll.lng);
      data[y * cols + x] = s;
      var kn = s ? Math.sqrt(s.u * s.u + s.v * s.v) : 0;
      var c = rgb(colorFor(kn)), i = (y * cols + x) * 4;
      pixels.data[i] = c[0]; pixels.data[i + 1] = c[1]; pixels.data[i + 2] = c[2]; pixels.data[i + 3] = s ? 95 : 0;
    }
    ictx.putImageData(pixels, 0, 0);
    field = { cols: cols, rows: rows, data: data, colors: img };
    // El campo de colores se dibuja enseguida: se ve aunque la animación esté en pausa (pestaña en segundo plano,
    // ahorro de batería); las partículas se suman en cada cuadro.
    ctx.clearRect(0, 0, size.x, size.y);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, cols * CELL, rows * CELL);
    particles = [];
    for (var p = 0; p < Math.min(900, Math.round(size.x * size.y / 900)); p++) particles.push(newParticle());
    if (!animating) { animating = true; requestAnimationFrame(frame); }
  }
  function at(px, py) {
    if (!field) return null;
    var x = Math.round(px / CELL), y = Math.round(py / CELL);
    if (x < 0 || y < 0 || x >= field.cols || y >= field.rows) return null;
    return field.data[y * field.cols + x];
  }
  function newParticle() { return { x: Math.random() * canvas.width, y: Math.random() * canvas.height, age: Math.random() * 80 }; }

  var trails = document.createElement('canvas'), tctx = trails.getContext('2d');
  function frame() {
    if (!field) { animating = false; ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
    if (trails.width !== canvas.width || trails.height !== canvas.height) { trails.width = canvas.width; trails.height = canvas.height; }
    // Las estelas se van borrando de a poco.
    tctx.globalCompositeOperation = 'destination-in';
    tctx.fillStyle = 'rgba(0,0,0,0.92)';
    tctx.fillRect(0, 0, trails.width, trails.height);
    tctx.globalCompositeOperation = 'source-over';
    tctx.lineWidth = 1.4;
    particles.forEach(function (p, i) {
      var v = at(p.x, p.y);
      if (!v || p.age > 90) { particles[i] = newParticle(); return; }
      var kn = Math.sqrt(v.u * v.u + v.v * v.v);
      var nx = p.x + v.u * 0.22, ny = p.y - v.v * 0.22;
      tctx.strokeStyle = 'rgba(235,245,255,' + Math.min(0.9, 0.35 + kn / 40) + ')';
      tctx.beginPath(); tctx.moveTo(p.x, p.y); tctx.lineTo(nx, ny); tctx.stroke();
      p.x = nx; p.y = ny; p.age++;
    });
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(field.colors, 0, 0, field.cols * CELL, field.rows * CELL);
    ctx.drawImage(trails, 0, 0);
    requestAnimationFrame(frame);
  }
  map.on('movestart zoomstart', function () { field = null; tctx.clearRect(0, 0, trails.width, trails.height); });
  map.on('moveend zoomend resize', buildField);

  // ---------- Flota
  var fleetLayer = L.layerGroup().addTo(map), boats = [], focused = null;
  function sailSvg(color, cog) {
    return '<svg viewBox="0 0 28 28" style="transform:rotate(' + (cog || 0) + 'deg)">' +
      '<path d="M14 3 L20 20 L14 18 Z" fill="#ffffff" stroke="#0b1730" stroke-width="1"/>' +
      '<path d="M13 6 L8 18 L13 17 Z" fill="#dfe8f7" stroke="#0b1730" stroke-width="1"/>' +
      '<path d="M8 21 Q14 25 20 21 L19 23 Q14 26 9 23 Z" fill="' + color + '" stroke="#0b1730" stroke-width="1"/></svg>';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function drawFleet(list) {
    fleetLayer.clearLayers(); boats = list || [];
    var bounds = [];
    boats.forEach(function (b) {
      if (b.track && b.track.length > 1) {
        L.polyline(b.track, { color: b.color, weight: 2.5, opacity: .85 }).addTo(fleetLayer);
        b.track.forEach(function (p) { bounds.push(p); });
      }
      if (!b.pos) return;
      var focus = focused === b.id, dim = focused && !focus;
      var html = '<div class="boat' + (focus ? ' focus' : '') + (dim ? ' dim' : '') + '" style="--c:' + b.color + '">' + sailSvg(b.color, b.cog) +
        '<div class="tag">' + esc(b.name) + (b.speed != null ? ' <span>' + b.speed.toFixed(1) + ' kn' + (focus && b.cog != null ? ' · COG ' + Math.round(b.cog) + '°' : '') + '</span>' : '') + '</div></div>';
      var m = L.marker(b.pos, { icon: L.divIcon({ html: html, className: '', iconSize: [0, 0] }), zIndexOffset: focus ? 1000 : 0 }).addTo(fleetLayer);
      m.on('click', function () { send({ type: 'boat', id: b.id }); });
    });
    return bounds;
  }

  // ---------- Mensajes
  var home = null;
  function setMode(next) {
    mode = next;
    if (mode === 'chart') { map.removeLayer(satellite); chart.addTo(map); document.body.classList.remove('dark'); }
    else { map.removeLayer(chart); satellite.addTo(map); document.body.classList.add('dark'); }
    if (mode === 'fleet') fleetLayer.addTo(map); else map.removeLayer(fleetLayer);
    buildField();
  }
  function receive(msg) {
    if (!msg) return;
    if (msg.type === 'view') { home = msg; map.setView([msg.lat, msg.lng], msg.zoom || 11); }
    else if (msg.type === 'mode') setMode(msg.mode);
    else if (msg.type === 'wind') { wind.cells = msg.cells; buildField(); }
    else if (msg.type === 'fleet') {
      focused = null;
      var bounds = drawFleet(msg.boats);
      if (mode === 'fleet' && bounds.length) map.fitBounds(bounds, { padding: [40, 40] });
    }
    else if (msg.type === 'focusBoat') {
      focused = msg.id; drawFleet(boats);
      var b = boats.filter(function (x) { return x.id === msg.id; })[0];
      if (b && b.pos) map.panTo(b.pos);
    }
  }
  window.msail = { receive: receive };
  window.addEventListener('message', function (e) {
    var data = e.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (err) { return; } }
    if (data && data.target === 'msail-seamap') receive(data.msg);
  });
  scale.update();
  send({ type: 'ready' });
})();
</script>
</body>
</html>`;
}
