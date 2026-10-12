const test = require('node:test');
const assert = require('node:assert/strict');
const { crewRoleLabel, formatCrewRating } = require('../lib/crew-profile.ts');

test('crew profile names the actual role', () => {
  assert.equal(crewRoleLabel('photographer'), 'Photographer');
  assert.equal(crewRoleLabel('videographer'), 'Videographer');
  assert.equal(crewRoleLabel('team_lead'), 'Team lead');
  assert.equal(crewRoleLabel('editor'), 'Editor');
});

test('crew profile does not invent a rating', () => {
  assert.equal(formatCrewRating(undefined), '—');
  assert.equal(formatCrewRating({ average: 0, count: 0 }), '—');
  assert.equal(formatCrewRating({ average: 4.76, count: 3 }), '4.8');
});
