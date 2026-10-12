/** Restrict local QA routing to the disposable Firebase emulator project. */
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
