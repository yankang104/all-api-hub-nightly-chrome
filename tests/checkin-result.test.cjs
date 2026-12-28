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
  contains(element) {
    return this === element || this.children.some((child) => child.contains(element));
  }
  scrollIntoView() {}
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

test('relogin compares the same balance and lifetime usage on a profile card and the API', async () => {
  const { scope, body } = fixture();
  const quotaPerUnit = 500000;
  body.text = '个人设置\n当前余额\n$241.53\n历史消耗\n$3,539.61\n请求次数\n15706';
  const profile = await scope.za({
    ...site,
    identitySource: { pagePath: '/profile' },
    adapter: { quotaPerUnit },
  });
  const response = { quota: 241.53 * quotaPerUnit, usedQuota: 3539.61 * quotaPerUnit };
  assert.equal(profile.quota, response.quota);
  assert.equal(scope.Wa(profile, response).reward, 0);
  assert.equal(scope.Wa(response, profile).reward, 0);
  assert.equal(profile.usedQuota, response.usedQuota);
});

test('balance: a visible current balance avoids network reads and missing amounts still use the API', async () => {
  const { scope, body, context } = fixture();
  const configured = {
    ...site,
    identitySource: { endpoint: '/api/user/self' },
    adapter: { quotaPerUnit: 100 },
  };
  const requests = [];
  scope.ui = async () => ({});
  scope.ta = () => ({});
  scope.Ra = () => ['/api/user/self'];
  context.fetch = async (url) => {
    requests.push(url);
    return Response.json({ quota: 1250, used_quota: 50 });
  };
  body.text = '当前余额 $0.00\n累计消耗 $1.25';
  const visible = await scope.za(configured);
  assert.equal(visible.quota, 0);
  assert.equal(visible.usedQuota, 125);
  assert.equal(visible.fromVisibleText, true);
  assert.deepEqual(requests, []);
  body.text = '当前余额 --';
  assert.equal((await scope.za(configured)).quota, 1250);
  assert.deepEqual(requests, ['https://napi.kid1412.qzz.io/api/user/self']);
});

test('a learned profile without a balance does not probe guessed user endpoints or record zero', async () => {
  const { scope, body, context } = fixture();
  const requests = [];
  scope.ta = () => ({});
  context.fetch = async (url) => {
    requests.push(url);
    return { ok: false, status: 401 };
  };
  body.text = '个人资料\n用户 ID: 123\n当前余额 --';
  const logs = [];
  const balance = await scope.za({ ...site, identitySource: { pagePath: '/profile' } }, logs);
  assert.deepEqual(requests, []);
  assert.equal(balance, null);
  assert.match(logs.join('\n'), /未显示余额/);
});

test('an explicit current balance takes precedence over unrelated and component balances', () => {
  const { scope } = fixture();
  for (const text of ['余额 $0.00\n当前余额 $241.53', '当前余额 $241.53\n免费余额 $0.00'])
    assert.equal(scope.Ma(text, 1).quota, 241.53, text);
  assert.equal(scope.Ma('当前余额 --\n历史消耗 $3539.61', 1), null);
  assert.equal(scope.Ma('当前余额 $0.00\n历史消耗 $3539.61', 1).quota, 0);
  assert.equal(scope.Ma('当前余额\n免费余额 $1.25\n付费余额 $3.75', 1).quota, 5);
});

