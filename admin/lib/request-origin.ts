/** Compare a browser write with the host the client actually requested. */
export function isSameRequestOrigin(request: {
  headers: Pick<Headers, 'get'>;
  nextUrl: Pick<URL, 'host' | 'protocol'>;
}): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const source = new URL(origin);
    const host = request.headers.get('host') || request.nextUrl.host;
    return source.host === host && source.protocol === request.nextUrl.protocol;
  } catch {
    return false;
  }
}
