// Who counts as team. No imports, so Node's test runner can load it directly.
export function isTeamEmail(email: string, domains: string[], invites: string[]): boolean {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return false;
  return invites.includes(e) || domains.includes(e.slice(at + 1));
}
