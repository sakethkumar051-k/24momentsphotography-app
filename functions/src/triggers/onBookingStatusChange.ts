import { onDocumentUpdated, onDocumentCreated } from 'firebase-functions/v2/firestore';
import { sendPushNotification, notifyAllAdmins } from '../notifications/send';

const REGION = 'asia-south1';

export const onBookingStatusChange = onDocumentUpdated(
  { document: 'bookings/{bookingId}', region: REGION },
  async (event) => {
    if (!event.data) return;

    const before = event.data.before.data();
    const after = event.data.after.data();
    const bookingId = event.params.bookingId;
    const customerId = after.customerId;
    const serviceType = after.serviceType ?? '';

    // Notify photographer when newly assigned (or reassigned).
    if (
      after.assignedPhotographerId &&
      before.assignedPhotographerId !== after.assignedPhotographerId
    ) {
      await sendPushNotification(
        after.assignedPhotographerId,
        'New job assigned',
        `You have a new ${serviceType} booking`,
        { type: 'job_assigned', bookingId },
      );
    }

    // Status change notifications.
    if (before.status === after.status) return;

    switch (after.status) {
      case 'declined':
        await sendPushNotification(
          customerId,
          'Booking request update',
          after.declineReason
            ? `We can't take this booking: ${after.declineReason}`
            : 'We\'re sorry — the studio can\'t take this booking. Browse other dates in the app.',
          { type: 'booking_declined', bookingId },
        );
        break;

      case 'confirmed':
        await sendPushNotification(
          customerId,
          'Booking confirmed',
          `Your ${serviceType} booking is confirmed`,
          { type: 'booking_confirmed', bookingId },
        );
        break;

      case 'in_progress':
        await sendPushNotification(
          customerId,
          'Session in progress',
          'Your event is now being photographed!',
          { type: 'session_in_progress', bookingId },
        );
        break;

      case 'completed': {
        await sendPushNotification(
          customerId,
          'Session complete',
          'Your session is complete. Photos coming soon!',
          { type: 'job_completed', bookingId },
        );
        await notifyAllAdmins(
          'Job completed',
          `Job completed by ${after.assignedPhotographerName ?? 'a photographer'}`,
          { type: 'job_completed', bookingId },
        );
        break;
      }

      case 'delivered':
        await sendPushNotification(
          customerId,
          'Your photos are ready',
          'View and download your photos now',
          { type: 'photos_ready', bookingId },
        );
        break;
    }
  },
);

/**
 * Notify all admins whenever a customer creates a new booking, so it doesn't
 * sit unassigned without anyone noticing.
 */
export const onBookingCreated = onDocumentCreated(
  { document: 'bookings/{bookingId}', region: REGION },
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    await notifyAllAdmins(
      'New booking request',
      `${data.customerName ?? 'A customer'} requested a ${data.serviceType ?? 'photography'} session`,
      { type: 'booking_created', bookingId: event.params.bookingId },
    );
  },
);
