const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');

for (const [file, name, props] of [
  ['../../admin/app/(dashboard)/bookings/page.tsx', 'ChatSection', { bookingId: 'qa-booking', adminUid: 'owner' }],
  ['../../admin/app/(dashboard)/weddings/page.tsx', 'WeddingChatTab', { wedding: { id: 'qa-wedding' } }],
  ['../../admin/components/EventCrewChat.tsx', 'default', { weddingId: 'qa-wedding', eventId: 'qa-event' }],
]) {
  test(`${name} preserves the next message typed while an earlier send is pending`, async () => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const h = screenHarness(file, {
      '@/hooks/useAdminAuthUid': { useAdminAuthUid: () => 'owner' },
      '@/lib/call-fn': { callFn: () => pending },
      'firebase/firestore': { collection() {}, query() {}, orderBy() {}, onSnapshot: () => () => {} },
    }, name === 'default' ? [] : [name]);
    h.render(props, name);
    const input = () => h.find(node => node.type === 'input' || node.type === 'textarea')[0];
    input().props.onChange({ target: { value: 'First message' } });
    h.render(props, name);
    const saving = h.find(node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    input().props.onChange({ target: { value: 'Next draft' } });
    finish(); await saving;
    h.render(props, name);
    assert.equal(input().props.value, 'Next draft');
  });
}
