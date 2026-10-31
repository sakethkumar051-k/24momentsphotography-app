import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Privacy Policy — Team 24 Moments',
  description: 'How Team 24 Moments collects and uses information in the studio app.',
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="30 October 2026">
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
        <li>Booking and job details: session type, dates, venue notes, quotations, and recorded payment amounts and references.</li>
        <li>Messages between the customer and the studio about a booking.</li>
        <li>Photographs and video from a completed session, so we can deliver the work.</li>
        <li>A push-notification token so we can send job and booking updates on the device you signed in on.</li>
        <li>For studio team members, assignments, attendance, work hours and compensation records used to run the studio.</li>
        <li>Crash reports, error logs, app and operating-system versions, and device or installation identifiers used by Firebase Crashlytics and messaging to diagnose failures and deliver notifications.</li>
        <li>App version, update and network metadata used by Expo Updates and our hosting providers to serve the application and compatible updates.</li>
        <li>
          Precise location, with permission, for crew while an assigned shoot is
          active in the foreground, so the studio can coordinate arrival and
          work. We do not request background location or use location for advertising.
        </li>
      </ul>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Payments</h2>
      <p>
        Studio fees are settled directly with the studio for real-world photography
        services. The app may display the studio’s UPI ID as plain text, and staff
        record payments after confirming receipt. There is no payment gateway or
        in-app checkout. We do not collect card numbers, bank credentials or UPI PINs.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">How we use information</h2>
      <p>
        We use it to run the booking, assign crew, deliver photographs, send
        service messages, and keep studio records. We do not sell personal
        information and we do not use it for third-party advertising.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Storage</h2>
      <p>
        Google Firebase provides account, database, messaging and crash-reporting
        services. Vercel hosts the studio website and API; Expo provides compatible
        app updates. When photo delivery is enabled, session media is stored with
        the studio’s Cloudflare R2 photo host. Account records are restricted by
        role and job assignment. Delivered files use direct links: anyone with a
        file link may be able to open it, so share these links only with intended recipients.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Your choices</h2>
      <p>
        Customers can request account and associated personal-data deletion from Profile in the app or
        on our <a className="text-gold hover:underline" href="/delete-account">account deletion page</a>.
        . Deletion removes sign-in access and profile contacts, clears associated
        conversations, feedback, change requests, alerts and delivery links, and
        anonymizes customer contact copies in studio jobs. Stored media deletion
        is queued for retry if a storage service is unavailable; media hosted
        outside the managed photo service needs studio follow-up. Files already
        saved to your phone or shared with another person are not removed from those devices.
      </p>
      <p>
        Minimal contract, payment, job-date and crew work records may remain for
        fulfilling existing services, accounting and resolving disputes. These
        purposes determine how long those records are needed; account deletion
        does not cancel an agreed shoot or settle an outstanding amount. Contact
        the studio for the retention criteria applicable to your booking or to
        request review of a retained record. Questions can be directed to the studio using the contact details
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
