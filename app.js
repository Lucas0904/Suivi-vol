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
  terrain: {nom:'Terrain', light:true, url:'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', attr:'© OpenStreetMap · SRTM · OpenTopoMap (CC-BY-SA)', max:17}
};
let tiles;
function setStyle(id) {
  if (!STYLES[id]) id = 'terrain';
  const s = STYLES[id];
  if (tiles) tiles.remove();
  const attr = `${s.attr} · ADSB.lol (ODbL)`;
  const raster = names => L.layerGroup(names.map(n => L.tileLayer(`${esri}/${n}/MapServer/tile/{z}/{y}/{x}`, {maxZoom:18, maxNativeZoom:s.max || 18, attribution:attr})));
  if (s.url) tiles = L.tileLayer(s.url, {className:'doux', maxZoom:18, maxNativeZoom:s.max, attribution:attr}).addTo(map);
  else if (s.vector) {
    try { tiles = L.maplibreGL({style:PLAN_STYLE, attribution:attr}).addTo(map); }
    catch (e) { console.warn(e); s.attr = E; s.layers = ['World_Street_Map']; s.vector = false; setStyle(id); return; } // appareil sans WebGL
  } else tiles = raster(s.layers).addTo(map);
  document.body.classList.toggle('light', !!s.light);
  for (const b of $('styles').children) b.setAttribute('aria-pressed', b.dataset.id === id);
  store.set('fond', id);
}
for (const [id,s] of Object.entries(STYLES)) {
  const b = document.createElement('button');
  b.textContent = s.nom; b.dataset.id = id;
  b.onclick = () => { setStyle(id); $('styles').hidden = true; };
  $('styles').append(b);
}
setStyle(new URLSearchParams(location.search).get('carte') || store.get('fond'));
$('cb').onclick = () => { $('styles').hidden = !$('styles').hidden; $('filters').hidden = true; };

let planes = [], selected = null, busy = false;
const markers = new Map();
const EMG = ['7500','7600','7700'];

// Sources essayées dans l'ordre : relais perso, puis airplanes.live en direct.
function sources(lat, lon, r) {
  const list = [], relay = (store.get('relay') || RELAY).replace(/\/+$/, '');
  if (relay) list.push({name:'relais', url:`${relay}/v2/point/${lat}/${lon}/${r}`});
  return list;
}

function fake() {
  const t = Date.now()/1000;
  return [['AFR123','F-HZUA','A223','A220-300',34000,440,80],['DEMO7700','F-XXXX','B738','Boeing 737-800',12000,300,220,'7700'],['FGSRK','F-GSRK','DR40','Robin DR400',2000,110,300],['DEMOSOL','F-YYYY','A320','Airbus A320','ground',8,10]]
    .map(([flight,r,type,desc,alt,gs,track,squawk='7000'],i) => ({hex:'demo'+i, flight, r, t:type, desc, alt_baro:alt, gs, track, squawk,
      lat:48.99 + Math.sin(t/60+i*2)*0.4, lon:1.94 + Math.cos(t/60+i*2)*0.7}));
}

// Chaque requête couvre au plus 250 NM : on pave l'écran de cercles, du centre vers les bords.
const seen = new Map(), trails = new Map(), MAX_TILES = 30;
let cursor = 0, lastKey = '', truncated = false;
function zones() {
  const b = map.getBounds(), c = map.getCenter(), list = [];
  const south = Math.max(-72, b.getSouth()), north = Math.min(75, b.getNorth());
  const west = Math.max(b.getWest(), c.lng - 180), east = Math.min(b.getEast(), c.lng + 180);
  if (map.distance(c, b.getNorthEast())/1852 <= 250)
    return [[c.lat, c.lng, Math.max(25, Math.ceil(map.distance(c, b.getNorthEast())/1852))]];
  const dLat = 5.8;
  for (let la = Math.floor(south/dLat)*dLat + dLat/2; la - dLat/2 < north; la += dLat) {
    const dLon = dLat / Math.cos(la*Math.PI/180);
    for (let lo = Math.floor(west/dLon)*dLon + dLon/2; lo - dLon/2 < east; lo += dLon) list.push([la, lo, 250]);
  }
  list.sort((p,q) => map.distance(c,[p[0],p[1]]) - map.distance(c,[q[0],q[1]]));
  return list;
}

