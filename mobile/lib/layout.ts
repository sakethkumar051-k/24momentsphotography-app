import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Shared phone layout. Keeps cards, type, and the tab bar from colliding. */
export function useScreenLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 380;
  const pad = compact ? 16 : 20;
  const tabClear = Math.max(insets.bottom - 2, 4) + (compact ? 70 : 78);
  return {
    width,
    height,
    compact,
    pad,
    tabClear,
    maxContent: Math.min(width, 520),
  };
}
