// Relais Cloudflare : ajoute l'autorisation navigateur (CORS) devant ADSB.lol.
export default {
  async fetch(request) {
    const cors = {'Access-Control-Allow-Origin': '*'};
    const m = new URL(request.url).pathname.match(/^\/v2\/point\/(-?\d{1,2}(\.\d+)?)\/(-?\d{1,3}(\.\d+)?)\/(\d{1,3})$/);
    if (request.method !== 'GET' || !m) return new Response('Introuvable', {status: 404, headers: cors});
    const res = await fetch(`https://api.adsb.lol${m[0]}`, {cf: {cacheTtl: 8, cacheEverything: true}});
    return new Response(res.body, {status: res.status, headers: {...cors, 'Content-Type': res.headers.get('Content-Type') || 'application/json'}});
  }
};
