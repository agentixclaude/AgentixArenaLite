// Drive client pure logic: error states, copy, cache rules. No runtime imports.
export type DriveState = 'disconnected' | 'expired' | 'outsider' | 'ok' | 'error';

/** `reason` is Google's error reason from the JSON body, when there is one. */
export function stateFromStatus(status: number, sheetFound: boolean, reason?: string): DriveState {
  if (status === 401) return 'expired';
  if (status === 403 && reason && /insufficientPermissions|SCOPE_INSUFFICIENT/i.test(reason)) return 'disconnected';
  if (status === 403 || status === 404) return 'outsider';
  if (status === 200) return sheetFound ? 'ok' : 'outsider';
  return 'error';
}

export const DRIVE_COPY: Record<DriveState, string> = {
  outsider: "Your Google account can't see the team library.",
  expired: 'Drive connection expired — Reconnect Drive',
  disconnected: 'Connect Google Drive to see the team library.',
  error: "Couldn't reach Google Drive. Try again.",
  ok: '',
};

export const cacheFresh = (cached: { modifiedTime: string } | undefined, modifiedTime: string): boolean =>
  !!cached && cached.modifiedTime === modifiedTime;

export const shouldCache = (bytes: number): boolean => bytes <= 200e6;

/** Valid only with a 60 s margin before expiry. */
export const tokenValid = (t: { token: string; exp: number } | null, now: number): boolean =>
  !!t && !!t.token && t.exp - now > 60_000;
