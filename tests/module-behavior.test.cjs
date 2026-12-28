const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { test } = require('node:test');
const esbuild = require('esbuild');

const workspace = path.resolve(__dirname, '..');
const plain = (value) => JSON.parse(JSON.stringify(value));

const backgroundBundle = esbuild.buildSync({
  stdin: {
    contents: `
      export { handleEntryMutation, startBackground } from './src/entries/background.js';
      export { accountService } from './src/modules/accounts/service.js';
      export { siteService, bgSitesState } from './src/modules/sites/service.js';
      export { proxyService } from './src/modules/proxies/service.js';
      export { recordService } from './src/modules/records/service.js';
      export { checkinService } from './src/modules/checkin/service.js';
      export {
        bgCheckinState,
        navigateTaskTab,
        launchCheckin,
        finishCheckin,
        expireStalledTasks,
        runDirectCheckin,
        parseDirectResponse,
        getSiteResultWords,
      } from './src/modules/checkin/service.js';
      export { learningService } from './src/modules/learning/service.js';
      export {
        bgLearningState,
        checkinEvidence,
        summarizeLearning,
        mergeLearningEvents,
        buildLearnedWorkflow,
        buildLearnedLogin,
        normalizeLearningEvent,
        latestLearningLogin,
      } from './src/modules/learning/service.js';
    `,
    resolveDir: workspace,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
});

test('records: displayed daily reward accepts multiline US dollars and excludes unconfirmed totals', () => {
  const { services } = browserFixture();
  const readReward = services.recordService.readRewardText;
  assert.deepEqual(plain(readReward('今日已获得\nUS$6.50\n已连续签到7天\n今日已签到', 1)), {
    reward: 6.5,
    symbol: '$',
  });
  assert.equal(readReward('今日已获得\nUS$6.50\n未签到', 1), null);
  assert.equal(readReward('昨日已获得\nUS$6.50\n今日已签到', 1), null);
});

function browserFixture(
  seed = {},
  { checkinControlSeen = true, clock = Date, autoStart = true } = {},
) {
  const local = structuredClone(seed);
  const session = {};
  const tabs = new Set([1, 2]);
  const tabUrls = new Map();
  const messages = [];
  let onAlarm;
  let onMessage;
  let registeredListeners = 0;
  let nextTabId = 10;
  const proxy = { value: { mode: 'system' }, clears: 0, rejectControl: false };
  const event = () => ({
    addListener() {
      registeredListeners++;
    },
    removeListener() {},
  });
  function storageArea(data) {
    return {
      async get(keys) {
        if (keys == null) return structuredClone(data);
        if (typeof keys === 'string') return { [keys]: structuredClone(data[keys]) };
        if (Array.isArray(keys)) {
          return Object.fromEntries(keys.map((key) => [key, structuredClone(data[key])]));
        }
        return structuredClone({ ...keys, ...data });
      },
      async set(values) {
        Object.assign(data, structuredClone(values));
      },
      async remove(keys) {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key];
      },
    };
  }
  const chrome = {
    storage: { local: storageArea(local), session: storageArea(session), onChanged: event() },
    runtime: {
      id: 'test-extension',
      getURL: (filename) => `chrome-extension://test-extension/${filename}`,
      getManifest: () => ({ version: '0.2.2' }),
      sendMessage: async () => ({ ok: true }),
      onInstalled: event(),
      onStartup: event(),
      onMessage: {
        addListener(listener) {
          registeredListeners++;
          onMessage = listener;
        },
      },
      openOptionsPage: async () => {},
    },
    alarms: {
      create: async () => {},
      clear: async () => true,
      onAlarm: {
        addListener(listener) {
          onAlarm = listener;
        },
      },
    },
    proxy: {
      settings: {
        async set({ value }) {
          proxy.value = structuredClone(value);
        },
        async get() {
          return {
            value: structuredClone(proxy.value),
            levelOfControl: proxy.rejectControl
              ? 'controlled_by_other_extensions'
              : 'controlled_by_this_extension',
          };
        },
        async clear() {
          proxy.clears++;
          proxy.value = { mode: 'system' };
        },
      },
    },
    tabs: {
      async get(id) {
        if (!tabs.has(id)) throw new Error('No tab');
        return { id, windowId: 1, url: tabUrls.get(id) ?? 'https://example.test/login' };
      },
      async create({ url }) {
        const id = nextTabId++;
        tabs.add(id);
        tabUrls.set(id, url);
        return { id, windowId: 1, url };
      },
      async update(id, patch) {
        if (!tabs.has(id)) throw new Error('No tab');
        if (patch.url) tabUrls.set(id, patch.url);
        return { id, windowId: 1, url: tabUrls.get(id) ?? 'https://example.test/login' };
      },
      query: async () => [],
      remove: async (id) => tabs.delete(id),
      async sendMessage(tabId, request, options) {
        messages.push(structuredClone({ tabId, request, options }));
        return { ok: true, checkinControlSeen };
      },
      onCreated: event(),
      onUpdated: event(),
      onRemoved: event(),
    },
    action: {
      onClicked: event(),
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {},
    },
    sidePanel: { setPanelBehavior: async () => {} },
    webNavigation: {
      onErrorOccurred: event(),
      onCreatedNavigationTarget: event(),
      getAllFrames: async ({ tabId }) => [
        { frameId: 0, url: tabUrls.get(tabId) ?? 'https://example.test/login' },
      ],
    },
    webRequest: { onAuthRequired: event() },
    cookies: { getAll: async () => [], getAllCookieStores: async () => [] },
  };
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    chrome,
    Date: clock,
    console,
    URL,
    Blob,
    TextEncoder,
    TextDecoder,
    AbortController,
    crypto: webcrypto,
    setTimeout,
    clearTimeout,
    setInterval: (...args) => {
      const timer = setInterval(...args);
      timer.unref();
      return timer;
    },
    clearInterval,
    fetch: async () => {
      throw new Error('Unexpected network request in service test');
    },
  });
  vm.runInContext(backgroundBundle.outputFiles[0].text, context, { timeout: 10000 });
  if (autoStart) module.exports.startBackground();
  return {
    services: module.exports,
    registeredListeners: () => registeredListeners,
    sendManagementMessage(message) {
      const sender = { id: chrome.runtime.id, url: chrome.runtime.getURL('options.html') };
      return new Promise((resolve) => {
        assert.equal(onMessage(message, sender, resolve), true);
      });
    },
    local,
    session,
    proxy,
    tabs,
    tabUrls,
    messages,
    onAlarm,
    chrome,
  };
}

test('service imports do not start the background, and explicit startup registers listeners once', () => {
  const fixture = browserFixture({}, { autoStart: false });
  assert.equal(typeof fixture.services.recordService.getBalances, 'function');
  assert.equal(fixture.registeredListeners(), 0);
  fixture.services.startBackground();
  const firstStartupListenerCount = fixture.registeredListeners();
  assert.ok(firstStartupListenerCount > 0);
  fixture.services.startBackground();
  assert.equal(fixture.registeredListeners(), firstStartupListenerCount);
});

test('startup: the first management message waits for the running recovery', async () => {
  const fixture = browserFixture({}, { autoStart: false });
  const recovery = Promise.withResolvers();
  const read = fixture.chrome.storage.local.get;
  fixture.chrome.storage.local.get = async (keys) => {
    if (keys === 'launchMode') await recovery.promise;
    return read(keys);
  };
  fixture.services.startBackground();
  let responded = false;
  const reply = fixture.sendManagementMessage({ type: 'GET_LIVE_TASKS' }).then((response) => {
    responded = true;
    return response;
  });
  await new Promise(setImmediate);
  assert.equal(responded, false);
  recovery.resolve();
  const response = await reply;
  assert.equal(response.ok, true, response.error);
  assert.deepEqual(plain(response.feature.queue.pending), []);
});

test('check-in and learning do not restart a login page while Chrome is still loading it', async () => {
  const { chrome, services } = browserFixture();
  const loginUrl = 'https://slow.test/login';
  const opened = [];
  chrome.tabs.update = async (tabId, { url }) => {
    opened.push(url);
  };
  chrome.tabs.get = async () => ({
    url: 'about:blank',
    pendingUrl: opened.at(-1),
    status: opened.length ? 'loading' : 'complete',
  });
  await services.navigateTaskTab(1, loginUrl);
  assert.deepEqual(opened, [loginUrl]);
});

function scheduledBrowser(hour = 9, savedData = {}, day = 14) {
  let now = new Date(2026, 11, day, hour).getTime();
  class ScheduleClock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  }
  const fixture = browserFixture(
    {
      sites: [{ id: 'site', name: 'Site', loginUrl: 'https://schedule.test/login' }],
      accounts: [{ id: 'alice', siteId: 'site', username: 'alice', loginMethod: 'manual' }],
      checkinSchedule: { enabled: true, time: '08:00', weekdays: [1] },
      ...savedData,
    },
    { clock: ScheduleClock },
  );
  fixture.advanceTo = (day, hour, minutes = 0) => {
    now = new Date(2026, 11, day, hour, minutes).getTime();
  };
  fixture.alarm = async (name, scheduledTime = now) => {
    fixture.onAlarm({ name, scheduledTime });
    await new Promise(setImmediate);
  };
  return fixture;
}

test('schedule: an alarm arriving during startup does not block recovery or run twice', async () => {
  const fixture = scheduledBrowser(8);
  await fixture.alarm('checkin-schedule');
  assert.equal(fixture.session.checkinQueue?.active?.accountId, 'alice');
  await fixture.services.checkinService.cancel(['alice']);
  await fixture.alarm('checkin-schedule');
  assert.equal(fixture.session.checkinQueue.active, undefined);
});

test('schedule: a late start runs once even after cancellation and a browser restart', async () => {
  const first = scheduledBrowser();
  await new Promise(setImmediate);
  assert.equal(first.session.checkinQueue.active.accountId, 'alice');
  await first.services.checkinService.cancel(['alice']);
  const restarted = scheduledBrowser(11, first.local);
  await new Promise(setImmediate);
  assert.equal(restarted.session.checkinQueue?.active, undefined);
});

function scheduledAccounts(...ids) {
  return ids.map((id) => ({ id, siteId: 'site', username: id, loginMethod: 'manual' }));
}

test('schedule: restarting the browser continues only accounts that have not started', async () => {
  const first = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob', 'carol') });
  await new Promise(setImmediate);
  assert.equal(first.local.status['alice:2026-12-14'], 'running');
  assert.deepEqual(first.session.checkinQueue.pendingAccountIds, ['bob', 'carol']);
  const restarted = scheduledBrowser(10, first.local);
  await new Promise(setImmediate);
  assert.deepEqual(
    {
      alice: restarted.local.status['alice:2026-12-14'],
      active: restarted.session.checkinQueue?.active?.accountId,
      pending: restarted.session.checkinQueue?.pendingAccountIds,
    },
    { alice: 'failed', active: 'bob', pending: ['carol'] },
  );
  assert.match(restarted.local.results.alice.message, /浏览器.*中断.*无法确认/);
  const again = scheduledBrowser(11, restarted.local);
  await new Promise(setImmediate);
  assert.equal(again.local.status['bob:2026-12-14'], 'failed');
  assert.equal(again.session.checkinQueue.active.accountId, 'carol');
  assert.deepEqual(again.session.checkinQueue.pendingAccountIds, []);
  assert.deepEqual(again.local.results.alice, restarted.local.results.alice);
});

test('schedule: cancelling a waiting account excludes it from browser recovery', async () => {
  const first = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob', 'carol') });
  await new Promise(setImmediate);
  await first.services.checkinService.cancel(['bob']);
  const restarted = scheduledBrowser(10, first.local);
  await new Promise(setImmediate);
  assert.equal(restarted.session.checkinQueue?.active?.accountId, 'carol');
  assert.deepEqual(restarted.session.checkinQueue.pendingAccountIds, []);
  assert.equal(restarted.local.results.bob, undefined);
});

test('schedule: cancelling the active account advances the saved queue without recording a failure', async () => {
  const first = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob', 'carol') });
  await new Promise(setImmediate);
  await first.services.checkinService.cancel(['alice']);
  await new Promise(setImmediate);
  assert.equal(first.session.checkinQueue.active.accountId, 'bob');
  const restarted = scheduledBrowser(10, first.local);
  await new Promise(setImmediate);
  assert.equal(restarted.local.results.alice, undefined);
  assert.equal(restarted.local.status['alice:2026-12-14'], undefined);
  assert.equal(restarted.local.status['bob:2026-12-14'], 'failed');
  assert.equal(restarted.session.checkinQueue.active.accountId, 'carol');
});

test('schedule: a background restart keeps the live task and its queue intact', async () => {
  const fixture = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob') });
  await new Promise(setImmediate);
  const task = fixture.session['task:10'];
  await fixture.services.checkinService.recover();
  assert.equal(fixture.session['task:10'].runId, task.runId);
  assert.equal(fixture.local.status['alice:2026-12-14'], 'running');
  assert.deepEqual(fixture.session.checkinQueue.pendingAccountIds, ['bob']);
  assert.equal(fixture.local.results?.alice, undefined);
});

test('schedule: a result saved before shutdown survives queue recovery', async () => {
  for (const ok of [true, false]) {
    const first = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob') });
    await new Promise(setImmediate);
    await first.services.bgCheckinState.V.complete({ accountId: 'alice', ok, message: 'saved' });
    const restarted = scheduledBrowser(10, first.local);
    await new Promise(setImmediate);
    assert.deepEqual(restarted.local.results.alice, first.local.results.alice);
    assert.equal(restarted.session.checkinQueue.active.accountId, 'bob');
    assert.deepEqual(restarted.session.checkinQueue.pendingAccountIds, []);
  }
});

test('schedule: a disabled plan or a new day cannot resume old waiting accounts', async () => {
  const first = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob') });
  await new Promise(setImmediate);
  const tomorrow = scheduledBrowser(10, first.local, 15);
  await first.services.checkinService.saveSchedule({
    ...first.local.checkinSchedule,
    enabled: false,
  });
  const disabled = scheduledBrowser(10, first.local);
  await new Promise(setImmediate);
  for (const restarted of [tomorrow, disabled]) {
    assert.equal(restarted.session.checkinQueue?.active, undefined);
    assert.equal(restarted.local.status['alice:2026-12-14'], 'failed');
    assert.equal(restarted.local.status['alice:2026-12-15'], undefined);
  }
});

test('schedule: a new execution day starts its own plan after yesterday was interrupted', async () => {
  const first = scheduledBrowser(9, {
    accounts: scheduledAccounts('alice', 'bob'),
    checkinSchedule: { enabled: true, time: '08:00', weekdays: [1, 2] },
  });
  await new Promise(setImmediate);
  const tomorrow = scheduledBrowser(9, first.local, 15);
  await new Promise(setImmediate);
  assert.equal(tomorrow.local.status['alice:2026-12-14'], 'failed');
  assert.equal(tomorrow.local.status['alice:2026-12-15'], 'running');
  assert.equal(tomorrow.session.checkinQueue.active.accountId, 'alice');
  assert.deepEqual(tomorrow.session.checkinQueue.pendingAccountIds, ['bob']);
});

test('schedule: an edited plan cannot automatically repeat an interrupted submission', async () => {
  const first = scheduledBrowser(9, { accounts: scheduledAccounts('alice', 'bob', 'carol') });
  await new Promise(setImmediate);
  await first.services.checkinService.saveSchedule({
    ...first.local.checkinSchedule,
    accountIds: ['alice', 'carol'],
  });
  const restarted = scheduledBrowser(10, first.local);
  await new Promise(setImmediate);
  assert.equal(restarted.session.checkinQueue?.active?.accountId, 'carol');
  assert.deepEqual(restarted.session.checkinQueue.pendingAccountIds, []);
  assert.equal(restarted.local.status['alice:2026-12-14'], 'failed');
});

test('schedule: a restart leaves an earlier manual batch out of scheduled recovery', async () => {
  const first = scheduledBrowser(7, { accounts: scheduledAccounts('alice', 'bob', 'carol') });
  await new Promise(setImmediate);
  await first.services.checkinService.startBatch(['alice', 'bob']);
  await new Promise(setImmediate);
  first.advanceTo(14, 8);
  await first.alarm('checkin-schedule');
  assert.deepEqual(first.session.checkinQueue.pendingAccountIds, ['bob', 'carol']);
  const restarted = scheduledBrowser(10, first.local);
  await new Promise(setImmediate);
  assert.equal(restarted.session.checkinQueue?.active?.accountId, 'carol');
  assert.deepEqual(restarted.session.checkinQueue.pendingAccountIds, []);
  assert.equal(restarted.local.results?.alice, undefined);
});

test('schedule: a blocked run starts after learning ends without restarting the browser', async () => {
  const fixture = scheduledBrowser();
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learning',
    accountId: 'alice',
    createdAt: new Date(2026, 11, 14, 9).getTime(),
  };
  await new Promise(setImmediate);
  assert.equal(fixture.session.checkinQueue?.active, undefined);
  await fixture.alarm('checkin-queue-watchdog');
  assert.equal(fixture.session.checkinQueue?.active, undefined);
  delete fixture.session['learn:1'];
  await fixture.alarm('checkin-queue-watchdog');
  assert.equal(fixture.session.checkinQueue?.active?.accountId, 'alice');
});

test('schedule: a blocked alarm cannot retry on another day or with an edited plan', async () => {
  for (const change of ['next-day', 'edit']) {
    const fixture = scheduledBrowser(7, {
      checkinSchedule: { enabled: true, time: '08:00', weekdays: [1, 2] },
    });
    await new Promise(setImmediate);
    fixture.advanceTo(14, 8);
    fixture.session.networkToolLock = { kind: 'test', at: new Date(2026, 11, 14, 8).getTime() };
    await fixture.alarm('checkin-schedule');
    assert.equal(fixture.session.checkinQueue?.active, undefined);
    delete fixture.session.networkToolLock;
    if (change === 'next-day') fixture.advanceTo(15, 9);
    else {
      await fixture.services.checkinService.saveSchedule({
        ...fixture.local.checkinSchedule,
        accountIds: ['alice'],
      });
    }
    await fixture.alarm('checkin-queue-watchdog');
    assert.equal(fixture.session.checkinQueue?.active, undefined, change);
  }
});

test('schedule: duplicate alarms append eligible accounts once to a running batch', async () => {
  const fixture = scheduledBrowser(7, {
    accounts: scheduledAccounts('alice', 'bob', 'carol', 'done', 'waiting', 'other'),
    status: { 'done:2026-12-14': 'done', 'waiting:2026-12-14': 'attention' },
    checkinSchedule: {
      enabled: true,
      time: '08:00',
      weekdays: [1],
      accountIds: ['alice', 'bob', 'carol', 'done', 'waiting'],
    },
  });
  await new Promise(setImmediate);
  await fixture.services.checkinService.startBatch(['alice', 'bob']);
  await new Promise(setImmediate);
  fixture.advanceTo(14, 8);
  await Promise.all([fixture.alarm('checkin-schedule'), fixture.alarm('checkin-schedule')]);
  assert.equal(fixture.session.checkinQueue.active.accountId, 'alice');
  assert.deepEqual(fixture.session.checkinQueue.pendingAccountIds, ['bob', 'carol']);
});

test('schedule: early startup and delayed alarms do not run on the wrong day', async () => {
  const fixture = scheduledBrowser(7);
  await new Promise(setImmediate);
  assert.equal(fixture.session.checkinQueue?.active, undefined);
  fixture.advanceTo(15, 9);
  await fixture.alarm('checkin-schedule', new Date(2026, 11, 14, 8).getTime());
  await fixture.services.checkinService.recover();
  assert.equal(fixture.session.checkinQueue?.active, undefined);
});

test('schedule: waking after two daily alarms runs only the current day once', async () => {
  const fixture = scheduledBrowser(7, {
    accounts: scheduledAccounts('alice', 'bob'),
    checkinSchedule: { enabled: true, time: '08:00', weekdays: [1, 2] },
    status: { 'bob:2026-12-15': 'done' },
  });
  await new Promise(setImmediate);
  const yesterday = new Date(2026, 11, 14, 8).getTime();
  fixture.advanceTo(15, 11);
  await fixture.alarm('checkin-schedule', yesterday);
  assert.equal(fixture.session.checkinQueue?.active?.accountId, 'alice');
  assert.equal(fixture.local.checkinScheduleLastRun.key, '2026-12-15@08:00');
  assert.equal(fixture.local.status['alice:2026-12-14'], undefined);
  assert.deepEqual(fixture.session.checkinQueue.pendingAccountIds, []);
  await fixture.services.checkinService.cancel(['alice']);
  await fixture.alarm('checkin-schedule', yesterday);
  await fixture.alarm('checkin-schedule', new Date(2026, 11, 15, 8).getTime());
  assert.equal(fixture.session.checkinQueue.active, undefined);
});

test('schedule: a delayed notification before today’s scheduled time cannot start early', async () => {
  const fixture = scheduledBrowser(7, {
    checkinSchedule: { enabled: true, time: '08:00', weekdays: [1, 2] },
  });
  await new Promise(setImmediate);
  fixture.advanceTo(15, 7);
  await fixture.alarm('checkin-schedule', new Date(2026, 11, 14, 8).getTime());
  assert.equal(fixture.session.checkinQueue?.active, undefined);
  assert.equal(fixture.local.checkinScheduleLastRun, undefined);
  fixture.advanceTo(15, 8);
  await fixture.alarm('checkin-schedule');
  assert.equal(fixture.session.checkinQueue.active.accountId, 'alice');
});

async function startBeforeMidnight() {
  const fixture = scheduledBrowser(23, {
    checkinSchedule: { enabled: true, time: '23:59', weekdays: [1, 2] },
  });
  await new Promise(setImmediate);
  fixture.advanceTo(14, 23, 59);
  await fixture.alarm('checkin-schedule');
  const task = fixture.session['task:10'];
  await fixture.services.bgCheckinState.V.confirmIdentity(10, task.runId);
  fixture.advanceTo(15, 0, 1);
  return fixture;
}

test('schedule: a late page result closes the original day and leaves the next plan due', async (t) => {
  const fixture = await startBeforeMidnight();
  const task = fixture.session['task:10'];
  await fixture.services.bgCheckinState.V.updateStage(10, task.runId, 'checkin-result', []);
  assert.equal(fixture.local.status['alice:2026-12-15'], undefined);
  const response = await fixture.services.checkinService.handleMessage(
    {
      type: 'TASK_RESULT',
      runId: task.runId,
      result: { accountId: 'alice', ok: true, steps: [], message: '今日已签到' },
    },
    { tab: { id: 10 }, frameId: 0, id: 'test-extension', url: task.site.loginUrl },
  );
  assert.equal(response.ok, true);
  assert.equal(response.task.stage, 'logout');
  await fixture.services.checkinService.handleMessage(
    {
      type: 'LOGOUT_RESULT',
      runId: task.runId,
      result: { accountId: 'alice', ok: true, steps: response.task.steps, message: '已退出' },
    },
    { tab: { id: 10 }, frameId: 0, id: 'test-extension', url: task.site.loginUrl },
  );
  assert.deepEqual(fixture.local.status, { 'alice:2026-12-14': 'done' });
  assert.equal(fixture.local.results.alice.at, new Date(2026, 11, 15, 0, 1).getTime());
  fixture.advanceTo(15, 23, 59);
  await fixture.alarm('checkin-schedule');
  await t.waitFor(() => assert.ok(fixture.session['task:11']));
  assert.equal(fixture.local.status['alice:2026-12-15'], 'running');
  assert.notEqual(fixture.session['task:11'].runId, task.runId);
});

test('schedule: cancellation and failure after midnight clear the original running status', async () => {
  for (const action of ['cancel', 'failure', 'closed']) {
    const fixture = await startBeforeMidnight();
    if (action === 'cancel') {
      await fixture.services.checkinService.cancel(['alice']);
      assert.deepEqual(fixture.local.status, {});
      assert.equal(fixture.local.results?.alice, undefined);
    } else {
      await fixture.services.finishCheckin({
        tabId: 10,
        runId: fixture.session['task:10'].runId,
        failure: '页面已关闭',
        keepAttention: action === 'closed',
      });
      assert.deepEqual(fixture.local.status, { 'alice:2026-12-14': 'failed' });
      assert.equal(fixture.local.results.alice.ok, false);
    }
  }
});

