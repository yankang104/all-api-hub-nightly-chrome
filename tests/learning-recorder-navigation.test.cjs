const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const esbuild = require('esbuild');

const workspace = path.resolve(__dirname, '..');
const plain = (value) => JSON.parse(JSON.stringify(value));
const contentBundle = esbuild.buildSync({
  stdin: {
    contents: `
      import { initializeContentModules } from './src/shared/content-runtime.js';
      import { createSharedAutoContent } from './src/shared/content-support.js';
      import { createLearningAutoContent } from './src/modules/learning/content.js';
      import { createCheckinAutoContent } from './src/modules/checkin/content.js';
      import { createSliderAutoContent } from './src/modules/slider/content.js';
      export function createRuntime() {
        const scope = Object.create(null);
        const modules = {
          shared: createSharedAutoContent(scope),
          learning: createLearningAutoContent(scope),
          checkin: createCheckinAutoContent(scope),
          slider: createSliderAutoContent(scope),
        };
        initializeContentModules(modules);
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

class Element {
  constructor(tag, attributes = {}, text = '') {
    this.tagName = tag.toUpperCase();
    this.nodeType = 1;
    this.attributes = { ...attributes };
    this.id = attributes.id ?? '';
    this.className = attributes.class ?? '';
    this.type = attributes.type ?? (tag === 'input' ? 'text' : '');
    this.href = attributes.href ?? '';
    this.disabled = attributes.disabled === true;
    this.hidden = attributes.hidden === true;
    this.cursor = attributes.cursor;
    this.text = text;
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.scrollTop = 0;
    this.scrollHeight = 600;
    this.clientHeight = 600;
    this.style = { setProperty() {} };
  }
  append(...children) {
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
    return this;
  }
  get textContent() {
    return [this.text, ...this.children.map((child) => child.textContent)]
      .filter(Boolean)
      .join(' ');
  }
  set textContent(value) {
    this.text = value;
    this.children = [];
  }
  addEventListener() {}
  attachShadow() {
    this.renderedShadow = new Element('shadow-root');
    return this.renderedShadow;
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  remove() {
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }
  get innerText() {
    return this.hidden
      ? ''
      : [this.text, ...this.children.map((child) => child.innerText)].filter(Boolean).join(' ');
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  hasAttribute(name) {
    return Object.hasOwn(this.attributes, name);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getRootNode() {
    let root = this;
    while (root.parentElement) root = root.parentElement;
    return root.ownerDocument ?? root;
  }
  getBoundingClientRect() {
    let visible = true;
    for (let element = this; element; element = element.parentElement)
      if (element.hidden) visible = false;
    return {
      left: 20,
      top: 20,
      width: visible ? 160 : 0,
      height: visible ? 80 : 0,
      right: 180,
      bottom: 100,
    };
  }
  contains(element) {
    return element === this || this.children.some((child) => child.contains(element));
  }
  matches(selector) {
    return selector.split(',').some((candidate) => this.matchesComplex(candidate.trim()));
  }
  matchesComplex(selector) {
    const direct = selector.split(/\s*>\s*/);
    if (direct.length > 1) {
      return (
        this.matchesComplex(direct.pop()) &&
        !!this.parentElement?.matchesComplex(direct.join(' > '))
      );
    }
    const descendants = selector.split(/\s+(?![^\[]*\])/);
    if (descendants.length > 1) {
      return (
        this.matchesComplex(descendants.pop()) &&
        !!this.parentElement?.closest(descendants.join(' '))
      );
    }
    for (const [, negative] of selector.matchAll(/:not\(([^)]+)\)/g))
      if (this.matchesComplex(negative)) return false;
    let candidate = selector.replace(/:not\([^)]+\)/g, '');
    const nth = candidate.match(/:nth-of-type\((\d+)\)/);
    if (nth) {
      const siblings = this.parentElement?.children.filter(
        (element) => element.tagName === this.tagName,
      ) ?? [this];
      if (siblings.indexOf(this) + 1 !== Number(nth[1])) return false;
      candidate = candidate.replace(nth[0], '');
    }
    const tag = candidate.match(/^[a-z][\w-]*/i)?.[0];
    if (tag && tag.toUpperCase() !== this.tagName) return false;
    for (const [
      ,
      attribute,
      operator,
      quoted,
      singleQuoted,
      unquoted,
      insensitive,
    ] of candidate.matchAll(
      /\[([\w-]+)(?:\s*([*^$|~]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*(i)?\]/g,
    )) {
      const value = this.getAttribute(attribute);
      if (value === null) return false;
      if (!operator) continue;
      const raw = quoted ?? singleQuoted ?? unquoted;
      const expected = insensitive ? raw.toLowerCase() : raw;
      const actual = insensitive ? String(value).toLowerCase() : String(value);
      if (operator === '=' && actual !== expected) return false;
      if (operator === '*=' && !actual.includes(expected)) return false;
      if (operator === '^=' && !actual.startsWith(expected)) return false;
      if (operator === '$=' && !actual.endsWith(expected)) return false;
    }
    candidate = candidate.replace(/\[[^\]]+\]/g, '');
    for (const [, prefix, value] of candidate.matchAll(/([.#])([\w-]+)/g)) {
      if (prefix === '#' && this.id !== value) return false;
      if (prefix === '.' && !this.className.split(/\s+/).includes(value)) return false;
    }
    return !!selector;
  }
  closest(selector) {
    for (let element = this; element; element = element.parentElement)
      if (element.matches(selector)) return element;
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
class Button extends Element {
  constructor(text, attributes = {}) {
    super('button', attributes, text);
  }
}
class Input extends Element {
  constructor(tag, attributes) {
    super(tag, attributes);
    this.autocomplete = attributes.autocomplete ?? '';
    this.name = attributes.name ?? '';
    this.value = '';
  }
}
class Textarea extends Element {}
class Form extends Element {}
class Anchor extends Element {
  constructor(text, href) {
    super('a', { href }, text);
  }
}

function recorderFixture({ url = 'https://site.test/login', kind = 'login' } = {}) {
  let now = 1000;
  let nextTimer = 0;
  const timers = new Map();
  const intervals = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();
  function listen(listeners, type, callback) {
    const callbacks = listeners.get(type) ?? new Set();
    callbacks.add(callback);
    listeners.set(type, callbacks);
  }
  function unlisten(listeners, type, callback) {
    listeners.get(type)?.delete(callback);
  }
  function emit(listeners, type, event = {}) {
    for (const callback of listeners.get(type) ?? []) callback(event);
  }
  const body = new Element('body');
  const html = new Element('html').append(body);
  const document = {
    body,
    title: '账号',
    documentElement: html,
    createElement: (tag) => new Element(tag),
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    querySelector: (selector) => body.querySelector(selector),
    visibilityState: 'visible',
    addEventListener: (type, callback) => listen(documentListeners, type, callback),
    removeEventListener: (type, callback) => unlisten(documentListeners, type, callback),
  };
  html.ownerDocument = document;
  const location = new URL(url);
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const computedStyle = (element) => {
    let cursor = 'auto';
    for (let node = element; node; node = node.parentElement) {
      if (node.cursor) {
        cursor = node.cursor;
        break;
      }
    }
    return {
      display: element.hidden ? 'none' : 'block',
      visibility: 'visible',
      opacity: '1',
      overflowY: 'visible',
      cursor,
    };
  };
  const window = {
    getComputedStyle: computedStyle,
    innerWidth: 1024,
    innerHeight: 768,
    scrollY: 0,
    addEventListener: (type, callback) => listen(windowListeners, type, callback),
    removeEventListener: (type, callback) => unlisten(windowListeners, type, callback),
  };
  window.top = window.self = window;
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    console,
    URL,
    Date: Clock,
    Event,
    CustomEvent: class CustomEvent extends Event {
      constructor(type, options = {}) {
        super(type, options);
        this.detail = options.detail;
      }
    },
    AbortController,
    Element,
    HTMLElement: Element,
    HTMLButtonElement: Button,
    HTMLInputElement: Input,
    HTMLTextAreaElement: Textarea,
    HTMLFormElement: Form,
    HTMLAnchorElement: Anchor,
    ShadowRoot: class ShadowRoot {},
    Uint8Array,
    TextDecoder,
    TextEncoder,
    location,
    document,
    window,
    history: { pushState() {}, replaceState() {} },
    getComputedStyle: computedStyle,
    setTimeout(callback, delay) {
      const timer = ++nextTimer;
      timers.set(timer, { callback, at: now + delay });
      return timer;
    },
    clearTimeout: (timer) => timers.delete(timer),
    setInterval(callback, delay) {
      const timer = ++nextTimer;
      intervals.set(timer, { callback, delay });
      return timer;
    },
    clearInterval: (timer) => intervals.delete(timer),
    chrome: { runtime: { id: 'test-extension' } },
    fetch: async () => {
      throw new Error('Learning recorder must not execute a draw or make network requests');
    },
  });
  vm.runInContext(contentBundle, context);
  const scope = module.exports.createRuntime();
  const events = [];
  const recorder = new scope.Ng({
    kind,
    onEvent: (event) => events.push(plain(event)),
  });
  recorder.attach();
  function click(target) {
    const composedPath = [];
    for (let node = target; node; node = node.parentElement) composedPath.push(node);
    composedPath.push(document);
    recorder.onClick({
      target,
      composedPath: () => composedPath,
      clientX: 60,
      clientY: 50,
      detail: 1,
    });
  }
  function advance(milliseconds) {
    const end = now + milliseconds;
    for (;;) {
      const due = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!due || due[1].at > end) break;
      const [timer, { callback, at }] = due;
      timers.delete(timer);
      now = at;
      callback();
    }
    now = end;
  }
  function input(target, value) {
    target.value = value;
    emit(documentListeners, 'input', { composedPath: () => [target, body] });
  }
  return {
    body,
    document,
    scope,
    recorder,
    events,
    click,
    input,
    advance,
    timers,
    location,
    tickIntervals(delay) {
      for (const interval of intervals.values()) if (interval.delay === delay) interval.callback();
    },
    documentListeners,
    windowListeners,
    emitDocument: (type, event) => emit(documentListeners, type, event),
    emitWindow: (type, event) => emit(windowListeners, type, event),
  };
}

function loginForm(fixture) {
  const form = new Form('form');
  const password = new Input('input', { id: 'password', type: 'password' });
  const button = new Button('登录', { id: 'login-submit', type: 'submit' });
  fixture.body.append(form.append(password, button));
  return { form, password, button };
}

for (const path of ['/', '/account', '/member', '/profile']) {
  test(`learning guide: visible login at ${path} waits for the actual page change at the same URL`, async () => {
    const fixture = recorderFixture({ url: `https://site.test${path}`, kind: 'both' });
    const { scope, body, document } = fixture;
    fixture.recorder.detach();
    body.append(new Element('h1', {}, '登录'));
    const { form, password } = loginForm(fixture);
    const username = new Input('input', { id: 'username', autocomplete: 'username' });
    form.append(username);
    const session = {
      kind: 'both',
      events: [],
      identitySite: {
        loginUrl: fixture.location.href,
        identitySource: { pagePath: '/personal' },
      },
    };
    const saved = [];
    const navigations = [];
    let reads = 0;
    scope.qi = async () => {
      reads += 1;
      return null;
    };
    scope.w = async () => {};
    scope.Bg.begin(session);
    const learning = scope.zg(
      'both',
      async (event) => {
        scope.Bg.push(event);
        saved.push(plain(event));
        return { ok: true };
      },
      [],
      async () => ({ ok: true }),
      session,
      { navigate: (url) => navigations.push(url) },
    );
    learning.start();
    const host = document.querySelector('[data-checkin-learning-guide]');
    const card = host.renderedShadow.querySelector('.card');
    const title = () => card.querySelector('.title').textContent;
    const progress = () => scope.jm(saved, 'both');
    assert.match(title(), /① 请登录/);
    fixture.input(username, 'example');
    fixture.input(password, 'not-recorded');
    fixture.emitDocument('submit', { target: form });
    fixture.advance(300);
    fixture.tickIntervals(200);
    await learning.flush();
    assert.ok(saved.some((event) => event.loginAction === 'submit'));
    assert.equal(progress().stage, 'login');
    assert.match(title(), /① 请登录/);
    assert.equal(reads, 0);
    assert.deepEqual(navigations, []);
    const rejection = new Element('div', { role: 'alert' }, '登录失败：密码错误');
    body.append(rejection);
    fixture.tickIntervals(200);
    assert.equal(progress().stage, 'login');
    assert.equal(saved.at(-1).status, 'failed');
    rejection.remove();
    form.remove();
    fixture.tickIntervals(200);
    assert.equal(progress().stage, 'login');
    const signOut = new Button('退出登录');
    body.append(signOut);
    fixture.advance(200);
    fixture.tickIntervals(200);
    fixture.tickIntervals(200);
    assert.equal(progress().stage, 'profile');
    assert.match(title(), /②/);
    assert.equal(saved.filter((event) => event.status === 'authenticated').length, 1);
    assert.equal(saved.filter((event) => event.type === 'navigation').length, 1);
    body.append(form);
    fixture.advance(200);
    fixture.tickIntervals(200);
    assert.equal(progress().stage, 'login');
    assert.match(title(), /① 请登录/);
    assert.deepEqual(navigations, []);
    learning.stop();
    scope.Bg.end();
  });
}

