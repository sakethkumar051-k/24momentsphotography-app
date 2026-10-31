'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, UploadCloud, X } from 'lucide-react';

interface PresignResponse {
  uploadUrl: string;
  publicUrl: string;
  key: string;
}

type ItemState = 'queued' | 'uploading' | 'done' | 'error';

interface UploadItem {
  id: string;
  file: File;
  state: ItemState;
  progress: number;
  publicUrl?: string;
  error?: string;
}

export interface UploadedMedia {
  photoUrls: string[];
  videoUrls: string[];
  keys: string[];
  totalBytes: number;
}

interface MediaUploaderProps {
  /** R2 key prefix, e.g. `deliveries/<weddingId>/<eventId>`. */
  keyPrefix: string;
  onUploaded: (media: UploadedMedia) => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  /** How many files to send at once. Keeps a 500-photo wedding from stalling. */
  concurrency?: number;
}

/** Strips characters R2 keys disallow while keeping the name recognisable. */
function safeName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9_\-.]/g, '_')
    .replace(/_+/g, '_');
  return cleaned.length > 100 ? cleaned.slice(-100) : cleaned;
}

function isVideo(file: File): boolean {
  return file.type.startsWith('video/');
}

function maxBytesForFile(file: File): number {
  if (file.type.startsWith('video/')) return 2 * 1024 * 1024 * 1024;
  if (file.type === 'application/pdf') return 20 * 1024 * 1024;
  return 50 * 1024 * 1024;
}

function humanSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Uploads photos and videos straight from the browser to R2 using presigned
 * PUT URLs. This replaces the previous workflow, which required the studio to
 * upload elsewhere and then paste hundreds of URLs into a textarea by hand.
 */
