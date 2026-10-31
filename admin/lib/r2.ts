import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

export const BUCKET = process.env.R2_BUCKET_NAME!;
export const R2_PUBLIC_URL = process.env.R2_PUBLIC_URL!;

export function mediaStorageConfigured(): boolean {
  return ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_URL']
    .every(key => Boolean(process.env[key]?.trim()));
}

/** Photos up to 50MB; wedding films up to 2GB. */
export const MAX_UPLOAD_BYTES: Record<'image' | 'video' | 'pdf' | 'other', number> = {
  image: 50 * 1024 * 1024,
  video: 2 * 1024 * 1024 * 1024,
  pdf: 20 * 1024 * 1024,
  other: 50 * 1024 * 1024,
};

export function uploadKindForContentType(
  contentType: string,
): keyof typeof MAX_UPLOAD_BYTES {
  if (contentType.startsWith('video/')) return 'video';
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType.startsWith('image/')) return 'image';
  return 'other';
}

export function maxBytesForContentType(contentType: string): number {
  return MAX_UPLOAD_BYTES[uploadKindForContentType(contentType)];
}

export async function generatePresignedUploadUrl(
  key: string,
  contentType: string,
  contentLength: number,
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });
  return getSignedUrl(r2Client, command, { expiresIn: 3600 });
}

/**
 * Delivery URLs currently use the configured public hostname. Making objects
 * private requires disabling public access on the R2 bucket (Cloudflare) and
 * switching clients to signed GET URLs — that cutover is not done in this
 * pass. Object keys are unguessable; the bucket must not be listable.
 */
export function getPublicUrl(key: string): string {
  return `${R2_PUBLIC_URL}/${key}`;
}

export async function deleteObject(key: string): Promise<void> {
  const command = new DeleteObjectCommand({
    Bucket: BUCKET,
    Key: key,
  });
  await r2Client.send(command);
}

