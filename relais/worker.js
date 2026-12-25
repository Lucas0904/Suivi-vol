// Relais Cloudflare : avions en direct (ADSB.lol) et trace depuis le décollage (FlyItalyADSB).
// La clé FlyItalyADSB se range dans le secret FLY_KEY du Worker, jamais dans ce fichier.
const cors = {'Access-Control-Allow-Origin': '*'};
const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {...cors, 'Content-Type': 'application/json'}});

async function jour(hex, date, key) {
  const res = await fetch(`https://api.flyitalyadsb.com/v2/history/${hex}/${date}`, {headers: {'X-Api-Key': key}, cf: {cacheTtl: 30, cacheEverything: true}});
  if (res.status === 404) return [];
  if (!res.ok) throw res.status;
  const d = await res.json();
  return (d.trace || []).map(p => ({t: d.timestamp + p[0], lat: p[1], lon: p[2], alt: p[3], flags: p[6] || 0}));
}

// Garde seulement le vol en cours : on remonte depuis le dernier point jusqu'au sol ou à une nouvelle étape.
export function volEnCours(pts) {
  let i = pts.length - 1, enVol = false;
  for (; i > 0; i--) {
    const p = pts[i], avant = pts[i - 1];
    if (p.alt !== 'ground') enVol = true;
    else if (enVol) break;
    if (enVol && (p.flags & 2)) break;
    if (p.t - avant.t > 1800 && (avant.alt === 'ground' || avant.alt < 10000)) break;
  }
  return pts.slice(Math.max(i, 0));
}

async function trace(hex, env) {
  if (!env.FLY_KEY) return json({erreur: 'cle'}, 503);
  const date = ms => new Date(ms).toISOString().slice(0, 10);
  try {
    let pts = await jour(hex, date(Date.now()), env.FLY_KEY);
    // vol commencé avant minuit (heure UTC) : on ajoute la veille
    if (!pts.length || volEnCours(pts).length === pts.length) pts = [...await jour(hex, date(Date.now() - 864e5), env.FLY_KEY), ...pts];
    return json({points: volEnCours(pts).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map(p => [p.lat, p.lon])});
  } catch (status) {
    return json({erreur: status}, 502);
  }
}

export default {
  async fetch(request, env) {
    const chemin = new URL(request.url).pathname;
    if (request.method !== 'GET') return json({erreur: 'introuvable'}, 404);
    const t = chemin.match(/^\/trace\/([0-9a-f]{6})$/);
    if (t) return trace(t[1], env);
    const m = chemin.match(/^\/v2\/point\/(-?\d{1,2}(\.\d+)?)\/(-?\d{1,3}(\.\d+)?)\/(\d{1,3})$/);
    if (!m) return json({erreur: 'introuvable'}, 404);
    const res = await fetch(`https://api.adsb.lol${m[0]}`, {cf: {cacheTtl: 8, cacheEverything: true}});
    return new Response(res.body, {status: res.status, headers: {...cors, 'Content-Type': res.headers.get('Content-Type') || 'application/json'}});
  }
};
