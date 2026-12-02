const assert = require('node:assert/strict');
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

function fixture() {
  let now = 1000;
  const body = new PageElement('body');
  const documentElement = new PageElement('html').append(body);
  const document = {
    body,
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
    location: new URL('https://napi.kid1412.qzz.io/profile'),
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
  return { body, document, scope };
}

const site = {
  loginUrl: 'https://napi.kid1412.qzz.io/sign-in',
  checkin: { method: 'workflow' },
};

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
