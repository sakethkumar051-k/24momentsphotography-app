/**
 * Wipe all studio data except admin users, then flood with sample data:
 *  - 10 weddings (multi-event, crew, advances, installments, progress)
 *  - 8 birthday / casual bookings
 *  - crew (photographers, videographers, team leads, editors)
 *  - customers, work assignments, gear, disks, payments ledger
 *
 * Usage (from repo root):
 *   node --env-file=admin/.env.local admin/scripts/wipe-and-seed.mjs --wipe-only
 *   node --env-file=admin/.env.local admin/scripts/wipe-and-seed.mjs
 *
 * Requires FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
 * in admin/.env.local
 *
 * Sample logins (password for all demo users: Test1234!):
 *   lead1@demo.24m / photo1@demo.24m / editor1@demo.24m / customer1@demo.24m
 *
 * App Store / Play reviewer (set REVIEWER_PASSWORD for production):
 *   reviewer@24moments.app
 *
 * Standalone reviewer refresh (no wipe):
 *   node --env-file=admin/.env.local admin/scripts/wipe-and-seed.mjs --reviewer
 */
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { assertQaSeedTarget, assertQaStorageTarget } from '../lib/emulator-target.ts';
import { readReviewerStudio, reviewerPassword } from '../lib/reviewer-studio.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '../..');

// Load env from admin/.env.local if not already injected via --env-file
function loadEnvFile(path) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnvFile(resolve(root, 'admin/.env.local'));

const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
const CLIENT_EMAIL = process.env.FIREBASE_CLIENT_EMAIL;
const PRIVATE_KEY = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

const isQaProject = PROJECT_ID?.startsWith('demo-');
if (isQaProject) {
  assertQaSeedTarget(PROJECT_ID, process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST);
  assertQaStorageTarget(PROJECT_ID, process.env.STORAGE_EMULATOR_HOST);
}

if (!PROJECT_ID || (!isQaProject && (!CLIENT_EMAIL || !PRIVATE_KEY))) {
  console.error('Missing FIREBASE_* credentials in admin/.env.local');
  process.exit(1);
}

/** Live studio project. A default wipe against this ID would destroy real jobs. */
const PRODUCTION_PROJECT_IDS = new Set(['moments-app-621be']);
const PRODUCTION_WIPE_ACK = 'I_ACCEPT_DESTROYING_LIVE_STUDIO_DATA';

function isProductionProject(projectId) {
  return PRODUCTION_PROJECT_IDS.has(projectId);
}

/**
 * Full wipe / demo flood must not run against production by default.
 * --reviewer writes only the store sandbox and is allowed (still targets
 * whatever FIREBASE_PROJECT_ID is in .env.local).
 */
function assertWipeAllowed(projectId) {
  const confirmed = process.env.CONFIRM_FIRESTORE_WIPE === projectId;
  const prodAck = process.env.ALLOW_PRODUCTION_FIRESTORE_WIPE === PRODUCTION_WIPE_ACK;
  if (isProductionProject(projectId)) {
    if (!confirmed || !prodAck) {
      console.error(
        `Refusing to wipe or flood Firebase project "${projectId}" (production).`,
      );
      console.error('Use --reviewer to seed the App Store sandbox without wiping.');
      console.error('A destructive wipe of this project requires BOTH:');
      console.error(`  CONFIRM_FIRESTORE_WIPE=${projectId}`);
      console.error(`  ALLOW_PRODUCTION_FIRESTORE_WIPE=${PRODUCTION_WIPE_ACK}`);
      process.exit(1);
    }
    return;
  }
  if (!confirmed) {
    console.error(`Refusing to wipe Firebase project "${projectId}".`);
    console.error(`Set CONFIRM_FIRESTORE_WIPE=${projectId} and re-run.`);
    console.error('Or use --reviewer for the store sandbox only.');
    process.exit(1);
  }
}

if (!getApps().length) {
  initializeApp({
    projectId: PROJECT_ID,
    ...(isQaProject ? {} : { credential: cert({ projectId: PROJECT_ID, clientEmail: CLIENT_EMAIL, privateKey: PRIVATE_KEY }) }),
    storageBucket:
      process.env.FIREBASE_STORAGE_BUCKET ||
      `${PROJECT_ID}.firebasestorage.app`,
  });
}

const db = getFirestore();
const auth = getAuth();



// Sample accounts on a real project must never share the public demo
// password that is written in this repository.
const PASSWORD = process.env.SEED_PASSWORD?.trim() || (PROJECT_ID?.startsWith('demo-') ? 'Test1234!' : '');
if (!PASSWORD || (!PROJECT_ID?.startsWith('demo-') && PASSWORD === 'Test1234!')) {
  console.error('Set a private SEED_PASSWORD (not the public demo password) to seed a real Firebase project.');
  process.exit(1);
}
const now = new Date();

function noon(offsetDays, hour = 12, minute = 0) {
  const d = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offsetDays,
    hour,
    minute,
    0,
    0,
  );
  return d;
}
function ts(date) {
  return Timestamp.fromDate(date);
}
function paise(rupees) {
  return Math.round(rupees * 100);
}

async function deleteCollection(name, batchSize = 400) {
  const col = db.collection(name);
  let total = 0;
  for (;;) {
    const snap = await col.limit(batchSize).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
  }
  console.log(`  wiped ${name}: ${total}`);
}

async function deleteWeddingEvents() {
  // collectionGroup delete
  let total = 0;
  for (;;) {
    const snap = await db.collectionGroup('events').limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
  }
  console.log(`  wiped events (collectionGroup): ${total}`);
}

async function isAdminUser(uid, claimsRole) {
  const snap = await db.collection('users').doc(uid).get();
  const role = snap.data()?.role || claimsRole;
  return role === 'admin';
}

async function wipeStorage() {
  try {
    const bucket = getStorage().bucket();
    const [files] = await bucket.getFiles({ autoPaginate: true });
    if (!files.length) {
      console.log('  storage: empty');
      return;
    }
    await bucket.deleteFiles({ prefix: '', force: true });
    console.log(`  wiped storage files: ${files.length}`);
  } catch (err) {
    console.log(`  storage wipe skipped: ${err.message}`);
  }
}

