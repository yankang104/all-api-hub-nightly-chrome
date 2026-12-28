const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { test } = require('node:test');
const esbuild = require('esbuild');

const workspace = path.resolve(__dirname, '..');
const backgroundSource = esbuild.buildSync({
  stdin: {
    contents: `
      import './src/entries/background-entry.js';
      export { checkinService } from './src/modules/checkin/service.js';
    `,
    resolveDir: workspace,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

async function learningNavigationFixture() {
  const site = {
    id: 'navigation-site',
    name: 'Navigation Site',
    loginUrl: 'https://navigation.test/login',
    selectors: {},
    checkin: { method: 'auto' },
  };
  const local = {
    sites: [site],
    accounts: [{ id: 'alice', siteId: site.id, username: 'alice' }],
  };
  const session = {};
  const pageUrls = new Map([[1, site.loginUrl]]);
  const messages = [];
  const warnings = [];
  function event() {
    const listeners = new Set();
    return {
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
      emit: (...args) => Promise.all([...listeners].map((listener) => listener(...args))),
    };
  }
  function storageArea(data) {
    return {
      async get(keys) {
        if (keys == null) return structuredClone(data);
        if (typeof keys === 'string') return { [keys]: structuredClone(data[keys]) };
        if (Array.isArray(keys))
          return Object.fromEntries(keys.map((key) => [key, structuredClone(data[key])]));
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
      getURL: (name) => `chrome-extension://test-extension/${name}`,
      getManifest: () => ({ version: '0.2.3' }),
      sendMessage: async () => ({ ok: true }),
      onInstalled: event(),
      onStartup: event(),
      onMessage: event(),
      openOptionsPage: async () => {},
    },
    alarms: { create: async () => {}, clear: async () => true, onAlarm: event() },
    proxy: {
      settings: {
        set: async () => {},
        get: async () => ({
          value: { mode: 'system' },
          levelOfControl: 'controlled_by_this_extension',
        }),
        clear: async () => {},
      },
    },
    tabs: {
      get: async (id) => ({ id, windowId: 1, url: pageUrls.get(id) }),
      query: async () => [],
      remove: async () => {},
      async sendMessage(tabId, request, options) {
        messages.push(structuredClone({ tabId, request, options }));
        return { ok: true };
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
      onCreatedNavigationTarget: event(),
      onErrorOccurred: event(),
      getAllFrames: async ({ tabId }) => [{ frameId: 0, url: pageUrls.get(tabId) }],
    },
    webRequest: { onAuthRequired: event() },
    cookies: { getAll: async () => [], getAllCookieStores: async () => [] },
  };
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    chrome,
    console: { ...console, warn: (...details) => warnings.push(details) },
    URL,
    Blob,
    TextEncoder,
    TextDecoder,
    AbortController,
    crypto: webcrypto,
    setTimeout: (...args) => {
      const timer = setTimeout(...args);
      timer.unref();
      return timer;
    },
    clearTimeout,
    setInterval: (...args) => {
      const timer = setInterval(...args);
      timer.unref();
      return timer;
    },
    clearInterval,
  });
  vm.runInContext(backgroundSource, context, { timeout: 10000 });
  await module.exports.checkinService.waitForRecovery();
  session['learn:1'] = {
    tabId: 1,
    runId: 'learn-navigation',
    accountId: 'alice',
    siteId: site.id,
    kind: 'both',
    createdAt: Date.now(),
    events: [{ type: 'click', selector: '#login', path: '/login', at: 1 }],
  };
  async function updateTab(tabId, changeInfo, url) {
    pageUrls.set(tabId, url);
    await chrome.tabs.onUpdated.emit(tabId, changeInfo, { id: tabId, url });
  }
  function openTarget(sourceTabId, tabId) {
    pageUrls.set(tabId, 'about:blank');
    return chrome.webNavigation.onCreatedNavigationTarget.emit({
      sourceTabId,
      tabId,
      sourceFrameId: 0,
    });
  }
  function closeTab(tabId) {
    pageUrls.delete(tabId);
    return chrome.tabs.onRemoved.emit(tabId);
  }
  function send(tabId, request) {
    const url = pageUrls.get(tabId);
    const sender = { id: chrome.runtime.id, frameId: 0, url, tab: { id: tabId, url } };
    return new Promise((resolve) => chrome.runtime.onMessage.emit(request, sender, resolve));
  }
  return { session, messages, warnings, updateTab, openTarget, closeTab, send, chrome };
}

test('learning navigation: completing the login redirect reconnects the same learning session', async () => {
  const fixture = await learningNavigationFixture();
  const beforeNavigation = structuredClone(fixture.session['learn:1']);
  await fixture.updateTab(1, { status: 'loading' }, 'https://navigation.test/profile');
  assert.equal(fixture.messages.length, 0);
  await fixture.updateTab(1, { status: 'complete' }, 'https://navigation.test/profile');
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].tabId, 1);
  assert.equal(fixture.messages[0].request.type, 'LEARN_MODE');
  assert.deepEqual(fixture.messages[0].request.learning, beforeNavigation);
  assert.deepEqual(fixture.session['learn:1'], beforeNavigation);
});

test('learning navigation: a tab without a learning session does not start learning', async () => {
  const fixture = await learningNavigationFixture();
  await fixture.updateTab(2, { status: 'complete' }, 'https://navigation.test/profile');
  assert.equal(fixture.messages.length, 0);
  assert.equal(fixture.session['learn:2'], undefined);
});

test('learning navigation: leaving the site does not start recording another site', async () => {
  const fixture = await learningNavigationFixture();
  const beforeNavigation = structuredClone(fixture.session['learn:1']);
  await fixture.updateTab(1, { status: 'complete' }, 'https://another.test/profile');
  assert.equal(fixture.messages.length, 0);
  assert.deepEqual(fixture.session['learn:1'], beforeNavigation);
});

test('learning navigation: the new page keeps the last login action and records the next click', async () => {
  const fixture = await learningNavigationFixture();
  const source = fixture.session['learn:1'];
  source.recordedProfilePath = '/account';
  fixture.session.proxyHolderTabId = 1;
  const sendMessage = fixture.chrome.tabs.sendMessage;
  fixture.chrome.tabs.sendMessage = async (tabId, request, options) => {
    await sendMessage(tabId, request, options);
    if (request.type !== 'FLUSH_LEARNING') return { ok: true };
    const saved = await fixture.send(tabId, {
      type: 'LEARN_EVENT',
      runId: source.runId,
      event: { type: 'login-state', status: 'authenticated', path: '/login', at: 2 },
    });
    assert.equal(saved.ok, true);
    return { ok: true, challengeSeen: true, unlearnedNotes: ['手动验证'] };
  };
  await fixture.openTarget(1, 2);
  await fixture.updateTab(2, { status: 'loading' }, 'https://navigation.test/profile');
  const reply = await fixture.send(2, { type: 'GET_TASK' });
  const moved = fixture.session['learn:2'];
  assert.deepEqual(structuredClone(reply.feature.learningSession), moved);
  assert.equal(moved.tabId, 2);
  assert.equal(moved.runId, source.runId);
  assert.equal(moved.recordedProfilePath, '/account');
  assert.equal(moved.challengeSeen, true);
  assert.deepEqual(moved.unlearnedNotes, ['手动验证']);
  assert.equal(fixture.session['learn:1'], undefined);
  assert.equal(fixture.session.proxyHolderTabId, 2);
  assert.equal(fixture.messages[1].tabId, 1);
  assert.deepEqual(fixture.messages[1].request, { type: 'LEARN_MODE', learning: null });
  await fixture.updateTab(2, { status: 'complete' }, 'https://navigation.test/profile');
  assert.deepEqual(fixture.messages.at(-1).request.learning, moved);
  const click = {
    type: 'LEARN_EVENT',
    runId: source.runId,
    event: { type: 'click', selector: '#checkin', label: '签到', path: '/profile', at: 3 },
  };
  assert.equal((await fixture.send(1, click)).ok, false);
  await fixture.closeTab(1);
  assert.equal((await fixture.send(2, click)).ok, true);
  assert.deepEqual(
    fixture.session['learn:2'].events.map((event) => event.at),
    [1, 2, 3],
  );
  await fixture.closeTab(2);
  assert.equal(fixture.session['learn:2'], undefined);
  assert.equal(fixture.session.proxyHolderTabId, undefined);
});

test('learning navigation: an authorization popup resumes only after returning to the site', async () => {
  const fixture = await learningNavigationFixture();
  await fixture.openTarget(1, 2);
  await fixture.updateTab(2, { status: 'complete' }, 'about:blank');
  await fixture.updateTab(2, { status: 'complete' }, 'https://auth.test/login');
  assert.equal((await fixture.send(2, { type: 'GET_TASK' })).feature, undefined);
  assert.equal(fixture.messages.length, 0);
  assert.equal(fixture.session['learn:2'], undefined);
  await fixture.updateTab(2, { status: 'complete' }, 'https://navigation.test/profile');
  assert.equal(fixture.messages.at(-1).tabId, 2);
  assert.equal(fixture.messages.at(-1).request.learning.runId, 'learn-navigation');
  assert.equal(fixture.session['learn:1'], undefined);
});

test('learning navigation: closing the original tab during loading keeps the pending recording', async () => {
  const fixture = await learningNavigationFixture();
  await fixture.openTarget(1, 2);
  await fixture.closeTab(1);
  await fixture.updateTab(2, { status: 'complete' }, 'https://navigation.test/profile');
  assert.equal(fixture.messages.at(-1).request.learning.runId, 'learn-navigation');
  assert.equal(fixture.session['learn:2'].events[0].selector, '#login');
});

test('learning navigation: a failed flush keeps the recorder on the original page', async () => {
  const fixture = await learningNavigationFixture();
  const source = structuredClone(fixture.session['learn:1']);
  const sendMessage = fixture.chrome.tabs.sendMessage;
  fixture.chrome.tabs.sendMessage = async (tabId, request, options) => {
    if (request.type === 'FLUSH_LEARNING') return { ok: false, error: '登录动作写入失败' };
    return sendMessage(tabId, request, options);
  };
  await fixture.openTarget(1, 2);
  await fixture.updateTab(2, { status: 'complete' }, 'https://navigation.test/profile');
  assert.deepEqual(fixture.warnings, [['学习未切换到新标签页', '登录动作写入失败']]);
  assert.deepEqual(fixture.session['learn:1'], source);
  assert.equal(fixture.session['learn:2'], undefined);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].tabId, 1);
  assert.deepEqual(fixture.messages[0].request, { type: 'LEARN_MODE', learning: source });
});

test('learning navigation: closing a popup or canceling learning disconnects pending tabs', async () => {
  const fixture = await learningNavigationFixture();
  await fixture.openTarget(1, 2);
  await fixture.closeTab(2);
  assert.equal(fixture.session['learn:1'].runId, 'learn-navigation');
  await fixture.openTarget(1, 3);
  const sender = {
    id: fixture.chrome.runtime.id,
    url: fixture.chrome.runtime.getURL('options.html'),
  };
  const canceled = await new Promise((resolve) =>
    fixture.chrome.runtime.onMessage.emit(
      { type: 'CANCEL_LEARNING', accountId: 'alice' },
      sender,
      resolve,
    ),
  );
  assert.equal(canceled.ok, true);
  await fixture.updateTab(3, { status: 'complete' }, 'https://navigation.test/profile');
  assert.equal(fixture.session['learn:3'], undefined);
  assert.equal(fixture.messages.length, 1);
  assert.equal(fixture.messages[0].request.learning, null);
});