test('schedule: a new day waits for the same account to finish its previous task', async (t) => {
  const fixture = await startBeforeMidnight();
  const task = fixture.session['task:10'];
  await fixture.services.checkinService.saveSchedule({
    enabled: true,
    time: '00:01',
    weekdays: [2],
  });
  await fixture.alarm('checkin-schedule');
  await fixture.alarm('checkin-schedule');
  assert.equal(fixture.session['task:10'].runId, task.runId);
  assert.deepEqual(fixture.session.checkinQueue.pendingAccountIds, ['alice']);
  await fixture.services.finishCheckin({
    tabId: 10,
    runId: task.runId,
    result: { accountId: 'alice', ok: true, message: '签到成功', steps: [] },
  });
  await t.waitFor(() => assert.ok(fixture.session['task:11']));
  assert.equal(fixture.session.checkinQueue.active?.accountId, 'alice');
  assert.equal(fixture.session.checkinQueue.active.tabId, 11);
  assert.deepEqual(fixture.session.checkinQueue.pendingAccountIds, []);
  assert.deepEqual(fixture.local.status, {
    'alice:2026-12-14': 'done',
    'alice:2026-12-15': 'running',
  });
});

test('schedule: restarting across overlapping days resolves yesterday and restores today', async () => {
  const fixture = await startBeforeMidnight();
  await fixture.services.checkinService.saveSchedule({
    enabled: true,
    time: '00:01',
    weekdays: [2],
  });
  await fixture.alarm('checkin-schedule');
  const restarted = scheduledBrowser(1, fixture.local, 15);
  await new Promise(setImmediate);
  assert.equal(restarted.session.checkinQueue.active?.accountId, 'alice');
  assert.deepEqual(restarted.local.status, {
    'alice:2026-12-14': 'failed',
    'alice:2026-12-15': 'running',
  });
  assert.equal(restarted.local.results.alice.scheduledCheckinInterrupted, true);
});

for (const openerClosed of [false, true]) {
  test(`queue: GitHub keeps the task when the opener ${openerClosed ? 'closes' : 'finishes loading'} after transfer`, async () => {
    const [alice, bob] = scheduledAccounts('alice', 'bob');
    const fixture = scheduledBrowser(7, {
      accounts: [
        {
          ...alice,
          loginMethod: 'github',
          githubUsername: 'alice-github',
          githubPassword: 'example',
        },
        bob,
      ],
    });
    const { checkinService } = fixture.services;
    const updateTab = fixture.chrome.tabs.update;
    fixture.chrome.tabs.update = async (tabId, changes) => {
      const tab = await updateTab(tabId, changes);
      if (tabId === 10) {
        await checkinService.handleCreatedTab({
          id: 2,
          openerTabId: tabId,
          url: 'https://github.com/login',
        });
        if (openerClosed) await fixture.chrome.tabs.remove(tabId);
      }
      return tab;
    };
    await checkinService.waitForRecovery();
    await checkinService.startBatch(['alice', 'bob']);
    await new Promise(setImmediate);
    assert.equal(fixture.session['task:2'].accountId, 'alice');
    await checkinService.recover();
    const queue = await checkinService.getQueue();
    assert.equal(queue.active.tabId, 2);
    assert.equal(queue.active.accountId, 'alice');
    assert.deepEqual(plain(queue.pendingAccountIds), ['bob']);
    assert.equal(fixture.local.status['alice:2026-12-14'], 'running');
  });
}

test('learning: a login redirect resumes learning before a previous check-in task', async () => {
  const site = {
    id: 'learning-navigation-site',
    name: 'Learning Navigation Site',
    loginUrl: 'https://learning-navigation.test/login',
    selectors: {},
    checkin: { method: 'auto' },
  };
  const fixture = browserFixture({
    sites: [site],
    accounts: [{ id: 'alice', siteId: site.id, username: 'alice' }],
  });
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-login-redirect',
    siteId: site.id,
    accountId: 'alice',
    kind: 'both',
    createdAt: Date.now(),
    events: [
      {
        type: 'click',
        selector: '#login',
        label: '登录',
        loginAction: 'submit',
        path: '/login',
        at: 1,
      },
    ],
  };
  fixture.session['task:1'] = {
    tabId: 1,
    runId: 'previous-checkin',
    siteId: site.id,
    accountId: 'alice',
    username: 'alice',
    site,
    stage: 'login',
    steps: [],
    createdAt: Date.now(),
  };
  fixture.tabUrls.set(1, 'https://learning-navigation.test/profile');
  const reply = await fixture.services.checkinService.handleMessage(
    { type: 'GET_TASK' },
    {
      id: 'test-extension',
      tab: { id: 1, url: 'https://learning-navigation.test/profile' },
      frameId: 0,
      url: 'https://learning-navigation.test/profile',
    },
  );
  assert.equal(reply.ok, true, reply.error);
  assert.equal(reply.task, null);
  assert.deepEqual(plain(reply.feature.learningSession), fixture.session['learn:1']);
});

async function siteSettingsFixture() {
  const { appRuntime, sharedUiRuntime } = await import('../src/modules/sites/view.js');
  const accounts = await import('../src/modules/accounts/view.js');
  const learning = await import('../src/modules/learning/view.js');
  const scope = {};
  sharedUiRuntime.initialize(scope, 0);
  sharedUiRuntime.initialize(scope, 1);
  scope.V = scope.td;
  scope.N = scope.nd;
  accounts.appRuntime.register(scope);
  learning.appRuntime.register(scope);
  appRuntime.register(scope);
  for (let step = 0; step <= 33; step++) appRuntime.initialize(scope, step);
  return scope;
}

test('sites: UI and background keep check-in presets only for the supported templates', async () => {
  const scope = await siteSettingsFixture();
  const { bgSitesState } = browserFixture().services;
  const supportedTemplates = ['agentrouter', 'baibei', 'kid1412', 'linxi'];
  for (const templates of [scope.dn, bgSitesState.ie]) {
    assert.deepEqual(
      Array.from(
        templates.filter((template) => template.preset.checkin),
        (template) => template.id,
      ).sort(),
      supportedTemplates,
    );
    for (const template of templates) {
      if (supportedTemplates.includes(template.id)) continue;
      assert.equal(Object.hasOwn(template.preset, 'checkin'), false, template.id);
      assert.equal(Object.hasOwn(template.preset.adapter, 'checkinPath'), false, template.id);
      assert.equal(Object.hasOwn(template.preset.adapter, 'checkin'), false, template.id);
      assert.ok(template.preset.selectors, template.id);
      assert.ok(template.preset.loginMethod, template.id);
    }
  }
});

for (const templateId of ['agentrouter', 'baibei', 'kid1412', 'linxi']) {
  test(`sites: ${templateId} keeps its initial preset and replaces it completely after each save`, async () => {
    const scope = await siteSettingsFixture();
    const { services, local } = browserFixture();
    const template = scope.dn.find((candidate) => candidate.id === templateId);
    const loginUrl = `https://${template.fingerprints.hostnames[0]}/login`;
    const builtin = scope.fn(`builtin-${templateId}`, template.label, loginUrl, template.preset);
    services.bgSitesState.j.push(builtin);
    const initial = services.siteService.getConfig(builtin.id, []);
    assert.deepEqual(plain(initial.checkin), plain(template.preset.checkin));
    assert.equal(initial.adapter.checkinPath, template.preset.adapter.checkinPath);
    const initialView = scope.Ti(scope.xn(builtin));
    assert.deepEqual(plain(initialView.checkin), plain(initial.checkin));
    for (const checkin of [
      { method: 'auto' },
      { method: 'none', learnedLoginAsCheckin: true, learnedLoginAsCheckinSource: 'explicit' },
      { method: 'relogin', logoutSelector: '#new-logout' },
      {
        method: 'workflow',
        workflow: {
          identityPath: '/profile',
          route: ['/profile', '/new-reward'],
          steps: [{ type: 'click', selector: '#new-reward' }],
        },
      },
    ]) {
      await services.siteService.update(builtin.id, {
        checkin,
        adapter: { ...template.preset.adapter, userId: 'saved-user' },
      });
      const saved = local.sites.find((candidate) => candidate.id === builtin.id);
      const configured = services.siteService.getConfig(builtin.id, local.sites);
      const listed = (await services.siteService.list()).find(
        (candidate) => candidate.id === builtin.id,
      );
      const displayed = scope.Ti(scope.xn(builtin, saved));
      const reloaded = browserFixture({ sites: plain(local.sites) });
      reloaded.services.bgSitesState.j.push(builtin);
      const reopened = (await reloaded.services.siteService.list()).find(
        (candidate) => candidate.id === builtin.id,
      );
      for (const result of [saved, configured, listed, displayed, reopened]) {
        assert.equal(result.checkinConfigured, true);
        assert.deepEqual(plain(result.checkin), checkin, templateId);
        assert.equal(Object.hasOwn(result.adapter, 'checkinPath'), false, templateId);
        assert.equal(Object.hasOwn(result.adapter, 'checkin'), false, templateId);
        assert.equal(result.adapter.userId, 'saved-user');
        assert.equal(result.adapter.family, template.preset.adapter.family);
        assert.equal(result.adapter.quotaPerUnit, template.preset.adapter.quotaPerUnit);
      }
    }
  });
}

for (const [host, defaultMethod] of [
  ['anyrouter.top', 'auto'],
  ['api.futureppo.top', 'auto'],
]) {
  test(`sites: ${host} retains one selected check-in type without old settings after reload`, async () => {
    const scope = await siteSettingsFixture();
    const { services, local } = browserFixture();
    const loginUrl = `https://${host}/login`;
    const template = scope.vn(loginUrl);
    await services.siteService.add({ name: template.label, loginUrl, ...template.preset });
    let [site] = await services.siteService.list();
    assert.equal(site.checkin.method, defaultMethod);
    for (const selected of ['relogin', 'none', 'button']) {
      const patch = plain(scope.createSiteCheckinTypePatch(site, selected));
      assert.deepEqual(
        patch,
        selected === 'relogin'
          ? { method: 'relogin' }
          : selected === 'none'
            ? {
                method: 'none',
                learnedLoginAsCheckin: true,
                learnedLoginAsCheckinSource: 'explicit',
              }
            : { method: 'auto' },
        `${host} ${selected}`,
      );
      const checkin =
        selected === 'relogin' ? { ...patch, logoutSelector: '#custom-logout' } : patch;
      await services.siteService.update(site.id, { checkin });
      [site] = await services.siteService.list();
      assert.deepEqual(plain(site.checkin), checkin);
      assert.deepEqual(plain(local.sites[0].checkin), checkin);
      assert.deepEqual(plain(scope.Ti(site).checkin), checkin);
      assert.equal(
        site.checkin.logoutSelector,
        selected === 'relogin' ? '#custom-logout' : undefined,
      );
      assert.equal(
        Object.hasOwn(site.checkin, 'workflowReplayDisabled'),
        false,
        `${host} ${selected}`,
      );
    }
  });

  test(`sites: ${host} keeps saved check-in settings without adding former defaults`, async () => {
    const scope = await siteSettingsFixture();
    const { siteService, bgSitesState } = browserFixture().services;
    const loginUrl = `https://${host}/login`;
    const template = scope.vn(loginUrl);
    const builtin = scope.fn(`builtin-${template.id}`, template.label, loginUrl, template.preset);
    bgSitesState.j.push(builtin);
    for (const id of ['manual', builtin.id]) {
      for (const checkin of [
        { method: 'auto', workflowReplayDisabled: true },
        { method: 'auto', logoutSelector: '#sign-out' },
        { method: 'auto', url: '/custom-rewards' },
        { method: 'none', learnedLoginAsCheckin: true },
        { method: 'auto' },
        { method: 'none' },
        { method: 'auto', url: '/console/personal' },
        { method: 'auto', url: '/console/personal', apiUrl: '/api/user/checkin' },
      ]) {
        const saved = { id, loginUrl, checkin };
        const { workflowReplayDisabled, ...expectedCheckin } = checkin;
        const configured = siteService.getConfig(id, [saved]);
        const displayed = scope.Ti(id === builtin.id ? scope.xn(builtin, saved) : saved);
        for (const result of [configured, displayed]) {
          assert.deepEqual(
            plain(result.checkin),
            expectedCheckin,
            `${id} ${JSON.stringify(checkin)}`,
          );
        }
      }
    }
  });
}

for (const host of ['agentrouter.org', 'ps.air-outer.com']) {
  test(`sites: ${host} preserves an edited login address and logout options`, async () => {
    const scope = await siteSettingsFixture();
    const { services, local } = browserFixture();
    const loginUrl = `https://${host}/login`;
    const template = scope.vn(loginUrl);
    await services.siteService.add({ name: template.label, loginUrl, ...template.preset });
    const [original] = await services.siteService.list();
    const editedUrl = `https://${host}/custom-login?lang=zh#signin`;
    const checkin = { ...original.checkin, logoutApiUrl: '', logoutSelector: '#sign-out' };
    await services.siteService.update(original.id, { loginUrl: editedUrl, checkin });
    const [saved] = await services.siteService.list();
    for (const site of [saved, local.sites[0], scope.Ti(saved)]) {
      assert.equal(site.loginUrl, editedUrl);
      assert.deepEqual(plain(site.checkin), plain(checkin));
    }
    assert.equal(scope._n(`https://${host}/`), loginUrl);
    assert.equal(scope._n(editedUrl), editedUrl);
  });
}

test('sites: loading removes obsolete check-in workflows and replay flags while keeping current flows', async () => {
  const oldWorkflow = {
    route: ['/old-checkin'],
    identityPath: '/old-checkin',
    steps: [{ type: 'click', selector: '#old-claim' }],
  };
  const identityRoute = { steps: [], route: ['/profile'], identityPath: '/profile' };
  const makeSite = (id, checkin) => ({
    id,
    name: id,
    loginUrl: `https://${id}.test/login`,
    selectors: {},
    checkin,
  });
  const fixture = browserFixture({
    sites: [
      makeSite('auto-site', {
        method: 'auto',
        url: '/old',
        buttonSelector: '#old',
        claimText: 'old',
        workflow: oldWorkflow,
        workflowReplayDisabled: true,
      }),
      makeSite('none-site', {
        method: 'none',
        learnedLoginAsCheckin: true,
        learnedLoginAsCheckinSource: 'legacy',
        workflow: oldWorkflow,
        workflowReplayDisabled: true,
      }),
      makeSite('relogin-site', {
        method: 'relogin',
        logoutApiUrl: '/api/logout',
        logoutSelector: '#logout',
        workflow: oldWorkflow,
        workflowReplayDisabled: true,
      }),
      makeSite('workflow-site', { method: 'workflow', workflow: oldWorkflow }),
      makeSite('identity-site', {
        method: 'none',
        learnedLoginAsCheckin: true,
        learnedLoginAsCheckinSource: 'explicit',
        workflow: identityRoute,
      }),
      makeSite('disabled-identity-site', {
        method: 'none',
        learnedLoginAsCheckin: true,
        learnedLoginAsCheckinSource: 'legacy',
        workflow: identityRoute,
        workflowReplayDisabled: true,
      }),
    ],
  });
  const loaded = await fixture.services.siteService.list();
  const readLoaded = (id) => plain(loaded.find((site) => site.id === id));
  const readStored = (id) => plain(fixture.local.sites.find((site) => site.id === id));
  for (const read of [readLoaded, readStored]) {
    assert.deepEqual(read('auto-site').checkin, {
      method: 'auto',
      url: '/old',
      buttonSelector: '#old',
      claimText: 'old',
    });
    assert.deepEqual(read('none-site').checkin, {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'legacy',
    });
    assert.deepEqual(read('relogin-site').checkin, {
      method: 'relogin',
      logoutApiUrl: '/api/logout',
      logoutSelector: '#logout',
    });
    assert.deepEqual(read('workflow-site').checkin, {
      method: 'workflow',
      workflow: oldWorkflow,
    });
    assert.deepEqual(read('identity-site').checkin, {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
      workflow: identityRoute,
    });
    assert.deepEqual(read('disabled-identity-site').checkin, {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'legacy',
    });
  }
});

test('sites: Agent Router never adds an identity endpoint and migrates only its legacy preset', () => {
  const fixture = browserFixture();
  const legacySource = {
    storageKey: 'user',
    storageType: 'localStorage',
    endpoint: '/api/user/self',
    pagePath: '/console/personal',
  };
  for (const host of ['agentrouter.org', 'ps.air-outer.com']) {
    const site = {
      id: 'router-test',
      name: 'Agent Router',
      loginUrl: `https://${host}/login`,
      selectors: {},
      checkin: { method: 'none' },
    };
    const config = (source) =>
      fixture.services.siteService.getConfig(site.id, [
        { ...site, ...(source ? { identitySource: source } : {}) },
      ]);
    assert.equal(config().identitySource.endpoint, undefined);
    const migrated = config(legacySource);
    assert.equal(migrated.identitySource.endpoint, undefined);
    assert.equal(migrated.identitySource.pagePath, '/console/personal');
    assert.equal(legacySource.endpoint, '/api/user/self');
    const learned = { ...legacySource, responseFields: { userId: 'data.id' } };
    assert.deepEqual(plain(config(learned).identitySource), learned);
    assert.equal(config({ endpoint: '/api/user/self' }).identitySource.endpoint, '/api/user/self');
    const custom = { ...legacySource, endpoint: '/backend/whoami' };
    assert.deepEqual(plain(config(custom).identitySource), custom);
    assert.equal(
      fixture.services.siteService.getConfig(migrated.id, [migrated]).identitySource.endpoint,
      undefined,
    );
  }
});

test('learning: one workflow per site is updated by either account and isolated from same-origin sites', async () => {
  const site = {
    id: 'site-a',
    name: 'A',
    loginUrl: 'https://shared.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: { method: 'auto' },
  };
  const otherWorkflow = {
    method: 'workflow',
    workflow: {
      route: ['/private-profile'],
      identityPath: '/private-profile',
      steps: [{ type: 'click', selector: '#private-checkin' }],
    },
  };
  const fixture = browserFixture({
    sites: [site, { ...site, id: 'site-b', name: 'B', checkin: otherWorkflow }],
    accounts: [
      {
        id: 'alice',
        siteId: site.id,
        username: 'alice',
        password: 'alice-password',
        identity: { userId: '101', source: 'visible' },
      },
      {
        id: 'bob',
        siteId: site.id,
        username: 'bob',
        password: 'bob-password',
        identity: { userId: '102', source: 'visible' },
      },
      {
        id: 'other-site-user',
        siteId: 'site-b',
        username: 'other-user',
        password: 'other-password',
        identity: { userId: '101', source: 'visible' },
      },
    ],
  });
  async function learn(accountId, selector) {
    const account = fixture.local.accounts.find((item) => item.id === accountId);
    fixture.tabUrls.set(1, 'https://shared.test/profile');
    fixture.session['learn:1'] = {
      runId: `learning-${accountId}`,
      accountId,
      siteId: site.id,
      tabId: 1,
      kind: 'both',
      createdAt: Date.now(),
      events: [
        {
          type: 'fill',
          selector: '#username',
          fieldRole: 'username',
          hasValue: true,
          path: '/login',
          at: 1,
        },
        {
          type: 'fill',
          selector: '#password',
          fieldRole: 'password',
          hasValue: true,
          path: '/login',
          at: 2,
        },
        {
          type: 'click',
          selector: '#login',
          label: '登录',
          loginAction: 'submit',
          path: '/login',
          at: 3,
        },
        { type: 'navigation', path: '/profile', at: 4 },
        { type: 'login-state', status: 'authenticated', path: '/profile', at: 5 },
        {
          type: 'click',
          selector,
          label: '签到',
          path: '/profile',
          evidence: { kind: 'success', words: ['签到成功'] },
          at: 6,
        },
      ],
      learnedIdentities: {
        '/profile': {
          identity: {
            userId: account.identity.userId,
            username: account.username,
            source: 'visible',
            verifiedByLearning: true,
          },
          loginAt: 3,
          conflict: false,
        },
      },
    };
    const result = await fixture.services.learningService.toggle(accountId, 'both');
    assert.equal(result.ok, true, result.error);
    assert.equal(result.feature.learning.savedKinds.includes('checkin'), true);
    assert.equal(fixture.session['learn:1'], undefined);
    return structuredClone(fixture.local.sites.find((item) => item.id === site.id).checkin);
  }
  async function taskFor(accountId) {
    const started = await fixture.services.launchCheckin(accountId, async () => {});
    assert.equal(started.ok, true, started.error);
    const task = plain(await fixture.services.bgCheckinState.V.get(started.tabId));
    await fixture.services.bgCheckinState.V.remove(started.tabId);
    return task;
  }

  const versionA = await learn('alice', '#claim-a');
  assert.equal(JSON.stringify(versionA).includes('#claim-a'), true);
  assert.deepEqual(fixture.local.sites.find((item) => item.id === 'site-b').checkin, otherWorkflow);
  for (const accountId of ['alice', 'bob']) {
    const task = await taskFor(accountId);
    assert.deepEqual(task.site.checkin, versionA);
    assert.equal(task.siteAccountCount, 2);
  }

  const versionB = await learn('bob', '#claim-b');
  assert.equal(JSON.stringify(versionB).includes('#claim-b'), true);
  assert.equal(JSON.stringify(versionB).includes('#claim-a'), false);
  for (const accountId of ['alice', 'bob']) {
    assert.deepEqual((await taskFor(accountId)).site.checkin, versionB);
  }
  assert.deepEqual(fixture.local.sites.find((item) => item.id === 'site-b').checkin, otherWorkflow);
  assert.deepEqual((await taskFor('other-site-user')).site.checkin, otherWorkflow);
  assert.equal(fixture.local.accounts.find((item) => item.id === 'alice').identity.userId, '101');
  assert.equal(fixture.local.accounts.find((item) => item.id === 'bob').identity.userId, '102');

  await fixture.services.accountService.add({
    siteId: site.id,
    username: 'new-account',
    password: 'new-password',
  });
  const newAccount = fixture.local.accounts.find((item) => item.username === 'new-account');
  assert.deepEqual((await taskFor(newAccount.id)).site.checkin, versionB);
  assert.equal(newAccount.identity, undefined);
  assert.equal(Object.hasOwn(newAccount, 'workflow'), false);
  assert.equal(Object.hasOwn(newAccount, 'checkin'), false);

  await fixture.services.siteService.add({
    ...site,
    id: undefined,
    name: 'New independent site',
    loginUrl: 'https://shared.test/new-login',
    checkin: { method: 'auto' },
  });
  const newSite = fixture.local.sites.find((item) => item.name === 'New independent site');
  assert.ok(newSite);
  await fixture.services.accountService.add({
    siteId: newSite.id,
    username: 'new-site-user',
    password: 'new-site-password',
  });
  const independentAccount = fixture.local.accounts.find(
    (item) => item.username === 'new-site-user',
  );
  const independentTask = await taskFor(independentAccount.id);
  assert.equal(independentTask.effectiveCheckinMethod, 'auto');
  assert.equal(independentTask.site.checkin.workflow, undefined);
});