test('relogin compares only the balance when one reading lacks lifetime usage', () => {
  const { scope } = fixture();
  const baseline = scope.Ma('当前余额 $241.53\n历史消耗 $3539.61', 100);
  const page = scope.Ma('当前余额 $242.53', 100);
  const api = scope.Ia({ data: { quota: 24253 } });
  for (const snapshot of [page, api]) {
    assert.equal(snapshot.usedQuota, null);
    assert.equal(scope.Wa(baseline, snapshot).reward, 100);
    assert.equal(scope.Wa(snapshot, baseline).verdict, 'unchanged');
  }
  const first = scope.Ma('当前余额 $10\n历史消耗 $0', 100);
  const second = scope.Ia({ data: { quota: 900, used_quota: 100 } });
  assert.equal(scope.Wa(first, second).verdict, 'already-used');
});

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
    const outcome = await scope.executeCheckinMethod({ ...site, checkin }, checkin, method, [], {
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
  const outcome = await scope.executeCheckinMethod({ ...site, checkin }, checkin, 'api', [], {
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
    const outcome = await scope.executeCheckinMethod({ ...site, checkin }, checkin, 'api', [], {});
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
    scope.executeCheckinMethod({ ...site, checkin }, checkin, 'api', [], {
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
  const result = await scope.executeWorkflowCheckin(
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
    const result = await scope.executeCheckinMethod({ ...site, checkin }, checkin, 'auto', [], {});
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
    const result = await scope.executeWorkflowCheckin(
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

function completedCheckinPage() {
  const runtime = fixture('https://learned.test/check-in');
  runtime.body.append(
    new PageElement('section').append(
      new PageElement('span', '今日已获得'),
      new PageElement('strong', 'US$6.50'),
      new PageElement('span', '已连续签到 7 天'),
      new PageElement('button', '今日已签到', { disabled: true }),
    ),
    new PageElement('section').append(
      ...Array.from(
        { length: 8 },
        (_, index) => new PageElement('button', `领取奖励 ${index + 1}`),
      ),
    ),
  );
  runtime.scope.B = async () => false;
  runtime.scope.M = async () => assert.fail('A completed account must not receive another click');
  return runtime;
}

const savedCheckinSteps = [
  { type: 'scroll', ratio: 0.8, settleMs: 0 },
  {
    type: 'click',
    selector: 'text=立即签到',
    fingerprint: { tag: 'button', text: '立即签到' },
    timeoutMs: 600,
  },
  { type: 'assert', text: ['签到成功'], result: 'success', timeoutMs: 0 },
];

for (const [scenario, scrollSteps, expectedTop] of [
  [
    'keeps the learned 50% position when the button is visible',
    [{ type: 'scroll', ratio: 0.5 }],
    416,
  ],
  ['brings an offscreen button into view once before checking for notices', [], 626],
]) {
  test(`workflow scrolling: ${scenario}`, async () => {
    const { body, context, document, scope } = fixture();
    const button = new PageElement('button', '立即签到');
    body.append(button);
    const actions = [];
    const page = context.window;
    const buttonTop = 990;
    page.scrollBy = (horizontal, distance) => {
      page.scrollY += distance;
      document.scrollingElement.scrollTop = page.scrollY;
      actions.push(['scroll', page.scrollY]);
    };
    button.getBoundingClientRect = () => {
      const top = buttonTop - page.scrollY;
      return { left: 100, right: 280, width: 180, top, bottom: top + 40, height: 40 };
    };
    button.scrollIntoView = () =>
      page.scrollBy(0, buttonTop + 20 - page.innerHeight / 2 - page.scrollY);
    document.elementFromPoint = () => button;
    const checkNotice = scope.B;
    scope.B = async (...args) => {
      actions.push(['notice', page.scrollY]);
      return checkNotice(...args);
    };
    scope.Pu = () => false;
    scope.Me = (target) => {
      actions.push(['click', page.scrollY]);
      target.disabled = true;
      target.text = '今日已签到';
      body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    };
    const steps = [...scrollSteps, ...savedCheckinSteps.slice(1)];
    const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, [], {
      beforeCheckinClick: async () => true,
    });
    assert.equal(result.status, 'success', result.message);
    assert.deepEqual(actions, [
      ['scroll', expectedTop],
      ['notice', expectedTop],
      ['click', expectedTop],
    ]);
  });
}

test('workflow target: two identical saved buttons do not authorize a click', async () => {
  const { body, scope } = fixture();
  body.append(new PageElement('button', '立即签到'), new PageElement('button', '立即签到'));
  let clicks = 0;
  scope.B = async () => false;
  scope.M = async () => clicks++;
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: savedCheckinSteps.slice(1) } },
    [],
    {},
  );
  assert.equal(clicks, 0);
  assert.equal(result.status, 'failed');
  assert.match(result.message, /不唯一|无法确定唯一/);
});

test('workflow target: only the matching saved control is clicked among identical labels', async () => {
  const { body, scope } = fixture();
  const daily = new PageElement('button', '立即签到', { 'data-testid': 'daily' });
  body.append(new PageElement('button', '立即签到', { 'data-testid': 'event' }), daily);
  const clicked = [];
  scope.B = async () => false;
  scope.M = async (target) => {
    clicked.push(target);
    target.disabled = true;
    target.text = '今日已签到';
    body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    return 'dom';
  };
  const [, click, receipt] = savedCheckinSteps;
  const steps = [{ ...click, fingerprint: { ...click.fingerprint, testId: 'daily' } }, receipt];
  const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, [], {});
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(clicked, [daily]);
});

test('workflow target: closing a notice redraws the button and only the replacement is clicked', async () => {
  const { body, scope } = fixture();
  const original = new PageElement('button', '立即签到');
  const replacement = new PageElement('button', '立即签到');
  const notice = new PageElement('dialog', '公告');
  body.append(original, notice);
  const actions = [];
  scope.qe = (target) => (target === original ? notice : null);
  scope.Qt = async () => {
    actions.push('dismiss');
    original.isConnected = false;
    body.children = [];
    body.append(replacement);
    return { closed: 1, blocked: false };
  };
  scope.M = async (target) => {
    actions.push(target);
    target.text = '今日已签到';
    target.disabled = true;
    body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    return 'dom';
  };
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: savedCheckinSteps.slice(1) } },
    [],
    {},
  );
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(actions, ['dismiss', replacement]);
});

test('workflow completion: an already completed card skips old clicks and scrolling despite other rewards', async () => {
  const { scope } = completedCheckinPage();
  const logs = [];
  const checkpoints = [];
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: savedCheckinSteps } },
    logs,
    { workflowCheckpoint: ({ phase }) => checkpoints.push(phase) && null },
  );
  assert.equal(result.status, 'already', result.message);
  assert.ok(checkpoints.includes('result'));
  assert.doesNotMatch(logs.join('\n'), /滚动|快照|回退|找不到/);
});

test('workflow completion: an account change blocks saving an already completed result', async () => {
  const { scope } = completedCheckinPage();
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: savedCheckinSteps } },
    [],
    {
      workflowCheckpoint({ phase }) {
        if (phase === 'result') return { status: 'interrupted', message: '当前账号发生变化' };
      },
    },
  );
  assert.equal(result.status, 'interrupted');
  assert.match(result.message, /账号发生变化/);
});

