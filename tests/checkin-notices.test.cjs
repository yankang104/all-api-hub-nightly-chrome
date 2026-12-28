const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const esbuild = require('esbuild');

const bundle = esbuild.buildSync({
  stdin: {
    contents: `
      import { initializeContentModules } from './src/shared/content-runtime.js';
      import { createSharedAutoContent } from './src/shared/content-support.js';
      import { createCheckinAutoContent } from './src/modules/checkin/content.js';
      import { createLearningAutoContent } from './src/modules/learning/content.js';
      import { createSliderAutoContent } from './src/modules/slider/content.js';
      export function createRuntime() {
        const scope = Object.create(null);
        initializeContentModules({
          shared: createSharedAutoContent(scope),
          checkin: createCheckinAutoContent(scope),
          learning: createLearningAutoContent(scope),
          slider: createSliderAutoContent(scope),
        });
        return scope;
      }
    `,
    resolveDir: path.resolve(__dirname, '..'),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

function noticePage({ title, text = '', buttons = [], field = '', outside = false, iconLabel }) {
  const actions = [];
  const controls = buttons.map((label) => ({
    tagName: 'BUTTON',
    children: [],
    get isConnected() {
      return dialog.isConnected;
    },
    getBoundingClientRect: () => ({ top: 20, left: 20, width: 60, height: 20 }),
    innerText: label,
    textContent: label,
    getAttribute: (name) => (name === 'aria-label' && !label ? iconLabel : null),
    matches: () => false,
    closest: (selector) => (outside ? null : dialog.closest(selector)),
  }));
  const dialog = {
    tagName: 'DIV',
    isConnected: true,
    children: controls,
    innerText: [title, text, ...buttons].join('\n'),
    getAttribute: (name) => (name === 'role' ? 'dialog' : null),
    matches: (selector) => selector.includes('[role="dialog"]'),
    closest: (selector) => (dialog.matches(selector) ? dialog : null),
    contains: (element) => element === dialog || controls.includes(element),
    querySelectorAll: (selector) => (selector.includes('button') ? controls : []),
    querySelector(selector) {
      if (selector.includes('h1')) return { innerText: title, textContent: title };
      if (field && selector.includes(field)) return { tagName: field.toUpperCase() };
      return null;
    },
  };
  const visibleDialogs = () => (dialog.isConnected && !outside ? [dialog] : []);
  const document = {
    body: {
      isConnected: true,
      get innerText() {
        return visibleDialogs()[0]?.innerText ?? '';
      },
      querySelectorAll: visibleDialogs,
      get children() {
        return visibleDialogs();
      },
      closest: () => null,
    },
    querySelectorAll: visibleDialogs,
    querySelector: () => visibleDialogs()[0] ?? null,
    activeElement: null,
  };
  const module = { exports: {} };
  vm.runInNewContext(bundle, {
    module,
    exports: module.exports,
    document,
    window: { innerHeight: 768, innerWidth: 1366 },
    Event,
    URL,
    console,
    location: new URL('https://notice.test/checkin'),
  });
  const scope = module.exports.createRuntime();
  scope.Ft = () => visibleDialogs()[0] ?? null;
  scope.Lt = () => [dialog];
  scope.It = (element) => element.isConnected;
  scope.O = scope.It;
  scope.dt = scope.It;
  scope.z = (root) => (root === dialog ? controls : []);
  scope.xe = (selector, root) => (root === dialog ? [] : visibleDialogs());
  const findDismissals = scope.qt;
  scope.qt = () =>
    dialog.isConnected
      ? controls.map((element) => ({ element, scope: outside ? element : dialog, selector: null }))
      : [];
  scope.w = async () => {};
  scope.M = async (button) => {
    actions.push(button.innerText);
    dialog.isConnected = false;
    return 'dom';
  };
  scope.Ye = () => {
    actions.push('Escape');
    dialog.isConnected = false;
  };
  return { actions, scope, dialog, controls, findDismissals, close: () => scope.Qt({}, []) };
}

test('ordinary notice: an empty page avoids scanning site controls for dismiss buttons', () => {
  const page = noticePage({ title: '公告' });
  page.dialog.isConnected = false;
  const queries = [];
  page.scope.xe = (selector) => {
    queries.push(selector);
    return [];
  };
  assert.equal(page.findDismissals(['#close-announcement']).length, 0);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /dialog/);
});

test('ordinary notice: the page becomes ready during loading without logging empty scans', async () => {
  const page = noticePage({ title: '公告', buttons: ['关闭公告'] });
  page.dialog.isConnected = false;
  let waited = 0;
  page.scope.w = async (milliseconds) => {
    waited += milliseconds;
  };
  page.scope.On = () => waited >= 250;
  page.scope.ar = () => false;
  const logs = [];
  await page.scope.Qt({}, logs, { waitForAppear: true });
  await page.scope.Qt({}, logs);
  assert.equal(waited, 500);
  assert.deepEqual(logs, []);
  assert.deepEqual(page.actions, []);
});

test('ordinary notice: a visible login dialog needs no extra wait for an announcement', async () => {
  const page = noticePage({ title: '登录', buttons: ['关闭'], field: 'input' });
  let waited = 0;
  page.scope.w = async (milliseconds) => {
    waited += milliseconds;
  };
  const result = await page.scope.Qt({}, [], { waitForAppear: true });
  assert.equal(result.keptFunctional, 1);
  assert.equal(waited, 0);
  assert.deepEqual(page.actions, []);
});

test('ordinary notice: a notice that appears during the brief page-ready wait is closed', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['关闭公告'] });
  page.dialog.isConnected = false;
  const waits = [];
  page.scope.w = async (milliseconds) => {
    waits.push(milliseconds);
    if (waits.length === 1) page.dialog.isConnected = true;
  };
  page.scope.On = () => true;
  const result = await page.scope.Qt({}, [], { waitForAppear: true });
  assert.equal(waits[0], 250);
  assert.equal(result.closed, 1);
  assert.equal(result.blocked, false);
  assert.deepEqual(page.actions, ['关闭公告']);
});