test('learning: a saved check-in workflow replaces every old check-in field and the previous workflow', async () => {
  const oldWorkflow = {
    route: ['/old-checkin'],
    identityPath: '/old-checkin',
    steps: [
      { type: 'navigate', url: '/old-checkin' },
      { type: 'click', selector: '#old-claim' },
    ],
  };
  const site = {
    id: 'replace-checkin-site',
    name: 'Replace Checkin Site',
    loginUrl: 'https://replace-checkin.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    oauthButtonSelector: '#learned-oauth',
    closeModalSelectors: ['#old-modal'],
    identitySource: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
    adapter: {
      checkinPath: '/profile',
      checkin: { pathPatterns: ['/profile*'], titleWords: ['每日签到'] },
    },
    checkin: {
      method: 'workflow',
      workflow: oldWorkflow,
      workflowReplayDisabled: true,
      url: '/old-checkin',
      buttonSelector: '#old-claim',
      alreadySelector: '#old-already',
      successSelector: '#old-success',
      successText: ['旧签到成功'],
      alreadyText: ['旧今日已签到'],
      entry: {
        readySelector: '#old-entry-ready',
        steps: [{ type: 'click', selector: '#old-entry' }],
      },
      apiUrl: '/api/old/checkin',
      logoutApiUrl: '/api/old/logout',
      logoutSelector: '#old-logout',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'legacy',
    },
  };
  const fixture = browserFixture({
    sites: [site],
    accounts: [
      {
        id: 'alice',
        siteId: site.id,
        username: 'alice',
        password: 'alice-password',
        loginMethod: 'form',
        identity: { userId: '501', source: 'visible' },
      },
    ],
  });
  const siteBefore = plain(fixture.local.sites[0]);
  async function learn(events) {
    fixture.tabUrls.set(1, `https://replace-checkin.test${events.at(-1).path}`);
    fixture.session['learn:1'] = {
      runId: 'replace-checkin-learning',
      accountId: 'alice',
      siteId: site.id,
      tabId: 1,
      kind: 'checkin',
      createdAt: Date.now(),
      events,
    };
    const result = await fixture.services.learningService.toggle('alice', 'checkin');
    assert.equal(result.ok, true, result.error);
    assert.equal(result.feature.learning.savedKinds.includes('checkin'), true);
    assert.equal(fixture.session['learn:1'], undefined);
    return plain(fixture.local.sites.find((item) => item.id === site.id).checkin);
  }
  async function taskFor(accountId) {
    const started = await fixture.services.launchCheckin(accountId, async () => {});
    assert.equal(started.ok, true, started.error);
    const task = plain(await fixture.services.bgCheckinState.V.get(started.tabId));
    await fixture.services.bgCheckinState.V.remove(started.tabId);
    return task;
  }
  function assertOtherSiteConfigPreserved() {
    const currentSite = plain(fixture.local.sites.find((item) => item.id === site.id));
    const { checkinPath, checkin, ...remainingAdapter } = siteBefore.adapter;
    const expectedSite = {
      ...siteBefore,
      adapter: remainingAdapter,
      checkinConfigured: true,
      checkin: currentSite.checkin,
    };
    assert.deepEqual(currentSite, expectedSite);
    assert.equal(fixture.local.accounts[0].identity.userId, '501');
  }
  const firstCheckin = await learn([
    { type: 'navigation', path: '/profile', at: 1 },
    { type: 'login-state', status: 'authenticated', path: '/profile', at: 2 },
    {
      type: 'click',
      selector: '#new-claim',
      label: '签到',
      path: '/profile',
      evidence: { kind: 'success', words: ['签到成功'] },
      at: 3,
    },
  ]);
  assert.deepEqual(Object.keys(firstCheckin).sort(), ['method', 'workflow']);
  assert.deepEqual(firstCheckin, {
    method: 'workflow',
    workflow: firstCheckin.workflow,
  });
  assert.deepEqual(firstCheckin.workflow.route, ['/profile']);
  assert.equal(firstCheckin.workflow.identityPath, '/profile');
  const firstWorkflowText = JSON.stringify(firstCheckin.workflow);
  assert.equal(firstWorkflowText.includes('#new-claim'), true);
  for (const oldValue of [
    '#old-claim',
    '#old-already',
    '#old-success',
    '#old-entry',
    '/old-checkin',
    '/api/old/checkin',
    '/api/old/logout',
    '旧签到成功',
    '旧今日已签到',
  ]) {
    assert.equal(JSON.stringify(firstCheckin).includes(oldValue), false, oldValue);
  }
  assertOtherSiteConfigPreserved();
  const firstTask = await taskFor('alice');
  assert.equal(firstTask.effectiveCheckinMethod, 'workflow');
  assert.deepEqual(firstTask.site.checkin, firstCheckin);
  assert.equal(JSON.stringify(firstTask.site.checkin).includes('#old-claim'), false);

  const secondCheckin = await learn([
    { type: 'navigation', path: '/rewards', at: 1 },
    { type: 'login-state', status: 'authenticated', path: '/rewards', at: 2 },
    {
      type: 'click',
      selector: '#second-claim',
      label: '签到',
      path: '/rewards',
      evidence: { kind: 'success', words: ['领取成功'] },
      at: 3,
    },
  ]);
  assert.deepEqual(Object.keys(secondCheckin).sort(), ['method', 'workflow']);
  assert.deepEqual(secondCheckin, {
    method: 'workflow',
    workflow: secondCheckin.workflow,
  });
  assert.deepEqual(secondCheckin.workflow.route, ['/rewards']);
  assert.equal(secondCheckin.workflow.identityPath, '/rewards');
  const secondWorkflowText = JSON.stringify(secondCheckin.workflow);
  assert.equal(secondWorkflowText.includes('#second-claim'), true);
  assert.equal(secondWorkflowText.includes('#new-claim'), false);
  assert.equal(JSON.stringify(secondCheckin).includes('/profile'), false);
  assertOtherSiteConfigPreserved();
  const secondTask = await taskFor('alice');
  assert.equal(secondTask.effectiveCheckinMethod, 'workflow');
  assert.deepEqual(secondTask.site.checkin, secondCheckin);
  assert.equal(JSON.stringify(secondTask.site.checkin).includes('#new-claim'), false);
});

test('learning: identity and check-in pages remain distinct when the route revisits a page', async () => {
  const site = {
    id: 'nav-click-site',
    name: 'Navigation Click Site',
    loginUrl: 'https://nav-click.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: { method: 'auto' },
  };
  const fixture = browserFixture({
    sites: [site],
    accounts: [
      {
        id: 'alice',
        siteId: site.id,
        username: 'alice',
        password: 'alice-password',
      },
    ],
  });
  async function learn(events) {
    fixture.tabUrls.set(1, `https://nav-click.test${events.at(-1).path}`);
    fixture.session['learn:1'] = {
      runId: 'nav-click-learning',
      accountId: 'alice',
      siteId: site.id,
      tabId: 1,
      kind: 'checkin',
      createdAt: Date.now(),
      events,
    };
    const result = await fixture.services.learningService.toggle('alice', 'checkin');
    assert.equal(result.ok, true, result.error);
    return plain(fixture.local.sites.find((item) => item.id === site.id).checkin);
  }
  const checkin = await learn([
    { type: 'login-state', status: 'authenticated', path: '/login', at: 0 },
    { type: 'navigation', path: '/dashboard', at: 0 },
    { type: 'navigation', path: '/profile', at: 1 },
    {
      type: 'click',
      selector: '#dashboard-menu',
      label: '儀表盤',
      path: '/profile',
      href: '/dashboard',
      at: 2,
    },
    { type: 'navigation', path: '/dashboard', at: 3 },
    {
      type: 'click',
      selector: '#claim',
      label: '签到',
      path: '/dashboard',
      evidence: { kind: 'success', words: ['签到成功'] },
      at: 4,
    },
  ]);
  assert.equal(checkin.method, 'workflow');
  assert.deepEqual(checkin.workflow.route, ['/dashboard', '/profile', '/dashboard']);
  assert.equal(checkin.workflow.identityPath, '/profile');
  assert.equal(checkin.workflow.checkinPath, '/dashboard');
  const profileActions = checkin.workflow.steps.find(
    (step) => step.type === 'if' && step.condition.pattern === '/profile',
  );
  assert.equal(profileActions.then[0].selector, '#dashboard-menu');
  assert.equal(profileActions.then[0].label, '儀表盤');
  assert.equal(profileActions.routeIndex, 1);
  assert.equal(profileActions.then[0].path, '/profile');
  assert.equal(profileActions.then[0].routeIndex, 1);
  const checkinAction = checkin.workflow.steps.find(
    (step) => step.type === 'click' && step.selector === '#claim',
  );
  assert.equal(checkinAction.path, '/dashboard');
  assert.equal(checkinAction.label, '签到');
  assert.equal(checkinAction.routeIndex, 2);
  const workflowText = JSON.stringify(checkin.workflow);
  assert.equal(workflowText.includes('#claim'), true);
});

test('learning: reassigning the recording account cannot update either site workflow', async () => {
  const workflow = (selector) => ({
    method: 'workflow',
    workflow: {
      route: ['/profile'],
      identityPath: '/profile',
      steps: [{ type: 'click', selector }],
    },
  });
  const site = {
    id: 'site-a',
    name: 'A',
    loginUrl: 'https://shared.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: workflow('#claim-a'),
  };
  const fixture = browserFixture({
    sites: [site, { ...site, id: 'site-b', name: 'B', checkin: workflow('#claim-b') }],
    accounts: [{ id: 'alice', siteId: site.id, username: 'alice', password: 'alice-password' }],
  });
  const previousSites = structuredClone(fixture.local.sites);
  fixture.tabUrls.set(1, 'https://shared.test/profile');
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-alice',
    siteId: site.id,
    accountId: 'alice',
    kind: 'both',
    createdAt: Date.now(),
    events: [
      { type: 'navigation', path: '/profile', at: 1 },
      {
        type: 'click',
        selector: '#new-learning-action',
        label: '签到',
        path: '/profile',
        evidence: { kind: 'success', words: ['签到成功'] },
        at: 2,
      },
    ],
  };
  await fixture.services.accountService.update('alice', { siteId: 'site-b' });
  const result = await fixture.services.learningService.toggle('alice', 'both');
  assert.equal(result.ok, false);
  assert.match(result.error, /归属.*改变|站点.*改变|移到其他站点/);
  assert.deepEqual(fixture.local.sites, previousSites);
  assert.equal(fixture.local.accounts[0].siteId, 'site-b');
});

for (const [method, provider, label] of [
  ['manual', 'email-code', '邮箱验证码'],
  ['passkey', 'passkey', 'Passkey'],
  ['oauth', 'google', 'Google'],
]) {
  test(`learning: finishing a shared workflow preserves ${method} exact entry and all other account login preferences`, async () => {
    const oldWorkflow = {
        route: ['/profile'],
        identityPath: '/profile',
        steps: [{ type: 'click', selector: '#old-claim' }],
      },
      site = {
        id: 'site-a',
        name: 'A',
        loginUrl: 'https://shared.test/login',
        loginMethod: 'form',
        selectors: { username: '#username', password: '#password', submit: '#login' },
        checkin: { method: 'workflow', workflow: oldWorkflow },
      },
      entry = {
        key: `${method}:${provider}`,
        method,
        provider,
        label,
        matchText: label,
      },
      peerEntry = {
        key: 'oauth:linuxdo',
        method: 'oauth',
        provider: 'linuxdo',
        label: 'Linux DO',
        matchText: '使用 Linux DO 登录',
      },
      fixture = browserFixture({
        sites: [site, { ...site, id: 'site-b', name: 'B' }],
        accounts: [
          {
            id: 'teacher',
            siteId: site.id,
            username: 'teacher@example.test',
            loginMethod: method,
            loginEntry: entry,
            ...(method === 'passkey' ? { passkey: true } : {}),
            identity: { userId: '101', source: 'api' },
          },
          { id: 'default-auto', siteId: site.id, username: 'default-auto', password: 'auto-pass' },
          {
            id: 'explicit-auto',
            siteId: site.id,
            username: 'explicit-auto',
            password: 'explicit-auto-pass',
            loginMethod: 'auto',
          },
          {
            id: 'peer',
            siteId: site.id,
            username: 'peer',
            loginMethod: 'oauth',
            loginEntry: peerEntry,
          },
          {
            id: 'other-site-user',
            siteId: 'site-b',
            username: 'other',
            loginMethod: 'form',
            password: 'other-pass',
          },
        ],
      });
    const peersBefore = plain(fixture.local.accounts.filter((account) => account.id !== 'teacher')),
      otherSiteBefore = plain(fixture.local.sites.find((item) => item.id === 'site-b'));
    fixture.tabUrls.set(1, 'https://shared.test/profile');
    fixture.session['learn:1'] = {
      runId: `learning-${method}`,
      accountId: 'teacher',
      siteId: site.id,
      tabId: 1,
      kind: 'both',
      createdAt: Date.now(),
      events: [
        {
          type: 'click',
          selector: '#oauth-shared-demo',
          label: '使用 Google 登录',
          loginAction: 'oauth',
          path: '/login',
          at: 1,
        },
        { type: 'navigation', path: '/profile', at: 2 },
        { type: 'login-state', status: 'authenticated', path: '/profile', at: 3 },
        {
          type: 'click',
          selector: '#new-claim',
          label: '签到',
          path: '/profile',
          evidence: { kind: 'success', words: ['签到成功'] },
          at: 4,
        },
      ],
      learnedIdentities: {
        '/profile': {
          identity: {
            userId: '101',
            email: 'teacher@example.test',
            source: 'visible',
            verifiedByLearning: true,
          },
          loginAt: 1,
          conflict: false,
        },
      },
    };
    const result = await fixture.services.learningService.toggle('teacher', 'both');
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(plain(result.feature.learning.savedKinds), ['login', 'checkin']);
    assert.equal(fixture.session['learn:1'], undefined);
    const teacher = fixture.local.accounts.find((account) => account.id === 'teacher'),
      updatedSite = fixture.local.sites.find((item) => item.id === site.id);
    assert.equal(teacher.loginMethod, method);
    assert.deepEqual(plain(teacher.loginEntry), entry);
    assert.equal(teacher.identity.userId, '101');
    assert.deepEqual(
      plain(fixture.local.accounts.filter((account) => account.id !== 'teacher')),
      peersBefore,
    );
    assert.deepEqual(
      plain(fixture.local.sites.find((item) => item.id === 'site-b')),
      otherSiteBefore,
    );
    assert.equal(updatedSite.loginMethod, 'oauth');
    assert.equal(updatedSite.oauthButtonSelector, '#oauth-shared-demo');
    assert.equal(JSON.stringify(updatedSite.checkin.workflow).includes('#new-claim'), true);
    assert.equal(JSON.stringify(updatedSite.checkin.workflow).includes('#old-claim'), false);
    const started = await fixture.services.launchCheckin('teacher', async () => {});
    assert.equal(started.ok, true, started.error);
    const task = plain(await fixture.services.bgCheckinState.V.get(started.tabId));
    assert.equal(task.effectiveLoginMethod, method);
    assert.deepEqual(task.loginEntry, entry);
    assert.deepEqual(task.site.loginEntry, entry);
    assert.deepEqual(task.site.checkin, plain(updatedSite.checkin));
  });
}

test('learning: planned relogin logout requests login while ordinary learning keeps its logout warning', async () => {
  const fixture = browserFixture();
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-planned-logout',
    siteId: 'relogin-site',
    accountId: 'teacher',
    kind: 'login',
    checkinMethod: 'relogin',
    createdAt: Date.now(),
    events: [{ type: 'click', selector: '#logout', label: '退出登录', path: '/profile', at: 1 }],
  };
  const reloginState = await fixture.services.learningService.getState();
  assert.equal(reloginState.ok, true, reloginState.error);
  const reloginGuide = reloginState.feature.learningSessions[0].guide;
  assert.equal(reloginGuide.warning, undefined);
  assert.match(reloginGuide.hint, /先退出.*本账号登录/);
  assert.match(reloginGuide.hint, /个人资料页/);
  assert.match(reloginGuide.hint, /不用找签到按钮/);
  fixture.session['learn:1'].checkinMethod = 'auto';
  const ordinaryState = await fixture.services.learningService.getState();
  assert.equal(ordinaryState.ok, true, ordinaryState.error);
  const ordinaryGuide = ordinaryState.feature.learningSessions[0].guide;
  assert.equal(ordinaryGuide.warning, fixture.services.bgLearningState.id);
  assert.match(ordinaryGuide.warning, /退出登录/);
});

for (const [siteName, loginUrl, profilePath] of [
  ['Agent Router', 'https://agentrouter.org/login', '/console/personal'],
  ['custom relogin site', 'https://custom-relogin.test/login', '/profile'],
]) {
  for (const loginMethod of ['form', 'oauth']) {
    test(`learning: ${siteName} learns ${loginMethod} login without changing its relogin check-in`, async () => {
      const site = {
        id: 'relogin-learning-site',
        name: siteName,
        loginUrl,
        loginMethod: 'auto',
        selectors: { username: '#old-user', password: '#old-password', submit: '#old-submit' },
        checkin: {
          method: 'relogin',
          url: '/console',
          logoutApiUrl: '/api/user/logout',
          logoutStorageKeys: ['user', 'token', 'access_token'],
          logoutMenuSelector: '#account-menu',
          logoutSelector: '#logout-action',
        },
      };
      const fixture = browserFixture(
        {
          sites: [site],
          accounts: [
            {
              id: 'teacher',
              siteId: site.id,
              username: 'teacher',
              password: 'teacher-password',
              loginMethod: 'auto',
              githubUsername: 'teacher-github',
              githubPassword: 'teacher-github-password',
            },
            {
              id: 'peer',
              siteId: site.id,
              username: 'peer',
              password: 'peer-password',
              loginMethod: 'oauth',
              loginEntry: {
                key: 'oauth:linuxdo',
                method: 'oauth',
                provider: 'linuxdo',
                label: 'Linux DO',
                matchText: '使用 Linux DO 登录',
              },
              githubUsername: 'peer-github',
              githubPassword: 'peer-github-password',
              identity: { userId: '202', source: 'visible' },
            },
          ],
        },
        { checkinControlSeen: false },
      );
      const checkinBefore = plain(fixture.local.sites[0].checkin);
      const accountsBefore = plain(fixture.local.accounts);
      const started = await fixture.services.learningService.toggle('teacher', 'both');
      assert.equal(started.ok, true, started.error);
      assert.equal(started.feature.learning.kind, 'login');
      assert.equal(started.feature.learning.checkinMethod, 'relogin');
      const tabId = started.feature.learning.tabId;
      const sessionKey = `learn:${tabId}`;
      const session = fixture.session[sessionKey];
      assert.equal(session.kind, 'login');
      assert.equal(session.checkinMethod, 'relogin');
      const state = await fixture.services.learningService.getState();
      assert.equal(state.feature.learningSessions[0].kind, 'login');
      assert.equal(state.feature.learningSessions[0].checkinMethod, 'relogin');
      const loginEvents =
        loginMethod === 'form'
          ? [
              {
                type: 'fill',
                selector: '#learned-username',
                label: '用户名',
                fieldRole: 'username',
                hasValue: true,
                path: '/login',
                at: 1,
              },
              {
                type: 'fill',
                selector: '#learned-password',
                label: '密码',
                fieldRole: 'password',
                hasValue: true,
                path: '/login',
                at: 2,
              },
              {
                type: 'click',
                selector: '#learned-submit',
                label: '登录',
                loginAction: 'submit',
                path: '/login',
                at: 3,
              },
            ]
          : [
              {
                type: 'click',
                selector: '#learned-oauth',
                label: '使用 Google 登录',
                loginAction: 'oauth',
                path: '/login',
                at: 3,
              },
            ];
      const sender = { tab: { id: tabId }, frameId: 0, url: loginUrl };
      for (const event of loginEvents) {
        const recorded = await fixture.services.learningService.recordEvent(
          event,
          sender,
          session.runId,
        );
        assert.equal(recorded.ok, true, recorded.error);
      }
      const profileUrl = new URL(profilePath, loginUrl).href;
      fixture.tabUrls.set(tabId, profileUrl);
      sender.url = profileUrl;
      const navigation = await fixture.services.learningService.recordEvent(
        { type: 'navigation', path: profilePath, at: 4 },
        sender,
        session.runId,
      );
      assert.equal(navigation.ok, true, navigation.error);
      const identity = await fixture.services.learningService.recordIdentity(
        {
          path: profilePath,
          stable: true,
          selectedFields: ['userId'],
          identity: { userId: '101', username: 'teacher', source: 'visible' },
          identitySource: {
            pagePath: profilePath,
            pageFields: { userId: '#learned-profile-id' },
            pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
          },
        },
        sender,
        session.runId,
      );
      assert.equal(identity.ok, true, identity.error);
      const saved = await fixture.services.learningService.toggle('teacher', 'login');
      assert.equal(saved.ok, true, saved.error);
      assert.deepEqual(plain(saved.feature.learning.savedKinds), ['login']);
      assert.equal(saved.feature.learning.kind, 'login');
      assert.equal(saved.feature.learning.checkinSavedAs, undefined);
      assert.equal(fixture.session[sessionKey], undefined);
      const updatedSite = fixture.local.sites[0];
      assert.equal(updatedSite.loginMethod, loginMethod);
      assert.deepEqual(plain(updatedSite.checkin), checkinBefore);
      assert.equal(updatedSite.identitySource.pagePath, profilePath);
      assert.equal(updatedSite.identitySource.pageFields.userId, '#learned-profile-id');
      if (loginMethod === 'form')
        assert.deepEqual(plain(updatedSite.selectors), {
          username: '#learned-username',
          password: '#learned-password',
          submit: '#learned-submit',
        });
      else assert.equal(updatedSite.oauthButtonSelector, '#learned-oauth');
      assert.equal(fixture.local.accounts[0].identity.userId, '101');
      assert.deepEqual(plain(fixture.local.accounts[1]), accountsBefore[1]);
      const { identity: savedIdentity, ...teacherAfter } = fixture.local.accounts[0];
      assert.equal(savedIdentity.userId, '101');
      assert.deepEqual(plain(teacherAfter), accountsBefore[0]);
    });
  }
}

for (const checkinMethod of ['button', 'auto']) {
  test(`learning: ${checkinMethod} check-in keeps ordinary workflow learning`, async () => {
    const site = {
      id: 'ordinary-learning-site',
      name: 'Ordinary Site',
      loginUrl: 'https://ordinary-learning.test/login',
      selectors: {},
      checkin: { method: checkinMethod, url: '/profile', buttonSelector: '#claim' },
    };
    const fixture = browserFixture({
      sites: [site],
      accounts: [{ id: 'teacher', siteId: site.id, username: 'teacher' }],
    });
    const checkinBefore = plain(fixture.local.sites[0].checkin);
    const started = await fixture.services.learningService.toggle('teacher', 'both');
    assert.equal(started.ok, true, started.error);
    assert.equal(started.feature.learning.kind, 'both');
    assert.equal(started.feature.learning.checkinMethod, checkinMethod);
    const session = fixture.session[`learn:${started.feature.learning.tabId}`];
    assert.equal(session.kind, 'both');
    assert.equal(session.checkinMethod, checkinMethod);
    const canceled = await fixture.services.learningService.cancel('teacher');
    assert.equal(canceled.ok, true, canceled.error);
    assert.deepEqual(plain(fixture.local.sites[0].checkin), checkinBefore);
  });
}

test('learning: the learning tab receives only the selected account identifiers for comparison', async () => {
  const site = {
    id: 'target-site',
    name: 'Target Site',
    loginUrl: 'https://target.test/login',
    selectors: {},
    checkin: { method: 'auto' },
  };
  const account = {
    id: 'target',
    siteId: site.id,
    loginMethod: 'github',
    username: 'target-login',
    label: 'account-label',
    password: 'unused-password',
    githubUsername: 'target-github',
    githubPassword: 'provider-password',
    apiToken: 'account-token',
    identity: {
      userId: 'target-user-id',
      username: 'canonical-name',
      email: 'target@example.test',
      session: { accessToken: 'session-token' },
    },
  };
  const fixture = browserFixture({
    sites: [site],
    accounts: [account, { id: 'other', siteId: site.id, username: 'other-account' }],
  });
  const started = await fixture.services.learningService.toggle(account.id, 'both');
  assert.equal(started.ok, true, started.error);
  const { learning } = fixture.messages.find(
    ({ request }) => request.type === 'LEARN_MODE',
  ).request;
  const target = learning.identitySite;
  assert.equal(target.username, account.username);
  assert.equal(target.effectiveLoginMethod, account.loginMethod);
  assert.equal(target.githubUsername, account.githubUsername);
  assert.equal(target.accountIdentityUserId, account.identity.userId);
  assert.equal(target.accountIdentityUsername, account.identity.username);
  assert.equal(target.accountIdentityEmail, account.identity.email);
  assert.doesNotMatch(
    JSON.stringify(learning),
    /other-account|account-label|unused-password|provider-password|account-token|session-token/,
  );
});

test('learning: each saved check-in type starts its own learning mode for the whole site', async () => {
  const site = {
    id: 'type-selection-site',
    name: 'Type Selection Site',
    loginUrl: 'https://type-selection.test/login',
    selectors: {},
    checkin: {
      method: 'button',
      logoutApiUrl: '/api/user/logout',
      logoutMenuSelector: '#account-menu',
      logoutSelector: '#logout-action',
    },
  };
  const fixture = browserFixture({
    sites: [
      site,
      {
        id: 'separate-site',
        name: 'Separate Site',
        loginUrl: 'https://separate.test/login',
        selectors: {},
        checkin: { method: 'button' },
      },
    ],
    accounts: [
      { id: 'teacher', siteId: site.id, username: 'teacher', password: 'teacher-password' },
      { id: 'peer', siteId: site.id, username: 'peer', password: 'peer-password' },
    ],
  });
  const accountsBefore = plain(fixture.local.accounts);
  const separateSiteBefore = plain(fixture.local.sites[1]);
  const checkins = {
    none: {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
    },
    relogin: {
      method: 'relogin',
      logoutApiUrl: '/api/user/logout',
      logoutMenuSelector: '#account-menu',
      logoutSelector: '#logout-action',
    },
    auto: { method: 'auto' },
  };
  for (const method of ['none', 'relogin', 'auto']) {
    const checkin = checkins[method];
    await fixture.services.siteService.update(site.id, { checkin });
    const savedSite = (await fixture.services.siteService.list()).find(
      (candidate) => candidate.id === site.id,
    );
    assert.deepEqual(plain(savedSite.checkin), checkin);
    const accountId = method === 'relogin' ? 'peer' : 'teacher';
    const started = await fixture.services.learningService.toggle(accountId, 'both');
    assert.equal(started.ok, true, started.error);
    assert.equal(started.feature.learning.checkinMethod, method);
    assert.equal(started.feature.learning.kind, method === 'relogin' ? 'login' : 'both');
    if (method === 'none') {
      const state = await fixture.services.learningService.getState();
      const guide = state.feature.learningSessions[0].guide;
      assert.equal(guide.total, 2);
      assert.match(guide.title, /登录即签到/);
      assert.match(guide.hint, /不用找签到按钮/);
      assert.doesNotMatch(guide.hint, /请完成一次签到/);
    }
    const canceled = await fixture.services.learningService.cancel(accountId);
    assert.equal(canceled.ok, true, canceled.error);
    assert.deepEqual(plain(fixture.local.accounts), accountsBefore);
    assert.deepEqual(plain(fixture.local.sites[1]), separateSiteBefore);
  }
});

