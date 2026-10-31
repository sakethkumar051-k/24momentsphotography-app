const when = '2027-01-15T10:00:00Z';
const createdAt = '2026-10-29T08:00:00Z';
const customer = { uid: 'qa-customer', name: 'Alexandra Srinivasan-Wiśniewska', email: 'alexandra.srinivasan@photography-studio.example.com', phone: '+919876543210', isActive: true, createdAt, totalBookings: 2, totalPaid: 20000 };
const quote = { status: 'accepted', totalAmount: 100000, lineItems: [{ label: 'Photography', amount: 90000 }, { label: 'Travel', amount: 10000 }], notes: 'Isolated fixture quotation.', version: 2, createdAt, sentAt: createdAt, acceptedAt: createdAt };
const advance = { status: 'paid', amount: 20000, paidAmount: 20000, paidAt: createdAt };
const booking = { id: 'qa-booking', customerId: customer.uid, customerName: customer.name, customerPhone: customer.phone, serviceType: 'portrait', eventDate: when, eventLocation: 'Studio 24, Jubilee Hills, Hyderabad', notes: '', specialRequests: '', status: 'confirmed', assignedPhotographerId: 'qa-photo', assignedPhotographerName: 'Ravi Kumar', price: 100000, paymentStatus: 'unpaid', quotation: quote, advance, createdAt, updatedAt: createdAt, deliveryStatus: 'pending', serviceRequirements: { traditionalPhotography: 1 }, progress: { currentStage: 'booked', history: [] } };
const wedding = { id: 'qa-wedding', customerId: customer.uid, customerName: customer.name, customerPhone: customer.phone, brideName: 'Ananya Srinivasan', groomName: 'Arjun Krishnamurthy', brideSideContact: customer.phone, groomSideContact: null, weddingDate: when, primaryLocation: booking.eventLocation, status: 'active', quotation: quote, advance, totalInstallments: 1, paidInstallmentsCount: 0, deliverables: { photos: true, videos: true, album: true, droneShots: false, cinematicFilm: false, cameras: 2 }, requestedEvents: [], notes: '', createdAt, updatedAt: createdAt };
const crew = [{ uid: 'qa-photo', name: 'Ravi Kumar', email: 'ravi@example.invalid', phone: '9876543210', role: 'photographer', capabilities: ['videographer'], isActive: true, createdAt, totalJobs: 1, totalHours: 5, avgRating: 5, ratingCount: 1 }, { uid: 'qa-editor', name: 'Sai Priya', email: 'priya@example.invalid', phone: '9876543211', role: 'editor', capabilities: [], isActive: true, createdAt, totalJobs: 0, totalHours: 0, avgRating: 0, ratingCount: 0 }];
const emptyTeam = { teamLeadId: null, teamLeadName: null, photographerIds: [], photographerNames: [], videographerIds: [], videographerNames: [] };
const event = { id: 'qa-function', weddingId: wedding.id, eventType: 'wedding', eventDate: when, startTime: '10:00', endTime: '12:00', location: booking.eventLocation, locationCoords: null, status: 'scheduled', brideSide: { ...emptyTeam, photographerIds: ['qa-photo'], photographerNames: ['Ravi Kumar'] }, groomSide: emptyTeam, allAssignedUids: ['qa-photo'], assignedTeamLeadId: null, progress: { currentStage: 'booked', history: [] }, notes: '', createdAt, updatedAt: createdAt };
const installment = { id: 'qa-installment', bookingId: booking.id, parentType: 'booking', parentId: booking.id, customerId: customer.uid, installmentNumber: 1, amount: 30000, status: 'requested', dueDate: when, createdAt };
const asset = { id: 'qa-camera', name: 'Canon EOS R6 Mark II', kind: 'camera', serialNumber: 'QA123', status: 'in_studio', notes: '', createdAt };
const disk = { id: 'qa-disk', name: 'Wedding Master Archive', driveNumber: '1', capacityGb: 1000, physicalLocation: 'Shelf 2', isActive: true, createdAt };
const operations = { costs: [{ id: 'qa-fee', kind: 'freelance', description: 'Wedding coverage', parentType: 'wedding', parentId: wedding.id, personName: 'Ravi Kumar', amountPaise: 40000, payments: [{ id: 'qa-paid', amountPaise: 10000, note: 'Studio cash', paidAt: createdAt }] }], bookings: [booking], weddings: [wedding], members: crew, installments: [installment], attendance: [{ id: 'qa-photo', name: 'Ravi Kumar', clockedInAt: createdAt, shifts: [{ id: 'qa-shift', clockedInAt: createdAt }] }], leaves: [{ id: 'qa-leave', name: 'Ravi Kumar', start: '2027-01-01', end: '2027-01-02', reason: 'Family function', status: 'pending' }] };

async function installFlowFixtures(context) {
  const writes = [];
  await context.route('**/api/admin/**', async route => {
    const request = route.request();
    if (request.method() !== 'GET') { writes.push({ path: new URL(request.url()).pathname, data: request.postDataJSON() }); return route.fulfill({ status: 409, json: { error: 'Fixture save failure. Your changes are safe to retry.' } }); }
    const url = new URL(request.url());
    let body;
    switch (url.pathname.split('/').pop()) {
      case 'bookings': body = { bookings: [booking] }; break;
      case 'weddings': body = { weddings: [wedding] }; break;
      case 'wedding-events': body = { events: [event] }; break;
      case 'crew': body = { members: crew }; break;
      case 'customers': body = url.searchParams.has('customerId') ? { bookings: [booking] } : { customers: [customer] }; break;
      case 'installments': body = { installments: [installment] }; break;
      case 'dashboard-snapshot': body = { bookings: [booking], weddings: [wedding], installments: [installment], events: [event] }; break;
      case 'finance-snapshot': body = { bookings: [{ ...booking, kind: 'booking' }], weddings: [{ ...wedding, kind: 'wedding' }], installments: [installment], payments: [] }; break;
      case 'schedule': body = { bookings: [booking], events: [event], assignments: [] }; break;
      case 'disk-storage': body = { disks: [disk], records: [], targets: [{ key: `booking:${booking.id}`, parentType: 'booking', bookingId: booking.id, label: customer.name }, { key: `weddingEvent:${wedding.id}__${event.id}`, parentType: 'weddingEvent', weddingId: wedding.id, eventId: event.id, label: 'Ananya & Arjun · Wedding' }] }; break;
      case 'storage-records': body = { records: [], bookings: [booking] }; break;
      case 'gear': body = { assets: [asset], checkouts: [] }; break;
      case 'studio-operations': body = operations; break;
      case 'work-assignments': body = { assignments: [] }; break;
      case 'account-deletions': body = { requests: [] }; break;
      case 'notification-retries': body = { pending: 0, morePossible: false }; break;
      default: return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: body });
  });
  return { writes };
}
module.exports = { installFlowFixtures, booking, wedding, customer, event, crew };