test('workflow completion: a delayed completed state ends the saved button wait without searching other controls', async () => {
  const { body, scope } = fixture();
  body.append(new PageElement('button', '领取奖励'));
  const advanceClock = scope.w;
  let loaded = false;
  scope.w = async (milliseconds) => {
    await advanceClock(milliseconds);
    if (!loaded) {
      loaded = true;
      body.append(
        new PageElement('section').append(
          new PageElement('button', '今日已签到', { disabled: true }),
        ),
      );
    }
  };
  scope.B = async () => false;
  scope.M = async () => assert.fail('A delayed completed state must not cause another click');
  const logs = [];
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: savedCheckinSteps.slice(1) } },
    logs,
    {},
  );
  assert.equal(result.status, 'already', result.message);
  assert.doesNotMatch(logs.join('\n'), /滚动|快照|回退|找不到/);
});

test('workflow completion: an unchanged balance still records the displayed daily reward once', async () => {
  const { scope } = completedCheckinPage();
  const snapshot = { quota: 136.0558, usedQuota: 0, symbol: '$' };
  scope.za = async () => snapshot;
  const savedBalances = [];
  const checkin = { method: 'workflow', workflow: { steps: savedCheckinSteps } };
  for (let run = 0; run < 2; run += 1) {
    const result = await scope.executeSiteCheckin(
      { ...site, adapter: { quotaPerUnit: 1 }, checkin },
      [],
      { saveBalance: (balance) => savedBalances.push(balance) },
    );
    assert.equal(result.status, 'already', result.message);
    assert.equal(result.metrics.reward, 6.5);
    assert.equal(result.metrics.rewardSymbol, '$');
    assert.equal(result.metrics.source, 'checkin-ledger');
  }
  assert.equal(savedBalances.length, 2);
  assert.equal(savedBalances[0].quota, 136.0558);
});

test('workflow completion: no displayed daily amount remains unknown instead of zero', async () => {
  const { body, scope } = fixture();
  body.append(new PageElement('button', '今日已签到', { disabled: true }));
  scope.za = async () => ({ quota: 10, usedQuota: 0 });
  const result = await scope.executeSiteCheckin(
    {
      ...site,
      adapter: { quotaPerUnit: 1 },
      checkin: { method: 'workflow', workflow: { steps: savedCheckinSteps } },
    },
    [],
  );
  assert.equal(result.status, 'already', result.message);
  assert.equal(result.metrics.verdict, 'unknown');
  assert.equal(result.metrics.reward, undefined);
});

test('workflow completion: an unrelated claimed reward cannot replace the pending check-in', async () => {
  const { body, scope } = fixture();
  const button = new PageElement('button', '立即签到', { id: 'saved-checkin' });
  body.append(
    new PageElement('section', '每日签到').append(button),
    new PageElement('section', '兑换奖励').append(
      new PageElement('button', '已领取', { disabled: true }),
    ),
  );
  const clicked = [];
  scope.B = async () => false;
  scope.M = async (target) => {
    clicked.push(target);
    button.text = '今日已签到';
    button.disabled = true;
    body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    return 'dom';
  };
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: savedCheckinSteps.slice(1) } },
    [],
    {},
  );
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(clicked, [button]);
});

test('workflow completion: a pending action in the same card blocks a contradictory completion label', () => {
  const { body, scope } = fixture();
  body.append(
    new PageElement('section', '每日签到').append(
      new PageElement('button', '立即签到'),
      new PageElement('span', '今日已签到'),
    ),
  );
  assert.equal(scope.Uu().kind, 'unknown');
});

test('workflow: skip the current menu link and stop after a fresh receipt before closing and returning to profile', async () => {
  const { body, button, scope } = pendingProfile();
  const menu = new PageElement('a', '签到', { href: '/profile', id: 'current-page' });
  body.append(new PageElement('nav').append(menu));
  const actions = [];
  scope.B = async () => false;
  scope.M = async (control) => {
    assert.equal(control, button);
    actions.push('submit');
    button.disabled = true;
    button.text = '今日已签到';
    body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    return 'dom';
  };
  const steps = [
    { type: 'click', selector: '#current-page', timeoutMs: 0 },
    savedCheckinSteps[1],
    { type: 'assert', text: ['签到成功'], optional: true },
    { type: 'click', selector: 'text=知道了' },
    { type: 'click', selector: 'text=个人资料' },
    savedCheckinSteps[2],
  ];
  const logs = [];
  const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, logs, {
    beforeCheckinSubmit: async () => {
      actions.push('save');
    },
    workflowCheckpoint: ({ phase }) => {
      if (phase === 'result') actions.push('verify-result');
      return null;
    },
  });
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(actions, ['save', 'submit', 'verify-result']);
  assert.match(logs.join('\n'), /跳过重复的菜单跳转/);
  assert.match(logs.join('\n'), /跳过关闭提示/);
});