test('learning recorder: a profile that finishes rendering keeps the matching login name', async () => {
  const fixture = recorderFixture({ url: 'https://site.test/member' });
  const first = {
    source: 'visible',
    username: 'alice',
    identitySource: { pageFields: { username: '#login' } },
  };
  const full = {
    ...first,
    email: 'alice@example.test',
    identitySource: { pageFields: { username: '#login', email: '#email' } },
  };
  let reading = first;
  const saved = [];
  const monitor = fixture.scope.createLearningIdentityMonitor(
    async (observation) => {
      saved.push(plain(observation));
      return { ok: true };
    },
    { readVisible: () => reading },
  );
  monitor.start();
  reading = full;
  fixture.tickIntervals(650);
  await new Promise(setImmediate);
  assert.deepEqual(saved, [{ identity: full, path: '/member' }]);
  reading = first;
  fixture.tickIntervals(650);
  await new Promise(setImmediate);
  assert.equal(saved.length, 1);
  monitor.stop();
  fixture.recorder.detach();
});

test('learning recorder: a new page, field selection or login needs two fresh readings', async () => {
  const fixture = recorderFixture({ url: 'https://site.test/member' });
  const saved = [];
  let phase = 'current';
  let reading = { source: 'visible', email: 'alice@example.test' };
  const monitor = fixture.scope.createLearningIdentityMonitor(
    async (observation) => {
      saved.push(plain(observation));
      return { ok: true };
    },
    { readVisible: () => reading, loginPhase: () => phase },
  );
  monitor.start();
  fixture.location.hash = '#/profile';
  fixture.tickIntervals(650);
  await new Promise(setImmediate);
  assert.equal(saved.length, 0);
  reading = { ...reading, selectedFields: ['email'] };
  fixture.tickIntervals(650);
  await new Promise(setImmediate);
  assert.equal(saved.length, 0);
  fixture.tickIntervals(650);
  phase = 'next';
  await new Promise(setImmediate);
  assert.equal(saved.length, 0);
  fixture.tickIntervals(650);
  await new Promise(setImmediate);
  assert.equal(saved.length, 0);
  fixture.tickIntervals(650);
  await new Promise(setImmediate);
  assert.deepEqual(saved, [{ identity: reading, path: '/member#/profile' }]);
  monitor.stop();
  fixture.recorder.detach();
});

