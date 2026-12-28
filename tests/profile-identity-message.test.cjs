const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const esbuild = require('esbuild');

const accounts = esbuild.build({
  entryPoints: [path.resolve(__dirname, '../src/modules/accounts/service.js')],
  platform: 'node',
  format: 'cjs',
  bundle: true,
  write: false,
  plugins: [
    {
      name: 'local-profile-text',
      setup(build) {
        build.onResolve({ filter: /\/profile-ocr\.js$/ }, () => ({
          path: 'ocr',
          namespace: 'fixture',
        }));
        build.onLoad({ filter: /^ocr$/, namespace: 'fixture' }, () => ({
          contents: 'export const recognizeProfileText = globalThis.recognizeProfileText;',
        }));
      },
    },
  ],
});

async function profileFixture({ learning = false, devicePixelRatio = 1 } = {}) {
  const page = 'https://member.test/app#/me';
  const sender = { id: 'extension', frameId: 0, tab: { id: 7 }, url: page };
  const task = { tabId: 7, runId: 'profile-run' };
  const request = {
    type: 'READ_PROFILE_SCREENSHOT',
    runId: task.runId,
    path: '/app#/me',
    devicePixelRatio,
  };
  const currentTab = { url: page };
  const commands = [];
  const chrome = {
    runtime: { id: 'extension' },
    tabs: {
      get(tabId) {
        assert.equal(tabId, 7);
        return currentTab;
      },
    },
    debugger: {
      attach(target) {
        commands.push(['attach', target.tabId]);
      },
      sendCommand(target, command, options) {
        commands.push([command, target.tabId, options.captureBeyondViewport]);
        return { data: btoa('local profile image') };
      },
      detach(target) {
        commands.push(['detach', target.tabId]);
      },
    },
  };
  const context = vm.createContext({
    module: { exports: {} },
    chrome,
    URL,
    Blob,
    atob,
    TextEncoder,
    TextDecoder,
    async createImageBitmap(blob) {
      assert.equal(await blob.text(), 'local profile image');
      return { width: 1280, height: 720, close: () => commands.push(['close']) };
    },
    OffscreenCanvas: class {
      getContext() {
        return {
          drawImage() {},
          getImageData(left, top, width, height) {
            return { width, height };
          },
        };
      }
    },
    recognizeProfileText(image) {
      commands.push(['read', image.width, image.height]);
      return '个人资料\n用户 ID: 3693\n其他用户\n用户 ID: 8899';
    },
  });
  vm.runInContext((await accounts).outputFiles[0].text, context);
  const { configureAccountServiceDependencies, handleAccountsMessage } = context.module.exports;
  const isMemberPage = (url) => new URL(url).origin === 'https://member.test';
  configureAccountServiceDependencies({
    learning: {
      getSessionForTab: () => (learning ? task : null),
      ownsSessionPage: (session, source) => isMemberPage(source.url),
    },
    tasks: {
      getTask: () => task,
      ownsTaskPage: (checkin, url) => isMemberPage(url),
    },
  });
  return {
    chrome,
    currentTab,
    commands,
    read: (message, source) =>
      handleAccountsMessage({ ...request, ...message }, { ...sender, ...source }),
  };
}

for (const learning of [true, false]) {
  test(`profile screenshot: ${learning ? 'learning' : 'check-in'} reads only its task viewport and returns only the account`, async () => {
    const fixture = await profileFixture({ learning, devicePixelRatio: learning ? 1 : 2 });
    const reply = await fixture.read({ tabId: 88 });
    assert.deepEqual(structuredClone(reply), {
      ok: true,
      identity: { userId: '3693', source: 'visible', evidence: 'screenshot' },
    });
    assert.deepEqual(fixture.commands, [
      ['attach', 7],
      ['Page.captureScreenshot', 7, false],
      ['detach', 7],
      ['close'],
      learning ? ['read', 2560, 1440] : ['read', 1280, 720],
    ]);
  });
}

test('profile screenshot: foreign frames, changed routes and stale runs never capture a page', async () => {
  const fixture = await profileFixture();
  for (const source of [
    { frameId: 1 },
    { id: 'another-extension' },
    { url: 'https://other.test/app#/me' },
    { tab: { id: 8 } },
  ])
    assert.equal((await fixture.read({}, source)).ok, false);
  assert.equal((await fixture.read({ runId: 'old-run' })).ok, false);
  assert.equal((await fixture.read({ path: '/app#/other' })).ok, false);
  assert.deepEqual(fixture.commands, []);
  fixture.currentTab.url = 'https://member.test/app#/login';
  await assert.rejects(fixture.read(), /已切换/);
  assert.deepEqual(fixture.commands, [
    ['attach', 7],
    ['detach', 7],
  ]);
});

test('profile screenshot: capture errors release the debugger and reach the message dispatcher', async () => {
  const fixture = await profileFixture();
  fixture.chrome.debugger.sendCommand = async () => {
    throw Error('Screenshot failed');
  };
  await assert.rejects(fixture.read(), /Screenshot failed/);
  assert.deepEqual(fixture.commands, [
    ['attach', 7],
    ['detach', 7],
  ]);
});
