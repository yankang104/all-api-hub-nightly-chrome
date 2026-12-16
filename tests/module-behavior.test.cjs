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
      import { handleEntryMutation } from './src/entries/background.js';
      export { handleEntryMutation };
      export { accountService } from './src/modules/accounts/service.js';
      export { siteService, bgSitesState } from './src/modules/sites/service.js';
      export { proxyService } from './src/modules/proxies/service.js';
      export { recordService } from './src/modules/records/service.js';
      export { checkinService } from './src/modules/checkin/service.js';
      export { bgCheckinState } from './src/modules/checkin/service.js';
      export { learningService } from './src/modules/learning/service.js';
      export { bgLearningState } from './src/modules/learning/service.js';
    `,
    resolveDir: workspace,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
});

function browserFixture(seed = {}, { checkinControlSeen = true, clock = Date } = {}) {
  const local = structuredClone(seed);
  const session = {};
  const tabs = new Set([1, 2]);
  const tabUrls = new Map();
  const messages = [];
  let onAlarm;
  let nextTabId = 10;
  const proxy = { value: { mode: 'system' }, clears: 0, rejectControl: false };
  const event = () => ({ addListener() {}, removeListener() {} });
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
      onMessage: event(),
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
  return {
    services: module.exports,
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
  await services.bgCheckinState.kh(1, loginUrl);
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
  await fixture.services.bgCheckinState.pm();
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
  await fixture.services.bgCheckinState.pm();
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
      await fixture.services.bgCheckinState.Mh({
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
  await fixture.services.bgCheckinState.Mh({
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

for (const [host, defaultMethod] of [
  ['anyrouter.top', 'none'],
  ['api.futureppo.top', 'button'],
]) {
  test(`sites: ${host} retains selected check-in types and logout settings after reload`, async () => {
    const scope = await siteSettingsFixture();
    const { services, local } = browserFixture();
    const loginUrl = `https://${host}/login`;
    const template = scope.vn(loginUrl);
    await services.siteService.add({ name: template.label, loginUrl, ...template.preset });
    let [site] = await services.siteService.list();
    assert.equal(site.checkin.method, defaultMethod);
    for (const selected of ['relogin', 'none', 'button']) {
      const checkin = plain({
        ...site.checkin,
        ...scope.createSiteCheckinTypePatch(site, selected),
        ...(selected === 'relogin' ? { logoutSelector: '#custom-logout' } : {}),
      });
      await services.siteService.update(site.id, { checkin });
      [site] = await services.siteService.list();
      assert.deepEqual(plain(site.checkin), checkin);
      assert.deepEqual(plain(local.sites[0].checkin), checkin);
      assert.deepEqual(plain(scope.Ti(site).checkin), checkin);
      assert.equal(site.checkin.logoutSelector, '#custom-logout');
    }
  });

  test(`sites: ${host} migrates only old defaults for manual and built-in sites`, async () => {
    const scope = await siteSettingsFixture();
    const { siteService, bgSitesState } = browserFixture().services;
    const loginUrl = `https://${host}/login`;
    const template = scope.vn(loginUrl);
    const builtin = scope.fn(`builtin-${template.id}`, template.label, loginUrl, template.preset);
    bgSitesState.j.push(builtin);
    for (const id of ['manual', builtin.id]) {
      for (const [checkin, expected] of [
        [{ method: 'auto', workflowReplayDisabled: true }, 'auto'],
        [{ method: 'auto', logoutSelector: '#sign-out' }, 'auto'],
        [{ method: 'auto', url: '/custom-rewards' }, 'auto'],
        [{ method: 'none', learnedLoginAsCheckin: true }, 'none'],
        [{ method: 'auto' }, defaultMethod],
        [{ method: 'none' }, defaultMethod],
        [{ method: 'auto', url: '/console/personal' }, defaultMethod],
        [{ method: 'auto', url: '/console/personal', apiUrl: '/api/user/checkin' }, defaultMethod],
      ]) {
        const saved = { id, loginUrl, checkin };
        const configured = siteService.getConfig(id, [saved]);
        const displayed = scope.Ti(id === builtin.id ? scope.xn(builtin, saved) : saved);
        for (const result of [configured, displayed]) {
          assert.equal(result.checkin.method, expected, `${id} ${JSON.stringify(checkin)}`);
          if (expected === 'auto') {
            for (const [key, value] of Object.entries(checkin))
              assert.equal(result.checkin[key], value);
          }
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
        {
          type: 'click',
          selector,
          label: '签到',
          path: '/profile',
          evidence: { kind: 'success', words: ['签到成功'] },
          at: 5,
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
    const started = await fixture.services.bgCheckinState.Ah(accountId, async () => {});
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
        {
          type: 'click',
          selector: '#new-claim',
          label: '签到',
          path: '/profile',
          evidence: { kind: 'success', words: ['签到成功'] },
          at: 3,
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
    const started = await fixture.services.bgCheckinState.Ah('teacher', async () => {});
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
  for (const method of ['none', 'relogin', 'auto']) {
    await fixture.services.siteService.update(site.id, {
      checkin: {
        ...site.checkin,
        method,
        workflowReplayDisabled: true,
        ...(method === 'none'
          ? { learnedLoginAsCheckin: true, learnedLoginAsCheckinSource: 'explicit' }
          : {}),
      },
    });
    const savedSite = (await fixture.services.siteService.list()).find(
      (candidate) => candidate.id === site.id,
    );
    assert.equal(savedSite.checkin.method, method);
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
    const result = await fixture.services.bgCheckinState.Ah(id, async () => {});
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
    const started = await fixture.services.bgCheckinState.Ah(account.id, async () => {});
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
  const started = await fixture.services.bgCheckinState.Ah('manual-account', async () => {});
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
    const result = await fixture.services.bgCheckinState.nc(account, site, {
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

async function runDirectSubmission(options) {
  const { fixture, actions } = directSubmissionFixture(options);
  const started = await fixture.services.bgCheckinState.Ah('alice', async () => {});
  assert.equal(started.ok, true, started.error);
  return { actions, started, balances: fixture.local.balances };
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
    const { actions, started } = await runDirectSubmission({ status, body });
    assert.equal(started.tabId, undefined, String(status));
    assert.equal(started.completedResult.ok, false);
    assert.match(started.completedResult.message, /未重复提交/);
    assert.doesNotMatch(started.completedResult.message, /声称成功/);
    assert.equal(actions.filter((action) => action === 'submit').length, 1);
    assert.ok(actions.lastIndexOf('balance') > actions.indexOf('submit'));
  }
});

test('direct check-in can confirm a reward after losing the response', async () => {
  const { actions, started } = await runDirectSubmission({ status: 504, body: '', reward: 8 });
  assert.equal(started.completedResult?.ok, true);
  assert.equal(started.completedResult.metrics.reward, 8);
  assert.match(started.completedResult.message, /到账/);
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
    const { actions, started } = await runDirectSubmission({
      status: 504,
      body: '',
      ledger: { checked_in_today: checked, records },
    });
    assert.equal(actions.filter((action) => action === 'ledger').length, 2);
    assert.equal(actions.filter((action) => action === 'submit').length, 1);
    assert.equal(started.completedResult.ok, checked);
    assert.equal(started.completedResult.metrics?.reward, expectedReward);
  }
});

test('direct check-in stops when a different account appears during balance or submission', async () => {
  for (const switchAt of ['balance', 'submit']) {
    const { actions, started, balances } = await runDirectSubmission({
      status: 200,
      body: '{"success":true}',
      reward: 8,
      switchAt,
    });
    assert.equal(actions.includes('submit'), switchAt === 'submit');
    assert.equal(balances?.alice, undefined);
    if (switchAt === 'submit') {
      assert.equal(started.tabId, undefined);
      assert.equal(started.completedResult.ok, false);
      assert.match(started.completedResult.message, /身份/);
      assert.equal(started.completedResult.metrics, undefined);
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
  await bgCheckinState.Ph();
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

test('check-in: a reported OAuth failure releases its proxy and starts the next queued account', async () => {
  const fixture = await manualWaitingFixture(['bob']);
  Object.assign(fixture.session['task:1'], {
    effectiveLoginMethod: 'github',
    stage: 'verify-oauth',
  });
  const result = await fixture.services.checkinService.handleMessage(
    {
      type: 'TASK_RESULT',
      runId: 'manual-run',
      result: {
        accountId: 'alice',
        ok: false,
        message: '已达到本轮 GitHub 账号切换次数上限',
        steps: [],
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
});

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
  await fixture.services.bgCheckinState.Ph();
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

test('learning: a native form submission keeps its login marker through storage and rule generation', () => {
  const { bgLearningState } = browserFixture().services,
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
    submitted = bgLearningState.Uf({ ...password, loginAction: 'submit', at: 3 }),
    events = [username, password, submitted];
  assert.equal(submitted.loginAction, 'submit');
  assert.equal(submitted.key, undefined);
  assert.equal(bgLearningState.$u(events, 'login').login, true);
  assert.equal(bgLearningState.latestLearningLogin(events).at, 3);
  const rule = bgLearningState.wf({ loginUrl: 'https://site.test/login' }, events);
  assert.equal(rule.loginMethod, 'form');
  assert.deepEqual(plain(rule.selectors), { username: '#username', password: '#password' });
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
  const site = {
    id: 'site-a',
    name: 'A',
    loginUrl: 'https://a.test/login',
    loginMethod: 'form',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: { method: 'auto' },
  };
  const fixture = browserFixture(
    {
      sites: [site],
      accounts: [{ id: 'alice', siteId: site.id, username: 'alice', password: 'alice-password' }],
    },
    { checkinControlSeen: false },
  );
  fixture.tabUrls.set(1, 'https://a.test/profile');
  fixture.session['learn:1'] = {
    tabId: 1,
    runId: 'learn-alice',
    siteId: site.id,
    accountId: 'alice',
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
    ],
  };
  const unfinished = await fixture.services.learningService.toggle('alice', 'both');
  assert.equal(unfinished.ok, false);
  assert.match(unfinished.error, /没有录到签到动作/);
  assert.equal(fixture.local.sites[0].checkin.method, 'auto');
  assert.ok(fixture.session['learn:1']);
  const selected = await fixture.services.learningService.toggle('alice', 'both', {
    loginAsCheckin: true,
  });
  assert.equal(selected.ok, true, selected.error);
  assert.equal(fixture.local.sites[0].checkin.method, 'none');
  assert.equal(fixture.local.sites[0].checkin.learnedLoginAsCheckinSource, 'explicit');
});

test('learning: a public profile does not count as a completed login for login-as-checkin', () => {
  const { bgLearningState } = browserFixture().services,
    publicProfile = bgLearningState.$u([{ type: 'navigation', path: '/profile', at: 1 }], 'both'),
    completedLogin = bgLearningState.$u(
      [
        { type: 'fill', fieldRole: 'username', hasValue: true, path: '/login', at: 1 },
        { type: 'fill', fieldRole: 'password', hasValue: true, path: '/login', at: 2 },
        { type: 'click', loginAction: 'submit', path: '/login', at: 3 },
        { type: 'navigation', path: '/profile', at: 4 },
      ],
      'both',
    );
  assert.equal(publicProfile.signedIn, true);
  assert.equal(publicProfile.loginAsCheckinAvailable, false);
  assert.equal(completedLogin.loginAsCheckinAvailable, true);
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
    accounts: [{ id: 'draw-user', siteId: site.id, username: 'draw-user', password: 'password' }],
  });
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
  assert.equal(fixture.local.sites[0].checkin.method, 'auto');
  assert.ok(fixture.session['learn:1']);
});

test('learning: quantity draw submits survive the login filter and only the last draw supplies replay proof', () => {
  const fixture = browserFixture();
  const { bgLearningState } = fixture.services;
  for (const label of ['抽 1 次', '三连抽', 'Draw once']) {
    const event = bgLearningState.Uf({
      type: 'click',
      selector: '#draw',
      label,
      path: '/lottery',
      loginAction: 'submit',
      at: 1000,
    });
    assert.equal(event.checkinAction, 'lottery');
    assert.equal(bgLearningState.Yu(event), 'action');
    assert.equal(bgLearningState.Jd([event]).length, 1);
  }
  const site = { loginUrl: 'https://lottery.test/login' };
  const artifact = bgLearningState._f(site, [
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
  const { bgCheckinState } = browserFixture().services;
  const { Fs, tc } = bgCheckinState;
  const words = tc({ checkin: { method: 'api' } });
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
    assert.equal(Fs(status, 'application/json', response, words).verdict, expected, response);
  }
  const custom = tc({ checkin: { successText: ['兑换已生效'], alreadyText: ['礼金已发'] } });
  assert.equal(Fs(200, 'text/plain', '兑换已生效', custom).verdict, 'claims-success');
  assert.equal(Fs(200, 'text/plain', '礼金已发', custom).verdict, 'claims-already');
});

test('learning: a normal checkin replay requires recorded success or already evidence', () => {
  const fixture = browserFixture();
  const { _f } = fixture.services.bgLearningState;
  const event = (evidence) => ({
    type: 'click',
    selector: '#checkin',
    label: '立即签到',
    path: '/profile',
    ...(evidence ? { evidence } : {}),
    at: 1000,
  });
  const site = { loginUrl: 'https://checkin.test/login' };

  const withoutEvidence = _f(site, [event()]).workflow.steps;
  const requiredSuccess = withoutEvidence.at(-1);
  assert.equal(requiredSuccess.type, 'assert');
  assert.equal(requiredSuccess.result, 'success');
  assert.ok(requiredSuccess.text.includes('签到成功'));
  assert.equal(
    requiredSuccess.text.some((word) => /今日已|已签到|已生效|抽奖/.test(word)),
    false,
  );

  const withSuccess = _f(site, [event({ kind: 'success', words: ['本次签到成功'] })]).workflow
    .steps;
  assert.deepEqual(withSuccess.at(-1).text, ['本次签到成功']);
  assert.equal(
    withSuccess.some((step) => step.result === 'already'),
    false,
  );

  const withAlready = _f(site, [event({ kind: 'already', words: ['今天已签到'] })]).workflow.steps;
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
  const started = await fixture.services.bgCheckinState.Ah('new-account', async () => {});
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
  const started = await fixture.services.bgCheckinState.Ah('bob', async () => {});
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
  assert.equal((await fixture.recordIdentity(observation)).ok, true);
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
