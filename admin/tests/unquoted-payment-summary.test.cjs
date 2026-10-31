const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');
const math = {};
new Function('exports', ts.transpileModule(fs.readFileSync(require.resolve('../lib/payment-math.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(math);
function render(booking) {
  const h = screenHarness('../../admin/app/(dashboard)/bookings/page.tsx', {
    '@tanstack/react-query': { useQuery: () => ({ data: [], isLoading: false, isError: false }) },
    '@/lib/payment-math': math,
  }, ['PaymentsSummaryRow']);
  h.render({ booking }, 'PaymentsSummaryRow');
  return h.text();
}
test('an unquoted booking must not be advertised as all paid', () => {
  const text = render({ id:'sample', price:0, paymentStatus:'unpaid', quotation:{totalAmount:0,status:'draft'} });
  assert.doesNotMatch(text, /All paid/);
  assert.match(text, /Quote pending/);
});
test('a priced and fully paid booking still shows all paid', () => {
  assert.match(render({ id:'sample', price:50000, paymentStatus:'paid' }), /All paid/);
});
test('an accepted fully discounted quote remains a quoted job with no payment due', () => {
  const text = render({ id:'sample', price:0, paymentStatus:'unpaid', quotation:{totalAmount:0,status:'accepted'} });
  assert.doesNotMatch(text, /Quote pending|No quote/);
  assert.match(text, /No payment due/);
});
