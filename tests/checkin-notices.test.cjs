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
    innerText: label,
    textContent: label,
    getAttribute: (name) => (name === 'aria-label' && !label ? iconLabel : null),
    matches: () => false,
    closest: () => (outside ? null : dialog),
  }));
  const dialog = {
    tagName: 'DIV',
    isConnected: true,
    innerText: [title, text, ...buttons].join('\n'),
    getAttribute: (name) => (name === 'role' ? 'dialog' : null),
    matches: (selector) => selector.includes('[role="dialog"]'),
    contains: (element) => element === dialog || controls.includes(element),
    querySelectorAll: (selector) => (selector.includes('button') ? controls : []),
    querySelector(selector) {
      if (selector.includes('h1')) return { innerText: title, textContent: title };
      if (field && selector.includes(field)) return { tagName: field.toUpperCase() };
      return null;
    },
  };
  const visibleDialogs = () => (dialog.isConnected && !outside ? [dialog] : []);
  const document = { querySelectorAll: visibleDialogs, activeElement: null };
  const module = { exports: {} };
  vm.runInNewContext(bundle, { module, exports: module.exports, document, Event, URL, console });
  const scope = module.exports.createRuntime();
  scope.Ft = () => visibleDialogs()[0] ?? null;
  scope.Lt = () => [dialog];
  scope.It = (element) => element.isConnected;
  scope.dt = scope.It;
  scope.z = (root) => (root === dialog ? controls : []);
  scope.xe = (selector, root) => (root === dialog ? [] : visibleDialogs());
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
  return { actions, close: () => scope.Qt({}, []) };
}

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
