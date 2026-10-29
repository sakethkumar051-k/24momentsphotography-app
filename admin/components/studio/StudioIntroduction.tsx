'use client';

import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';

export default function StudioIntroduction() {
  const uid = useAdminAuthUid();
  const { data } = useQuery({
    queryKey: ['studio-introduction', uid],
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => {
      const snapshot = await getDoc(doc(clientDb, 'settings', 'studio'));
      const value = snapshot.data();
      return {
        name: typeof value?.ownerName === 'string' ? value.ownerName.trim() : '',
        about: typeof value?.aboutText === 'string' ? value.aboutText.trim() : '',
      };
    },
  });
  if (!data?.about) return null;
  return <section className="panel p-5 mb-6" aria-label="About the studio owner">
    <span className="studio-kicker">BEHIND THE CAMERA</span>
    <h2 className="font-display text-xl mt-2">{data.name || 'About the studio'}</h2>
    <p className="text-sm leading-6 text-[#A1A1AC] mt-2 whitespace-pre-wrap break-words">{data.about}</p>
  </section>;
}
