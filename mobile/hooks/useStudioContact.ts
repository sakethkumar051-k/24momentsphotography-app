import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';

import { db } from '../lib/firebase';
import { STUDIO_FALLBACK } from '../constants';

export interface StudioContact {
  name: string;
  phone: string;
  whatsapp: string;
  hours: string;
  ownerName?: string;
  aboutText?: string;
}

/**
 * Studio phone / WhatsApp shown on every "I'm stuck" affordance. Editable by
 * the admin in `settings/studio` so the number can change without an app
 * release; falls back to build-time env values.
 */
export function useStudioContact(): StudioContact {
  const { data } = useQuery<StudioContact>({
    queryKey: ['studioContact'],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'studio'));
        const raw = snap.exists() ? (snap.data() as Partial<StudioContact>) : {};
        return {
          name: raw.name || STUDIO_FALLBACK.name,
          phone: raw.phone || STUDIO_FALLBACK.phone,
          whatsapp: raw.whatsapp || raw.phone || STUDIO_FALLBACK.whatsapp,
          hours: raw.hours || STUDIO_FALLBACK.hours,
          ownerName: typeof raw.ownerName === 'string' ? raw.ownerName.trim() : '',
          aboutText: typeof raw.aboutText === 'string' ? raw.aboutText.trim() : '',
        };
      } catch {
        return { ...STUDIO_FALLBACK };
      }
    },
  });

  return data ?? { ...STUDIO_FALLBACK };
}
