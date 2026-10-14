/** Restrict local QA routing to disposable Firebase emulator projects. */
export function emulatorHost(projectId: string | undefined, host: string | undefined): string | null {
  if (!host) return null;
  if (!projectId?.startsWith('demo-')) {
    throw new Error('Firebase emulator routing requires a demo project');
  }
  if (!['127.0.0.1', 'localhost', '10.0.2.2'].includes(host)) {
    throw new Error('Firebase emulator routing requires a local host');
  }
  return host;
}

export function assertQaSeedTarget(
  projectId: string | undefined,
  authEndpoint: string | undefined,
  firestoreEndpoint: string | undefined,
): void {
  if (!projectId?.startsWith('demo-')) throw new Error('QA seeding requires a demo project');
  if (!authEndpoint || !/^(127\.0\.0\.1|localhost):9099$/.test(authEndpoint)) {
    throw new Error('QA seeding requires the local Auth emulator on port 9099');
  }
  if (!firestoreEndpoint || !/^(127\.0\.0\.1|localhost):8080$/.test(firestoreEndpoint)) {
    throw new Error('QA seeding requires the local Firestore emulator on port 8080');
  }
}

export function assertQaStorageTarget(projectId: string | undefined, storageEndpoint: string | undefined): void {
  if (!projectId?.startsWith('demo-')) throw new Error('QA storage seeding requires a demo project');
  if (!storageEndpoint || !/^(127\.0\.0\.1|localhost):9199$/.test(storageEndpoint)) {
    throw new Error('QA storage seeding requires the local Storage emulator on port 9199');
  }
}
