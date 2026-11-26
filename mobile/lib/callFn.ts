import { getAuth } from 'firebase/auth';
import { log } from './log';

const REQUEST_TIMEOUT_MS = 20_000;

const OFFLINE_MESSAGE =
  'Could not reach the studio. Check your internet connection and try again.';
const GENERIC_MESSAGE =
  'Something went wrong on our side. Please try again in a moment.';

/**
 * Server messages written for people (e.g. "This quotation has changed") are
 * shown as-is; raw technical ones (status codes, auth jargon, config hints)
 * are replaced with plain customer copy.
 */
export function friendlyErrorMessage(status: number, raw: string | undefined): string {
  const message = (raw ?? '').trim();
  const technical =
    !message ||
    /^HTTP \d+/i.test(message) ||
    /^(forbidden|unauthori[sz]ed|unauthenticated|permission[- ]denied|internal(?: server)? error|bad request|not found|failed-precondition|invalid[- ]argument)\.?$/i.test(message) ||
    /EXPO_PUBLIC|firebase|firestore|token|stack|TypeError|undefined|null|ECONN|fetch/i.test(message);
  if (!technical) return message;
  if (status === 401 || /unauthenticated|unauthori[sz]ed|token/i.test(message)) {
    return 'Your session has expired. Please sign out and sign in again.';
  }
  if (status === 403 || /forbidden|permission/i.test(message)) {
    return 'You do not have access to this. If you think this is a mistake, contact the studio.';
  }
  if (status === 404) return OFFLINE_MESSAGE;
  if (status === 409) return 'This was just updated. Pull down to refresh and try again.';
  if (status === 429) return 'Too many attempts. Please wait a minute and try again.';
  return GENERIC_MESSAGE;
}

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
    // Developer hint goes to the log; customers get plain copy.
    log.warn(
      'EXPO_PUBLIC_API_BASE_URL is not configured. Set it in mobile/.env and restart Expo with `npx expo start -c`.',
    );
    throw new Error(OFFLINE_MESSAGE);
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
    throw new Error(OFFLINE_MESSAGE);
  }
  clearTimeout(timer);

  if (!res.ok) {
    const contentType = res.headers.get('content-type') ?? '';
    let message: string | undefined;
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
        message = OFFLINE_MESSAGE;
      }
    }
    if (message !== OFFLINE_MESSAGE) log.warn('callFn failed', { status: res.status, message, name });
    throw new Error(message === OFFLINE_MESSAGE ? message : friendlyErrorMessage(res.status, message));
  }
  return res.json() as Promise<TOutput>;
}

/**
 * Plain-language text for any thrown error shown to a person. Firestore and
 * network failures carry internal detail (rule line numbers, codes) that must
 * never reach the screen; messages we wrote ourselves pass through.
 */
export function userErrorMessage(error: unknown, fallback = 'Please try again.'): string {
  const code = String((error as { code?: unknown } | null)?.code ?? '');
  const message = error instanceof Error ? error.message : '';
  if (/unavailable|deadline-exceeded|network/i.test(code) || /network|offline/i.test(message)) return OFFLINE_MESSAGE;
  if (/permission-denied/.test(code) || /evaluation error|false for '|Missing or insufficient permissions/i.test(message)) {
    log.warn('Permission error shown to user', message);
    return 'The studio’s system blocked this change. Pull down to refresh, then try again. If it keeps happening, contact the studio.';
  }
  if (!message) return fallback;
  const friendly = friendlyErrorMessage(0, message);
  return friendly === GENERIC_MESSAGE && !/^HTTP|undefined|TypeError|firestore|firebase/i.test(message) ? message : friendly;
}