async function wipe() {
  console.log('\n=== WIPE (keep admin users + studio settings) ===');
  const roots = await db.listCollections();
  for (const col of roots) {
    if (col.id === 'users' || col.id === 'settings') {
      console.log(`  keep ${col.id}`);
      continue;
    }
    const docs = await col.listDocuments();
    let total = 0;
    for (const ref of docs) {
      await db.recursiveDelete(ref);
      total += 1;
    }
    console.log(`  wiped ${col.id}: ${total} docs (recursive)`);
  }

  const usersSnap = await db.collection('users').get();
  let kept = 0;
  let removed = 0;
  for (const d of usersSnap.docs) {
    if (d.data()?.role === 'admin') {
      kept += 1;
      continue;
    }
    try {
      await auth.deleteUser(d.id);
    } catch {
      /* may already be gone */
    }
    await d.ref.delete();
    removed += 1;
  }

  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      if (await isAdminUser(user.uid, user.customClaims?.role)) continue;
      try {
        await auth.deleteUser(user.uid);
      } catch {
        /* gone */
      }
      await db.collection('users').doc(user.uid).delete();
      removed += 1;
    }
    pageToken = page.pageToken;
  } while (pageToken);

  console.log(`  users kept(admin)=${kept} removed=${removed}`);
  await wipeStorage();
}

