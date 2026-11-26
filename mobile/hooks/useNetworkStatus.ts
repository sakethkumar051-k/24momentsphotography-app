import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * Online-first studio app. When the device has no path to the internet we
 * show a native offline screen instead of a blank view.
 *
 * Uses a short HTTPS probe (no extra native module) so a store build does
 * not pick up unused network-permission libraries.
 */
async function probeInternet(): Promise<boolean> {
  const targets =
    Platform.OS === 'ios'
      ? [
          'https://www.apple.com/library/test/success.html',
          'https://clients3.google.com/generate_204',
        ]
      : [
          'https://clients3.google.com/generate_204',
          'https://www.gstatic.com/generate_204',
        ];
  for (const url of targets) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok || res.status === 204) return true;
    } catch {
      /* try next */
    }
  }
  return false;
}

const CONSECUTIVE_WINDOW_MS = 30_000;
const CONFIRM_DELAY_MS = 3_000;

export function useNetworkStatus() {
  const [online, setOnline] = useState(true);
  const [checking, setChecking] = useState(true);
  const failCount = useRef(0);
  const lastFailAt = useRef(0);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onlineRef = useRef(true);
  const refreshRef = useRef<() => Promise<boolean>>(async () => true);

  const refresh = useCallback(async () => {
    setChecking(true);
    const ok = await probeInternet();
    if (ok) {
      failCount.current = 0;
      lastFailAt.current = 0;
      onlineRef.current = true;
      setOnline(true);
    } else {
      // Misses only count as "consecutive" when they are close together;
      // two unrelated blips hours apart must not flip the app offline.
      const now = Date.now();
      if (now - lastFailAt.current > CONSECUTIVE_WINDOW_MS) failCount.current = 0;
      lastFailAt.current = now;
      failCount.current += 1;
      // Two consecutive misses avoids a single captive-portal blip
      // blanking the App Store review device.
      if (failCount.current >= 2) {
        onlineRef.current = false;
        setOnline(false);
      } else if (!confirmTimer.current) {
        // Confirm a single miss quickly instead of waiting for the next
        // foreground event.
        confirmTimer.current = setTimeout(() => {
          confirmTimer.current = null;
          void refreshRef.current();
        }, CONFIRM_DELAY_MS);
      }
    }
    setChecking(false);
    return ok;
  }, []);
  refreshRef.current = refresh;

  useEffect(() => {
    return () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = null;
    };
  }, []);

  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    const interval = setInterval(() => {
      if (!onlineRef.current) void refresh();
    }, 8000);
    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  return { online, checking, refresh };
}