async function fetchZone([lat, lon, r]) {
  for (const s of sources(lat.toFixed(3), L.latLng(lat,lon).wrap().lng.toFixed(3), r)) {
    try {
      const res = await fetch(s.url, {signal: AbortSignal.timeout(8000)});
      if (!res.ok) throw new Error(res.status);
      const data = await res.json(), now = Date.now();
      for (const a of data.ac || data.aircraft || []) {
        if (!Number.isFinite(a.lat) || !Number.isFinite(a.lon)) continue;
        seen.set(a.hex, {a, t:now});
        const t = trails.get(a.hex) || [];
        const p = t[t.length-1];
        if (!p || p[0] !== a.lat || p[1] !== a.lon) t.push([a.lat, a.lon]);
        if (t.length > 400) t.shift();
        trails.set(a.hex, t);
      }
      return s.name;
    } catch (e) { console.warn(s.name, e); }
  }
  return null;
}

async function load() {
  if (busy || document.hidden) return;
  busy = true;
  try {
    if (demo) { planes = fake(); render('Démonstration : avions fictifs'); return; }
    const all = zones(), list = all.slice(0, MAX_TILES);
    truncated = all.length > MAX_TILES;
    const key = JSON.stringify(list.slice(0,4));
    if (key !== lastKey) { lastKey = key; cursor = 0; }
    const batch = [];
    for (let i = 0; i < Math.min(4, list.length); i++) batch.push(list[(cursor + i) % list.length]);
    cursor = (cursor + batch.length) % list.length;
    const names = await Promise.all(batch.map(fetchZone)), now = Date.now();
    for (const [hex, v] of seen) if (now - v.t > 120000) { seen.delete(hex); if (hex !== selected) trails.delete(hex); }
    planes = [...seen.values()].map(v => v.a);
    const ok = names.find(Boolean);
    render(!ok ? 'Aucune source ne répond.' : truncated ? 'Zoome pour voir tous les avions' : `Source : ${ok}`);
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
  const [base, path] = FORMES[forme(a)], z = map.getZoom();
  const px = Math.round(base * (z < 6 ? .6 : 1));
  const nom = (a.flight || a.r || '').trim();
  const lbl = nom && $('labels').checked && (z >= 8 || a.hex === selected) ? `<span class="lbl">${esc(nom)}</span>` : '';
  return L.divIcon({className:'', iconSize:[px,px], html:`<div class="${cls}" style="width:${px}px;height:${px}px;transform:rotate(${+a.track||0}deg)"><svg viewBox="0 0 32 32">${path}</svg></div>${lbl}`});
}

function render(msg) {
  const area = map.getBounds().pad(.2), shown = planes.filter(a => (area.contains([a.lat,a.lon]) || a.hex === selected) && visible(a)), keep = new Set();
  for (const a of shown) {
    keep.add(a.hex);
    let m = markers.get(a.hex);
    if (!m) {
      m = L.marker([a.lat,a.lon], {icon:icon(a)}).addTo(map).on('click', () => select(a.hex));
      markers.set(a.hex, m);
    } else m.setLatLng([a.lat,a.lon]).setIcon(icon(a));
  }
  for (const [hex,m] of markers) if (!keep.has(hex)) { m.remove(); markers.delete(hex); }
  if (msg) render.msg = msg;
  $('status').textContent = `${shown.length} avion(s) · ${render.msg || ''}`;
  card();
}

const extras = new Map(); // photo et trajet, demandés une seule fois par avion
let follow = false, cardHex = null;
const trace = L.layerGroup().addTo(map);

// Arc de grand cercle entre deux points [lat, lon].
function arc(p, q, n = 60) {
  const R = Math.PI / 180, v = ([la, lo]) => [Math.cos(la*R)*Math.cos(lo*R), Math.cos(la*R)*Math.sin(lo*R), Math.sin(la*R)];
  const a = v(p), b = v(q), w = Math.acos(Math.min(1, a[0]*b[0] + a[1]*b[1] + a[2]*b[2])), out = [];
  if (!w) return [p, q];
  let prev = p[1];
  for (let i = 0; i <= n; i++) {
    const k = Math.sin((1-i/n)*w)/Math.sin(w), l = Math.sin(i/n*w)/Math.sin(w), [x,y,z] = a.map((c,j) => k*c + l*b[j]);
    let lon = Math.atan2(y, x)/R;
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    prev = lon;
    out.push([Math.atan2(z, Math.hypot(x,y))/R, lon]);
  }
  return out;
}

// Pointillés : liaison directe avec le départ et l'arrivée ; trait plein : positions reçues.
function dessine(a, o, d) {
  trace.clearLayers();
  const complet = traces.get(a.hex);
  const vu = complet?.points ? [...complet.points, ...(trails.get(a.hex) || []).slice(complet.n)] : trails.get(a.hex) || [], ici = [a.lat, a.lon];
  const apt = p => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude) ? [p.latitude, p.longitude] : null;
  const dep = apt(o), arr = apt(d);
  const plausible = dep && arr && map.distance(dep, ici) + map.distance(ici, arr) < 1.3 * map.distance(dep, arr) + 200000;
  if (plausible) {
    if (!complet?.points) L.polyline(arc(dep, vu[0] || ici), {color:'#007aff', weight:3, dashArray:'8 8'}).addTo(trace);
    L.polyline(arc(ici, arr), {color:'#8e8e93', weight:2, dashArray:'3 8'}).addTo(trace);
    for (const p of [dep, arr]) L.circleMarker(p, {radius:6, color:'#fff', weight:2, fillColor:'#1d3f8f', fillOpacity:1}).addTo(trace);
  }
  if (vu.length > 1) L.polyline(vu, {color:'#007aff', weight:3}).addTo(trace);
  return plausible;
}
const favs = new Set(JSON.parse(store.get('favoris') || '[]'));