test('ordinary notice: a later workflow step closes an announcement after an empty page', async () => {
  const page = noticePage({ title: '最新公告', buttons: ['关闭公告'] });
  const logs = [];
  page.dialog.isConnected = false;
  await page.scope.U({}, logs);
  assert.deepEqual(logs, []);
  page.dialog.isConnected = true;
  await page.scope.U({}, logs);
  assert.deepEqual(page.actions, ['关闭公告']);
  assert.equal(page.dialog.isConnected, false);
});

for (const [title, button] of [
  ['系统公告', '今日关闭'],
  ['更新通知', '我知道了'],
  ['Announcement', 'Close'],
]) {
  test(`ordinary notice: ${title} uses its dismiss button`, async () => {
    const page = noticePage({ title, buttons: [button] });
    const result = await page.close();
    assert.deepEqual(page.actions, [button]);
    assert.equal(result.closed, 1);
    assert.equal(result.blocked, false);
  });
}

for (const scenario of [
  { title: '登录', buttons: ['我知道了'], field: 'input' },
  { title: '公告', buttons: ['今日关闭'], field: 'textarea' },
  { title: '通知', buttons: ['关闭', '同意并授权'] },
  { title: '條款更新通知', buttons: ['拒絕', '同意並繼續'] },
  { title: 'Announcement', buttons: ['Authorize', 'Close'] },
  { title: '系统公告', buttons: ['已阅读并同意'] },
  { title: '公告', buttons: ['', '今日关闭'], iconLabel: '授权' },
  { title: '安全验证', buttons: ['×'] },
  { title: '通知', text: '请拖动滑块完成验证', buttons: ['我知道了'] },
  { title: '公告', buttons: ['关闭通知'], field: 'iframe' },
  { title: '公告', buttons: ['我知道了', '领取奖励'] },
  { title: '奖励到账', buttons: ['关闭'] },
  { title: '删除账号', buttons: ['确定', '取消'] },
  { title: '未知操作', buttons: [] },
  { title: '授权确认', buttons: ['我知道了'], outside: true },
]) {
  test(`ordinary notice: keep ${scenario.title} ${scenario.buttons.join(' ')}`, async () => {
    const page = noticePage(scenario);
    const result = await page.close();
    assert.deepEqual(page.actions, []);
    assert.equal(result.closed, 0);
    assert.equal(result.blocked, !scenario.outside);
  });
}

test('ordinary notice: ignore a non-dismissal control matched by a broad site selector', async () => {
  const page = noticePage({ title: '网站公告', buttons: ['查看详情', '关闭公告'] });
  await page.close();
  assert.deepEqual(page.actions, ['关闭公告']);
});

function noticeWithCommunityLink() {
  const page = noticePage({ title: '网站公告', buttons: ['X', 'Discord', '关闭'] });
  const [communityLink] = page.controls;
  communityLink.tagName = 'A';
  communityLink.href = 'https://x.test/community';
  communityLink.closest = (selector) =>
    selector.includes('a[href]') ? communityLink : page.dialog.closest(selector);
  return page;
}

test('ordinary notice: ignore the X community link and close the notice', async () => {
  const page = noticeWithCommunityLink();
  await page.close();
  assert.deepEqual(page.actions, ['关闭']);
});

