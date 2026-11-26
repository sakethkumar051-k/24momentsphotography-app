'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { clientAuth, clientDb } from '@/lib/firebase-client';
import { emailError } from '@/lib/validators';
import { Lock, Mail, Eye, EyeOff, Camera } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [sendingReset, setSendingReset] = useState(false);

  async function handleForgotPassword() {
    setError('');
    setNotice('');
    const mailErr = emailError(email);
    if (mailErr) {
      setError('Type your email address above, then tap Forgot password.');
      return;
    }
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(clientAuth, email.trim());
      setNotice(`If ${email.trim()} has a studio account, a reset link is on its way. Check your inbox and spam folder.`);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found' || code === 'auth/invalid-email') {
        // Same message as success so the page never reveals which emails have accounts.
        setNotice(`If ${email.trim()} has a studio account, a reset link is on its way. Check your inbox and spam folder.`);
      } else if (code === 'auth/too-many-requests') {
        setError('Too many reset requests. Please wait a few minutes and try again.');
      } else {
        setError('Could not send the reset email. Check your connection and try again.');
      }
    } finally {
      setSendingReset(false);
    }
  }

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
    <div className="studio-login">
      <section className="studio-login-story"><a href="/login" className="studio-brand"><span className="studio-monogram">24<span>●</span></span><span><strong>Moments</strong><small>YOUR STUDIO DESK</small></span></a><div><span className="studio-kicker">LESS ADMIN. MORE MOMENTS.</span><h1>A simpler day<br />at the <em>studio.</em></h1><p>Your bookings, your people, your next step.<br />All together in a space that makes sense.</p><div className="studio-login-illustration"><Camera size={70} strokeWidth={1} /><span>Every great moment<br />starts with a little care.</span></div></div><small>TEAM 24 MOMENTS PHOTOGRAPHY</small></section>
      <section className="studio-login-form"><form onSubmit={handleLogin}><span className="studio-kicker">WELCOME BACK</span><h2>Let’s get to work.</h2><p>Sign in to your studio desk.</p>{error && <div className="studio-error" role="alert">{error}</div>}{notice && <div className="studio-notice" role="status">{notice}</div>}<label htmlFor="login-email">Email address</label><div className="studio-login-input"><Mail size={19} /><input id="login-email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="Your studio email" required /></div><label htmlFor="login-password">Password</label><div className="studio-login-input"><Lock size={19} /><input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></div><div className="studio-login-forgot"><button type="button" onClick={handleForgotPassword} disabled={sendingReset}>{sendingReset ? 'Sending reset link…' : 'Forgot password?'}</button></div><button type="submit" disabled={loading} className="btn-primary w-full mt-7">{loading ? 'Signing in…' : 'Open my studio'}</button><p className="studio-login-hint">Use the email and password provided for your studio account.</p><div className="studio-login-legal"><a href="/privacy">Privacy policy</a><span>·</span><a href="/terms">Terms of use</a></div></form></section>
    </div>
  );
}