test('workflow: fresh success still requires a learned reward action', async () => {
  const { body, button, scope } = pendingProfile();
  const reward = new PageElement('button', '领取奖励', { id: 'reward' });
  const actions = [];
  scope.B = async () => false;
  scope.M = async (control) => {
    actions.push(control.innerText);
    if (control === button) {
      button.disabled = true;
      button.text = '今日已签到';
      body.append(new PageElement('div', '签到成功', { role: 'alert' }), reward);
    } else {
      assert.equal(control, reward);
      body.append(new PageElement('div', '领取成功', { role: 'alert' }));
    }
    return 'dom';
  };
  const steps = [
    savedCheckinSteps[1],
    { type: 'click', selector: 'text=领取奖励', timeoutMs: 0 },
    { type: 'assert', text: ['领取成功'], result: 'success', timeoutMs: 0 },
  ];
  const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, [], {});
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(actions, ['立即签到', '领取奖励']);
});

test('workflow: dismissing a success message can reveal a conditional reward action', async () => {
  const { body, button, scope } = pendingProfile();
  const dismiss = new PageElement('button', '知道了');
  const reward = new PageElement('button', '领取奖励', { id: 'reward' });
  const actions = [];
  scope.B = async () => false;
  scope.wt = () => ({ verdict: 'keep' });
  scope.M = async (control) => {
    actions.push(control.innerText);
    if (control === button) {
      button.disabled = true;
      button.text = '今日已签到';
      body.append(new PageElement('div', '签到成功', { role: 'alert' }), dismiss);
    } else if (control === dismiss) {
      body.append(reward);
    } else {
      assert.equal(control, reward);
      body.append(new PageElement('div', '领取成功', { role: 'alert' }));
    }
    return 'dom';
  };
  const steps = [
    savedCheckinSteps[1],
    { type: 'click', selector: 'text=知道了', timeoutMs: 0 },
    {
      type: 'if',
      condition: { type: 'selector', selector: '#reward' },
      then: [{ type: 'click', selector: 'text=领取奖励', timeoutMs: 0 }],
    },
    savedCheckinSteps[2],
  ];
  const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, [], {});
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(actions, ['立即签到', '知道了', '领取奖励']);
});

test('workflow: a duplicate saved submission cannot click twice while the receipt is pending', async () => {
  const { scope } = pendingProfile();
  let clicks = 0;
  scope.B = async () => false;
  scope.M = async () => {
    clicks += 1;
    return 'dom';
  };
  const steps = [savedCheckinSteps[1], savedCheckinSteps[1]];
  const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, [], {});
  assert.equal(result.status, 'failed');
  assert.equal(clicks, 1);
});

test('workflow completion: a new check-in clicks once and reads its displayed daily amount', async () => {
  const { body, scope } = fixture();
  const button = new PageElement('button', '立即签到');
  const card = new PageElement('section', '每日签到').append(button);
  body.append(card);
  scope.B = async () => false;
  scope.za = async () => ({ quota: 20, usedQuota: 0, symbol: '$' });
  let clicks = 0;
  scope.M = async (target) => {
    assert.equal(target, button);
    clicks += 1;
    button.text = '今日已签到';
    button.disabled = true;
    card.append(new PageElement('span', '今日已获得'), new PageElement('strong', 'US$6.50'));
    body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    return 'dom';
  };
  const result = await scope.executeSiteCheckin(
    {
      ...site,
      adapter: { quotaPerUnit: 1 },
      checkin: { method: 'workflow', workflow: { steps: savedCheckinSteps.slice(1) } },
    },
    [],
  );
  assert.equal(result.status, 'success', result.message);
  assert.equal(clicks, 1);
  assert.equal(result.metrics.reward, 6.5);
  assert.equal(result.metrics.rewardSymbol, '$');
});

for (const method of ['workflow', 'button', 'auto', 'claim', 'none']) {
  test(`final page check: ${method} reads the balance once after a confirmed receipt`, async () => {
    const { body, scope } = fixture('https://checkin.example/profile');
    const waits = [];
    const savedBalances = [];
    const balance = { quota: 1605.22, usedQuota: 0, symbol: '$', fromVisibleText: true };
    scope.w = async (milliseconds) => waits.push(milliseconds);
    scope.za = async () => balance;
    scope.executeCheckinMethod = async () => {
      body.text = '签到成功\n今天 +$6.4400';
      return { status: 'success' };
    };
    const result = await scope.executeSiteCheckin(
      {
        loginUrl: 'https://checkin.example/login',
        checkin: { method },
        adapter: { quotaPerUnit: 1 },
      },
      [],
      { saveBalance: (snapshot) => savedBalances.push(snapshot) },
    );
    assert.deepEqual(waits, [800]);
    assert.deepEqual(savedBalances, [balance]);
    assert.equal(result.metrics.source, 'visible-reward');
    assert.equal(result.metrics.reward, 6.44);
    assert.equal(result.metrics.balanceDelta, 0);
  });
}

