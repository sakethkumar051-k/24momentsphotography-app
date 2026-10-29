import { z } from 'zod';
import { EVENT_LABELS, validateRequirements, type ServiceRequirements } from '@/lib/shoot-catalogue';

const timestamp = z.number().int().min(Date.UTC(2000, 0, 1)).max(Date.UTC(2100, 0, 1));
const time = z.string().regex(/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/);
const contact = z.string().trim().max(24).nullable().default(null).refine(
  value => !value || /^(?:\+?91)?[6-9]\d{9}$/.test(value.replace(/[\s()-]/g, '')),
  'Enter a valid Indian mobile number or leave the side contact blank.',
);
const quantities = z.unknown().transform((value, ctx): ServiceRequirements => {
  try { return validateRequirements(value); }
  catch { ctx.addIssue({ code: 'custom', message: 'Choose whole service quantities from 0 to 99.' }); return z.NEVER; }
});
const event = z.object({
  eventType: z.enum(Object.keys(EVENT_LABELS) as [keyof typeof EVENT_LABELS, ...(keyof typeof EVENT_LABELS)[]]),
  customLabel: z.string().trim().max(120).nullable().default(null),
  serviceRequirements: quantities,
  coverageSide: z.enum(['bride', 'groom', 'both']).optional(),
  eventDateMillis: timestamp,
  startTime: time,
  endTime: time,
  location: z.string().trim().min(3).max(500),
}).strict().superRefine((value, ctx) => {
  if (!!value.startTime !== !!value.endTime) ctx.addIssue({ code: 'custom', message: 'Enter both function times or leave both blank.' });
  if (value.eventType === 'other' && !value.customLabel) ctx.addIssue({ code: 'custom', message: 'Name your other special event.' });
});

export const weddingInquirySchema = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  brideName: z.string().trim().min(2).max(120),
  groomName: z.string().trim().min(2).max(120),
  brideSideContact: contact,
  groomSideContact: contact,
  weddingDateMillis: timestamp,
  primaryLocation: z.string().trim().min(3).max(500),
  deliverables: z.object({ cameras: z.number().int().min(0).max(99), photos: z.boolean(), videos: z.boolean(), album: z.boolean(), droneShots: z.boolean(), cinematicFilm: z.boolean() }).strict(),
  notes: z.string().trim().max(2000).default(''),
  events: z.array(event).min(1).max(Object.keys(EVENT_LABELS).length),
}).strict().superRefine((value, ctx) => {
  if (!value.events.some(event => event.eventType === 'wedding')) ctx.addIssue({ code: 'custom', path: ['events'], message: 'Include the main wedding function.' });
  if (new Set(value.events.map(event => event.eventType)).size !== value.events.length) ctx.addIssue({ code: 'custom', path: ['events'], message: 'Add each function type once.' });
});

export type WeddingInquiryInput = z.infer<typeof weddingInquirySchema>;
