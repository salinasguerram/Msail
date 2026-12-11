/**
 * Página HTML del planeta 3D (globe.gl sobre WebGL). La usan el WebView (iOS y Android) y el iframe (web).
 *
 * Comunicación:
 * - La app manda mensajes con window.msail.receive(msg) (WebView) o postMessage (iframe): ver ToGlobe en types.ts.
 * - El planeta contesta con ReactNativeWebView.postMessage (WebView) o window.parent.postMessage (iframe): ver FromGlobe.
 *
 * Capas:
 * - Países (Natural Earth 1:110m): bordes suaves; el país tocado se resalta y la cámara se acerca según su tamaño.
 * - Pines (HTML) con ícono por tipo; con zoom cercano muestran un mini resumen.
 * - Viento: líneas animadas que salen en la dirección hacia donde sopla, con color según la intensidad.
 *
 * Librería, texturas y países desde jsDelivr con versión fija. Texturas de la NASA (Blue Marble, dominio público).
 */

import type { SatelliteConfig } from './satellite';
import { SEAS } from './seas';

const GLOBE_GL = 'https://cdn.jsdelivr.net/npm/globe.gl@2.46.2/dist/globe.gl.min.js';
const THREE_GLOBE = 'https://cdn.jsdelivr.net/npm/three-globe@2.45.6/example';

export const POINT_COLORS = {
  event: '#f5c542',
  live: '#e63946',
  marina: '#2f8cff',
  professional: '#2ecc71',
} as const;

/** Escala de color del viento (nudos): igual en el planeta y en la leyenda de la app. */
export const WIND_SCALE = [
  { knots: 0, color: '#3b82f6' },
  { knots: 10, color: '#22c55e' },
  { knots: 18, color: '#facc15' },
  { knots: 26, color: '#f97316' },
  { knots: 34, color: '#ef4444' },
] as const;

/**
 * Clima marino: escalas de color por capa. `value` es el límite inferior de cada color
 * (viento en nudos, olas en metros, corriente en nudos).
 */
export const FIELD_SCALES = {
  wind: [
    { value: 0, color: '#1f5fe0' },
    { value: 5, color: '#2fa8ff' },
    { value: 10, color: '#2fd4c4' },
    { value: 15, color: '#8fe06a' },
    { value: 20, color: '#facc15' },
    { value: 25, color: '#f97316' },
  ],
  waves: [
    { value: 0, color: '#1f5fe0' },
    { value: 0.5, color: '#2fa8ff' },
    { value: 1, color: '#2fd4c4' },
    { value: 1.5, color: '#8fe06a' },
    { value: 2.5, color: '#facc15' },
    { value: 4, color: '#f97316' },
  ],
  currents: [
    { value: 0, color: '#1f5fe0' },
    { value: 0.25, color: '#2fa8ff' },
    { value: 0.5, color: '#2fd4c4' },
    { value: 1, color: '#8fe06a' },
    { value: 1.5, color: '#facc15' },
    { value: 2, color: '#f97316' },
  ],
} as const;
export type FieldKind = keyof typeof FIELD_SCALES;

/** Con la cámara más cerca que esto, los pines muestran su nombre. */
const NEAR_ALTITUDE = 0.9;
/** Más lejos que esto, los pines que se pisan se juntan en uno con el número; más cerca, se apilan. */
const CLUSTER_ALTITUDE = 1.0;

/**
 * Texturas del «planeta realista» (luces de las ciudades, brillo del mar y nubes), servidas por la web de MSAIL
 * (app/public/textures). Son de Solar System Scope (CC BY 4.0), hechas con datos de la NASA.
 * `assets`: dirección de la web; vacía, el planeta queda como antes (solo la imagen de día y el relieve).
 */