test('learning recorder: ending during a profile test saves both the login and tested page before stopping', async () => {
  const fixture = recorderFixture({ url: 'https://site.test/member#/profile', kind: 'both' });
  const { scope, recorder, location } = fixture;
  recorder.detach();
  const { form } = loginForm(fixture);
  const loginSaved = Promise.withResolvers();
  const observations = [];
  const states = [];
  const session = {
    identitySite: { loginUrl: 'https://site.test/login' },
  };
  let reads = 0;
  scope.w = async () => {};
  scope.qi = async () => {
    reads += 1;
    return { source: 'api', userId: '304', identitySource: { endpoint: '/api/me' } };
  };
  const learning = scope.zg(
    'both',
    async (event) => {
      if (event.type === 'login-state') states.push(event.status);
      if (event.status === 'authenticated') await loginSaved.promise;
      return { ok: true };
    },
    [],
    async (observation) => {
      observations.push(plain(observation));
      return { ok: true };
    },
    session,
  );
  learning.start();
  form.remove();
  const testing = learning.testIdentity();
  let finished = false;
  const finishing = learning.finish().then(() => {
    finished = true;
  });
  await testing;
  assert.equal(reads, 2);
  assert.equal(observations.length, 1);
  assert.equal(observations[0].profilePageTested, true);
  assert.equal(observations[0].path, location.pathname + location.hash);
  assert.deepEqual(states, ['pending', 'authenticated']);
  assert.equal(finished, false);
  loginSaved.resolve();
  await finishing;
  assert.equal(finished, true);
  loginForm(fixture);
  fixture.tickIntervals(200);
  assert.equal(states.length, 2);
  learning.start();
  assert.equal(states.at(-1), 'pending');
  learning.stop();
});

