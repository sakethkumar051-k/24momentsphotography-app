import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generatePresignedUploadUrl, getPublicUrl, maxBytesForContentType } from '@/lib/r2';
import { verifyAdmin } from '@/lib/auth';

const ALLOWED_CONTENT_TYPES = new Set<string>([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/avif',
  'application/pdf',
  // Wedding films and event highlight reels are delivered alongside photos.
  'video/mp4',
  'video/quicktime',
  'video/x-matroska',
  'video/webm',
]);

const ALLOWED_PREFIXES = ['bookings/', 'deliveries/', 'photographers/'];

const inputSchema = z.object({
  key: z
    .string()
    .min(3)
    .max(512)
    .regex(
      /^[a-zA-Z0-9/_\-.]+$/,
      'Key may only contain letters, digits, /, _, -, and .',
    ),
  contentType: z.string().min(1).max(128),
  contentLength: z.number().int().positive().max(2 * 1024 * 1024 * 1024),
});

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let input: z.infer<typeof inputSchema>;
  try {
    input = inputSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  if (!ALLOWED_CONTENT_TYPES.has(input.contentType)) {
    return NextResponse.json(
      { error: 'Content type not allowed' },
      { status: 400 },
    );
  }

  const normalized = input.key.replace(/^\/+/, '');
  if (normalized.includes('..') || normalized.startsWith('/')) {
    return NextResponse.json({ error: 'Invalid key' }, { status: 400 });
  }
  if (!ALLOWED_PREFIXES.some((p) => normalized.startsWith(p))) {
    return NextResponse.json(
      {
        error: `Key must start with one of: ${ALLOWED_PREFIXES.join(', ')}`,
      },
      { status: 400 },
    );
  }

  const maxBytes = maxBytesForContentType(input.contentType);
  if (input.contentLength > maxBytes) {
    return NextResponse.json(
      { error: `File is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB for this type)` },
      { status: 400 },
    );
  }

  if (!['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_URL'].every(key => process.env[key]?.trim())) {
    return NextResponse.json({ error: 'Media storage setup is incomplete. The studio owner needs to configure media storage before uploading files.' }, { status: 503 });
  }

  try {
    const uploadUrl = await generatePresignedUploadUrl(
      normalized,
      input.contentType,
      input.contentLength,
    );
    const publicUrl = getPublicUrl(normalized);
    return NextResponse.json({ uploadUrl, publicUrl, key: normalized });
  } catch (err) {
    console.error('presign error:', err);
    return NextResponse.json(
      { error: 'Failed to generate presigned URL' },
      { status: 500 },
    );
  }
}
