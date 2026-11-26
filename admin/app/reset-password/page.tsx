import type { Metadata } from 'next';
import { Suspense } from 'react';
import AccountActionForm from './AccountActionForm';

export const metadata: Metadata = {
  title: 'Reset your password — Team 24 Moments',
  description: 'Choose a new password for your Team24Moments account.',
  robots: { index: false },
};

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen relative overflow-hidden">
      <div
        className="pointer-events-none absolute top-[-180px] left-1/2 -translate-x-1/2 w-[900px] h-[420px] rounded-full blur-[120px] opacity-50"
        style={{ background: 'radial-gradient(closest-side, rgba(201,168,76,0.22), rgba(201,168,76,0))' }}
      />
      <main className="relative z-10 mx-auto max-w-md px-6 py-16">
        <p className="text-[11px] tracking-[0.22em] uppercase text-gold/80">Team 24 Moments</p>
        <Suspense fallback={<p className="mt-10 text-[#A1A1AC]">Loading…</p>}>
          <AccountActionForm />
        </Suspense>
      </main>
    </div>
  );
}