test('learning recorder: an unchanged logout page records its login state only once', () => {
  const fixture = recorderFixture({ url: 'https://site.test/logout' });
  loginForm(fixture);
  fixture.recorder.site = { loginUrl: 'https://site.test/login' };
  fixture.tickIntervals(200);
  fixture.tickIntervals(200);
  fixture.tickIntervals(200);
  const states = fixture.events.filter((event) => event.type === 'login-state');
  assert.deepEqual(
    states.map((event) => event.status),
    ['pending'],
  );
  fixture.recorder.detach();
});

for (const lifecycle of ['pagehide', 'hidden']) {
  test(`learning recorder: ${lifecycle} saves the last input state before timers run`, () => {
    const fixture = recorderFixture();
    const { password } = loginForm(fixture);
    const privatePassword = 'never-save-this-password';
    fixture.input(password, privatePassword);
    fixture.input(password, '');
    assert.equal(fixture.events.at(-1).hasValue, true);
    if (lifecycle === 'pagehide') fixture.emitWindow('pagehide', { persisted: true });
    else {
      fixture.document.visibilityState = 'hidden';
      fixture.emitDocument('visibilitychange');
    }
    assert.equal(fixture.events.at(-1).hasValue, false);
    assert.equal(fixture.recorder.pendingFill, null);
    assert.equal(fixture.timers.size, 0);
    assert.equal(JSON.stringify(fixture.events).includes(privatePassword), false);
    const savedCount = fixture.events.length;
    fixture.emitWindow('pagehide');
    fixture.advance(1000);
    assert.equal(fixture.events.length, savedCount);
    assert.equal(fixture.recorder.attached, true);
    fixture.input(password, 'another-private-password');
    assert.equal(fixture.events.length, savedCount + 1);
  });
}

