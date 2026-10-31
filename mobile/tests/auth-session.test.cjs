const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('./screen-harness.cjs');

test('creating an account does not sign it out before its profile write completes', t => {
  t.mock.timers.enable({ apis:['setTimeout'] });
  let authChanged, profileChanged, signOuts = 0;
  const h = screenHarness('../hooks/useAuth.ts', {
    'firebase/auth': { onAuthStateChanged: (_, fn) => { authChanged = fn; return () => {}; } },
    'firebase/firestore': { doc: (_, __, uid) => uid, onSnapshot: (_, fn) => { profileChanged = fn; return () => {}; } },
    'expo-router': { useRouter: () => ({ replace() {} }), useSegments: () => ['(auth)', 'register'] },
    '../lib/registration-state': { isCustomerRegistrationPending: email => email === 'new@example.com' },
    '../lib/expoRuntime': { isExpoGo: () => true },
    '../lib/session': { signOutAndClearPush: async () => { signOuts++; } },
  });
  h.render({}, 'useAuth');
  authChanged({ uid:'new-user', email:'new@example.com' });
  profileChanged({ exists:() => false });
  assert.equal(signOuts, 0, 'Auth signs in before users/{uid} is written during signup');
  profileChanged({ exists:() => true, data:() => ({role:'customer',isActive:true}) });
  const state = h.render({}, 'useAuth');
  assert.equal(state.user.uid, 'new-user');
  assert.equal(state.userDoc.role, 'customer');
});

test('account changes hide the previous profile until the new account snapshot arrives', t => {
  t.mock.timers.enable({ apis:['setTimeout'] });
  let authChanged, profileChanged;
  const h = screenHarness('../hooks/useAuth.ts', {
    'firebase/auth': { onAuthStateChanged: (_, fn) => { authChanged = fn; return () => {}; } },
    'firebase/firestore': { doc: (_, __, uid) => uid, onSnapshot: (_, fn) => { profileChanged = fn; return () => {}; } },
    'expo-router': { useRouter: () => ({ replace() {} }), useSegments: () => ['(customer)'] },
    '../lib/registration-state': { isCustomerRegistrationPending: () => false },
    '../lib/expoRuntime': { isExpoGo: () => true },
    '../lib/session': { signOutAndClearPush: async () => {} },
  });
  h.render({}, 'useAuth');
  authChanged({ uid:'account-a' });
  profileChanged({ exists:() => true, data:() => ({role:'customer',name:'Customer A'}) });
  assert.equal(h.render({}, 'useAuth').userDoc.name, 'Customer A');
  authChanged({ uid:'account-b' });
  const state = h.render({}, 'useAuth');
  assert.equal(state.user.uid, 'account-b');
  assert.equal(state.userDoc, null);
  assert.equal(state.loading, true);
});
