const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');

async function dialog(status) {
  const h = screenHarness('../../admin/components/RecordPaymentDialog.tsx', {
    '@/hooks/useDialog': { useDialog: () => ({ current: null }) },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async () => undefined }) },
    '@/lib/payment-math': { paiseForInput: n => String(n / 100), parseRupeesInput: n => Number(n) * 100 },
    '@/lib/utils': { formatCurrency: n => `₹${n / 100}` },
    'firebase/firestore': { collection() {}, query() {}, where() {}, orderBy() {}, getDocs: async () => ({ docs: [{ id: 'part-1', data: () => ({ installmentNumber: 1, amount: 3000, status }) }] }) },
  });
  const props = { parentType: 'booking', parentId: 'qa-booking', advanceOpen: false, balanceOpen: true, balanceAmountPaise: 10000, onClose() {}, onRecorded() {} };
  h.render(props); await new Promise(resolve => setImmediate(resolve)); h.render(props); h.render(props);
  return h;
}
test('requested installments are settled before the final-balance action is offered', async () => {
  const h = await dialog('requested');
  assert.match(h.text(), /A part payment/);
  assert.doesNotMatch(h.text(), /Final balance \/ mark paid/);
});
test('cancelled installments are not offered as collectible part payments', async () => {
  const h = await dialog('cancelled');
  assert.doesNotMatch(h.text(), /A part payment/);
  assert.match(h.text(), /Final balance \/ mark paid/);
});

test('recording a part payment refreshes the cached booking part-payment list', async () => {
  const invalidated = [];
  const calls = [];
  const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');
  const h = screenHarness('../../admin/components/RecordPaymentDialog.tsx', {
    '@/hooks/useDialog': { useDialog: () => ({ current: null }) },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async filter => { invalidated.push(filter.queryKey); } }) },
    '@/lib/call-fn': { callFn: async (name, input) => { calls.push([name, input]); return {}; } },
    '@/lib/payment-math': { paiseForInput: n => String(n / 100), parseRupeesInput: n => Number(n) * 100 },
    '@/lib/utils': { formatCurrency: n => `₹${n / 100}` },
    'firebase/firestore': { collection() {}, query() {}, where() {}, orderBy() {}, getDocs: async () => ({ docs: [{ id: 'part-1', data: () => ({ installmentNumber: 1, amount: 3000, status: 'requested' }) }] }) },
  });
  let recorded = 0;
  const props = { parentType: 'booking', parentId: 'qa-booking', advanceOpen: false, balanceOpen: true, balanceAmountPaise: 10000, onClose() {}, onRecorded() { recorded++; } };
  h.render(props); await new Promise(resolve => setImmediate(resolve)); h.render(props); h.render(props);
  const [button] = h.find(node => node.type === 'button' && /Record/.test(h.text.call({}, node) || '') && typeof node.props?.onClick === 'function' && /Record/.test(JSON.stringify(node.props.children)));
  assert.ok(button, 'record button is rendered');
  await button.props.onClick({ preventDefault() {} });
  assert.equal(calls[0]?.[0], 'recordOfflinePayment');
  assert.equal(recorded, 1);
  assert.deepEqual(invalidated, [['admin-installments']]);
});