test('final page check: a late new reward ends the wait only after all required actions', async () => {
  for (const claimConfirmSelector of ['', '#reward']) {
    const { body, scope } = fixture();
    const waits = [];
    body.text = '今天 +$5';
    scope.za = async () => ({ quota: 100, usedQuota: 0, fromVisibleText: true });
    scope.executeCheckinMethod = async () => ({ status: 'failed' });
    scope.w = async (milliseconds) => {
      waits.push(milliseconds);
      if (waits.length === 2) body.text = '今天 +$6.44';
    };
    const result = await scope.executeSiteCheckin(
      {
        ...site,
        adapter: { quotaPerUnit: 1 },
        checkin: { method: 'workflow', claimConfirmSelector },
      },
      [],
    );
    if (claimConfirmSelector) {
      assert.equal(result.status, 'failed');
      assert.equal(waits.length, 12);
    } else {
      assert.equal(result.status, 'success');
      assert.equal(result.metrics.reward, 6.44);
      assert.deepEqual(waits, [800, 1000]);
    }
  }
});

for (const method of ['workflow', 'button', 'auto']) {
  for (const receipt of ['签到成功', '今日已签到', '']) {
    test(`missing click response: ${method} checks ${receipt || 'unchanged page'} without resubmitting`, async () => {
      const { body, scope } = fixture('https://checkin.example/profile');
      const button = new PageElement('button', '立即签到', { id: 'submit' });
      body.append(button, new PageElement('div', '今天 +¥0.1943'));
      button.setAttribute = (name, value) => {
        button.attributes[name] = value;
      };
      button.removeAttribute = (name) => {
        delete button.attributes[name];
      };
      const checkin = {
        method,
        buttonSelector: '#submit',
        workflow: { steps: savedCheckinSteps.slice(1) },
      };
      let clicks = 0;
      const waits = [];
      scope._ = 'checkin-run';
      scope.v = 'trusted';
      scope.B = async () => null;
      scope.ne = async () => ({ top: 10, left: 10, width: 180, height: 40 });
      scope.Ke = () => ({ hit: button, blocked: false });
      scope.za = async () => ({ quota: 2.08, usedQuota: null, symbol: '¥', fromVisibleText: true });
      scope.w = async (milliseconds) => {
        waits.push(milliseconds);
        if (receipt) body.append(new PageElement('div', receipt, { role: 'alert' }));
      };
      scope.n = async (request) => {
        assert.equal(request.type, 'TRUSTED_POINTER_CLICK');
        clicks += 1;
        return {
          ok: false,
          error: '可信点击阶段「CDP Input.dispatchMouseEvent」超时（点击结果可能未知）',
        };
      };
      const logs = [];
      const result = await scope.executeSiteCheckin(
        { loginUrl: 'https://checkin.example/login', checkin, adapter: { quotaPerUnit: 1 } },
        logs,
      );
      assert.equal(clicks, 1, result.message);
      assert.equal(result.status, receipt ? 'success' : 'failed', result.message);
      assert.deepEqual(waits, receipt ? [800] : [800, 1000, 1000]);
      assert.match(logs.join('\n'), /浏览器未确认点击/);
      if (!receipt) assert.match(result.message, /未重复点击/);
    });
  }
}

for (const receiptStep of [false, true]) {
  test(`workflow completion: a newly completed button ends the wait with saved assertion ${receiptStep}`, async () => {
    const { scope, button } = pendingProfile();
    const waits = [];
    const advanceClock = scope.w;
    scope.w = async (milliseconds) => {
      waits.push(milliseconds);
      await advanceClock(milliseconds);
    };
    scope.za = async () => ({ quota: 2.08, usedQuota: null, symbol: '¥', fromVisibleText: true });
    scope.B = async () => false;
    scope.M = async () => {
      button.text = '今日已签到';
      button.disabled = true;
      return 'trusted';
    };
    const steps = [savedCheckinSteps[1]];
    if (receiptStep) steps.push({ ...savedCheckinSteps[2], timeoutMs: 5000 });
    const result = await scope.executeSiteCheckin(
      { ...site, checkin: { method: 'workflow', workflow: { steps } } },
      [],
    );
    assert.equal(result.status, 'success', result.message);
    assert.deepEqual(waits, [800]);
    assert.equal(result.metrics.verdict, 'unchanged');
  });
}

test('workflow completion: a delayed completion stops the learned success wait when it appears', async () => {
  const { scope, button } = pendingProfile();
  const advanceClock = scope.w;
  const waits = [];
  scope.B = async () => false;
  scope.M = async () => 'trusted';
  scope.w = async (milliseconds) => {
    waits.push(milliseconds);
    await advanceClock(milliseconds);
    button.text = '今日已签到';
    button.disabled = true;
  };
  const steps = [savedCheckinSteps[1], { ...savedCheckinSteps[2], timeoutMs: 5000 }];
  const result = await scope.executeWorkflowCheckin(site, { workflow: { steps } }, [], {});
  assert.equal(result.status, 'success', result.message);
  assert.deepEqual(waits, [150]);
});

test('workflow completion: a completed button cannot replace a required reward receipt', async () => {
  const { scope, button } = pendingProfile();
  scope.B = async () => false;
  scope.M = async () => {
    button.text = '今日已签到';
    button.disabled = true;
    return 'trusted';
  };
  const result = await scope.executeWorkflowCheckin(
    { ...site, checkin: { method: 'workflow', claimConfirmSelector: '#claim' } },
    { workflow: { steps: savedCheckinSteps.slice(1) } },
    [],
    {},
  );
  assert.equal(result.status, 'failed');
});

