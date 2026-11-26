import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';
import { adminDb } from '@/lib/firebase-admin';

export const metadata: Metadata = {
  title: 'Help and support — Team 24 Moments',
  description: 'How to contact Team 24 Moments about the Team24Moments app.',
};

export const revalidate = 3600;

type StudioContact = { name?: string; phone?: string; whatsapp?: string; email?: string; hours?: string };

async function studioContact(): Promise<StudioContact> {
  try {
    const snap = await adminDb.collection('settings').doc('studio').get();
    return (snap.data() as StudioContact) ?? {};
  } catch {
    return {};
  }
}

const link = 'text-[#C9A84C] underline underline-offset-2';

export default async function HelpPage() {
  const c = await studioContact();
  // Fallback is the studio support line, so the store support page always has a real contact.
  const SUPPORT_PHONE = '+91 95026 00137';
  const placeholder = (v?: string) => !v?.trim() || v.replace(/\D/g, '').endsWith('9876543210');
  const phone = placeholder(c.phone) ? SUPPORT_PHONE : c.phone!.trim();
  const whatsapp = (placeholder(c.whatsapp) ? phone : c.whatsapp!).replace(/[^\d]/g, '');
  const email = c.email?.trim();

  return (
    <LegalPage title="Help and support" updated="27 November 2026">
      <p>
        Team24Moments is the app of Team 24 Moments Photography. For help with a booking,
        a wedding, a payment, your photos or your account, contact the studio.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Contact the studio</h2>
      <ul className="list-disc pl-5 space-y-2">
        {phone ? <li>Phone: <a className={link} href={`tel:${phone}`}>{phone}</a></li> : null}
        {whatsapp ? <li>WhatsApp: <a className={link} href={`https://wa.me/${whatsapp}`}>Message us</a></li> : null}
        {email ? <li>Email: <a className={link} href={`mailto:${email}`}>{email}</a></li> : null}
        <li>In the app: open your booking or wedding and tap Message the studio.</li>
        <li>Hours: {c.hours?.trim() || 'Every day, 9 AM to 8 PM'}</li>
      </ul>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Common questions</h2>
      <ul className="list-disc pl-5 space-y-2">
        <li><strong>How do I pay?</strong> Pay the studio directly by cash or UPI. The app shows what you have paid and what is left.</li>
        <li><strong>Where are my photos?</strong> When the studio delivers them you get a notification, and they appear in your booking or wedding.</li>
        <li><strong>I forgot my password.</strong> On the sign-in screen tap Forgot password.</li>
        <li><strong>I am on the studio team and cannot sign in.</strong> Ask the studio admin to check your account.</li>
        <li>
          <strong>How do I delete my account?</strong> In the app go to Profile, then Delete account,
          or use <a className={link} href="/delete-account">this page</a>.
        </li>
      </ul>

      <p>
        <a className={link} href="/privacy">Privacy policy</a> ·{' '}
        <a className={link} href="/terms">Terms of service</a>
      </p>
    </LegalPage>
  );
}
