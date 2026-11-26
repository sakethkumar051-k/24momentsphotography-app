'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { applyActionCode, checkActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { clientAuth } from '@/lib/firebase-client';
import { passwordError } from '@/lib/validators';

/**
 * Firebase sends every account email (password reset, email verification,
 * email change undo) to one "action URL". This page is that URL, so the
 * links open a Team 24 Moments page instead of Firebase's default one.
 */
type Phase = 'checking' | 'form' | 'saving' | 'done' | 'invalid';

const MIN_PASSWORD = 6;

function linkProblem(code: string | undefined): string {
  if (code === 'auth/expired-action-code') return 'This link has expired. Ask for a new one from the app or the studio login page.';
  if (code === 'auth/invalid-action-code') return 'This link has already been used or is not valid. Ask for a new one from the app or the studio login page.';
  if (code === 'auth/user-disabled') return 'This account is turned off. Please contact the studio.';
  if (code === 'auth/user-not-found') return 'This account no longer exists. Please contact the studio.';
  if (code === 'auth/network-request-failed') return 'Could not connect. Check your internet and reload this page.';
  return 'This link could not be opened. Ask for a new one from the app or the studio login page.';
}

export default function AccountActionForm() {
  const params = useSearchParams();
  const mode = params.get('mode') || 'resetPassword';
  const code = params.get('oobCode') || '';

  const [phase, setPhase] = useState<Phase>('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [doneText, setDoneText] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!code) {
        setError('This link is incomplete. Open the full link from your email, or ask for a new one.');
        setPhase('invalid');
        return;
      }
      try {
        if (mode === 'resetPassword') {
          const account = await verifyPasswordResetCode(clientAuth, code);
          if (cancelled) return;
          setEmail(account);
          setPhase('form');
        } else if (mode === 'verifyEmail') {
          await applyActionCode(clientAuth, code);
          if (cancelled) return;
          setDoneText('Your email address is confirmed. You can go back to the Team24Moments app.');
          setPhase('done');
        } else if (mode === 'recoverEmail') {
          const info = await checkActionCode(clientAuth, code);
          await applyActionCode(clientAuth, code);
          if (cancelled) return;
          const restored = info.data.email ? ` back to ${info.data.email}` : '';
          setDoneText(`Your sign-in email has been changed${restored}. If you did not ask for the change, reset your password now from the app.`);
          setPhase('done');
        } else {
          setError('This link is not supported. Please contact the studio.');
          setPhase('invalid');
        }
      } catch (err) {
        if (cancelled) return;
        setError(linkProblem((err as { code?: string }).code));
        setPhase('invalid');
      }
    }
    void run();
    return () => { cancelled = true; };
  }, [code, mode]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (phase !== 'form') return;
    setError('');
    const problem = passwordError(password, MIN_PASSWORD);
    if (problem) { setError(problem); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setPhase('saving');
    try {
      await confirmPasswordReset(clientAuth, code, password);
      setPassword(''); setConfirm('');
      setDoneText('Your password has been changed. Open the Team24Moments app (or the studio website) and sign in with your new password.');
      setPhase('done');
    } catch (err) {
      const c = (err as { code?: string }).code;
      if (c === 'auth/weak-password') {
        setError('That password is too easy to guess. Try a longer one.');
        setPhase('form');
      } else if (c === 'auth/network-request-failed') {
        setError('Could not connect. Check your internet and try again.');
        setPhase('form');
      } else {
        setError(linkProblem(c));
        setPhase('invalid');
      }
    }
  }

  const title = mode === 'resetPassword' ? 'Choose a new password' : mode === 'verifyEmail' ? 'Confirm your email' : 'Your account email';

  return (
    <div className="mt-3">
      <h1 className="font-serif text-4xl text-[#F5F2EA]">{phase === 'done' ? 'All done' : phase === 'invalid' ? 'Link not working' : title}</h1>

      {phase === 'checking' && <p className="mt-6 text-[15px] text-[#A1A1AC]">Checking your link…</p>}

      {phase === 'invalid' && (
        <div className="mt-6 space-y-6">
          <div className="studio-error" role="alert">{error}</div>
          <a href="/login" className="text-gold hover:underline text-sm">Go to studio login</a>
        </div>
      )}

      {phase === 'done' && (
        <div className="mt-6 space-y-6">
          <div className="studio-notice" role="status">{doneText}</div>
          <p className="text-sm text-[#A1A1AC]">You can close this page.</p>
        </div>
      )}

      {(phase === 'form' || phase === 'saving') && (
        <form onSubmit={submit} className="mt-6 studio-login-form !p-0 !block">
          <p className="text-[15px] text-[#A1A1AC]">For <strong className="text-[#F5F2EA]">{email}</strong></p>
          {error && <div className="studio-error" role="alert">{error}</div>}
          <label htmlFor="new-password">New password</label>
          <div className="studio-login-input">
            <Lock size={19} />
            <input id="new-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder={`At least ${MIN_PASSWORD} characters`} required />
            <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button>
          </div>
          <label htmlFor="confirm-password">Type it again</label>
          <div className="studio-login-input">
            <Lock size={19} />
            <input id="confirm-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Same password" required />
          </div>
          <button type="submit" disabled={phase === 'saving'} className="btn-primary w-full mt-7">{phase === 'saving' ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}

      <p className="mt-14 text-sm text-[#A1A1AC]">
        <a href="/help" className="text-gold hover:underline">Need help?</a>{' · '}
        <a href="/privacy" className="text-gold hover:underline">Privacy</a>
      </p>
    </div>
  );
}
