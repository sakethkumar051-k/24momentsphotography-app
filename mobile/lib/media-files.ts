import * as FileSystem from 'expo-file-system/legacy';

export async function removeMediaFile(uri: string): Promise<void> {
  try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch { /* Temporary-file cleanup must not turn a saved photo into a failure. */ }
}

/** Expired or unavailable delivery links must never be saved as image files. */
export async function downloadMediaFile(url: string, filename: string): Promise<string> {
  const directory = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!directory) throw new Error('Storage is not available on this device.');
  const destination = `${directory}${filename}`;
  try {
    const result = await FileSystem.downloadAsync(url, destination);
    if (result.status < 200 || result.status >= 300) throw new Error(`Could not download this photo (${result.status}). Please try again or ask the studio to refresh the link.`);
    return result.uri;
  } catch (error) { await removeMediaFile(destination); throw error; }
}