test('learning recorder: a visible page does not settle input early', () => {
  const fixture = recorderFixture();
  const { password } = loginForm(fixture);
  fixture.input(password, 'private-password');
  const savedCount = fixture.events.length;
  fixture.emitDocument('visibilitychange');
  assert.equal(fixture.events.length, savedCount);
  assert.notEqual(fixture.recorder.pendingFill, null);
  fixture.advance(700);
  assert.equal(fixture.events.length, savedCount + 1);
  assert.equal(fixture.recorder.pendingFill, null);
});

test('learning recorder: clicking login saves input before the submission event', () => {
  const fixture = recorderFixture();
  const { password, button } = loginForm(fixture);
  fixture.input(password, 'private-login-password');
  fixture.input(password, '');
  fixture.click(button);
  assert.deepEqual(
    fixture.events.filter((event) => event.type === 'fill').map((event) => event.hasValue),
    [true, false],
  );
  assert.equal(fixture.events.at(-1).loginAction, 'submit');
  assert.equal(fixture.recorder.pendingFill, null);
  assert.equal(JSON.stringify(fixture.events).includes('private-login-password'), false);
});

test('learning recorder: the submit event saves input after a recorded login click', () => {
  const fixture = recorderFixture();
  const { form, password, button } = loginForm(fixture);
  fixture.click(button);
  fixture.input(password, 'private-submit-password');
  fixture.input(password, '');
  fixture.emitDocument('submit', { target: form });
  assert.equal(fixture.events.at(-1).hasValue, false);
  assert.equal(fixture.events.filter((event) => event.loginAction === 'submit').length, 1);
  assert.equal(fixture.recorder.pendingFill, null);
  assert.equal(JSON.stringify(fixture.events).includes('private-submit-password'), false);
});

