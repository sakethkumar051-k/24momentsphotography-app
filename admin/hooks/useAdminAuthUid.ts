'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { clientAuth } from '@/lib/firebase-client';

/**
 * `undefined` while persistence is restoring; then the signed-in uid or `null`.
 * Use `uid != null` before running Firestore queries that require auth.
 */
export function useAdminAuthUid(): string | null | undefined {
  const [uid, setUid] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, (user) => {
      setUid(user?.uid ?? null);
    });
    return unsub;
  }, []);

  return uid;
}
