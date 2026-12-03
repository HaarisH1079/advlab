export async function api(method, path, body) {
  const res = await fetch('/api/' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok || data.ok === false) { const e = new Error(data.error || 'Server error (' + res.status + ')'); e.status = res.status; throw e; }
  return data;
}

export const enc = encodeURIComponent;
