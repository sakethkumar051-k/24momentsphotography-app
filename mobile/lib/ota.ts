/**
 * Apply an EAS Update (JS/assets only) on a store or preview binary.
 * Native changes still need a new App Store / Play build.
 *
 * Skipped in Metro (__DEV__) and Expo Go. Reloads once a new bundle is
 * downloaded so the user does not have to kill the app twice.
 */
import * as Updates from 'expo-updates';

import { isExpoGo } from './expoRuntime';
import { log } from './log';

export async function applyOtaIfAvailable(): Promise<void> {
  if (__DEV__ || isExpoGo()) return;
  if (!Updates.isEnabled) return;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return;
    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      await Updates.reloadAsync();
    }
  } catch (err) {
    log.info('ota check failed', err);
  }
}
