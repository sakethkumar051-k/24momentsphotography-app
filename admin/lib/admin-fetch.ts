import { clientAuth } from '@/lib/firebase-client';

async function authHeaders(extra?: HeadersInit): Promise<HeadersInit> {
  const headers: Record<string, string> = { ...(extra as Record<string, string>) };
  const user = clientAuth.currentUser;
  if (user) {
    try {
      headers.Authorization = `Bearer ${await user.getIdToken()}`;
    } catch {
      /* cookie may still be valid */
    }
  }
  return headers;
}

/** Same-origin admin GET: session cookie plus Bearer if client auth is restored. */
export async function adminGet(path: string): Promise<Response> {
  return fetch(path, {
    credentials: 'include',
    headers: await authHeaders(),
  });
}

export async function adminSend(
  path: string,
  init: RequestInit & { json?: unknown },
): Promise<Response> {
  const { json, headers: extra, ...rest } = init;
  const headers = await authHeaders({
    ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(extra as Record<string, string> | undefined),
  });
  return fetch(path, {
    credentials: 'include',
    ...rest,
    headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
}