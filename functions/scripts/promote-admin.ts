/**
 * One-shot script to make an existing Firebase Auth user a fully-fledged
 * admin: sets the `role: 'admin'` custom claim AND ensures a Firestore
 * `users/{uid}` doc exists with role='admin' and isActive=true.
 *
 * Usage (from /functions):
 *   npx ts-node scripts/promote-admin.ts admin@example.com
 *
 * Preferred (uses admin/.env.local, email or uid):
 *   node --env-file=admin/.env.local admin/scripts/promote-admin.mjs admin@example.com
 *
 * Requires GOOGLE_APPLICATION_CREDENTIALS pointing at your service-account
 * JSON, OR running inside an environment with Application Default Credentials.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: ts-node scripts/promote-admin.ts <email>');
    process.exit(1);
  }

  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();
  const db = getFirestore();

  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (err) {
    console.error(`No Firebase Auth user found for ${email}`);
    console.error(err);
    process.exit(2);
  }

  console.log(`Found user ${email} (uid: ${user.uid})`);

  // Set custom claim — keep any existing claims, just override role.
  const existingClaims = (user.customClaims ?? {}) as Record<string, unknown>;
  await auth.setCustomUserClaims(user.uid, { ...existingClaims, role: 'admin' });
  console.log('  ✓ Set custom claim role=admin');

  // Upsert the Firestore profile.
  const ref = db.collection('users').doc(user.uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      uid: user.uid,
      role: 'admin',
      name: user.displayName ?? email.split('@')[0],
      email: user.email ?? email,
      phone: user.phoneNumber ?? '',
      fcmToken: null,
      isActive: true,
      profilePhotoUrl: user.photoURL ?? null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log('  ✓ Created users/' + user.uid + ' with role=admin, isActive=true');
  } else {
    await ref.update({
      role: 'admin',
      isActive: true,
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log('  ✓ Updated users/' + user.uid + ' to role=admin, isActive=true');
  }

  console.log(
    'Done. Tell the user to sign out and sign back in so the refreshed ID token picks up the new claim.',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(3);
});