export default function MediaUploader({
  keyPrefix,
  onUploaded,
  concurrency = 4,
  onBusyChange,
}: MediaUploaderProps) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [registrationError, setRegistrationError] = useState('');
  const busyRef = useRef(false);
  const pendingMedia = useRef<UploadedMedia | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => {
    if ((!busy && !registrationError) || typeof window === 'undefined') return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy, registrationError]);

  const persistMedia = useCallback(async (media: UploadedMedia) => {
    pendingMedia.current = media;
    busyRef.current = true; setBusy(true); setRegistrationError('');
    try {
      await onUploaded(media);
      pendingMedia.current = null;
    } catch (error) {
      setRegistrationError(error instanceof Error ? error.message : 'Files uploaded, but their delivery record could not be saved. Retry saving below.');
    } finally { busyRef.current = false; setBusy(false); }
  }, [onUploaded]);

  const uploadOne = useCallback(
    async (item: UploadItem): Promise<{ url: string; key: string } | null> => {
      const key = `${keyPrefix.replace(/\/+$/, '')}/${item.id}_${safeName(item.file.name)}`;
      const contentType = item.file.type || 'application/octet-stream';

      const presignRes = await fetch('/api/r2/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          key,
          contentType,
          contentLength: item.file.size,
        }),
      });
      if (!presignRes.ok) {
        const body = await presignRes.json().catch(() => ({}));
        throw new Error(body.error ?? 'Could not prepare the upload');
      }
      const { uploadUrl, publicUrl, key: finalKey } =
        (await presignRes.json()) as PresignResponse;

      // XHR rather than fetch so we get real upload progress, which matters
      // when a single wedding film is several hundred megabytes.
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl, true);
        xhr.setRequestHeader('Content-Type', contentType);
        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) return;
          const pct = Math.round((e.loaded / e.total) * 100);
          setItems((prev) =>
            prev.map((i) => (i.id === item.id ? { ...i, progress: pct } : i)),
          );
        };
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(new Error(`Upload failed (${xhr.status})`));
        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.send(item.file);
      });

      return { url: publicUrl, key: finalKey };
    },
    [keyPrefix],
  );

  const runQueue = useCallback(
    async (queued: UploadItem[]) => {
      if (busyRef.current || pendingMedia.current) return;
      busyRef.current = true;
      setBusy(true);
      const photoUrls: string[] = [];
      const videoUrls: string[] = [];
      const keys: string[] = [];
      let totalBytes = 0;

      let cursor = 0;
      async function worker() {
        while (cursor < queued.length) {
          const item = queued[cursor++];
          setItems((prev) =>
            prev.map((i) =>
              i.id === item.id ? { ...i, state: 'uploading' } : i,
            ),
          );
          try {
            const result = await uploadOne(item);
            if (result) {
              if (isVideo(item.file)) videoUrls.push(result.url);
              else photoUrls.push(result.url);
              keys.push(result.key);
              totalBytes += item.file.size;
            }
            setItems((prev) =>
              prev.map((i) =>
                i.id === item.id
                  ? { ...i, state: 'done', progress: 100, publicUrl: result?.url }
                  : i,
              ),
            );
          } catch (err) {
            setItems((prev) =>
              prev.map((i) =>
                i.id === item.id
                  ? {
                      ...i,
                      state: 'error',
                      error:
                        err instanceof Error ? err.message : 'Upload failed',
                    }
                  : i,
              ),
            );
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(concurrency, queued.length) }, worker),
      );

      if (photoUrls.length > 0 || videoUrls.length > 0) {
        await persistMedia({ photoUrls, videoUrls, keys, totalBytes });
      } else { busyRef.current = false; setBusy(false); }
    },
    [concurrency, persistMedia, uploadOne],
  );

  function addFiles(files: FileList | null) {
    if (busyRef.current || pendingMedia.current) return;
    if (!files || files.length === 0) return;
    const next: UploadItem[] = [];
    Array.from(files).forEach((file, idx) => {
      const id = crypto.randomUUID();
      const max = maxBytesForFile(file);
      if (file.size > max) {
        next.push({
          id,
          file,
          state: 'error',
          progress: 0,
          error: `Too large (max ${humanSize(max)} for this type)`,
        });
        return;
      }
      next.push({
        id,
        file,
        state: 'queued',
        progress: 0,
      });
    });
    setItems((prev) => [...prev, ...next]);
    const queued = next.filter((item) => item.state === 'queued');
    if (queued.length > 0) void runQueue(queued);
  }

  const doneCount = items.filter((i) => i.state === 'done').length;
  const errorCount = items.filter((i) => i.state === 'error').length;

  return (
    <div className="space-y-[10px]">
      <div
        role="button"
        tabIndex={busy || registrationError ? -1 : 0}
        aria-label="Choose photos and videos to upload"
        aria-disabled={busy || !!registrationError}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !busy && !registrationError) { e.preventDefault(); inputRef.current?.click(); } }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        onClick={() => { if (!busy && !registrationError) inputRef.current?.click(); }}
        className={`flex flex-col items-center justify-center gap-[8px] rounded-lg border border-dashed px-4 py-[26px] cursor-pointer transition-colors ${
          dragging
            ? 'border-gold/60 bg-gold/[0.06]'
            : 'border-white/[0.14] bg-white/[0.02] hover:border-gold/35'
        }`}
      >
        <UploadCloud className="w-[20px] h-[20px] text-gold" />
        <p className="text-[12.5px] text-[#F5F2EA] font-medium">
          Drop photos and videos here, or click to choose
        </p>
        <p className="text-[11px] text-[#8A8A95]">
          Photos up to 50 MB, films up to 2 GB. They upload straight to storage.
        </p>
      </div>

      <input
        disabled={busy || !!registrationError}
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {registrationError && <div role="alert" className="rounded-lg border border-red-400/30 p-3 text-sm text-red-300"><p>Files reached storage, but the delivery record was not saved: {registrationError}</p><button type="button" disabled={busy} className="mt-2 underline" onClick={() => { if (pendingMedia.current) void persistMedia(pendingMedia.current); }}>Retry saving delivery</button><p className="mt-2 text-xs">Keep this page open. Retrying saves the uploaded files without uploading them again.</p></div>}

      {items.length > 0 && (
        <div className="space-y-[6px]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#A1A1AC]">
              {busy
                ? `Uploading… ${doneCount} of ${items.length} done`
                : `${doneCount} of ${items.length} uploaded`}
              {errorCount > 0 && (
                <span className="text-error"> · {errorCount} failed</span>
              )}
            </span>
            {!busy && !registrationError && (
              <button
                type="button"
                onClick={() => setItems([])}
                className="text-[#8A8A95] hover:text-[#F5F2EA]"
              >
                Clear list
              </button>
            )}
          </div>
          {!busy && !registrationError && errorCount > 0 && <button type="button" className="text-sm text-gold underline" onClick={() => { void runQueue(items.filter(item => item.state === 'error' && item.file.size <= maxBytesForFile(item.file))); }}>Retry failed uploads</button>}

          <div className="max-h-[190px] overflow-y-auto space-y-[4px] pr-1">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-[8px] px-[10px] py-[7px] rounded-md bg-white/[0.02] border border-white/[0.05]"
              >
                <span className="shrink-0">
                  {item.state === 'done' ? (
                    <CheckCircle2 className="w-[13px] h-[13px] text-success" />
                  ) : item.state === 'error' ? (
                    <AlertCircle className="w-[13px] h-[13px] text-error" />
                  ) : item.state === 'uploading' ? (
                    <Loader2 className="w-[13px] h-[13px] text-gold animate-spin" />
                  ) : (
                    <X className="w-[13px] h-[13px] text-[#8A8A95]" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[#F5F2EA] truncate">
                      {item.file.name}
                    </span>
                    <span className="text-[10px] text-[#8A8A95] tabular-nums shrink-0">
                      {item.state === 'error'
                        ? item.error
                        : item.state === 'uploading'
                          ? `${item.progress}%`
                          : humanSize(item.file.size)}
                    </span>
                  </div>
                  {item.state === 'uploading' && (
                    <div className="h-[3px] mt-[4px] rounded bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full bg-gold transition-all"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
