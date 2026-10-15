import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';
import DeleteAccountForm from './DeleteAccountForm';

export const metadata: Metadata = {
  title: 'Delete your account - Team24Moments',
  description: 'Delete your Team24Moments customer account without installing the app.',
};

export default function DeleteAccountPage() {
  return <LegalPage title="Delete your account" updated="15 October 2026">
    <p>You can delete your Team24Moments customer account here or open this page from Profile in the app.</p>
    <p>Deletion removes your sign-in account, profile contact details, device notification token and saved alerts. You will lose access to your bookings and delivered media in the app.</p>
    <p>Past booking, payment, conversation and delivered-media records remain with the studio for its service and accounting records. Deleting your app account does not cancel a shoot or change an amount owed. For questions about those studio records, use the contact details on the <a className="text-gold underline" href="https://www.team24momentsphotography.in">studio website</a>.</p>
    <p>Sign in below to confirm ownership. Deletion normally finishes immediately. If cleanup is interrupted, the request stays available to the studio for completion.</p>
    <DeleteAccountForm />
  </LegalPage>;
}
