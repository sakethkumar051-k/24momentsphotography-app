const test = require('node:test');
const assert = require('node:assert/strict');

test('reviewer setup reads the existing studio profile without changing it', async () => {
  const { readReviewerStudio } = await import('../lib/reviewer-studio.mjs');
  let writes = 0;
  const studio = { name: 'Real Studio', phone: '+91 1234567890' };
  const ref = {
    get: async () => ({ exists: true, data: () => studio }),
    set: async () => { writes++; },
  };
  assert.deepEqual(await readReviewerStudio(ref), studio);
  assert.equal(writes, 0);
});

test('reviewer setup fails safely if the studio profile is missing', async () => {
  const { readReviewerStudio } = await import('../lib/reviewer-studio.mjs');
  await assert.rejects(
    readReviewerStudio({ get: async () => ({ exists: false }) }),
    /studio profile/i,
  );
});

test('production reviewer setup rejects a missing private password', async () => {
  const { reviewerPassword } = await import('../lib/reviewer-studio.mjs');
  assert.throws(() => reviewerPassword('moments-app-621be', ''), /REVIEWER_PASSWORD/);
  assert.equal(reviewerPassword('moments-app-621be', 'private-test-value'), 'private-test-value');
});
