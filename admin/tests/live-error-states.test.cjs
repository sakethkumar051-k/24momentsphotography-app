const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');

test('failed notifications listener is shown with a retry, not an empty inbox', () => {
  let fail;
  const h = screenHarness('../../admin/components/NotificationBell.tsx', {
    'next/navigation': { useRouter: () => ({ push() {} }) },
    '@/hooks/useAdminAuthUid': { useAdminAuthUid: () => 'qa-admin' },
    '@/hooks/useDialog': { useDialog: () => ({ current: null }) },
    'firebase/firestore': { collection() {}, query() {}, where() {}, orderBy() {}, limit() {}, onSnapshot: (_, __, error) => { fail = error; return () => {}; } },
  });
  h.render();
  fail(new Error('Fixture denied'));
  h.render();
  h.find(node => node.props['aria-label'] === 'Notifications')[0].props.onClick();
  h.render();
  assert.match(h.text(), /could not load|couldn.t load/i);
  assert.match(h.text(), /try again|retry/i);
});

test('failed change-request listener stays visible with a recovery action', () => {
  let fail;
  const h = screenHarness('../../admin/components/ChangeRequestInbox.tsx', {
    'firebase/firestore': { collection() {}, query() {}, where() {}, onSnapshot: (_, __, error) => { fail = error; return () => {}; } },
  });
  h.render();
  fail(new Error('Fixture denied'));
  h.render();
  assert.match(h.text(), /could not load|couldn.t load/i);
  assert.match(h.text(), /try again|retry/i);
});
