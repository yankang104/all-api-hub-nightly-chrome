const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);
const queueRules = load('src/modules/checkin/queue-rules.js');

test('Rust queue: direct Wasm claim keeps a single active account', async () => {
  const { withRustU32 } = await load('src/shared/rust-buffer.js');
  const { queueHeaderLength, queueOperations } = await queueRules;
  const values = new Uint32Array(queueHeaderLength + 2);
  values[5] = 2;
  values.set([1, 2], queueHeaderLength);
  const result = withRustU32(values, (rules, pointer, length) => {
    rules.queue_apply(queueOperations.claim, pointer, length);
    const output = new Uint32Array(rules.memory.buffer, pointer, length);
    assert.equal(output[0], 1);
    assert.equal(output[5], 1);
    assert.equal(output[queueHeaderLength], 2);
    assert.equal(output[12], 1);
    rules.queue_apply(queueOperations.claim, pointer, length);
    return Array.from(new Uint32Array(rules.memory.buffer, pointer, length));
  });
  assert.equal(result[0], 1);
  assert.equal(result[12], 0);
});

test('Rust queue: enqueue preserves order and excludes active, pending and duplicate accounts', async () => {
  const { applyQueueCommand, queueOperations } = await queueRules;
  const queue = {
    pendingAccountIds: ['waiting'],
    active: { accountId: 'active', tabId: 5, startedAt: 100 },
  };
  const result = applyQueueCommand(queue, queueOperations.enqueue, {
    accountIds: ['active', 'new', 'waiting', 'new', 'last', ''],
  });
  assert.equal(result.affected, 2);
  assert.deepEqual(queue.pendingAccountIds, ['waiting', 'new', 'last']);
  assert.equal(queue.active.accountId, 'active');
});

test('Rust queue: binding, finishing and rebinding cannot affect a different task', async () => {
  const { applyQueueCommand, queueOperations } = await queueRules;
  const queue = { pendingAccountIds: ['first', 'second'] };
  assert.equal(applyQueueCommand(queue, queueOperations.claim, { startedAt: 123 }).accepted, true);
  assert.deepEqual(queue.active, { accountId: 'first', tabId: 0, startedAt: 123, launching: true });
  assert.equal(applyQueueCommand(queue, queueOperations.claim, { startedAt: 999 }).accepted, false);
  assert.equal(
    applyQueueCommand(queue, queueOperations.bind, {
      accountId: 'second',
      tabId: 8,
      startedAt: 123,
    }).accepted,
    false,
  );
  assert.equal(
    applyQueueCommand(queue, queueOperations.bind, { accountId: 'first', tabId: 8, startedAt: 123 })
      .accepted,
    true,
  );
  assert.equal(
    applyQueueCommand(queue, queueOperations.rebind, { tabId: 9, nextTabId: 10 }).accepted,
    false,
  );
  assert.equal(
    applyQueueCommand(queue, queueOperations.rebind, { tabId: 8, nextTabId: 10 }).accepted,
    true,
  );
  assert.equal(queue.active.tabId, 10);
  assert.equal(applyQueueCommand(queue, queueOperations.finish, { tabId: 8 }).accepted, false);
  assert.equal(applyQueueCommand(queue, queueOperations.finish, { tabId: 10 }).accepted, true);
  assert.equal(queue.active, undefined);
  applyQueueCommand(queue, queueOperations.claim, { startedAt: 456 });
  assert.equal(queue.active.accountId, 'second');
});

test('Rust queue: a previous tab cannot reclaim or release a transferred task', async () => {
  const { applyQueueCommand, queueOperations, isQueueBusy } = await queueRules;
  const queue = { pendingAccountIds: ['alice'] };
  assert.equal(isQueueBusy(queue), true);
  applyQueueCommand(queue, queueOperations.claim, { startedAt: 123 });
  const opener = { accountId: 'alice', tabId: 8 };
  applyQueueCommand(queue, queueOperations.bind, opener);
  applyQueueCommand(queue, queueOperations.rebind, { tabId: 8, nextTabId: 10 });
  const transferred = structuredClone(queue);
  assert.equal(applyQueueCommand(queue, queueOperations.bind, opener).accepted, false);
  assert.equal(applyQueueCommand(queue, queueOperations.release, opener).accepted, false);
  assert.deepEqual(queue, transferred);
  assert.equal(isQueueBusy(queue), true);
  assert.equal(applyQueueCommand(queue, queueOperations.release, queue.active).accepted, true);
  assert.equal(isQueueBusy(queue), false);
});