test('learning recorder: pressing Enter and submitting records one login event', () => {
  const fixture = recorderFixture();
  const { form, password } = loginForm(fixture);
  fixture.input(password, 'private-enter-password');
  fixture.emitDocument('keydown', { key: 'Enter', target: password });
  fixture.emitDocument('submit', { target: form });
  fixture.emitWindow('pagehide');
  const submissions = fixture.events.filter((event) => event.loginAction === 'submit');
  assert.equal(submissions.length, 1);
  assert.equal(submissions[0].key, 'Enter');
  assert.equal(fixture.recorder.pendingFill, null);
  assert.equal(JSON.stringify(fixture.events).includes('private-enter-password'), false);
});

test('learning recorder: pagehide settles click results before the page is discarded', () => {
  const fixture = recorderFixture({ url: 'https://site.test/daily', kind: 'checkin' });
  const button = new Button('领取奖励', { id: 'daily-claim', type: 'button' });
  fixture.body.append(button);
  fixture.click(button);
  assert.equal(fixture.recorder.pending.size, 1);
  fixture.body.append(new Element('p', {}, '签到成功'));
  fixture.emitWindow('pagehide');
  assert.equal(fixture.recorder.pending.size, 0);
  assert.equal(fixture.timers.size, 0);
  assert.equal(fixture.events.at(-1).evidence.kind, 'success');
  assert.equal(fixture.events.at(-1).path, '/daily');
  const savedCount = fixture.events.length;
  fixture.advance(1000);
  assert.equal(fixture.events.length, savedCount);
});

test('learning recorder: stopping removes page lifecycle listeners', () => {
  const fixture = recorderFixture();
  const { password } = loginForm(fixture);
  assert.equal(fixture.windowListeners.get('pagehide').size, 1);
  assert.equal(fixture.documentListeners.get('visibilitychange').size, 1);
  fixture.recorder.detach();
  assert.equal(fixture.windowListeners.get('pagehide').size, 0);
  assert.equal(fixture.documentListeners.get('visibilitychange').size, 0);
  const savedCount = fixture.events.length;
  fixture.input(password, 'private-stopped-password');
  fixture.emitWindow('pagehide');
  fixture.document.visibilityState = 'hidden';
  fixture.emitDocument('visibilitychange');
  assert.equal(fixture.events.length, savedCount);
  fixture.recorder.attach();
  assert.equal(fixture.windowListeners.get('pagehide').size, 1);
  assert.equal(fixture.documentListeners.get('visibilitychange').size, 1);
});

test('learning guide: relogin keeps logout valid through floating guide updates', () => {
  const fixture = recorderFixture();
  const guide = fixture.scope.Rg({ doc: fixture.document, canRender: () => true });
  guide.begin({ kind: 'login', checkinMethod: 'relogin', events: [] });
  const host = fixture.body.children.find((element) =>
    element.hasAttribute('data-checkin-learning-guide'),
  );
  const guideCard = host.renderedShadow.children.find((element) => element.className === 'card');
  const warning = guideCard.children.find((element) => element.className === 'warning');
  assert.match(guideCard.textContent, /已登录时先退出/);
  assert.match(guideCard.textContent, /本账号登录/);
  assert.match(guideCard.textContent, /个人资料页确认身份/);
  assert.match(guideCard.textContent, /结束学习/);
  guide.push({ type: 'click', label: '退出登录', path: '/account', at: 1000 });
  assert.equal(warning.textContent, '');
  assert.match(guideCard.textContent, /退出是本次学习的正常步骤/);
  guide.push({
    type: 'fill',
    selector: '#password',
    fieldRole: 'password',
    hasValue: true,
    path: '/login',
    at: 1100,
  });
  guide.push({ type: 'click', label: '登录', loginAction: 'submit', path: '/login', at: 1200 });
  assert.doesNotMatch(guideCard.textContent, /已录到登录动作/);
  guide.push({ type: 'login-state', status: 'authenticated', path: '/profile', at: 1300 });
  assert.match(guideCard.textContent, /已录到登录动作/);
  assert.match(guideCard.textContent, /确认账号身份后结束学习/);
  assert.equal(warning.textContent, '');
  assert.doesNotMatch(guideCard.textContent, /建议保存|不要点「退出登录」/);
  guide.end();
  assert.equal(fixture.body.children.includes(host), false);
});

