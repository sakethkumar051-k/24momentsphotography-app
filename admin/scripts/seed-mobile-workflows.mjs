/** Idempotent mobile workloads for all ten crew accounts in the disposable QA studio. */
import { createRequire } from 'node:module';
import { assertQaSeedTarget } from '../lib/emulator-target.ts';
assertQaSeedTarget(process.env.FIREBASE_PROJECT_ID, process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST);
const require = createRequire(import.meta.url);
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID });
const db = getFirestore();
const timestamp = Timestamp;
const now = FieldValue.serverTimestamp;
const roles = { photographer: 'photo', videographer: 'video', team_lead: 'lead', editor: 'editor' };
const weddingSnap = await db.collection('weddings').where('status', '==', 'active').get();
const weddings = weddingSnap.docs.filter(doc => doc.get('customerId'));
if (!weddings.length) throw new Error('Run the QA studio seed before creating mobile workloads.');
const owner = await getAuth().getUserByEmail('admin1@demo.24m');
for (let index = 1; index <= 10; index++) {
  const crew = {};
  for (const [role, prefix] of Object.entries(roles)) {
    const user = await getAuth().getUserByEmail(`${prefix}${index}@demo.24m`);
    const profile = await db.collection('users').doc(user.uid).get();
    crew[role] = { uid: user.uid, name: profile.get('name') || `QA ${role} ${index}` };
  }
  const wedding = weddings[(index - 1) % weddings.length];
  const parent = wedding.data();
  const eventDate = new Date();
  eventDate.setDate(eventDate.getDate() + index - 1);
  eventDate.setHours(12, 0, 0, 0);
  const event = wedding.ref.collection('events').doc(`qa-mobile-${index}`);
  const stage = index === 1 ? 'shoot_in_progress' : 'preparing';
  const side = { teamLeadId: crew.team_lead.uid, teamLeadName: crew.team_lead.name,
    photographerIds: [crew.photographer.uid], photographerNames: [crew.photographer.name],
    videographerIds: [crew.videographer.uid], videographerNames: [crew.videographer.name] };
  await event.set({ weddingId: wedding.id, eventType: 'other', customLabel: `QA mobile function ${index}`,
    eventDate: timestamp.fromDate(eventDate), startTime: '12:00', endTime: '16:00',
    location: 'QA Studio Hall, Hyderabad', locationCoords: null,
    brideName: parent.brideName, groomName: parent.groomName, customerName: parent.customerName,
    customerPhone: parent.customerPhone, status: index === 1 ? 'in_progress' : 'team_assigned',
    brideSide: side, groomSide: { teamLeadId: null, teamLeadName: null, photographerIds: [], photographerNames: [], videographerIds: [], videographerNames: [] },
    assignedCrewUids: Object.values(crew).map(member => member.uid), quotedPrice: null,
    photosDelivered: false, videosDelivered: false, notes: 'Disposable mobile workflow fixture',
    progress: { stage, history: [], updatedAt: now() },
    album: { stage: 'not_started', history: [], updatedAt: null },
    diskDelivery: { stage: 'in_studio', history: [], updatedAt: null }, createdAt: now(), updatedAt: now(),
  }, { merge: true });
  for (const [role, member] of Object.entries(crew)) {
    const status = ['pending', 'in_progress', 'blocked', 'done'][(index - 1) % 4];
    await db.collection('workAssignments').doc(`qa-mobile-${role}-${index}`).set({
      parentType: 'weddingEvent', parentId: `${wedding.id}__${event.id}`, weddingId: wedding.id, weddingEventId: event.id,
      parentLabel: `${parent.brideName} & ${parent.groomName} · QA mobile function ${index}`,
      assigneeUid: member.uid, assigneeName: member.name, assigneeRole: role,
      title: role === 'editor' ? `Edit QA mobile function ${index}` : `Cover QA mobile function ${index}`,
      description: 'Sample assignment for mobile testing', workDate: timestamp.fromDate(eventDate), status,
      startedAt: status === 'pending' ? null : timestamp.fromDate(eventDate),
      completedAt: status === 'done' ? timestamp.fromDate(eventDate) : null,
      blockedReason: status === 'blocked' ? 'Waiting for the studio to confirm the files' : null,
      createdByAdminId: owner.uid, createdAt: now(), updatedAt: now(),
    }, { merge: true });
  }
}
console.log('10 functions and 40 role assignments ready for mobile QA.');