async function ensureUser({ email, password, name, phone, role }) {
  let user;
  try {
    user = await auth.getUserByEmail(email);
    await auth.updateUser(user.uid, { password, displayName: name });
  } catch {
    user = await auth.createUser({
      email,
      password,
      displayName: name,
      emailVerified: true,
    });
  }
  await auth.setCustomUserClaims(user.uid, { role });
  await db
    .collection('users')
    .doc(user.uid)
    .set(
      {
        uid: user.uid,
        role,
        name,
        email,
        phone,
        fcmToken: null,
        isActive: true,
        profilePhotoUrl: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  return { uid: user.uid, name, email, phone, role };
}

async function addPayment({
  amount,
  customerId,
  bookingId,
  weddingId,
  target,
  paidAt,
}) {
  await db.collection('payments').add({
    bookingId: bookingId ?? null,
    weddingId: weddingId ?? null,
    customerId,
    amount,
    currency: 'INR',
    razorpayOrderId: `seed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    razorpayPaymentId: `pay_seed_${Math.random().toString(36).slice(2, 10)}`,
    razorpaySignature: null,
    status: 'paid',
    failureReason: null,
    target: target ?? null,
    createdAt: ts(paidAt),
    paidAt: ts(paidAt),
  });
}

async function seed() {
  console.log('\n=== STUDIO SETTINGS ===');
  await db.collection('settings').doc('studio').set(
    {
      name: '24 Moments',
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      hours: 'Every day, 9 AM to 8 PM',
      addressLine:
        'Plot 12, Banjara Hills Road No. 12, Hyderabad, Telangana 500034',
      gstin: '36AABCT1234A1Z5',
      state: 'Telangana',
      stateCode: '36',
      defaultAdvancePct: 30,
      invoicePrefix: 'TM',
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  console.log('\n=== SEED USERS ===');
  const crew = {
    lead1: await ensureUser({
      email: 'lead1@demo.24m',
      password: PASSWORD,
      name: 'Arjun Team Lead',
      phone: '9000000001',
      role: 'team_lead',
    }),
    lead2: await ensureUser({
      email: 'lead2@demo.24m',
      password: PASSWORD,
      name: 'Meera Team Lead',
      phone: '9000000002',
      role: 'team_lead',
    }),
    photo1: await ensureUser({
      email: 'photo1@demo.24m',
      password: PASSWORD,
      name: 'Rahul Photographer',
      phone: '9000000011',
      role: 'photographer',
    }),
    photo2: await ensureUser({
      email: 'photo2@demo.24m',
      password: PASSWORD,
      name: 'Sneha Photographer',
      phone: '9000000012',
      role: 'photographer',
    }),
    photo3: await ensureUser({
      email: 'photo3@demo.24m',
      password: PASSWORD,
      name: 'Vikram Photographer',
      phone: '9000000013',
      role: 'photographer',
    }),
    video1: await ensureUser({
      email: 'video1@demo.24m',
      password: PASSWORD,
      name: 'Karan Videographer',
      phone: '9000000021',
      role: 'videographer',
    }),
    video2: await ensureUser({
      email: 'video2@demo.24m',
      password: PASSWORD,
      name: 'Ananya Videographer',
      phone: '9000000022',
      role: 'videographer',
    }),
    editor1: await ensureUser({
      email: 'editor1@demo.24m',
      password: PASSWORD,
      name: 'Priya Editor',
      phone: '9000000031',
      role: 'editor',
    }),
    editor2: await ensureUser({
      email: 'editor2@demo.24m',
      password: PASSWORD,
      name: 'Dev Editor',
      phone: '9000000032',
      role: 'editor',
    }),
  };

  const customers = [];
  for (let i = 1; i <= 12; i++) {
    customers.push(
      await ensureUser({
        email: `customer${i}@demo.24m`,
        password: PASSWORD,
        name: `Customer ${i}`,
        phone: String(8000000000 + i),
        role: 'customer',
      }),
    );
  }
  console.log(`  crew=${Object.keys(crew).length} customers=${customers.length}`);

  // Packages
  console.log('\n=== PACKAGES ===');
  const pkgIds = [];
  for (const [name, amount] of [
    ['Silver Wedding', 150000],
    ['Gold Wedding', 250000],
    ['Platinum Wedding', 400000],
    ['Birthday Classic', 25000],
    ['Birthday Premium', 45000],
  ]) {
    const ref = await db.collection('packages').add({
      name,
      amountPaise: paise(amount),
      description: `${name} package`,
      lineItems: [{ label: name, amount: paise(amount) }],
      archived: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    pkgIds.push(ref.id);
  }

  // Gear
  console.log('\n=== GEAR ===');
  const gear = [];
  const gearDefs = [
    ['Sony A7IV #1', 'camera'],
    ['Sony A7IV #2', 'camera'],
    ['Canon R5 #1', 'camera'],
    ['85mm f/1.4', 'lens'],
    ['24-70mm f/2.8', 'lens'],
    ['DJI Air 3', 'drone'],
    ['Godox AD600', 'light'],
    ['Rode Wireless Go', 'audio'],
    ['Manfrotto Tripod', 'tripod'],
    ['WD 4TB Disk A', 'disk'],
    ['WD 4TB Disk B', 'disk'],
  ];
  for (const [name, kind] of gearDefs) {
    const ref = await db.collection('gearAssets').add({
      name,
      kind,
      serialNumber: `SN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      status: 'in_studio',
      notes: '',
      createdByAdminId: 'seed',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    gear.push({ id: ref.id, name, kind });
  }

  const PROGRESS = [
    'preparing',
    'crew_dispatched',
    'on_site',
    'shoot_in_progress',
    'shoot_complete',
    'data_first_copy',
    'data_copied',
    'sent_to_editing',
    'editing',
    'review_ready',
    'delivered',
  ];

  const couples = [
    ['Aisha', 'Rohan'],
    ['Diya', 'Kabir'],
    ['Isha', 'Aryan'],
    ['Anvi', 'Vivaan'],
    ['Myra', 'Aditya'],
    ['Kiara', 'Shaurya'],
    ['Sara', 'Reyansh'],
    ['Anaya', 'Atharv'],
    ['Pari', 'Dhruv'],
    ['Navya', 'Yash'],
  ];

  const cities = [
    'Hyderabad',
    'Bengaluru',
    'Chennai',
    'Mumbai',
    'Pune',
    'Jaipur',
    'Udaipur',
    'Goa',
    'Kochi',
    'Delhi',
  ];

  console.log('\n=== 10 WEDDINGS ===');
  const weddingIds = [];

  for (let i = 0; i < 10; i++) {
    const [bride, groom] = couples[i];
    const customer = customers[i];
    const weddingDay = noon(i * 3, 10, 0);
    const statusCycle = [
      'inquiry',
      'quotation_sent',
      'quotation_accepted',
      'advance_pending',
      'active',
      'active',
      'active',
      'completed',
      'delivered',
      'active',
    ][i];
    const total = paise([180000, 220000, 280000, 320000, 250000, 400000, 190000, 350000, 275000, 300000][i]);
    const advanceAmt = Math.round(total * 0.3);
    const advancePaid =
      statusCycle === 'inquiry' ||
      statusCycle === 'quotation_sent' ||
      statusCycle === 'quotation_accepted' ||
      statusCycle === 'advance_pending'
        ? false
        : true;

    const weddingRef = db.collection('weddings').doc();
    weddingIds.push(weddingRef.id);

    const quotationStatus =
      statusCycle === 'inquiry'
        ? 'draft'
        : statusCycle === 'quotation_sent'
          ? 'sent'
          : 'accepted';

    await weddingRef.set({
      customerId: customer.uid,
      customerName: customer.name,
      customerPhone: customer.phone,
      brideName: bride,
      groomName: groom,
      weddingDate: ts(weddingDay),
      primaryLocation: cities[i],
      eventLocation: cities[i],
      status: statusCycle,
      quotation: {
        status: quotationStatus,
        totalAmount: total,
        lineItems: [
          { label: 'Coverage', amount: Math.round(total * 0.6) },
          { label: 'Album + Cinema', amount: Math.round(total * 0.4) },
        ],
        notes: 'Demo quotation',
        version: 1,
        sentAt: quotationStatus !== 'draft' ? ts(noon(-10 + i)) : null,
        acceptedAt: quotationStatus === 'accepted' ? ts(noon(-8 + i)) : null,
      },
      advance: {
        percentage: 30,
        amount: advanceAmt,
        paidAmount: advancePaid ? advanceAmt : null,
        status: advancePaid
          ? 'paid'
          : statusCycle === 'advance_pending'
            ? 'requested'
            : 'not_requested',
        razorpayOrderId: null,
        razorpayPaymentId: null,
        paidAt: advancePaid ? ts(noon(-5 + i)) : null,
        requestedAt: statusCycle === 'advance_pending' || advancePaid ? ts(noon(-6 + i)) : null,
      },
      deliverables: {
        photos: true,
        videos: true,
        album: true,
        droneShots: i % 2 === 0,
        cinematicFilm: i % 3 === 0,
      },
      notes: `Seed wedding ${i + 1}`,
      createdAt: ts(noon(-20 + i)),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (advancePaid) {
      await addPayment({
        amount: advanceAmt,
        customerId: customer.uid,
        weddingId: weddingRef.id,
        target: 'wedding_advance',
        paidAt: noon(-5 + i),
      });
    }

    // Events for every wedding (calendar requires event subdocs)
    const eventSpecs = [
      { type: 'haldi', offset: -2, start: '09:00', end: '13:00' },
      { type: 'mehendi', offset: -1, start: '15:00', end: '20:00' },
      { type: 'sangeet', offset: -1, start: '19:00', end: '23:30' },
      { type: 'wedding', offset: 0, start: '08:00', end: '14:00' },
      { type: 'reception', offset: 0, start: '18:00', end: '23:00' },
    ];

    const eventIds = [];
    for (const [ei, spec] of eventSpecs.entries()) {
      const eventDate = noon(i * 3 + spec.offset, 12, 0);
      const stage = PROGRESS[Math.min(PROGRESS.length - 1, (i + ei) % PROGRESS.length)];
      const eventStatus =
        stage === 'delivered' || stage === 'review_ready'
          ? 'delivered'
          : stage === 'shoot_in_progress' || stage === 'on_site'
            ? 'in_progress'
            : stage === 'shoot_complete' ||
                stage === 'data_first_copy' ||
                stage === 'editing' ||
                stage === 'sent_to_editing' ||
                stage === 'data_copied'
              ? 'completed'
              : 'team_assigned';

      const brideLead = i % 2 === 0 ? crew.lead1 : crew.lead2;
      const groomLead = i % 2 === 0 ? crew.lead2 : crew.lead1;
      const bridePhoto = i % 2 === 0 ? crew.photo1 : crew.photo2;
      const groomPhoto = i % 2 === 0 ? crew.photo2 : crew.photo3;
      const brideVideo = crew.video1;
      const groomVideo = crew.video2;

      const eventRef = weddingRef.collection('events').doc();
      eventIds.push(eventRef.id);
      const assignedCrewUids = [
        ...new Set(
          [
            brideLead.uid,
            groomLead.uid,
            bridePhoto.uid,
            groomPhoto.uid,
            brideVideo.uid,
            groomVideo.uid,
            ei === 3 ? crew.editor1.uid : null,
          ].filter(Boolean),
        ),
      ];
      await eventRef.set({
        weddingId: weddingRef.id,
        eventType: spec.type,
        customLabel: null,
        eventDate: ts(eventDate),
        startTime: spec.start,
        endTime: spec.end,
        location: `${cities[i]} · ${spec.type}`,
        status: eventStatus,
        assignedCrewUids,
        brideName: bride,
        groomName: groom,
        brideSide: {
          teamLeadId: brideLead.uid,
          teamLeadName: brideLead.name,
          photographerIds: [bridePhoto.uid],
          photographerNames: [bridePhoto.name],
          videographerIds: [brideVideo.uid],
          videographerNames: [brideVideo.name],
        },
        groomSide: {
          teamLeadId: groomLead.uid,
          teamLeadName: groomLead.name,
          photographerIds: [groomPhoto.uid],
          photographerNames: [groomPhoto.name],
          videographerIds: [groomVideo.uid],
          videographerNames: [groomVideo.name],
        },
        progress: {
          stage,
          history: [
            {
              stage,
              at: ts(noon(-1)),
              byUid: brideLead.uid,
              note: 'Seeded stage',
            },
          ],
          updatedAt: FieldValue.serverTimestamp(),
        },
        album: {
          stage: i > 7 ? 'design_in_progress' : 'not_started',
          history: [],
          updatedAt: null,
        },
        diskDelivery: {
          stage: 'in_studio',
          history: [],
          updatedAt: null,
        },
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // Work assignment for photographer + editor
      await db.collection('workAssignments').add({
        parentType: 'weddingEvent',
        parentId: `${weddingRef.id}__${eventRef.id}`,
        weddingId: weddingRef.id,
        weddingEventId: eventRef.id,
        assigneeUid: bridePhoto.uid,
        assigneeName: bridePhoto.name,
        assigneeRole: 'photographer',
        title: `${spec.type} coverage · ${bride} & ${groom}`,
        description: 'Primary bride-side coverage',
        workDate: ts(eventDate),
        status: eventStatus === 'in_progress' ? 'in_progress' : 'pending',
        startedAt: eventStatus === 'in_progress' ? ts(noon(0)) : null,
        completedAt: null,
        blockedReason: null,
        createdByAdminId: 'seed',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (ei === 3) {
        // Main wedding day — editor task
        await db.collection('workAssignments').add({
          parentType: 'weddingEvent',
          parentId: `${weddingRef.id}__${eventRef.id}`,
          weddingId: weddingRef.id,
          weddingEventId: eventRef.id,
          assigneeUid: crew.editor1.uid,
          assigneeName: crew.editor1.name,
          assigneeRole: 'editor',
          title: `Edit highlights · ${bride} & ${groom}`,
          description: 'Color grade + teaser cut',
          workDate: ts(noon(i * 3 + 2)),
          status: i % 3 === 0 ? 'in_progress' : 'pending',
          startedAt: i % 3 === 0 ? ts(noon(0)) : null,
          completedAt: null,
          blockedReason: null,
          createdByAdminId: 'seed',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      // Gear checkout for wedding day events
      if (ei === 3 && gear[i]) {
        const asset = gear[i % gear.length];
        await db.collection('gearCheckouts').add({
          assetId: asset.id,
          assetName: asset.name,
          assetKind: asset.kind,
          parentType: 'weddingEvent',
          parentId: `${weddingRef.id}__${eventRef.id}`,
          weddingId: weddingRef.id,
          weddingEventId: eventRef.id,
          bookingId: null,
          checkedOutByUid: brideLead.uid,
          checkedOutByName: brideLead.name,
          checkedOutAt: ts(noon(i * 3 - 1)),
          returnedAt: i > 7 ? ts(noon(i * 3 + 1)) : null,
          returnedByUid: i > 7 ? brideLead.uid : null,
          conditionOut: 'good',
          conditionIn: i > 7 ? 'good' : null,
          notes: 'Seed checkout',
          status: i > 7 ? 'returned' : 'out',
        });
        await db
          .collection('gearAssets')
          .doc(asset.id)
          .update({
            status: i > 7 ? 'in_studio' : 'checked_out',
            updatedAt: FieldValue.serverTimestamp(),
          });
      }

      // Disk storage record
      await db.collection('storageRecords').add({
        bookingId: null,
        parentType: 'weddingEvent',
        parentId: `${weddingRef.id}__${eventRef.id}`,
        weddingId: weddingRef.id,
        weddingEventId: eventRef.id,
        bookingRef: `${bride}-${groom}-${spec.type}`,
        diskName: `Disk ${bride[0]}${groom[0]}-${spec.type}`,
        driveNumber: `D${i + 1}${ei + 1}`,
        physicalLocation: 'Studio shelf A',
        folderPath: `/weddings/${bride}_${groom}/${spec.type}`,
        notes: '',
        createdByAdminId: 'seed',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Installments for active+ weddings
    if (advancePaid) {
      const remaining = total - advanceAmt;
      const half = Math.round(remaining / 2);
      const inst1Paid = i >= 5;
      const inst2Paid = i >= 8;
      for (const [n, amount, paid] of [
        [1, half, inst1Paid],
        [2, remaining - half, inst2Paid],
      ]) {
        await db.collection('installments').add({
          weddingId: weddingRef.id,
          bookingId: null,
          parentType: 'wedding',
          parentId: weddingRef.id,
          installmentNumber: n,
          amount,
          dueDate: ts(noon(i * 3 - 3 + n)),
          status: paid ? 'paid' : n === 1 ? 'requested' : 'pending',
          razorpayOrderId: null,
          razorpayPaymentId: null,
          paidAt: paid ? ts(noon(-2 + n)) : null,
          createdAt: FieldValue.serverTimestamp(),
        });
        if (paid) {
          await addPayment({
            amount,
            customerId: customer.uid,
            weddingId: weddingRef.id,
            target: 'wedding_installment',
            paidAt: noon(-2 + n),
          });
        }
      }
    }

    await db.collection('notifications').add({
      userId: customer.uid,
      title: 'Wedding update',
      body: `${bride} & ${groom} — status ${statusCycle}`,
      data: { type: 'event_progress', weddingId: weddingRef.id },
      read: false,
      createdAt: new Date(),
    });

    console.log(
      `  ✓ ${bride} & ${groom} (${statusCycle}) events=${eventIds.length}`,
    );
  }

  console.log('\n=== 8 BIRTHDAY / CASUAL BOOKINGS ===');
  // Only service types the apps understand, so every sample shows a real name.
  const serviceTypes = [
    'birthday_shoot',
    'birthday_pre_shoot',
    'birthday_shoot',
    'newborn',
    'portrait',
    'corporate',
    'maternity',
    'cradle_shoot',
  ];
  const SERVICE_NAMES = {
    birthday_shoot: 'Birthday shoot', birthday_pre_shoot: 'Birthday pre-shoot', newborn: 'Newborn shoot',
    portrait: 'Portrait session', corporate: 'Corporate shoot', maternity: 'Maternity shoot', cradle_shoot: 'Cradle ceremony',
  };
  for (let i = 0; i < 8; i++) {
    const customer = customers[i + 4] ?? customers[i];
    const eventDate = noon(i * 2 - 2, 11 + (i % 5), 30); // some past, some future
    const total = paise([25000, 35000, 45000, 40000, 60000, 55000, 28000, 30000][i]);
    const advanceAmt = Math.round(total * 0.4);
    const photographer = [crew.photo1, crew.photo2, crew.photo3, crew.photo1][
      i % 4
    ];
    const statuses = [
      'confirmed',
      'confirmed',
      'in_progress',
      'completed',
      'delivered',
      'confirmed',
      'pending',
      'confirmed',
    ];
    const status = statuses[i];
    const advancePaid = status !== 'pending';
    const stage =
      status === 'in_progress'
        ? 'shoot_in_progress'
        : status === 'completed'
          ? 'editing'
          : status === 'delivered'
            ? 'delivered'
            : 'preparing';

    const bookingRef = db.collection('bookings').doc();
    await bookingRef.set({
      customerId: customer.uid,
      customerName: `${customer.name} (${['Aarav', 'Anika', 'Vihaan', 'Myra', 'Reyansh', 'Sara', 'Kabir', 'Diya'][i]})`,
      customerPhone: customer.phone,
      serviceType: serviceTypes[i],
      cameraCount: 2,
      eventDate: ts(eventDate),
      eventLocation: cities[i % cities.length],
      eventLocationCoords: null,
      notes: 'Seed birthday / casual shoot',
      status,
      assignedPhotographerId: photographer.uid,
      assignedPhotographerName: photographer.name,
      price: total,
      paymentStatus: status === 'delivered' ? 'paid' : 'unpaid',
      paymentOrderId: null,
      paymentId: null,
      quotation: {
        status: 'accepted',
        totalAmount: total,
        lineItems: [{ label: SERVICE_NAMES[serviceTypes[i]], amount: total }],
        notes: '',
        version: 1,
        sentAt: ts(noon(-10)),
        acceptedAt: ts(noon(-9)),
      },
      advance: {
        percentage: 40,
        amount: advanceAmt,
        paidAmount: advancePaid ? advanceAmt : null,
        status: advancePaid ? 'paid' : 'not_requested',
        razorpayOrderId: null,
        razorpayPaymentId: null,
        paidAt: advancePaid ? ts(noon(-4)) : null,
        requestedAt: null,
      },
      totalInstallments: 0,
      paidInstallmentsCount: 0,
      deliveryStatus: status === 'delivered' ? 'delivered' : 'pending',
      progress: {
        stage,
        history: [
          {
            stage,
            at: ts(noon(-1)),
            byUid: photographer.uid,
          },
        ],
        updatedAt: FieldValue.serverTimestamp(),
      },
      adminNotes: '',
      createdAt: ts(noon(-15 + i)),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (advancePaid) {
      await addPayment({
        amount: advanceAmt,
        customerId: customer.uid,
        bookingId: bookingRef.id,
        target: 'booking_advance',
        paidAt: noon(-4),
      });
    }
    if (status === 'delivered') {
      const balance = total - advanceAmt;
      await addPayment({
        amount: balance,
        customerId: customer.uid,
        bookingId: bookingRef.id,
        target: 'booking_balance',
        paidAt: noon(-1),
      });
    }

    await db.collection('workAssignments').add({
      parentType: 'booking',
      parentId: bookingRef.id,
      bookingId: bookingRef.id,
      assigneeUid: photographer.uid,
      assigneeName: photographer.name,
      assigneeRole: 'photographer',
      title: SERVICE_NAMES[serviceTypes[i]],
      description: 'Primary coverage',
      workDate: ts(eventDate),
      status:
        status === 'in_progress'
          ? 'in_progress'
          : status === 'completed' || status === 'delivered'
            ? 'done'
            : 'pending',
      startedAt: status === 'in_progress' ? ts(noon(0)) : null,
      completedAt:
        status === 'completed' || status === 'delivered' ? ts(noon(-1)) : null,
      blockedReason: null,
      createdByAdminId: 'seed',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Notify photographer
    await db.collection('notifications').add({
      userId: photographer.uid,
      title: 'Job assigned',
      body: `${SERVICE_NAMES[serviceTypes[i]]} on ${eventDate.toLocaleDateString('en-IN')}`,
      data: { type: 'job_assigned', bookingId: bookingRef.id },
      read: false,
      createdAt: new Date(),
    });

    console.log(`  ✓ booking ${serviceTypes[i]} ${status} → ${photographer.name}`);
  }

  // Notify admins
  const admins = await db.collection('users').where('role', '==', 'admin').get();
  for (const a of admins.docs) {
    await db.collection('notifications').add({
      userId: a.id,
      title: 'Seed complete',
      body: '10 weddings + 8 bookings loaded. Open Live board & Schedule.',
      data: { type: 'system' },
      read: false,
      createdAt: new Date(),
    });
  }

  console.log('\n=== DONE ===');
  console.log(PROJECT_ID?.startsWith('demo-') ? 'Sample password for all demo users: Test1234!' : 'Sample accounts use the private SEED_PASSWORD you supplied.');
  console.log('Crew: lead1@demo.24m, photo1@demo.24m, editor1@demo.24m, …');
  console.log('Customers: customer1@demo.24m … customer12@demo.24m');
  console.log('Reviewer: reviewer@24moments.app');
  await seedCrewInbox();
  await seedReviewer();
}

const REVIEWER_EMAIL = 'reviewer@24moments.app';

async function deleteQuery(snap) {
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  if (!snap.empty) await batch.commit();
}

/**
 * Dedicated App Store / Play sandbox: a customer with a photography
 * session that has a cash advance due. Preserve the studio profile.
 */
async function seedReviewer() {
  console.log('\n=== APP STORE REVIEWER SANDBOX ===');
  const password = reviewerPassword(PROJECT_ID, process.env.REVIEWER_PASSWORD);
  const studioRaw = await readReviewerStudio(db.collection('settings').doc('studio'));
  const reviewer = await ensureUser({
    email: REVIEWER_EMAIL,
    password,
    name: 'App Store Reviewer',
    phone: '9999990001',
    role: 'customer',
  });

  const [oldInv, oldBook, oldWed, oldPay, oldNotif] = await Promise.all([
    db.collection('invoices').where('customerId', '==', reviewer.uid).get(),
    db.collection('bookings').where('customerId', '==', reviewer.uid).get(),
    db.collection('weddings').where('customerId', '==', reviewer.uid).get(),
    db.collection('payments').where('customerId', '==', reviewer.uid).get(),
    db.collection('notifications').where('userId', '==', reviewer.uid).get(),
  ]);
  await deleteQuery(oldInv);
  await deleteQuery(oldBook);
  await deleteQuery(oldWed);
  await deleteQuery(oldPay);
  await deleteQuery(oldNotif);

  const studio = {
    legalName: String(studioRaw.name || '24 Moments'),
    address:
      String(studioRaw.addressLine || '') ||
      'Plot 12, Banjara Hills Road No. 12, Hyderabad, Telangana 500034',
    gstin: String(studioRaw.gstin || '36AABCT1234A1Z5'),
    state: String(studioRaw.state || 'Telangana'),
    stateCode: String(studioRaw.stateCode || '36'),
  };

  const total = paise(25000);
  const advanceAmt = paise(7500);
  const eventDate = noon(21, 16, 0);
  const bookingRef = db.collection('bookings').doc();
  await bookingRef.set({
    customerId: reviewer.uid,
    customerName: reviewer.name,
    customerPhone: reviewer.phone,
    serviceType: 'portrait',
    cameraCount: 2,
    eventDate: ts(eventDate),
    eventLocation: '24 Moments Studio, Banjara Hills, Hyderabad',
    eventLocationCoords: null,
    notes: 'App Store reviewer sandbox — in-person portrait photography session.',
    status: 'confirmed',
    assignedPhotographerId: null,
    assignedPhotographerName: null,
    price: total,
    paymentStatus: 'unpaid',
    paymentOrderId: null,
    paymentId: null,
    quotation: {
      status: 'accepted',
      totalAmount: total,
      lineItems: [
        { label: 'Portrait photography session (2 hours, studio)', amount: total },
      ],
      notes: 'In-person shoot at the studio. Not a digital good.',
      version: 1,
      sentAt: ts(noon(-3)),
      acceptedAt: ts(noon(-2)),
    },
    advance: {
      percentage: 30,
      amount: advanceAmt,
      paidAmount: null,
      status: 'requested',
      razorpayOrderId: null,
      razorpayPaymentId: null,
      paidAt: null,
      requestedAt: ts(noon(-1)),
    },
    totalInstallments: 0,
    paidInstallmentsCount: 0,
    deliveryStatus: 'pending',
    progress: {
      stage: 'preparing',
      history: [{ stage: 'preparing', at: ts(noon(-1)), byUid: 'seed' }],
      updatedAt: ts(noon(-1)),
    },
    reviewerSandbox: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection('notifications').add({
    userId: reviewer.uid,
    title: 'Cash advance due',
    body: 'Please pay ₹7,500 in cash at the studio to confirm your portrait session.',
    data: { type: 'advance_requested', bookingId: bookingRef.id },
    read: false,
    createdAt: new Date(),
  });

  console.log(
    `  ✓ ${REVIEWER_EMAIL}  booking=${bookingRef.id}  cash advance due`,
  );
}

function applyGst(inputtedPaise, taxMode) {
  const input = Math.max(0, Math.round(inputtedPaise));
  if (taxMode === 'exclusive') {
    const baseSubtotalPaise = input;
    const gstPaise = Math.round(baseSubtotalPaise * 0.18);
    return {
      baseSubtotalPaise,
      gstPaise,
      grandTotalPaise: baseSubtotalPaise + gstPaise,
    };
  }
  const grandTotalPaise = input;
  const baseSubtotalPaise = Math.round(grandTotalPaise / 1.18);
  const gstPaise = grandTotalPaise - baseSubtotalPaise;
  return { baseSubtotalPaise, gstPaise, grandTotalPaise };
}

function splitGst(gstPaise, supplyType) {
  if (supplyType === 'inter') {
    return { cgstPaise: 0, sgstPaise: 0, igstPaise: gstPaise };
  }
  const cgstPaise = Math.floor(gstPaise / 2);
  return { cgstPaise, sgstPaise: gstPaise - cgstPaise, igstPaise: 0 };
}

/**
 * 10 GST invoices spanning exclusive/inclusive, intra/inter, paid/partial/unpaid.
 * Safe to re-run: wipes only `invoices` then writes a fresh set.
 */
async function seedInvoices() {
  console.log('\n=== 10 GST INVOICES ===');
  await deleteCollection('invoices');

  const studioSnap = await db.collection('settings').doc('studio').get();
  const studioRaw = studioSnap.data() ?? {};
  const studio = {
    legalName: String(studioRaw.name || '24 Moments'),
    address:
      String(studioRaw.addressLine || '') ||
      'Plot 12, Banjara Hills Road No. 12, Hyderabad, Telangana 500034',
    gstin: String(studioRaw.gstin || '36AABCT1234A1Z5'),
    state: String(studioRaw.state || 'Telangana'),
    stateCode: String(studioRaw.stateCode || '36'),
  };

  const [weddingsSnap, bookingsSnap] = await Promise.all([
    db.collection('weddings').limit(10).get(),
    db.collection('bookings').limit(10).get(),
  ]);
  const weddings = weddingsSnap.docs;
  const bookings = bookingsSnap.docs;
  if (weddings.length === 0 && bookings.length === 0) {
    console.log('  skipped — no bookings/weddings to attach invoices to');
    return;
  }

  const w = (i) => weddings[i % Math.max(weddings.length, 1)];
  const b = (i) => bookings[i % Math.max(bookings.length, 1)];

  const longDesc =
    'Pre-wedding cinematic coverage at Golconda Fort including couple portraits, drone establishing shots, golden-hour montage, and a same-day teaser edit delivered to the family WhatsApp group. Location permissions, lighting assistants, and travel within Hyderabad city limits included.';

  const specs = [
    {
      taxMode: 'exclusive',
      supply: 'intra',
      status: 'paid',
      parent: 'wedding',
      idx: 0,
      client: {
        name: 'Aisha Reddy',
        phone: '+91 90000 10001',
        billingAddress: '12 Banjara Hills, Hyderabad, Telangana 500034',
        gstin: '36AABCU1111A1Z1',
        state: 'Telangana',
        stateCode: '36',
      },
      lines: [
        { description: 'Wedding day coverage — bride & groom wings', quantity: 1, unitRatePaise: paise(180000) },
        { description: 'Traditional album (40 sheets)', quantity: 1, unitRatePaise: paise(45000) },
      ],
    },
    {
      taxMode: 'exclusive',
      supply: 'intra',
      status: 'partial',
      parent: 'booking',
      idx: 0,
      client: {
        name: 'Aarav Sharma',
        phone: '+91 90000 10002',
        billingAddress: 'Jubilee Hills, Hyderabad, Telangana 500033',
        gstin: '',
        state: 'Telangana',
        stateCode: '36',
      },
      lines: [
        { description: 'Birthday shoot at home studio', quantity: 1, unitRatePaise: paise(25000) },
      ],
    },
    {
      taxMode: 'inclusive',
      supply: 'intra',
      status: 'unpaid',
      parent: 'booking',
      idx: 1,
      client: {
        name: 'Anika Rao',
        phone: '+91 90000 10003',
        billingAddress: 'Gachibowli, Hyderabad, Telangana 500032',
        gstin: '',
        state: 'Telangana',
        stateCode: '36',
      },
      lines: [
        { description: 'Baby shoot package (tax inclusive quote)', quantity: 1, unitRatePaise: paise(35400) },
      ],
    },
    {
      taxMode: 'exclusive',
      supply: 'inter',
      status: 'paid',
      parent: 'wedding',
      idx: 1,
      client: {
        name: 'Kabir Menon',
        phone: '+91 90000 10004',
        billingAddress: 'Indiranagar, Bengaluru, Karnataka 560038',
        gstin: '29AABCV2222B1Z8',
        state: 'Karnataka',
        stateCode: '29',
      },
      lines: [
        { description: 'Destination wedding coverage — Bengaluru', quantity: 1, unitRatePaise: paise(220000) },
        { description: 'Travel & stay (2 crew, 3 nights)', quantity: 1, unitRatePaise: paise(35000) },
      ],
    },
    {
      taxMode: 'inclusive',
      supply: 'inter',
      status: 'paid',
      parent: 'wedding',
      idx: 2,
      client: {
        name: 'Meera Joshi',
        phone: '+91 90000 10005',
        billingAddress: 'Bandra West, Mumbai, Maharashtra 400050',
        gstin: '27AABCW3333C1Z5',
        state: 'Maharashtra',
        stateCode: '27',
      },
      lines: [
        { description: 'Reception highlight film (inclusive of GST)', quantity: 1, unitRatePaise: paise(118000) },
      ],
    },
    {
      taxMode: 'exclusive',
      supply: 'inter',
      status: 'partial',
      parent: 'booking',
      idx: 2,
      client: {
        name: 'Vihaan Iyer',
        phone: '+91 90000 10006',
        billingAddress: 'Adyar, Chennai, Tamil Nadu 600020',
        gstin: '',
        state: 'Tamil Nadu',
        stateCode: '33',
      },
      lines: [
        { description: 'Corporate event — 2 cameras', quantity: 2, unitRatePaise: paise(18000) },
      ],
    },
    {
      taxMode: 'exclusive',
      supply: 'intra',
      status: 'paid',
      parent: 'wedding',
      idx: 3,
      client: {
        name: 'Saanvi Gupta',
        phone: '+91 90000 10007',
        billingAddress: 'Madhapur, Hyderabad, Telangana 500081',
        gstin: '36AABCX4444D1Z2',
        state: 'Telangana',
        stateCode: '36',
      },
      lines: [
        { description: 'Haldi + Mehendi coverage', quantity: 1, unitRatePaise: paise(85000) },
        { description: 'Sangeet coverage', quantity: 1, unitRatePaise: paise(55000) },
        { description: 'Drone add-on', quantity: 1, unitRatePaise: paise(15000) },
      ],
    },
    {
      taxMode: 'exclusive',
      supply: 'intra',
      status: 'unpaid',
      parent: 'booking',
      idx: 3,
      client: {
        name: 'Reyansh Patel',
        phone: '+91 90000 10008',
        billingAddress: 'Kondapur, Hyderabad, Telangana 500084',
        gstin: '',
        state: 'Telangana',
        stateCode: '36',
      },
      lines: [{ description: longDesc, quantity: 1, unitRatePaise: paise(60000) }],
    },
    {
      taxMode: 'inclusive',
      supply: 'intra',
      status: 'partial',
      parent: 'wedding',
      idx: 4,
      client: {
        name: 'Diya Nair',
        phone: '+91 90000 10009',
        billingAddress: 'Begumpet, Hyderabad, Telangana 500016',
        gstin: '',
        state: 'Telangana',
        stateCode: '36',
      },
      lines: [
        { description: 'Engagement ceremony (GST included in quote)', quantity: 1, unitRatePaise: paise(94400) },
      ],
    },
    {
      taxMode: 'exclusive',
      supply: 'inter',
      status: 'paid',
      parent: 'booking',
      idx: 4,
      client: {
        name: 'Arjun Kapoor',
        phone: '+91 90000 10010',
        billingAddress: 'Vasant Vihar, New Delhi, Delhi 110057',
        gstin: '07AABCY5555E1Z9',
        state: 'Delhi',
        stateCode: '07',
      },
      lines: [
        { description: 'Pre-wedding shoot at Location X (Mehrauli)', quantity: 1, unitRatePaise: paise(75000) },
        { description: 'Printed canvas (24x36) × 2', quantity: 2, unitRatePaise: paise(4500) },
      ],
    },
  ];

  let sequence = 0;
  const year = new Date().getFullYear();
  for (const spec of specs) {
    const parentDoc =
      spec.parent === 'wedding' && weddings.length
        ? w(spec.idx)
        : spec.parent === 'booking' && bookings.length
          ? b(spec.idx)
          : bookings[0] || weddings[0];
    if (!parentDoc) continue;
    const parentType =
      spec.parent === 'wedding' && weddings.length
        ? 'wedding'
        : spec.parent === 'booking' && bookings.length
          ? 'booking'
          : bookings.length
            ? 'booking'
            : 'wedding';

    const lineItems = spec.lines.map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unitRatePaise: li.unitRatePaise,
      amountPaise: Math.round(li.quantity * li.unitRatePaise),
    }));
    const inputtedPaise = lineItems.reduce((s, li) => s + li.amountPaise, 0);
    const { baseSubtotalPaise, gstPaise, grandTotalPaise } = applyGst(
      inputtedPaise,
      spec.taxMode,
    );
    const split = splitGst(gstPaise, spec.supply);
    sequence += 1;
    const invoiceNumber = `TM-${year}-${String(sequence).padStart(4, '0')}`;
    const issuedOn = ts(noon(-(specs.length - sequence)));

    await db.collection('invoices').add({
      invoiceNumber,
      sequence,
      issuedOn,
      parentType,
      parentId: parentDoc.id,
      taxMode: spec.taxMode,
      supplyType: spec.supply,
      gstRate: 0.18,
      studio,
      client: spec.client,
      lineItems,
      inputtedPaise,
      baseSubtotalPaise,
      gstPaise,
      ...split,
      grandTotalPaise,
      paymentStatus: spec.status,
      customerId: parentDoc.data()?.customerId ?? null,
      createdByUid: 'seed',
      createdAt: FieldValue.serverTimestamp(),
    });
    console.log(
      `  ✓ ${invoiceNumber} ${spec.taxMode} ${spec.supply} ${spec.status} ₹${(grandTotalPaise / 100).toLocaleString('en-IN')}`,
    );
  }

  await db.collection('counters').doc('invoices').set({
    year,
    last: sequence,
    updatedAt: FieldValue.serverTimestamp(),
  });
  console.log(`  counter set to ${sequence}`);
}

/** Well-formed crew inbox items so Alerts opens a real job, not a dead route. */
async function seedCrewInbox() {
  console.log('\n=== CREW INBOX ===');
  const roles = [
    ['photographer', 'photo1@demo.24m'],
    ['photographer', 'photo2@demo.24m'],
    ['team_lead', 'lead1@demo.24m'],
    ['editor', 'editor1@demo.24m'],
    ['videographer', 'video1@demo.24m'],
  ];
  const usersByEmail = {};
  for (const [, email] of roles) {
    const snap = await db.collection('users').where('email', '==', email).limit(1).get();
    if (!snap.empty) usersByEmail[email] = snap.docs[0];
  }

  const bookings = (await db.collection('bookings').limit(8).get()).docs;
  const weddings = (await db.collection('weddings').limit(3).get()).docs;
  let eventPair = null;
  if (weddings[0]) {
    const ev = await weddings[0].ref.collection('events').limit(1).get();
    if (!ev.empty) {
      eventPair = { weddingId: weddings[0].id, eventId: ev.docs[0].id };
    }
  }

  const items = [];
  const photo1 = usersByEmail['photo1@demo.24m'];
  const photo2 = usersByEmail['photo2@demo.24m'];
  const lead1 = usersByEmail['lead1@demo.24m'];
  const editor1 = usersByEmail['editor1@demo.24m'];
  const video1 = usersByEmail['video1@demo.24m'];

  if (photo1 && bookings[0]) {
    items.push({
      userId: photo1.id,
      title: 'Job assigned',
      body: 'Birthday shoot is on your calendar. Open the job to check location and stage.',
      data: { type: 'job_assigned', bookingId: bookings[0].id },
    });
  }
  if (photo1 && eventPair) {
    items.push({
      userId: photo1.id,
      title: 'Wedding event assigned',
      body: 'You are covering a wedding function. Tap to open the event brief.',
      data: {
        type: 'work_assigned',
        weddingId: eventPair.weddingId,
        eventId: eventPair.eventId,
      },
    });
  }
  if (photo2 && bookings[1]) {
    items.push({
      userId: photo2.id,
      title: 'Job assigned',
      body: 'A confirmed shoot needs a photographer. Details are in Jobs.',
      data: { type: 'job_assigned', bookingId: bookings[1].id },
    });
  }
  if (lead1 && eventPair) {
    items.push({
      userId: lead1.id,
      title: 'You are team lead',
      body: 'Coordinate crew for tomorrow’s function. Open the event to see both wings.',
      data: {
        type: 'work_assigned',
        weddingId: eventPair.weddingId,
        eventId: eventPair.eventId,
      },
    });
  }
  if (editor1) {
    items.push({
      userId: editor1.id,
      title: 'Edit queue',
      body: 'A highlight cut is waiting. Open Work to start or mark it done.',
      data: { type: 'work_assigned' },
    });
  }
  if (video1 && eventPair) {
    items.push({
      userId: video1.id,
      title: 'Video coverage assigned',
      body: 'You are on videography for a wedding function.',
      data: {
        type: 'work_assigned',
        weddingId: eventPair.weddingId,
        eventId: eventPair.eventId,
      },
    });
  }

  for (const item of items) {
    await db.collection('notifications').add({
      ...item,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  console.log(`  ✓ ${items.length} crew alerts`);
}

async function main() {
  const arg = process.argv[2];
  if (arg === '--wipe-only') {
    assertWipeAllowed(PROJECT_ID);
    console.log(`Target Firebase project: ${PROJECT_ID} (wipe only, keep admin)`);
    await wipe();
    console.log('\n=== CLEAN ===');
  } else if (arg === '--invoices') {
    console.log('GST invoices are no longer used. Seeding reviewer sandbox only.');
    console.log(`Target Firebase project: ${PROJECT_ID}`);
    await seedReviewer();
  } else if (arg === '--reviewer') {
    console.log(`Target Firebase project: ${PROJECT_ID} (reviewer sandbox, no wipe)`);
    await seedReviewer();
  } else if (arg === '--seed-only') {
    assertWipeAllowed(PROJECT_ID);
    await seed();
  } else {
    assertWipeAllowed(PROJECT_ID);
    await wipe();
    await seed();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
