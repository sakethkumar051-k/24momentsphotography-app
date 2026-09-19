'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { clientAuth, clientDb } from '@/lib/firebase-client';
import { emailError } from '@/lib/validators';
import { Lock, Mail } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const mailErr = emailError(email);
    if (mailErr) {
      setError(mailErr);
      return;
    }
    if (!password) {
      setError('Enter your password');
      return;
    }
    setLoading(true);

    try {
      const cred = await signInWithEmailAndPassword(clientAuth, email.trim(), password);
      const idToken = await cred.user.getIdToken();

      const userDoc = await getDoc(doc(clientDb, 'users', cred.user.uid));
      if (!userDoc.exists() || userDoc.data()?.role !== 'admin') {
        setError('Access denied. Admin privileges required.');
        await clientAuth.signOut();
        setLoading(false);
        return;
      }

      const sessionRes = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (!sessionRes.ok) {
        const data = await sessionRes.json().catch(() => ({}));
        setError(data.error || 'Failed to create session.');
        await clientAuth.signOut();
        setLoading(false);
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Invalid email or password.');
      } else if (code === 'auth/user-not-found') {
        setError('No account found with this email.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many attempts. Please try again later.');
      } else {
        setError('Sign in failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#070706]">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 80% 50% at 50% -10%, rgba(201,168,76,0.22), transparent 55%), radial-gradient(ellipse 40% 40% at 100% 100%, rgba(201,168,76,0.08), transparent 50%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-6 opacity-40"
        aria-hidden
        style={{
          background:
            'repeating-linear-gradient(180deg, transparent 0 10px, rgba(201,168,76,0.35) 10px 12px, transparent 12px 22px)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-6 opacity-40"
        aria-hidden
        style={{
          background:
            'repeating-linear-gradient(180deg, transparent 0 10px, rgba(201,168,76,0.35) 10px 12px, transparent 12px 22px)',
        }}
      />

      <div className="relative z-10 min-h-screen flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-[420px] animate-fade-in">
          <div className="text-center mb-10">
            <img
              src="/brand-logo.png"
              alt="Team 24 Moments Photography"
              className="mx-auto mb-6 w-[168px] h-auto"
            />
            <p className="font-serif italic text-[17px] text-[#E8DCC4]/80">
              Studio administration
            </p>
            <div className="mx-auto mt-5 h-px w-16 bg-gold/50" />
          </div>

          <form
            onSubmit={handleLogin}
            className="relative px-8 py-9 space-y-6"
            style={{
              background: 'rgba(16,16,14,0.88)',
              border: '1px solid rgba(201,168,76,0.22)',
              boxShadow: '0 30px 80px rgba(0,0,0,0.55)',
            }}
          >
            <div
              className="pointer-events-none absolute inset-[6px] border border-gold/10"
              aria-hidden
            />
            <div>
              <h2 className="font-display text-[22px] font-semibold text-[#F5F2EA] tracking-[-0.3px]">
                Welcome back
              </h2>
              <p className="text-[13px] text-[#8A8A95] mt-1">
                Sign in to record bookings, cash, and deliveries.
              </p>
            </div>

            {error && (
              <div className="bg-error/10 border border-error/30 rounded-lg px-4 py-3 text-sm text-error animate-fade-in">
                {error}
              </div>
            )}

            <div className="space-y-4">
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#55555F]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="studio@team24momentsphotography.in"
                  required
                  className="input-base pl-11 bg-[#0C0C0B] border-white/10"
                />
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#55555F]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="input-base pl-11 bg-[#0C0C0B] border-white/10"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-lg font-semibold text-[#1a1408] bg-[#C9A84C] hover:bg-[#E8C97A] transition-colors disabled:opacity-50"
            >
              {loading ? 'Signing in…' : 'Enter the studio'}
            </button>
          </form>

          <p className="text-center text-[11px] text-[#55555F] mt-8 tracking-[0.18em] uppercase">
            Team 24 Moments Photography
          </p>
          <p className="text-center text-xs text-[#55555F] mt-3 space-x-3">
            <a href="/privacy" className="hover:text-gold">Privacy</a>
            <span>·</span>
            <a href="/terms" className="hover:text-gold">Terms</a>
          </p>
        </div>
      </div>
    </div>
  );
}
