const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('./screen-harness.cjs');

for (const role of ['customer', 'photographer', 'admin']) {
  test(`${role} logout preserves other account preferences and durable work sessions`, async () => {
    let confirmation, signOuts = 0, storageClears = 0;
    const native = new Proxy({ StyleSheet: { create: v => v }, Platform: { OS: 'ios' }, Alert: { alert: (_, __, buttons) => { confirmation = buttons; } }, Linking: { openURL: async () => {} } }, { get: (target, key) => target[key] || String(key) });
    const userDoc = { uid: 'qa-user', name: 'QA User', role, email: 'qa@example.invalid' };
    const h = screenHarness(`../app/(${role})/profile.tsx`, {
      'react-native': native,
      'expo-router': { useRouter: () => ({ replace() {}, back() {} }), useFocusEffect() {} },
      '../../hooks/useAuth': { useAuth: () => ({ user: { uid: 'qa-user' }, userDoc }) },
      '../../hooks/useCustomerSummary': { useCustomerSummary: () => ({ data: undefined }) },
      '../../lib/crew-profile': { formatCrewRating: () => '—', crewRoleLabel: () => 'Photographer' },
      '@tanstack/react-query': { useQuery: () => ({ data: [], refetch() {} }) },
      '../../lib/session': { signOutAndClearPush: async () => { signOuts++; } },
      '../../constants': { COLORS: {}, FONTS: {}, TYPE: {}, RADIUS: {}, ASYNC_STORAGE_KEYS: { notifications: 'legacy' }, LEGAL_URLS: { privacy: '/privacy', terms: '/terms' } },
      '@react-native-async-storage/async-storage': { __esModule: true, default: { clear: async () => { storageClears++; }, removeItem: async () => {} } },
    });
    h.render();
    const button = h.find(node => typeof node.props.onPress === 'function' && /sign\s*out/i.test(node.props.title || JSON.stringify(node.props.children)))[0];
    assert.ok(button, 'Sign out control is reachable');
    button.props.onPress();
    await confirmation.find(item => item.style === 'destructive').onPress();
    assert.equal(signOuts, 1);
    assert.equal(storageClears, 0, 'Do not clear the whole shared AsyncStorage database on logout.');
  });
}
