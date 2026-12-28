const test = require('node:test');
const assert = require('node:assert/strict');

function eventChannel() {
  const listeners = new Set();
  return {
    addListener: (listener) => listeners.add(listener),
    removeListener: (listener) => listeners.delete(listener),
    emit: (...args) => listeners.forEach((listener) => listener(...args)),
    size: () => listeners.size,
  };
}

test('management and side panel apply balance changes without reloading or restoring stale data', async (t) => {
  const reads = [];
  const messages = [];
  const onChanged = eventChannel();
  const onMessage = eventChannel();
  const oldBalances = { example: { quota: 1 } };
  const newBalances = { example: { quota: 2, checkinReward: 1 } };
  globalThis.document = { createElement: () => ({ relList: { supports: () => true } }) };
  globalThis.chrome = {
    runtime: {
      getManifest: () => require('../public/manifest.json'),
      onMessage,
      sendMessage(message, respond) {
        messages.push(message.type);
        respond({ ok: true, feature: { live: [], queue: { pending: ['example'] } } });
      },
    },
    storage: {
      onChanged,
      local: {
        async get(keys) {
          reads.push(keys);
          return { balances: oldBalances };
        },
        async set() {},
      },
    },
  };
  t.after(() => {
    delete globalThis.chrome;
    delete globalThis.document;
  });
  const surfaces = [];
  for (const name of ['management', 'sidepanel']) {
    const { appRuntime, subscribeManagementChanges } = await import(
      `../src/entries/management-app.js?${name}`
    );
    const store = appRuntime.scope.Ui;
    const unsubscribe = subscribeManagementChanges(store.getState());
    await store.getState().load();
    assert.deepEqual(store.getState().balances, oldBalances);
    assert.deepEqual(store.getState().queue.pending, ['example']);
    surfaces.push({ store, unsubscribe });
  }
  assert.notEqual(surfaces[0].store, surfaces[1].store);
  assert.equal(reads.length, 2);
  for (const keys of reads) assert.equal(new Set(keys).size, 10);
  assert.deepEqual(messages, ['GET_LIVE_TASKS', 'GET_LIVE_TASKS']);
  onChanged.emit({ balances: { newValue: newBalances } }, 'session');
  for (const { store } of surfaces) assert.deepEqual(store.getState().balances, oldBalances);
  const inFlight = surfaces.map(({ store }) => store.getState().load());
  onChanged.emit({ balances: { newValue: newBalances }, launchMode: { newValue: 'tab' } }, 'local');
  await Promise.all(inFlight);
  for (const { store } of surfaces) {
    assert.deepEqual(store.getState().balances, newBalances);
    assert.equal(store.getState().launchMode, 'tab');
  }
  surfaces[0].unsubscribe();
  onChanged.emit({ balances: { oldValue: newBalances } }, 'local');
  assert.deepEqual(surfaces[0].store.getState().balances, newBalances);
  assert.deepEqual(surfaces[1].store.getState().balances, {});
  assert.equal(reads.length, 4);
  assert.equal(messages.length, 4);
  onMessage.emit({ type: 'STATUS_CHANGED' });
  await new Promise(setImmediate);
  assert.equal(reads.length, 5);
  assert.equal(messages.length, 5);
  surfaces[1].unsubscribe();
  assert.equal(onChanged.size(), 0);
  assert.equal(onMessage.size(), 0);
});
