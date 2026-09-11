/**
 * Production-safe logger.
 *
 * Dev: console. Release: Crashlytics (dev client / store build only).
 * Expo Go has no native Crashlytics module.
 */
import { isExpoGo } from './expoRuntime';

const isDev =
  typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

function record(err: unknown, asError: boolean) {
  if (isExpoGo()) return;
  void import('@react-native-firebase/crashlytics')
    .then((mod) => {
      const c = mod.default();
      if (asError) {
        c.recordError(err instanceof Error ? err : new Error(String(err)));
      } else {
        c.log(String(err));
      }
    })
    .catch(() => {
      /* native module missing in this binary */
    });
}

export const log = {
  info(...args: unknown[]) {
    if (isDev) console.log(...args);
  },
  warn(...args: unknown[]) {
    if (isDev) console.warn(...args);
    if (!isDev && args.length > 0) record(args[0], false);
  },
  error(...args: unknown[]) {
    if (isDev) console.error(...args);
    if (args.length > 0) record(args[0], true);
  },
};