function formIdentityFixture() {
  const site = {
    id: 'site-a',
    name: 'A',
    loginUrl: 'https://shared.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: {
      method: 'workflow',
      workflow: {
        route: ['/profile'],
        identityPath: '/profile',
        steps: [{ type: 'click', selector: '#claim' }],
      },
    },
  };
  const fixture = browserFixture({
    sites: [site, { ...site, id: 'other-site', name: 'Independent' }],
    accounts: [
      { id: 'alice', siteId: site.id, username: 'alice', password: 'alice-password' },
      {
        id: 'bob',
        siteId: site.id,
        username: 'bob',
        password: 'bob-password',
        identity: { userId: '102', source: 'visible' },
      },
      {
        id: 'other-site-user',
        siteId: 'other-site',
        username: 'other-user',
        password: 'other-password',
        identity: { userId: '101', source: 'visible' },
      },
    ],
  });
  fixture.session['task:1'] = {
    tabId: 1,
    runId: 'run-alice',
    accountId: 'alice',
    siteId: site.id,
    username: 'alice',
    password: 'alice-password',
    site,
    effectiveLoginMethod: 'form',
    effectiveCheckinMethod: 'workflow',
    siteAccountCount: 2,
    siteAccountUserIds: { 102: 'bob' },
    stage: 'verify',
    createdAt: Date.now(),
    steps: [],
  };
  const sender = {
    id: 'test-extension',
    frameId: 0,
    tab: { id: 1, url: 'https://shared.test/profile' },
    url: 'https://shared.test/profile',
  };
  return {
    ...fixture,
    sender,
    submit: (selectedSender = sender, runId = 'run-alice') =>
      fixture.services.checkinService.handleMessage(
        { type: 'FORM_CREDENTIALS_SUBMITTED', runId },
        selectedSender,
      ),
    save: (identity, selectedSender = sender, runId = 'run-alice') =>
      fixture.services.accountService.handleMessage(
        { type: 'SAVE_IDENTITY', runId, identity },
        selectedSender,
      ),
  };
}

test('login: each account defaults to page detection independent of site defaults and available credentials', async () => {
  const workflow = {
    method: 'workflow',
    workflow: {
      route: ['/profile'],
      identityPath: '/profile',
      steps: [{ type: 'click', selector: '#claim' }],
    },
  };
  const fixture = browserFixture({
    sites: [
      {
        id: 'site-a',
        name: 'A',
        loginUrl: 'https://shared.test/login',
        loginMethod: 'github',
        selectors: { username: '#username', password: '#password', submit: '#login' },
        checkin: workflow,
      },
      {
        id: 'site-b',
        name: 'B',
        loginUrl: 'https://shared.test/other-login',
        loginMethod: 'form',
        checkin: {
          ...workflow,
          workflow: {
            ...workflow.workflow,
            route: ['/private-profile'],
            identityPath: '/private-profile',
          },
        },
      },
    ],
    accounts: [
      {
        id: 'alice',
        siteId: 'site-a',
        username: 'alice',
        password: 'alice-password',
        githubUsername: 'alice-github',
        githubPassword: 'alice-github-password',
        identity: { userId: '101', source: 'visible' },
      },
      {
        id: 'bob',
        siteId: 'site-b',
        username: 'bob',
        githubUsername: 'bob-github',
        githubPassword: 'bob-github-password',
        identity: { userId: '102', source: 'api' },
      },
      {
        id: 'explicit',
        siteId: 'site-a',
        username: 'explicit',
        password: 'explicit-password',
        loginMethod: 'form',
      },
    ],
  });
  const sitesBefore = structuredClone(fixture.local.sites),
    accountsBefore = structuredClone(fixture.local.accounts),
    tasks = [];
  for (const id of ['alice', 'bob', 'explicit']) {
    const result = await fixture.services.launchCheckin(id, async () => {});
    assert.equal(result.ok, true, result.error);
    tasks.push(plain(await fixture.services.bgCheckinState.V.get(result.tabId)));
  }
  const [alice, bob, explicit] = tasks;
  assert.equal(alice.loginMethodPreference, 'auto');
  assert.equal(alice.effectiveLoginMethod, 'auto');
  assert.equal(alice.accountIdentityUserId, '101');
  assert.equal(bob.loginMethodPreference, 'auto');
  assert.equal(bob.effectiveLoginMethod, 'auto');
  assert.equal(bob.accountIdentityUserId, '102');
  assert.equal(bob.password, undefined);
  assert.deepEqual(bob.site.checkin.workflow.route, ['/private-profile']);
  assert.equal(explicit.loginMethodPreference, 'form');
  assert.equal(explicit.effectiveLoginMethod, 'form');
  for (const [task, method] of [
    [alice, 'form'],
    [bob, 'github'],
  ]) {
    const result = await fixture.services.checkinService.handleMessage(
      { type: 'RESOLVE_LOGIN_METHOD', runId: task.runId, method },
      { id: 'test-extension', frameId: 0, tab: { id: task.tabId }, url: task.site.loginUrl },
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(result.feature.effectiveLoginMethod, method);
  }
  assert.equal(
    (await fixture.services.bgCheckinState.V.get(alice.tabId)).effectiveLoginMethod,
    'form',
  );
  assert.equal(
    (await fixture.services.bgCheckinState.V.get(bob.tabId)).effectiveLoginMethod,
    'github',
  );
  assert.deepEqual(fixture.local.sites, sitesBefore);
  assert.deepEqual(fixture.local.accounts, accountsBefore);
});

test('login: only a current top-level site task can resolve automatic login with its own latest credentials', async () => {
  const fixture = formIdentityFixture();
  Object.assign(fixture.session['task:1'], {
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'auto',
    stage: 'login',
  });
  const resolve = (method, sender = fixture.sender, runId = 'run-alice') =>
    fixture.services.checkinService.handleMessage(
      { type: 'RESOLVE_LOGIN_METHOD', runId, method },
      sender,
    );
  const initial = structuredClone(fixture.session['task:1']);
  for (const sender of [
    { ...fixture.sender, id: 'another-extension' },
    { ...fixture.sender, frameId: 1 },
    { ...fixture.sender, tab: { id: 2 } },
    { ...fixture.sender, url: 'https://foreign.test/login' },
  ])
    assert.equal((await resolve('form', sender)).ok, false);
  assert.equal((await resolve('form', fixture.sender, 'stale-run')).ok, false);
  assert.equal((await resolve('token')).ok, false);
  assert.equal((await resolve('github')).ok, false);
  assert.equal((await resolve('passkey')).ok, false);
  fixture.local.accounts[0].password = 'changed-password';
  assert.equal((await resolve('form')).ok, false);
  fixture.local.accounts[0].password = 'alice-password';
  fixture.local.accounts[0].siteId = 'other-site';
  assert.equal((await resolve('form')).ok, false);
  fixture.local.accounts[0].siteId = 'site-a';
  fixture.local.accounts[0].loginMethod = 'github';
  assert.equal((await resolve('form')).ok, false);
  delete fixture.local.accounts[0].loginMethod;
  fixture.session['task:1'].stage = 'checkin';
  assert.equal((await resolve('form')).ok, false);
  fixture.session['task:1'].stage = 'login';
  assert.deepEqual(fixture.session['task:1'], initial);
  assert.equal((await fixture.submit()).ok, false);
  assert.equal((await fixture.save({ userId: '101', username: 'alice', source: 'api' })).ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  assert.equal((await resolve('form')).ok, true);
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, true);
  assert.equal((await resolve('form')).ok, true);
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, true);
  assert.equal(
    (await fixture.save({ userId: '101', source: 'visible', verifiedByManagedLogin: true })).ok,
    true,
  );
});

test('login: changing a detected method clears proof while a new login detects again without changing explicit overrides', async () => {
  const fixture = formIdentityFixture();
  Object.assign(fixture.local.accounts[0], {
    githubUsername: 'alice-github',
    githubPassword: 'github-password',
    passkey: true,
  });
  Object.assign(fixture.session['task:1'], {
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'form',
    githubUsername: 'alice-github',
    githubPassword: 'github-password',
    passkey: true,
    identityConfirmed: true,
    formCredentialsSubmitted: true,
    workflowRouteIndex: 1,
  });
  for (const method of ['github', 'oauth', 'passkey']) {
    const result = await fixture.services.checkinService.handleMessage(
      { type: 'RESOLVE_LOGIN_METHOD', runId: 'run-alice', method },
      fixture.sender,
    );
    assert.equal(result.ok, true, result.error);
    assert.equal(fixture.session['task:1'].effectiveLoginMethod, method);
    assert.equal(fixture.session['task:1'].identityConfirmed, false);
    assert.equal(fixture.session['task:1'].formCredentialsSubmitted, false);
    assert.equal(fixture.session['task:1'].githubCredentialsSubmitted, false);
    assert.equal(fixture.session['task:1'].workflowRouteIndex, undefined);
  }
  fixture.session['task:1'].effectiveLoginMethod = 'github';
  await fixture.services.checkinService.handleMessage(
    { type: 'SET_STAGE', runId: 'run-alice', stage: 'github-logout', steps: [] },
    fixture.sender,
  );
  assert.equal(fixture.session['task:1'].effectiveLoginMethod, 'github');
  for (const stage of ['login', 'relogin']) {
    Object.assign(fixture.session['task:1'], {
      effectiveLoginMethod: 'github',
      githubCredentialsSubmitted: true,
    });
    await fixture.services.checkinService.handleMessage(
      { type: 'SET_STAGE', runId: 'run-alice', stage, steps: [] },
      fixture.sender,
    );
    assert.equal(fixture.session['task:1'].effectiveLoginMethod, 'auto');
    assert.equal(fixture.session['task:1'].githubCredentialsSubmitted, false);
  }
  fixture.session['task:1'].loginMethodPreference = 'github';
  fixture.session['task:1'].effectiveLoginMethod = 'github';
  await fixture.services.checkinService.handleMessage(
    { type: 'SET_STAGE', runId: 'run-alice', stage: 'login', steps: [] },
    fixture.sender,
  );
  assert.equal(fixture.session['task:1'].effectiveLoginMethod, 'github');
  assert.equal(
    (
      await fixture.services.checkinService.handleMessage(
        { type: 'RESOLVE_LOGIN_METHOD', runId: 'run-alice', method: 'form' },
        fixture.sender,
      )
    ).ok,
    false,
  );
});

test('login: recording the current login stage preserves its resolved method until a real navigation resets detection', async () => {
  const fixture = formIdentityFixture();
  Object.assign(fixture.session['task:1'], {
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'auto',
    stage: 'login',
  });
  assert.equal(
    (
      await fixture.services.checkinService.handleMessage(
        { type: 'RESOLVE_LOGIN_METHOD', runId: 'run-alice', method: 'form' },
        fixture.sender,
      )
    ).ok,
    true,
  );
  assert.equal(
    (
      await fixture.services.checkinService.handleMessage(
        { type: 'SET_STAGE', runId: 'run-alice', stage: 'login', steps: [] },
        fixture.sender,
      )
    ).ok,
    true,
  );
  assert.equal(fixture.session['task:1'].effectiveLoginMethod, 'form');
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, true);
  await fixture.services.checkinService.handleMessage(
    {
      type: 'SET_STAGE',
      runId: 'run-alice',
      stage: 'login',
      steps: [],
      resetLoginMethod: true,
    },
    fixture.sender,
  );
  assert.equal(fixture.session['task:1'].effectiveLoginMethod, 'auto');
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, false);
  assert.equal((await fixture.submit()).ok, false);
});

test('login: specific provider entries belong to each account and form login works without saved CSS selectors', async () => {
  const google = {
      key: 'oauth:google',
      method: 'oauth',
      provider: 'google',
      label: 'Google',
      hrefPath: '/oauth/google?token=discarded',
      password: 'discarded-entry-secret',
    },
    linuxdo = {
      key: 'oauth:linuxdo',
      method: 'oauth',
      provider: 'linuxdo',
      label: 'Linux DO',
    },
    manual = {
      key: 'manual:email-code',
      method: 'manual',
      provider: 'email-code',
      label: '邮箱验证码',
    },
    fixture = browserFixture({
      sites: [
        {
          id: 'site-a',
          name: 'A',
          loginUrl: 'https://shared.test/login',
          loginMethod: 'github',
          loginEntry: linuxdo,
          checkin: {
            method: 'workflow',
            workflow: {
              route: ['/profile'],
              identityPath: '/profile',
              steps: [{ type: 'click', selector: '#claim' }],
            },
          },
        },
      ],
      accounts: [
        {
          id: 'google-account',
          siteId: 'site-a',
          username: 'google@example.test',
          loginMethod: 'oauth',
          loginEntry: google,
        },
        {
          id: 'manual-account',
          siteId: 'site-a',
          username: 'manual@example.test',
          loginMethod: 'manual',
          loginEntry: manual,
          password: 'old-password',
          githubUsername: 'old-github',
          githubPassword: 'old-github-password',
          apiToken: 'old-token',
          identity: { userId: 'visible-only-id', source: 'visible' },
        },
        {
          id: 'native-account',
          siteId: 'site-a',
          username: 'native',
          password: 'native-password',
          loginMethod: 'form',
          loginEntry: linuxdo,
        },
        {
          id: 'auto-account',
          siteId: 'site-a',
          username: 'auto',
          loginEntry: linuxdo,
        },
      ],
    }),
    before = structuredClone(fixture.local),
    tasks = {};
  for (const account of fixture.local.accounts) {
    const started = await fixture.services.launchCheckin(account.id, async () => {});
    assert.equal(started.ok, true, started.error);
    tasks[account.id] = plain(await fixture.services.bgCheckinState.V.get(started.tabId));
  }
  const googleTask = tasks['google-account'],
    manualTask = tasks['manual-account'],
    formTask = tasks['native-account'],
    autoTask = tasks['auto-account'];
  assert.deepEqual(googleTask.loginEntry, {
    key: 'oauth:google',
    method: 'oauth',
    label: 'Google',
    provider: 'google',
    hrefPath: '/oauth/google',
  });
  assert.deepEqual(googleTask.site.loginEntry, googleTask.loginEntry);
  assert.equal(manualTask.effectiveLoginMethod, 'manual');
  assert.deepEqual(manualTask.loginEntry, {
    key: 'manual:email-code',
    method: 'manual',
    label: '邮箱验证码',
    provider: 'email-code',
  });
  for (const key of [
    'password',
    'githubUsername',
    'githubPassword',
    'apiToken',
    'accountIdentityUserId',
  ])
    assert.equal(Object.hasOwn(manualTask, key), false, `${key} must not enter a manual task`);
  assert.equal(formTask.effectiveLoginMethod, 'form');
  assert.equal(formTask.password, 'native-password');
  assert.equal(formTask.loginEntry, undefined);
  assert.equal(formTask.site.loginEntry, undefined);
  assert.equal(autoTask.effectiveLoginMethod, 'auto');
  assert.equal(autoTask.loginEntry, undefined);
  assert.equal(autoTask.site.loginEntry, undefined);
  assert.deepEqual(fixture.local.accounts, before.accounts);
  assert.deepEqual(fixture.local.sites, before.sites);
});

test('login: exact entry resolution validates the method and resets identity proof when the provider changes', async () => {
  const fixture = formIdentityFixture();
  Object.assign(fixture.session['task:1'], {
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'auto',
    stage: 'login',
  });
  const resolve = (method, loginEntry) =>
      fixture.services.checkinService.handleMessage(
        { type: 'RESOLVE_LOGIN_METHOD', runId: 'run-alice', method, loginEntry },
        fixture.sender,
      ),
    google = {
      key: 'oauth:google',
      method: 'oauth',
      provider: 'google',
      label: 'Google',
      hrefPath: '/oauth/google?token=discarded',
      credential: 'discarded',
    },
    linuxdo = {
      key: 'oauth:linuxdo',
      method: 'oauth',
      provider: 'linuxdo',
      label: 'Linux DO',
    };
  assert.equal((await resolve('form', google)).ok, false);
  assert.equal((await resolve('oauth', { ...google, key: '' })).ok, false);
  assert.equal(fixture.session['task:1'].effectiveLoginMethod, 'auto');
  const resolved = await resolve('oauth', google);
  assert.equal(resolved.ok, true, resolved.error);
  assert.deepEqual(plain(resolved.feature.loginEntry), {
    key: 'oauth:google',
    method: 'oauth',
    label: 'Google',
    provider: 'google',
    hrefPath: '/oauth/google',
  });
  assert.deepEqual(fixture.session['task:1'].site.loginEntry, fixture.session['task:1'].loginEntry);
  Object.assign(fixture.session['task:1'], { identityConfirmed: true, workflowRouteIndex: 1 });
  assert.equal((await resolve('oauth', google)).ok, true);
  assert.equal(fixture.session['task:1'].identityConfirmed, true);
  assert.equal((await resolve('oauth', linuxdo)).ok, true);
  assert.equal(fixture.session['task:1'].identityConfirmed, false);
  assert.equal(fixture.session['task:1'].workflowRouteIndex, undefined);
  assert.equal(fixture.session['task:1'].loginEntry.provider, 'linuxdo');
  await fixture.services.checkinService.handleMessage(
    {
      type: 'SET_STAGE',
      runId: 'run-alice',
      stage: 'login',
      steps: [],
      resetLoginMethod: true,
    },
    fixture.sender,
  );
  assert.equal(fixture.session['task:1'].loginEntry, undefined);
  assert.equal(fixture.session['task:1'].site.loginEntry, undefined);
});

test('login: a new manual account never inherits an adapter identity or silently uses old Token credentials', async () => {
  const fixture = browserFixture({
    sites: [
      {
        id: 'site-a',
        name: 'A',
        loginUrl: 'https://shared.test/login',
        adapter: { userId: 'teacher-id' },
        checkin: { method: 'button', buttonSelector: '#claim', url: '/profile' },
      },
    ],
    accounts: [
      {
        id: 'manual-account',
        siteId: 'site-a',
        username: 'manual@example.test',
        loginMethod: 'manual',
        apiToken: 'old-token',
      },
    ],
  });
  const started = await fixture.services.launchCheckin('manual-account', async () => {});
  assert.equal(started.ok, true, started.error);
  assert.equal(started.completedResult, undefined);
  const task = plain(await fixture.services.bgCheckinState.V.get(started.tabId));
  assert.equal(task.effectiveLoginMethod, 'manual');
  assert.equal(task.accountIdentityUserId, undefined);
  assert.equal(task.site.adapter.userId, undefined);
  assert.equal(task.apiToken, undefined);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  assert.equal(fixture.local.headlessStats, undefined);
});

test('direct check-in requires a stable current user even for one saved account', async () => {
  const fixture = browserFixture();
  const site = {
    id: 'direct',
    loginUrl: 'https://single.test/login',
    checkin: { method: 'api', apiUrl: '/daily', apiMethod: 'POST' },
    identitySource: { endpoint: '/me' },
  };
  const account = { id: 'alice', username: 'alice', identity: { userId: '42' } };
  for (const [ids, submissions] of [
    [['43'], 0],
    [['42', '43'], 0],
    [['42', null], 0],
    [['42', '42', '42'], 1],
  ]) {
    let reads = 0;
    const writes = [];
    const result = await fixture.services.runDirectCheckin(account, site, {
      now: () => 1000,
      sleep: async () => {},
      async fetch(url, options) {
        const path = new URL(url).pathname;
        if (options.method === 'POST') writes.push(path);
        const data = path === '/me' ? { id: ids[reads++] } : { quota: 100, used_quota: 1 };
        return {
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ success: true, data }),
        };
      },
    });
    assert.equal(reads, ids.length, result.message);
    assert.deepEqual(writes, submissions ? ['/daily'] : [], result.message);
    if (!submissions) assert.equal(result.verdict, 'inconclusive');
  }
});

function directSubmissionFixture({ status, body, reward = 0, switchAt, ledger }) {
  const site = {
    id: 'direct',
    name: 'Direct',
    loginUrl: 'https://single.test/login',
    checkin: { method: 'api', apiUrl: '/daily', apiMethod: 'POST' },
    identitySource: { endpoint: '/me' },
  };
  const account = {
    id: 'alice',
    siteId: site.id,
    username: 'alice',
    loginMethod: 'form',
    password: 'test-only',
    identity: { userId: '42', source: 'api' },
  };
  const fixture = scheduledBrowser(
    9,
    { sites: [site], accounts: [account], checkinSchedule: { enabled: false } },
    15,
  );
  if (ledger) {
    fixture.local.sites[0].adapter = { family: 'new-api' };
    fixture.local.sites[0].checkin.apiUrl = '/api/user/checkin';
  }
  const { bgCheckinState } = fixture.services;
  const actions = [];
  let userId = 42;
  bgCheckinState.qs = {
    now: bgCheckinState.qs.now,
    sleep: async () => {},
    async fetch(url, options) {
      const path = new URL(url).pathname;
      if (options.method === 'POST') {
        actions.push('submit');
        if (switchAt === 'submit') userId = 43;
        if (!status) throw Error('连接中断');
        return {
          status,
          headers: { get: () => (body.startsWith('<') ? 'text/html' : 'application/json') },
          text: async () => body,
        };
      }
      if (path === '/api/user/checkin') {
        actions.push('ledger');
        const stats = actions.includes('submit')
          ? ledger
          : { records: [], checked_in_today: false };
        return {
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ success: true, data: { stats } }),
        };
      }
      const identity = path === '/me';
      actions.push(identity ? 'identity' : 'balance');
      if (!identity && switchAt === 'balance') userId = 43;
      const data = identity
        ? { id: userId }
        : { quota: 100 + (actions.includes('submit') ? reward : 0), used_quota: 1 };
      return {
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify({ success: true, data }),
      };
    },
  };
  return { fixture, actions };
}

async function confirmDirectLogout(fixture) {
  const task = fixture.session['task:10'];
  assert.equal(task.stage, 'logout');
  assert.equal(task.checkinResult.via, 'headless');
  assert.equal(fixture.session.checkinQueue.active.accountId, 'alice');
  const reply = await fixture.services.checkinService.handleMessage(
    {
      type: 'LOGOUT_RESULT',
      runId: task.runId,
      result: {
        accountId: 'alice',
        ok: true,
        steps: task.steps,
        message: '已确认本站显示登录入口',
      },
    },
    { tab: { id: 10 }, frameId: 0, id: 'test-extension', url: task.site.loginUrl },
  );
  assert.equal(reply.ok, true, reply.error);
}

async function runDirectSubmission(options) {
  const { fixture, actions } = directSubmissionFixture(options);
  const started = await fixture.services.launchCheckin('alice', async () => {});
  assert.equal(started.ok, true, started.error);
  const task = fixture.session['task:' + started.tabId];
  return {
    actions,
    stage: task.stage,
    checkinResult: task.checkinResult,
    balances: fixture.local.balances,
  };
}

test('schedule: direct check-in saves the original day before reporting an idle queue', async () => {
  const { fixture, actions } = directSubmissionFixture({
    status: 200,
    body: '{"success":true}',
    ledger: {
      checked_in_today: true,
      records: [
        { checkin_date: '2026-12-15', quota_awarded: 5 },
        { checkin_date: '2026-12-16', quota_awarded: 8 },
      ],
    },
  });
  await new Promise(setImmediate);
  fixture.advanceTo(15, 23, 59);
  const { bgCheckinState, checkinService } = fixture.services;
  bgCheckinState.qs.sleep = async () => fixture.advanceTo(16, 0, 1);
  const notifications = [];
  fixture.chrome.runtime.sendMessage = async ({ type }) => {
    if (type === 'STATUS_CHANGED' && fixture.local.results?.alice)
      notifications.push(fixture.session.checkinQueue.active?.accountId);
    return { ok: true };
  };
  await checkinService.saveSchedule({ enabled: true, time: '23:59', weekdays: [2, 3] });
  await fixture.alarm('checkin-schedule');
  assert.equal(actions.filter((action) => action === 'submit').length, 1);
  await confirmDirectLogout(fixture);
  assert.equal(fixture.local.results.alice.metrics.reward, 5);
  assert.equal(fixture.local.results.alice.at, new Date(2026, 11, 16, 0, 1).getTime());
  assert.deepEqual(fixture.local.status, { 'alice:2026-12-15': 'done' });
  assert.equal(fixture.local.checkinScheduleLastRun.activeAccountId, undefined);
  assert.deepEqual(notifications, [undefined]);
});

