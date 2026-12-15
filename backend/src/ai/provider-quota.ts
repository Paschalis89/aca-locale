export function parseDeepLQuota(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const used = data.character_count;
  const limit = data.character_limit;
  if (typeof used !== 'number' || typeof limit !== 'number' || !Number.isSafeInteger(used) || !Number.isSafeInteger(limit) || used < 0 || limit <= 0) return null;
  const percent = used / limit * 100;
  return { used, limit, remaining: Math.max(0, limit - used), percent, threshold: percent >= 100 ? 100 : percent >= 90 ? 90 : percent >= 80 ? 80 : percent >= 50 ? 50 : 0 };
}

export async function readDeepLQuota(apiUrl: string, apiKey: string, request: typeof fetch = fetch) {
  try {
    const url = new URL(apiUrl);
    if (url.protocol !== 'https:' || !['api.deepl.com', 'api-free.deepl.com'].includes(url.hostname) || url.username || url.password || url.port || url.search || url.hash || url.pathname !== '/') return null;
    const response = await request(new URL('/v2/usage', url), { headers: { Authorization: `DeepL-Auth-Key ${apiKey}` }, signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store' });
    if (!response.ok) return null;
    return parseDeepLQuota(await response.json());
  } catch { return null; }
}
