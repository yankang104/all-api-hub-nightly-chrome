const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { test } = require('node:test');
const esbuild = require('esbuild');

const backgroundBundle = esbuild.buildSync({
  stdin: {
    contents: `
      export { startBackground } from './src/entries/background.js';
      export { checkinService } from './src/modules/checkin/service.js';
      export { recordService } from './src/modules/records/service.js';
    `,
    resolveDir: path.resolve(__dirname, '..'),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

const plain = (value) => JSON.parse(JSON.stringify(value));

function chromeEvent() {
  const listeners = [];
  return {
    addListener(listener) {
      listeners.push(listener);
    },
    removeListener(listener) {
      listeners.splice(listeners.indexOf(listener), 1);
    },
    async emit(...parameters) {
      await Promise.all(listeners.map((listener) => listener(...parameters)));
    },
    listeners,
  };
}

function storageArea(values) {
  return {
    async get(keys) {
      if (keys == null) return structuredClone(values);
      if (typeof keys === 'string') return { [keys]: structuredClone(values[keys]) };
      if (Array.isArray(keys)) {
        return Object.fromEntries(keys.map((key) => [key, structuredClone(values[key])]));
      }
      return structuredClone({ ...keys, ...values });
    },
    async set(patch) {
      Object.assign(values, structuredClone(patch));
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key];
    },
  };
}

async function backgroundFixture({ sitePatch = {}, accountPatch = {} } = {}) {
  let now = new Date(2026, 11, 14, 9).getTime();
  class BackgroundClock extends Date {
    constructor(...parameters) {
      super(...(parameters.length ? parameters : [now]));
    }
    static now() {
      return now;
    }
  }
  const site = {
    id: 'shared-site',
    name: 'Shared site',
    loginUrl: 'https://service.test/login',
    selectors: { username: '#username', password: '#password', submit: '#login' },
    checkin: {
      method: 'workflow',
      workflow: {
        route: ['/profile', '/rewards'],
        identityPath: '/profile',
        checkinPath: '/rewards',
        steps: [{ type: 'click', selector: '#claim', path: '/rewards', routeIndex: 1 }],
      },
    },
    ...sitePatch,
  };
  const local = {
    sites: [site],
    accounts: [
      {
        id: 'alice',
        siteId: site.id,
        username: 'alice',
        password: 'alice-password',
        loginMethod: 'form',
        ...accountPatch,
      },
      {
        id: 'bob',
        siteId: site.id,
        username: 'bob',
        password: 'bob-password',
        loginMethod: 'form',
        identity: { userId: '102', source: 'api' },
      },
    ],
  };
  const session = {};
  const tabs = new Map([[1, { id: 1, windowId: 1, url: 'https://management.test/' }]]);
  const alarms = new Map();
  const confirmedNavigationTabs = new Set();
  const proxy = { value: { mode: 'system' }, clears: 0 };
  let nextTabId = 10;
  const chrome = {
    storage: { local: storageArea(local), session: storageArea(session), onChanged: chromeEvent() },
    runtime: {
      id: 'test-extension',
      getURL: (filename) => `chrome-extension://test-extension/${filename}`,
      getManifest: () => ({ version: '0.2.4' }),
      sendMessage: async () => ({ ok: true }),
      openOptionsPage: async () => {},
      onInstalled: chromeEvent(),
      onStartup: chromeEvent(),
      onMessage: chromeEvent(),
    },
    alarms: {
      async create(name, settings) {
        alarms.set(name, structuredClone(settings));
      },
      clear: async (name) => alarms.delete(name),
      onAlarm: chromeEvent(),
    },
    tabs: {
      async get(tabId) {
        assert.ok(tabs.has(tabId), `No tab ${tabId}`);
        if (tabs.get(tabId).url === site.loginUrl) confirmedNavigationTabs.add(tabId);
        return structuredClone(tabs.get(tabId));
      },
      async create(properties) {
        const tab = { id: nextTabId++, windowId: 1, ...properties };
        tabs.set(tab.id, tab);
        return structuredClone(tab);
      },
      async update(tabId, patch) {
        assert.ok(tabs.has(tabId), `No tab ${tabId}`);
        Object.assign(tabs.get(tabId), patch);
        return structuredClone(tabs.get(tabId));
      },
      query: async () => Array.from(tabs.values(), (tab) => structuredClone(tab)),
      remove: async (tabId) => tabs.delete(tabId),
      sendMessage: async () => ({ ok: true, checkinControlSeen: true }),
      onCreated: chromeEvent(),
      onUpdated: chromeEvent(),
      onRemoved: chromeEvent(),
    },
    proxy: {
      settings: {
        async set({ value }) {
          proxy.value = structuredClone(value);
        },
        get: async () => ({
          value: structuredClone(proxy.value),
          levelOfControl: 'controlled_by_this_extension',
        }),
        async clear() {
          proxy.value = { mode: 'system' };
          proxy.clears++;
        },
      },
    },
    action: {
      onClicked: chromeEvent(),
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {},
    },
    sidePanel: { setPanelBehavior: async () => {} },
    webNavigation: { onErrorOccurred: chromeEvent(), onCreatedNavigationTarget: chromeEvent() },
    webRequest: { onAuthRequired: chromeEvent() },
    cookies: { getAll: async () => [], getAllCookieStores: async () => [] },
  };
  const module = { exports: {} };
  vm.runInNewContext(backgroundBundle, {
    module,
    exports: module.exports,
    chrome,
    Date: BackgroundClock,
    console,
    URL,
    Blob,
    TextEncoder,
    TextDecoder,
    AbortController,
    crypto: webcrypto,
    setTimeout,
    clearTimeout,
    setInterval(...parameters) {
      const timer = setInterval(...parameters);
      timer.unref();
      return timer;
    },
    clearInterval,
    fetch: async () => {
      throw new Error('Unexpected network request in background integration test');
    },
  });
  const services = module.exports;
  services.startBackground();
  await services.checkinService.waitForRecovery();
  const managementSender = { id: chrome.runtime.id, url: chrome.runtime.getURL('options.html') };
  return {
    services,
    chrome,
    local,
    session,
    tabs,
    alarms,
    confirmedNavigationTabs,
    proxy,
    site,
    advanceTime(milliseconds) {
      now += milliseconds;
    },
    pageSender(tabId, url = 'https://service.test/profile') {
      return { id: chrome.runtime.id, frameId: 0, tab: { ...tabs.get(tabId), url }, url };
    },
    send(message, sender = managementSender) {
      return new Promise((resolve) => {
        assert.equal(chrome.runtime.onMessage.listeners[0](message, sender, resolve), true);
      });
    },
  };
}

async function startBatch(fixture, testContext, accountIds = ['alice', 'bob']) {
  const response = await fixture.send({ type: 'START_BATCH', accountIds });
  assert.equal(response.ok, true, response.error);
  await testContext.waitFor(() => {
    assert.ok(fixture.session['task:10']);
    assert.equal(fixture.confirmedNavigationTabs.has(10), true);
  });
  await new Promise(setImmediate);
  return fixture.services.checkinService.getTask(10);
}

test('background composition keeps site workflows shared and account identity, balances and results separate', async (testContext) => {
  const fixture = await backgroundFixture();
  const { checkinService, recordService } = fixture.services;
  const originalSite = structuredClone(fixture.local.sites[0]);
  const aliceTask = await startBatch(fixture, testContext);
  const sender = fixture.pageSender(aliceTask.tabId);
  assert.equal(checkinService.ownsTaskPage(aliceTask, sender.url), true);
  assert.equal(await checkinService.hasCurrentAccountBinding(aliceTask), true);
  assert.equal(
    (await fixture.send({ type: 'FORM_CREDENTIALS_SUBMITTED', runId: aliceTask.runId }, sender)).ok,
    true,
  );
  const saveIdentity = (userId) =>
    fixture.send(
      {
        type: 'SAVE_IDENTITY',
        runId: aliceTask.runId,
        identity: { userId, source: 'visible', verifiedByManagedLogin: true },
      },
      sender,
    );
  assert.equal((await saveIdentity('102')).ok, false);
  assert.equal((await saveIdentity('101')).ok, true);
  assert.equal((await checkinService.getTask(10)).accountIdentityUserId, '101');
  assert.equal(fixture.local.accounts[0].identity.userId, '101');
  assert.equal(fixture.local.accounts[1].identity.userId, '102');
  assert.equal(
    (await fixture.send({ type: 'CONFIRM_IDENTITY', runId: aliceTask.runId }, sender)).ok,
    true,
  );
  const steps = ['已核对 alice', '打开本站奖励页'];
  assert.equal(
    (
      await fixture.send(
        { type: 'SET_STAGE', runId: aliceTask.runId, stage: 'checkin', steps },
        sender,
      )
    ).ok,
    true,
  );
  assert.equal((await checkinService.getTask(10)).stage, 'checkin');
  const snapshot = {
    quota: 25,
    usedQuota: 3,
    symbol: '$',
    at: aliceTask.createdAt + 1000,
    fromVisibleText: true,
  };
  assert.equal(
    (await fixture.send({ type: 'BALANCE_SNAPSHOT', runId: aliceTask.runId, snapshot }, sender)).ok,
    true,
  );
  const { daily, ...balance } = plain((await recordService.getBalances()).alice);
  assert.deepEqual(balance, {
    quota: 25,
    usedQuota: 3,
    symbol: '$',
    at: snapshot.at,
    source: 'visible',
  });
  assert.deepEqual(daily['2026-12-14'], { first: balance, latest: balance });
  assert.equal(
    (
      await fixture.send(
        {
          type: 'TASK_RESULT',
          runId: aliceTask.runId,
          result: { accountId: 'alice', ok: true, message: '签到成功', steps },
        },
        sender,
      )
    ).ok,
    true,
  );
  const pendingLogout = await checkinService.getTask(10);
  assert.equal(pendingLogout.stage, 'logout');
  assert.equal(pendingLogout.checkinResult.message, '签到成功');
  assert.equal(fixture.session['task:11'], undefined);
  const loggedOut = await fixture.send(
    {
      type: 'LOGOUT_RESULT',
      runId: aliceTask.runId,
      result: {
        accountId: 'alice',
        ok: true,
        message: '已确认本站显示登录入口',
        steps: pendingLogout.steps,
      },
    },
    sender,
  );
  assert.equal(loggedOut.ok, true);
  await testContext.waitFor(() => assert.ok(fixture.session['task:11']));
  const bobTask = await checkinService.getTask(11);
  assert.equal(bobTask.accountId, 'bob');
  assert.equal(bobTask.accountIdentityUserId, '102');
  assert.notEqual(bobTask.identityConfirmed, true);
  assert.deepEqual(plain(bobTask.site.checkin), originalSite.checkin);
  assert.deepEqual(fixture.local.sites[0], originalSite);
  assert.equal((await recordService.getResults()).alice.ok, true);
  assert.equal((await recordService.getResults()).bob, undefined);
  assert.equal((await recordService.getBalances()).bob, undefined);
  const lateSnapshot = await fixture.send(
    { type: 'BALANCE_SNAPSHOT', runId: aliceTask.runId, snapshot: { ...snapshot, quota: 999 } },
    sender,
  );
  assert.equal(lateSnapshot.ok, false);
  assert.equal((await recordService.getBalances()).alice.quota, 25);
  await checkinService.cancel(['bob']);
});

for (const outcome of ['logout-failed', 'tab-closed', 'cancelled', 'checkin-failed']) {
  test(`final logout preserves the check-in outcome and releases the queue on ${outcome}`, async (testContext) => {
    const fixture = await backgroundFixture();
    const task = await startBatch(fixture, testContext);
    const sender = fixture.pageSender(task.tabId);
    const { checkinService, recordService } = fixture.services;
    const success = outcome !== 'checkin-failed';
    const submission = {
      type: 'TASK_RESULT',
      runId: task.runId,
      result: {
        accountId: 'alice',
        ok: success,
        message: success ? '今日已签到' : '无法确认签到',
        steps: ['已确认身份'],
        metrics: { verdict: 'rewarded', reward: 5 },
      },
    };
    await fixture.send({ type: 'CONFIRM_IDENTITY', runId: task.runId }, sender);
    const pending = await fixture.send(submission, sender);
    assert.equal(pending.task.stage, 'logout');
    assert.equal((await fixture.send(submission, sender)).ok, false);
    assert.equal(fixture.session.checkinQueue.active.accountId, 'alice');
    assert.equal(fixture.session['task:11'], undefined);
    if (outcome === 'tab-closed') await fixture.chrome.tabs.onRemoved.emit(task.tabId);
    else if (outcome === 'cancelled') await checkinService.cancel(['alice']);
    else {
      const logout = {
        type: 'LOGOUT_RESULT',
        runId: task.runId,
        result: {
          accountId: 'alice',
          ok: !success,
          message: success ? '退出接口拒绝请求' : '已确认退出',
          steps: pending.task.steps,
        },
      };
      assert.equal((await fixture.send(logout, sender)).ok, true);
      assert.equal((await fixture.send(logout, sender)).ok, false);
    }
    await testContext.waitFor(() => assert.ok(fixture.session['task:11']));
    const result = (await recordService.getResults()).alice;
    assert.equal(result.ok, success);
    assert.equal(result.metrics.reward, 5);
    assert.match(result.message, success ? /今日已签到.*退出未确认/ : /无法确认签到.*已确认退出/);
    assert.equal(fixture.session.checkinQueue.active.accountId, 'bob');
    await checkinService.cancel(['bob']);
  });
}

test('record service saves button and relogin baselines through the current task phase only', async (testContext) => {
  for (const method of ['button', 'relogin']) {
    const fixture = await backgroundFixture({
      sitePatch: {
        checkin:
          method === 'button'
            ? { method, url: '/rewards', buttonSelector: '#claim' }
            : { method, logoutSelector: '#logout' },
      },
      accountPatch: { identity: { userId: '101', source: 'api' } },
    });
    const task = await startBatch(fixture, testContext, ['alice']);
    const sender = fixture.pageSender(task.tabId);
    const snapshot = {
      quota: 40,
      usedQuota: 2,
      at: task.createdAt + 1000,
      fromVisibleText: false,
    };
    const message = {
      type: 'BALANCE_SNAPSHOT',
      phase: `${method}-before`,
      runId: task.runId,
      snapshot,
    };
    assert.equal((await fixture.send(message, sender)).ok, false);
    assert.deepEqual(plain(await fixture.services.recordService.getBalances()), {});
    const stage = method === 'button' ? 'checkin' : 'relogin';
    assert.equal(
      (
        await fixture.send(
          { type: 'SET_STAGE', runId: task.runId, stage, steps: ['读取操作前额度'] },
          sender,
        )
      ).ok,
      true,
    );
    assert.equal(
      (await fixture.send({ type: 'CONFIRM_IDENTITY', runId: task.runId }, sender)).ok,
      true,
    );
    const invalidSnapshot = await fixture.send({ ...message, runId: 'finished-run' }, sender);
    assert.equal(invalidSnapshot.ok, false);
    assert.equal((await fixture.send(message, sender)).ok, true);
    const currentTask = await fixture.services.checkinService.getTask(task.tabId);
    assert.deepEqual(plain(currentTask.context.balanceBefore), snapshot);
    assert.equal(currentTask.context.buttonCheckinPending, method === 'button' ? true : undefined);
    assert.equal((await fixture.services.recordService.getBalances()).alice.quota, 40);
    if (method === 'button') {
      assert.equal(
        (
          await fixture.send(
            {
              type: 'SET_STAGE',
              runId: task.runId,
              stage: 'checkin-result',
              steps: ['等待签到结果'],
            },
            sender,
          )
        ).ok,
        true,
      );
      assert.equal(
        (await fixture.send({ ...message, snapshot: { ...snapshot, quota: 999 } }, sender)).ok,
        false,
      );
      assert.equal((await fixture.services.recordService.getBalances()).alice.quota, 40);
      assert.equal(
        (await fixture.services.checkinService.getTask(task.tabId)).context.balanceBefore.quota,
        40,
      );
    }
    await fixture.services.checkinService.cancel(['alice']);
  }
});

async function submitFormLogin(fixture, task) {
  const sender = fixture.pageSender(task.tabId, task.site.loginUrl);
  const submitted = await fixture.send(
    { type: 'FORM_CREDENTIALS_SUBMITTED', runId: task.runId },
    sender,
  );
  assert.equal(submitted.ok, true, submitted.error);
  const verifying = await fixture.send(
    { type: 'SET_STAGE', runId: task.runId, stage: 'verify', steps: ['已点击登录按钮'] },
    sender,
  );
  assert.equal(verifying.ok, true, verifying.error);
  return sender;
}

async function openLoginTarget(fixture, sourceTabId, tabId) {
  const tab = { id: tabId, windowId: 2, url: 'about:blank' };
  fixture.tabs.set(tabId, tab);
  await fixture.chrome.tabs.onCreated.emit(tab);
  await fixture.chrome.webNavigation.onCreatedNavigationTarget.emit({
    sourceTabId,
    sourceFrameId: 0,
    tabId,
    url: tab.url,
  });
  return async (url) => {
    tab.url = url;
    await fixture.chrome.tabs.onUpdated.emit(tabId, { status: 'loading', url }, tab);
    const reply = await fixture.send({ type: 'GET_TASK' }, fixture.pageSender(tabId, url));
    assert.equal(reply.ok, true, reply.error);
    return reply.task;
  };
}

test('form login moves the learned workflow and proxy to the returning tab and finishes once', async (context) => {
  const fixture = await backgroundFixture({
    accountPatch: {
      proxyMode: 'custom',
      customProxy: { name: 'Fixture proxy', scheme: 'http', host: '127.0.0.1', port: 7890 },
    },
  });
  const task = await startBatch(fixture, context);
  const source = await submitFormLogin(fixture, task);
  const loadTarget = await openLoginTarget(fixture, task.tabId, 20);
  assert.equal(await loadTarget('https://auth.test/authorize'), null);
  assert.equal(fixture.session.proxyHolderTabId, task.tabId);
  const moved = await loadTarget('https://service.test/profile');
  assert.equal(moved.runId, task.runId);
  assert.equal(moved.tabId, 20);
  assert.equal(moved.stage, 'verify');
  assert.equal(moved.formCredentialsSubmitted, true);
  assert.equal(moved.identityConfirmed, false);
  assert.deepEqual(plain(moved.site.checkin), fixture.site.checkin);
  assert.equal(fixture.session.proxyHolderTabId, 20);
  assert.equal(fixture.tabs.has(task.tabId), false);
  assert.equal(fixture.session['task:10'], undefined);
  await fixture.chrome.tabs.onRemoved.emit(task.tabId);
  assert.equal(fixture.session.checkinQueue.active.tabId, 20);
  const result = { accountId: task.accountId, ok: true, message: '签到成功', steps: ['签到成功'] };
  const report = { type: 'TASK_RESULT', runId: task.runId, result };
  assert.equal((await fixture.send(report, source)).ok, false);
  const profile = fixture.pageSender(20);
  assert.equal(
    (await fixture.send({ type: 'CONFIRM_IDENTITY', runId: task.runId }, profile)).ok,
    true,
  );
  const saved = await fixture.send(
    { type: 'SAVE_WORKFLOW_ROUTE', runId: task.runId, index: 1 },
    profile,
  );
  assert.equal(saved.ok, true);
  const rewards = await loadTarget('https://service.test/rewards');
  assert.equal(rewards.workflowRouteIndex, 1);
  const rewardsPage = fixture.pageSender(20, 'https://service.test/rewards');
  const completed = await fixture.send(report, rewardsPage);
  assert.equal(completed.task.stage, 'logout');
  assert.equal((await fixture.send({ ...report, type: 'LOGOUT_RESULT' }, rewardsPage)).ok, true);
  await context.waitFor(() => assert.ok(fixture.session['task:11']));
  assert.equal(fixture.local.results.alice.ok, true);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.session['task:11'].accountId, 'bob');
  await fixture.services.checkinService.cancel(['bob']);
});

test('closing the form tab during navigation keeps the login task and cancellation stops the new tab', async (context) => {
  const fixture = await backgroundFixture();
  const task = await startBatch(fixture, context, ['alice']);
  await submitFormLogin(fixture, task);
  const loadTarget = await openLoginTarget(fixture, task.tabId, 20);
  fixture.tabs.delete(task.tabId);
  await fixture.chrome.tabs.onRemoved.emit(task.tabId);
  assert.equal((await loadTarget('https://service.test/profile')).runId, task.runId);
  const canceled = await fixture.send({ type: 'CANCEL_CHECKIN', accountIds: ['alice'] });
  assert.equal(canceled.ok, true);
  assert.equal(fixture.session['task:20'], undefined);
  assert.equal(fixture.session.checkinQueue.active, undefined);
  assert.equal(fixture.local.results?.alice, undefined);
});

test('a page opened before login, an unrelated tab and a canceled login cannot claim the task', async (context) => {
  const fixture = await backgroundFixture();
  const task = await startBatch(fixture, context, ['alice']);
  const loadHelp = await openLoginTarget(fixture, task.tabId, 20);
  await submitFormLogin(fixture, task);
  assert.equal(await loadHelp('https://service.test/help'), null);
  const unrelated = {
    id: 21,
    windowId: 1,
    openerTabId: task.tabId,
    url: 'https://service.test/profile',
  };
  fixture.tabs.set(unrelated.id, unrelated);
  await fixture.chrome.tabs.onCreated.emit(unrelated);
  assert.equal((await fixture.send({ type: 'GET_TASK' }, fixture.pageSender(21))).task, null);
  assert.equal(fixture.session.checkinQueue.active.tabId, task.tabId);
  const loadTarget = await openLoginTarget(fixture, task.tabId, 22);
  await fixture.send({ type: 'CANCEL_CHECKIN', accountIds: ['alice'] });
  assert.equal(await loadTarget('https://service.test/profile'), null);
});

test('tab creation and updates transfer an authorization task, and closing it advances the queue', async (testContext) => {
  const fixture = await backgroundFixture({
    accountPatch: {
      loginMethod: 'github',
      githubUsername: 'alice-github',
      githubPassword: 'github-password',
    },
  });
  const task = await startBatch(fixture, testContext);
  const child = {
    id: 20,
    openerTabId: task.tabId,
    windowId: 1,
    url: 'https://unrelated.test/welcome',
  };
  fixture.tabs.set(child.id, child);
  await fixture.chrome.tabs.onCreated.emit(child);
  assert.equal(await fixture.services.checkinService.getTask(child.id), null);
  assert.equal((await fixture.services.checkinService.getActiveTask()).tabId, task.tabId);
  child.url = 'https://github.com/login';
  await fixture.chrome.tabs.onUpdated.emit(child.id, { status: 'loading', url: child.url }, child);
  await testContext.waitFor(() => {
    assert.ok(fixture.session['task:20']);
    assert.equal(fixture.session.checkinQueue.active.tabId, child.id);
  });
  assert.equal(await fixture.services.checkinService.getTask(task.tabId), null);
  assert.equal((await fixture.services.checkinService.getActiveTask()).tabId, child.id);
  assert.equal((await fixture.services.checkinService.getTask(child.id)).runId, task.runId);
  const nextChild = { ...child, id: 21, openerTabId: child.id };
  fixture.tabs.set(nextChild.id, nextChild);
  await fixture.services.checkinService.handleCreatedTab(nextChild);
  assert.equal((await fixture.services.checkinService.getActiveTask()).tabId, nextChild.id);
  assert.equal(
    (await fixture.services.checkinService.getTask(nextChild.id)).githubUsername,
    'alice-github',
  );
  await fixture.chrome.tabs.onRemoved.emit(task.tabId);
  await new Promise(setImmediate);
  assert.equal((await fixture.services.checkinService.getActiveTask()).tabId, nextChild.id);
  fixture.tabs.delete(nextChild.id);
  await fixture.chrome.tabs.onRemoved.emit(nextChild.id);
  await testContext.waitFor(() => assert.ok(fixture.session['task:11']));
  assert.equal(fixture.local.results.alice.ok, false);
  assert.match(fixture.local.results.alice.message, /标签页被关闭/);
  assert.equal((await fixture.services.checkinService.getActiveTask()).accountId, 'bob');
  await fixture.services.checkinService.cancel(['bob']);
});

test('top-frame navigation failure releases the real proxy lease before the next account starts', async (testContext) => {
  const fixture = await backgroundFixture({
    accountPatch: {
      proxyMode: 'custom',
      customProxy: { name: 'Fixture proxy', scheme: 'http', host: '127.0.0.1', port: 7890 },
    },
  });
  const task = await startBatch(fixture, testContext);
  assert.equal(task.usesExtensionProxy, true);
  assert.equal(fixture.session.proxyHolderTabId, task.tabId);
  assert.equal(fixture.proxy.value.mode, 'fixed_servers');
  const navigationError = {
    tabId: task.tabId,
    frameId: 1,
    error: 'net::ERR_PROXY_CONNECTION_FAILED',
  };
  await fixture.services.checkinService.handleNavigationError(navigationError);
  assert.equal((await fixture.services.checkinService.getTask(task.tabId)).runId, task.runId);
  await fixture.chrome.webNavigation.onErrorOccurred.emit({ ...navigationError, frameId: 0 });
  await testContext.waitFor(() => assert.ok(fixture.session['task:11']));
  assert.equal(await fixture.services.checkinService.getTask(task.tabId), null);
  assert.equal(fixture.local.results.alice.ok, false);
  assert.match(fixture.local.results.alice.message, /127\.0\.0\.1:7890.*没有程序在监听/);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
  assert.equal(fixture.proxy.value.mode, 'system');
  assert.ok(fixture.proxy.clears > 0);
  assert.equal((await fixture.services.checkinService.getActiveTask()).accountId, 'bob');
  assert.equal((await fixture.services.checkinService.getTask(11)).usesExtensionProxy, false);
  await fixture.services.checkinService.cancel(['bob']);
});

test('the registered watchdog alarm ends an expired task and preserves the pending account', async (testContext) => {
  const fixture = await backgroundFixture();
  const task = await startBatch(fixture, testContext);
  const alarmName = 'checkin-queue-watchdog';
  assert.deepEqual(fixture.alarms.get(alarmName), { periodInMinutes: 1 });
  fixture.alarms.delete(alarmName);
  await fixture.services.checkinService.createWatchdogAlarm();
  assert.deepEqual(fixture.alarms.get(alarmName), { periodInMinutes: 1 });
  fixture.advanceTime(600001);
  await fixture.services.checkinService.handleAlarm({ name: 'unrelated-alarm' });
  assert.equal((await fixture.services.checkinService.getActiveTask()).tabId, task.tabId);
  await fixture.chrome.alarms.onAlarm.emit({ name: alarmName });
  await testContext.waitFor(() => assert.ok(fixture.session['task:11']));
  assert.equal(await fixture.services.checkinService.getTask(task.tabId), null);
  assert.equal(fixture.local.status['alice:2026-12-14'], 'failed');
  assert.equal(fixture.local.results.alice.ok, false);
  assert.match(fixture.local.results.alice.message, /10 分钟/);
  const queue = await fixture.services.checkinService.getQueue();
  assert.equal(queue.active.accountId, 'bob');
  assert.deepEqual(plain(queue.pendingAccountIds), []);
  await fixture.services.checkinService.cancel(['bob']);
});