test('direct check-in reads the outcome after a timeout without submitting again in a tab', async () => {
  for (const [status, body] of [
    [504, '{"message":"上游网络超时"}'],
    [502, '<html>Bad Gateway</html>'],
    [408, ''],
    [0, ''],
  ]) {
    const { actions, stage, checkinResult } = await runDirectSubmission({ status, body });
    assert.equal(stage, 'logout', String(status));
    assert.equal(checkinResult.ok, false);
    assert.match(checkinResult.message, /未重复提交/);
    assert.doesNotMatch(checkinResult.message, /声称成功/);
    assert.equal(actions.filter((action) => action === 'submit').length, 1);
    assert.ok(actions.lastIndexOf('balance') > actions.indexOf('submit'));
  }
});

test('direct check-in can confirm a reward after losing the response', async () => {
  const { actions, stage, checkinResult } = await runDirectSubmission({
    status: 504,
    body: '',
    reward: 8,
  });
  assert.equal(stage, 'logout');
  assert.equal(checkinResult.ok, true);
  assert.equal(checkinResult.metrics.reward, 8);
  assert.match(checkinResult.message, /到账/);
  assert.equal(actions.filter((action) => action === 'submit').length, 1);
});

test('direct check-in counts only the new record for today after a lost response', async () => {
  const yesterday = { checkin_date: '2026-12-14', quota_awarded: 80 };
  const today = { checkin_date: '2026-12-15', quota_awarded: 5 };
  for (const [checked, records, expectedReward] of [
    [false, [yesterday], 0],
    [true, [yesterday], undefined],
    [true, [yesterday, today], 5],
  ]) {
    const { actions, stage, checkinResult } = await runDirectSubmission({
      status: 504,
      body: '',
      ledger: { checked_in_today: checked, records },
    });
    assert.equal(stage, 'logout');
    assert.equal(actions.filter((action) => action === 'ledger').length, 2);
    assert.equal(actions.filter((action) => action === 'submit').length, 1);
    assert.equal(checkinResult.ok, checked);
    assert.equal(checkinResult.metrics?.reward, expectedReward);
  }
});

test('direct check-in stops when a different account appears during balance or submission', async () => {
  for (const switchAt of ['balance', 'submit']) {
    const { actions, stage, checkinResult, balances } = await runDirectSubmission({
      status: 200,
      body: '{"success":true}',
      reward: 8,
      switchAt,
    });
    assert.equal(actions.includes('submit'), switchAt === 'submit');
    assert.equal(balances?.alice, undefined);
    if (switchAt === 'submit') {
      assert.equal(stage, 'logout');
      assert.equal(checkinResult.ok, false);
      assert.match(checkinResult.message, /身份/);
      assert.equal(checkinResult.metrics, undefined);
    }
  }
});

async function manualWaitingFixture(pendingAccountIds = []) {
  const site = { id: 'manual-site', name: 'Manual', loginUrl: 'https://manual.test/login' },
    fixture = browserFixture({
      sites: [site],
      accounts: [
        { id: 'alice', siteId: site.id, username: 'alice@example.test', loginMethod: 'manual' },
        { id: 'bob', siteId: site.id, username: 'bob@example.test', loginMethod: 'manual' },
      ],
    });
  fixture.session['task:1'] = {
    tabId: 1,
    runId: 'manual-run',
    accountId: 'alice',
    siteId: site.id,
    username: 'alice@example.test',
    site,
    loginMethodPreference: 'manual',
    effectiveLoginMethod: 'manual',
    stage: 'verify-manual',
    steps: [],
  };
  fixture.session.checkinQueue = {
    pendingAccountIds,
    active: { accountId: 'alice', tabId: 1, startedAt: Date.now() },
  };
  fixture.sender = {
    id: 'test-extension',
    frameId: 0,
    tab: { id: 1, url: site.loginUrl },
    url: site.loginUrl,
  };
  fixture.message = {
    type: 'MANUAL_LOGIN_WAITING',
    runId: 'manual-run',
    message: '请在当前页面完成邮箱验证码',
    steps: ['进入邮箱验证码登录'],
  };
  await fixture.services.proxyService.acquire(1, {
    scheme: 'http',
    host: '127.0.0.1',
    port: 7890,
  });
  return fixture;
}

test('unattended: an unconfirmed single account cannot store a balance or success', async () => {
  const fixture = await manualWaitingFixture();
  Object.assign(fixture.session['task:1'], { unattended: true, siteAccountCount: 1 });
  const balance = await fixture.services.recordService.handleMessage(
    { type: 'BALANCE_SNAPSHOT', runId: 'manual-run', snapshot: { quota: 12, usedQuota: 1 } },
    fixture.sender,
  );
  assert.equal(balance.ok, false);
  assert.match(balance.error, /身份尚未确认/);
  const ended = await fixture.services.checkinService.handleMessage(
    {
      type: 'TASK_RESULT',
      runId: 'manual-run',
      result: { accountId: 'alice', ok: true, steps: [], message: '签到成功' },
    },
    fixture.sender,
  );
  assert.equal(ended.ok, true);
  assert.equal(fixture.local.results.alice.ok, false);
  assert.match(fixture.local.results.alice.message, /未确认当前页面/);
});

for (const type of ['MANUAL_LOGIN_WAITING', 'NEEDS_USER']) {
  test(`unattended: ${type} ends only the current task and starts the next account`, async () => {
    const fixture = await manualWaitingFixture(['bob']);
    fixture.session['task:1'].unattended = true;
    const message = { ...fixture.message, type };
    const send = (runId) =>
      fixture.services.checkinService.handleMessage({ ...message, runId }, fixture.sender);
    assert.equal((await send('previous-run')).ok, false);
    assert.equal(fixture.session.checkinQueue.active.accountId, 'alice');
    assert.equal(fixture.session.proxyHolderTabId, 1);
    const reply = await send(message.runId);
    assert.equal(reply.ok, true, reply.error);
    assert.deepEqual(plain(reply.feature), { unattendedEnded: true });
    await new Promise(setImmediate);
    assert.equal(fixture.session['task:1'], undefined);
    assert.equal(fixture.session.proxyHolderTabId, undefined);
    assert.equal(await fixture.services.bgCheckinState.V.statusOf('alice'), 'failed');
    assert.equal(fixture.local.results.alice.ok, false);
    assert.equal(fixture.local.results.alice.message, message.message);
    assert.deepEqual(plain(fixture.local.results.alice.steps), message.steps);
    const next = fixture.session.checkinQueue.active;
    assert.equal(next.accountId, 'bob');
    assert.equal(fixture.session[`task:${next.tabId}`].unattended, true);
    assert.deepEqual(plain(fixture.session.checkinQueue.pendingAccountIds), []);
    assert.equal((await send(message.runId)).ok, false);
    assert.deepEqual(plain(fixture.session.checkinQueue.active), next);
  });
}

test('unattended: an OAuth redirect can return to the site and a stalled redirect times out', async () => {
  const fixture = await manualWaitingFixture(['bob']);
  Object.assign(fixture.session['task:1'], {
    unattended: true,
    effectiveLoginMethod: 'oauth',
    stage: 'verify-oauth',
  });
  const { checkinService, bgCheckinState } = fixture.services;
  await bgCheckinState.V.setStatus('alice', 'running');
  const redirect = { ...fixture.sender, url: 'https://identity.test/authorize' };
  const request = { type: 'GET_TASK' };
  assert.equal((await checkinService.handleMessage(request, redirect)).task, null);
  assert.equal(await bgCheckinState.V.statusOf('alice'), 'running');
  const resumed = await checkinService.handleMessage(request, fixture.sender);
  assert.equal(resumed.task.runId, 'manual-run');
  assert.equal(resumed.task.unattended, true);
  await checkinService.handleMessage(request, redirect);
  fixture.session.checkinQueue.active.startedAt = Date.now() - bgCheckinState.Hp - 1;
  await fixture.services.expireStalledTasks();
  await new Promise(setImmediate);
  assert.equal(fixture.session['task:1'], undefined);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(await bgCheckinState.V.statusOf('alice'), 'failed');
  assert.match(fixture.local.results.alice.message, /10 分钟/);
  assert.equal(fixture.session.checkinQueue.active.accountId, 'bob');
});

test('unattended: a linked authorization tab reports a required user action to the original task', async () => {
  const fixture = await manualWaitingFixture(['bob']);
  Object.assign(fixture.session['task:1'], {
    unattended: true,
    effectiveLoginMethod: 'github',
    githubUsername: 'alice',
    githubPassword: 'fixture-password',
    stage: 'verify-oauth',
  });
  const child = {
    ...fixture.sender,
    tab: { id: 2, openerTabId: 1 },
    url: 'https://github.com/login',
  };
  const { checkinService } = fixture.services;
  const received = await checkinService.handleMessage({ type: 'GET_TASK' }, child);
  assert.equal(received.task.unattended, true);
  const message = { ...fixture.message, type: 'NEEDS_USER', runId: received.task.runId };
  const reply = await checkinService.handleMessage(message, child);
  assert.equal(reply.feature.unattendedEnded, true);
  await new Promise(setImmediate);
  assert.equal(fixture.session['task:1'], undefined);
  assert.equal(fixture.local.results.alice.ok, false);
  assert.equal(fixture.session.checkinQueue.active.accountId, 'bob');
  assert.equal((await checkinService.handleMessage(message, child)).ok, false);
  assert.equal(fixture.session.checkinQueue.active.accountId, 'bob');
});

test('manual wait: a pending same-site account cannot replace the active queue or proxy before user completion', async () => {
  const fixture = await manualWaitingFixture(['bob']),
    queue = plain(fixture.session.checkinQueue),
    clears = fixture.proxy.clears;
  const first = await fixture.services.checkinService.handleMessage(
    fixture.message,
    fixture.sender,
  );
  assert.equal(first.ok, true, first.error);
  assert.deepEqual(plain(fixture.session.checkinQueue), queue);
  assert.equal(fixture.session.proxyHolderTabId, 1);
  assert.equal(fixture.proxy.clears, clears);
  const deadline = fixture.session['task:1'].manualLoginWaitUntil;
  assert.ok(deadline > Date.now() && deadline <= Date.now() + 300000);
  const repeated = await fixture.services.checkinService.handleMessage(
    fixture.message,
    fixture.sender,
  );
  assert.equal(repeated.ok, true, repeated.error);
  assert.equal(fixture.session['task:1'].manualLoginWaitUntil, deadline);
  const cancelled = await fixture.services.checkinService.handleMessage(
    { type: 'CANCEL_CHECKIN', accountIds: ['alice', 'bob'] },
    { id: 'test-extension', url: 'chrome-extension://test-extension/options.html' },
  );
  assert.equal(cancelled.ok, true, cancelled.error);
  assert.equal(fixture.session['task:1'], undefined);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.session.checkinQueue.active, undefined);
  assert.deepEqual(plain(fixture.session.checkinQueue.pendingAccountIds), []);
});

for (const scenario of [
  {
    name: 'OAuth failure',
    loginMethod: 'github',
    stage: 'verify-oauth',
    message: '已达到本轮 GitHub 账号切换次数上限',
  },
  {
    name: 'terms dialog failure',
    loginMethod: 'form',
    stage: 'login',
    message: '条款更新通知尚未完成：点击「同意並繼續」后条款弹窗仍未消失，已停止当前账号登录',
  },
  {
    name: 'obscured login failure',
    loginMethod: 'form',
    stage: 'login',
    message: '登录入口被弹窗遮挡：账密表单入口仍被 div.grid.grid-cols-1 遮挡，已停止当前账号登录',
  },
]) {
  test(`check-in: a reported ${scenario.name} releases its proxy and starts the next queued account`, async () => {
    const fixture = await manualWaitingFixture(['bob']);
    Object.assign(fixture.session['task:1'], {
      unattended: true,
      effectiveLoginMethod: scenario.loginMethod,
      stage: scenario.stage,
    });
    const result = await fixture.services.checkinService.handleMessage(
      {
        type: 'TASK_RESULT',
        runId: 'manual-run',
        result: {
          accountId: 'alice',
          ok: false,
          message: scenario.message,
          steps: [scenario.message],
        },
      },
      fixture.sender,
    );
    assert.equal(result.ok, true, result.error);
    await new Promise(setImmediate);
    assert.equal(fixture.session['task:1'], undefined);
    assert.equal(fixture.session.proxyHolderTabId, undefined);
    assert.equal(fixture.session.checkinQueue.active.accountId, 'bob');
    assert.deepEqual(plain(fixture.session.checkinQueue.pendingAccountIds), []);
    assert.equal(fixture.local.results.alice.ok, false);
    assert.equal(fixture.local.results.alice.message, scenario.message);
    assert.deepEqual(plain(fixture.local.results.alice.steps), [scenario.message]);
  });
}

test('manual wait: an identity conflict uses ordinary handoff and releases the active queue and proxy', async () => {
  const fixture = await manualWaitingFixture();
  assert.equal(
    (await fixture.services.checkinService.handleMessage(fixture.message, fixture.sender)).ok,
    true,
  );
  const response = await fixture.services.checkinService.handleMessage(
    { type: 'NEEDS_USER', runId: 'manual-run', message: '当前登录了其他账号', steps: [] },
    fixture.sender,
  );
  assert.equal(response.ok, true, response.error);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.session.checkinQueue.active, undefined);
  assert.equal(
    (await fixture.services.checkinService.handleMessage(fixture.message, fixture.sender)).ok,
    false,
  );
  const resume = await fixture.services.checkinService.handleMessage(
    { type: 'SET_STAGE', runId: 'manual-run', stage: 'checkin', steps: [] },
    fixture.sender,
  );
  assert.equal(resume.ok, false);
});

test('manual wait: expiry blocks identity writes and backend cleanup ends the old task before releasing its lease', async () => {
  const fixture = await manualWaitingFixture();
  assert.equal(
    (await fixture.services.checkinService.handleMessage(fixture.message, fixture.sender)).ok,
    true,
  );
  fixture.session['task:1'].manualLoginWaitUntil = Date.now() - 1;
  const save = await fixture.services.accountService.handleMessage(
    {
      type: 'SAVE_IDENTITY',
      runId: 'manual-run',
      identity: { userId: '101', email: 'alice@example.test', source: 'api' },
    },
    fixture.sender,
  );
  assert.equal(save.ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  const stage = await fixture.services.checkinService.handleMessage(
    { type: 'SET_STAGE', runId: 'manual-run', stage: 'checkin', steps: [] },
    fixture.sender,
  );
  assert.equal(stage.ok, false);
  await fixture.services.expireStalledTasks();
  assert.equal(fixture.session['task:1'], undefined);
  assert.equal(fixture.session.checkinQueue.active, undefined);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.tabs.has(1), true);
  const oldPage = await fixture.services.checkinService.handleMessage(
    { type: 'GET_TASK' },
    fixture.sender,
  );
  assert.equal(oldPage.task, null);
});

test('accounts: manual login binds only an exact API username or full email and retains a fixed user ID', async () => {
  const fixture = formIdentityFixture();
  fixture.local.accounts[0].username = 'alice@example.test';
  delete fixture.local.accounts[0].password;
  Object.assign(fixture.session['task:1'], {
    username: 'alice@example.test',
    password: undefined,
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'auto',
    stage: 'verify-manual',
  });
  const resolved = await fixture.services.checkinService.handleMessage(
    {
      type: 'RESOLVE_LOGIN_METHOD',
      runId: 'run-alice',
      method: 'manual',
      loginEntry: {
        key: 'manual:email-code',
        method: 'manual',
        provider: 'email-code',
        label: '邮箱验证码',
      },
    },
    fixture.sender,
  );
  assert.equal(resolved.ok, true, resolved.error);
  assert.equal((await fixture.submit()).ok, false);
  for (const identity of [
    {
      userId: '101',
      username: 'alice@example.test',
      source: 'visible',
      verifiedByManagedLogin: true,
    },
    { userId: '101', displayName: 'alice@example.test', source: 'api' },
    { userId: '101', username: 'alice', source: 'api' },
    { userId: '101', username: 'alice', source: 'api', verifiedByCurrentSession: true },
    { userId: '101', email: 'someone@example.test', source: 'api' },
    { email: 'ali***@example.test', source: 'api' },
    { userId: '102', email: 'alice@example.test', source: 'api' },
  ]) {
    assert.equal((await fixture.save(identity)).ok, false);
    assert.equal(fixture.local.accounts[0].identity, undefined);
  }
  assert.equal(
    (await fixture.save({ userId: '101', email: 'alice@example.test', source: 'api' })).ok,
    true,
  );
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
  assert.equal(
    (await fixture.save({ userId: '103', email: 'alice@example.test', source: 'api' })).ok,
    false,
  );
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
  fixture.local.accounts[0].username = 'renamed@example.test';
  assert.equal((await fixture.save({ userId: '101', source: 'api' })).ok, false);
  fixture.local.accounts[0].username = 'alice@example.test';
  fixture.local.accounts[0].loginMethod = 'oauth';
  assert.equal((await fixture.save({ userId: '101', source: 'api' })).ok, false);
});

test('accounts: first form binding refuses a new ID with another login email', async () => {
  const fixture = formIdentityFixture();
  const login = 'alice@example.test';
  fixture.local.accounts[0].username = login;
  fixture.session['task:1'].username = login;
  assert.equal((await fixture.submit()).ok, true);
  const identity = { userId: '101', source: 'api', verifiedByManagedLogin: true };
  for (const field of ['email', 'username']) {
    const result = await fixture.save({ ...identity, [field]: 'other@example.test' });
    assert.equal(result.ok, false);
    assert.equal(fixture.local.accounts[0].identity, undefined);
  }
  assert.equal((await fixture.save({ ...identity, email: login })).ok, true);
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
});

