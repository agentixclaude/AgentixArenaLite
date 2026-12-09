// Per-user Google Drive (read-only) client: Connect Drive redirect, cached index, asset + thumbnail blobs.
// Never log tokens, file names or ids.
import { get, set } from 'idb-keyval';
import { sb, authConfigured } from './auth';
import { rowsFromCsv, type LibRow } from './libindex';
import { stateFromStatus, cacheFresh, shouldCache, tokenValid, type DriveState } from './drivecore';

export type { DriveState };

const API = 'https://www.googleapis.com/drive/v3';
const TOKEN_KEY = 'aal.drive';
const SHEET_NAME = 'Agentix Library Index';
const DRIVE_ID = import.meta.env.VITE_LIBRARY_DRIVE_ID as string | undefined;

export class DriveError extends Error {
  state: DriveState;
  constructor(state: DriveState, message?: string) {
    super(message || state);
    this.name = 'DriveError';
    this.state = state;
  }
}

function stored(): { token: string; exp: number } | null {
  try { const r = sessionStorage.getItem(TOKEN_KEY); return r ? JSON.parse(r) : null; } catch { return null; }
}
function capture(token: string | null | undefined) {
  if (!token || stored()?.token === token) return; // keep the original expiry for a token we already hold
  try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + 55 * 60_000 })); } catch { /* private mode */ }
}

let subscribed = false;
/** Async (not sync as the brief had it): the provider token is read from the session. */
export async function driveToken(): Promise<string | null> {
  const c = sb();
  if (c) {
    if (!subscribed) { subscribed = true; c.auth.onAuthStateChange((_e, s) => capture(s?.provider_token)); }
    const { data } = await c.auth.getSession();
    capture(data.session?.provider_token);
  }
  const t = stored();
  return t && tokenValid(t, Date.now()) ? t.token : null;
}

/** Full-page redirect (no pop-up: COOP breaks it). Returns an error message or null. */
export async function connectDrive(): Promise<string | null> {
  const c = sb();
  if (!c) return 'Sign-in is not set up on this deploy yet.';
  const { error } = await c.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'https://www.googleapis.com/auth/drive.readonly',
      redirectTo: location.origin + location.pathname + '#library',
      queryParams: { prompt: 'consent', include_granted_scopes: 'true' },
    },
  });
  return error ? error.message : null;
}

async function call(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try { res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } }); }
  catch (e) { if ((e as Error)?.name === 'AbortError') throw e; throw new DriveError('error'); }
  if (!res.ok) throw new DriveError(stateFromStatus(res.status, false));
  return res;
}

const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

export async function loadIndex(): Promise<{ state: DriveState; rows: LibRow[] }> {
  if (!authConfigured) return { state: 'disconnected', rows: [] };
  const token = await driveToken();
  if (!token) return { state: 'disconnected', rows: [] };
  if (!DRIVE_ID) return { state: 'error', rows: [] };
  try {
    const list = await call(`${API}/files?${q({
      q: `name='${SHEET_NAME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
      corpora: 'drive', driveId: DRIVE_ID, includeItemsFromAllDrives: 'true', supportsAllDrives: 'true',
      fields: 'files(id,modifiedTime)', pageSize: '1',
    })}`, token);
    const file = ((await list.json()) as { files?: { id: string; modifiedTime: string }[] }).files?.[0];
    if (!file) return { state: stateFromStatus(200, false), rows: [] };
    let cached: { modifiedTime: string; rows: LibRow[] } | undefined;
    try { cached = await get('lib.index'); } catch { /* idb unavailable */ }
    if (cached && cacheFresh(cached, file.modifiedTime)) return { state: 'ok', rows: cached.rows };
    const csv = await call(`${API}/files/${file.id}/export?${q({ mimeType: 'text/csv' })}`, token);
    const rows = rowsFromCsv(await csv.text());
    try { await set('lib.index', { modifiedTime: file.modifiedTime, rows }); } catch { /* ignore */ }
    return { state: 'ok', rows };
  } catch (e) {
    return { state: e instanceof DriveError ? e.state : 'error', rows: [] };
  }
}

export async function fetchAsset(id: string, o: { signal?: AbortSignal; onProgress?: (p: number) => void; range?: number } = {}): Promise<Blob> {
  const key = `lib.asset.${id}`;
  if (o.range == null) {
    try { const hit = await get<Blob>(key); if (hit) { o.onProgress?.(1); return hit; } } catch { /* ignore */ }
  }
  const token = await driveToken();
  if (!token) throw new DriveError('expired');
  const res = await call(`${API}/files/${id}?${q({ alt: 'media', supportsAllDrives: 'true' })}`, token, {
    signal: o.signal,
    headers: o.range != null ? { Range: `bytes=0-${o.range}` } : {},
  });
  const type = res.headers.get('Content-Type') || '';
  const total = Number(res.headers.get('Content-Length')) || 0;
  let blob: Blob;
  if (res.body && total) {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read(); // rejects with AbortError when the signal fires
      if (done) break;
      parts.push(value); got += value.length;
      o.onProgress?.(Math.min(1, got / total));
    }
    blob = new Blob(parts as BlobPart[], { type });
  } else {
    blob = await res.blob();
  }
  o.onProgress?.(1);
  if (o.range == null && shouldCache(blob.size)) { try { await set(key, blob); } catch { /* quota */ } }
  return blob;
}

let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 6) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

export function thumb(id: string): Promise<string> {
  return slot(async () => {
    const key = `lib.thumb.${id}`;
    try { const hit = await get<Blob>(key); if (hit) return URL.createObjectURL(hit); } catch { /* ignore */ }
    const token = await driveToken();
    if (!token) throw new DriveError('expired');
    const meta = await call(`${API}/files/${id}?${q({ fields: 'thumbnailLink', supportsAllDrives: 'true' })}`, token);
    const link = ((await meta.json()) as { thumbnailLink?: string }).thumbnailLink;
    if (!link) throw new DriveError('error');
    // Thumbnail links are usually public-by-token; try bare first, then with the bearer token.
    let res: Response | null = null;
    try { const r = await fetch(link); if (r.ok) res = r; } catch { /* retry with token */ }
    if (!res) { try { const r = await fetch(link, { headers: { Authorization: `Bearer ${token}` } }); if (r.ok) res = r; } catch { /* fall through */ } }
    if (!res) throw new DriveError('error');
    const blob = await res.blob();
    try { await set(key, blob); } catch { /* quota */ }
    return URL.createObjectURL(blob);
  });
}