export function globeHtml({
  background,
  language,
  satellite = null,
  assets = '',
}: {
  background: string;
  language: string;
  satellite?: SatelliteConfig;
  assets?: string;
}) {
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: ${background}; font-family: -apple-system, system-ui, sans-serif; }
  #globe { position: absolute; inset: 0; cursor: grab; }
  #loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #7f8fab; font-size: 14px; }
  /* Baliza: un punto luminoso del color del tipo, con un halo que late despacio (como las balizas en el mar). */
  .pin { position: relative; transform: translate(-50%, -50%); cursor: pointer; transition: opacity .25s; }
  .pin .dot { position: relative; width: 14px; height: 14px; border-radius: 50%; background: var(--c);
    box-shadow: 0 0 0 2px rgba(255,255,255,.85), 0 0 10px 3px var(--c), 0 0 22px 6px var(--glow); }
  .pin .dot::after { content: ''; position: absolute; inset: -7px; border-radius: 50%; border: 2px solid var(--c);
    opacity: 0; animation: beacon 2.6s ease-out infinite; }
  .pin .dot::before { content: ''; position: absolute; inset: 4px; border-radius: 50%; background: rgba(255,255,255,.85); }
  @keyframes beacon { 0% { transform: scale(.6); opacity: .8; } 100% { transform: scale(2.1); opacity: 0; } }
  .pin.live .dot::after { animation-duration: 1.2s; }
  .pin:hover .dot, .pin.open .dot { transform: scale(1.25); }
  .pin .leader { position: absolute; left: 50%; top: 14px; width: 2px; margin-left: -1px; background: rgba(255,255,255,.45); }
  .pin .label { display: none; position: absolute; left: 22px; top: -3px; max-width: 150px; overflow: hidden; text-overflow: ellipsis;
    white-space: nowrap; background: rgba(5,11,24,.88); border: 1px solid #1c2c4d; border-radius: 6px; padding: 2px 7px;
    color: #e6edf7; font-size: 11px; font-weight: 600; pointer-events: none; }
  body.near .pin .label, .pin.stacked .label { display: block; }
  .pin .card { display: none; position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); width: 190px; z-index: 2;
    background: rgba(11,23,48,.96); border: 1px solid #1c2c4d; border-radius: 10px; padding: 8px 10px;
    color: #e6edf7; font-size: 12px; line-height: 1.35; box-shadow: 0 8px 24px rgba(0,0,0,.5); pointer-events: none; }
  .pin .card b { display: block; font-size: 13px; margin-bottom: 2px; }
  .pin .card em { display: block; font-style: normal; font-size: 10px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; margin-bottom: 3px; }
  .pin .card span { color: #9fb0cc; }
  .pin.open .card, .pin:hover .card { display: block; }
  .pin.open .label, .pin:hover .label { display: none; }
  .pin:hover, .pin.open { z-index: 10; }
  /* Crédito de las imágenes satelitales: solo se ve cuando están puestas (de cerca). */
  #satellite-credit { position: fixed; left: 8px; bottom: 6px; z-index: 5; display: none; pointer-events: none;
    font: 10px system-ui, sans-serif; color: rgba(255,255,255,.75); text-shadow: 0 1px 3px rgba(0,0,0,.9); }
  body.satellite #satellite-credit { display: block; }
  /* Crédito de las texturas del planeta (CC BY 4.0): de lejos, en la misma esquina. */
  #texture-credit { position: fixed; right: 8px; bottom: 4px; z-index: 5; display: none; pointer-events: none;
    font: 8px system-ui, sans-serif; color: rgba(255,255,255,.3); text-shadow: 0 1px 3px rgba(0,0,0,.9); }
  body.textures:not(.satellite) #texture-credit { display: block; }
  #texture-credit .clouds-credit { display: none; }
  body.live-clouds #texture-credit .clouds-credit { display: inline; }
  .country-label { transform: translate(-50%, -50%); pointer-events: none; white-space: nowrap; color: #fff;
    font-size: 15px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; padding: 4px 12px; border-radius: 999px;
    background: rgba(5,11,24,.55); border: 1px solid rgba(156,200,255,.55); box-shadow: 0 4px 16px rgba(0,0,0,.45);
    text-shadow: 0 1px 6px rgba(0,0,0,.9); transition: opacity .25s; }
  .sea { transform: translate(-50%, -50%); pointer-events: none; white-space: nowrap; font-style: italic;
    color: rgba(170,205,255,.78); text-shadow: 0 1px 4px rgba(0,0,0,.85); letter-spacing: 1.5px; transition: opacity .25s; }
  .sea.t1 { font-size: 15px; letter-spacing: 4px; text-transform: uppercase; color: rgba(170,205,255,.6); }
  .sea.t2 { font-size: 12px; display: none; }
  .sea.t3 { font-size: 11px; display: none; }
  body.z2 .sea.t2, body.z3 .sea.t2, body.z3 .sea.t3 { display: block; }
  /* Se mueven en la placa de video en lugar de redibujarse en cada cuadro. */
  .pin, .sea, .cluster, .country-label { will-change: transform, opacity; }
  .cluster { position: relative; transform: translate(-50%, -50%); width: 18px; height: 18px; border-radius: 50%; cursor: pointer;
    box-shadow: 0 0 0 2px rgba(255,255,255,.85), 0 0 12px 4px var(--c), 0 0 26px 8px var(--glow); transition: opacity .25s; }
  .cluster::after { content: ''; position: absolute; inset: -8px; border-radius: 50%; border: 2px solid var(--c);
    opacity: 0; animation: beacon 2.6s ease-out infinite; }
  .cluster .count { position: absolute; left: -12px; top: -14px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box;
    border-radius: 9px; background: #050b18; border: 1px solid rgba(255,255,255,.7); color: #fff; font-size: 11px; font-weight: 800;
    display: flex; align-items: center; justify-content: center; }
  body.wind .pin { opacity: .75; }
