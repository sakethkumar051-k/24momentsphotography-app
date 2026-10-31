import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = {
  title: 'Terms of Service — Team 24 Moments',
  description: 'Terms for using the Team24Moments studio app.',
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="30 October 2026">
      <p>
        These terms cover the Team24Moments app and the studio admin site. The
        public photography portfolio remains at team24momentsphotography.in.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">What the app is</h2>
      <p>
        Team24Moments is an operations tool for Team 24 Moments Photography. It
        helps customers request an in-person session, review a quotation, see
        amounts due, and receive photographs. Crew use it on assigned shoots.
        Studio staff use it to run jobs.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Bookings and fees</h2>
      <p>
        A booking is for real-world photography or videography at a studio or
        venue. Fees are settled directly with the studio. A studio UPI ID may be
        shown as plain text; staff confirm receipt and record payments. The app does not sell
        digital goods, subscriptions, or in-app unlocks, and it does not collect
        payments through a gateway or in-app checkout.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Accounts</h2>
      <p>
        You must give accurate contact details. Keep your password private.
        Studio staff may disable an account that is abused or used without
        permission.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Photographs</h2>
      <p>
        Photographs from a session are the studio’s work product under the
        booking you agreed with the studio. Delivery in the app does not change
        any separate written contract about usage or copyright.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Acceptable use</h2>
      <p>
        Do not try to access another person’s jobs, scrape the service, or
        interfere with studio operations. Location sharing for crew is only for
        on-assignment check-in.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Availability</h2>
      <p>
        We aim to keep the app available, but it may be down for maintenance or
        network issues. That does not cancel a confirmed shoot unless the studio
        tells you otherwise.
      </p>

      <h2 className="font-semibold text-[#F5F2EA] pt-2">Contact</h2>
      <p>
        For booking questions, use the studio contact details in the app or on{' '}
        <a
          className="text-gold hover:underline"
          href="https://www.team24momentsphotography.in"
        >
          team24momentsphotography.in
        </a>
        .
      </p>
    </LegalPage>
  );
}
