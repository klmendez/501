export default async request => {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  try {
    const response = await fetch("https://www.tiktok.com/embed/@almacen501", { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error();
    const html = await response.text();
    const state = html.match(/<script[^>]*id="__FRONTITY_CONNECT_STATE__"[^>]*>([^<]+)</);
    const list = state && JSON.parse(state[1]).source?.data?.["/embed/@almacen501"]?.videoList;
    if (!Array.isArray(list)) throw new Error();
    const videos = list.filter(item => !item.privateItem && /^\d+$/.test(item.id) && /^https:\/\//.test(item.coverUrl))
      .sort((a, b) => String(b.id).localeCompare(String(a.id)))
      .slice(0, 3).map(item => ({ id: String(item.id), cover: item.coverUrl, title: item.desc || "" }));
    return Response.json(videos, { headers: { "Cache-Control": "public, max-age=60", "Netlify-CDN-Cache-Control": "public, s-maxage=900" } });
  } catch {
    return new Response(null, { status: 503 });
  }
};
