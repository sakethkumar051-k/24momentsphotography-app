'use client';

import { useEffect, useState } from 'react';
import { getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, initializeAuth, inMemoryPersistence, getAuth, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { clientAuth } from '@/lib/firebase-client';
import { emulatorHost } from '@/lib/emulator-target';

function accountAuth() {
  // Account management must not replace a studio admin's browser session.
  const existing = getApps().find(app => app.name === 'account-management');
  if (existing) return getAuth(existing);
  const app = initializeApp(clientAuth.app.options, 'account-management');
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  const host = emulatorHost(app.options.projectId, process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST);
  if (host) connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  return auth;
}

export default function DeleteAccountForm() {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');
  const [retryToken, setRetryToken] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !confirmed || busy) return;
    setBusy(true); setMessage('');
    try {
      const auth = accountAuth();
      const token = retryToken || await (await signInWithEmailAndPassword(auth, email.trim(), password)).user.getIdToken(true);
      setRetryToken(token);
      const response = await fetch('/api/account/delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirmation: 'DELETE' }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) setRetryToken(null);
        throw new Error(result.error || 'Could not finish deletion. Please retry.');
      }
      await signOut(auth);
      setRetryToken(null); setDone(true);
    } catch (error) {
      const code = (error as { code?: string }).code || '';
      setMessage(code.startsWith('auth/') ? 'Sign-in failed. Check your email and password, or reset your password below.' : error instanceof Error ? error.message : 'Could not connect. Please retry.');
    } finally {
      setPassword(''); setBusy(false);
    }
  }

  async function resetPassword() {
    if (!email.trim()) { setMessage('Enter your account email first.'); return; }
    setBusy(true);
    try {
      await sendPasswordResetEmail(accountAuth(), email.trim());
      setMessage('If an account uses that email, a password reset link has been sent. Check inbox and spam.');
    } catch { setMessage('Could not send the reset link. Please try again later.'); }
    finally { setBusy(false); }
  }

  if (done) return <div role="status" className="rounded-xl border border-emerald-500/40 p-6"><h2 className="text-xl font-semibold">Your account has been deleted</h2><p className="mt-2">Your sign-in, profile details and saved alerts have been removed.</p></div>;
  return <form onSubmit={submit} className="space-y-5 rounded-xl border border-white/15 bg-white/5 p-6">
    <h2 className="text-xl font-semibold">Confirm account deletion</h2>
    {message && <p role="status" className="rounded-lg border border-gold/30 p-3 text-sm">{message}</p>}
    <div><label htmlFor="deletion-email" className="block text-sm">Account email</label><input id="deletion-email" className="input-base mt-1 w-full" type="email" autoComplete="username" value={email} onChange={event => { setEmail(event.target.value); setRetryToken(null); }} required disabled={busy || !ready} /></div>
    {!retryToken && <div><label htmlFor="deletion-password" className="block text-sm">Password</label><input id="deletion-password" className="input-base mt-1 w-full" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required disabled={busy || !ready} /></div>}
    <label className="flex items-start gap-3 text-sm"><input className="mt-2" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy || !ready} required /><span>I understand that my sign-in and profile will be permanently deleted and I will lose app access.</span></label>
    <button className="btn-primary w-full" type="submit" disabled={busy || !ready || !confirmed}>{busy ? 'Deleting account…' : retryToken ? 'Retry deletion' : 'Permanently delete my account'}</button>
    <button className="text-sm text-gold underline" type="button" disabled={busy || !ready} onClick={() => { void resetPassword(); }}>Reset password</button>
  </form>;
}
