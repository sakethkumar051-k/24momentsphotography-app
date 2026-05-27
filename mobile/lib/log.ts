/**
 * Production-safe logger.
 *
 * - In dev (`__DEV__ === true`), logs to console.
 * - In production, swallows logs to keep crash reports clean.
 *   When Firebase Crashlytics is wired up (P1), `error()` will also
 *   forward to `crashlytics().recordError(err)` for the release builds.
 */

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

export const log = {
  info(...args: unknown[]) {
    if (isDev) console.log(...args);
  },
  warn(...args: unknown[]) {
    if (isDev) console.warn(...args);
    // TODO: forward to crashlytics().log(...) once wired
  },
  error(...args: unknown[]) {
    if (isDev) console.error(...args);
    // TODO: forward to crashlytics().recordError(args[0] instanceof Error ? args[0] : new Error(String(args[0])))
  },
};