test('accounts: name-only form identity requires this account submission and keeps its saved name', async () => {
  const fixture = formIdentityFixture();
  const identity = { username: 'alice', source: 'api', verifiedByManagedLogin: true };
  assert.equal((await fixture.save(identity)).ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  assert.equal((await fixture.submit()).ok, true);
  assert.equal((await fixture.save(identity)).ok, true);
  assert.equal(fixture.local.accounts[0].identity.userId, undefined);
  assert.equal(fixture.local.accounts[0].identity.username, 'alice');
  fixture.session['task:1'].formCredentialsSubmitted = false;
  assert.equal((await fixture.save({ username: 'alice', source: 'api' })).ok, true);
  assert.equal((await fixture.save({ username: 'someone', source: 'api' })).ok, false);
  assert.equal(fixture.local.accounts[0].identity.username, 'alice');
});

test('accounts: manual login can bind the exact API name of a site without user IDs', async () => {
  const fixture = formIdentityFixture();
  fixture.local.accounts[0].username = 'alice@example.test';
  delete fixture.local.accounts[0].password;
  Object.assign(fixture.session['task:1'], {
    username: 'alice@example.test',
    password: undefined,
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'manual',
    stage: 'verify-manual',
  });
  assert.equal((await fixture.save({ email: 'alice@example.test', source: 'api' })).ok, true);
  assert.equal(fixture.local.accounts[0].identity.userId, undefined);
  assert.equal(fixture.local.accounts[0].identity.email, 'alice@example.test');
  assert.equal((await fixture.save({ email: 'someone@example.test', source: 'api' })).ok, false);
});

test('accounts: name-only identity cannot take another saved account binding', async () => {
  const fixture = formIdentityFixture();
  fixture.local.accounts[1].identity = { username: 'alice', source: 'api' };
  const before = structuredClone(fixture.local.accounts);
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(
    (await fixture.save({ username: 'alice', source: 'api', verifiedByManagedLogin: true })).ok,
    false,
  );
  assert.deepEqual(fixture.local.accounts, before);
});

test('accounts: first Token binding requires unchanged credentials belonging to this account', async () => {
  const fixture = formIdentityFixture();
  fixture.local.accounts[0].apiToken = 'alice-token';
  Object.assign(fixture.session['task:1'], {
    loginMethodPreference: 'token',
    effectiveLoginMethod: 'token',
    apiToken: 'alice-token',
  });
  const identity = { userId: '101', source: 'api', verifiedByManagedLogin: true };
  assert.equal((await fixture.save({ userId: '101', source: 'api' })).ok, false);
  fixture.local.accounts[0].apiToken = 'changed-token';
  assert.equal((await fixture.save(identity)).ok, false);
  fixture.local.accounts[0].apiToken = 'alice-token';
  assert.equal(
    (await fixture.save({ userId: '101', source: 'api', verifiedByCurrentSession: true })).ok,
    false,
  );
  assert.equal(fixture.local.accounts[0].identity, undefined);
  assert.equal((await fixture.save(identity)).ok, true);
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
});

test('accounts: first GitHub site ID binding requires its own unchanged login credentials', async () => {
  const fixture = formIdentityFixture();
  Object.assign(fixture.local.accounts[0], {
    githubUsername: 'alice-github',
    githubPassword: 'github-password',
  });
  Object.assign(fixture.session['task:1'], {
    loginMethodPreference: 'github',
    effectiveLoginMethod: 'github',
    githubUsername: 'alice-github',
    githubPassword: 'github-password',
    githubCredentialsSubmitted: false,
  });
  const identity = {
    userId: '101',
    username: 'github_100',
    source: 'visible',
    verifiedByManagedLogin: true,
  };
  assert.equal((await fixture.save(identity)).ok, false);
  assert.equal((await fixture.save({ ...identity, verifiedByCurrentSession: true })).ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  fixture.session['task:1'].githubCredentialsSubmitted = true;
  fixture.local.accounts[0].githubPassword = 'changed-password';
  assert.equal((await fixture.save(identity)).ok, false);
  fixture.local.accounts[0].githubPassword = 'github-password';
  assert.equal((await fixture.save(identity)).ok, true);
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
  assert.equal(fixture.local.accounts[0].identity.username, 'github_100');
});

test('accounts: preserved name-only bindings cannot be rewritten after changing an account label', async () => {
  const fixture = formIdentityFixture();
  fixture.local.accounts[0].identity = { username: 'original-user', source: 'api' };
  const before = structuredClone(fixture.local.accounts);
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(
    (await fixture.save({ username: 'alice', source: 'api', verifiedByManagedLogin: true })).ok,
    false,
  );
  await assert.rejects(
    () =>
      fixture.services.accountService.saveIdentity(
        'alice',
        { username: 'alice', source: 'api' },
        { preserveBinding: true },
      ),
    /原有绑定|原绑定/,
  );
  assert.deepEqual(fixture.local.accounts, before);
});

test('accounts: saved login entries accept only safe matching metadata and changing methods clears old choices', async () => {
  const fixture = browserFixture({
    sites: [{ id: 'site-a', name: 'A', loginUrl: 'https://shared.test/login' }],
    accounts: [],
  });
  await fixture.services.accountService.add({
    siteId: 'site-a',
    username: 'alice',
    loginMethod: 'oauth',
    loginEntry: {
      key: 'oauth:google',
      method: 'oauth',
      label: 'Google',
      provider: 'google',
      hrefPath: '/oauth/google?token=discarded#private',
      password: 'discarded',
      accountId: 'discarded',
    },
  });
  const account = fixture.local.accounts[0];
  assert.deepEqual(account.loginEntry, {
    key: 'oauth:google',
    method: 'oauth',
    label: 'Google',
    provider: 'google',
    hrefPath: '/oauth/google',
  });
  await fixture.services.accountService.update(account.id, { loginMethod: 'manual' });
  assert.equal(fixture.local.accounts[0].loginEntry, undefined);
  await fixture.services.accountService.update(account.id, {
    loginEntry: {
      key: 'manual:email-code',
      method: 'manual',
      label: '邮箱验证码',
      hrefPath: '//foreign.test/login',
    },
  });
  assert.deepEqual(fixture.local.accounts[0].loginEntry, {
    key: 'manual:email-code',
    method: 'manual',
    label: '邮箱验证码',
  });
  await fixture.services.accountService.update(account.id, {
    loginEntry: { key: 'oauth:google', method: 'oauth', label: 'Google' },
  });
  assert.equal(fixture.local.accounts[0].loginEntry, undefined);
});

test('accounts: first workflow identity binds only after this account submits its own form credentials', async () => {
  const fixture = formIdentityFixture();
  const identity = {
    userId: '101',
    username: 'different-profile-handle',
    source: 'visible',
    verifiedByManagedLogin: true,
  };
  for (const source of ['api', 'visible']) {
    const rejected = await fixture.save({ ...identity, source });
    assert.equal(rejected.ok, false);
    assert.equal(fixture.local.accounts[0].identity, undefined);
  }
  for (const sender of [
    { ...fixture.sender, id: 'another-extension' },
    { ...fixture.sender, frameId: 1 },
    { ...fixture.sender, url: 'https://foreign.test/profile' },
  ]) {
    assert.equal((await fixture.submit(sender)).ok, false);
    assert.equal(fixture.session['task:1'].formCredentialsSubmitted, undefined);
  }
  assert.equal((await fixture.submit(fixture.sender, 'stale-run')).ok, false);
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, true);

  for (const sender of [
    { ...fixture.sender, id: 'another-extension' },
    { ...fixture.sender, frameId: 1 },
    { ...fixture.sender, url: 'https://foreign.test/profile' },
  ]) {
    assert.equal((await fixture.save(identity, sender)).ok, false);
  }
  assert.equal((await fixture.save(identity, fixture.sender, 'stale-run')).ok, false);
  assert.equal((await fixture.save({ ...identity, userId: '102' })).ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);

  const saved = await fixture.save(identity);
  assert.equal(saved.ok, true, saved.error);
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
  assert.equal(fixture.local.accounts[0].identity.verifiedByManagedLogin, true);
  assert.equal(fixture.local.accounts[1].identity.userId, '102');
  assert.equal(fixture.local.accounts[2].identity.userId, '101');
  assert.equal(fixture.session['task:1'].accountIdentityUserId, '101');
  assert.equal((await fixture.save({ ...identity, userId: '999' })).ok, false);
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
});

test('accounts: form identity proof survives verification but resets on relogin and cookie clearing', async () => {
  const fixture = formIdentityFixture();
  const identity = { userId: '101', source: 'visible', verifiedByManagedLogin: true };
  fixture.local.accounts[0].password = 'changed-password';
  assert.equal((await fixture.submit()).ok, false);
  fixture.local.accounts[0].password = 'alice-password';
  assert.equal((await fixture.submit()).ok, true);
  assert.equal(fixture.session['task:1'].identityConfirmed, false);
  for (const stage of ['verify', 'checkin']) {
    assert.equal(
      (
        await fixture.services.checkinService.handleMessage(
          { type: 'SET_STAGE', runId: 'run-alice', stage, steps: [] },
          fixture.sender,
        )
      ).ok,
      true,
    );
    assert.equal(fixture.session['task:1'].formCredentialsSubmitted, true);
  }
  fixture.local.accounts[0].password = 'changed-after-submit';
  assert.equal((await fixture.save(identity)).ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  fixture.local.accounts[0].password = 'alice-password';

  await fixture.services.checkinService.handleMessage(
    { type: 'SET_STAGE', runId: 'run-alice', stage: 'login', steps: [] },
    fixture.sender,
  );
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, false);
  assert.equal((await fixture.save(identity)).ok, false);
  assert.equal((await fixture.submit()).ok, true);
  fixture.session['task:1'].identityConfirmed = true;
  const cleared = await fixture.services.accountService.handleMessage(
    { type: 'CLEAR_SITE_COOKIES', runId: 'run-alice' },
    fixture.sender,
  );
  assert.equal(cleared.ok, true, cleared.error);
  assert.equal(fixture.session['task:1'].formCredentialsSubmitted, false);
  assert.equal(fixture.session['task:1'].identityConfirmed, false);
  assert.equal((await fixture.save(identity)).ok, false);
});

test('accounts: verified current session allows first auto and form bindings without keeping its proof', async () => {
  for (const loginMethod of ['auto', 'form']) {
    for (const source of ['api', 'visible']) {
      const fixture = formIdentityFixture();
      fixture.session['task:1'].effectiveLoginMethod = loginMethod;
      for (const required of [
        { userId: '101', source: 'api' },
        { username: 'alice', source: 'api' },
        { email: 'alice@example.test', source: 'api' },
      ]) {
        assert.equal((await fixture.save(required)).ok, false);
        assert.equal(fixture.local.accounts[0].identity, undefined);
      }
      const identity = {
        userId: '101',
        username: 'alice',
        source,
        verifiedByCurrentSession: true,
      };
      const saved = await fixture.save(identity);
      assert.equal(saved.ok, true, saved.error);
      const savedIdentity = fixture.local.accounts[0].identity;
      assert.equal(savedIdentity.userId, '101');
      assert.equal(savedIdentity.username, 'alice');
      assert.equal(savedIdentity.source, source);
      assert.equal(Object.hasOwn(savedIdentity, 'verifiedByCurrentSession'), false);
      assert.equal(Object.hasOwn(savedIdentity, 'verifiedByManagedLogin'), false);
    }
  }
});

test('accounts: current session proof cannot bypass identity conflicts or existing bindings', async () => {
  const fixture = formIdentityFixture();
  const before = structuredClone(fixture.local.accounts);
  for (const identity of [
    { userId: '101', username: 'someone', source: 'api', verifiedByCurrentSession: true },
    { userId: '101', email: 'someone@example.test', source: 'api', verifiedByCurrentSession: true },
    { userId: '102', username: 'bob', source: 'api', verifiedByCurrentSession: true },
    { userId: '101', username: 'alice', source: 'visible', verifiedByCurrentSession: 'true' },
  ]) {
    assert.equal((await fixture.save(identity)).ok, false);
    assert.deepEqual(fixture.local.accounts, before);
  }
  fixture.local.accounts[0].identity = { userId: '101', source: 'api' };
  const bound = structuredClone(fixture.local.accounts);
  assert.equal(
    (
      await fixture.save({
        userId: '999',
        username: 'alice',
        source: 'api',
        verifiedByCurrentSession: true,
      })
    ).ok,
    false,
  );
  assert.deepEqual(fixture.local.accounts, bound);
});

test('learning: a native form submission keeps its login marker through storage and rule generation', () => {
  const learning = browserFixture().services,
    username = {
      type: 'fill',
      selector: '#username',
      label: '',
      path: '/login',
      fieldRole: 'username',
      hasValue: true,
      at: 1,
    },
    password = {
      type: 'fill',
      selector: '#password',
      label: '',
      path: '/login',
      fieldRole: 'password',
      hasValue: true,
      at: 2,
    },
    submitted = learning.normalizeLearningEvent({ ...password, loginAction: 'submit', at: 3 }),
    events = [username, password, submitted];
  assert.equal(submitted.loginAction, 'submit');
  assert.equal(submitted.key, undefined);
  assert.equal(learning.summarizeLearning(events, 'login').login, true);
  assert.equal(learning.latestLearningLogin(events).at, 3);
  const rule = learning.buildLearnedLogin({ loginUrl: 'https://site.test/login' }, events);
  assert.equal(rule.loginMethod, 'form');
  assert.deepEqual(plain(rule.selectors), { username: '#username', password: '#password' });
});

test('accounts: learned-route navigation preserves only this task identity confirmation until a new login', async () => {
  const fixture = formIdentityFixture();
  const task = fixture.session['task:1'];
  const tasks = fixture.services.bgCheckinState.V;
  await tasks.confirmIdentity(1, task.runId);
  for (const stage of ['checkin', 'checkin-reward', 'checkin-result']) {
    await tasks.updateStage(1, task.runId, stage, ['本轮资料页已核验']);
    const restored = await tasks.get(1);
    assert.equal(restored.runId, task.runId);
    assert.equal(restored.identityConfirmed, true);
    assert.equal(restored.stage, stage);
  }
  assert.equal(await tasks.confirmIdentity(1, 'another-run'), null);
  for (const stage of ['login', 'relogin', 'github-logout']) {
    await tasks.confirmIdentity(1, task.runId);
    await tasks.updateStage(1, task.runId, stage, []);
    assert.equal((await tasks.get(1)).identityConfirmed, false);
  }
});

for (const method of ['form', 'github']) {
  test(`accounts: ${method} submission and cookie clearing both invalidate the previous identity confirmation`, async () => {
    const fixture = formIdentityFixture(),
      task = fixture.session['task:1'];
    task.effectiveLoginMethod = method;
    task.identityConfirmed = true;
    const setter =
      method === 'form' ? 'setFormCredentialsSubmitted' : 'setGithubCredentialsSubmitted';
    await fixture.services.bgCheckinState.V[setter](1, task.runId, true);
    assert.equal(fixture.session['task:1'].identityConfirmed, false);
    fixture.session['task:1'].identityConfirmed = true;
    const cleared = await fixture.services.accountService.handleMessage(
      { type: 'CLEAR_SITE_COOKIES', runId: task.runId },
      fixture.sender,
    );
    assert.equal(cleared.ok, true, cleared.error);
    assert.equal(fixture.session['task:1'].identityConfirmed, false);
  });
}

test('learning: ending on a page without a button requires explicit login-as-checkin selection', async () => {
  const oldCheckin = {
    method: 'button',
    url: '/old-profile',
    buttonSelector: '#old-claim',
    alreadySelector: '#old-already',
    successText: ['旧签到成功'],
    alreadyText: ['旧今日已签到'],
    entry: {
      readySelector: '#old-ready',
      steps: [{ type: 'click', selector: '#old-entry' }],
    },
    apiUrl: '/api/old/checkin',
    learnedLoginAsCheckin: true,
    learnedLoginAsCheckinSource: 'legacy',
    workflow: {
      route: ['/old-profile'],
      identityPath: '/old-profile',
      steps: [{ type: 'click', selector: '#old-checkin' }],
    },
    workflowReplayDisabled: true,
  };
  const site = {
    id: 'site-a',
    name: 'A',
    loginUrl: 'https://a.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: oldCheckin,
  };
  const fixture = browserFixture(
    {
      sites: [site],
      accounts: [{ id: 'alice', siteId: site.id, username: 'alice', password: 'alice-password' }],
    },
    { checkinControlSeen: false },
  );
  fixture.tabUrls.set(1, 'https://a.test/profile');
  const loginEvents = [
    {
      type: 'fill',
      selector: '#username',
      fieldRole: 'username',
      hasValue: true,
      path: '/login',
      at: 1,
    },
    {
      type: 'fill',
      selector: '#password',
      fieldRole: 'password',
      hasValue: true,
      path: '/login',
      at: 2,
    },
    {
      type: 'click',
      selector: '#login',
      label: '登录',
      loginAction: 'submit',
      path: '/login',
      at: 3,
    },
    { type: 'navigation', path: '/profile', at: 4 },
    { type: 'login-state', status: 'authenticated', path: '/profile', at: 5 },
    {
      type: 'click',
      selector: '#profile-menu',
      label: '账号菜单',
      path: '/profile',
      at: 6,
    },
  ];
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-alice',
    siteId: site.id,
    accountId: 'alice',
    kind: 'both',
    createdAt: Date.now(),
    events: loginEvents,
  };
  const checkinBefore = plain(fixture.local.sites[0].checkin);
  assert.deepEqual(checkinBefore, oldCheckin);
  const unfinished = await fixture.services.learningService.toggle('alice', 'both');
  assert.equal(unfinished.ok, false);
  assert.match(unfinished.error, /没有录到签到动作/);
  assert.deepEqual(plain(fixture.local.sites[0].checkin), checkinBefore);
  assert.ok(fixture.session['learn:1']);

  await fixture.services.siteService.update(site.id, {
    checkin: {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
    },
  });
  const testedIdentity = await fixture.services.learningService.recordIdentity(
    {
      profilePageTested: true,
      path: '/profile',
      stable: true,
      identity: { userId: 'member-alice', source: 'visible' },
      identitySource: { pagePath: '/profile', pageFields: { userId: '#current-user' } },
    },
    { tab: { id: 1 }, frameId: 0, url: 'https://a.test/profile' },
    'learn-alice',
  );
  assert.equal(testedIdentity.ok, true, testedIdentity.error);
  fixture.session['learn:1'].events.push(
    { type: 'navigation', path: '/settings', at: 7 },
    { type: 'click', selector: '#account-menu', label: '账号菜单', path: '/settings', at: 8 },
  );
  const configured = await fixture.services.learningService.toggle('alice', 'both');
  assert.equal(configured.ok, true, configured.error);
  assert.deepEqual(plain(fixture.local.sites[0].checkin), {
    method: 'none',
    learnedLoginAsCheckin: true,
    learnedLoginAsCheckinSource: 'explicit',
    workflow: { steps: [], route: ['/profile'], identityPath: '/profile' },
  });
  assert.equal(fixture.local.accounts[0].identity.userId, 'member-alice');
  assert.equal(fixture.local.accounts[0].identity.source, 'visible');
  assert.equal(fixture.local.accounts[0].identity.verifiedByLearning, true);
});

test('learning: a public profile does not count as a completed login for login-as-checkin', () => {
  const learning = browserFixture().services,
    publicProfile = learning.summarizeLearning(
      [{ type: 'navigation', path: '/profile', at: 1 }],
      'both',
    ),
    completedLogin = learning.summarizeLearning(
      [
        { type: 'fill', fieldRole: 'username', hasValue: true, path: '/login', at: 1 },
        { type: 'fill', fieldRole: 'password', hasValue: true, path: '/login', at: 2 },
        { type: 'click', loginAction: 'submit', path: '/login', at: 3 },
        { type: 'navigation', path: '/profile', at: 4 },
        { type: 'login-state', status: 'authenticated', path: '/profile', at: 5 },
      ],
      'both',
    );
  assert.equal(publicProfile.signedIn, false);
  assert.equal(publicProfile.stage, 'login');
  assert.equal(publicProfile.loginAsCheckinAvailable, false);
  assert.equal(completedLogin.loginAsCheckinAvailable, true);
});

test('learning: notice does not direct the user to a removed login-as-checkin button', async () => {
  const { bgLearningState: learningState } = browserFixture().services;
  assert.match(learningState.Op, /签到类型/);
  assert.match(learningState.Op, /重新学习/);
  assert.doesNotMatch(learningState.Op, /在账号行点「登录即签到」|「登录即签到（没有签到按钮）」/);
  const { bgLearningState: state } = browserFixture({
    sites: [
      {
        id: 'site-a',
        loginUrl: 'https://a.test/login',
        checkin: { method: 'button' },
      },
    ],
    accounts: [{ id: 'alice', siteId: 'site-a', username: 'alice' }],
  }).services;
  assert.match(state.Op, /签到类型/);
  assert.doesNotMatch(state.Op, /在账号行点「登录即签到」/);
});

test('learning: a Baibei-style gift outcome survives event normalization and saves a scoped replay', async () => {
  const site = {
    id: 'lottery-site',
    name: 'Lottery',
    loginUrl: 'https://lottery.test/login',
    loginMethod: 'form',
    selectors: {},
    checkin: { method: 'auto' },
  };
  const fixture = browserFixture({
    sites: [site],
    accounts: [
      {
        id: 'draw-user',
        siteId: site.id,
        username: 'draw-user',
        password: 'draw-password',
        identity: { userId: '42', source: 'visible' },
      },
    ],
  });
  const runId = 'learn-lottery';
  fixture.tabUrls.set(1, 'https://lottery.test/lottery');
  fixture.session['learn:1'] = {
    tabId: 1,
    runId,
    siteId: site.id,
    accountId: 'draw-user',
    kind: 'checkin',
    createdAt: Date.now(),
    events: [],
  };
  const sender = {
    id: 'test-extension',
    frameId: 0,
    tab: { id: 1, url: 'https://lottery.test/lottery' },
    url: 'https://lottery.test/lottery',
  };
  const action = {
    type: 'click',
    selector: '.gift',
    label: '',
    path: '/lottery',
    checkinAction: 'lottery',
    fingerprint: { tag: 'div', role: 'button' },
    at: 1000,
  };
  for (const event of [
    { type: 'login-state', status: 'authenticated', path: '/lottery', at: 900 },
    action,
    {
      ...action,
      afterText: ['Thanks for playing'],
      evidence: { kind: 'success', words: ['Thanks for playing'], selector: '.result-pop' },
    },
    {
      type: 'click',
      selector: '#dismiss-result',
      label: '知道了',
      path: '/lottery',
      at: 2000,
    },
  ]) {
    const recorded = await fixture.services.learningService.recordEvent(event, sender, runId);
    assert.equal(recorded.ok, true, recorded.error);
  }
  const recordedAction = fixture.session['learn:1'].events.find(
    (event) => event.selector === '.gift' && event.evidence,
  );
  assert.equal(recordedAction.checkinAction, 'lottery');
  assert.equal(recordedAction.evidence.selector, '.result-pop');
  const saved = await fixture.services.learningService.toggle('draw-user', 'checkin');
  assert.equal(saved.ok, true, saved.error);
  assert.ok(saved.feature.learning.savedKinds.includes('checkin'));
  const checkin = fixture.local.sites.find((item) => item.id === site.id).checkin;
  assert.equal(checkin.method, 'workflow');
  assert.ok(checkin.workflow.route.includes('/lottery'));
  const serialized = JSON.stringify(checkin.workflow);
  assert.ok(serialized.includes('"selector":".gift"'));
  assert.ok(serialized.includes('.result-pop >> text=Thanks for playing'));
  assert.ok(serialized.includes('.result-pop >> text=You won'));
  assert.equal(serialized.includes('#dismiss-result'), false);
  assert.equal(fixture.local.accounts[0].identity.userId, '42');
  assert.equal(fixture.session['learn:1'], undefined);
});

test('learning: entering the lottery page without drawing cannot replace the saved check-in method', async () => {
  const oldCheckin = {
    method: 'button',
    url: '/dashboard',
    buttonSelector: '#old-claim',
    alreadySelector: '#old-already',
    successText: ['旧签到成功'],
    alreadyText: ['旧今日已签到'],
    entry: {
      readySelector: '#old-ready',
      steps: [{ type: 'click', selector: '#old-entry' }],
    },
    apiUrl: '/api/old/checkin',
    learnedLoginAsCheckin: true,
    learnedLoginAsCheckinSource: 'legacy',
    workflow: {
      route: ['/old-checkin'],
      identityPath: '/old-checkin',
      steps: [{ type: 'click', selector: '#old-checkin' }],
    },
    workflowReplayDisabled: true,
  };
  const site = {
    id: 'lottery-site',
    name: 'Lottery',
    loginUrl: 'https://lottery.test/login',
    loginMethod: 'form',
    selectors: {},
    checkin: oldCheckin,
  };
  const fixture = browserFixture({
    sites: [site],
    accounts: [{ id: 'draw-user', siteId: site.id, username: 'draw-user', password: 'password' }],
  });
  const checkinBefore = plain(fixture.local.sites[0].checkin);
  assert.deepEqual(checkinBefore, oldCheckin);
  fixture.tabUrls.set(1, 'https://lottery.test/lottery');
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-entry-only',
    siteId: site.id,
    accountId: 'draw-user',
    kind: 'checkin',
    createdAt: Date.now(),
    events: [
      {
        type: 'click',
        selector: '#lottery-navigation',
        label: '抽奖',
        href: 'https://lottery.test/lottery',
        path: '/dashboard',
        at: 1000,
      },
      { type: 'navigation', path: '/lottery', at: 1001 },
    ],
  };
  const result = await fixture.services.learningService.toggle('draw-user', 'checkin');
  assert.equal(result.ok, false);
  assert.match(result.error, /只打开了抽奖页面/);
  assert.match(result.error, /点击礼盒或抽奖按钮/);
  assert.deepEqual(plain(fixture.local.sites[0].checkin), checkinBefore);
  assert.ok(fixture.session['learn:1']);
});

test('learning: quantity draw submits survive the login filter and only the last draw supplies replay proof', () => {
  const fixture = browserFixture();
  const learning = fixture.services;
  for (const label of ['抽 1 次', '三连抽', 'Draw once']) {
    const event = learning.normalizeLearningEvent({
      type: 'click',
      selector: '#draw',
      label,
      path: '/lottery',
      loginAction: 'submit',
      at: 1000,
    });
    assert.equal(event.checkinAction, 'lottery');
    assert.equal(learning.checkinEvidence(event), 'action');
    assert.equal(learning.mergeLearningEvents([event]).length, 1);
  }
  const site = { loginUrl: 'https://lottery.test/login' };
  const artifact = learning.buildLearnedWorkflow(site, [
    {
      type: 'click',
      selector: '#first-draw',
      label: '抽 1 次',
      path: '/lottery',
      evidence: { kind: 'success', words: ['Thanks for playing'], selector: '#first-result' },
      at: 1000,
    },
    {
      type: 'click',
      selector: '#last-draw',
      label: '抽 1 次',
      path: '/lottery',
      evidence: { kind: 'success', words: ['You won'], selector: '#last-result' },
      at: 2000,
    },
    {
      type: 'click',
      selector: '#dismiss-result',
      label: '知道了',
      path: '/lottery',
      at: 2100,
    },
  ]);
  const serialized = JSON.stringify(artifact.workflow);
  assert.ok(serialized.includes('#last-result >> text=You won'));
  assert.equal(serialized.includes('#first-result >> text='), false);
  assert.equal(serialized.includes('#dismiss-result'), false);
});

test('background check-in distinguishes current receipts from unrelated API messages', () => {
  const { parseDirectResponse, getSiteResultWords } = browserFixture().services;
  const words = getSiteResultWords({ checkin: { method: 'api' } });
  for (const [status, body, expected] of [
    [200, '今日已消耗 1 美元', 'unreadable'],
    [200, '套餐已生效', 'unreadable'],
    [200, '昨日已签到', 'unreadable'],
    [200, '今日已签到', 'claims-already'],
    [200, { data: { msg: '昨日签到成功' } }, 'unreadable'],
    [200, { success: false, message: '昨日已签到' }, 'claims-failure'],
    [400, { success: false, message: '今日已签到' }, 'claims-already'],
    [200, { success: true }, 'claims-success'],
    [200, { data: { already: true } }, 'claims-already'],
    [200, { code: 0, message: '签到成功' }, 'claims-success'],
    [200, '<html><body>签到成功</body></html>', 'unsupported'],
    [401, { message: '今日已签到' }, 'auth-expired'],
  ]) {
    const response = typeof body === 'string' ? body : JSON.stringify(body);
    assert.equal(
      parseDirectResponse(status, 'application/json', response, words).verdict,
      expected,
      response,
    );
  }
  const custom = getSiteResultWords({
    checkin: { successText: ['兑换已生效'], alreadyText: ['礼金已发'] },
  });
  assert.equal(
    parseDirectResponse(200, 'text/plain', '兑换已生效', custom).verdict,
    'claims-success',
  );
  assert.equal(
    parseDirectResponse(200, 'text/plain', '礼金已发', custom).verdict,
    'claims-already',
  );
});

test('learning: a normal checkin replay requires recorded success or already evidence', () => {
  const fixture = browserFixture();
  const { buildLearnedWorkflow } = fixture.services;
  const event = (evidence) => ({
    type: 'click',
    selector: '#checkin',
    label: '立即签到',
    path: '/profile',
    ...(evidence ? { evidence } : {}),
    at: 1000,
  });
  const site = { loginUrl: 'https://checkin.test/login' };

  const withoutEvidence = buildLearnedWorkflow(site, [event()]).workflow.steps;
  const requiredSuccess = withoutEvidence.at(-1);
  assert.equal(requiredSuccess.type, 'assert');
  assert.equal(requiredSuccess.result, 'success');
  assert.ok(requiredSuccess.text.includes('签到成功'));
  assert.equal(
    requiredSuccess.text.some((word) => /今日已|已签到|已生效|抽奖/.test(word)),
    false,
  );

  const withSuccess = buildLearnedWorkflow(site, [
    event({ kind: 'success', words: ['本次签到成功'] }),
  ]).workflow.steps;
  assert.deepEqual(withSuccess.at(-1).text, ['本次签到成功']);
  assert.equal(
    withSuccess.some((step) => step.result === 'already'),
    false,
  );

  const withAlready = buildLearnedWorkflow(site, [
    event({ kind: 'already', words: ['今天已签到'] }),
  ]).workflow.steps;
  const alreadyBranch = withAlready.find(
    (step) => step.type === 'if' && step.else?.some((branch) => branch.result === 'already'),
  );
  assert.deepEqual(alreadyBranch.else[0].text, ['今天已签到']);
});

test('checkin: a learned site adapter user ID never becomes a new account identity', async () => {
  const fixture = browserFixture({
    sites: [
      {
        id: 'site-a',
        name: 'A',
        loginUrl: 'https://a.test/login',
        loginMethod: 'form',
        selectors: { username: '#username', password: '#password', submit: '#login' },
        adapter: { userId: 'teacher-id' },
        checkin: {
          method: 'workflow',
          workflow: {
            route: ['/profile'],
            identityPath: '/profile',
            steps: [{ type: 'click', selector: '#claim' }],
          },
        },
      },
    ],
    accounts: [{ id: 'new-account', siteId: 'site-a', username: 'new', password: 'password' }],
  });
  const started = await fixture.services.launchCheckin('new-account', async () => {});
  assert.equal(started.ok, true, started.error);
  const task = await fixture.services.bgCheckinState.V.get(started.tabId);
  assert.equal(task.accountIdentityUserId, undefined);
  assert.equal(task.site.adapter.userId, undefined);
  assert.equal(fixture.local.accounts[0].identity, undefined);
});