test('Rust queue: cancellation returns the active task and removes selected pending accounts', async () => {
  const { applyQueueCommand, queueOperations } = await queueRules;
  const active = { accountId: 'active', tabId: 4, startedAt: 100 };
  const queue = { pendingAccountIds: ['first', 'second', 'third'], active };
  const result = applyQueueCommand(queue, queueOperations.cancel, {
    accountIds: ['second', 'active', 'unknown'],
  });
  assert.equal(result.affected, 2);
  assert.equal(result.abandoned, active);
  assert.equal(queue.active, undefined);
  assert.deepEqual(queue.pendingAccountIds, ['first', 'third']);
  assert.equal(
    applyQueueCommand(queue, queueOperations.bind, {
      accountId: 'active',
      tabId: 11,
      startedAt: 100,
    }).accepted,
    false,
  );
});

test('Rust queue: schedule progress follows claimed and completed accounts', async () => {
  const { applyQueueCommand, queueOperations } = await queueRules;
  const queue = { pendingAccountIds: [] };
  applyQueueCommand(queue, queueOperations.enqueue, {
    accountIds: ['first', 'second'],
    scheduledRun: { key: 'today', signature: 'plan' },
  });
  applyQueueCommand(queue, queueOperations.claim, { startedAt: 123 });
  applyQueueCommand(queue, queueOperations.syncSchedule);
  assert.deepEqual(queue.scheduledRun, {
    key: 'today',
    signature: 'plan',
    pendingAccountIds: ['second'],
    activeAccountId: 'first',
    startedAt: 123,
  });
  applyQueueCommand(queue, queueOperations.release, { accountId: 'first' });
  applyQueueCommand(queue, queueOperations.syncSchedule);
  assert.equal(queue.scheduledRun.activeAccountId, undefined);
  applyQueueCommand(queue, queueOperations.cancel, { accountIds: ['second'] });
  assert.equal(applyQueueCommand(queue, queueOperations.syncSchedule).scheduleComplete, true);
});

test('Rust queue: a new day can queue yesterday active account without losing its old run', async () => {
  const { applyQueueCommand, queueOperations } = await queueRules;
  const queue = {
    pendingAccountIds: [],
    active: { accountId: 'first', tabId: 8, startedAt: 123 },
    scheduledRun: {
      key: 'yesterday',
      signature: 'plan',
      pendingAccountIds: [],
      activeAccountId: 'first',
      startedAt: 123,
    },
  };
  applyQueueCommand(queue, queueOperations.enqueue, {
    accountIds: ['first', 'second'],
    scheduledRun: { key: 'today', signature: 'plan' },
    previousDay: true,
  });
  applyQueueCommand(queue, queueOperations.syncSchedule);
  assert.deepEqual(queue.pendingAccountIds, ['first', 'second']);
  assert.equal(queue.active.startedAt, 123);
  assert.equal(queue.scheduledRun.activeAccountId, 'first');
  assert.equal(queue.scheduledRun.startedAt, 123);
  applyQueueCommand(queue, queueOperations.finish, { tabId: 8 });
  applyQueueCommand(queue, queueOperations.syncSchedule);
  applyQueueCommand(queue, queueOperations.claim, { startedAt: 999 });
  applyQueueCommand(queue, queueOperations.syncSchedule);
  assert.equal(queue.active.accountId, 'first');
  assert.equal(queue.scheduledRun.startedAt, 999);
});

test('Rust queue: launch grace period keeps its exact timeout boundary', async () => {
  const { queueLaunchInFlight } = await queueRules;
  const active = { accountId: 'first', tabId: 0, startedAt: 100, launching: true };
  assert.equal(queueLaunchInFlight(active, 199, 100), true);
  assert.equal(queueLaunchInFlight(active, 200, 100), false);
  assert.equal(queueLaunchInFlight({ ...active, tabId: 1 }, 101, 100), false);
  assert.equal(queueLaunchInFlight({ ...active, launching: false }, 101, 100), false);
});
