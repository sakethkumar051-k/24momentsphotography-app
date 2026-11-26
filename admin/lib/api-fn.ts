import { NextRequest, NextResponse } from 'next/server';
import { headers, cookies } from 'next/headers';
import { z } from 'zod';
import { adminAuth, adminDb } from './firebase-admin';

export interface FnContext {
  uid: string;
  email: string | null;
  role: string | null;
}

export class FnError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Verify the caller from either an `Authorization: Bearer <idToken>` header
 * (mobile clients) or the `firebase-token` cookie (admin web). Returns null
 * if neither is valid.
 */
export async function verifyCaller(): Promise<FnContext | null> {
  const auth = (await headers()).get('authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) {
    const idToken = auth.slice(7).trim();
    if (idToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(idToken, true);
        return {
          uid: decoded.uid,
          email: decoded.email ?? null,
          role: (decoded as Record<string, unknown>).role as string | null,
        };
      } catch {
        // fall through
      }
    }
  }

  const cookie = (await cookies()).get('firebase-token')?.value;
  if (cookie) {
    try {
      const decoded = await adminAuth.verifySessionCookie(cookie, true);
      return {
        uid: decoded.uid,
        email: decoded.email ?? null,
        role: (decoded as Record<string, unknown>).role as string | null,
      };
    } catch {
      try {
        const decoded = await adminAuth.verifyIdToken(cookie, true);
        return {
          uid: decoded.uid,
          email: decoded.email ?? null,
          role: (decoded as Record<string, unknown>).role as string | null,
        };
      } catch {
        // fall through
      }
    }
  }
  return null;
}

async function resolveRole(ctx: FnContext): Promise<string | null> {
  const snap = await adminDb.collection('users').doc(ctx.uid).get();
  if (snap.exists && snap.data()?.isActive === false) {
    throw new FnError('Account is inactive', 403);
  }
  const role = (snap.exists ? snap.data()?.role : ctx.role) as string | null;
  ctx.role = role;
  return role;
}

interface DefineFnOptions<TInput> {
  schema?: z.ZodType<TInput>;
  requireRole?: 'admin' | 'customer' | string[];
  /** Skip auth entirely (use for public webhooks). */
  public?: boolean;
}

/**
 * Wrap a handler in a Next.js POST route handler. Handles:
 *   - auth (Bearer header OR session cookie) unless `public`
 *   - role enforcement (claim → Firestore doc fallback)
 *   - zod input validation
 *   - JSON error formatting (consistent { error: string } shape)
 */
export function defineFn<TInput, TOutput>(
  handler: (ctx: FnContext, input: TInput) => Promise<TOutput>,
  options: DefineFnOptions<TInput> = {},
) {
  return async function POST(req: NextRequest) {
    let ctx: FnContext;
    try {
      if (options.public) {
        ctx = { uid: '', email: null, role: null };
      } else {
        const verified = await verifyCaller();
        if (!verified) {
          return NextResponse.json(
            { error: 'Unauthenticated' },
            { status: 401 },
          );
        }
        ctx = verified;

        // Always refresh role and active state. Some handlers do their own
        // ownership checks and would otherwise trust an old admin claim.
        await resolveRole(ctx);

        if (options.requireRole) {
          const required = Array.isArray(options.requireRole)
            ? options.requireRole
            : [options.requireRole];
          const role = ctx.role;
          if (!role || !required.includes(role)) {
            return NextResponse.json(
              { error: `Forbidden — requires role ${required.join(' or ')}` },
              { status: 403 },
            );
          }
        }
      }

      let body: unknown = {};
      try {
        body = await req.json();
      } catch {
        // empty body is OK
      }

      let input: TInput;
      if (options.schema) {
        const parsed = options.schema.safeParse(body);
        if (!parsed.success) {
          // Messages written in a schema refine are owner-readable; zod's
          // built-in messages are not, so they get a plain fallback.
          const custom = parsed.error.issues.find((issue) => issue.code === 'custom');
          return NextResponse.json(
            {
              error: custom?.message || 'Invalid input',
              issues: parsed.error.issues,
            },
            { status: 400 },
          );
        }
        input = parsed.data;
      } else {
        input = body as TInput;
      }

      const result = await handler(ctx, input);
      return NextResponse.json(result ?? { success: true });
    } catch (err) {
      console.error('api-fn error:', err);
      if (err instanceof FnError) {
        return NextResponse.json(
          { error: err.message },
          { status: err.status },
        );
      }
      // Deliberately opaque: raw exception messages can leak infrastructure
      // details (Firestore errors, gateway SDK internals) to clients.
      return NextResponse.json(
        { error: 'Something went wrong. Please try again.' },
        { status: 500 },
      );
    }
  };
}
