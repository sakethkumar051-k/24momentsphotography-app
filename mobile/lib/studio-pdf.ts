import { getAuth } from 'firebase/auth';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import { log } from './log';
import { friendlyErrorMessage } from './callFn';

function apiBase(): string {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl) {
    log.warn('EXPO_PUBLIC_API_BASE_URL is not configured. Set it in mobile/.env and restart Expo.');
    throw new Error('Could not reach the studio. Check your internet connection and try again.');
  }
  return baseUrl.replace(/\/$/, '');
}

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';
  if (/ngrok/i.test(baseUrl)) {
    headers['ngrok-skip-browser-warning'] = '1';
  }
  const user = getAuth().currentUser;
  if (user) {
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  return headers;
}

async function downloadPdf(pathAndQuery: string, filename: string): Promise<void> {
  const url = `${apiBase()}${pathAndQuery}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: await authHeaders() });
  } catch (err) {
    log.warn('pdf download network error', err);
    throw new Error('Could not reach the studio. Check your internet connection and try again.');
  }
  if (!res.ok) {
    let message: string | undefined;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      /* keep default */
    }
    throw new Error(friendlyErrorMessage(res.status, message));
  }
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = globalThis.btoa(binary);
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) throw new Error('Storage is not available on this device.');
  const fileUri = `${dir}${filename}`;
  await FileSystem.writeAsStringAsync(fileUri, b64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/pdf',
      dialogTitle: filename,
      UTI: 'com.adobe.pdf',
    });
    return;
  }
  Alert.alert('Saved', 'The PDF is in the app cache. Sharing is not available on this device.');
}

export async function shareReceiptsPdf(
  parentType: 'booking' | 'wedding',
  parentId: string,
): Promise<void> {
  await downloadPdf(
    `/api/documents/receipts?parentType=${parentType}&parentId=${encodeURIComponent(parentId)}`,
    `receipt-${parentId.slice(0, 8)}.pdf`,
  );
}

export async function shareCertificatePdf(certificateId: string): Promise<void> {
  await downloadPdf(
    `/api/documents/certificates?certificateId=${encodeURIComponent(certificateId)}`,
    `certificate-${certificateId}.pdf`,
  );
}

export async function openStudioPdf(
  kind: 'receipt',
  args: {
    parentType?: 'booking' | 'wedding';
    parentId?: string;
  },
): Promise<void> {
  try {
    if (kind === 'receipt' && args.parentType && args.parentId) {
      await shareReceiptsPdf(args.parentType, args.parentId);
      return;
    }
    throw new Error('Nothing to download');
  } catch (err) {
    log.warn('openStudioPdf', err);
    Alert.alert(
      'Could not open PDF',
      err instanceof Error
        ? err.message
        : 'Please try again, or ask the studio to send it.',
    );
  }
}
