const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');

test('deletion confirmation waits for hydration before accepting input', () => {
  const h = screenHarness('../../admin/app/delete-account/DeleteAccountForm.tsx');
  h.render();
  let checkbox = h.find(node => node.type === 'input' && node.props.type === 'checkbox')[0];
  assert.equal(checkbox.props.disabled, true, 'An SSR checkbox click before React attaches must not be lost.');
  h.render();
  checkbox = h.find(node => node.type === 'input' && node.props.type === 'checkbox')[0];
  assert.equal(checkbox.props.disabled, false);
  checkbox.props.onChange({ target: { checked: true } });
  h.render();
  const submit = h.find(node => node.type === 'button' && node.props.type === 'submit')[0];
  assert.equal(submit.props.disabled, false);
});
