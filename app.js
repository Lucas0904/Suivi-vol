'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const demo = new URLSearchParams(location.search).has('demo');
const RELAY = 'https://suivi-vols-relais.prepa-vfr-lucas.workers.dev';

const map = L.map('map', {maxZoom:18, zoomControl:false, worldCopyJump:true}).setView([48.99, 1.94], 8);
const esri = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const E = 'Fond © Esri et ses fournisseurs';
const STYLES = {
  clair: {nom:'Clair', vector:true, light:true, attr:'© OpenStreetMap · OpenMapTiles · OpenFreeMap'},
  epure: {nom:'Épuré', light:true, layers:['Canvas/World_Light_Gray_Base','Canvas/World_Light_Gray_Reference'], attr:E, max:16},
  nuit: {nom:'Nuit', layers:['Canvas/World_Dark_Gray_Base','Canvas/World_Dark_Gray_Reference'], attr:E, max:16},
  satellite: {nom:'Satellite', layers:['World_Imagery','Reference/World_Boundaries_and_Places'], attr:E},
  relief: {nom:'Relief', light:true, layers:['World_Topo_Map'], attr:E}
};
let tiles;
function setStyle(id) {
  if (!STYLES[id]) id = 'clair';
  const s = STYLES[id];
  if (tiles) tiles.remove();
  const attr = `${s.attr} · ADSB.lol (ODbL)`;
  const raster = names => L.layerGroup(names.map(n => L.tileLayer(`${esri}/${n}/MapServer/tile/{z}/{y}/{x}`, {maxZoom:18, maxNativeZoom:s.max || 18, attribution:attr})));
  if (s.vector) {
    try { tiles = L.maplibreGL({style:PLAN_STYLE, attribution:attr}).addTo(map); }
    catch (e) { console.warn(e); tiles = raster(['World_Street_Map']).addTo(map); } // appareil sans WebGL
  } else tiles = raster(s.layers).addTo(map);
  document.body.classList.toggle('light', !!s.light);
  for (const b of $('styles').children) b.setAttribute('aria-pressed', b.dataset.id === id);
  store.set('carte', id);
}
for (const [id,s] of Object.entries(STYLES)) {
  const b = document.createElement('button');
  b.textContent = s.nom; b.dataset.id = id;
  b.onclick = () => { setStyle(id); $('styles').hidden = true; };
  $('styles').append(b);
}
setStyle(new URLSearchParams(location.search).get('carte') || store.get('carte'));
$('cb').onclick = () => { $('styles').hidden = !$('styles').hidden; $('filters').hidden = true; };

let planes = [], selected = null, busy = false, last = 0;
const markers = new Map();
const EMG = ['7500','7600','7700'];

// Sources essayées dans l'ordre : relais perso, puis airplanes.live en direct.
function sources(lat, lon, r) {
  const list = [], relay = (store.get('relay') || RELAY).replace(/\/+$/, '');
  if (relay) list.push({name:'relais', url:`${relay}/v2/point/${lat}/${lon}/${r}`});
  list.push({name:'airplanes.live', url:`https://api.airplanes.live/v2/point/${lat}/${lon}/${r}`});
  return list;
}

function fake() {
  const t = Date.now()/1000;
  return [['AFR123','F-HZUA','A223','A220-300',34000,440,80],['DEMO7700','F-XXXX','B738','Boeing 737-800',12000,300,220,'7700'],['FGSRK','F-GSRK','DR40','Robin DR400',2000,110,300],['DEMOSOL','F-YYYY','A320','Airbus A320','ground',8,10]]
    .map(([flight,r,type,desc,alt,gs,track,squawk='7000'],i) => ({hex:'demo'+i, flight, r, t:type, desc, alt_baro:alt, gs, track, squawk,
      lat:48.99 + Math.sin(t/60+i*2)*0.4, lon:1.94 + Math.cos(t/60+i*2)*0.7}));
}

