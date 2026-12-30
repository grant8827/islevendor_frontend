import { API_BASE, getToken, apiRequest } from './client.js';

// The signed-in user's own sign-up documents, by business:
// [{ type, id, name, documents: [{ kind, label, onFile: 'YES'|'NO'|'MISSING', expiry, latest }] }].
export const getMyDocuments = () => apiRequest('/documents/mine');

/** Sends a new copy of one document. It replaces the one on file once an admin approves it. */
export async function sendDocument({ type, id, kind, file }) {
  const form = new FormData();
  form.append('document', file);
  const res = await fetch(`${API_BASE}/api/documents/${type}/${id}/${kind}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken()}` },
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Upload failed with status ${res.status}`);
  return data;
}