test('learning guide: a new general session keeps the existing logout warning', () => {
  const fixture = recorderFixture();
  const guide = fixture.scope.Rg({ doc: fixture.document, canRender: () => true });
  guide.begin({ kind: 'login', checkinMethod: 'relogin', events: [] });
  guide.end();
  guide.begin({ kind: 'both', events: [] });
  guide.push({ type: 'click', label: '退出登录', path: '/account', at: 1000 });
  const host = fixture.body.children.find((element) =>
    element.hasAttribute('data-checkin-learning-guide'),
  );
  const guideCard = host.renderedShadow.children.find((element) => element.className === 'card');
  const warning = guideCard.children.find((element) => element.className === 'warning');
  assert.equal(warning.textContent, fixture.scope.Fm);
  assert.doesNotMatch(guideCard.textContent, /退出是本次学习的正常步骤/);
});

test('learning guide: a configured login-as-checkin session has no button step', () => {
  const fixture = recorderFixture();
  const guide = fixture.scope.Rg({ doc: fixture.document, canRender: () => true });
  guide.begin({ kind: 'both', checkinMethod: 'none', events: [] });
  const host = fixture.body.children.find((element) =>
    element.hasAttribute('data-checkin-learning-guide'),
  );
  const guideCard = host.renderedShadow.children.find((element) => element.className === 'card');
  assert.match(guideCard.textContent, /本站已设为「登录即签到」/);
  assert.match(guideCard.textContent, /个人资料页确认当前账号/);
  assert.match(guideCard.textContent, /不用找签到按钮/);
  assert.doesNotMatch(guideCard.textContent, /请完成一次签到|请前往签到页/);
  assert.equal(fixture.scope.Bm(fixture.scope.jm([], 'both'), 'none').total, 2);
  for (const event of [
    {
      type: 'fill',
      selector: '#password',
      fieldRole: 'password',
      hasValue: true,
      path: '/login',
      at: 1100,
    },
    { type: 'click', label: '登录', loginAction: 'submit', path: '/login', at: 1200 },
    { type: 'navigation', path: '/profile', at: 1300 },
  ]) {
    guide.push(event);
  }
  assert.match(guideCard.textContent, /登录成功并确认账号后，点「结束学习」/);
  assert.doesNotMatch(guideCard.textContent, /请完成一次签到|请前往签到页/);
  guide.end();
});

test('learning guide: the account page stays current on the profile page until the check-in page is reached', () => {
  const fixture = recorderFixture();
  const sessionEvents = [
    { type: 'click', label: '登录', loginAction: 'submit', path: '/login', at: 1000 },
    { type: 'navigation', path: '/profile', at: 1100 },
    { type: 'login-state', status: 'authenticated', path: '/profile', at: 1150 },
  ];
  const profileState = fixture.scope.jm(sessionEvents, 'both');
  assert.equal(profileState.stage, 'profile');
  assert.equal(fixture.scope.Bm(profileState, 'auto').step, 2);
  const checkinState = fixture.scope.jm(
    [...sessionEvents, { type: 'navigation', path: '/check-in', at: 1200 }],
    'both',
  );
  assert.equal(checkinState.stage, 'checkin');
  assert.equal(fixture.scope.Bm(checkinState, 'auto').step, 3);
});

