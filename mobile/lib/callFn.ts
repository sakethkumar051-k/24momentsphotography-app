import { getAuth } from 'firebase/auth';
import { log } from './log';

const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Calls our Spark-friendly Next.js API at /api/fn/{name} with a Bearer ID
 * token so the admin server can verify the caller. Drop-in replacement for
 * `httpsCallable(functions, name)({...})`.
 *
 * Configure the base URL via the `EXPO_PUBLIC_API_BASE_URL` env var:
 *   - Real device → laptop's LAN IP, e.g. `http://192.168.1.2:3000`
 *     (or an ngrok URL that tunnels to the admin dev server)
 *   - iOS simulator → `http://localhost:3000` works (shares host network)
 *   - Android emulator → `http://10.0.2.2:3000`
 *   - Production → your deployed admin URL
 */
export async function callFn<TOutput = unknown, TInput = unknown>(
  name: string,
  input?: TInput,
): Promise<TOutput> {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL is not configured. Set it in mobile/.env (e.g. http://<laptop-LAN-IP>:3000) and restart Expo with `npx expo start -c`.',
    );
  }
  const url = `${baseUrl.replace(/\/$/, '')}/api/fn/${encodeURIComponent(name)}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  // ngrok free tier sometimes serves an HTML interstitial to browsers;
  // this header keeps API clients on the real JSON response.
  if (/ngrok/i.test(baseUrl)) {
    headers['ngrok-skip-browser-warning'] = '1';
  }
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
      log.warn('callFn timed out', url);
      throw new Error(
        'The studio is taking too long to respond. Check your internet connection and try again.',
      );
    }
    const message =
      err instanceof Error ? err.message : 'Network request failed';
    log.warn('callFn network error', { message, url });
    throw new Error(
      'Could not reach the studio. Check your internet connection and try again.',
    );
  }
  clearTimeout(timer);

  if (!res.ok) {
    const contentType = res.headers.get('content-type') ?? '';
    let message = `HTTP ${res.status}`;
    if (contentType.includes('application/json')) {
      try {
        const data = await res.json();
        if (data?.error) message = data.error;
      } catch {
        // keep status message
      }
    } else {
      // HTML 404 from a dead ngrok tunnel / wrong host is the usual culprit.
      const body = await res.text().catch(() => '');
      if (
        res.status === 404 ||
        /ngrok/i.test(body) ||
        /<!DOCTYPE html/i.test(body)
      ) {
        log.warn('callFn HTML/404', { status: res.status, url });
        message =
          'Could not reach the studio. Check your internet connection and try again.';
      }
    }
    throw new Error(message);
  }
  return res.json() as Promise<TOutput>;
}
