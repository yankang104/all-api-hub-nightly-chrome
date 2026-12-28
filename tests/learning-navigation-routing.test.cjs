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
  const tabUpdateListeners = [];
  const messages = [];
  const event = () => ({ addListener() {}, removeListener() {} });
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
      onUpdated: { addListener: (listener) => tabUpdateListeners.push(listener) },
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
    console,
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
    await Promise.all(
      tabUpdateListeners.map((listener) => listener(tabId, changeInfo, { id: tabId, url })),
    );
  }
  return { session, messages, updateTab };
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