test('learning guide: recognized text cannot advance login until the page confirms it', () => {
  const fixture = recorderFixture();
  const guide = fixture.scope.Rg({ doc: fixture.document, canRender: () => true });
  guide.begin({ kind: 'both', events: [] });
  const host = fixture.body.children.find((element) =>
    element.hasAttribute('data-checkin-learning-guide'),
  );
  const card = host.renderedShadow.children.find((element) => element.className === 'card');
  const result = card.children.find((element) => element.className === 'identity-result');
  const status = card.children.find((element) => element.className === 'identity-status');
  const title = card.children.find((element) => element.className === 'title');
  const recognized = '已识别 登录名「study104」，邮箱「330627052@qq.com」 · 读取位置：/profile';
  guide.setIdentityStatus(recognized, null, recognized);
  assert.equal(result.textContent, recognized);
  assert.equal(status.textContent, '');
  assert.match(title.textContent, /请登录/);
  guide.push({ type: 'login-state', status: 'authenticated', path: '/profile', at: 1000 });
  assert.doesNotMatch(title.textContent, /请登录/);
  assert.equal(
    card.children.find((element) => element.className === 'steps').children[1].className,
    'step step-current',
  );
  guide.setIdentityStatus('点击页面中自己的邮箱', 'email', recognized);
  assert.equal(result.textContent, recognized);
  assert.equal(status.textContent, '点击页面中自己的邮箱');
  assert.doesNotMatch(title.textContent, /请登录/);
  guide.setIdentityStatus('已清除当前页面的身份识别结果', null, '');
  assert.equal(result.textContent, '');
  assert.equal(status.textContent, '已清除当前页面的身份识别结果');
  guide.end();
});

test('learning guide: distinguish saved URLs from this recording and restore them after a page change', () => {
  const fixture = recorderFixture();
  const guide = fixture.scope.Rg({ doc: fixture.document, canRender: () => true });
  const session = {
    kind: 'both',
    events: [],
    identitySite: { loginUrl: 'https://site.test/login' },
    savedPages: { profile: 'https://site.test/old' },
  };
  const pageText = () => {
    const host = fixture.body.children.find((element) =>
      element.hasAttribute('data-checkin-learning-guide'),
    );
    const card = host.renderedShadow.children.find((element) => element.className === 'card');
    return card.children.find((element) => element.className === 'learning-pages').textContent;
  };
  guide.begin(session);
  assert.match(pageText(), /个人信息页.*已保存.*site.test\/old/);
  assert.match(pageText(), /签到页.*未记录/);
  const recorded = {
    recordedProfilePath: '/hub#/my-card',
    recordedCheckinPath: '/daily?token=secret',
  };
  guide.showRecordedPages(recorded);
  const displayed = pageText();
  assert.match(displayed, /个人信息页.*本次记录.*https:\/\/site.test\/hub#\/my-card/);
  assert.match(displayed, /签到页.*本次记录.*https:\/\/site.test\/daily/);
  assert.doesNotMatch(displayed, /old|secret/);
  guide.end();
  guide.begin({ ...session, ...recorded });
  assert.equal(pageText(), displayed);
  guide.showRecordedPages({});
  assert.match(pageText(), /已保存.*site.test\/old/);
  assert.doesNotMatch(pageText(), /daily|my-card/);
  guide.end();
});

test('learning guide: the card matches the extension academic style and exposes identity test and clear controls', () => {
  const fixture = recorderFixture();
  const guide = fixture.scope.Rg({ doc: fixture.document, canRender: () => true });
  guide.begin({ kind: 'both', events: [] });
  const host = fixture.body.children.find((element) =>
    element.hasAttribute('data-checkin-learning-guide'),
  );
  const card = host.renderedShadow.children.find((element) => element.className === 'card');
  const controls = card.children.find((element) => element.className === 'identity-controls');
  assert.deepEqual(
    controls.children.map((element) => element.textContent),
    ['选择用户 ID', '选择登录名', '选择邮箱', '测试账号', '清除识别'],
  );
  const style = host.renderedShadow.children[0];
  assert.match(style.textContent, /background: #fffefa/);
  assert.match(style.textContent, /color: #293b2f/);
  assert.match(style.textContent, /border: 1px solid #e0e6d9/);
  assert.match(style.textContent, /step-current \{ color: #fffefa; background: #345b43/);
  assert.doesNotMatch(style.textContent, /rgba\(15, 23, 42/);
  guide.end();
});
