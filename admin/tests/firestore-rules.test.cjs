const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

test('current role and active state govern Firestore reads and assignment writes', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
  // Resolve the same Firebase SDK copy used by rules-unit-testing. This also
  // works when the optional test package is installed outside the worktree.
  const firestoreSdk = require.resolve('firebase/firestore', {
    paths: [path.dirname(require.resolve('@firebase/rules-unit-testing'))],
  });
  const { doc, getDoc, setDoc, updateDoc } = require(firestoreSdk);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const environment = await initializeTestEnvironment({
    projectId: 'demo-24moments-rules',
    firestore: {
      host,
      port: Number(port),
      rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8'),
    },
  });
  try {
    await environment.clearFirestore();
    await environment.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await Promise.all([
        setDoc(doc(db, 'users/owner'), { role: 'admin', isActive: true }),
        setDoc(doc(db, 'users/legacy'), { role: 'admin' }),
        setDoc(doc(db, 'users/disabled'), { role: 'admin', isActive: false }),
        setDoc(doc(db, 'users/deletedCustomer'), { uid: 'deletedCustomer', role: 'customer', isActive: false }),
        setDoc(doc(db, 'users/cleanupPending'), { uid: 'cleanupPending', role: 'customer', isActive: true }),
        setDoc(doc(db, 'accountDeletions/cleanupPending'), { requestedByUid: 'cleanupPending', status: 'pending' }),
        setDoc(doc(db, 'users/demoted'), { role: 'customer', isActive: true }),
        setDoc(doc(db, 'users/crew'), { role: 'editor', isActive: true }),
        setDoc(doc(db, 'users/otherCrew'), { role: 'editor', isActive: true }),
        setDoc(doc(db, 'bookings/private'), { customerId: 'customer', assignedPhotographerId: null }),
        setDoc(doc(db, 'bookings/deletedOwner'), { customerId: 'deletedCustomer', assignedPhotographerId: null }),
        setDoc(doc(db, 'bookings/cleanupPending'), { customerId: 'cleanupPending', assignedPhotographerId: null }),
        setDoc(doc(db, 'notifications/deletedNotice'), { userId: 'deletedCustomer', read: false }),
        setDoc(doc(db, 'workAssignments/task'), { parentType: 'booking', parentId: 'private', assigneeUid: 'crew', title: 'Edit selects', workDate: new Date() }),
      ]);
    });
    const as = (uid, role) => environment.authenticatedContext(uid, { role }).firestore();
    await assertSucceeds(getDoc(doc(as('owner', 'admin'), 'bookings/private')));
    await assertSucceeds(getDoc(doc(as('legacy', 'admin'), 'bookings/private')));
    await assertSucceeds(getDoc(doc(as('claimOnly', 'admin'), 'bookings/private')));
    await assertFails(getDoc(doc(as('disabled', 'admin'), 'bookings/private')));
    await assertSucceeds(getDoc(doc(as('deletedCustomer', 'customer'), 'users/deletedCustomer')));
    await assertFails(getDoc(doc(as('deletedCustomer', 'customer'), 'bookings/deletedOwner')));
    await assertFails(getDoc(doc(as('deletedCustomer', 'customer'), 'notifications/deletedNotice')));
    await assertFails(getDoc(doc(as('cleanupPending', 'customer'), 'bookings/cleanupPending')));
    await assertFails(getDoc(doc(as('demoted', 'admin'), 'bookings/private')));
    await assertSucceeds(getDoc(doc(as('crew', 'editor'), 'workAssignments/task')));
    await assertFails(getDoc(doc(as('otherCrew', 'editor'), 'workAssignments/task')));
    await assertFails(updateDoc(doc(as('crew', 'editor'), 'workAssignments/task'), { title: 'Changed by client' }));
  } finally {
    try {
      await environment.clearFirestore();
    } finally {
      await environment.cleanup();
    }
  }
});
