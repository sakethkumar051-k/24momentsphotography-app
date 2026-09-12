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
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      {/* Ambient gold glow */}
      <div className="pointer-events-none absolute top-[-200px] left-1/2 -translate-x-1/2 w-[900px] h-[520px] rounded-full blur-[120px] opacity-60"
        style={{ background: 'radial-gradient(closest-side, rgba(201,168,76,0.32), rgba(201,168,76,0))' }}
      />
      <div className="pointer-events-none absolute bottom-[-150px] right-[-150px] w-[480px] h-[480px] rounded-full blur-[100px] opacity-50"
        style={{ background: 'radial-gradient(closest-side, rgba(139,92,246,0.16), rgba(0,0,0,0))' }}
      />

      <div className="relative z-10 w-full max-w-md px-6 animate-fade-in">
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="relative inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-[#E8C97A] via-[#C9A84C] to-[#A88830] shadow-2xl shadow-[#C9A84C]/30 mb-5 overflow-hidden">
            <span className="text-3xl font-black text-[#0D0D14] relative z-10">24</span>
            <div className="absolute inset-0"
              style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 50%)' }} />
          </div>
          <h1 className="text-2xl font-bold tracking-[0.15em] text-white/90">
            TEAM <span className="text-gold">MOMENTS</span>
          </h1>
          <p className="text-xs text-gray-500 mt-2 tracking-[0.2em] uppercase">
            Studio · Administration
          </p>
        </div>

        {/* Login card */}
        <form
          onSubmit={handleLogin}
          className="glass-elevated p-8 space-y-6"
        >
          <div>
            <h2 className="text-xl font-semibold text-white">Welcome back</h2>
            <p className="text-sm text-gray-400 mt-1">Sign in to your admin account</p>
          </div>

          {error && (
            <div className="bg-error/10 border border-error/30 rounded-lg px-4 py-3 text-sm text-error animate-fade-in">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="studio@team24momentsphotography.in"
                required
                className="input-base pl-11"
              />
            </div>

            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="input-base pl-11"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-gold w-full disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-navy/30 border-t-navy rounded-full animate-spin" />
                Signing in…
              </span>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <p className="text-center text-xs text-gray-600 mt-8">
          Team 24 Moments Photography &copy; {new Date().getFullYear()}
        </p>
        <p className="text-center text-xs text-gray-600 mt-3 space-x-3">
          <a href="/privacy" className="hover:text-gold">Privacy</a>
          <span>·</span>
          <a href="/terms" className="hover:text-gold">Terms</a>
        </p>
      </div>
    </div>
  );
}
