const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('./screen-harness.cjs');
const native = new Proxy({ StyleSheet: { create: value => value }, Platform: { OS: 'ios' }, Dimensions: { get: () => ({ width: 390, height: 844 }) }, useWindowDimensions: () => ({ width: 390, height: 844 }) }, { get: (target, key) => target[key] ?? String(key) });
const overrides = {
  'react-native': native,
  'zod': require('zod'),
  '../../lib/validators': { nameError: () => null, isValidIndianMobile: () => true, normalizeIndianMobile: value => value, emailError: () => null },
  '../../hooks/useAuth': { useAuth: () => ({ user: null, userDoc: null, loading: false, error: null }) },
};

test('login fields, navigation and password visibility have meaningful accessibility labels', () => {
  const h = screenHarness('../app/(auth)/login.tsx', overrides);
  h.render();
  for (const label of ['Email', 'Password']) assert.equal(h.find(node => node.type === 'TextInput' && node.props.accessibilityLabel === label).length, 1);
  let toggle = h.find(node => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === 'Show password')[0];
  assert.ok(toggle);
  toggle.props.onPress(); h.render();
  assert.equal(h.find(node => node.props.accessibilityLabel === 'Hide password').length, 1);
  assert.equal(h.find(node => node.props.accessibilityRole === 'link' && node.props.accessibilityLabel === 'Create account').length, 1);
});

test('registration identifies every field and each password toggle independently', () => {
  const h = screenHarness('../app/(auth)/register.tsx', overrides);
  h.render();
  for (const label of ['Full Name', 'Email', 'Phone Number', 'Password', 'Confirm Password']) assert.equal(h.find(node => node.type === 'TextInput' && node.props.accessibilityLabel === label).length, 1, label);
  for (const label of ['Show password', 'Show confirm password']) assert.equal(h.find(node => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label).length, 1);
  assert.equal(h.find(node => node.props.accessibilityRole === 'link' && node.props.accessibilityLabel === 'Sign in').length, 1);
  assert.doesNotMatch(h.text(), /follow cash payments/i);
});