function identityLearningFixture({ identity, username = 'alice' } = {}) {
  const fixture = browserFixture({
    sites: [
      {
        id: 'identity-site',
        name: 'Identity site',
        loginUrl: 'https://identity.test/login',
        loginMethod: 'form',
        selectors: { username: '#username', password: '#password', submit: '#login' },
        checkin: { method: 'none' },
      },
    ],
    accounts: [
      {
        id: 'alice',
        siteId: 'identity-site',
        username,
        password: 'alice-password',
        label: 'My account label',
        ...(identity ? { identity } : {}),
      },
      { id: 'bob', siteId: 'identity-site', username: 'bob', password: 'bob-password' },
    ],
  });
  fixture.tabUrls.set(1, 'https://identity.test/member/preferences');
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-identity',
    siteId: 'identity-site',
    accountId: 'alice',
    kind: 'login',
    createdAt: Date.now(),
    events: [
      {
        type: 'fill',
        selector: '#username',
        fieldRole: 'username',
        hasValue: true,
        path: '/login',
        at: 1,
      },
      {
        type: 'fill',
        selector: '#password',
        fieldRole: 'password',
        hasValue: true,
        path: '/login',
        at: 2,
      },
      {
        type: 'click',
        selector: '#login',
        label: '登录',
        loginAction: 'submit',
        path: '/login',
        at: 3,
      },
      { type: 'navigation', path: '/member/preferences', at: 4 },
    ],
  };
  fixture.sender = { tab: { id: 1 }, frameId: 0, url: 'https://identity.test/member/preferences' };
  fixture.recordIdentity = (observation) =>
    fixture.services.learningService.recordIdentity(observation, fixture.sender, 'learn-identity');
  return fixture;
}

test('learning: a stable account can be saved after the login form disappears at the same URL', async () => {
  const fixture = identityLearningFixture();
  const session = fixture.session['learn:1'];
  session.kind = 'both';
  session.events.pop();
  for (const event of session.events) event.path = '/account';
  fixture.sender.url = 'https://identity.test/account';
  fixture.tabUrls.set(1, fixture.sender.url);
  const service = fixture.services.learningService;
  const observe = (status, at) =>
    service.recordEvent(
      { type: 'login-state', status, path: '/account', at },
      fixture.sender,
      session.runId,
    );
  const currentStep = async () => (await service.getState()).feature.learningSessions[0].guide.step;
  const observation = {
    path: '/account',
    identity: { userId: 'member-alice', source: 'visible' },
    identitySource: { pagePath: '/account', pageFields: { userId: '#current-member' } },
  };
  await observe('pending', 4);
  assert.equal(await currentStep(), 1);
  assert.equal((await fixture.recordIdentity({ ...observation, stable: false })).ignored, true);
  assert.equal(fixture.session['learn:1'].learnedIdentities, undefined);
  await observe('authenticated', 5);
  assert.equal(await currentStep(), 2);
  const result = await fixture.recordIdentity({ ...observation, stable: true });
  assert.equal(result.ok, true, result.error);
  const recorded = fixture.session['learn:1'];
  assert.equal(recorded.learnedIdentities['/account'].identity.userId, 'member-alice');
  assert.equal(recorded.learnedIdentities['/account'].loginAt, 3);
  assert.equal(
    fixture.services
      .mergeLearningEvents(recorded.events)
      .some((step) => step.kind === 'login-state'),
    false,
  );
  await observe('failed', 6);
  assert.equal(await currentStep(), 1);
});

test('learning: a tested profile and the actual check-in click pin the shared pages across hash routes', async () => {
  const fixture = identityLearningFixture();
  const session = fixture.session['learn:1'];
  const service = fixture.services.learningService;
  fixture.local.sites[0].checkin = { method: 'auto' };
  session.kind = 'both';
  const profile = '/hub#/about-me';
  const menu = '/hub#/menu';
  const checkin = '/hub#/punch';
  const receipt = '/hub#/receipt';
  async function record(event) {
    fixture.sender.url = `https://identity.test${event.path}`;
    fixture.tabUrls.set(1, fixture.sender.url);
    const result = await service.recordEvent(event, fixture.sender, session.runId);
    assert.equal(result.ok, true, result.error);
    return result;
  }
  await record({
    type: 'login-state',
    status: 'authenticated',
    path: '/member/preferences',
    at: 5,
  });
  await record({ type: 'navigation', path: profile, at: 6 });
  const tested = await fixture.recordIdentity({
    profilePageTested: true,
    path: profile,
    stable: true,
    identity: { userId: 'member-alice', source: 'api' },
    identitySource: { endpoint: '/backend/whoami', responseFields: { userId: 'user.id' } },
  });
  assert.equal(tested.ok, true, tested.error);
  assert.equal(tested.recordedProfilePath, profile);
  assert.equal(tested.recordedCheckinPath, undefined);
  await record({ type: 'navigation', path: menu, at: 7 });
  const automatic = await fixture.recordIdentity({
    path: menu,
    stable: true,
    identity: { userId: 'member-alice', source: 'visible' },
    identitySource: { pagePath: menu, pageFields: { userId: '#menu-user' } },
  });
  assert.equal(automatic.ok, true, automatic.error);
  assert.equal(fixture.session['learn:1'].identitySourcePath, profile);
  await record({ type: 'click', selector: '#open-rewards', label: '福利中心', path: menu, at: 8 });
  await record({ type: 'navigation', path: checkin, at: 9 });
  await record({ type: 'scroll', path: checkin, ratio: 0.65, at: 10 });
  await record({
    type: 'click',
    selector: '#daily',
    label: '立即签到',
    path: checkin,
    evidence: { kind: 'success', words: ['签到成功'] },
    at: 11,
  });
  await record({ type: 'navigation', path: receipt, at: 12 });
  await record({ type: 'click', selector: '#dismiss', label: '知道了', path: receipt, at: 13 });
  const preview = await record({
    type: 'click',
    selector: '#share',
    label: '分享签到成果',
    path: receipt,
    at: 14,
  });
  assert.equal(preview.recordedProfilePath, profile);
  assert.equal(preview.recordedCheckinPath, checkin);
  assert.equal(fixture.session['learn:1'].recordedCheckinPath, checkin);
  const saved = await service.toggle('alice', 'both');
  assert.equal(saved.ok, true, saved.error);
  const site = fixture.local.sites[0];
  assert.equal(site.identitySource.pagePath, profile);
  assert.equal(site.identitySource.endpoint, '/backend/whoami');
  assert.equal(site.identitySource.pageFields, undefined);
  const workflow = site.checkin.workflow;
  assert.deepEqual(workflow.route, [profile, checkin]);
  assert.equal(workflow.identityPath, profile);
  assert.equal(workflow.checkinPath, checkin);
  assert.deepEqual(
    workflow.steps.filter((step) => step.type === 'scroll').map((step) => [step.path, step.ratio]),
    [[checkin, 0.65]],
  );
  assert.equal(workflow.steps.find((step) => step.selector === '#daily').path, checkin);
  assert.doesNotMatch(JSON.stringify(workflow), /#open-rewards|#dismiss|#share|member-alice/);
  const nextLearning = browserFixture(fixture.local);
  const learning = await nextLearning.services.learningService.toggle('bob', 'both');
  assert.equal(learning.ok, true, learning.error);
  const nextSession = nextLearning.session[`learn:${learning.feature.learning.tabId}`];
  assert.deepEqual(plain(nextSession.savedPages), {
    profile: 'https://identity.test' + profile,
    checkin: 'https://identity.test' + checkin,
  });
  const reopened = browserFixture(fixture.local);
  const started = await reopened.services.launchCheckin('bob', async () => {});
  assert.equal(started.ok, true, started.error);
  const task = await reopened.services.bgCheckinState.V.get(started.tabId);
  assert.deepEqual(plain(task.site.checkin.workflow), workflow);
  assert.equal(task.site.identitySource.pagePath, profile);
  assert.equal(task.accountIdentityUserId, undefined);
});

for (const source of ['api', 'visible']) {
  test(`learning: an automatic ${source} reading on the dashboard keeps the saved profile on the route`, async () => {
    const fixture = identityLearningFixture();
    const session = fixture.session['learn:1'];
    const site = fixture.local.sites[0];
    const profile = '/my/saved-profile';
    const dashboard = '/member/preferences';
    const checkin = '/rewards';
    site.identitySource = { pagePath: profile, pageFields: { userId: '#current-id' } };
    site.checkin = { method: 'auto' };
    session.kind = 'both';
    const service = fixture.services.learningService;
    const record = (event) => service.recordEvent(event, fixture.sender, session.runId);
    await record({ type: 'login-state', status: 'authenticated', path: dashboard, at: 5 });
    await fixture.recordIdentity({
      path: dashboard,
      stable: true,
      identity: { userId: 'member-alice', source },
      identitySource:
        source === 'api'
          ? { endpoint: '/api/me', responseFields: { userId: 'user.id' } }
          : { pagePath: dashboard, pageFields: { userId: '#dashboard-id' } },
    });
    fixture.sender.url = `https://identity.test${checkin}`;
    fixture.tabUrls.set(1, fixture.sender.url);
    await record({ type: 'navigation', path: checkin, at: 6 });
    await record({
      type: 'click',
      selector: '#daily',
      label: '立即签到',
      path: checkin,
      evidence: { kind: 'success', words: ['签到成功'] },
      at: 7,
    });
    const saved = await service.toggle('alice', 'both');
    assert.equal(saved.ok, true, saved.error);
    const learned = fixture.local.sites[0];
    assert.equal(learned.identitySource.pagePath, profile);
    assert.equal(learned.identitySource.pageFields.userId, '#current-id');
    assert.equal(learned.checkin.workflow.identityPath, profile);
    assert.deepEqual(learned.checkin.workflow.route, [profile, checkin]);
    assert.equal(fixture.local.accounts[0].identity.userId, 'member-alice');
  });
}

test('learning: the login, tested profile and daily action can all use a single URL', () => {
  const { buildLearnedWorkflow } = browserFixture().services;
  const site = { loginUrl: 'https://identity.test/hub' };
  const events = [
    { type: 'click', selector: '#login', loginAction: 'submit', path: '/hub', at: 1 },
    { type: 'login-state', status: 'authenticated', path: '/hub', at: 2 },
    { type: 'click', selector: '#punch', label: '签到', path: '/hub', at: 3 },
  ];
  const result = buildLearnedWorkflow(site, events, { identityPath: '/hub' });
  assert.deepEqual(plain(result.workflow.route), ['/hub']);
  assert.equal(result.workflow.identityPath, '/hub');
  assert.equal(result.workflow.checkinPath, '/hub');
  assert.deepEqual(
    plain(
      result.workflow.steps.filter((step) => step.type === 'click').map((step) => step.selector),
    ),
    ['#punch'],
  );
});

test('learning: login-as-checkin does not keep a profile identity from an earlier login', async () => {
  const fixture = identityLearningFixture();
  const session = fixture.session['learn:1'];
  session.kind = 'both';
  await fixture.services.learningService.recordEvent(
    { type: 'login-state', status: 'authenticated', path: '/member/preferences', at: 5 },
    fixture.sender,
    session.runId,
  );
  const tested = await fixture.recordIdentity({
    profilePageTested: true,
    path: '/member/preferences',
    stable: true,
    identity: { userId: 'member-alice', source: 'visible' },
    identitySource: { pagePath: '/member/preferences', pageFields: { userId: '#current-user' } },
  });
  assert.equal(tested.ok, true, tested.error);
  await fixture.services.learningService.recordEvent(
    {
      type: 'click',
      selector: '#login',
      label: '登录',
      loginAction: 'submit',
      path: '/login',
      at: 6,
    },
    fixture.sender,
    session.runId,
  );
  await fixture.services.learningService.recordEvent(
    { type: 'login-state', status: 'authenticated', path: '/member/preferences', at: 7 },
    fixture.sender,
    session.runId,
  );

  const result = await fixture.services.learningService.toggle('alice', 'both');

  assert.equal(result.ok, false);
  assert.match(result.error, /上一次登录/);
  assert.equal(fixture.local.sites[0].checkin.method, 'none');
  assert.equal(fixture.local.sites[0].checkin.workflow, undefined);
});

test('learning: a new login excludes the previous check-in and all clicks before confirmation', () => {
  const { buildLearnedWorkflow } = browserFixture().services;
  const site = { loginUrl: 'https://identity.test/login' };
  const events = [
    { type: 'login-state', status: 'authenticated', path: '/daily', at: 1 },
    { type: 'click', selector: '#old-claim', label: '签到', path: '/daily', at: 2 },
    { type: 'click', selector: '#login', loginAction: 'submit', path: '/login', at: 3 },
    { type: 'click', selector: '#too-early', label: '签到', path: '/daily', at: 4 },
  ];
  const options = { identityPath: '/profile' };
  assert.equal(buildLearnedWorkflow(site, events, options), null);
  events.push(
    { type: 'login-state', status: 'authenticated', path: '/profile', at: 5 },
    { type: 'click', selector: '#new-claim', label: '签到', path: '/daily', at: 6 },
  );
  const result = buildLearnedWorkflow(site, events, options);
  assert.deepEqual(
    plain(
      result.workflow.steps.filter((step) => step.type === 'click').map((step) => step.selector),
    ),
    ['#new-claim'],
  );
});

test('learning: reconnecting a page after login keeps the recorded session and steps', async () => {
  const fixture = identityLearningFixture();
  fixture.tabUrls.set(1, 'https://identity.test/login');
  const beforeNavigation = structuredClone(fixture.session['learn:1']);
  fixture.tabUrls.set(1, 'https://identity.test/profile');
  const resumed = await fixture.services.learningService.resumeNavigation(
    1,
    'https://identity.test/profile',
  );
  assert.equal(resumed, true);
  assert.deepEqual(fixture.messages, [
    {
      tabId: 1,
      request: { type: 'LEARN_MODE', learning: beforeNavigation },
      options: { frameId: 0 },
    },
  ]);
  assert.deepEqual(fixture.session['learn:1'], beforeNavigation);
});

test('learning: reconnecting another site or a tab without learning sends no recording request', async () => {
  const fixture = identityLearningFixture();
  const beforeNavigation = structuredClone(fixture.session['learn:1']);
  const foreignPage = await fixture.services.learningService.resumeNavigation(
    1,
    'https://foreign.test/profile',
  );
  const unrecordedTab = await fixture.services.learningService.resumeNavigation(
    2,
    'https://identity.test/profile',
  );
  assert.equal(foreignPage, false);
  assert.equal(unrecordedTab, false);
  assert.equal(fixture.messages.length, 0);
  assert.deepEqual(fixture.session['learn:1'], beforeNavigation);
  assert.equal(fixture.session['learn:2'], undefined);
});

test('learning: navigation queued after ending learning cannot restart the recording', async () => {
  const fixture = identityLearningFixture();
  const canceled = fixture.services.learningService.handleMessage(
    { type: 'CANCEL_LEARNING', accountId: 'alice' },
    { id: 'test-extension', url: 'chrome-extension://test-extension/options.html' },
  );
  const resumed = fixture.services.learningService.resumeNavigation(
    1,
    'https://identity.test/profile',
  );
  const [cancellationResult, navigationResult] = await Promise.all([canceled, resumed]);
  assert.equal(cancellationResult.ok, true, cancellationResult.error);
  assert.equal(navigationResult, false);
  assert.equal(fixture.session['learn:1'], undefined);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].request.type, 'LEARN_MODE');
  assert.equal(fixture.messages[0].request.learning, null);
});

test('learning: a selected field becomes a shared site rule and an independent first account binding', async () => {
  const fixture = identityLearningFixture();
  const source = {
    pagePath: '/member/preferences',
    pageFields: { userId: 'span[data-testid="current-user-id"]' },
    pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
  };
  const recorded = await fixture.recordIdentity({
    path: source.pagePath,
    stable: true,
    selectedFields: ['userId'],
    identitySource: source,
    identity: { userId: 'member-alice', source: 'visible' },
  });
  assert.equal(recorded.ok, true, recorded.error);
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, true, saved.error);
  assert.deepEqual(plain(fixture.local.sites[0].identitySource.pageFields), source.pageFields);
  assert.deepEqual(
    plain(fixture.local.sites[0].identitySource.pageFieldRules),
    source.pageFieldRules,
  );
  assert.doesNotMatch(
    JSON.stringify(fixture.local.sites[0].identitySource),
    /member-alice|alice-password/,
  );
  assert.equal(fixture.local.accounts[0].identity.userId, 'member-alice');
  assert.equal(fixture.local.accounts[1].identity, undefined);
  const started = await fixture.services.launchCheckin('bob', async () => {});
  assert.equal(started.ok, true, started.error);
  const task = await fixture.services.bgCheckinState.V.get(started.tabId);
  assert.deepEqual(plain(task.site.identitySource.pageFields), source.pageFields);
  assert.equal(task.accountIdentityUserId, undefined);
  assert.equal(fixture.local.accounts[1].identity, undefined);
});

test('learning: a demonstrated API source stores its endpoint and JSON path without transferring Alice to Bob', async () => {
  const fixture = identityLearningFixture();
  const observation = {
    path: '/member/preferences',
    stable: true,
    identity: { userId: 'member-alice', username: 'alice', source: 'api' },
    identitySource: {
      endpoint: '/backend/whoami',
      responseFields: { userId: 'result.user.uid', username: 'result.user.login' },
    },
  };
  const unstabilized = await fixture.recordIdentity({ ...observation, stable: false });
  assert.equal(unstabilized.ignored, true);
  assert.equal(fixture.session['learn:1'].learnedIdentities, undefined);
  const automatic = await fixture.recordIdentity(observation);
  assert.equal(automatic.ok, true);
  assert.equal(automatic.recordedProfilePath, undefined);
  const result = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(result.ok, true, result.error);
  assert.equal(fixture.local.sites[0].identitySource.endpoint, '/backend/whoami');
  assert.equal(fixture.local.sites[0].identitySource.responseFields.userId, 'result.user.uid');
  assert.equal(fixture.local.accounts[0].identity.userId, 'member-alice');
  assert.equal(fixture.local.accounts[1].identity, undefined);
  assert.doesNotMatch(
    JSON.stringify(fixture.local.sites[0].identitySource),
    /member-alice|password/,
  );
});

test('learning: API and selected page fields are saved together as a reusable fallback', async () => {
  const fixture = identityLearningFixture();
  await fixture.recordIdentity({
    path: '/member/preferences',
    stable: true,
    selectedFields: ['userId'],
    identity: { userId: 'member-alice', source: 'visible' },
    identitySource: {
      pagePath: '/member/preferences',
      pageFields: { userId: '#profile-id' },
      pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
    },
  });
  await fixture.recordIdentity({
    path: '/member/preferences',
    stable: true,
    identity: { userId: 'member-alice', source: 'api' },
    identitySource: { endpoint: '/api/user/self', responseFields: { userId: 'data.id' } },
  });
  const result = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(result.ok, true, result.error);
  const source = fixture.local.sites[0].identitySource;
  assert.equal(source.endpoint, '/api/user/self');
  assert.equal(source.responseFields.userId, 'data.id');
  assert.equal(source.pagePath, '/member/preferences');
  assert.equal(source.pageFields.userId, '#profile-id');
});

for (const apiFirst of [true, false]) {
  test(`learning: a tested profile keeps the user ID and selected field when the API arrives ${apiFirst ? 'first' : 'last'}`, async () => {
    const fixture = identityLearningFixture({ identity: { userId: 'member-alice' } });
    const path = '/member/preferences';
    const api = {
      path,
      stable: true,
      profilePageTested: true,
      identity: { userId: 'member-alice', username: 'alice', source: 'api' },
      identitySource: {
        endpoint: '/api/me',
        responseFields: { userId: 'user.id', username: 'user.name' },
        pagePath: path,
        pageFields: { username: '#tested-name' },
        pageFieldRules: { username: { kind: 'text', prefix: '登录名：' } },
      },
    };
    const automatic = {
      path,
      stable: true,
      identity: { username: 'alice', email: 'alice@example.test', source: 'visible' },
      identitySource: {
        pagePath: path,
        pageFields: { username: '#automatic-name', email: '#email' },
        pageFieldRules: { username: { kind: 'text' } },
      },
    };
    for (const observation of apiFirst ? [api, automatic] : [automatic, api])
      await fixture.recordIdentity(observation);
    const saved = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(saved.ok, true, saved.error);
    const identity = fixture.local.accounts[0].identity;
    assert.equal(identity.userId, 'member-alice');
    assert.equal(identity.email, 'alice@example.test');
    assert.equal(identity.source, 'api');
    assert.equal(identity.pageCorroborated, undefined);
    const source = fixture.local.sites[0].identitySource;
    assert.equal(source.endpoint, '/api/me');
    assert.equal(source.pageFields.username, '#tested-name');
    assert.equal(source.pageFieldRules.username.prefix, '登录名：');
    assert.equal(source.pageFields.email, '#email');
  });
}

for (const samePage of [true, false]) {
  test(`learning: testing the ${samePage ? 'same' : 'new'} profile via API ${samePage ? 'keeps' : 'removes'} the prior page fields`, async () => {
    const fixture = identityLearningFixture();
    const path = '/member/preferences';
    const saved = {
      pagePath: samePage ? path : '/previous/profile',
      pageFields: { userId: '#current-id' },
      pageFieldRules: { userId: { kind: 'text', prefix: 'ID：' } },
    };
    fixture.local.sites[0].identitySource = saved;
    await fixture.recordIdentity({
      path,
      stable: true,
      profilePageTested: true,
      identity: { userId: 'member-alice', source: 'api' },
      identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
    });
    const result = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(result.ok, true, result.error);
    const source = plain(fixture.local.sites[0].identitySource);
    assert.equal(source.endpoint, '/api/me');
    assert.equal(source.pagePath, path);
    assert.deepEqual(source.pageFields, samePage ? saved.pageFields : undefined);
    assert.deepEqual(source.pageFieldRules, samePage ? saved.pageFieldRules : undefined);
  });
}

test('learning: a matching API from another page supplies the ID without changing the tested profile', async () => {
  const fixture = identityLearningFixture();
  const profile = '/member/preferences';
  await fixture.recordIdentity({
    path: profile,
    stable: true,
    profilePageTested: true,
    identity: { username: 'alice', source: 'visible' },
    identitySource: { pagePath: profile, pageFields: { username: '#my-name' } },
  });
  fixture.sender.url = 'https://identity.test/dashboard';
  await fixture.recordIdentity({
    path: '/dashboard',
    stable: true,
    identity: { userId: 'member-alice', username: 'alice', source: 'api' },
    identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
  });
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, true, saved.error);
  assert.equal(fixture.local.accounts[0].identity.userId, 'member-alice');
  assert.equal(fixture.local.sites[0].identitySource.pagePath, profile);
  assert.equal(fixture.local.sites[0].identitySource.endpoint, '/api/me');
});

test('learning: an API ID and an unrelated page name cannot become a combined account identity', async () => {
  const fixture = identityLearningFixture();
  const path = '/member/preferences';
  await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { userId: 'member-alice', source: 'api' },
    identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
  });
  await fixture.recordIdentity({
    path,
    stable: true,
    identity: { username: 'other-name', source: 'visible' },
    identitySource: { pagePath: path, pageFields: { username: '#display' } },
  });
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, true, saved.error);
  const identity = fixture.local.accounts[0].identity;
  assert.equal(identity.userId, 'member-alice');
  assert.equal(identity.username, undefined);
});

for (const [field, value, source, order] of [
  ['email', 'alice@example.test', 'api', 'before'],
  ['username', 'alice', 'visible', 'after'],
]) {
  test(`learning: a tested ${field} survives an unrelated ${source} ID read ${order} the test`, async () => {
    const path = '/member/preferences';
    const fixture = identityLearningFixture({ identity: { [field]: value } });
    const tested = {
      path,
      stable: true,
      profilePageTested: true,
      identity: { [field]: value, source: 'visible', evidence: 'screenshot' },
      identitySource: { pagePath: path },
    };
    const automatic = {
      path,
      stable: true,
      identity: { userId: 'unverified-id', source },
      identitySource:
        source === 'api'
          ? { endpoint: '/api/me', responseFields: { userId: 'user.id' } }
          : { pagePath: path, pageFields: { userId: '#automatic-id' } },
    };
    for (const reading of order === 'before' ? [automatic, tested] : [tested, automatic])
      await fixture.recordIdentity(reading);
    const saved = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(saved.ok, true, saved.error);
    const identity = fixture.local.accounts[0].identity;
    assert.equal(identity[field], value);
    assert.equal(identity.userId, undefined);
    const savedSource = fixture.local.sites[0].identitySource;
    assert.equal(savedSource.pagePath, path);
    assert.equal(savedSource.endpoint, undefined);
    assert.equal(savedSource.pageFields, undefined);
  });
}

