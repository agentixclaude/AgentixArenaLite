import { normPexels, normPixabay, interleave, byOrientation, parseStockQuery, type StockItem } from '../src/lib/stock.ts';

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 's-maxage=3600' };

// A failing provider is skipped; nothing from the provider (error body, URL, key) reaches the client.
async function ask(url: string, init: RequestInit, norm: (j: unknown) => StockItem[]): Promise<StockItem[]> {
  try {
    const r = await fetch(url, init);
    return r.ok ? norm(await r.json()) : [];
  } catch { return []; }
}

export async function GET(req: Request): Promise<Response> {
  const u = new URL(req.url);
  const p = parseStockQuery(u.searchParams.get('q'), u.searchParams.get('orientation'));
  if (!p) return new Response(JSON.stringify({ error: 'Bad query' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  const pk = process.env.PEXELS_API_KEY, xk = process.env.PIXABAY_API_KEY;
  const [a, b] = await Promise.all([
    pk ? ask(`https://api.pexels.com/videos/search?${new URLSearchParams({ query: p.q, per_page: '20', ...(p.orientation && { orientation: p.orientation }) })}`, { headers: { Authorization: pk } }, normPexels) : [],
    xk ? ask(`https://pixabay.com/api/videos/?${new URLSearchParams({ key: xk, q: p.q, per_page: '20', safesearch: 'true' })}`, {}, normPixabay) : [],
  ]);
  return new Response(JSON.stringify({ items: byOrientation(interleave(a, b), p.orientation) }), { headers });
}
