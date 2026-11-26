/**
 * Home "What needs doing" list. Every open job contributes exactly one line:
 * its single next step. The wording matches the next-step card inside the
 * booking and wedding workspaces, so Home never contradicts the job page.
 */

type Side = { teamLeadId?: string | null; photographerIds?: string[]; videographerIds?: string[] } | null | undefined;

export interface TaskBooking {
  id: string;
  customerName?: string | null;
  status: string;
  assignedPhotographerId?: string | null;
  paymentStatus?: string | null;
  deliveryStatus?: string | null;
  quotation?: { status?: string | null } | null;
  advance?: { status?: string | null } | null;
}

export interface TaskWedding {
  id: string;
  brideName?: string | null;
  groomName?: string | null;
  customerName?: string | null;
  status: string;
  quotation?: { status?: string | null } | null;
  advance?: { status?: string | null } | null;
}

export interface TaskEvent {
  weddingId: string;
  status?: string | null;
  brideSide?: Side;
  groomSide?: Side;
}

export interface StudioTask {
  id: string;
  title: string;
  detail: string;
  action: string;
  href: string;
  /** act = the owner must do something; wait = someone else's move. */
  tone: 'amber' | 'blue' | 'wait';
  priority: number;
}

const staffed = (side: Side) => Boolean(side?.teamLeadId || side?.photographerIds?.length || side?.videographerIds?.length);

export function bookingTask(b: TaskBooking): StudioTask | null {
  const href = `/bookings?open=${b.id}`;
  const title = b.customerName || 'Customer';
  const base = { id: `b-${b.id}`, title, href };
  const q = b.quotation?.status ?? 'draft';
  const adv = b.advance?.status ?? 'not_requested';
  switch (b.status) {
    case 'pending':
      return { ...base, detail: 'New booking request from the app', action: 'Accept or decline', tone: 'amber', priority: 1 };
    case 'confirmed':
      if (q === 'draft') return { ...base, detail: 'Confirmed — needs a price quote', action: 'Send quote', tone: 'amber', priority: 2 };
      if (q === 'rejected') return { ...base, detail: 'Customer asked for changes to the quote', action: 'Revise quote', tone: 'amber', priority: 2 };
      if (q === 'sent' || q === 'revised') return { ...base, detail: 'Quote sent — waiting for the customer', action: 'Open', tone: 'wait', priority: 8 };
      if (adv === 'not_requested') return { ...base, detail: 'Quote accepted — set the advance amount', action: 'Set advance', tone: 'amber', priority: 3 };
      if (adv === 'requested') return { ...base, detail: 'Advance due — record it when they pay', action: 'Record payment', tone: 'blue', priority: 4 };
      if (!b.assignedPhotographerId) return { ...base, detail: 'Advance received — no photographer yet', action: 'Choose team', tone: 'amber', priority: 3 };
      return null;
    case 'in_progress':
      return { ...base, detail: 'Shoot is happening now', action: 'Follow shoot', tone: 'wait', priority: 7 };
    case 'completed':
      return { ...base, detail: 'Shoot done — deliver the photos', action: 'Deliver', tone: 'amber', priority: 5 };
    case 'delivered':
      if (b.paymentStatus !== 'paid') return { ...base, detail: 'Delivered — balance still to collect', action: 'Record payment', tone: 'blue', priority: 6 };
      return null;
    default:
      return null;
  }
}

export function weddingTask(w: TaskWedding, events: TaskEvent[]): StudioTask | null {
  const href = `/weddings?open=${w.id}`;
  const title = w.brideName && w.groomName ? `${w.brideName} & ${w.groomName}` : w.customerName || 'Wedding';
  const base = { id: `w-${w.id}`, title, href };
  switch (w.status) {
    case 'inquiry':
      return w.quotation?.status === 'rejected'
        ? { ...base, detail: 'Couple asked for changes to the quote', action: 'Revise quote', tone: 'amber', priority: 2 }
        : { ...base, detail: 'Wedding enquiry — needs a price quote', action: 'Send quote', tone: 'amber', priority: 2 };
    case 'quotation_sent':
      return { ...base, detail: 'Quote sent — waiting for the couple', action: 'Open', tone: 'wait', priority: 8 };
    case 'quotation_accepted':
      return { ...base, detail: 'Quote accepted — set the advance amount', action: 'Set advance', tone: 'amber', priority: 3 };
    case 'advance_pending':
      return { ...base, detail: 'Advance due — record it when they pay', action: 'Record payment', tone: 'blue', priority: 4 };
    case 'active': {
      const open = events.filter(e => e.weddingId === w.id && e.status !== 'cancelled');
      const noCrew = open.filter(e => !staffed(e.brideSide) && !staffed(e.groomSide)).length;
      if (!open.length) return { ...base, detail: 'Confirmed — add the wedding functions', action: 'Add functions', tone: 'amber', priority: 3 };
      if (noCrew) return { ...base, detail: `${noCrew} ${noCrew === 1 ? 'function has' : 'functions have'} no team yet`, action: 'Choose team', tone: 'amber', priority: 3 };
      return null;
    }
    case 'completed':
      return { ...base, detail: 'Functions shot — deliver photos and videos', action: 'Deliver', tone: 'amber', priority: 5 };
    default:
      return null;
  }
}

export function studioTasks(bookings: TaskBooking[], weddings: TaskWedding[], events: TaskEvent[]): StudioTask[] {
  return [
    ...bookings.map(bookingTask),
    ...weddings.map(w => weddingTask(w, events)),
  ]
    .filter((task): task is StudioTask => task !== null)
    .sort((a, b) => a.priority - b.priority);
}
