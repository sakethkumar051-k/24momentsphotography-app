import type { WeddingDocument, WeddingEventDocument } from '@/types';

type Action = { tab: 'events' | 'quotation' | 'payments' | 'chat'; label: string; detail: string };

/** Keep commercial approval, shoot coverage and delivered media independent. */
export function weddingWorkflow(wedding: WeddingDocument, events: WeddingEventDocument[] | undefined) {
  const functions = events?.filter(event => String(event.status) !== 'cancelled');
  const functionCount = functions?.length ?? 0;
  const unassignedCount = functions?.filter(event =>
    ![event.brideSide, event.groomSide].some(side =>
      side?.teamLeadId || side?.photographerIds?.length || side?.videographerIds?.length,
    ),
  ).length ?? 0;
  const unscheduledCount = functions?.filter(event => !event.eventDate || !event.location?.trim()).length ?? 0;
  const deliveredCount = functions?.filter(event =>
    (!wedding.deliverables?.photos || event.photosDelivered) &&
    (!(wedding.deliverables?.videos || wedding.deliverables?.cinematicFilm) || event.videosDelivered) &&
    (!wedding.deliverables?.album || event.album?.stage === 'delivered'),
  ).length ?? 0;
  const shootComplete = functionCount > 0 && functions!.every(event => event.status === 'completed');
  let next: Action;
  if (wedding.status === 'cancelled') next = { tab: 'chat', label: 'Review conversation', detail: 'This wedding is cancelled. Review the conversation and any remaining settlement separately.' };
  else if (!functions) next = { tab: 'events', label: 'Check functions', detail: 'Load the function schedule to check dates, teams, and delivery.' };
  else if (!functionCount) next = { tab: 'events', label: 'Add functions', detail: 'Add each wedding function with its date and location before preparing the quote.' };
  else if (!['accepted', 'sent'].includes(wedding.quotation?.status)) next = { tab: 'quotation', label: 'Prepare price quote', detail: 'Review the function prices and send the quote to the couple.' };
  else if (wedding.quotation.status === 'sent') next = { tab: 'chat', label: 'Message the couple', detail: 'The quote is waiting for the couple to accept it in the app. If they agreed in person or by phone, use “Customer agreed”.' };
  else if (wedding.advance?.status !== 'paid') next = { tab: 'payments', label: 'Check advance', detail: 'Review the advance request. Record a payment after the money is received.' };
  else if (unscheduledCount) next = { tab: 'events', label: 'Complete function details', detail: `${unscheduledCount} ${unscheduledCount === 1 ? 'function needs' : 'functions need'} a date or location. Open each function to update its details.` };
  else if (unassignedCount) next = { tab: 'events', label: 'Assign function teams', detail: `${unassignedCount} ${unassignedCount === 1 ? 'function has' : 'functions have'} no crew. Open each function and choose its team.` };
  else if (shootComplete || ['completed', 'delivered'].includes(wedding.status)) next = deliveredCount < functionCount
    ? { tab: 'events', label: 'Review delivery', detail: 'Shooting is complete. Check editing assignments, photos, videos, and included albums inside each function.' }
    : { tab: 'payments', label: 'Review settlement', detail: 'Included deliverables are marked ready. Review any remaining balance and the customer conversation.' };
  else next = { tab: 'events', label: 'Review function work', detail: 'Check coverage, crew instructions, assignments, and live progress inside each function.' };
  return {
    next, functionCount, unassignedCount, deliveredCount,
    commercial: { label: ({ draft: 'Not sent yet', sent: 'Sent, waiting for couple', accepted: 'Accepted', rejected: 'Changes requested', revised: 'Revised' } as Record<string, string>)[wedding.quotation?.status ?? 'draft'] ?? 'Not sent yet', tab: 'quotation' as const },
    functions: { label: functions ? `${functionCount} function${functionCount === 1 ? '' : 's'} · ${unassignedCount} without crew` : 'Not loaded', tab: 'events' as const },
    delivery: { label: functions ? `${deliveredCount} of ${functionCount} ready` : 'Not loaded', tab: 'events' as const },
  };
}
