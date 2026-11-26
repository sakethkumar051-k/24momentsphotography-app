import { NextRequest, NextResponse } from 'next/server';

const PUBLIC_PATHS = ['/login', '/privacy', '/terms', '/delete-account', '/help', '/reset-password'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublic = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  if (isPublic) return NextResponse.next();

  const token = request.cookies.get('firebase-token')?.value;
  if (!token) {
    const url = new URL('/login', request.url);
    return NextResponse.redirect(url);
  }

  /*
    Full session-cookie verification happens server-side in the (dashboard)
    layout via the Firebase Admin SDK. Middleware does a lightweight cookie-
    presence check — the Edge runtime cannot import firebase-admin.
  */

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/).*)'],
};
