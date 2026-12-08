// Who counts as team. No imports, so Node's test runner can load it directly.
export function isTeamEmail(email: string, domains: string[], invites: string[]): boolean {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return false;
  return invites.includes(e) || domains.includes(e.slice(at + 1));
}
/** Sign-in is open unless the team-only switch is on. */
export const signInAllowed = (email: string, teamOnly: boolean, domains: string[], invites: string[]): boolean =>
  !teamOnly || isTeamEmail(email, domains, invites);
/** Preview/local deploys may skip sign-in only while auth isn't configured. Never in production. */
export const bypassAllowed = (configured: boolean, vercelEnv: string | undefined): boolean => !configured && vercelEnv !== 'production';
export const flagOn = (v: string | undefined): boolean => ['true', '1'].includes((v ?? '').trim().toLowerCase());
