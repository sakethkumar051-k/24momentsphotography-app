import Constants, { ExecutionEnvironment } from 'expo-constants';

/** Expo Go from the App Store / Play Store — no custom native modules (e.g. @react-native-firebase). */
export function isExpoGo(): boolean {
  try {
    return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  } catch {
    return false;
  }
}
