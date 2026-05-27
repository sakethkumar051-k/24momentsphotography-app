import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generatePresignedUploadUrl, getPublicUrl } from '@/lib/r2';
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

  try {
    const uploadUrl = await generatePresignedUploadUrl(
      normalized,
      input.contentType,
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