async function load() {
  if (busy || document.hidden) return;
  busy = true;
  const c = map.getCenter().wrap(), ne = map.getBounds().getNorthEast();
  const radius = Math.min(250, Math.max(5, Math.ceil(map.distance(map.getCenter(), ne)/1852)));
  try {
    if (demo) { planes = fake(); last = Date.now(); render('Démonstration : avions fictifs'); return; }
    for (const s of sources(c.lat.toFixed(4), c.lng.toFixed(4), radius)) {
      try {
        const res = await fetch(s.url, {signal: AbortSignal.timeout(8000)});
        if (!res.ok) throw new Error(res.status);
        const data = await res.json();
        planes = (data.ac || data.aircraft || []).filter(a => Number.isFinite(a.lat) && Number.isFinite(a.lon));
        last = Date.now(); render(`Source : ${s.name}`); return;
      } catch (e) { console.warn(s.name, e); }
    }
    if (Date.now() - last > 30000) planes = [];
    render('Aucune source ne répond. Ajoute un relais dans Filtres.');
  } finally { busy = false; }
}

function visible(a) {
  const q = $('q').value.trim().toUpperCase().replace(/[\s-]/g,'');
  const ground = a.alt_baro === 'ground', alt = ground ? 0 : (a.alt_baro ?? a.alt_geom);
  if (ground && !$('ground').checked) return false;
  if ($('emg').checked && !EMG.includes(a.squawk)) return false;
  if ($('amin').value && !(alt >= +$('amin').value)) return false;
  if ($('amax').value && !(alt <= +$('amax').value)) return false;
  return !q || [a.flight, a.r, a.t, a.desc, a.hex].some(v => v && String(v).toUpperCase().replace(/[\s-]/g,'').includes(q));
}

function icon(a) {
  const cls = `plane${a.hex===selected?' sel':''}${EMG.includes(a.squawk)?' emg':''}`;
  return L.divIcon({className:'', iconSize:[28,28], html:`<div class="${cls}" style="transform:rotate(${(+a.track||0)-90}deg)">✈&#xFE0E;</div>`});
}

function render(msg) {
  const shown = planes.filter(visible), keep = new Set();
  for (const a of shown) {
    keep.add(a.hex);
    let m = markers.get(a.hex);
    if (!m) {
      m = L.marker([a.lat,a.lon], {icon:icon(a)}).addTo(map).on('click', () => { selected = a.hex; render(); });
      markers.set(a.hex, m);
    } else m.setLatLng([a.lat,a.lon]).setIcon(icon(a));
  }
  for (const [hex,m] of markers) if (!keep.has(hex)) { m.remove(); markers.delete(hex); }
  if (msg) render.msg = msg;
  $('status').textContent = `${shown.length} avion(s) · ${render.msg || ''}`;
  card();
}

function card() {
  const a = planes.find(p => p.hex === selected);
  $('card').hidden = !a;
  if (!a) return;
  const n = (v,u) => Number.isFinite(v) ? `${Math.round(v).toLocaleString('fr-FR')} ${u}` : null;
  const rows = [['Immatriculation',a.r],['Type',a.desc||a.t],['Altitude',a.alt_baro==='ground'?'au sol':n(a.alt_baro,'ft')],
    ['Vitesse sol',n(a.gs,'kt')],['Route suivie',n(a.track,'°')],['Vario',n(a.baro_rate,'ft/min')],['Transpondeur',a.squawk],['Code OACI 24 bits',a.hex]];
  $('info').innerHTML = `<b>${esc((a.flight||a.r||a.hex).trim())}</b><dl>${rows.filter(r=>r[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}

$('fb').onclick = () => { $('filters').hidden = !$('filters').hidden; $('styles').hidden = true; };
$('close').onclick = () => { selected = null; render(); };
for (const id of ['q','amin','amax','ground','emg']) $(id).addEventListener('input', () => render());
$('relay').value = store.get('relay') || '';
$('relay').onchange = () => { store.set('relay', $('relay').value.trim()); load(); };
map.on('moveend', load);
document.addEventListener('visibilitychange', load);
setInterval(load, demo ? 1000 : 10000);
load();