test('ordinary notice: a login help link does not prevent dismissal', async () => {
  const page = noticePage({
    title: '系统公告',
    buttons: ['为什么 GitHub 登录失败？', 'Discord', '关闭公告'],
  });
  await page.close();
  assert.deepEqual(page.actions, ['关闭公告']);
});

test('ordinary notice: a real provider sign-in action keeps the dialog open', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['使用 GitHub 登录', '关闭公告'] });
  const result = await page.close();
  assert.equal(result.blocked, true);
  assert.deepEqual(page.actions, []);
});

test('ordinary notice: a notice with no dismiss button can receive Escape', async () => {
  const page = noticePage({ title: '公告', text: '周日维护' });
  const result = await page.close();
  assert.deepEqual(page.actions, ['Escape']);
  assert.equal(result.blocked, false);
});

test('ordinary notice: a maintenance message can mention login and check-in', async () => {
  const page = noticePage({
    title: '系统公告',
    text: '维护期间登录和签到服务暂停',
    buttons: [''],
    iconLabel: 'Close',
  });
  await page.close();
  assert.deepEqual(page.actions, ['']);
});

function learnedNoticeReplay(
  page,
  { selector = 'text=关闭', fingerprint, checkinMissing = false } = {},
) {
  const { scope, dialog, controls, actions } = page;
  const logs = [];
  const located = [];
  const checkinButton = {
    isConnected: true,
    getBoundingClientRect: () => ({ top: 50, left: 50, width: 90, height: 20 }),
  };
  let submitted = false;
  const dismiss = scope.M;
  scope.D = (requested) =>
    requested === selector && dialog.isConnected ? (controls[0] ?? null) : null;
  scope.yd = async (requested) => {
    located.push(requested);
    if (requested === '#checkin') return checkinMissing ? null : checkinButton;
    return scope.D(requested);
  };
  scope.B = async () => null;
  scope.Fd = (element) => element;
  scope.Zu = (element) => element === checkinButton;
  scope.Jd = async () => submitted;
  scope.M = async (element) => {
    if (element !== checkinButton) return dismiss(element);
    submitted = true;
    actions.push('立即签到');
    return 'dom';
  };
  return {
    logs,
    located,
    run: (callbacks = {}) =>
      scope.executeWorkflowCheckin(
        { loginUrl: 'https://notice.test/login', checkin: { method: 'workflow' } },
        {
          workflow: {
            steps: [
              { type: 'click', selector, ...(fingerprint ? { fingerprint } : {}) },
              { type: 'click', selector: '#checkin', timeoutMs: 0 },
              { type: 'assert', text: ['签到成功'], result: 'success', timeoutMs: 0 },
            ],
          },
        },
        logs,
        callbacks,
      ),
  };
}

for (const recorded of [
  { selector: 'text=关闭', fingerprint: { tag: 'button', text: '关闭' } },
  { selector: '#old-notice-close', fingerprint: { tag: 'button', aria: 'Close' } },
  { selector: '.semi-modal-close' },
]) {
  test(`notice replay: an absent notice skips ${recorded.selector} and reaches check-in`, async () => {
    const page = noticePage({ title: '系统公告', buttons: ['关闭'] });
    page.dialog.isConnected = false;
    const replay = learnedNoticeReplay(page, recorded);
    const result = await replay.run();
    assert.equal(result.status, 'success');
    assert.deepEqual(page.actions, ['立即签到']);
    assert.deepEqual(replay.located, ['#checkin']);
    assert.match(replay.logs.join('\n'), /当前没有待关闭的公告，跳过已保存的关闭步骤/);
  });
}

test('notice replay: automatic cleanup before the recorded click does not block check-in', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['关闭'] });
  const replay = learnedNoticeReplay(page);
  const result = await replay.run({
    async workflowCheckpoint({ phase }) {
      if (phase === 'before') await page.close();
    },
  });
  assert.equal(result.status, 'success');
  assert.deepEqual(page.actions, ['关闭', '立即签到']);
  assert.deepEqual(replay.located, ['#checkin']);
});

test('notice replay: a visible announcement is dismissed through notice cleanup', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['关闭'] });
  const replay = learnedNoticeReplay(page);
  const result = await replay.run();
  assert.equal(result.status, 'success');
  assert.deepEqual(page.actions, ['关闭', '立即签到']);
  assert.deepEqual(replay.located, ['#checkin']);
  assert.match(replay.logs.join('\n'), /工作流已完成公告关闭步骤/);
});

test('notice replay: a recorded X close button cannot open a community link', async () => {
  const page = noticeWithCommunityLink();
  const replay = learnedNoticeReplay(page, { selector: 'text=X' });
  const result = await replay.run();
  assert.equal(result.status, 'success');
  assert.deepEqual(page.actions, ['关闭', '立即签到']);
});

