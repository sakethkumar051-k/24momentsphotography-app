import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy — Team 24 Moments',
  description: 'How Team 24 Moments collects and uses information in the studio app.',
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="15 October 2026">
      <p>
        Team 24 Moments Photography (“we”, “the studio”) operates the Team24Moments
        mobile app and the studio admin site at admin.team24momentsphotography.in.
        This policy explains what information we collect and why.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Who this is for</h2>
      <p>
        Customers booking in-person photography or videography, crew on assigned
        shoots, and studio staff who run jobs.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Information we collect</h2>
      <ul className="list-disc pl-5 space-y-2">
        <li>Account details: name, email, phone number, and role (customer, crew, or admin).</li>
        <li>Booking and job details: session type, dates, venue notes, quotations, and cash amounts due.</li>
        <li>Messages between the customer and the studio about a booking.</li>
        <li>Photographs and video from a completed session, so we can deliver the work.</li>
        <li>A push-notification token so we can send job and booking updates on the device you signed in on.</li>
        <li>
          Location, only for photographers and videographers, and only while they
          are checked in on an assigned shoot, so the studio can confirm they
          arrived at the venue. We do not use location for advertising.
        </li>
      </ul>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Payments</h2>
      <p>
        Studio fees are collected in cash at the studio or venue. The app does
        not take card, UPI, or other online payments. Studio staff may record
        that a cash payment was received. We do not store card numbers.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">How we use information</h2>
      <p>
        We use it to run the booking, assign crew, deliver photographs, send
        service messages, and keep studio records. We do not sell personal
        information and we do not use it for third-party advertising.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Storage</h2>
      <p>
        Account and job records are stored with Google Firebase. Session media
        is stored with our cloud photo host. Access is limited to the studio
        and, for a given job, the people on that job.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Your choices</h2>
      <p>
        Customers can delete their sign-in account, profile contact details,
        device notification token and saved alerts from Profile in the app or
        on our <a className="text-gold hover:underline" href="/delete-account">account deletion page</a>.
        Past booking, payment, conversation and delivered-media records remain
        with the studio for service and accounting records. Questions about
        these records can be directed to the studio using the contact details
        in the app Help card or on{' '}
        <a
          className="text-gold hover:underline"
          href="https://www.team24momentsphotography.in"
        >
          team24momentsphotography.in
        </a>
        .
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Children</h2>
      <p>
        The app is for studio operations and adult customers arranging a shoot.
        It is not directed at children.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Contact</h2>
      <p>
        Questions about this policy: use the studio phone or WhatsApp shown in
        the app, or the contact details on the public portfolio site.
      </p>
    </LegalPage>
  );
}