test('workflow completion: historical labels cannot bypass the saved action', async () => {
  for (const receipt of [
    new PageElement('div', '', { class: 'calendar-legend' }).append(
      new PageElement('span', '今日已签到'),
    ),
    new PageElement('button', '昨日已签到', { disabled: true }),
    new PageElement('span', '累计已签到 7 天'),
  ]) {
    const { body, scope } = fixture();
    body.append(receipt);
    const result = await scope.executeWorkflowCheckin(
      site,
      { workflow: { steps: [{ type: 'click', selector: '#saved-checkin', timeoutMs: 0 }] } },
      [],
      {},
    );
    assert.equal(result.status, 'failed', receipt.innerText);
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
  const result = await scope.executeWorkflowCheckin(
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

test('checkin result: a workflow click runs once and reports missing evidence once after waiting', async () => {
  const { scope } = pendingProfile();
  let clicks = 0;
  let submissions = 0;
  let resultReads = 0;
  scope.B = async () => false;
  scope.M = async () => {
    clicks += 1;
    return 'dom';
  };
  const logs = [];
  const result = await scope.executeWorkflowCheckin(
    site,
    { workflow: { steps: [{ type: 'click', selector: 'button', timeoutMs: 0 }] } },
    logs,
    {
      async beforeCheckinSubmit() {
        submissions += 1;
      },
      workflowCheckpoint({ phase }) {
        if (phase === 'result') resultReads += 1;
      },
    },
  );
  assert.equal(result.status, 'failed');
  assert.match(result.message, /未读到签到结果证据/);
  assert.equal(clicks, 1);
  assert.equal(submissions, 1);
  assert.ok(resultReads > 1);
  assert.equal(logs.filter((message) => message.includes('工作流步骤已执行完')).length, 1);
});

for (const rewardCount of [1, 8]) {
  test(`workflow target: wait for the learned button before considering ${rewardCount} unrelated rewards`, async () => {
    const { body, scope } = fixture();
    const button = new PageElement('button', '立即签到', { id: 'saved-checkin' });
    body.append(
      ...Array.from(
        { length: rewardCount },
        (_, index) => new PageElement('button', `领取奖励 ${index + 1}`),
      ),
    );
    const advanceClock = scope.w;
    let loaded = false;
    scope.w = async (milliseconds) => {
      await advanceClock(milliseconds);
      if (!loaded) {
        loaded = true;
        body.append(button);
      }
    };
    scope.B = async () => false;
    const clicked = [];
    scope.M = async (target) => {
      clicked.push(target);
      target.text = '已签到';
      target.disabled = true;
      body.append(new PageElement('div', '签到成功', { role: 'alert' }));
      return 'dom';
    };
    const logs = [];
    const result = await scope.executeWorkflowCheckin(
      site,
      {
        workflow: {
          steps: [
            {
              type: 'click',
              selector: '#saved-checkin',
              fingerprint: { tag: 'button', text: '立即签到' },
              timeoutMs: 600,
            },
          ],
        },
      },
      logs,
      {},
    );
    assert.deepEqual(clicked, [button]);
    assert.equal(result.status, 'success', result.message);
    assert.doesNotMatch(logs.join('\n'), /页面控件快照/);
  });
}

test('workflow target: persistent ambiguity stops without clicking after the learned target wait', async () => {
  const { body, scope, context } = fixture();
  body.append(
    ...Array.from({ length: 8 }, (_, index) => new PageElement('button', `领取奖励 ${index + 1}`)),
  );
  scope.M = async () => assert.fail('An ambiguous target must not be clicked');
  const scrolls = [];
  context.window.scrollBy = (horizontal, distance) => scrolls.push(distance);
  const startedAt = context.Date.now();
  const result = await scope.executeWorkflowCheckin(
    site,
    {
      workflow: {
        steps: [
          {
            type: 'click',
            selector: '#saved-checkin',
            fingerprint: { tag: 'button', text: '立即签到' },
            timeoutMs: 600,
          },
        ],
      },
    },
    [],
    {},
  );
  assert.equal(result.status, 'failed');
  assert.match(result.message, /找不到可点击元素/);
  assert.deepEqual(scrolls, []);
  assert.equal(context.Date.now() - startedAt, 600);
});

test('workflow target: a missing saved button does not click a different daily action', async () => {
  const { body, scope } = fixture();
  body.append(new PageElement('button', '每日签到'));
  scope.B = async () => false;
  scope.M = async () => assert.fail('A different label is not the learned check-in action');
  const logs = [];
  const result = await scope.executeWorkflowCheckin(
    site,
    {
      workflow: {
        steps: [
          {
            type: 'click',
            selector: '#saved-checkin',
            fingerprint: { tag: 'button', text: '立即签到' },
            timeoutMs: 600,
          },
        ],
      },
    },
    logs,
    {},
  );
  assert.equal(result.status, 'failed');
  assert.match(result.message, /找不到可点击元素/);
  assert.doesNotMatch(logs.join('\n'), /页面控件快照/);
});

test('checkin result: a rejected identity is never interpreted as an unsuccessful click next to a receipt', async () => {
  const { body, scope } = fixture();
  const card = new PageElement('section').append(new PageElement('button', '打开'));
  body.append(card);
  scope.B = async () => false;
  scope.M = async () => assert.fail('The account must be checked before the click');
  const logs = [];
  await assert.rejects(
    scope.executeWorkflowCheckin(
      site,
      { workflow: { steps: [{ type: 'click', selector: 'button', timeoutMs: 0 }] } },
      logs,
      {
        workflowCheckpoint({ phase }) {
          if (phase === 'action') {
            card.text = '今日已签到';
            throw Error('无法核对当前账号');
          }
        },
      },
    ),
    /无法核对当前账号/,
  );
  assert.equal(scope.Uu().kind, 'already');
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
  await scope.executeWorkflowCheckin(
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

test('workflow route: returning to the learned check-in page does not restart the route', async () => {
  const runtime = fixture('https://learned.test/dashboard');
  const learnedSite = {
    loginUrl: 'https://learned.test/login',
    checkin: { method: 'workflow' },
  };
  const workflow = {
    route: ['/dashboard', '/profile', '/dashboard'],
    identityPath: '/profile',
    steps: [{ type: 'click', selector: '#checkin' }],
  };
  const actions = [];
  const logs = [];
  let routeIndex;
  const options = {
    get workflowRouteIndex() {
      return routeIndex;
    },
    async saveWorkflowRouteIndex(index) {
      routeIndex = index;
    },
  };
  runtime.scope.ff = async (site, step) => {
    actions.push({ path: runtime.context.location.pathname, selector: step.selector });
    return { status: 'success', message: '签到成功' };
  };
  const navigation = await runtime.scope.executeWorkflowCheckin(
    learnedSite,
    { workflow },
    logs,
    options,
  );
  assert.equal(navigation.url, 'https://learned.test/profile');
  assert.equal(routeIndex, 0);
  assert.deepEqual(actions, []);
  runtime.context.location.href = navigation.url;
  const returnToCheckin = await runtime.scope.executeWorkflowCheckin(
    learnedSite,
    { workflow },
    logs,
    options,
  );
  assert.equal(returnToCheckin.url, 'https://learned.test/dashboard');
  assert.equal(routeIndex, 1);
  assert.deepEqual(actions, []);
  runtime.context.location.href = returnToCheckin.url;
  const result = await runtime.scope.executeWorkflowCheckin(
    learnedSite,
    { workflow },
    logs,
    options,
  );
  assert.equal(result.status, 'success');
  assert.equal(routeIndex, 2);
  assert.deepEqual(actions, [{ path: '/dashboard', selector: '#checkin' }]);
});

test('workflow route: a verified profile returns to the dashboard and clicks only its check-in action', async () => {
  const runtime = fixture('https://learned.test/profile');
  const learnedSite = { loginUrl: 'https://learned.test/login' };
  const workflow = {
    route: ['/dashboard', '/profile', '/dashboard'],
    identityPath: '/profile',
    checkinPath: '/dashboard',
    steps: [
      { type: 'click', selector: '#profile-menu', path: '/dashboard', routeIndex: 0 },
      {
        type: 'if',
        condition: { type: 'path', pattern: '/profile' },
        routeIndex: 1,
        then: [{ type: 'click', selector: '#dashboard-menu', path: '/profile', routeIndex: 1 }],
      },
      { type: 'click', selector: '#checkin', path: '/dashboard', routeIndex: 2 },
      { type: 'assert', text: ['签到成功'], result: 'success', timeoutMs: 0 },
    ],
  };
  const actions = [];
  let routeIndex;
  const options = {
    get workflowRouteIndex() {
      return routeIndex;
    },
    async saveWorkflowRouteIndex(index) {
      routeIndex = index;
    },
    async beforeCheckinSubmit() {
      actions.push('submit');
    },
  };
  runtime.body.append(new PageElement('button', '儀表盤', { id: 'dashboard-menu' }));
  runtime.scope.B = async () => false;
  runtime.scope.M = async (target) => {
    const id = target.getAttribute('id');
    actions.push(id);
    if (id === 'dashboard-menu') {
      runtime.context.location.href = 'https://learned.test/dashboard';
      runtime.body.children = [];
      runtime.body.append(
        new PageElement('button', '个人资料', { id: 'profile-menu' }),
        new PageElement('button', '立即签到', { id: 'checkin' }),
      );
    } else if (id === 'checkin') {
      runtime.body.append(new PageElement('div', '签到成功', { role: 'alert' }));
    } else assert.fail('The earlier dashboard visit must not be replayed');
    return 'dom';
  };
  const navigation = await runtime.scope.executeWorkflowCheckin(
    learnedSite,
    { workflow },
    [],
    options,
  );
  assert.equal(navigation.url, 'https://learned.test/dashboard');
  assert.equal(routeIndex, 1);
  const result = await runtime.scope.executeWorkflowCheckin(learnedSite, { workflow }, [], options);
  assert.equal(result.status, 'success', result.message);
  assert.equal(routeIndex, 2);
  assert.deepEqual(actions, ['dashboard-menu', 'submit', 'checkin']);
});

test('workflow route: an unreachable check-in page does not execute its actions on the identity page', async () => {
  const runtime = fixture('https://learned.test/profile');
  const learnedSite = { loginUrl: 'https://learned.test/login' };
  const workflow = {
    route: ['/profile', '/dashboard'],
    identityPath: '/profile',
    steps: [{ type: 'click', selector: '#checkin' }],
  };
  runtime.scope.ff = async () => assert.fail('Check-in actions must wait for the learned page');
  const result = await runtime.scope.mf(learnedSite, workflow, [], { skipRouteAdvance: true });
  assert.equal(result.status, 'navigate');
  assert.equal(result.url, 'https://learned.test/dashboard');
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
      scope.executeCheckinMethod(site, site.checkin, 'none', [], {
        loginHappenedThisRun: true,
        ...options,
      }),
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
    const outcome = await scope.executeSiteCheckin(site, steps, {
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
      const result = await scope.executeCheckinMethod(
        { ...site, checkin },
        checkin,
        method,
        [],
        {},
      );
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
      const result = await scope.executeCheckinMethod({ ...site, checkin }, checkin, method, [], {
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
  const result = await scope.executeCheckinMethod({ ...site, checkin }, checkin, 'auto', [], {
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
    const result = await scope.executeCheckinMethod({ ...site, checkin }, checkin, 'auto', [], {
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
  const result = await scope.executeCheckinMethod({ ...site, checkin }, checkin, 'auto', [], {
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

test('workflow required reward cannot reuse the main check-in receipt', async () => {
  const { body, button, scope } = pendingProfile();
  const reward = new PageElement('button', '领取奖励', { id: 'reward' });
  const actions = [];
  scope.B = async () => false;
  scope.M = async (control) => {
    actions.push(control.innerText);
    if (control === button) {
      button.disabled = true;
      button.text = '今日已签到';
      body.append(new PageElement('div', '签到成功', { role: 'alert' }), reward);
    } else {
      assert.equal(control, reward);
    }
    return 'dom';
  };
  const checkin = { ...site.checkin, claimConfirmSelector: '#reward' };
  const result = await scope.executeWorkflowCheckin(
    { ...site, checkin },
    {
      workflow: {
        steps: [savedCheckinSteps[1], { type: 'click', selector: 'text=领取奖励', timeoutMs: 0 }],
      },
    },
    [],
    {},
  );
  assert.deepEqual(actions, ['立即签到', '领取奖励']);
  assert.notEqual(result.status, 'success', result.message);
});

test('workflow required reward succeeds after a new reward receipt appears', async () => {
  const { body, button, scope } = pendingProfile();
  const reward = new PageElement('button', '领取奖励', { id: 'reward' });
  const actions = [];
  scope.B = async () => false;
  scope.M = async (control) => {
    actions.push(control.innerText);
    if (control === button) {
      button.disabled = true;
      button.text = '今日已签到';
      body.append(new PageElement('div', '签到成功', { role: 'alert' }), reward);
    } else {
      assert.equal(control, reward);
      body.append(new PageElement('div', '奖励已到账', { role: 'alert' }));
    }
    return 'dom';
  };
  const checkin = { ...site.checkin, claimConfirmSelector: '#reward' };
  const result = await scope.executeWorkflowCheckin(
    { ...site, checkin },
    {
      workflow: {
        steps: [savedCheckinSteps[1], { type: 'click', selector: 'text=领取奖励', timeoutMs: 0 }],
      },
    },
    [],
    {},
  );
  assert.deepEqual(actions, ['立即签到', '领取奖励']);
  assert.equal(result.status, 'success', result.message);
});

for (const preset of [
  {
    name: '1412',
    successText: ['签到成功', '今天 +'],
    alreadyText: ['已签到', '今日已签到'],
    oldAmount: '今天 +$8',
    newAmount: '今天 +$9',
  },
  {
    name: '100xLabs shared preset',
    successText: ['签到成功', 'Checked in — got'],
    alreadyText: ['今日已签到', 'Already checked in today'],
    oldAmount: 'Checked in — got $8',
    newAmount: 'Checked in — got $9',
  },
]) {
  for (const changed of [false, true]) {
    test(`${preset.name}: ${changed ? 'a changed' : 'an unchanged'} old reward amount ${changed ? 'confirms quickly' : 'cannot confirm'} the current workflow`, async () => {
      const { body, scope } = fixture();
      const advanceClock = scope.w;
      const waits = [];
      scope.w = async (milliseconds) => {
        waits.push(milliseconds);
        await advanceClock(milliseconds);
      };
      const button = new PageElement('button', '立即签到', { id: 'checkin' });
      const reward = new PageElement('p', preset.oldAmount);
      body.append(
        new PageElement('section').append(new PageElement('h2', '每日签到'), button, reward),
      );
      scope.B = async () => false;
      scope.M = async (control) => {
        assert.equal(control, button);
        if (changed) reward.text = preset.newAmount;
        return 'dom';
      };
      const result = await scope.executeWorkflowCheckin(
        {
          ...site,
          checkin: {
            method: 'workflow',
            buttonSelector: 'button >> text=立即签到',
            successText: preset.successText,
            alreadyText: preset.alreadyText,
          },
        },
        {
          workflow: {
            steps: [{ type: 'click', selector: '#checkin', timeoutMs: 0 }],
          },
        },
        [],
        {},
      );
      if (changed) {
        assert.equal(result.status, 'success', result.message);
        assert.deepEqual(waits, []);
      } else {
        assert.notEqual(result.status, 'success');
        assert.ok(waits.length > 0);
      }
    });
  }
}
