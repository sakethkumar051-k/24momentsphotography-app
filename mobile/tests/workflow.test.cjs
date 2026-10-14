const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const file = require('node:path').resolve(__dirname, '../lib/workflow.ts');
function load() {
  if (!fs.existsSync(file)) return {};
  const mod = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(mod, mod.exports);
  return mod.exports;
}
const workflow = load();
const stamp = (date) => ({ toDate: () => new Date(date) });
test('crew event ordering uses the function start time rather than the date placeholder time', () => {
  const events = [
    { id: 'evening', status: 'team_assigned', eventDate: stamp('2026-10-15T00:00:00'), startTime: '19:00' },
    { id: 'morning', status: 'team_assigned', eventDate: stamp('2026-10-15T12:00:00'), startTime: '09:00' },
  ];
  assert.deepEqual(workflow.crewEventList(events, 'active').map(e => e.id), ['morning', 'evening']);
});
test('crew jobs keep overdue work, put live jobs first, and move closed events to history', () => {
  const events = [
    { id: 'cancelled', status: 'cancelled', eventDate: stamp('2026-10-26') },
    { id: 'done', status: 'completed', eventDate: stamp('2026-10-25') },
    { id: 'next', status: 'team_assigned', eventDate: stamp('2026-10-20') },
    { id: 'old', status: 'scheduled', eventDate: stamp('2026-09-01') },
    { id: 'live', status: 'in_progress', eventDate: stamp('2026-10-13') },
    { id: 'delivered', status: 'delivered', eventDate: stamp('2026-10-12') },
  ];
  assert.deepEqual(workflow.crewEventList(events, 'active').map(e => e.id), ['live', 'old', 'next']);
  assert.deepEqual(workflow.crewEventList(events, 'completed').map(e => e.id), ['done', 'delivered']);
});
test('active daily work excludes completed items and keeps undated work visible last', () => {
  assert.equal(typeof workflow.groupAssignments, 'function');
  const groups = workflow.groupAssignments([
    { id: 'done', status: 'done', workDate: stamp('2026-10-12T12:00:00') },
    { id: 'later', status: 'pending', workDate: stamp('2026-10-13T12:00:00') },
    { id: 'unknown', status: 'blocked' },
    { id: 'first', status: 'in_progress', workDate: stamp('2026-10-11T12:00:00') },
  ], 'active');
  assert.deepEqual(groups.map(([day, items]) => [day, items.map(a => a.id)]), [
    ['2026-10-11', ['first']], ['2026-10-13', ['later']], ['Undated', ['unknown']],
  ]);
});
test('completed work remains reachable with most recent day first', () => {
  assert.equal(typeof workflow.groupAssignments, 'function');
  assert.deepEqual(workflow.groupAssignments([
    { id: 'old', status: 'done', workDate: stamp('2026-10-01T12:00:00') },
    { id: 'new', status: 'done', workDate: stamp('2026-10-11T12:00:00') },
    { id: 'active', status: 'pending' },
  ], 'completed').flatMap(([, items]) => items.map(a => a.id)), ['new', 'old']);
});
test('next action explains blocked and completed states without hiding logging', () => {
  assert.equal(typeof workflow.assignmentNextStep, 'function');
  assert.match(workflow.assignmentNextStep('blocked'), /resume/i);
  assert.match(workflow.assignmentNextStep('done'), /log/i);
  assert.match(workflow.assignmentNextStep('pending'), /start/i);
});
test('hours reject partial numbers and enforce the supported range', () => {
  assert.equal(typeof workflow.parseWorkHours, 'function');
  for (const bad of ['4abc', '1e1', '', 'Infinity', '0.4', '24.1']) assert.equal(workflow.parseWorkHours(bad), null);
  assert.equal(workflow.parseWorkHours(' 4.5 '), 4.5);
  assert.equal(workflow.parseWorkHours('24'), 24);
});
test('wedding countdown uses local calendar days on every screen', () => {
  assert.equal(typeof workflow.calendarDaysUntil, 'function');
  assert.equal(workflow.calendarDaysUntil(new Date(2026, 9, 25, 0), new Date(2026, 9, 13, 23, 59)), 12);
  assert.equal(workflow.calendarDaysUntil(new Date(2026, 9, 13, 22), new Date(2026, 9, 13, 8)), 0);
  assert.equal(workflow.calendarDaysUntil(null), null);
});

test('seven-day schedule includes today through day six, across month boundaries', () => {
  assert.equal(typeof workflow.calendarWindow, 'function');
  const now = new Date(2026, 9, 29, 17, 40);
  const { start, end } = workflow.calendarWindow(now, 7);
  assert.equal(start.getDate(), 29);
  assert.equal(start.getHours(), 0);
  assert.equal(end.getMonth(), 10);
  assert.equal(end.getDate(), 4);
  assert.equal(end.getHours(), 23);
  assert.ok(new Date(2026, 10, 4, 23, 59, 59, 999) <= end);
  assert.ok(new Date(2026, 10, 5, 0) > end);
  assert.equal(now.getHours(), 17);
});

test('legacy venues stay readable and absent venues do not produce empty labels', () => {
  assert.equal(typeof workflow.weddingVenue, 'function');
  assert.equal(workflow.weddingVenue({ primaryLocation: 'Studio', eventLocation: 'Old venue' }), 'Studio');
  assert.equal(workflow.weddingVenue({ primaryLocation: ' ', eventLocation: 'Old venue' }), 'Old venue');
  assert.equal(workflow.weddingVenue({}), 'Venue not set');
});

test('owner live work puts working and blocked people before future pending work', () => {
  assert.equal(typeof workflow.liveAssignments, 'function');
  assert.deepEqual(workflow.liveAssignments([
    { id: 'future', status: 'pending', workDate: stamp('2026-11-09') },
    { id: 'old', status: 'pending', workDate: stamp('2026-10-01') },
    { id: 'done', status: 'done' },
    { id: 'unknown', status: 'pending' },
    { id: 'blocked', status: 'blocked' },
    { id: 'working', status: 'in_progress', workDate: stamp('2026-10-14') },
  ]).map(item => item.id), ['working', 'blocked', 'old', 'future', 'unknown']);
});

test('same-day functions use their actual start time in the schedule', () => {
  assert.equal(typeof workflow.eventStartMillis, 'function');
  const date = new Date(2026, 9, 14, 12);
  const at = time => workflow.eventStartMillis(date, time);
  assert.ok(at('09:00') < at('12:00'));
  assert.ok(at('15:00') < at('19:00'));
  assert.equal(at('99:00'), date.getTime());
  assert.equal(at(''), date.getTime());
  assert.equal(date.getHours(), 12);
});
