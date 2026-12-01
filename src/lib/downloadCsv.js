import { API_BASE, getToken } from '../api/client.js';

/**
 * Downloads a CSV from the API. A plain link can't send the login, so the
 * file is fetched with it and saved. `path` is under /api (e.g.
 * '/admin/reports/shipping?format=csv'). Throws with the server's message.
 */
export async function downloadCsv(path, fallbackName) {
  const res = await fetch(`${API_BASE}/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}