async function getJSON(url) {
  try { const r = await fetch(url, {signal: AbortSignal.timeout(8000)}); return r.ok ? await r.json() : null; } catch { return null; }
}
async function enrich(a) {
  if (demo || extras.has(a.hex)) return;
  const x = {}; extras.set(a.hex, x);
  const cs = (a.flight || '').trim();
  getJSON(`https://api.planespotters.net/pub/photos/hex/${encodeURIComponent(a.hex)}`).then(d => { x.photo = d?.photos?.[0]; card(); });
  if (cs) getJSON(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`).then(d => { x.route = d?.response?.flightroute; card(); });
}

// Trace depuis le décollage, demandée au relais quand on ouvre un avion.
const traces = new Map();
async function chargeTrace(hex) {
  if (demo || Date.now() - (traces.get(hex)?.t || 0) < 60000) return;
  const x = {t:Date.now(), n:Math.max(0, (trails.get(hex)?.length || 0) - 1), points:traces.get(hex)?.points};
  traces.set(hex, x);
  const d = await getJSON(`${(store.get('relay') || RELAY).replace(/\/+$/, '')}/trace/${hex}`);
  if (d?.points?.length > 1) { x.points = d.points; card(); }
}

function select(hex) {
  selected = hex; follow = false;
  render();
  const a = planes.find(p => p.hex === hex);
  if (a) { enrich(a); chargeTrace(a.hex); }
}

function card() {
  const a = planes.find(p => p.hex === selected);
  $('card').hidden = !a;
  if (!a) { cardHex = null; trace.clearLayers(); return; }
  if (follow) map.panTo([a.lat,a.lon]);
  const n = (v,u) => Number.isFinite(v) ? `${Math.round(v).toLocaleString('fr-FR')} ${u}` : null;
  const x = extras.get(a.hex) || {}, o = x.route?.origin, d = x.route?.destination;
  const liaison = dessine(a, o, d);
  const apt = p => `<b>${esc(p.iata_code || p.icao_code || '?')}</b><small>${esc(p.municipality || p.name || '')}</small>`;
  const src = x.photo?.thumbnail_large?.src, link = x.photo?.link;
  const photo = src?.startsWith('https://') && link?.startsWith('https://')
    ? `<a href="${esc(link)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Photo de l’avion"></a><small>© ${esc(x.photo.photographer)} · Planespotters.net</small>` : '';
  const rows = [['Immatriculation',a.r],['Type',a.desc||a.t],['Compagnie',x.route?.airline?.name],['Altitude',a.alt_baro==='ground'?'au sol':n(a.alt_baro,'ft')],
    ['Vitesse sol',n(a.gs,'kt')],['Route suivie',n(a.track,'°')],['Vario',n(a.baro_rate,'ft/min')],['Transpondeur',a.squawk],['Code OACI 24 bits',a.hex]];
  $('info').innerHTML = `<b>${esc((a.flight||a.r||a.hex).trim())}</b>${o && d ? `<div class="route">${apt(o)}<span>→</span>${apt(d)}</div><small>Trajet habituel de ce numéro de vol, à vérifier</small>` : ''}${traces.get(a.hex)?.points ? '<small>Trace depuis le décollage : FlyItalyADSB (CC BY-SA 4.0)</small>' : liaison ? '<small>Pointillés : ligne directe depuis le départ, pas le chemin réellement suivi</small>' : ''}${photo}<dl>${rows.filter(r=>r[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  $('follow').textContent = follow ? 'Ne plus suivre' : 'Suivre';
  $('fav').textContent = favs.has(a.hex) ? '★ Favori' : '☆ Favori';
}
$('follow').onclick = () => { follow = !follow; card(); };
$('fav').onclick = () => { favs.has(selected) ? favs.delete(selected) : favs.add(selected); store.set('favoris', JSON.stringify([...favs])); card(); };
$('share').onclick = async () => {
  const a = seen.get(selected)?.a;
  const c = a ? `&c=${a.lat.toFixed(3)},${a.lon.toFixed(3)},8` : '';
  const url = `${location.origin}${location.pathname}?hex=${selected}${c}`;
  try { navigator.share ? await navigator.share({url}) : await navigator.clipboard.writeText(url); } catch {}
};

// Mise à jour automatique : recharge si le site publié a changé de version.
const version = document.querySelector('script[src^="app.js"]').getAttribute('src');
async function checkUpdate() {
  try {
    const html = await (await fetch(location.pathname, {cache:'no-store'})).text();
    const next = html.match(/app\.js\?v=\d+/)?.[0];
    if (next && next !== version && Date.now() - +(store.get('maj') || 0) > 120000) { store.set('maj', Date.now()); location.reload(); }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
setInterval(checkUpdate, 300000);
checkUpdate();

$('fb').onclick = () => { $('filters').hidden = !$('filters').hidden; $('styles').hidden = true; };
$('close').onclick = () => { selected = null; follow = false; render(); };
for (const id of ['q','amin','amax','ground','emg','labels']) $(id).addEventListener('input', () => render());
$('relay').value = store.get('relay') || '';
$('relay').onchange = () => { store.set('relay', $('relay').value.trim()); load(); };
map.on('moveend', () => { render(); load(); });
map.on('dragstart', () => { follow = false; });
// ma position, avion le plus proche, favoris
let moi, moiPoint;
const favNoms = JSON.parse(store.get('favnoms') || '{}');
const dire = msg => { $('status').textContent = msg; };
function position() {
  return new Promise((ok, non) => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(p => {
        moi = L.latLng(p.coords.latitude, p.coords.longitude);
        if (moiPoint) moiPoint.setLatLng(moi);
        else moiPoint = L.circleMarker(moi, {radius:8, color:'#fff', weight:3, fillColor:'#007aff', fillOpacity:1}).addTo(map);
        ok(moi);
      }, non, {enableHighAccuracy:true, timeout:10000})
    : non());
}
const refus = () => dire('Position indisponible : autorise la localisation');
$('me').onclick = () => position().then(p => map.setView(p, 9)).catch(refus);
$('above').onclick = () => {
  dire('Recherche autour de toi…');
  position().then(p => {
    map.setView(p, 9);
    setTimeout(() => {
      let best, d = Infinity;
      for (const {a} of seen.values()) {
        if (a.alt_baro === 'ground') continue;
        const x = map.distance(p, [a.lat, a.lon]);
        if (x < d) { best = a; d = x; }
      }
      if (!best) return dire('Aucun avion en vol trouvé près de toi');
      select(best.hex);
      dire(`Le plus proche : ${(best.flight || best.r || best.hex).trim()} à ${Math.round(d / 1000)} km`);
    }, 3500);
  }).catch(refus);
};
function favoris() {
  const box = $('favlist');
  box.textContent = favs.size ? '' : 'Aucun favori. Touche un avion, puis « ☆ Favori ».';
  for (const hex of favs) {
    const a = seen.get(hex)?.a, b = document.createElement('button');
    if (a) { favNoms[hex] = (a.flight || a.r || hex).trim(); store.set('favnoms', JSON.stringify(favNoms)); }
    b.textContent = `${favNoms[hex] || hex} · ${a ? 'visible' : 'pas visible ici'}`;
    b.disabled = !a;
    b.onclick = () => { box.hidden = true; map.setView([a.lat, a.lon], 8); select(hex); };
    box.append(b);
  }
}
$('favb').onclick = () => { $('favlist').hidden = !$('favlist').hidden; favoris(); };
map.on('click', () => { $('favlist').hidden = true; });

// lien partage : ?hex=xxxxxx&c=lat,lon,zoom
const q = new URLSearchParams(location.search);
const centre = (q.get('c') || '').split(',').map(Number);
if (centre.length === 3 && centre.every(Number.isFinite)) map.setView([centre[0], centre[1]], centre[2]);
const shared = q.get('hex');
if (shared && /^~?[0-9a-f]{6}$/i.test(shared)) {
  let essais = 0;
  const attente = setInterval(() => {
    if (seen.has(shared)) { clearInterval(attente); select(shared); }
    else if (++essais > 30) clearInterval(attente);
  }, 1000);
}
document.addEventListener('visibilitychange', load);
setInterval(load, demo ? 1000 : 3000);
load();
