import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebase-admin';
import { sendPushNotification, notifyAllAdmins } from './notifications';
import type { ResolvedPayUOrder } from './payu-resolver';

/**
 * Apply the "payment succeeded" Firestore mutations + notifications for a
 * resolved PayU order. Idempotent — re-applying a paid order is a no-op.
 * Used by both the browser callback and the verify-and-sync path so we
 * don't drift between flows.
 */
export async function applyPayUSuccess(
  order: ResolvedPayUOrder,
  args: { paymentId: string; signature: string },
): Promise<{ alreadyApplied: boolean }> {
  const { paymentId, signature } = args;
  if (order.kind === 'booking_balance') {
    const paymentSnap = await order.ref.get();
    if (paymentSnap.data()?.status === 'paid') {
      return { alreadyApplied: true };
    }
    const batch = adminDb.batch();
    batch.update(order.ref, {
      status: 'paid',
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      paidAt: FieldValue.serverTimestamp(),
    });
    batch.update(order.parentRef, {
      paymentStatus: 'paid',
      paymentId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    await sendPushNotification(
      order.customerId,
      'Payment confirmed',
      'Thank you! Your payment was received',
      { type: 'payment_confirmed', bookingId: order.parentRef.id },
    );
    await notifyAllAdmins(
      'Payment received',
      `₹${order.amountPaise / 100} received for booking`,
      { type: 'payment_received', bookingId: order.parentRef.id },
    );
    return { alreadyApplied: false };
  }

  if (order.kind === 'booking_advance') {
    const snap = await order.parentRef.get();
    if (snap.data()?.advance?.status === 'paid') {
      return { alreadyApplied: true };
    }
    await order.parentRef.update({
      'advance.status': 'paid',
      'advance.paidAmount': order.amountPaise,
      'advance.razorpayPaymentId': paymentId,
      'advance.paidAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await sendPushNotification(
      order.customerId,
      'Advance received',
      'Your booking dashboard is now unlocked.',
      { type: 'advance_paid', bookingId: order.parentRef.id },
    );
    await notifyAllAdmins(
      'Advance received',
      `Advance received from ${order.customerName}`,
      { type: 'advance_paid', bookingId: order.parentRef.id },
    );
    return { alreadyApplied: false };
  }

  if (order.kind === 'wedding_advance') {
    const snap = await order.parentRef.get();
    if (snap.data()?.advance?.status === 'paid') {
      return { alreadyApplied: true };
    }
    await order.parentRef.update({
      status: 'active',
      'advance.status': 'paid',
      'advance.paidAmount': order.amountPaise,
      'advance.razorpayPaymentId': paymentId,
      'advance.paidAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await sendPushNotification(
      order.customerId,
      'Advance received',
      'Your dashboard is now unlocked — welcome!',
      { type: 'advance_paid', weddingId: order.parentRef.id },
    );
    await notifyAllAdmins(
      'Advance received',
      `Advance for ${order.customerName}'s wedding`,
      { type: 'advance_paid', weddingId: order.parentRef.id },
    );
    return { alreadyApplied: false };
  }

  if (
    order.kind === 'booking_installment' ||
    order.kind === 'wedding_installment'
  ) {
    const instSnap = await order.ref.get();
    const inst = instSnap.data();
    if (!inst || inst.status === 'paid') {
      return { alreadyApplied: true };
    }
    // Transactional flip — the browser callback and the verify-and-sync path
    // can run concurrently, and a read-then-batch race would double-increment
    // paidInstallmentsCount.
    let applied = false;
    await adminDb.runTransaction(async (tx) => {
      const fresh = await tx.get(order.ref);
      if (!fresh.exists) return;
      if (fresh.data()!.status === 'paid') return;
      tx.update(order.ref, {
        status: 'paid',
        razorpayPaymentId: paymentId,
        paidAt: FieldValue.serverTimestamp(),
      });
      tx.update(order.parentRef, {
        paidInstallmentsCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      applied = true;
    });
    if (!applied) {
      return { alreadyApplied: true };
    }
    const isBooking = order.kind === 'booking_installment';
    await sendPushNotification(
      order.customerId,
      `Installment ${inst.installmentNumber ?? ''} received`,
      'Thank you for your payment',
      {
        type: 'installment_paid',
        ...(isBooking
          ? { bookingId: order.parentRef.id }
          : { weddingId: order.parentRef.id }),
        installmentId: order.ref.id,
      },
    );
    return { alreadyApplied: false };
  }

  return { alreadyApplied: false };
}
