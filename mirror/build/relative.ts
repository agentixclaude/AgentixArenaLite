// Inside the backend page there is no site root: the public files sit beside the page, so the app's paths to them
// have to be relative. Server routes (/api/…) stay absolute, because the adapter in mirror/shim.ts answers those.
const PUBLIC = /(['"`])\/(looks|local|demo|brand)\//g;

export const relativePaths = (code: string): string => code.replace(PUBLIC, '$1$2/');