</style>
</head>
<body>
<div id="loading">…</div>
<div id="globe"></div>
<div id="satellite-credit"></div>
<div id="texture-credit">Texturas: Solar System Scope (CC BY 4.0) · NASA<span class="clouds-credit"> · Nubes: contains modified EUMETSAT data</span></div>
<script src="${GLOBE_GL}"></script>
<script>
(function () {
  var COLORS = ${JSON.stringify(POINT_COLORS)};
  var WIND_SCALE = ${JSON.stringify(WIND_SCALE)};
  var FIELD_SCALES = ${JSON.stringify(FIELD_SCALES)};
  var LANG = ${JSON.stringify(language)};
  // Mares y océanos en el idioma de la app.
  var SEAS = ${JSON.stringify(SEAS)}.map(function (s) {
    return { name: String(LANG).indexOf('en') === 0 ? s.en : s.es, lat: s.lat, lng: s.lng, tier: s.tier };
  });
  // Hasta qué altura de la cámara se muestra cada nivel (1: océanos, 2: mares, 3: mares chicos).
  var SEA_MAX_ALTITUDE = { 1: 99, 2: 1.6, 3: 0.55 };
  var NEAR = ${NEAR_ALTITUDE};
  // Vista de Explorar guardada mientras el planeta está de fondo en otra sección.
  var savedView = null;
  // Duración de los cambios de vista (Explorar y volver al inicio): larga y con aceleración suave.
  var TRANSITION_MS = 1400;
  var CLUSTER = ${CLUSTER_ALTITUDE};
  var STACK = 30; // separación vertical entre balizas apiladas (px)
  var OVERLAP = 22; // dos balizas a menos de esto (px en pantalla) se pisan
  var native = !!window.ReactNativeWebView;

  function send(msg) {
    if (native) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    else window.parent.postMessage({ source: 'msail-globe', msg: msg }, '*');
  }

  if (typeof Globe !== 'function') {
    document.getElementById('loading').textContent = 'No se pudo cargar el planeta. Revisá la conexión.';
    send({ type: 'error', message: 'globe.gl no cargó' });
    return;
  }

  var el = document.getElementById('globe');
  var points = [];
  var layers = { event: true, marina: true, professional: true };
  var openPinId = null;
  var countries = [];
  var selectedCountry = null;
  var selectedCenter = null;
  // Lugares posibles para el nombre del país (dentro del país, del centro hacia afuera): se usa el primero
  // que se ve en pantalla sin tapar pines.
  var labelSpots = [];
  // Cuándo se apretó un pin: ese toque es del pin, no del planeta que está detrás.
  var pinDownAt = 0;

  // Mar u océano de un punto en el agua: el nombre más cercano, pesando más los mares (más precisos que los océanos).
  function seaAt(lat, lng) {
    var best = null, bestScore = Infinity;
    SEAS.forEach(function (s) {
      var angle = angleBetween(lat, lng, s.lat, s.lng);
      var reach = s.tier === 1 ? 60 : s.tier === 2 ? 14 : 5; // hasta dónde llega cada uno (grados)
      if (angle > reach) return;
      var score = angle / reach;
      if (score < bestScore) { bestScore = score; best = s.name; }
    });
    return best;
  }

  function angleBetween(lat1, lng1, lat2, lng2) {
    var R = Math.PI / 180;
    var c = Math.sin(lat1 * R) * Math.sin(lat2 * R) + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.cos((lng1 - lng2) * R);
    return Math.acos(Math.max(-1, Math.min(1, c))) / R;
  }
  var lastTap = 0;

  var regionNames = null;
  try { regionNames = new Intl.DisplayNames([LANG], { type: 'region' }); } catch (e) { regionNames = null; }

  function isoOf(f) {
    var p = f.properties;
    if (p.ISO_A2 && p.ISO_A2.length === 2) return p.ISO_A2;
    if (p.WB_A2 && p.WB_A2.length === 2) return p.WB_A2;
    return null;
  }
  function countryName(f) {
    var iso = isoOf(f);
    try { if (iso && regionNames) return regionNames.of(iso); } catch (e) {}
    return f.properties.NAME;
  }

  function tap(lat, lng, pointId, fromPin) {
    var now = Date.now();
    if (!fromPin && now - lastTap < 250) return; // un solo toque aunque lo reciban dos capas
    lastTap = now;
    send({ type: 'tap', lat: lat, lng: lng, pointId: pointId || null });
  }

  var globe = Globe()(el)
    .backgroundColor('${background}')
    .globeImageUrl('${THREE_GLOBE}/img/earth-blue-marble.jpg')
    .bumpImageUrl('${THREE_GLOBE}/img/earth-topology.png')
    .showAtmosphere(true)
    .atmosphereColor('#2f8cff')
    .atmosphereAltitude(0.18)
    // Países
    .polygonCapColor(function (f) { return f === selectedCountry ? 'rgba(47,140,255,0.30)' : 'rgba(0,0,0,0)'; })
    .polygonSideColor(function () { return 'rgba(0,0,0,0)'; })
    .polygonStrokeColor(function (f) { return f === selectedCountry ? '#9cc8ff' : 'rgba(255,255,255,0.14)'; })
    .polygonAltitude(function (f) { return f === selectedCountry ? 0.012 : 0.004; })
    .polygonsTransitionDuration(350)
    // Si el toque empezó en un pin, el planeta lo ignora (si no, a veces ganaba el mar de atrás del pin).
    .onPolygonClick(function (f, ev, c) { if (c && Date.now() - pinDownAt > 600) tap(c.lat, c.lng, null); })
    .onGlobeClick(function (c) { if (Date.now() - pinDownAt > 600) tap(c.lat, c.lng, null); })
    // Pines
    .htmlLat('lat')
    .htmlLng('lng')
    .htmlAltitude(0.01)
    .htmlTransitionDuration(0)
    .htmlElement(function (d) {
      if (d.type === 'country') return countryElement(d);
      if (d.type === 'sea') return seaElement(d);
      return d.type === 'cluster' ? clusterElement(d) : pinElement(d);
    })
    // Anillo en el lugar tocado
    .ringColor(function () { return function (t) { return 'rgba(156,200,255,' + (1 - t) + ')'; }; })
    .ringMaxRadius(3)
    .ringPropagationSpeed(2)
    .ringRepeatPeriod(1100)
    // Viento
    .arcStartLat('lat').arcStartLng('lng').arcEndLat('endLat').arcEndLng('endLng')
    .arcColor('colors')
    .arcAltitude(0.003)
    .arcStroke(0.6)
    .arcDashLength(0.45)
    .arcDashGap(0.55)
    .arcDashInitialGap(function (d) { return d.gap; })
    .arcDashAnimateTime(1800)
    .arcsTransitionDuration(0);

  // Rendimiento: en pantallas de alta densidad (2x, 3x) se dibuja a 1,5x como máximo. Se ve igual y,
  // como el lienzo cubre toda la pantalla, son hasta 4 veces menos píxeles por cuadro.
  try { globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); } catch (e) {}

  // Los pines del otro lado del planeta se ocultan.
  if (typeof globe.htmlElementVisibilityModifier === 'function') {
    globe.htmlElementVisibilityModifier(function (node, visible) {
      node.style.opacity = visible ? '' : '0';
      node.style.pointerEvents = visible ? 'auto' : 'none';
    });
  }

  // Pin de un punto. En una pila, el pin k va k * STACK px más arriba, con una línea hasta el lugar real.
  function pinElement(d) {
    var p = d.point;
    var node = document.createElement('div');
    var color = p.live ? COLORS.live : COLORS[p.kind];
    node.className = 'pin' + (p.live ? ' live' : '') + (p.id === openPinId ? ' open' : '') + (d.size > 1 ? ' stacked' : '');
    node.style.pointerEvents = 'auto';
    node.style.setProperty('--c', color);
    node.style.setProperty('--glow', glow(color));
    if (d.stack) node.style.marginTop = (-d.stack * STACK) + 'px';
    node.innerHTML =
      (d.stack ? '<div class="leader" style="height:' + (d.stack * STACK - 7) + 'px"></div>' : '') +
      '<div class="dot"></div>' +
      '<div class="label">' + esc(p.name) + '</div>' +
      '<div class="card"><em style="color:' + color + '">' + esc(p.typeLabel || '') + '</em><b>' + esc(p.name) + '</b>' +
      '<span>' + esc(p.summary || p.subtitle || '') + '</span></div>';
    pressable(node, function () { tap(p.lat, p.lng, p.id, true); });
    return node;
  }

  // Pines y grupos: se marcan al apretarlos para que el planeta de atrás no tome el toque.
  function pressable(node, onTap) {
    node.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); pinDownAt = Date.now(); });
    node.addEventListener('click', function (ev) { ev.stopPropagation(); onTap(); });
  }

  function seaElement(d) {
    var node = document.createElement('div');
    node.className = 'sea t' + d.tier;
    node.textContent = d.name;
    return node;
  }

  // Nombre del país elegido, en el idioma de la app, sobre el centro del país.
  function countryElement(d) {
    var node = document.createElement('div');
    node.className = 'country-label';
    node.textContent = d.name;
    return node;
  }

  // Grupo de pines que se pisan (de lejos): un círculo con la cantidad y los colores de lo que tiene.
  function clusterElement(d) {
    var node = document.createElement('div');
    var colors = d.members.map(function (p) { return p.live ? COLORS.live : COLORS[p.kind]; });
    var step = 100 / colors.length;
    var stops = colors.map(function (c, i) { return c + ' ' + (i * step) + '% ' + ((i + 1) * step) + '%'; }).join(', ');
    // El halo toma el color más repetido del grupo (o el rojo si hay una regata en vivo).
    var main = colors.indexOf(COLORS.live) >= 0 ? COLORS.live : mostCommon(colors);
    node.className = 'cluster';
    node.style.pointerEvents = 'auto';
    node.style.background = 'conic-gradient(' + stops + ')';
    node.style.setProperty('--c', main);
    node.style.setProperty('--glow', glow(main));
    node.title = d.members.map(function (p) { return p.name; }).join(' · ');
    node.innerHTML = '<span class="count">' + d.members.length + '</span>';
    // Al tocarlo, se acerca a la zona (ahí las balizas se apilan) y la app lista lo que hay.
    pressable(node, function () { tap(d.lat, d.lng, d.members[0].id, true); });
    return node;
  }

  function mostCommon(list) {
    var counts = {};
    list.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
  }

  // Halo suave del color de la baliza (el mismo color, transparente).
  function glow(hex) {
    var n = parseInt(String(hex).replace('#', ''), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',0.35)';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Con zoom cercano, los pines muestran su resumen.
  var controls = globe.controls();
  var interacted = false; // la persona ya lo movió: no se le cambia la vista sola
  var homeSet = false;
  controls.addEventListener('start', function () { interacted = true; controls.autoRotate = false; });
  // Zoom y giro con inercia: se deslizan en lugar de moverse a saltos.
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.zoomSpeed = 0.8;

  // Durante el zoom solo se cambian clases (barato). Lo pesado (agrupar pines, grosor del viento)
  // se hace una vez, cuando la cámara se queda quieta.
  var zoomClasses = '';
  // Imagen satelital de alta resolución al acercarse (más cerca que SAT_ON); al alejarse vuelve el planeta de siempre.
  // Se cambia con un margen (SAT_OFF) para que no parpadee justo en el límite.
  var SATELLITE = ${JSON.stringify(satellite)};
  var SAT_ON = 0.5, SAT_OFF = 0.62, satOn = false;
  if (SATELLITE) document.getElementById('satellite-credit').textContent = SATELLITE.attribution;
  function updateSatellite(altitude) {
    if (!SATELLITE) return;
    var want = satOn ? altitude < SAT_OFF : altitude < SAT_ON;
    if (want === satOn) return;
    satOn = want;
    if (want) {
      globe
        .globeTileEngineMaxLevel(SATELLITE.maxLevel)
        .globeTileEngineUrl(function (x, y, level) {
          return SATELLITE.url.replace('{z}', level).replace('{x}', x).replace('{y}', y);
        });
    } else {
      globe.globeTileEngineUrl(null);
    }
    document.body.classList.toggle('satellite', want);
  }
  // También cuando la cámara se mueve sola (al acercarse a un lugar en Clima, Eventos o Servicios).
  if (SATELLITE) setInterval(function () { updateSatellite(globe.pointOfView().altitude); }, 500);

  // ---------- Planeta realista: luces de las ciudades, brillo del mar y nubes que giran despacio.
  // globe.gl trae su propio three.js adentro y no lo expone: las clases se toman de los objetos que ya armó
  // (textura, color, material y esfera del planeta), así todo usa la misma copia de three.js.
  var ASSETS = ${JSON.stringify(assets)};
  var clouds = null;
  var CLOUDS_MIN_ALTITUDE = 1.1; // de cerca se esconden: taparían la imagen satelital
  // Nubes reales: el mapa de nubes de los satélites de EUMETSAT que Live Cloud Maps (dominio público) arma cada
  // 3 horas. Si no carga, quedan las nubes fijas de app/public/textures.
  var LIVE_CLOUDS = 'https://clouds.matteason.co.uk/images/2048x1024/clouds.jpg';
  var CLOUDS_REFRESH_MS = 3 * 60 * 60 * 1000;
  function texture(url, Texture, colorSpace, done, failed) {
    var img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () {
      var t = new Texture(img);
      if (colorSpace) t.colorSpace = colorSpace;
      t.needsUpdate = true;
      done(t);
    };
    if (failed) img.onerror = failed;
    img.src = url;
  }
  function makeRealistic(tries) {
    if (!ASSETS) return;
    var mat = globe.globeMaterial();
    if (!mat || !mat.map || !mat.map.image) { if (tries < 40) setTimeout(function () { makeRealistic(tries + 1); }, 250); return; }
    var Texture = mat.map.constructor, Color = mat.emissive.constructor; // «color» viene vacío: three-globe usa solo la imagen
    document.body.classList.add('textures');
    texture(ASSETS + '/textures/water.jpg', Texture, null, function (t) {
      mat.specularMap = t;
      mat.specular = new Color('#4f86c6');
      mat.shininess = 20;
      mat.needsUpdate = true;
    });
    texture(ASSETS + '/textures/night.jpg', Texture, mat.map.colorSpace, function (t) {
      mat.emissiveMap = t;
      mat.emissive = new Color('#ffd28a');
      mat.emissiveIntensity = 0.6;
      mat.needsUpdate = true;
    });
    var mesh = null;
    globe.scene().traverse(function (o) { if (!mesh && o.material === mat) mesh = o; });
    if (!mesh || !mesh.geometry) return;
    function showClouds(t, live) {
      document.body.classList.toggle('live-clouds', live);
      if (clouds) {
        var old = clouds.material.alphaMap;
        clouds.material.alphaMap = t;
        clouds.material.needsUpdate = true;
        if (old) old.dispose();
        return;
      }
      var cloudMat = new mat.constructor({ color: new Color('#ffffff'), alphaMap: t, transparent: true, opacity: 0.3, depthWrite: false });
      var r = globe.getGlobeRadius() * 1.008;
      clouds = new mesh.constructor(new mesh.geometry.constructor(r, 64, 64), cloudMat);
      clouds.visible = globe.pointOfView().altitude > CLOUDS_MIN_ALTITUDE;
      // Mismo lugar y giro que el planeta: las nubes reales tienen que caer sobre su país (no giran solas).
      clouds.rotation.copy(mesh.rotation);
      (mesh.parent || globe.scene()).add(clouds);
    }
    function loadClouds() {
      texture(LIVE_CLOUDS + '?h=' + Math.floor(Date.now() / CLOUDS_REFRESH_MS), Texture, null, function (t) { showClouds(t, true); }, function () {
        if (!clouds) texture(ASSETS + '/textures/clouds.jpg', Texture, null, function (t) { showClouds(t, false); });
      });
    }
    loadClouds();
    setInterval(loadClouds, CLOUDS_REFRESH_MS);
  }
  makeRealistic(0);

  globe.onZoom(function (pov) {
    updateSatellite(pov.altitude);
    if (clouds) clouds.visible = pov.altitude > CLOUDS_MIN_ALTITUDE;
    var next = (pov.altitude < NEAR ? 'near ' : '') + (pov.altitude <= SEA_MAX_ALTITUDE[3] ? 'z3' : pov.altitude <= SEA_MAX_ALTITUDE[2] ? 'z2' : '');
    if (next !== zoomClasses) {
      zoomClasses = next;
      document.body.classList.toggle('near', pov.altitude < NEAR);
      document.body.classList.toggle('z2', next.indexOf('z2') >= 0);
      document.body.classList.toggle('z3', next.indexOf('z3') >= 0);
    }
    scheduleLayout();
  });

  // Espacio libre donde tiene que entrar el planeta (la app lo manda: el lienzo ocupa toda la pantalla
  // por detrás del contenido, pero el planeta arranca del tamaño del hueco que queda libre).
  var free = null;

  // Tamaño real del marco. En algunos navegadores (Safari del iPhone) window.innerWidth del iframe puede quedar con
  // el ancho inicial (300 px) y el lienzo quedaba más angosto que la pantalla, con el planeta corrido a la izquierda.
  function viewW() { return Math.max(1, document.documentElement.clientWidth || window.innerWidth); }
  function viewH() { return Math.max(1, document.documentElement.clientHeight || window.innerHeight); }

  // Distancia de la cámara para que el planeta ocupe casi todo el espacio libre.
  function fillAltitude() {
    var fov = (globe.camera().fov || 50) * Math.PI / 180;
    var halfHeight = Math.tan(fov / 2);
    var canvasHeight = viewH();
    // En el celular el tamaño viene aparte (sale del ancho, no del hueco libre).
    var w = free ? free.size || free.w : viewW();
    var h = free ? free.size || free.h : canvasHeight;
    // Radio en pantalla = tan(ángulo) / halfHeight * alto/2  →  se busca que sea el 47 % del lado más corto.
    var target = (0.94 * Math.min(w, h) / canvasHeight) * halfHeight;
    return Math.max(0.6, 1 / Math.sin(Math.atan(target)) - 1);
  }

  // Centro del planeta corrido dentro del lienzo (el lienzo queda fijo y del tamaño de la pantalla).
  // Se usa el corrimiento de la cámara: mover el planeta así es suave y no obliga a redimensionar nada.
  var offset = { x: 0, y: 0 };
  var offsetAnim = null;
  function applyOffset() {
    var w = viewW(), h = viewH(), cam = globe.camera();
    if (offset.x || offset.y) cam.setViewOffset(w, h, -offset.x, -offset.y, w, h);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function moveCenter(to, ms) {
    if (offsetAnim) cancelAnimationFrame(offsetAnim);
    offsetAnim = null;
    if (!ms) { offset = { x: to.x, y: to.y }; applyOffset(); return; }
    var from = { x: offset.x, y: offset.y }, start = performance.now();
    function step(now) {
      var t = Math.min(1, (now - start) / ms), e = ease(t);
      offset = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      applyOffset();
      if (t < 1) offsetAnim = requestAnimationFrame(step);
      else { offsetAnim = null; scheduleLayout(); }
    }
    offsetAnim = requestAnimationFrame(step);
  }

  // Vista de un lugar (Clima, Servicios): si cambia el tamaño o el hueco, se queda en ese lugar y a esa altura.
  var placeView = null;
  function fit(ms) {
    globe.width(viewW()).height(viewH());
    applyOffset();
    if (placeView) {
      globe.pointOfView(placeView, ms || 0);
    } else if (!interacted) {
      var pov = globe.pointOfView();
      globe.pointOfView({ lat: pov.lat, lng: pov.lng, altitude: fillAltitude() }, ms || 0);
    }
  }
  window.addEventListener('resize', function () { fit(0); });
  // Además del evento resize (que no siempre llega dentro de un iframe), se mira el tamaño del marco directamente.
  var lastSize = '';
  function refit() {
    var size = viewW() + 'x' + viewH();
    if (size === lastSize) return;
    lastSize = size;
    fit(0);
    send({ type: 'viewport', w: viewW(), h: viewH() });
  }
  if (window.ResizeObserver) new ResizeObserver(refit).observe(document.documentElement);
  window.addEventListener('load', refit);
  globe.pointOfView({ lat: 20, lng: -30, altitude: 2.3 });
  fit();

  // ---------- Pines sin superponerse
  // Se calcula en pantalla qué pines se pisan: de lejos se juntan en un grupo con el número; de cerca se apilan.
  var layoutKey = '';
  var layoutTimer = null;
  function scheduleLayout() {
    // Se espera a que la cámara deje de moverse (cada movimiento nuevo vuelve a esperar).
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(function () {
      layoutTimer = null;
      updateArcStroke(globe.pointOfView().altitude);
      layoutPins();
    }, 180);
  }

  function facingCamera(p, pov) {
    // Se ve si está antes del horizonte: desde la altura de la cámara se ve un casquete de ángulo acos(1 / (1 + altura)).
    var R = Math.PI / 180;
    var c = Math.sin(p.lat * R) * Math.sin(pov.lat * R) + Math.cos(p.lat * R) * Math.cos(pov.lat * R) * Math.cos((p.lng - pov.lng) * R);
    return c > 1 / (1 + pov.altitude);
  }

  function layoutPins() {
    // La cámara puede haberse movido sin que se haya dibujado todavía: se actualiza antes de proyectar.
    globe.camera().updateMatrixWorld();
    var pov = globe.pointOfView();
    var visible = points.filter(function (p) { return layers[p.kind]; });
    var groups = [];
    visible.forEach(function (p) {
      var s = facingCamera(p, pov) ? globe.getScreenCoords(p.lat, p.lng, 0.01) : null;
      var group = null;
      if (s) {
        for (var i = 0; i < groups.length; i++) {
          var g = groups[i];
          if (g.screen && Math.abs(g.screen.x - s.x) < OVERLAP && Math.abs(g.screen.y - s.y) < OVERLAP) { group = g; break; }
        }
      }
      if (group) group.members.push(p);
      else groups.push({ screen: s, members: [p] });
    });

    var items = [];
    SEAS.forEach(function (s, i) {
      items.push({ type: 'sea', id: 'sea:' + i, lat: s.lat, lng: s.lng, name: s.name, tier: s.tier });
    });
    var label = selectedCountry ? labelSpot(countryName(selectedCountry), groups, pov) : null;
    if (label) {
      items.push({ type: 'country', id: 'country:' + (isoOf(selectedCountry) || selectedCountry.properties.NAME) + ':' + label.index, lat: label.lat, lng: label.lng, name: countryName(selectedCountry) });
    }
    groups.forEach(function (g) {
      var first = g.members[0];
      if (g.members.length > 1 && pov.altitude > CLUSTER) {
        items.push({ type: 'cluster', id: 'c:' + first.id, lat: first.lat, lng: first.lng, members: g.members });
      } else {
        g.members.forEach(function (p, k) {
          // La pila se ancla en el primer punto del grupo.
          items.push({ type: 'pin', id: p.id + ':' + k, point: p, stack: k, size: g.members.length, lat: first.lat, lng: first.lng });
        });
      }
    });
    // Solo se redibuja si cambió el agrupamiento (redibujar en cada cuadro haría parpadear los pines).
    var key = items.map(function (d) { return d.id; }).join('|') + '#' + openPinId;
    if (key === layoutKey) return;
    layoutKey = key;
    globe.htmlElementsData(items);
  }

  // Lugar del nombre del país: el punto más central del país que se ve en el hueco libre y no pisa ningún pin.
  function labelSpot(name, groups, pov) {
    if (!labelSpots.length) return null;
    var w = Math.max(80, name.length * 13 + 36), h = 34; // tamaño aproximado de la etiqueta en pantalla
    var cx = viewW() / 2 + offset.x, cy = viewH() / 2 + offset.y;
    var fw = free ? free.w : viewW(), fh = free ? free.h : viewH();
    var area = { l: cx - fw / 2 + 10, r: cx + fw / 2 - 10, t: cy - fh / 2 + 10, b: cy + fh / 2 - 10 };
    // Cajas de los pines en pantalla (el pin sale hacia arriba; con nombre, también a la derecha).
    var names = document.body.classList.contains('near');
    var boxes = [];
    groups.forEach(function (g) {
      if (!g.screen) return;
      var stacked = g.members.length > 1 && pov.altitude <= CLUSTER;
      var height = 46 + (stacked ? (g.members.length - 1) * STACK : 0);
      boxes.push({ l: g.screen.x - 20, r: g.screen.x + (names || stacked ? 175 : 20), t: g.screen.y - height, b: g.screen.y + 4 });
    });
    var fallback = null;
    for (var i = 0; i < labelSpots.length; i++) {
      var p = labelSpots[i];
      if (!facingCamera({ lat: p[0], lng: p[1] }, pov)) continue;
      var s = globe.getScreenCoords(p[0], p[1], 0.01);
      var box = { l: s.x - w / 2, r: s.x + w / 2, t: s.y - h / 2, b: s.y + h / 2 };
      if (box.l < area.l || box.r > area.r || box.t < area.t || box.b > area.b) continue;
      if (fallback === null) fallback = i;
      var clear = boxes.every(function (o) { return box.r < o.l || box.l > o.r || box.b < o.t || box.t > o.b; });
      if (clear) return { index: i, lat: p[0], lng: p[1] };
    }
    return fallback === null ? null : { index: fallback, lat: labelSpots[fallback][0], lng: labelSpots[fallback][1] };
  }

  // Puntos dentro del país (su parte más grande), ordenados desde el centro hacia afuera.
  function spotsOf(f) {
    var g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates, best = null, bestArea = -1;
    polys.forEach(function (rings) {
      var minX = 180, maxX = -180, minY = 90, maxY = -90;
      rings[0].forEach(function (c) { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]); });
      var area = (maxX - minX) * (maxY - minY);
      if (area > bestArea) { bestArea = area; best = { rings: rings, minX: minX, maxX: maxX, minY: minY, maxY: maxY }; }
    });
    if (!best) return [];
    // Centro de masa del contorno (más representativo que el centro del rectángulo, ej. países en forma de L).
    var ring = best.rings[0], a = 0, x = 0, y = 0;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      a += cross; x += (ring[j][0] + ring[i][0]) * cross; y += (ring[j][1] + ring[i][1]) * cross;
    }
    var center = a ? [y / (3 * a), x / (3 * a)] : [(best.minY + best.maxY) / 2, (best.minX + best.maxX) / 2];
    var step = Math.max(0.25, Math.max(best.maxX - best.minX, best.maxY - best.minY) / 16);
    var spots = [];
    if (inPolygon(center[1], center[0], best.rings)) spots.push(center);
    for (var lat = best.minY + step / 2; lat < best.maxY; lat += step) {
      for (var lng = best.minX + step / 2; lng < best.maxX; lng += step) {
        if (inPolygon(lng, lat, best.rings)) spots.push([lat, lng]);
      }
    }
    var k = Math.cos(center[0] * Math.PI / 180);
    function d(p) { var dx = (p[1] - center[1]) * k, dy = p[0] - center[0]; return dx * dx + dy * dy; }
    spots.sort(function (p, q) { return d(p) - d(q); });
    return spots.slice(0, 120);
  }

  function drawPins() {
    layoutKey = '';
    layoutPins();
  }

  // Las líneas de viento son más finas al acercarse (si no, de cerca se ven como bandas anchas).
  var arcStroke = 0;
  function updateArcStroke(altitude) {
    if (field) return; // el clima de una zona tiene su propio grosor (según la grilla)
    var next = Math.max(0.05, Math.min(0.6, altitude * 0.26));
    if (Math.abs(next - arcStroke) / (arcStroke || 1) > 0.15) {
      arcStroke = next;
      globe.arcStroke(next);
    }
  }
  function refreshCountries() {
    globe.polygonsData(countries.slice());
  }

  // ---------- País que contiene un punto (polígonos GeoJSON, rayos)
  function inRing(lng, lat, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function inPolygon(lng, lat, rings) {
    if (!inRing(lng, lat, rings[0])) return false;
    for (var k = 1; k < rings.length; k++) if (inRing(lng, lat, rings[k])) return false; // agujeros
    return true;
  }
  function countryAt(lat, lng) {
    for (var i = 0; i < countries.length; i++) {
      var g = countries[i].geometry;
      var polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      for (var k = 0; k < polys.length; k++) if (inPolygon(lng, lat, polys[k])) return countries[i];
    }
    return null;
  }
  // Tamaño del país (el polígono más grande) para decidir cuánto acercar la cámara.
  function spanOf(f) {
    var g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates, best = 0;
    polys.forEach(function (rings) {
      var minX = 180, maxX = -180, minY = 90, maxY = -90;
      rings[0].forEach(function (c) { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]); });
      best = Math.max(best, maxX - minX, maxY - minY);
    });
    return best;
  }

  // ---------- Viento
  function windColor(knots, alpha) {
    var s = WIND_SCALE, i = 0;
    while (i < s.length - 1 && knots >= s[i + 1].knots) i++;
    var hex = s[i].color.replace('#', '');
    var r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }
  // Punto de destino desde (lat, lng) con rumbo y distancia en grados de arco.
  function destination(lat, lng, bearing, deg) {
    var R = Math.PI / 180, d = deg * R, b = bearing * R, p1 = lat * R, l1 = lng * R;
    var p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [p2 / R, ((l2 / R + 540) % 360) - 180];
  }
  var windCells = null;
  var field = null;
  function drawArcs() {
    if (field) drawField(field);
    else {
      arcStroke = 0;
      updateArcStroke(globe.pointOfView().altitude);
      drawWind(windCells);
    }
  }

  function scaleColor(scale, value, alpha) {
    var i = 0;
    while (i < scale.length - 1 && value >= scale[i + 1].value) i++;
    var hex = scale[i].color.replace('#', '');
    var r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  // Clima marino de una zona: líneas cortas en la dirección del viento, las olas o la corriente, del color de su fuerza.
  // Viento y olas vienen "de" una dirección (la línea va al revés); la corriente va "hacia" su dirección.
  function drawField(f) {
    document.body.classList.add('wind');
    // Líneas finas, en proporción a la distancia entre puntos (si no, de cerca se ven como manchas).
    arcStroke = f.step * 0.07;
    globe.arcStroke(arcStroke);
    var scale = FIELD_SCALES[f.kind] || FIELD_SCALES.wind;
    var top = scale[scale.length - 1].value || 1;
    var flip = f.kind !== 'currents';
    var d = f.step / 4;
    var arcs = [];
    f.cells.forEach(function (c) {
      if (c.value == null || c.direction == null) return;
      [[0, 0], [d, d], [-d, d], [d, -d], [-d, -d]].forEach(function (o, n) {
        var lat = c.lat + o[0], lng = c.lng + o[1];
        var length = f.step * (0.35 + 0.65 * Math.min(1, c.value / top));
        var end = destination(lat, lng, flip ? (c.direction + 180) % 360 : c.direction, length);
        arcs.push({ lat: lat, lng: lng, endLat: end[0], endLng: end[1],
          colors: [scaleColor(scale, c.value, 0.05), scaleColor(scale, c.value, 0.95)], gap: ((n * 0.37 + c.lng * 1.7) % 1 + 1) % 1 });
      });
    });
    globe.arcsData(arcs);
  }

  function drawWind(cells) {
    document.body.classList.toggle('wind', !!cells);
    if (!cells) { globe.arcsData([]); return; }
    var arcs = [];
    cells.forEach(function (c) {
      if (c.speed == null || c.direction == null) return;
      // Varias líneas por celda, un poco corridas, para que se vea como un campo de viento.
      [[0, 0], [5, 5], [-5, 5], [5, -5], [-5, -5]].forEach(function (o, n) {
        var lat = c.lat + o[0], lng = c.lng + o[1];
        if (lat > 80 || lat < -75) return;
        var end = destination(lat, lng, (c.direction + 180) % 360, Math.min(2 + c.speed * 0.3, 10));
        arcs.push({ lat: lat, lng: lng, endLat: end[0], endLng: end[1],
          colors: [windColor(c.speed, 0.05), windColor(c.speed, 0.95)], gap: ((n * 0.37 + c.lng / 97) % 1 + 1) % 1 });
      });
    });
    globe.arcsData(arcs);
  }

  // ---------- Mensajes de la app
  function select(msg) {
    interacted = true;
    controls.autoRotate = false;
    openPinId = msg.pointId || null;
    selectedCountry = countryAt(msg.lat, msg.lng) ||
      (msg.iso ? countries.filter(function (f) { return isoOf(f) === msg.iso; })[0] || null : null);
    labelSpots = selectedCountry ? spotsOf(selectedCountry) : [];
    selectedCenter = labelSpots[0] || null;
    refreshCountries();
    drawPins();
    globe.ringsData([{ lat: msg.lat, lng: msg.lng }]);
    // Pin: se acerca mucho y abre su resumen. País: la cámara va al centro del país, con todo el país a la vista.
    // Con zoom (un lugar buscado o mi ubicación): se acerca a ese punto exacto.
    var altitude = msg.zoom ? msg.zoom : msg.pointId ? 0.4 : selectedCountry ? Math.max(0.35, Math.min(1.4, spanOf(selectedCountry) / 40)) : 0.9;
    var target = !msg.pointId && !msg.zoom && selectedCenter ? { lat: selectedCenter[0], lng: selectedCenter[1] } : { lat: msg.lat, lng: msg.lng };
    globe.pointOfView({ lat: target.lat, lng: target.lng, altitude: altitude }, 1000);
    var place = selectedCountry ? countryName(selectedCountry) : seaAt(msg.lat, msg.lng);
    send({ type: 'country', name: place, iso: selectedCountry ? isoOf(selectedCountry) : null });
  }

  function receive(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'points') {
      points = msg.points || [];
      layers = msg.layers || layers;
      drawPins();
    } else if (msg.type === 'select') {
      select(msg);
    } else if (msg.type === 'clear') {
      openPinId = null;
      selectedCountry = null;
      selectedCenter = null;
      labelSpots = [];
      globe.ringsData([]);
      refreshCountries();
      drawPins();
    } else if (msg.type === 'wind') {
      windCells = msg.cells;
      drawArcs();
    } else if (msg.type === 'field') {
      field = msg.cells ? { cells: msg.cells, kind: msg.kind, step: msg.step || 0.4 } : null;
      drawArcs();
    } else if (msg.type === 'frame') {
      // La primera vez sin animación; después (se ocultan o vuelven las tarjetas) el planeta se desliza.
      var first = !free;
      free = { w: msg.w, h: msg.h, size: msg.size || 0 };
      moveCenter({ x: msg.dx || 0, y: msg.dy || 0 }, first ? 0 : TRANSITION_MS);
      fit(first ? 0 : TRANSITION_MS);
    } else if (msg.type === 'home') {
      // Centrar en la ubicación aproximada de la persona, si todavía no movió el planeta.
      // La primera vez sin animación (el planeta aparece ya centrado); si después cambia (ej. llega el país de la cuenta), con animación.
      // Si se abrió directo en otra sección (de fondo o en un lugar), no se mueve: se guarda para cuando vuelva a Explorar.
      if (savedView) {
        if (!savedView.interacted) savedView.pov = { lat: msg.lat, lng: msg.lng, altitude: fillAltitude() };
      } else if (!interacted) globe.pointOfView({ lat: msg.lat, lng: msg.lng, altitude: fillAltitude() }, homeSet ? 1200 : 0);
      homeSet = true;
    } else if (msg.type === 'view') {
      // Explorar: vuelve exactamente a la vista que se dejó (lugar y altura), aunque después se haya movido.
      // De fondo (otras secciones): se guarda esa vista, se ajusta al tamaño de fondo y gira solo.
      // En un lugar (Clima marino): se guarda esa vista, se acerca al lugar y se queda quieto.
      if (msg.mode === 'explore') {
        controls.autoRotate = false;
        placeView = null;
        if (savedView) {
          var back = savedView;
          savedView = null;
          interacted = back.interacted;
          globe.pointOfView({ lat: back.pov.lat, lng: back.pov.lng, altitude: back.interacted ? back.pov.altitude : fillAltitude() }, TRANSITION_MS);
        }
      } else {
        if (!savedView) savedView = { pov: globe.pointOfView(), interacted: interacted };
        if (msg.mode === 'place' && msg.lat != null) {
          controls.autoRotate = false;
          placeView = { lat: msg.lat, lng: msg.lng, altitude: msg.altitude || 0.3 };
          globe.pointOfView(placeView, TRANSITION_MS);
          // Recién cargado el planeta, a veces esa primera animación no corre: si no llegó, se va de nuevo.
          var wanted = placeView;
          setTimeout(function () {
            if (placeView !== wanted) return;
            var now = globe.pointOfView();
            if (Math.abs(now.altitude - wanted.altitude) > 0.01) globe.pointOfView(wanted, 600);
          }, TRANSITION_MS + 200);
        } else {
          placeView = null;
          controls.autoRotate = true;
          controls.autoRotateSpeed = 0.35;
          var p = globe.pointOfView();
          globe.pointOfView({ lat: p.lat, lng: p.lng, altitude: fillAltitude() }, TRANSITION_MS);
        }
      }
    } else if (msg.type === 'zoom') {
      interacted = true;
      controls.autoRotate = false;
      var pov = globe.pointOfView();
      globe.pointOfView({ lat: pov.lat, lng: pov.lng, altitude: Math.max(0.12, Math.min(5, pov.altitude * msg.factor)) }, 0);
    } else if (msg.type === 'reset') {
      // Logo de MSAIL: vuelve a la vista inicial (como al abrir la home) y se vuelve a ajustar solo al tamaño.
      interacted = false;
      globe.pointOfView({ lat: msg.lat, lng: msg.lng, altitude: fillAltitude() }, TRANSITION_MS);
    } else if (msg.type === 'pointer') {
      replayPointer(msg);
    } else if (msg.type === 'fly') {
      // Botón Explorar: vuela hacia la zona de la persona, más cerca, para ver lo que hay alrededor.
      interacted = true;
      controls.autoRotate = false;
      globe.pointOfView({ lat: msg.lat, lng: msg.lng, altitude: msg.altitude }, TRANSITION_MS);
    }
  }

  // Gestos reenviados por la página de afuera (en la vista de celular del navegador de la compu, el mouse imita un
  // dedo y el arrastre no siempre entra al planeta): se reproducen acá sobre lo que haya en ese punto, como si
  // hubieran llegado directo. Si al soltar casi no se movió, también es un toque (para los pines y el planeta).
  var replay = null;
  function replayPointer(m) {
    if (m.phase === 'down') {
      var hit = document.elementFromPoint(m.x, m.y);
      if (!hit) return;
      replay = { target: hit, x0: m.x, y0: m.y };
    }
    if (!replay) return;
    var type = m.phase === 'down' ? 'pointerdown' : m.phase === 'move' ? 'pointermove' : 'pointerup';
    var init = { pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: m.x, clientY: m.y, bubbles: true, cancelable: true, button: 0, buttons: m.phase === 'up' ? 0 : 1 };
    replay.target.dispatchEvent(new PointerEvent(type, init));
    if (m.phase === 'up') {
      if (Math.abs(m.x - replay.x0) < 6 && Math.abs(m.y - replay.y0) < 6) replay.target.dispatchEvent(new MouseEvent('click', init));
      replay = null;
    }
  }

  window.msail = { receive: receive };
  window.addEventListener('message', function (e) {
    var data = e.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (err) { return; } }
    if (data && data.target === 'msail-globe') receive(data.msg);
  });

  fetch('${THREE_GLOBE}/country-polygons/ne_110m_admin_0_countries.geojson')
    .then(function (r) { return r.json(); })
    .then(function (geo) {
      countries = geo.features.filter(function (f) { return f.properties.ISO_A2 !== 'AQ'; });
      refreshCountries();
    })
    .catch(function () { /* sin países se puede usar igual */ });

  globe.onGlobeReady(function () {
    document.getElementById('loading').style.display = 'none';
    send({ type: 'ready' });
  });
})();
</script>
</body>
</html>`;
}
