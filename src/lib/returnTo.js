// Where to go after logging in or signing up (e.g. back to a checkout),
// from ?next=. Only a path on this site: "//evil.com", "/\evil.com" or a
// full URL would send the shopper elsewhere.
export function safeReturnPath(next, fallback) {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : fallback;
}

// ?next=… for a link to /login or /register, carrying the return path on.
export const nextQuery = (path) => (path ? `?next=${encodeURIComponent(path)}` : '');
