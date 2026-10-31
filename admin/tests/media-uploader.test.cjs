const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');

test('upload remains busy until the delivery record is saved, preventing a second overlapping batch', async t => {
  let startSave, finishSave;
  const started = new Promise(resolve => { startSave = resolve; });
  const saving = new Promise(resolve => { finishSave = resolve; });
  t.mock.method(global, 'fetch', async () => ({ ok: true, json: async () => ({ uploadUrl: 'https://fixture.invalid/upload', publicUrl: 'https://fixture.invalid/photo.jpg', key: 'bookings/qa/photo.jpg' }) }));
  const previous = global.XMLHttpRequest;
  global.XMLHttpRequest = class {
    constructor() { this.upload = {}; this.status = 200; }
    open() {} setRequestHeader() {}
    send() { queueMicrotask(() => this.onload()); }
  };
  t.after(() => { global.XMLHttpRequest = previous; finishSave(); });
  const h = screenHarness('../../admin/components/MediaUploader.tsx');
  const props = { keyPrefix: 'bookings/qa', onUploaded: async () => { startSave(); await saving; } };
  h.render(props);
  h.find(node => node.type === 'input' && node.props.type === 'file')[0].props.onChange({ target: { files: [{ name: 'photo.jpg', type: 'image/jpeg', size: 10 }], value: 'photo.jpg' } });
  await started;
  h.render(props);
  assert.match(h.text(), /saving|uploading/i);
  assert.equal(h.find(node => node.type === 'button' && node.props.children.includes('Clear list')).length, 0);
  finishSave();
});

test('booking upload exposes a failed metadata save to the uploader retry control', async () => {
  const h = screenHarness('../../admin/components/BookingDeliveryPanel.tsx', {
    'firebase/firestore': {
      doc: () => ({ id: 'qa-delivery' }), collection: () => ({}), query: () => ({}), where: () => ({}), serverTimestamp: () => 'now',
      onSnapshot: (_, next) => { next({ empty: true }); return () => {}; },
      runTransaction: async () => { throw new Error('Fixture database unavailable'); },
    },
    '@/hooks/useAdminAuthUid': { useAdminAuthUid: () => 'qa-owner' },
  });
  const props = { bookingId: 'qa-booking', paymentCleared: true, onToast() {} };
  h.render(props); h.render(props);
  const uploader = h.find(node => node.props.keyPrefix === 'bookings/qa-booking')[0];
  const saving = uploader.props.onUploaded({ photoUrls: ['https://fixture.invalid/a.jpg'], videoUrls: [], keys: ['bookings/qa/a.jpg'], totalBytes: 10 });
  assert.equal(typeof saving?.then, 'function', 'The parent must await the delivery save.');
  await assert.rejects(saving, /database unavailable/);
});

test('delivery editor cannot be dismissed through backdrop or Cancel while a batch is uploading', () => {
  let closed = 0;
  const h = screenHarness('../../admin/components/EventDeliveryPanel.tsx', {
    'firebase/firestore': { doc: () => ({ id: 'qa-delivery' }) },
    '@/hooks/useDialog': { useDialog: () => ({ current: null }) },
  }, ['DeliveryEditor']);
  const props = { weddingId: 'wedding', eventId: 'event', parentId: 'wedding__event', adminUid: 'admin', delivery: null, onClose: () => { closed++; }, onSaved() {}, onError() {} };
  h.render(props, 'DeliveryEditor');
  h.find(node => node.props.onBusyChange)[0].props.onBusyChange(true);
  h.render(props, 'DeliveryEditor');
  h.find(node => node.type === 'div' && node.props.className?.includes('bg-black/60'))[0].props.onClick();
  h.find(node => node.type === 'button' && node.props.children.includes('Cancel'))[0].props.onClick();
  assert.equal(closed, 0, 'Closing would discard the uploaded media awaiting its delivery record.');
  h.find(node => node.props.onBusyChange)[0].props.onBusyChange(false);
  h.render(props, 'DeliveryEditor');
  h.find(node => node.type === 'button' && node.props.children.includes('Cancel'))[0].props.onClick();
  assert.equal(closed, 1);
});
