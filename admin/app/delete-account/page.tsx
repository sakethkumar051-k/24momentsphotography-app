import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';
import DeleteAccountForm from './DeleteAccountForm';

export const metadata: Metadata = {
  title: 'Delete your account - Team24Moments',
  description: 'Delete your Team24Moments customer account without installing the app.',
};

export default function DeleteAccountPage() {
  return <LegalPage title="Delete your account" updated="30 October 2026">
    <p>You can delete your Team24Moments customer account here or open this page from Profile in the app.</p>
    <p>Deletion removes sign-in access, profile contacts, device tokens, associated alerts, conversations, feedback, change requests and delivery links. Customer contact copies in studio jobs are anonymized. You will lose access to bookings and delivered media in the app.</p>
    <p>Minimal contract, payment, job-date and crew work records remain where needed for existing services, accounting or disputes. Deleting your account does not cancel a shoot or change an amount owed. For retention questions or review of a record, use the contact details on the <a className="text-gold underline" href="https://www.team24momentsphotography.in">studio website</a>.</p>
    <p>Sign in below to confirm ownership. Sign-in removal normally completes immediately. Personal-data cleanup is retryable if interrupted. Stored media deletion is queued while storage is unavailable; externally hosted media requires studio follow-up. Copies already saved to your phone or shared outside the service are not removed from those devices.</p>
    <DeleteAccountForm />
  </LegalPage>;
}
