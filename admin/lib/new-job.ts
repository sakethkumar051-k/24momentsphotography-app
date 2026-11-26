import { z } from 'zod';

export const newJobSchema = z.object({
  serviceRequirements: z.object({photography: z.number().int().min(0).max(99).optional(),videography: z.number().int().min(0).max(99).optional(),cinematic: z.number().int().min(0).max(99).optional(),candid: z.number().int().min(0).max(99).optional(),drone: z.number().int().min(0).max(99).optional(),led: z.number().int().min(0).max(99).optional(),live: z.number().int().min(0).max(99).optional(),album: z.number().int().min(0).max(99).optional()}).strict().optional(),
  customLabel: z.string().trim().max(120).optional(),
  requestId: z.string().uuid(),
  kind: z.enum(['booking', 'wedding']),
  customerId: z.string().max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
  customerName: z.string().trim().min(2, 'Enter the customer’s name.').max(120),
  customerPhone: z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number.'),
  serviceType: z.enum(['wedding', 'portrait', 'event', 'corporate', 'maternity', 'newborn', 'birthday_pre_shoot', 'birthday_shoot', 'cradle_shoot', 'other']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const parsed = new Date(`${value}T12:00:00+05:30`);
    return !Number.isNaN(parsed.getTime()) && parsed.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === value;
  }, 'Choose a valid event date.'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a valid start time.').optional(),
  location: z.string().trim().min(3, 'Enter a venue or address.').max(500),
  notes: z.string().trim().max(2000).default(''),
  brideName: z.string().trim().max(120).default(''),
  groomName: z.string().trim().max(120).default(''),
}).superRefine((value, ctx) => {
  if (value.kind === 'booking' && value.serviceType === 'other' && !value.customLabel?.trim()) ctx.addIssue({ code: 'custom', path: ['customLabel'], message: 'Name the special event.' });
  if (value.kind === 'wedding') {
    if (value.brideName.length < 2) ctx.addIssue({ code: 'custom', path: ['brideName'], message: 'Enter the bride’s name.' });
    if (value.groomName.length < 2) ctx.addIssue({ code: 'custom', path: ['groomName'], message: 'Enter the groom’s name.' });
  }
});
export type NewJobInput = z.infer<typeof newJobSchema>;

/** All monetary values remain unset until the owner makes a quote. */
export function jobDefaults(input: NewJobInput) {
  const shared = {
    customerName: input.customerName, customerPhone: input.customerPhone,
    ...(input.serviceRequirements ? { serviceRequirements: input.serviceRequirements } : {}),
    ...(input.customLabel ? { customLabel: input.customLabel } : {}),
    notes: input.notes, totalInstallments: 0, paidInstallmentsCount: 0,
    quotation: { status: 'draft', totalAmount: null, lineItems: [], notes: '', version: 0, sentAt: null, acceptedAt: null },
    advance: { status: 'not_requested', amount: null, paidAmount: null, razorpayOrderId: null, razorpayPaymentId: null, requestedAt: null, paidAt: null },
  };
  return input.kind === 'wedding' ? {
    ...shared, brideName: input.brideName, groomName: input.groomName,
    brideSideContact: null, groomSideContact: null, primaryLocation: input.location,
    status: 'inquiry', quotation: { ...shared.quotation, createdAt: null },
    deliverables: { cameras: 1, photos: true, videos: false, album: false, droneShots: false, cinematicFilm: false },
  } : {
    ...shared, serviceType: input.serviceType, cameraCount: 1,
    eventLocation: input.location, eventLocationCoords: null,
    // The studio created this job itself, so there is no request to accept.
    status: 'confirmed',
    assignedPhotographerId: null, assignedPhotographerName: null,
    price: null, paymentStatus: 'unpaid', paymentOrderId: null, paymentId: null,
    advance: { ...shared.advance, percentage: null }, deliveryStatus: 'pending', adminNotes: '',
  };
}