test('learning: a shared email lets a page reading complete a tested identity', async () => {
  const email = 'alice@example.test';
  const fixture = identityLearningFixture({ identity: { email } });
  const path = '/member/preferences';
  await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { email, username: 'alice', source: 'visible' },
    identitySource: { pagePath: path, pageFields: { username: '#my-name' } },
  });
  await fixture.recordIdentity({
    path,
    stable: true,
    identity: { userId: 'member-alice', email, source: 'visible' },
    identitySource: { pagePath: path, pageFields: { userId: '#my-id' } },
  });
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, true, saved.error);
  const identity = fixture.local.accounts[0].identity;
  assert.equal(identity.userId, 'member-alice');
  assert.equal(identity.username, 'alice');
  assert.equal(identity.email, email);
});

test('learning: a tested email cannot hide an automatic ID conflicting with an existing binding', async () => {
  const binding = { userId: 'member-alice', email: 'alice@example.test' };
  const fixture = identityLearningFixture({ identity: binding });
  const path = '/member/preferences';
  await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { email: binding.email, source: 'visible', evidence: 'screenshot' },
    identitySource: { pagePath: path },
  });
  await fixture.recordIdentity({
    path,
    stable: true,
    identity: { userId: 'other-id', source: 'api' },
    identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
  });
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, false);
  assert.match(saved.error, /不同账号身份/);
  assert.deepEqual(plain(fixture.local.accounts[0].identity), binding);
});

test('learning: a tested page ID survives an API without an ID but a conflicting ID blocks the save', async () => {
  const fixture = identityLearningFixture();
  const path = '/member/preferences';
  await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { userId: 'member-alice', source: 'visible' },
    identitySource: { pagePath: path, pageFields: { userId: '#user-id' } },
  });
  await fixture.recordIdentity({
    path,
    stable: true,
    identity: { username: 'alice', source: 'api' },
    identitySource: { endpoint: '/api/me', responseFields: { username: 'user.name' } },
  });
  const learned = fixture.session['learn:1'].learnedIdentities[path].identity;
  assert.equal(learned.userId, 'member-alice');
  assert.equal(learned.username, undefined);
  await fixture.recordIdentity({
    path,
    stable: true,
    identity: { userId: 'member-bob', source: 'api' },
    identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
  });
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, false);
  assert.match(saved.error, /不同账号身份/);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  assert.equal(fixture.local.sites[0].identitySource, undefined);
});

test('learning: a login interruption discards the prior test and waits for a new reading', async () => {
  const fixture = identityLearningFixture();
  const service = fixture.services.learningService;
  const path = '/member/preferences';
  const recordState = (status, at) =>
    service.recordEvent(
      { type: 'login-state', status, path, at },
      fixture.sender,
      'learn-identity',
    );
  const sample = {
    path,
    stable: true,
    profilePageTested: true,
    identity: { userId: 'first-user', source: 'api' },
    identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
  };
  await recordState('authenticated', 5);
  await fixture.recordIdentity(sample);
  await recordState('pending', 6);
  assert.equal((await fixture.recordIdentity(sample)).ignored, true);
  const pending = await service.toggle('alice', 'login');
  assert.equal(pending.ok, false);
  assert.match(pending.error, /登录已中断/);
  await recordState('authenticated', 7);
  const interrupted = await service.toggle('alice', 'login');
  assert.equal(interrupted.ok, false);
  assert.equal(fixture.local.accounts[0].identity, undefined);
  assert.equal(fixture.local.sites[0].identitySource, undefined);
  await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { userId: 'current-user', source: 'visible' },
    identitySource: { pagePath: path, pageFields: { userId: '#current-id' } },
  });
  const saved = await service.toggle('alice', 'login');
  assert.equal(saved.ok, true, saved.error);
  assert.equal(fixture.local.accounts[0].identity.userId, 'current-user');
  assert.equal(fixture.local.sites[0].identitySource.endpoint, undefined);
});

test('learning: a picked unique name supports a site that has no numeric user ID', async () => {
  const fixture = identityLearningFixture();
  await fixture.recordIdentity({
    path: '/member/preferences',
    stable: true,
    selectedFields: ['username'],
    identity: { username: 'alice', source: 'visible' },
    identitySource: {
      pagePath: '/member/preferences',
      pageFields: { username: '#current-login-name' },
      pageFieldRules: { username: { kind: 'text' } },
    },
  });
  const result = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(result.ok, true, result.error);
  assert.equal(fixture.local.accounts[0].identity.username, 'alice');
  assert.equal(fixture.local.accounts[0].identity.userId, undefined);
  assert.equal(fixture.local.sites[0].identitySource.pageFields.username, '#current-login-name');
  assert.ok(result.feature.learning.warnings.some((text) => text.includes('本站登录标识 alice')));
});

test('learning: a complete email can establish a first binding on a tested page without selectors', async () => {
  const email = 'alice@example.test';
  const fixture = identityLearningFixture({ username: email });
  const path = '/member/preferences';
  const preview = await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { email, source: 'visible', evidence: 'screenshot' },
    identitySource: { pagePath: path },
  });
  assert.equal(preview.recordedProfilePath, path);
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, true, saved.error);
  assert.equal(fixture.local.accounts[0].identity.email, email);
  assert.equal(fixture.local.accounts[0].identity.userId, undefined);
  assert.equal(fixture.local.accounts[0].identity.evidence, undefined);
  assert.equal(fixture.local.sites[0].identitySource.pagePath, path);
  assert.equal(fixture.local.sites[0].identitySource.pageFields, undefined);
});

for (const field of ['username', 'email']) {
  test(`learning: the ${field} alone confirms a saved account and keeps its existing ID`, async () => {
    const binding = {
      userId: 'member-alice',
      username: 'canonical-alice',
      email: 'alice@example.test',
    };
    const fixture = identityLearningFixture({ identity: binding });
    const path = '/member/preferences';
    await fixture.recordIdentity({
      path,
      stable: true,
      profilePageTested: true,
      identity: { [field]: binding[field], source: 'visible' },
      identitySource: { pagePath: path, pageFields: { [field]: `#current-${field}` } },
    });
    const saved = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(saved.ok, true, saved.error);
    for (const key of ['userId', 'username', 'email'])
      assert.equal(fixture.local.accounts[0].identity[key], binding[key]);
    assert.equal(fixture.local.sites[0].identitySource.pageFields[field], `#current-${field}`);
  });
}

for (const username of ['alice', 'alice@example.test']) {
  test(`learning: a first ID cannot override a login conflict for ${username}`, async () => {
    const fixture = identityLearningFixture({ username });
    const path = '/member/preferences';
    await fixture.recordIdentity({
      path,
      stable: true,
      profilePageTested: true,
      identity: { userId: 'other-id', username: 'bob', email: 'bob@example.test', source: 'api' },
      identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
    });
    const saved = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(saved.ok, false);
    assert.match(saved.error, /未能精确核对/);
    assert.equal(fixture.local.accounts[0].identity, undefined);
    assert.equal(fixture.local.sites[0].identitySource, undefined);
  });
}

test('learning: a GitHub account label cannot block a new site ID or replace an existing ID', async () => {
  for (const identity of [undefined, { userId: 'saved-id' }]) {
    const fixture = identityLearningFixture({ identity, username: 'my-github-account' });
    const account = fixture.local.accounts[0];
    account.loginMethod = 'github';
    account.githubUsername = 'provider-name';
    const path = '/member/preferences';
    await fixture.recordIdentity({
      path,
      stable: true,
      profilePageTested: true,
      identity: { userId: 'new-id', username: 'site-name', source: 'api' },
      identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
    });
    const saved = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(saved.ok, !identity, saved.error);
    assert.equal(fixture.local.accounts[0].identity.userId, identity ? 'saved-id' : 'new-id');
  }
});

test('learning: only a binding on the same site blocks another account from learning the ID', async () => {
  for (const sameSite of [true, false]) {
    const fixture = identityLearningFixture();
    const other = fixture.local.accounts[1];
    if (!sameSite) other.siteId = 'different-site';
    other.identity = { userId: 'member-id' };
    await fixture.recordIdentity({
      path: '/member/preferences',
      stable: true,
      profilePageTested: true,
      identity: { userId: 'member-id', source: 'api' },
      identitySource: { endpoint: '/api/me', responseFields: { userId: 'user.id' } },
    });
    const saved = await fixture.services.learningService.toggle('alice', 'login');
    assert.equal(saved.ok, !sameSite, saved.error);
    if (sameSite) assert.match(saved.error, /已绑定给本站其他账号/);
    assert.equal(fixture.local.accounts[0].identity?.userId, sameSite ? undefined : 'member-id');
  }
});

test('learning: a matching name does not override an explicit email conflict', async () => {
  const binding = { userId: 'member-alice', username: 'alice', email: 'alice@example.test' };
  const fixture = identityLearningFixture({ identity: binding });
  const path = '/member/preferences';
  await fixture.recordIdentity({
    path,
    stable: true,
    profilePageTested: true,
    identity: { username: 'alice', email: 'other@example.test', source: 'visible' },
    identitySource: { pagePath: path, pageFields: { email: '#email' } },
  });
  const saved = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(saved.ok, false);
  assert.match(saved.error, /原有绑定不符/);
  assert.deepEqual(plain(fixture.local.accounts[0].identity), binding);
  assert.equal(fixture.local.sites[0].identitySource, undefined);
});

test('learning: a saved name-only binding still works after editing the account label', async () => {
  const fixture = identityLearningFixture({
    username: 'edited-account-label',
    identity: { username: 'canonical-alice' },
  });
  await fixture.recordIdentity({
    path: '/member/preferences',
    stable: true,
    selectedFields: ['username'],
    identity: { username: 'canonical-alice', source: 'visible' },
    identitySource: {
      pagePath: '/member/preferences',
      pageFields: { username: '#current-login-name' },
      pageFieldRules: { username: { kind: 'text' } },
    },
  });
  const result = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(result.ok, true, result.error);
  assert.equal(fixture.local.accounts[0].identity.username, 'canonical-alice');
  assert.equal(fixture.local.accounts[0].username, 'edited-account-label');
});

test('learning: a wrong current ID cannot rewrite the original binding or persist its chosen field', async () => {
  const fixture = identityLearningFixture({ identity: { userId: 'original-alice' } });
  await fixture.recordIdentity({
    path: '/member/preferences',
    stable: true,
    selectedFields: ['userId'],
    identity: { userId: 'other-member', source: 'visible' },
    identitySource: {
      pagePath: '/member/preferences',
      pageFields: { userId: '#wrong-account-id' },
      pageFieldRules: { userId: { kind: 'text' } },
    },
  });
  const result = await fixture.services.learningService.toggle('alice', 'login');
  assert.equal(result.ok, false);
  assert.match(result.error, /原有绑定不符/);
  assert.equal(fixture.local.accounts[0].identity.userId, 'original-alice');
  assert.equal(fixture.local.sites[0].identitySource, undefined);
});

test('learning: foreign identity endpoints and credential query URLs cannot become learned sources', async () => {
  for (const endpoint of [
    'https://foreign.test/api/user/self',
    '/api/user/self?access_token=secret',
  ]) {
    const fixture = identityLearningFixture();
    const result = await fixture.recordIdentity({
      path: '/member/preferences',
      stable: true,
      identity: { userId: 'member-alice', source: 'api' },
      identitySource: { endpoint, responseFields: { userId: 'data.id' } },
    });
    assert.equal(result.ignored, true);
    assert.equal(fixture.session['learn:1'].learnedIdentities, undefined);
    assert.equal(fixture.local.sites[0].identitySource, undefined);
  }
});

test('accounts: batch saving trims names, rejects invalid rows and preserves existing passwords', async () => {
  const fixture = browserFixture({
    accounts: [{ id: 'existing', siteId: 'site-a', username: 'Alice', password: 'original' }],
    sites: [{ id: 'site-a', loginUrl: 'https://a.test/login', name: 'A' }],
    proxies: [],
  });
  const result = await fixture.services.accountService.addMany(
    [
      { siteId: 'site-a', username: ' ALICE ', password: 'replacement' },
      { siteId: 'site-a', username: ' Bob ', password: 'first' },
      { siteId: 'site-a', username: 'bob', password: 'second' },
      { siteId: 'missing', username: 'Charlie', password: 'third' },
      { siteId: 'site-a', username: 'Dora', password: '' },
    ],
    new Set(['site-a']),
  );
  assert.deepEqual(plain(result), { added: 1, skipped: 4 });
  assert.equal(fixture.local.accounts.length, 2);
  assert.equal(fixture.local.accounts[0].password, 'original');
  assert.equal(fixture.local.accounts[1].username, 'Bob');
  assert.equal(fixture.local.accounts[1].password, 'first');
});

test('accounts/sites: a mixed deletion only clears data for explicitly selected accounts', async () => {
  const fixture = browserFixture({
    sites: [
      { id: 'removed', name: 'Removed', loginUrl: 'https://removed.test/' },
      { id: 'kept', name: 'Kept', loginUrl: 'https://kept.test/' },
    ],
    accounts: [
      { id: 'a', siteId: 'removed', username: 'first' },
      { id: 'a2', siteId: 'removed', username: 'second' },
      { id: 'b', siteId: 'kept', username: 'third' },
    ],
    results: { a: { ok: true }, a2: { ok: false }, b: { ok: true } },
    status: { 'a:today': 'done', 'a2:today': 'failed', 'b:today': 'done' },
    balances: { a: { quota: 1 }, a2: { quota: 2 }, b: { quota: 3 } },
    checkinSchedule: { enabled: false, accountIds: ['a', 'a2', 'b'] },
    headlessStats: { removed: { count: 1 }, kept: { count: 3 } },
  });
  await fixture.services.checkinService.waitForRecovery();
  const result = await fixture.sendManagementMessage({
    type: 'MUTATE_APP',
    mutation: { action: 'delete-entities', siteIds: ['removed'], accountIds: ['a'] },
  });
  assert.equal(result.ok, true, result.error);
  const { local } = fixture;
  assert.deepEqual(
    local.sites.map((site) => site.id),
    ['kept'],
  );
  assert.deepEqual(
    local.accounts.map((account) => account.id),
    ['a2', 'b'],
  );
  assert.equal(local.accounts[0].siteId, 'removed');
  assert.deepEqual(local.status, { 'a2:today': 'failed', 'b:today': 'done' });
  assert.deepEqual(local.results, { a2: { ok: false }, b: { ok: true } });
  assert.deepEqual(local.balances, { a2: { quota: 2 }, b: { quota: 3 } });
  assert.deepEqual(local.checkinSchedule.accountIds, ['a2', 'b']);
  assert.deepEqual(local.headlessStats, { kept: { count: 3 } });
});

test('accounts/sites: batch site removal preserves history until an account is deleted', async () => {
  const { services, local } = browserFixture({
    sites: [
      { id: 'one', name: 'One', loginUrl: 'https://one.test/' },
      { id: 'two', name: 'Two', loginUrl: 'https://two.test/' },
    ],
    accounts: [{ id: 'a', siteId: 'one', username: 'example' }],
    results: { a: { ok: true } },
    status: { 'a:today': 'done' },
    balances: { a: { quota: 5 } },
  });
  await services.checkinService.waitForRecovery();
  assert.equal((await services.siteService.removeMany(['one', 'two'])).ok, true);
  assert.deepEqual(local.sites, []);
  assert.equal(local.accounts[0].siteId, 'one');
  assert.deepEqual(local.results, { a: { ok: true } });
  assert.deepEqual(local.status, { 'a:today': 'done' });
  assert.deepEqual(local.balances, { a: { quota: 5 } });
  assert.equal((await services.accountService.remove('a')).ok, true);
  assert.deepEqual(local.accounts, []);
  assert.deepEqual(local.results, {});
  assert.deepEqual(local.status, {});
  assert.deepEqual(local.balances, {});
});

test('accounts/sites: deleting a site preserves its account; reassignment removes old-site identity and results', async () => {
  const fixture = browserFixture({
    sites: [
      { id: 'old-site', name: 'Old', loginUrl: 'https://old.test/login' },
      { id: 'new-site', name: 'New', loginUrl: 'https://new.test/login' },
    ],
    accounts: [
      {
        id: 'account-a',
        siteId: 'old-site',
        username: 'alice',
        password: 'preserved-password',
        label: 'preserved-note',
        proxyMode: 'inherit',
        identity: { userId: '304', session: { cookies: ['old-cookie'] } },
        apiToken: 'old-token',
        loginMethod: 'token',
        loginEntry: { key: 'oauth:google', method: 'oauth', label: 'Google' },
        githubUsername: 'old-github',
        githubPassword: 'old-github-password',
        passkey: { id: 'old-passkey' },
      },
    ],
    results: { 'account-a': { ok: true } },
    balances: { 'account-a': { quota: 100 } },
    status: { 'account-a:old': 'done' },
  });
  await fixture.services.siteService.remove('old-site');
  assert.equal(fixture.local.accounts.length, 1);
  assert.equal(fixture.local.accounts[0].siteId, 'old-site');
  assert.deepEqual(
    fixture.local.sites.map((site) => site.id),
    ['new-site'],
  );
  assert.deepEqual(
    plain(await fixture.services.siteService.list()).map((site) => site.id),
    ['new-site'],
  );
  await fixture.services.accountService.update('account-a', { siteId: 'new-site' });
  const account = fixture.local.accounts[0];
  assert.equal(account.password, 'preserved-password');
  assert.equal(account.label, 'preserved-note');
  assert.equal(account.proxyMode, 'inherit');
  assert.equal(account.siteId, 'new-site');
  for (const key of [
    'identity',
    'apiToken',
    'loginMethod',
    'loginEntry',
    'githubUsername',
    'githubPassword',
    'passkey',
  ]) {
    assert.equal(
      Object.hasOwn(account, key),
      false,
      `${key} must not follow an account to another site`,
    );
  }
  assert.deepEqual(fixture.local.results, {});
  assert.deepEqual(fixture.local.balances, {});
  assert.deepEqual(fixture.local.status, {});
  await fixture.services.accountService.removeMany(['account-a']);
  assert.deepEqual(fixture.local.accounts, []);
});

test('proxies: name-only entries cannot bind accounts; failed lease acquisition and cancellation release control', async () => {
  const fixture = browserFixture({
    sites: [{ id: 'site-a', name: 'A', loginUrl: 'https://a.test/login' }],
    proxies: [
      { id: 'name-only', name: 'Display node', nameOnly: true, scheme: 'http', host: '', port: 0 },
      { id: 'real', name: 'Real outlet', scheme: 'http', host: '127.0.0.1', port: 7890 },
    ],
    accounts: [],
  });
  await assert.rejects(
    fixture.services.accountService.add({
      siteId: 'site-a',
      username: 'alice',
      password: 'p',
      proxyMode: 'pool',
      proxyId: 'name-only',
    }),
    /真实|仅名称/,
  );
  assert.equal(fixture.local.accounts.length, 0);
  const outlet = fixture.local.proxies[1];
  fixture.proxy.rejectControl = true;
  await assert.rejects(fixture.services.proxyService.acquire(1, outlet), /其他扩展/);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.proxy.value.mode, 'system');
  fixture.proxy.rejectControl = false;
  assert.equal(await fixture.services.proxyService.acquire(1, outlet), true);
  assert.equal(await fixture.services.proxyService.acquire(2, outlet), false);
  await fixture.services.proxyService.release(1);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.proxy.value.mode, 'system');
  assert.equal(fixture.proxy.clears, 2);
});

test('proxies: a rejected proxy test reports its cause and releases network control', async () => {
  const fixture = browserFixture();
  await fixture.services.checkinService.waitForRecovery();
  fixture.proxy.rejectControl = true;
  const response = await fixture.sendManagementMessage({
    type: 'TEST_PROXY',
    proxy: { scheme: 'http', host: '127.0.0.1', port: 7890 },
  });
  assert.equal(response.ok, true, response.error);
  assert.equal(response.test.ok, false);
  assert.match(response.test.message, /其他扩展/);
  assert.equal(fixture.proxy.value.mode, 'system');
  assert.ok(fixture.proxy.clears > 0);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
});

test('records: failed refresh preserves the previous balance, while manual completion is explicitly identified', async () => {
  const fixture = browserFixture();
  const first = new Date(2026, 10, 23, 8).getTime();
  const last = new Date(2026, 10, 23, 12).getTime();
  await fixture.services.recordService.saveBalance('account-a', {
    quota: 100,
    usedQuota: 20,
    at: first,
    symbol: '$',
  });
  await fixture.services.recordService.saveBalance('account-a', {
    quota: 110,
    usedQuota: 22,
    at: last,
  });
  await fixture.services.recordService.saveBalanceError('account-a', '暂时无法读取');
  const balance = (await fixture.services.recordService.getBalances())['account-a'];
  assert.equal(balance.quota, 110);
  assert.equal(balance.usedQuota, 22);
  assert.equal(balance.symbol, '$');
  assert.equal(balance.error, '暂时无法读取');
  await fixture.services.checkinService.handleMutation({
    action: 'mark-done',
    accountId: 'account-a',
  });
  const result = (await fixture.services.recordService.getResults())['account-a'];
  assert.equal(result.ok, true);
  assert.equal(result.manual, true);
  assert.ok(Object.values(fixture.local.status).includes('done'));
});

test('accounts: Chrome CSV preserves quoted password fields and reports existing, duplicate and unmatched rows', async () => {
  const accounts = await import(
    pathToFileURL(path.join(workspace, 'src/modules/accounts/view.js'))
  );
  const { createUiScope } = await import(
    pathToFileURL(path.join(workspace, 'src/shared/ui-scope.js'))
  );
  const scope = createUiScope({ accounts: accounts.appRuntime }, {});
  accounts.appRuntime.scope = scope;
  accounts.appRuntime.register(scope);
  const rows = accounts.parsePasswordCsv(
    '\uFEFFname,url,username,password\n' +
      '"Site, A",https://a.test/login," Alice ","p,""word"""\n' +
      'A,https://a.test/login,Bob,first\n' +
      'A,https://a.test/login,bob,second\n' +
      'Unknown,https://unknown.test/login,Carol,third\n',
  );
  assert.equal(rows[0].name, 'Site, A');
  assert.equal(rows[0].username, 'Alice');
  assert.equal(rows[0].password, 'p,"word"');
  const matches = accounts.matchImportedAccounts(
    rows,
    [{ id: 'site-a', name: 'A', loginUrl: 'https://a.test/login' }],
    [{ siteId: 'site-a', username: 'alice' }],
  );
  assert.deepEqual(
    matches.map((row) => row.kind),
    ['existing', 'matched', 'duplicate', 'unmatched'],
  );
  assert.throws(
    () => accounts.parsePasswordCsv('url,username\nhttps://a.test/login,Alice'),
    /缺少列/,
  );
});

async function settingsFixture() {
  const module = await import(pathToFileURL(path.join(workspace, 'src/modules/settings/view.js')));
  const { createUiScope } = await import(
    pathToFileURL(path.join(workspace, 'src/shared/ui-scope.js'))
  );
  const scope = createUiScope({ settings: module.appRuntime }, {});
  module.appRuntime.scope = scope;
  module.appRuntime.register(scope);
  for (let step = 0; step < 8; step++) module.appRuntime.initialize(scope, step);
  return module;
}

test('settings: encrypted backup preserves its supported contents while excluding browser sessions and proxy passwords', async () => {
  const settings = await settingsFixture();
  const payload = settings.createBackupPayload(
    [{ id: 'site-a', name: 'A', loginUrl: 'https://a.test/login', proxyId: 'proxy-a' }],
    [
      {
        id: 'account-a',
        siteId: 'site-a',
        username: 'alice',
        password: 'login-password',
        proxyId: 'proxy-a',
        customProxy: { host: '127.0.0.1', port: 7891, password: 'custom-proxy-password' },
        identity: { userId: '304', session: { cookies: ['private-session'] } },
      },
    ],
    [
      {
        id: 'proxy-a',
        name: 'Outlet',
        scheme: 'http',
        host: '127.0.0.1',
        port: 7890,
        password: 'proxy-password',
      },
    ],
    [{ nodeName: 'Outlet', port: 7890, listenerName: 'hub-7890' }],
    'https://subscription.test/list',
  );
  assert.equal(payload.format, 'aah-backup-v1');
  assert.equal(payload.accounts[0].password, 'login-password');
  assert.equal(payload.accounts[0].identity.userId, '304');
  assert.equal(Object.hasOwn(payload.accounts[0].identity, 'session'), false);
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('private-session'), false);
  assert.equal(serialized.includes('proxy-password'), false);
  assert.equal(serialized.includes('custom-proxy-password'), false);
  const encrypted = await settings.encryptBackup(serialized, 'test-passphrase', {
    exportedAt: '2026-11-23T00:00:00.000Z',
    extensionVersion: '0.2.2',
  });
  assert.equal(encrypted.encrypted, true);
  assert.equal(encrypted.payload.includes('login-password'), false);
  assert.equal(await settings.decryptBackup(encrypted, 'test-passphrase'), serialized);
  await assert.rejects(settings.decryptBackup(encrypted, 'wrong-passphrase'), /口令不正确/);
  assert.equal(settings.validateBackupPayload(JSON.parse(serialized)).accounts.length, 1);
});
