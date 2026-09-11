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

export function useNetworkStatus() {
  const [online, setOnline] = useState(true);
  const [checking, setChecking] = useState(true);
  const failCount = useRef(0);
  const onlineRef = useRef(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    const ok = await probeInternet();
    if (ok) {
      failCount.current = 0;
      onlineRef.current = true;
      setOnline(true);
    } else {
      failCount.current += 1;
      // Two consecutive misses avoids a single captive-portal blip
      // blanking the App Store review device.
      if (failCount.current >= 2) {
        onlineRef.current = false;
        setOnline(false);
      }
    }
    setChecking(false);
    return ok;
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
