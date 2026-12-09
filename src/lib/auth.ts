// Sign-in for the whole app: open to any Google account / email link, unless VITE_TEAM_ONLY=true (then team domains + invites only).
// Supabase Auth: Google sign-in + email magic link. Configure in Vercel env:
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY  (Supabase project → Settings → API)
//   VITE_TEAM_ONLY    (optional, default off; "true" restricts to the lists below)
//   VITE_PRO_DOMAINS   (optional, default "ugenticai.com,soaringmedia.in")
//   VITE_PRO_INVITES   (optional, comma-separated invited emails)
// The allowlist here is the UI gate. Enforce it on the server too (Supabase
// "before user created" hook or RLS on Pro tables) before Pro stores real data.
import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js';
import { signInAllowed, bypassAllowed, flagOn } from './team';
import { clearLibraryCache } from './drive'; // drive imports auth too; used only at call time, so the cycle is safe

export type Role = 'admin' | 'editor' | 'client';
export interface ProUser { email: string; name: string; role: Role; preview?: boolean }

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const DOMAINS = ((import.meta.env.VITE_PRO_DOMAINS as string | undefined) || 'ugenticai.com,soaringmedia.in')
  .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
const INVITES = ((import.meta.env.VITE_PRO_INVITES as string | undefined) || '')
  .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

const TEAM_ONLY = flagOn(import.meta.env.VITE_TEAM_ONLY as string | undefined);
export const teamOnly = TEAM_ONLY;
export const PRODUCTION_HOST = 'agentix-arena-lite.vercel.app';
export const authConfigured = !!(URL_ && KEY);
/** Preview deploys (and localhost) may skip sign-in only while auth isn't configured. Never in production
 *  (VITE_VERCEL_ENV, plus the hostname as a second guard in case the env var is unset). */
export const previewBypassAllowed = bypassAllowed(authConfigured, import.meta.env.VITE_VERCEL_ENV as string | undefined)
  && typeof location !== 'undefined' && location.hostname !== PRODUCTION_HOST;

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient | null {
  if (!authConfigured) return null;
  if (!client) client = createClient(URL_!, KEY!, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });
  return client;
}

export const isAllowed = (email: string): boolean => signInAllowed(email, TEAM_ONLY, DOMAINS, INVITES);

// With team-only on, a non-team Google account is signed straight back out.
let refused: string | null = null;
/** The last email refused as non-team, once (the login screen shows it). */
export function takeRefused(): string | null { const r = refused; refused = null; return r; }
export const allowedDomains = () => DOMAINS;

function toUser(s: Session | null): ProUser | null {
  const u = s?.user;
  if (!u?.email) return null;
  if (!isAllowed(u.email)) { refused = u.email; void sb()?.auth.signOut(); return null; }
  const role = ((u.app_metadata as { role?: Role } | undefined)?.role) || 'editor';
  const meta = (u.user_metadata || {}) as { full_name?: string; name?: string };
  return { email: u.email, name: meta.full_name || meta.name || u.email.split('@')[0], role };
}

const PREVIEW_KEY = 'aah.previewUser';

export async function currentUser(): Promise<ProUser | null> {
  const c = sb();
  if (c) {
    const { data } = await c.auth.getSession();
    const u = toUser(data.session);
    if (u) return u;
  }
  if (previewBypassAllowed) {
    try { const raw = sessionStorage.getItem(PREVIEW_KEY); if (raw) return JSON.parse(raw) as ProUser; } catch { /* private mode */ }
  }
  return null;
}

export function onAuthChange(cb: (u: ProUser | null) => void): () => void {
  const c = sb();
  if (!c) return () => {};
  const { data } = c.auth.onAuthStateChange((_e, s) => cb(toUser(s)));
  return () => data.subscription.unsubscribe();
}

const redirect = () => location.origin + location.pathname + (location.hash || '#projects');

export async function signInGoogle(): Promise<string | null> {
  const c = sb();
  if (!c) return 'Sign-in is not set up on this deploy yet.';
  const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } });
  return error ? error.message : null;
}

export async function signInEmail(email: string): Promise<string | null> {
  const c = sb();
  if (!c) return 'Sign-in is not set up on this deploy yet.';
  if (!isAllowed(email)) return `Agentix Arena is open to ${DOMAINS.map((d) => '@' + d).join(', ')} and invited emails. Ask an admin for an invite.`;
  const { error } = await c.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect(), shouldCreateUser: true } });
  return error ? error.message : null;
}

export function enterPreview(): ProUser {
  const u: ProUser = { email: 'preview@agentix.local', name: 'Preview reviewer', role: 'admin', preview: true };
  try { sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(u)); } catch { /* ignore */ }
  return u;
}

export async function signOut() {
  try { sessionStorage.removeItem(PREVIEW_KEY); sessionStorage.removeItem('aal.drive'); sessionStorage.removeItem('aal.drive.pending'); } catch { /* ignore */ }
  await clearLibraryCache(); // shared browser: the next account must not see this one's library
  await sb()?.auth.signOut();
}
