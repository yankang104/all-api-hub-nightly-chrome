const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const esbuild = require('esbuild');

const workspace = path.resolve(__dirname, '..');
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
    resolveDir: workspace,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

class PageElement {
  constructor(tag, text = '', attributes = {}) {
    this.tagName = tag.toUpperCase();
    this.text = text;
    this.attributes = attributes;
    this.className = attributes.class ?? '';
    this.disabled = attributes.disabled === true;
    this.hidden = attributes.hidden === true;
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.scrollTop = 0;
    this.scrollHeight = 1600;
    this.clientHeight = 600;
  }
  append(...children) {
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
    return this;
  }
  get textContent() {
    return [this.text, ...this.children.map((child) => child.textContent)].join('\n');
  }
  get innerText() {
    return this.hidden
      ? ''
      : [this.text, ...this.children.map((child) => child.innerText)].join('\n');
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  hasAttribute(name) {
    return Object.hasOwn(this.attributes, name);
  }
  getBoundingClientRect() {
    const visible = !this.closest('[hidden]');
    return { width: visible ? 180 : 0, height: visible ? 40 : 0 };
  }
  matches(selector) {
    return selector.split(',').some((candidate) => {
      const value = candidate.trim();
      const tag = value.match(/^[a-z][\w-]*/i);
      if (tag && tag[0].toUpperCase() !== this.tagName) return false;
      for (const [, name, operator, quoted, bare, insensitive] of value.matchAll(
        /\[([\w-]+)(?:([*]?=)(?:"([^"]*)"|([^\]\s]+)))?\s*(i)?\]/g,
      )) {
        const attribute = this.getAttribute(name);
        if (attribute === null) return false;
        if (!operator) continue;
        const expected = insensitive ? (quoted ?? bare).toLowerCase() : (quoted ?? bare);
        const actual = insensitive ? String(attribute).toLowerCase() : String(attribute);
        if (operator === '=' && actual !== expected) return false;
        if (operator === '*=' && !actual.includes(expected)) return false;
      }
      const id = value.match(/#([\w-]+)/);
      return !id || this.getAttribute('id') === id[1];
    });
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
  querySelectorAll(selector) {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function fixture(url = 'https://napi.kid1412.qzz.io/profile') {
  let now = 1000;
  const body = new PageElement('body');
  const documentElement = new PageElement('html').append(body);
  const document = {
    body,
    title: '每日签到',
    documentElement,
    scrollingElement: documentElement,
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    querySelector: (selector) => body.querySelector(selector),
  };
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const getComputedStyle = (node) => ({
    display: node.hidden ? 'none' : 'block',
    visibility: 'visible',
    opacity: '1',
    cursor: 'auto',
    overflowY: 'auto',
  });
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    console,
    crypto: webcrypto,
    URL,
    Date: Clock,
    Event,
    AbortController,
    Element: PageElement,
    HTMLElement: PageElement,
    HTMLInputElement: class Input extends PageElement {},
    HTMLTextAreaElement: class Textarea extends PageElement {},
    HTMLAnchorElement: class Anchor extends PageElement {},
    ShadowRoot: class ShadowRoot {},
    document,
    location: new URL(url),
    window: { getComputedStyle, innerWidth: 1385, innerHeight: 768, scrollY: 0 },
    getComputedStyle,
    chrome: { runtime: { id: 'test-extension' } },
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(bundle, context);
  const scope = module.exports.createRuntime();
  scope.w = async (milliseconds) => {
    now += milliseconds;
  };
  return { body, document, scope, context };
}

const site = {
  loginUrl: 'https://napi.kid1412.qzz.io/sign-in',
  checkin: { method: 'workflow' },
};

for (const [method, config] of [
  ['api', { apiUrl: '/checkin' }],
  ['relogin', { logoutApiUrl: '/logout' }],
]) {
  test(`${method} cancels the request when the account changes during the balance read`, async () => {
    const { scope, context } = fixture();
    const actions = [];
    scope.za = async () => {
      actions.push('balance');
      return { quota: 1, usedQuota: 0 };
    };
    context.fetch = async () => actions.push('request');
    const checkin = { method, ...config };
    const outcome = await scope.Pf({ ...site, checkin }, checkin, method, [], {
      beforeCheckinClick() {
        actions.push('account');
        return false;
      },
      saveReloginBalanceBefore: async () => actions.push('save'),
    });
    assert.deepEqual(actions, method === 'api' ? ['account'] : ['balance', 'account']);
    assert.equal(outcome.status, 'failed');
  });
}

test('web API check-in saves the submission before sending even if the response is lost', async () => {
  const { scope, context } = fixture();
  const checkin = { method: 'api', apiUrl: '/checkin' };
  const actions = [];
  context.fetch = async () => {
    actions.push('request');
    throw Error('连接被中断');
  };
  const outcome = await scope.Pf({ ...site, checkin }, checkin, 'api', [], {
    beforeCheckinClick() {
      actions.push('identity');
      return true;
    },
    beforeCheckinSubmit: async () => actions.push('save'),
  });
  assert.deepEqual(actions, ['identity', 'save', 'request']);
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.message, /未重复提交/);
});

test('web API check-in assigns a fresh request key per POST and leaves GET unchanged', async () => {
  const { scope, context } = fixture();
  const keys = [];
  context.fetch = async (url, options) => {
    keys.push(options.headers['Idempotency-Key']);
    return {
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => '{"success":true}',
    };
  };
  for (const apiMethod of ['POST', 'POST', 'GET']) {
    const checkin = { method: 'api', apiUrl: '/checkin', apiMethod };
    const outcome = await scope.Pf({ ...site, checkin }, checkin, 'api', [], {});
    assert.equal(outcome.status, 'success');
  }
  assert.match(keys[0], /^"[0-9a-f-]{36}"$/);
  assert.match(keys[1], /^"[0-9a-f-]{36}"$/);
  assert.notEqual(keys[0], keys[1]);
  assert.equal(keys[2], undefined);
});

test('a failed progress save prevents web API check-in from sending a request', async () => {
  const { scope, context } = fixture();
  const checkin = { method: 'api', apiUrl: '/checkin' };
  let requests = 0;
  context.fetch = async () => requests++;
  await assert.rejects(
    scope.Pf({ ...site, checkin }, checkin, 'api', [], {
      beforeCheckinSubmit: async () => {
        throw Error('进度保存失败');
      },
    }),
    /进度保存失败/,
  );
  assert.equal(requests, 0);
});

function pendingProfile() {
  const runtime = fixture();
  const button = new PageElement('button', '立即签到');
  runtime.body.append(
    new PageElement('main').append(
      new PageElement('section').append(
        new PageElement('h2', '每日签到'),
        button,
        new PageElement('div', '累计签到 90 天'),
        new PageElement('div', '本月获得 $0'),
        new PageElement('div', '', { class: 'calendar' }).append(
          new PageElement('span', '已签到'),
          new PageElement('span', '未签到'),
        ),
      ),
      new PageElement('table').append(new PageElement('td', '昨天签到成功，已签到')),
    ),
  );
  return { ...runtime, button };
}

test('checkin result: a pending button and calendar legend do not complete saved assertions', async () => {
  const { scope } = pendingProfile();
  const logs = [];
  const result = await scope.Lf(
    site,
    {
      workflow: {
        steps: [
          { type: 'scroll', ratio: 0.89, settleMs: 0 },
          { type: 'scroll', ratio: 0.3, settleMs: 0 },
          {
            type: 'assert',
            text: ['已签到', '今日已'],
            result: 'already',
            timeoutMs: 0,
          },
        ],
      },
    },
    logs,
    {},
  );
  assert.equal(result.status, 'failed');
  assert.equal(scope.Uu().kind, 'unknown');
  assert.doesNotMatch(logs.join('\n'), /确认今日.*完成|命中成功证据/);
});

test('checkin result: no pending button does not make historical text proof of completion', () => {
  const { body, scope } = fixture();
  body.append(
    new PageElement('div', '累计已签到 90 天'),
    new PageElement('div', '', { class: 'calendar-legend' }).append(
      new PageElement('span', '今日已签到'),
    ),
    new PageElement('table').append(new PageElement('td', '签到成功，已签到')),
  );
  assert.equal(scope.Uu().kind, 'unknown');
});

test('learned check-in ignores unrelated status messages and accepts a real receipt', () => {
  const { body, scope } = fixture();
  body.append(new PageElement('div', '会员套餐已生效', { role: 'status' }));
  assert.equal(scope.Uu().kind, 'unknown');
  body.append(new PageElement('div', '今日已消耗 1 美元', { role: 'status' }));
  assert.equal(scope.Uu().kind, 'unknown');
  body.append(new PageElement('div', '今日已签到', { role: 'status' }));
  assert.equal(scope.Uu().kind, 'already');
  assert.equal(
    scope.Uu({ successText: ['会员套餐已生效'], alreadyText: ['福利已领'] }).kind,
    'success',
  );
});

test('saved check-in steps do not accept unrelated text from older generic result lists', async () => {
  for (const [message, text, result, expected] of [
    ['今日已消耗 2 美元', ['已签到', '今日已'], 'already', false],
    ['今日已签到', ['已签到', '今日已'], 'already', true],
    ['会员套餐已生效', ['签到成功', '已生效'], 'success', false],
    ['签到成功', ['签到成功', '已生效'], 'success', true],
    ['本轮兑换已生效', ['本轮兑换已生效'], 'success', true],
  ]) {
    const { body, scope } = fixture();
    body.append(new PageElement('div', message, { role: 'status' }));
    const step = { type: 'assert', text, result, timeoutMs: 0 };
    assert.equal(await scope.Jd(step), expected, message);
  }
});

test('web check-in separates history, failure, and a current API receipt', () => {
  const { scope } = fixture();
  const words = { success: scope.tt, already: scope.F };
  for (const [message, expected] of [
    ['昨日已签到', 'unreadable'],
    ['累计已签到 90 天', 'unreadable'],
    ['昨日签到成功', 'unreadable'],
    ['今日签到成功，连续签到 7 天', 'claims-success'],
    ['签到成功，累计已签到 90 天', 'claims-success'],
    ['欢迎回来，累计已签到 90 天', 'unreadable'],
    ['今日已签到，累计签到 90 天', 'claims-already'],
    ['昨日签到成功，累计签到 90 天', 'unreadable'],
    ['示例：今日已签到，连续签到 7 天', 'unreadable'],
    ['今日已消耗 1 美元', 'unreadable'],
    ['套餐已生效', 'unreadable'],
    ['今日已签到', 'claims-already'],
    ['签到成功', 'claims-success'],
  ]) {
    for (const response of [JSON.stringify({ data: { message } }), message]) {
      assert.equal(scope.vf(200, 'application/json', response, words).verdict, expected, message);
    }
  }
});

test('automatic check-in rejects historical disabled controls and calendar entries', async () => {
  for (const element of [
    new PageElement('button', '昨日已签到', { disabled: true }),
    new PageElement('button', '今日已消耗 5 美元', { disabled: true }),
    new PageElement('button', '累计已签到 90 天', { disabled: true }),
    new PageElement('div', '', { class: 'calendar' }).append(
      new PageElement('button', '已签到', { disabled: true }),
    ),
  ]) {
    const { body, scope } = fixture('https://napi.kid1412.qzz.io/checkin');
    body.append(element);
    const checkin = { method: 'auto' };
    const result = await scope.Pf({ ...site, checkin }, checkin, 'auto', [], {});
    assert.equal(result.status, 'failed', element.innerText);
    assert.notEqual(scope.Qu().kind, 'already', element.innerText);
  }
});

test('configured result controls ignore history and keep the current match', () => {
  const { body, scope } = fixture();
  const checkin = { alreadySelector: 'button >> text=已签到' };
  body.append(new PageElement('button', '昨日已签到', { disabled: true }));
  assert.equal(scope.Uu(checkin).kind, 'unknown');
  const current = new PageElement('button', '今日已签到', { disabled: true });
  body.append(current);
  assert.equal(scope.Uf(checkin, scope.F), current);
  assert.equal(scope.Uu(checkin).kind, 'already');
});

test('disabled and configured controls distinguish the current status from its total', () => {
  const { body, scope } = fixture();
  const checkin = { alreadySelector: 'button >> text=已签到, button >> text=Checked in' };
  const summary = new PageElement('button', '欢迎回来，累计已签到 90 天', { disabled: true });
  body.append(summary);
  assert.equal(scope.Uu(checkin).kind, 'unknown');
  assert.equal(scope.Hf(scope.F), null);
  const current = new PageElement('button', '今日已签到，连续签到 7 天', { disabled: true });
  body.append(current);
  assert.equal(scope.Hf(scope.F), current);
  assert.equal(scope.Uf(checkin, scope.F), current);
});

test('checkin result: a disabled completion button and explicit today message remain valid', async () => {
  for (const resultElement of [
    new PageElement('button', '已签到', { disabled: true }),
    new PageElement('span', '今日已签到'),
  ]) {
    const { body, scope } = fixture();
    body.append(resultElement);
    const logs = [];
    const result = await scope.Lf(
      site,
      {
        workflow: {
          steps: [{ type: 'assert', text: ['已签到'], result: 'already', timeoutMs: 0 }],
        },
      },
      logs,
      {},
    );
    assert.equal(result.status, 'already');
    assert.equal(scope.Uu().kind, 'already');
    assert.match(logs.join('\n'), /已签到/);
  }
});

test('checkin result: a fresh success alert can complete the saved workflow', async () => {
  const { body, button, scope } = pendingProfile();
  scope.M = async (target) => {
    assert.equal(target, button);
    button.text = '已签到';
    button.disabled = true;
    body.append(new PageElement('div', '签到成功，获得 $12.72', { role: 'alert' }));
    return 'dom';
  };
  scope.B = async () => false;
  const logs = [];
  const result = await scope.Lf(
    site,
    {
      workflow: { steps: [{ type: 'click', selector: 'button', timeoutMs: 0 }] },
    },
    logs,
    {},
  );
  assert.equal(result.status, 'success');
  assert.match(logs.join('\n'), /签到成功/);
});

test('checkin result: a rejected identity is never interpreted as an unsuccessful click next to a receipt', async () => {
  const { body, scope } = fixture();
  body.append(new PageElement('section', '今日已签到').append(new PageElement('button', '打开')));
  scope.B = async () => false;
  scope.M = async () => assert.fail('The account must be checked before the click');
  const logs = [];
  await assert.rejects(
    scope.Lf(
      site,
      { workflow: { steps: [{ type: 'click', selector: 'button', timeoutMs: 0 }] } },
      logs,
      {
        workflowCheckpoint({ phase }) {
          if (phase === 'action') throw Error('无法核对当前账号');
        },
      },
    ),
    /无法核对当前账号/,
  );
  assert.doesNotMatch(logs.join('\n'), /按已完成处理/);
});

test('checkin result: a learned CSS click saves the submission before leaving the page', async () => {
  const { scope, button } = pendingProfile();
  const actions = [];
  scope.B = async () => false;
  scope.M = async () => {
    actions.push('click');
    button.text = '已签到';
    button.disabled = true;
  };
  await scope.Lf(
    site,
    { workflow: { steps: [{ type: 'click', selector: 'button', timeoutMs: 0 }] } },
    [],
    {
      workflowCheckpoint({ phase }) {
        if (phase === 'action') actions.push('identity');
      },
      beforeCheckinSubmit: async () => actions.push('save'),
    },
  );
  assert.deepEqual(actions, ['identity', 'save', 'click']);
});

test('checkin result: a matching container cannot replace missing completion text', async () => {
  const { body, scope } = pendingProfile();
  body.append(new PageElement('section', '每日签到', { id: 'result' }));
  const result = await scope.mf(
    site,
    {
      steps: [
        { type: 'click', selector: '#never-found', timeoutMs: 0 },
        {
          type: 'assert',
          selector: '#result',
          text: ['今日已签到'],
          result: 'already',
          timeoutMs: 0,
          optional: true,
        },
      ],
    },
    [],
  );
  assert.equal(result.status, 'failed');
});

test('checkin result: hidden completion text does not complete the current page', () => {
  const { body, scope } = fixture();
  body.append(new PageElement('span', '今日已签到', { hidden: true }));
  assert.equal(scope.Uu().kind, 'unknown');
});

function loginCheckinPage(checkin = {}) {
  const { body, scope } = fixture('https://anyrouter.top/console');
  const site = {
    loginUrl: 'https://anyrouter.top/login',
    checkin: { method: 'none', ...checkin },
  };
  return {
    body,
    run: (options = {}) =>
      scope.Pf(site, site.checkin, 'none', [], { loginHappenedThisRun: true, ...options }),
  };
}

test('login check-in leaves action and reward buttons untouched', async () => {
  const { body, run } = loginCheckinPage({
    buttonSelector: '#checkin',
    claimConfirmSelector: '#reward',
  });
  body.append(
    new PageElement('button', '立即签到', { id: 'checkin' }),
    new PageElement('button', '领取奖励', { id: 'reward' }),
  );
  const result = await run({
    beforeCheckinClick: () => assert.fail('Login check-in must not start a click'),
  });
  assert.equal(result.status, 'unverified');
});

test('login check-in rejects historical text, examples and unrelated account messages', async () => {
  for (const element of [
    new PageElement('span', '昨天签到成功'),
    new PageElement('span', '昨日已签到'),
    new PageElement('span', 'Checked in successfully yesterday'),
    new PageElement('span', '示例：今日已签到'),
    new PageElement('table').append(new PageElement('td', '签到成功')),
    new PageElement('span', '会员套餐已生效'),
    new PageElement('div', '今日已消耗 1 美元', { role: 'status' }),
  ]) {
    const { body, run } = loginCheckinPage();
    body.append(element);
    assert.equal((await run()).status, 'unverified', element.innerText);
  }
});

test('English login messages do not complete an AnyRouter check-in', async () => {
  for (const message of [
    'Already signed in',
    'Already logged in',
    'You are already signed in to your account',
    'Already checked your account details',
    'You have not checked in today',
  ]) {
    const { body, run } = loginCheckinPage();
    body.append(new PageElement('div', message, { role: 'status' }));
    assert.equal((await run()).status, 'unverified', message);
  }
});

test('English check-in results distinguish current receipts from past or negative messages', () => {
  for (const [message, expected] of [
    ['Already checked in today', 'already'],
    ['You have checked in today', 'already'],
    ['You are already signed in. Already checked in today.', 'already'],
    ['Already signed in. 今日签到成功', 'success'],
    ['Checked in successfully', 'success'],
    ['Check-in successful', 'success'],
    ['Already signed in', 'unknown'],
    ['You are already signed in to your account', 'unknown'],
    ['You have not checked in today', 'unknown'],
    ['You have already checked in last week', 'unknown'],
    ['Checked in successfully 2 days ago', 'unknown'],
  ]) {
    const { body, scope } = fixture();
    body.append(new PageElement('span', message));
    assert.equal(scope.Uu().kind, expected, message);
    const words = { success: scope.tt, already: scope.F };
    const verdict = expected === 'unknown' ? 'unreadable' : `claims-${expected}`;
    for (const response of [message, JSON.stringify({ message })]) {
      assert.equal(scope.vf(200, 'application/json', response, words).verdict, verdict, message);
    }
  }
});

test('English site rules and saved steps reject negated check-ins and login notices', async () => {
  for (const [message, word, expected] of [
    ['You have not checked in today', 'Checked in', false],
    ["You haven't checked in today", 'Checked in', false],
    ['Not yet checked in', 'Checked in', false],
    ['You are already signed in to your account', 'already signed', false],
    ['Already signed in. Check in now.', 'already signed', false],
    ['Checked in', 'Checked in', true],
    ['Daily bonus received', 'Daily bonus received', true],
  ]) {
    const { body, scope } = fixture();
    body.append(new PageElement('button', message, { disabled: true }));
    const checkin = { alreadyText: [word], alreadySelector: `button >> text=${word}` };
    assert.equal(scope.Uu(checkin).kind, expected ? 'already' : 'unknown', message);
    const step = { type: 'assert', result: 'already', text: [word], timeoutMs: 0 };
    assert.equal(await scope.Jd(step), expected, message);
  }
});

test('English login and negative notices do not become receipts through a generic API success flag', () => {
  const { scope } = fixture();
  const words = { success: scope.tt, already: scope.F };
  for (const payload of [
    { success: true, message: 'Already signed in' },
    { code: 0, message: 'Already logged in' },
    { data: { success: true, message: 'You have not checked in today' } },
    { ret: 1, msg: 'Checked in successfully yesterday' },
  ]) {
    const response = scope.vf(200, 'application/json', JSON.stringify(payload), words);
    assert.equal(response.verdict, 'unreadable', response.message);
  }
});

test('relogin ignores unrelated status text and honors the selected site result', () => {
  const { body, scope } = fixture('https://agentrouter.org/console');
  body.append(
    new PageElement('div', '会员套餐已生效', { role: 'status' }),
    new PageElement('div', '今日已消耗 1 美元', { role: 'status' }),
  );
  assert.equal(scope.Uu({ method: 'relogin' }).kind, 'unknown');
  body.append(new PageElement('div', '本轮赠送额度已存入', { role: 'alert' }));
  assert.equal(
    scope.Uu({ method: 'relogin', successText: ['本轮赠送额度已存入'] }).kind,
    'success',
  );
});

test('login check-in distinguishes a completed day from a fresh login reward', async () => {
  const completed = loginCheckinPage();
  completed.body.append(new PageElement('span', '今日已签到'));
  assert.equal((await completed.run({ loginHappenedThisRun: false })).status, 'already');
  const fresh = loginCheckinPage();
  fresh.body.append(new PageElement('div', '签到成功，获得 $5', { role: 'alert' }));
  assert.equal((await fresh.run()).status, 'success');
  assert.equal((await fresh.run({ loginHappenedThisRun: false })).status, 'unverified');
});

test('login check-in reads delayed receipts during the existing balance wait', async () => {
  for (const [loggedInNow, message, expected] of [
    [false, '今日已签到', 'already'],
    [true, '签到成功，连续签到 7 天', 'success'],
    [false, '签到成功，连续签到 7 天', 'unverified'],
    [true, '昨日已签到', 'unverified'],
  ]) {
    const { body, scope } = fixture('https://anyrouter.top/console');
    const site = { loginUrl: 'https://anyrouter.top/sign-in', checkin: { method: 'none' } };
    const steps = [];
    let reads = 0;
    scope.za = async () => {
      if (++reads === 3) body.append(new PageElement('div', message, { role: 'status' }));
      return null;
    };
    const outcome = await scope.Nf(site, steps, {
      loginHappenedThisRun: loggedInNow,
      beforeCheckinClick: () => assert.fail('No click for a delayed login receipt'),
    });
    assert.equal(outcome.status, expected, message);
    if (expected !== 'unverified') assert.doesNotMatch(steps.join('\n'), /无法确认「登录即签到」/);
    assert.ok(reads <= 4);
  }
});

test('login check-in separates a current receipt from the following streak count', async () => {
  for (const [message, expected] of [
    ['今日签到成功，连续签到 7 天', 'success'],
    ['签到成功！累计签到 90 天', 'success'],
    ['今日已签到，已连续签到 7 天', 'already'],
    ['今日已签到，累计已签到 90 天', 'already'],
    ['欢迎回来，累计已签到 90 天', 'unverified'],
    ['累计已签到 90 天', 'unverified'],
    ['昨日签到成功，累计已签到 90 天', 'unverified'],
    ['签到说明：今日已签到，连续签到 7 天', 'unverified'],
    ['今日尚未签到，累计已签到 90 天', 'unverified'],
  ]) {
    const { body, run } = loginCheckinPage();
    body.append(new PageElement('div', message, { role: 'status' }));
    assert.equal((await run()).status, expected, message);
  }
});

test('login check-in uses the site completion words for the corresponding result', async () => {
  for (const [field, text, status] of [
    ['alreadyText', '今天的礼金已经发放', 'already'],
    ['successText', '本轮赠送额度已存入', 'success'],
  ]) {
    const { body, run } = loginCheckinPage({ [field]: [text] });
    body.append(new PageElement('span', text));
    assert.equal((await run()).status, status);
  }
});

for (const method of ['auto', 'button']) {
  test(`${method} check-in ignores history when there is no current button`, async () => {
    for (const [text, status] of [
      ['昨日已签到', 'failed'],
      ['累计已签到 20 天', 'failed'],
      ['今日已消耗 5 美元', 'failed'],
      ['今日已签到', 'already'],
    ]) {
      const { scope, body } = fixture('https://napi.kid1412.qzz.io/checkin');
      const checkin = { method, buttonSelector: '#submit' };
      body.append(new PageElement('div', text));
      const result = await scope.Pf({ ...site, checkin }, checkin, method, [], {});
      assert.equal(result.status, status, text);
    }
  });

  test(`${method} check-in distinguishes newly loaded history from a fresh receipt`, async () => {
    for (const [before, after, status] of [
      ['', '昨日签到成功', 'failed'],
      ['', '会员套餐已生效', 'failed'],
      ['昨天签到成功', '签到成功，获得 3 积分', 'success'],
      ['昨天已签到', '今日已签到', 'success'],
    ]) {
      const { scope, body } = fixture('https://napi.kid1412.qzz.io/checkin');
      const checkin = { method, buttonSelector: '#submit' };
      const button = new PageElement('button', '立即签到', { id: 'submit' });
      body.append(button, new PageElement('div', before));
      const actions = [];
      scope.B = async () => null;
      scope.M = async (target) => {
        assert.equal(target, button);
        actions.push('submit');
        button.disabled = true;
        body.append(new PageElement('div', after, { role: 'status' }));
      };
      const result = await scope.Pf({ ...site, checkin }, checkin, method, [], {
        beforeCheckinSubmit: () => actions.push('save'),
      });
      assert.deepEqual(actions, ['save', 'submit']);
      assert.equal(result.status, status, `${after}: ${result.message}`);
    }
  });
}

test('automatic check-in keeps the configured reward step until its own submission', async () => {
  const { scope, body } = fixture('https://napi.kid1412.qzz.io/checkin');
  const checkin = { method: 'auto', buttonSelector: '#submit', claimConfirmSelector: '#reward' };
  const button = new PageElement('button', '立即签到', { id: 'submit' });
  const reward = new PageElement('button', '领取奖励', { id: 'reward' });
  body.append(button);
  const actions = [];
  scope.B = async () => null;
  scope.M = async (target) => {
    actions.push(target.text);
    target.disabled = true;
    if (target === button) body.append(reward);
    else body.append(new PageElement('div', '领取成功', { role: 'status' }));
  };
  const result = await scope.Pf({ ...site, checkin }, checkin, 'auto', [], {
    beforeRewardPage: () => actions.push('pending'),
    beforeCheckinSubmit: () => actions.push('save'),
  });
  assert.deepEqual(actions, ['pending', '立即签到', 'save', '领取奖励']);
  assert.equal(result.status, 'success', result.message);
});

test('a redirected reward page never clicks the main check-in button again', async () => {
  for (const showReward of [true, false]) {
    const { scope, body } = fixture('https://napi.kid1412.qzz.io/reward');
    const checkin = { method: 'auto', buttonSelector: '#submit', claimConfirmSelector: '#reward' };
    const reward = new PageElement('button', '领取奖励', { id: 'reward' });
    body.append(new PageElement('button', '立即签到', { id: 'submit' }));
    if (showReward) body.append(reward);
    const actions = [];
    scope.B = async () => null;
    scope.M = async (target) => {
      assert.equal(target, reward);
      actions.push('claim');
      body.append(new PageElement('div', '奖励已到账', { role: 'status' }));
    };
    const result = await scope.Pf({ ...site, checkin }, checkin, 'auto', [], {
      rewardPending: true,
      beforeCheckinClick: () => {
        actions.push('identity');
        return true;
      },
      beforeCheckinSubmit: () => actions.push('save'),
    });
    assert.deepEqual(actions, showReward ? ['identity', 'save', 'claim'] : []);
    assert.equal(result.status, showReward ? 'success' : 'failed', result.message);
    if (!showReward) assert.match(result.message, /未等到.*领取奖励/);
  }
});

test('a redirected reward page reports a locked reward separately from a missing one', async () => {
  const { scope, body } = fixture('https://napi.kid1412.qzz.io/reward');
  const checkin = { method: 'auto', claimConfirmSelector: '#reward' };
  body.append(new PageElement('button', '领取奖励', { id: 'reward', disabled: true }));
  const result = await scope.Pf({ ...site, checkin }, checkin, 'auto', [], {
    rewardPending: true,
    beforeCheckinSubmit: () => assert.fail('a locked button cannot be submitted'),
  });
  assert.equal(result.status, 'failed');
  assert.match(result.message, /已发现.*领取奖励/);
});

test('a submitted reward uses the same receipt words on the page and after navigation', () => {
  const checkin = {
    method: 'auto',
    claimConfirmSelector: '#reward',
    successText: ['签到成功', '领取成功', '领取完成'],
  };
  for (const [text, expected] of [
    ['奖励已到账', 'success'],
    ['Reward claimed', 'success'],
    ['昨日奖励已到账', 'unknown'],
    ['历史记录：领取完成', 'unknown'],
    ['奖励未到账', 'unknown'],
    ['已提交领取申请', 'unknown'],
  ]) {
    const { scope, body } = fixture('https://napi.kid1412.qzz.io/receipt');
    body.append(new PageElement('div', text, { role: 'status' }));
    assert.equal(scope.Uu(checkin, true).kind, expected, text);
    assert.equal(scope.Uu({ method: 'none', successText: ['签到成功'] }).kind, 'unknown', text);
  }
});
