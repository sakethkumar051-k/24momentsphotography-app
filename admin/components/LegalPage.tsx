import Link from 'next/link';
import type { ReactNode } from 'react';

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen relative overflow-hidden">
      <div
        className="pointer-events-none absolute top-[-180px] left-1/2 -translate-x-1/2 w-[900px] h-[420px] rounded-full blur-[120px] opacity-50"
        style={{ background: 'radial-gradient(closest-side, rgba(201,168,76,0.22), rgba(201,168,76,0))' }}
      />
      <div className="relative z-10 mx-auto max-w-2xl px-6 py-16">
        <p className="text-[11px] tracking-[0.22em] uppercase text-gold/80">Team 24 Moments</p>
        <h1 className="mt-3 font-serif text-4xl text-[#F5F2EA]">{title}</h1>
        <p className="mt-2 text-sm text-[#A1A1AC]">Last updated {updated}</p>
        <div className="mt-10 space-y-6 text-[15px] leading-7 text-[#D6D3CB]">{children}</div>
        <p className="mt-14 text-sm text-[#A1A1AC]">
          <Link href="/login" className="text-gold hover:underline">
            Studio admin login
          </Link>
          {' · '}
          <Link href="/privacy" className="text-gold hover:underline">
            Privacy
          </Link>
          {' · '}
          <Link href="/terms" className="text-gold hover:underline">
            Terms
          </Link>
          {' · '}
          <Link href="/delete-account" className="text-gold hover:underline">Delete account</Link>
        </p>
      </div>
    </div>
  );
}