test('notice replay: a changed announcement button can still dismiss the notice', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['我知道了'] });
  const replay = learnedNoticeReplay(page);
  page.scope.D = () => null;
  const result = await replay.run();
  assert.equal(result.status, 'success');
  assert.deepEqual(page.actions, ['我知道了', '立即签到']);
  assert.deepEqual(replay.located, ['#checkin']);
});

test('notice replay: a functional dialog keeps its explicitly recorded close action', async () => {
  const page = noticePage({ title: '签到规则', buttons: ['关闭'] });
  const replay = learnedNoticeReplay(page);
  const result = await replay.run();
  assert.equal(result.status, 'success');
  assert.deepEqual(page.actions, ['关闭', '立即签到']);
  assert.deepEqual(replay.located, ['text=关闭', '#checkin']);
  assert.doesNotMatch(replay.logs.join('\n'), /跳过已保存的关闭步骤/);
});

test('notice replay: an existing reward receipt remains visible and prevents a second submission', async () => {
  const page = noticePage({ title: '奖励到账', buttons: ['关闭'] });
  const replay = learnedNoticeReplay(page);
  const result = await replay.run();
  assert.equal(result.status, 'already');
  assert.deepEqual(page.actions, []);
  assert.deepEqual(replay.located, []);
});

test('notice replay: skipping a missing notice does not skip a missing check-in action', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['关闭'] });
  page.dialog.isConnected = false;
  const replay = learnedNoticeReplay(page, { checkinMissing: true });
  const result = await replay.run();
  assert.equal(result.status, 'failed');
  assert.match(result.message, /找不到可点击元素: #checkin/);
  assert.deepEqual(page.actions, []);
});

test('notice replay: an announcement that remains blocked fails without submitting check-in', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['关闭'] });
  const replay = learnedNoticeReplay(page);
  page.scope.Qt = async () => ({ closed: 0, blocked: true, keptFunctional: 0 });
  const result = await replay.run();
  assert.equal(result.status, 'failed');
  assert.match(result.message, /页面仍被遮挡/);
  assert.deepEqual(page.actions, []);
  assert.deepEqual(replay.located, []);
});

test('notice replay: an account change stops before dismissing the notice', async () => {
  const page = noticePage({ title: '系统公告', buttons: ['关闭'] });
  const replay = learnedNoticeReplay(page);
  const result = await replay.run({
    workflowCheckpoint: () => ({ status: 'interrupted', message: '当前账号发生变化' }),
  });
  assert.equal(result.status, 'interrupted');
  assert.deepEqual(page.actions, []);
});

test('verification detection takes priority over a simultaneous check-in receipt', async () => {
  const page = noticePage({ title: '签到成功和安全验证同时出现' });
  const checks = [];
  page.scope.Pu = () => {
    checks.push('verification');
    return true;
  };
  page.scope.zp = () => false;
  page.scope.zu = async () => ({ kind: 'Slider', detected: true, resolved: true });
  const result = await page.scope.Vp(
    [],
    async () => {},
    () => {},
    2500,
    '签到点击',
    {
      stopWhenReady: () => {
        checks.push('receipt');
        return true;
      },
    },
  );
  assert.deepEqual(checks, ['verification']);
  assert.equal(result.detected, true);
  assert.equal(result.resolved, true);
  assert.equal(result.kind, 'Slider');
});

test('check-in receipt signature ignores an unchanged old reward amount', () => {
  const page = noticePage({ title: '今日签到 今天 +$5' });
  const checkin = {
    successText: ['签到成功', '今天 +'],
    alreadyText: ['已签到', '今日已签到'],
  };
  const before = page.scope.Uu(checkin);
  const unchanged = page.scope.Uu(checkin);

  assert.equal(before.kind, 'success');
  assert.ok(before.signature.includes('$5'));
  assert.equal(unchanged.signature, before.signature);
  assert.equal(JSON.stringify(unchanged) !== JSON.stringify(before), false);
});

test('check-in receipt signature detects a changed old reward amount', () => {
  const page = noticePage({ title: '今日签到 今天 +$5' });
  const checkin = {
    successText: ['签到成功', '今天 +'],
    alreadyText: ['已签到', '今日已签到'],
  };
  const before = page.scope.Uu(checkin);
  page.dialog.innerText = '今日签到 今天 +$8';
  const after = page.scope.Uu(checkin);

  assert.equal(before.kind, 'success');
  assert.equal(after.kind, 'success');
  assert.ok(before.signature.includes('$5'));
  assert.ok(after.signature.includes('$8'));
  assert.notEqual(after.signature, before.signature);
  assert.equal(JSON.stringify(after) !== JSON.stringify(before), true);
});
