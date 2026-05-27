import { getAuth } from 'firebase/auth';

const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Calls our Spark-friendly Next.js API at /api/fn/{name} with a Bearer ID
 * token so the admin server can verify the caller. Drop-in replacement for
 * `httpsCallable(functions, name)({...})`.
 *
 * Configure the base URL via the `EXPO_PUBLIC_API_BASE_URL` env var:
 *   - Real device → laptop's LAN IP, e.g. `http://192.168.29.10:3001`
 *   - iOS simulator → `http://localhost:3001` works (shares host network)
 *   - Android emulator → `http://10.0.2.2:3001`
 *   - Production → your deployed admin URL
 */
export async function callFn<TOutput = unknown, TInput = unknown>(
  name: string,
  input?: TInput,
): Promise<TOutput> {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL is not configured. Set it in mobile/.env (e.g. http://<laptop-LAN-IP>:3001) and restart Expo with `npx expo start -c`.',
    );
  }
  const url = `${baseUrl.replace(/\/$/, '')}/api/fn/${encodeURIComponent(name)}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const user = getAuth().currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Fail fast with a useful error rather than letting fetch hang forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(input ?? {}),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new Error(
        `Request to ${url} timed out after ${REQUEST_TIMEOUT_MS / 1000}s. Check that the admin dev server is running and that ${baseUrl} is reachable from this device.`,
      );
    }
    const message =
      err instanceof Error ? err.message : 'Network request failed';
    throw new Error(`${message} (${url})`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<TOutput>;
}
