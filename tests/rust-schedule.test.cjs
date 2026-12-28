const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);

function schedule(patch = {}) {
  return { enabled: true, time: '09:00', weekdays: [0, 1, 2, 3, 4, 5, 6], ...patch };
}

test('Schedule keeps all accounts distinct from an empty selection', async () => {
  const { normalizeSchedule, retainScheduleAccounts } = await load(
    'src/modules/checkin/schedule-rules.js',
  );
  assert.deepEqual(retainScheduleAccounts(schedule(), []), schedule());
  assert.deepEqual(
    retainScheduleAccounts(schedule({ accountIds: ['removed'] }), []),
    schedule({ accountIds: [] }),
  );
  assert.equal(normalizeSchedule(schedule({ time: '24:00' })).enabled, false);
  assert.equal(normalizeSchedule(schedule({ weekdays: [] })).enabled, false);
  assert.equal(normalizeSchedule(schedule({ accountIds: ['valid', null] })).enabled, false);
});

test('Rust schedule: actual Wasm picks the first enabled future candidate', async () => {
  const { withRustF64 } = await load('src/shared/rust-buffer.js');
  const selected = withRustF64([1, 90, 2, 110, 3, 120], (rules, pointer, length) =>
    rules.next_checkin_schedule(pointer, length, true, 1 << 3, 100),
  );
  assert.equal(selected, 2);
  assert.equal(
    withRustF64([1, 110], (rules, pointer, length) =>
      rules.next_checkin_schedule(pointer, length, false, 1 << 1, 100),
    ),
    -1,
  );
});

test('Rust schedule: next occurrence is strict and due occurrence is inclusive', async () => {
  const { findNextSchedule, findDueSchedule } = await load('src/modules/checkin/schedule-rules.js');
  const now = new Date(2026, 11, 21, 9, 0, 0, 0);
  const next = findNextSchedule(schedule(), now);
  assert.equal(next.getDate(), 22);
  assert.equal(next.getHours(), 9);
  assert.equal(findDueSchedule(schedule(), now).getTime(), now.getTime());
  assert.equal(findDueSchedule(schedule(), new Date(2026, 11, 21, 8, 59)), null);
  assert.equal(findNextSchedule(schedule({ enabled: false }), now), null);
  assert.equal(findDueSchedule(schedule({ weekdays: [] }), now), null);
});

test('Rust schedule: weekday selection keeps local calendar dates across month boundaries', async () => {
  const { findNextSchedule, findDueSchedule } = await load('src/modules/checkin/schedule-rules.js');
  const now = new Date(2026, 11, 31, 23, 59);
  const selected = schedule({ weekdays: [5] });
  const next = findNextSchedule(selected, now);
  assert.equal(next.getFullYear(), 2027);
  assert.equal(next.getMonth(), 0);
  assert.equal(next.getDate(), 1);
  assert.equal(next.getDay(), 5);
  assert.equal(findDueSchedule(selected, now), null);
});

test('Rust schedule: selection omits complete, busy, attention and interrupted failures', async () => {
  const { selectScheduledAccounts } = await load('src/modules/checkin/schedule-rules.js');
  const day = '2026-12-21';
  const statuses = {
    [`done:${day}`]: 'done',
    [`busy:${day}`]: 'running',
    [`attention:${day}`]: 'attention',
    [`interrupted:${day}`]: 'failed',
    [`retry:${day}`]: 'failed',
    [`other-day:2026-12-20`]: 'done',
  };
  const selected = [
    'done',
    'busy',
    'attention',
    'interrupted',
    'retry',
    'new',
    'removed',
    'other-day',
  ];
  assert.deepEqual(
    selectScheduledAccounts(
      selected,
      new Set(selected.filter((accountId) => accountId !== 'removed')),
      statuses,
      { interrupted: { scheduledCheckinInterrupted: true } },
      day,
    ),
    ['retry', 'new', 'other-day'],
  );
});

test('Rust schedule: recovery excludes queued, live and active accounts without mixing account IDs', async () => {
  const { selectInterruptedAccounts } = await load('src/modules/checkin/schedule-rules.js');
  assert.deepEqual(
    selectInterruptedAccounts(
      ['pending', 'live', 'active'],
      ['pending', 'stale', 'active', 'live', 'a:b'],
    ),
    ['stale', 'a:b'],
  );
  assert.deepEqual(selectInterruptedAccounts([], []), []);
  assert.deepEqual(selectInterruptedAccounts([], ['first', 'second']), ['first', 'second']);
});

test('Rust buffer: both numeric bridges release buffers when a callback fails', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const { withRustU32, withRustF64 } = await load('src/shared/rust-buffer.js');
  for (const withBuffer of [withRustU32, withRustF64]) {
    const values = Array.from({ length: 32768 }, (_, index) => index);
    withBuffer(values, () => undefined);
    const initialSize = checkinRules().memory.buffer.byteLength;
    for (let attempt = 0; attempt < 12; attempt++) {
      assert.throws(
        () =>
          withBuffer(values, () => {
            throw new Error('expected callback failure');
          }),
        /expected callback failure/,
      );
    }
    assert.equal(checkinRules().memory.buffer.byteLength, initialSize);
  }
});
