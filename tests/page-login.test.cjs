const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const esbuild = require('esbuild');

const workspace = path.resolve(__dirname, '..');
const plain = (value) => JSON.parse(JSON.stringify(value));
const anyRouterLoginNotice =
  '由于版本变化，GitHub 用户可能会遇到登录失败的问题，已添加自动修正逻辑，请在第一次登录失败后过 10 分钟重试 2026-11-30 15:18:55 点击查看详情';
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
        const modules = {
          shared: createSharedAutoContent(scope),
          checkin: createCheckinAutoContent(scope),
          learning: createLearningAutoContent(scope),
          slider: createSliderAutoContent(scope),
        };
        initializeContentModules(modules);
        return { scope, api: modules.checkin.api };
      }
    `,
    resolveDir: workspace,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
});

class Element {
  constructor(tag, attributes = {}, text = '') {
    this.tagName = tag.toUpperCase();
    this.attributes = { ...attributes };
    this.id = attributes.id ?? '';
    this.name = attributes.name ?? '';
    this.className = attributes.class ?? '';
    this.type = attributes.type ?? (tag === 'input' ? 'text' : '');
    this.autocomplete = attributes.autocomplete ?? '';
    this.placeholder = attributes.placeholder ?? '';
    this.href = attributes.href ?? '';
    this.value = attributes.value ?? '';
    this.textContent = text;
    this.innerText = text;
    this.hidden = attributes.hidden === true;
    this.disabled = attributes.disabled === true;
    this.readOnly = attributes.readonly === true;
    this.labels = [];
    this.children = [];
    this.isConnected = true;
    this.parentElement = null;
    this.form = null;
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  hasAttribute(name) {
    return Object.hasOwn(this.attributes, name);
  }
  getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      right: 160,
      bottom: 32,
      width: this.hidden ? 0 : 160,
      height: this.hidden ? 0 : 32,
    };
  }
  contains(element) {
    return element === this || this.children.some((child) => child.contains(element));
  }
  scrollIntoView() {}
  matches(selector) {
    return selector.split(',').some((part) => {
      const candidate = part.trim();
      if (!candidate) return false;
      if (candidate.startsWith('#')) return this.id === candidate.slice(1);
      const tag = candidate.match(/^[a-z][a-z0-9-]*/i)?.[0];
      if (tag && tag.toUpperCase() !== this.tagName) return false;
      const attributes = [
        ...candidate.matchAll(
          /\[([\w-]+)(?:([*^$~]?=)(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?(?:\s+([is]))?\]/g,
        ),
      ];
      if (attributes.length)
        return attributes.every(([, name, operator, quoted, singleQuoted, unquoted, flag]) => {
          let value = this.getAttribute(name);
          if (!operator) return value != null;
          if (value == null) return false;
          let expected = quoted ?? singleQuoted ?? unquoted;
          value = String(value);
          if (flag === 'i') {
            value = value.toLowerCase();
            expected = expected.toLowerCase();
          }
          if (operator === '*=') return value.includes(expected);
          if (operator === '^=') return value.startsWith(expected);
          if (operator === '$=') return value.endsWith(expected);
          if (operator === '~=') return value.split(/\s+/).includes(expected);
          return value === expected;
        });
      if (candidate.startsWith('.'))
        return this.className.split(/\s+/).includes(candidate.slice(1));
      return candidate === '*' || candidate.toUpperCase() === this.tagName;
    });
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
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    if (selector.split(',').some((part) => part.trim() === 'form')) return this.form;
    return null;
  }
}
class Input extends Element {
  constructor(attributes) {
    super('input', attributes);
  }
}
class Button extends Element {
  constructor(text, attributes = {}) {
    super('button', attributes, text);
  }
}
class Anchor extends Element {
  constructor(text, attributes = {}) {
    super('a', attributes, text);
  }
}
class Textarea extends Element {}

function loginPage({ inputs = [], buttons = [], heading = '登录' } = {}) {
  const form = new Element('form', {}, heading);
  form.children = inputs;
  for (const input of inputs) {
    input.form = form;
    input.parentElement = form;
  }
  const body = new Element('body', {}, heading);
  body.children = [...inputs, ...buttons];
  for (const button of buttons) button.parentElement = body;
  return {
    title: heading,
    body,
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    querySelector: (selector) => body.querySelector(selector),
    getElementById: (id) => body.querySelector(`#${id}`),
  };
}

function nativePage({ github = false, register = false, hidden = false } = {}) {
  return loginPage({
    inputs: [
      new Input({ name: 'username', autocomplete: 'username', hidden }),
      new Input({
        name: 'password',
        type: 'password',
        autocomplete: register ? 'new-password' : 'current-password',
        hidden,
      }),
    ],
    buttons: [
      new Button(register ? '注册' : '登录'),
      ...(github ? [new Button('使用 GitHub 登录')] : []),
    ],
    heading: register ? '创建账号' : '登录',
  });
}

function storage() {
  return { length: 0, getItem: () => null, removeItem() {}, key: () => null };
}

function runtime({
  document = loginPage(),
  pathname = '/login',
  search = '',
  hash = '',
  origin = 'https://site.test',
} = {}) {
  let now = 1000;
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const module = { exports: {} };
  const location = {
    origin,
    pathname,
    search,
    hash,
    href: `${origin}${pathname}${search}${hash}`,
  };
  const computedStyle = (element) => ({
    display: element.hidden ? 'none' : 'block',
    visibility: 'visible',
    opacity: '1',
  });
  const context = vm.createContext({
    module,
    exports: module.exports,
    console: { log() {}, warn() {}, error() {} },
    URL,
    Date: Clock,
    Event,
    AbortController,
    Uint8Array,
    TextDecoder,
    TextEncoder,
    setTimeout,
    clearTimeout,
    location,
    document,
    window: { getComputedStyle: computedStyle },
    getComputedStyle: computedStyle,
    HTMLElement: Element,
    HTMLInputElement: Input,
    HTMLAnchorElement: Anchor,
    HTMLButtonElement: Button,
    HTMLTextAreaElement: Textarea,
    localStorage: storage(),
    sessionStorage: storage(),
    chrome: { runtime: { id: 'test-extension' } },
    fetch: async () => {
      throw new Error('Unexpected network request in page detection test');
    },
  });
  vm.runInContext(bundle.outputFiles[0].text, context);
  const created = module.exports.createRuntime();
  created.scope.w = async (ms) => {
    now += ms;
  };
  return {
    ...created,
    context,
    now: () => now,
    site: {
      id: 'site-a',
      name: 'A',
      loginUrl: 'https://site.test/login',
      loginMethod: 'github',
      selectors: {},
      checkin: {
        method: 'workflow',
        workflow: {
          route: ['/profile'],
          identityPath: '/profile',
          steps: [{ type: 'click', selector: '#claim' }],
        },
      },
    },
  };
}

test('page login: a visible native password form determines form independently of the site default', () => {
  const fixture = runtime({ document: nativePage() });
  for (const loginMethod of ['github', 'oauth', 'passkey', 'token', 'form', 'auto']) {
    const result = fixture.api.detectPageLogin(
      { ...fixture.site, loginMethod },
      { password: 'site-only-password' },
    );
    assert.equal(result.method, 'form');
  }
});

test('page login: GitHub controls determine GitHub and dual-entry pages use the available credential family', () => {
  const github = runtime({ document: loginPage({ buttons: [new Button('使用 GitHub 登录')] }) });
  assert.equal(
    github.api.detectPageLogin({ ...github.site, loginMethod: 'form' }, {}).method,
    'github',
  );
  const dual = runtime({ document: nativePage({ github: true }) });
  assert.equal(
    dual.api.detectPageLogin(dual.site, { password: 'site-only-password' }).method,
    'form',
  );
  assert.equal(
    dual.api.detectPageLogin(dual.site, {
      githubUsername: 'github-user',
      githubPassword: 'github-only-password',
    }).method,
    'github',
  );
});

test('page login: registration, new-password, subscription and hidden controls are not a native login form', () => {
  const pages = [
    nativePage({ register: true }),
    nativePage({ hidden: true }),
    loginPage({
      inputs: [new Input({ type: 'email', name: 'email', autocomplete: 'email' })],
      buttons: [new Button('订阅')],
      heading: '邮件订阅',
    }),
    loginPage({
      inputs: [new Input({ name: 'username', autocomplete: 'username' })],
      buttons: [new Button('下一步')],
      heading: '创建账号',
    }),
  ];
  for (const document of pages) {
    const fixture = runtime({ document });
    assert.equal(
      fixture.api.detectPageLogin(fixture.site, { password: 'site-only-password' }),
      null,
    );
  }
});

test('page login: real dashboard FAQ accordions are help controls and never login entries', () => {
  const questions = [
    '为什么无法在第三方应用中使用 AnyRouter API Key',
    'Invalid API Key · Please run /login 怎么解决？',
    'How do I sign in with Google?',
    '为什么使用 GitHub 登录失败？',
  ];
  const buttons = questions.map(
    (text) =>
      new Element(
        'div',
        { role: 'button', 'aria-expanded': 'false', 'aria-owns': 'answer', class: 'accordion' },
        text,
      ),
  );
  const fixture = runtime({
    document: loginPage({ buttons, heading: '账户数据' }),
    pathname: '/console',
  });
  for (const button of buttons)
    assert.equal(fixture.scope.describeLoginControl(button), null, button.innerText);
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false);
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
});

test('Any Router page login: the complete version notice and its auth or login detail links are not login entries', () => {
  for (const detailPath of [null, '/auth', '/login']) {
    const notice = new Element('div', { role: 'button' }, anyRouterLoginNotice);
    const details = detailPath
      ? new Anchor('点击查看详情', { href: `https://anyrouter.top${detailPath}` })
      : null;
    if (details) {
      notice.children = [details];
      details.parentElement = notice;
    }
    const fixture = runtime({
      origin: 'https://anyrouter.top',
      pathname: '/console',
      document: loginPage({ buttons: [notice], heading: '概览' }),
    });
    fixture.site.loginUrl = 'https://anyrouter.top/sign-in';
    assert.equal(fixture.scope.describeLoginControl(notice), null, detailPath);
    if (details) assert.equal(fixture.scope.describeLoginControl(details), null, detailPath);
    assert.equal(fixture.scope.Nn(), null, detailPath);
    assert.equal(fixture.scope.In(), null, detailPath);
    const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
    assert.equal(snapshot.loginEntry, false, detailPath);
    assert.equal(snapshot.loginError, undefined, detailPath);
    assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null, detailPath);
  }
});

test('Any Router page login: genuine provider and code controls remain discoverable beside the version notice', () => {
  for (const [label, method, provider] of [
    ['使用 GitHub 登录', 'github', 'github'],
    ['使用 Google 登录', 'oauth', 'google'],
    ['使用 LinuxDO 继续', 'oauth', 'linuxdo'],
    ['使用通行密钥登录', 'passkey', 'passkey'],
    ['邮箱验证码登录', 'manual', 'email-code'],
  ]) {
    const notice = new Element('div', { role: 'button' }, anyRouterLoginNotice);
    const control = new Button(label);
    const fixture = runtime({ document: loginPage({ buttons: [notice, control] }) });
    assert.equal(fixture.scope.describeLoginControl(notice), null, label);
    assert.equal(fixture.scope.describeLoginControl(control)?.method, method, label);
    assert.equal(fixture.api.detectPageLogin(fixture.site, {})?.method, method, label);
    const options = fixture.api.readLoginOptions(fixture.site);
    assert.deepEqual(plain(options.entries.map((entry) => entry.key)), [`${method}:${provider}`]);
    assert.equal(fixture.scope.findSelectedLoginControl(options.entries[0]), control, label);
    const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
    assert.equal(snapshot.loginEntry, true, label);
    assert.equal(snapshot.loginError, undefined, label);
    assert.doesNotMatch(snapshot.loginEntrySource, /版本变化|查看详情/, label);
  }
});

test('page login: an unknown dashboard with help questions reads its current session before any login action', async () => {
  const fixture = runtime({
    document: loginPage({
      buttons: [
        new Button('F\ncurrent-user', { 'aria-haspopup': 'true' }),
        new Element(
          'div',
          { role: 'button', 'aria-expanded': 'false', 'aria-owns': 'answer' },
          '为什么无法在第三方应用中使用 AnyRouter API Key',
        ),
      ],
      heading: '账户数据',
    }),
    pathname: '/console',
  });
  let reads = 0;
  fixture.scope.qi = async () => {
    reads += 1;
    return {
      userId: '210077',
      username: 'current-user',
      source: 'api',
      endpoint: '/api/user/self',
    };
  };
  const state = await fixture.api.readLoginState(fixture.site, { stopOnLoginForm: true });
  assert.equal(state.status, 'authenticated');
  assert.equal(state.identity.userId, '210077');
  assert.equal(reads, 2);
});

test('page login: login navigation and unknown OAuth actions are classified by their purpose', () => {
  const login = new Anchor('登录', { href: 'https://site.test/login' }),
    unknownProvider = new Button('使用 Contoso 登录'),
    thirdPartyBusiness = new Button('第三方应用 API Key');
  const fixture = runtime({
    document: loginPage({ buttons: [login, unknownProvider, thirdPartyBusiness], heading: '首页' }),
    pathname: '/',
  });
  assert.equal(fixture.scope.describeLoginControl(login), null);
  assert.equal(fixture.scope.Nn(), login);
  assert.equal(fixture.scope.describeLoginControl(unknownProvider).method, 'oauth');
  assert.equal(fixture.scope.describeLoginControl(thirdPartyBusiness), null);
  for (const text of ['登录', 'Sign in', 'Log in']) {
    const button = new Button(text);
    const current = runtime({ document: loginPage({ buttons: [button] }) });
    assert.equal(current.scope.In(), button, text);
  }
});

test('login success: a plain exit action belongs to the session only inside an account menu', async () => {
  const settings = new Element('li', { role: 'menuitem' }, '个人设置'),
    exit = new Element('li', { role: 'menuitem', 'aria-disabled': 'false' }, '退出'),
    menu = new Element('ul', { role: 'menu' });
  menu.children = [settings, exit];
  for (const item of menu.children) item.parentElement = menu;
  const fixture = runtime({
    document: loginPage({ buttons: [menu], heading: '控制台' }),
    pathname: '/console',
  });
  const state = await fixture.api.readLoginState(fixture.site);
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'logout_control');
  const editor = runtime({
    document: loginPage({ buttons: [new Button('退出')], heading: '编辑文档' }),
    pathname: '/editor',
  });
  assert.equal(editor.scope.hasVisibleLogoutControl(editor.site), false);
  exit.attributes['aria-disabled'] = 'true';
  assert.equal(fixture.scope.hasVisibleLogoutControl(fixture.site), false);
});

test('page login: the complete task on an authenticated unknown dashboard reaches account and check-in handling without filling a form', async () => {
  const fixture = runtime({
    document: loginPage({
      buttons: [
        new Button('F\ncurrent-user', { 'aria-haspopup': 'true' }),
        new Element(
          'div',
          { role: 'button', 'aria-expanded': 'false', 'aria-owns': 'answer' },
          '为什么无法在第三方应用中使用 AnyRouter API Key',
        ),
      ],
      heading: '账户数据',
    }),
    pathname: '/console',
  });
  const actions = [];
  Object.assign(fixture.scope, {
    U: async () => {},
    Wp: () => null,
    Lu: async () => ({ resolved: true, detected: false }),
    zu: async () => ({ resolved: true, detected: false }),
    qi: async () => ({
      userId: '210077',
      username: 'current-user',
      source: 'api',
      endpoint: '/api/user/self',
    }),
    Gi: () => null,
    hr: async () => {
      actions.push('fill-password');
      throw new Error('Authenticated dashboard cannot fill a login form');
    },
    gr: async () => {
      actions.push('submit-password');
      throw new Error('Authenticated dashboard cannot submit a login form');
    },
    executeSiteCheckin: async (site, log, options) => {
      actions.push('checkin-handling');
      assert.equal(options.loginHappenedThisRun, false);
      return { status: 'failed', message: '本轮没有新的登录奖励证据' };
    },
  });
  const result = await fixture.api.runTask(
    {
      accountId: 'account-current',
      username: 'current-user',
      password: 'test-only',
      accountIdentityUserId: '210077',
      loginMethodPreference: 'form',
      effectiveLoginMethod: 'form',
      siteAccountCount: 1,
      stage: 'login',
      steps: [],
      site: { ...fixture.site, checkin: { method: 'none' } },
    },
    {
      async markStage() {},
      async saveIdentity() {},
      async confirmIdentity() {
        actions.push('confirm-account');
      },
      async needsUser() {
        actions.push('needs-user');
      },
      async navigate() {
        actions.push('navigate');
      },
      async clearSiteCookies() {
        actions.push('clear-session');
      },
    },
  );
  assert.ok(actions.includes('confirm-account'), result?.message);
  assert.ok(actions.includes('checkin-handling'), result?.message);
  assert.ok(actions.every((action) => !/password|clear-session|navigate/.test(action)));
  assert.doesNotMatch(result?.message ?? '', /未能识别登录表单|异常/);
  assert.ok(result.steps.some((line) => /登录状态核验\[stable_api_identity\]/.test(line)));
});

test('page login: an explicit login continuation can identify a two-step username page', () => {
  const fixture = runtime({
    document: loginPage({
      inputs: [new Input({ name: 'username', autocomplete: 'username' })],
      buttons: [new Button('下一步')],
    }),
  });
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}).method, 'form');
});

test('page login: folded password and two-step username candidates remain native when a GitHub entry is also visible', () => {
  const passwordEntry = new Button('密码登录');
  for (const document of [
    loginPage({
      buttons: [new Button('登录'), new Button('使用 GitHub 登录'), passwordEntry],
    }),
    loginPage({
      inputs: [new Input({ name: 'username', autocomplete: 'username' })],
      buttons: [new Button('下一步'), new Button('使用 GitHub 登录')],
    }),
  ]) {
    const fixture = runtime({ document });
    const native = fixture.api.detectPageLogin(fixture.site, { password: 'site-only-password' });
    assert.equal(native.method, 'form');
    assert.equal(
      fixture.api.detectPageLogin(fixture.site, {
        githubUsername: 'github-user',
        githubPassword: 'github-only-password',
      }).method,
      'github',
    );
  }
  const linkedEntry = new Anchor('使用密码登录', { href: 'https://site.test/login/password' });
  const fixture = runtime({
    document: loginPage({ buttons: [new Button('登录'), linkedEntry] }),
  });
  const detected = fixture.api.detectPageLogin(fixture.site, {});
  assert.equal(detected.method, 'form');
  assert.equal(detected.entry, linkedEntry);
});

test('page login: only visible provider controls determine Passkey or generic OAuth', () => {
  const passkey = runtime({ document: loginPage({ buttons: [new Button('使用通行密钥登录')] }) });
  assert.equal(passkey.api.detectPageLogin(passkey.site, { passkey: true }).method, 'passkey');
  const oauth = runtime({ document: loginPage({ buttons: [new Button('使用 Google 登录')] }) });
  assert.equal(oauth.api.detectPageLogin(oauth.site, {}).method, 'oauth');
  const hidden = runtime({
    document: loginPage({ buttons: [new Button('使用 GitHub 登录', { hidden: true })] }),
  });
  assert.equal(hidden.api.detectPageLogin(hidden.site, {}), null);
});

function profileCommunityLinks() {
  return [
    new Anchor('Discord', { href: 'https://discord.gg/HgekCyHJqB' }),
    new Anchor('GitHub', { href: 'https://github.com/example/oauth-client' }),
    new Anchor('', { href: 'https://t.me/example_group', 'aria-label': 'Telegram' }),
  ];
}

test('page login: profile community links do not override a visible login success indicator', async () => {
  const fixture = runtime({
    pathname: '/console/personal',
    document: loginPage({
      heading: '个人信息',
      buttons: [...profileCommunityLinks(), new Element('div', { id: 'account-menu' }, '我的账号')],
    }),
  });
  fixture.site.successIndicator = '#account-menu';
  const state = await fixture.api.readLoginState(fixture.site, {
    readAccountIdentity: false,
    stopOnLoginForm: true,
  });
  assert.equal(state.status, 'authenticated', state.detail);
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false);
  const options = fixture.api.readLoginOptions(fixture.site);
  assert.equal(options.status, 'already-logged-in');
  assert.deepEqual(plain(options.entries), []);
  assert.deepEqual(plain(options.methods), []);
});

test('page login: profile community links cannot be selected as automatic or saved login targets', () => {
  const fixture = runtime({
    pathname: '/console/personal',
    document: loginPage({ heading: '个人信息', buttons: profileCommunityLinks() }),
  });
  assert.equal(fixture.scope.Kn('github'), null);
  assert.equal(fixture.scope.Kn('oauth'), null);
  for (const [method, provider] of [
    ['github', 'github'],
    ['oauth', 'discord'],
    ['oauth', 'telegram'],
  ]) {
    const loginEntry = { method, provider, key: `${method}:${provider}` };
    assert.equal(fixture.scope.findSelectedLoginControl(loginEntry), null, provider);
    assert.equal(fixture.api.detectPageLogin(fixture.site, { loginEntry }), null, provider);
  }
});

test('page login: provider names on profile buttons do not trigger login', () => {
  const fixture = runtime({
    pathname: '/console/personal',
    document: loginPage({
      heading: '个人设置',
      buttons: [new Button('Discord'), new Button('GitHub'), new Button('退出登录')],
    }),
  });
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false);
  assert.equal(fixture.api.readLoginOptions(fixture.site).status, 'already-logged-in');
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
});

test('page login: console security settings do not turn provider names into login buttons', () => {
  const fixture = runtime({
    pathname: '/console/auth',
    document: loginPage({ heading: '安全与访问', buttons: [new Button('GitHub')] }),
  });
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false);
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
});

for (const label of ['OAuth', 'Passkey']) {
  test(`page login: a profile link named ${label} does not start authentication`, () => {
    const fixture = runtime({
      pathname: '/console/personal',
      document: loginPage({
        heading: '个人设置',
        buttons: [new Anchor(label, { href: 'https://github.com/example/project' })],
      }),
    });
    assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false);
    assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
  });
}

test('page login: a provider name alone identifies a button at the configured custom login address', async () => {
  const github = new Button('GitHub');
  const fixture = runtime({
    pathname: '/member/access',
    document: loginPage({ buttons: [github] }),
  });
  const site = { ...fixture.site, loginUrl: 'https://site.test/member/access' };
  assert.equal(fixture.scope.readLoginSnapshot(site).loginEntry, true);
  const { loginEntry } = fixture.api.detectPageLogin(site, {});
  assert.equal(loginEntry.key, 'github:github');
  const target = await fixture.scope.qn({ ...site, loginEntry }, 400, 'github');
  assert.equal(target?.element, github);
});

test('page login: a profile and login page can use the same path but different query parameters', () => {
  const fixture = runtime({
    pathname: '/portal',
    search: '?page=profile',
    document: loginPage({
      heading: '个人设置',
      buttons: [new Button('GitHub'), new Button('退出登录')],
    }),
  });
  const site = { ...fixture.site, loginUrl: 'https://site.test/portal?page=login' };
  assert.equal(fixture.scope.readLoginSnapshot(site).loginEntry, false);
  assert.equal(fixture.api.readLoginOptions(site).status, 'already-logged-in');
  assert.equal(fixture.scope.Kn('github', '', site), null);
});

test('page login: provider buttons work after a redirect adds parameters to the login route', async () => {
  for (const [loginPath, search, hash] of [
    ['/portal?page=login', '?page=login&next=profile', ''],
    ['/portal#/member/access', '', '#/member/access?next=profile'],
    ['/portal#/login', '', '#/login?next=profile'],
  ]) {
    const github = new Button('GitHub');
    const fixture = runtime({
      pathname: '/portal',
      search,
      hash,
      document: loginPage({ buttons: [github] }),
    });
    const site = { ...fixture.site, loginUrl: `https://site.test${loginPath}` };
    assert.equal(fixture.scope.readLoginSnapshot(site).loginEntry, true, loginPath);
    const { loginEntry } = fixture.api.detectPageLogin(site, {});
    const target = await fixture.scope.qn({ ...site, loginEntry }, 400, 'github');
    assert.equal(target?.element, github, loginPath);
  }
});

test('page login: a saved GitHub text selector skips the project link before the login control', async () => {
  const login = new Button('使用 GitHub 登录');
  const fixture = runtime({
    document: loginPage({ buttons: [...profileCommunityLinks(), login] }),
  });
  const site = { ...fixture.site, oauthButtonSelector: 'text=GitHub' };
  const target = await fixture.scope.qn(site, 400, 'github');
  assert.equal(target?.element, login);
});

test('page login: a saved CSS selector skips a matching project link before the GitHub login button', async () => {
  const project = new Anchor('GitHub', {
    class: 'github',
    href: 'https://github.com/example/project',
  });
  const login = new Button('使用 GitHub 登录', { class: 'github' });
  const fixture = runtime({ document: loginPage({ buttons: [project, login] }) });
  const site = { ...fixture.site, oauthButtonSelector: '.github' };
  const target = await fixture.scope.qn(site, 400, 'github');
  assert.equal(target?.element, login);
});

test('page login: saved CSS cannot turn help or notices into a provider login button', async () => {
  for (const label of ['为什么 GitHub 登录失败？', anyRouterLoginNotice, '绑定 GitHub']) {
    const unrelated = new Button(label, { class: 'github' });
    const login = new Button('使用 GitHub 登录', { class: 'github' });
    const fixture = runtime({ document: loginPage({ buttons: [unrelated, login] }) });
    const site = { ...fixture.site, oauthButtonSelector: '.github' };
    const target = await fixture.scope.qn(site, 400, 'github');
    assert.equal(target?.element, login, label);
  }
});

test('page login: a provider icon inside a project link cannot override the link destination', async () => {
  const project = new Anchor('GitHub', { href: 'https://github.com/example/project' });
  const icon = new Element('span', { class: 'github', role: 'button' });
  project.children = [icon];
  icon.parentElement = project;
  const fixture = runtime({ document: loginPage({ buttons: [project] }) });
  const site = { ...fixture.site, oauthButtonSelector: '.github' };
  assert.equal(await fixture.scope.qn(site, 400, 'github'), null);
});

test('page login: nested button labels do not turn a project or help link into a saved login target', () => {
  for (const [pathname, linkText, buttonText] of [
    ['/login', 'GitHub', 'GitHub'],
    ['/console/personal', '帮助：使用 GitHub 登录', '使用 GitHub 登录'],
  ]) {
    const link = new Anchor(linkText, { href: 'https://github.com/example/project' });
    const nested = new Element('span', { role: 'button' }, buttonText);
    link.children = [nested];
    nested.parentElement = link;
    const fixture = runtime({ pathname, document: loginPage({ buttons: [link] }) });
    const loginEntry = { method: 'github', provider: 'github', key: 'github:github' };
    assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false, linkText);
    assert.equal(fixture.api.detectPageLogin(fixture.site, { loginEntry }), null, linkText);
    assert.equal(
      fixture.scope.findSelectedLoginControl(loginEntry, 'github', fixture.site),
      null,
      linkText,
    );
    assert.equal(fixture.scope.Kn('github', '', fixture.site), null, linkText);
  }
});

test('page login: an explicitly selected unlabelled provider button remains usable', async () => {
  const login = new Button('', { id: 'custom-entry' });
  const fixture = runtime({ document: loginPage({ buttons: [login] }) });
  const site = { ...fixture.site, oauthButtonSelector: '#custom-entry' };
  const target = await fixture.scope.qn(site, 400, 'github');
  assert.equal(target?.element, login);
});

test('page login: real authorization links and buttons stay selectable beside community links', () => {
  for (const [control, method, provider] of [
    [new Anchor('Discord', { href: 'https://discord.com/oauth2/authorize' }), 'oauth', 'discord'],
    [
      new Anchor('GitHub', { href: 'https://github.com/login/oauth/authorize' }),
      'github',
      'github',
    ],
    [
      new Anchor('GitHub', { href: 'https://id.site.test/api/auth/signin/github' }),
      'github',
      'github',
    ],
    [new Anchor('Discord', { href: 'https://site.test/api/oauth/discord' }), 'oauth', 'discord'],
    [new Button('使用 GitHub 登录'), 'github', 'github'],
    [new Button('Continue with Discord'), 'oauth', 'discord'],
  ]) {
    const fixture = runtime({
      document: loginPage({ buttons: [...profileCommunityLinks(), control] }),
    });
    const options = fixture.api.readLoginOptions(fixture.site);
    assert.deepEqual(plain(options.entries.map((entry) => entry.key)), [`${method}:${provider}`]);
    assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, true);
    assert.equal(fixture.api.detectPageLogin(fixture.site, {})?.method, method);
    assert.equal(fixture.scope.findSelectedLoginControl(options.entries[0]), control);
    assert.equal(fixture.scope.Kn(method), control);
  }
});

test('page login: console security navigation is not an authorization entry', () => {
  const fixture = runtime({
    origin: 'https://anyrouter.top',
    pathname: '/console',
    document: loginPage({
      heading: '概览',
      buttons: [new Anchor('安全与访问', { href: 'https://anyrouter.top/console/auth' })],
    }),
  });
  fixture.site.loginUrl = 'https://anyrouter.top/sign-in';
  const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
  assert.equal(snapshot.loginEntry, false);
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
});

test('page login: nested login history navigation is not a login entry', () => {
  const fixture = runtime({
    pathname: '/console',
    document: loginPage({
      heading: '概览',
      buttons: [new Anchor('登录记录', { href: 'https://site.test/console/login' })],
    }),
  });
  assert.equal(fixture.scope.Nn(), null);
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false);
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
  for (const text of ['登录', '前往登录', 'Sign in']) {
    const link = new Anchor(text, { href: 'https://site.test/account/login' });
    const current = runtime({ pathname: '/', document: loginPage({ buttons: [link] }) });
    assert.equal(current.scope.Nn(), link, text);
    assert.equal(current.scope.readLoginSnapshot(current.site).loginEntry, true, text);
  }
});

test('page login: nested provider routes require visible authentication purpose', () => {
  for (const [text, path, method] of [
    ['GitHub', '/tenant/auth/github', 'github'],
    ['Google', '/tenant/api/oauth/google', 'oauth'],
    ['Linux DO', '/account/sso/linuxdo', 'oauth'],
    ['使用 Contoso 登录', '/tenant/auth/contoso', 'oauth'],
  ]) {
    const link = new Anchor(text, { href: `https://site.test${path}` });
    const fixture = runtime({ document: loginPage({ buttons: [link] }) });
    assert.equal(fixture.scope.describeLoginControl(link)?.method, method, `${text} ${path}`);
    assert.equal(fixture.api.detectPageLogin(fixture.site, {})?.method, method, text);
  }
  for (const [text, path] of [
    ['安全与访问', '/console/auth'],
    ['第三方应用', '/console/oauth'],
  ]) {
    const link = new Anchor(text, { href: `https://site.test${path}` });
    const fixture = runtime({ pathname: '/console', document: loginPage({ buttons: [link] }) });
    assert.equal(fixture.scope.describeLoginControl(link), null, text);
    assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, false, text);
  }
});

test('page login: duplicate accessible labels do not turn a direct login link into OAuth', () => {
  const link = new Anchor('登录', { href: 'https://site.test/login/github', 'aria-label': '登录' });
  const fixture = runtime({ pathname: '/', document: loginPage({ buttons: [link] }) });
  assert.equal(fixture.scope.describeLoginControl(link), null);
  assert.equal(fixture.scope.Nn(), link);
  assert.equal(fixture.api.detectPageLogin(fixture.site, {}), null);
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, true);
});

test('page login: a dashboard balance and letter avatar never prove the current account', async () => {
  const fixture = runtime({
    pathname: '/console',
    document: loginPage({
      heading: '余额 $100.00',
      buttons: [new Button('F', { 'aria-haspopup': 'true' })],
    }),
  });
  fixture.scope.qi = async () => null;
  const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
  assert.equal(snapshot.loginEntry, false);
  assert.equal(snapshot.accountShellVisible, undefined);
  const state = await fixture.api.readLoginState(fixture.site, { timeoutMs: 300 });
  assert.equal(state.status, 'pending');
  assert.equal(state.identity, undefined);
  assert.equal(fixture.api.readPageIdentity(), null);
});

test('page login: duplicate accessible labels preserve direct login buttons', () => {
  const fixture = runtime({
    document: loginPage({ buttons: [new Button('登录', { 'aria-label': '登录' })] }),
  });
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginEntry, true);
});

test('page login: a profile link alone cannot advance login and a visible logout opens the saved page immediately', async () => {
  const profile = new Anchor('个人资料', { href: 'https://anyrouter.top/console/personal' });
  const navigation = new Element('div');
  const notice = new Element('div', { role: 'button' }, anyRouterLoginNotice);
  profile.parentElement = navigation;
  navigation.children = [profile];
  const fixture = runtime({
    origin: 'https://anyrouter.top',
    pathname: '/console',
    document: loginPage({
      heading: '概览',
      buttons: [
        navigation,
        notice,
        new Anchor('安全与访问', { href: 'https://anyrouter.top/console/auth' }),
      ],
    }),
  });
  navigation.parentElement = fixture.context.document.body;
  fixture.site.loginUrl = 'https://anyrouter.top/sign-in';
  fixture.scope.qi = async () => null;
  const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
  assert.equal(snapshot.loginEntry, false);
  assert.equal(snapshot.accountShellVisible, true);
  assert.equal(fixture.scope.describeLoginControl(notice), null);
  const state = await fixture.api.readLoginState(fixture.site, { timeoutMs: 300 });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'account_shell_unverified');
  assert.match(state.detail, /个人资料/);
  const navigations = [];
  const actions = [];
  const requests = [];
  Object.assign(fixture.scope, {
    U: async () => {},
    Wp: () => null,
    Lu: async () => ({ resolved: true, detected: false }),
    zu: async () => ({ resolved: true, detected: false }),
    hr: async () => {
      actions.push('fill-password');
      throw new Error('Profile navigation must precede credential filling');
    },
    gr: async () => {
      actions.push('submit-password');
      throw new Error('Profile verification cannot submit credentials again');
    },
    executeSiteCheckin: async () => {
      assert.ok(actions.includes('confirm-account'));
      actions.push('checkin');
      return { status: 'already', message: '已确认签到' };
    },
  });
  const task = {
    accountId: 'account-current',
    username: 'current-user',
    password: 'test-only',
    accountIdentityUserId: '210077',
    loginMethodPreference: 'form',
    effectiveLoginMethod: 'form',
    siteAccountCount: 1,
    stage: 'login',
    steps: [],
    site: {
      ...fixture.site,
      checkin: {
        method: 'workflow',
        workflow: {
          route: ['/console/personal', '/console'],
          identityPath: '/console/personal',
          checkinPath: '/console',
          steps: [],
        },
      },
    },
  };
  const callbacks = {
    async navigate(url, steps, stage) {
      navigations.push({ url, stage });
      task.steps = plain(steps);
      task.stage = stage;
    },
    async needsUser(message) {
      requests.push(message);
    },
    async markStage() {},
    async saveIdentity() {
      actions.push('save-identity');
    },
    async saveWorkflowRouteIndex(index) {
      task.workflowRouteIndex = index;
    },
    async confirmIdentity() {
      actions.push('confirm-account');
      task.identityConfirmed = true;
    },
  };
  const unlearned = structuredClone(task);
  delete unlearned.site.checkin.workflow.identityPath;
  const result = await fixture.api.runTask(unlearned, callbacks);
  assert.equal(result, null);
  assert.deepEqual(navigations, []);
  assert.deepEqual(actions, []);
  assert.equal(requests.length, 1);
  assert.match(requests[0], /当前登录状态尚未确认/);
  const learnedNavigations = [];
  const pending = await fixture.api.runTask(structuredClone(task), {
    ...callbacks,
    async navigate(url, steps, stage) {
      learnedNavigations.push({ url, stage });
    },
  });
  assert.equal(pending, null);
  assert.deepEqual(learnedNavigations, [
    { url: 'https://anyrouter.top/console/personal', stage: 'checkin' },
  ]);
  assert.deepEqual(actions, []);
  assert.equal(requests.length, 1);
  const signOut = new Button('退出登录');
  signOut.parentElement = fixture.context.document.body;
  fixture.context.document.body.children.push(signOut);
  const startedAt = fixture.now();
  const confirmed = await fixture.api.runTask(task, callbacks);
  assert.equal(confirmed, null);
  assert.deepEqual(navigations, [
    { url: 'https://anyrouter.top/console/personal', stage: 'checkin' },
  ]);
  assert.deepEqual(actions, []);
  assert.equal(fixture.now(), startedAt);
  assert.doesNotMatch(task.steps.join('\n'), /页面已明确显示登录入口|观察器|接口地址/);
  assert.deepEqual(
    task.steps.filter((step) => step.includes('/console/personal')),
    ['进入个人信息页: /console/personal'],
  );
  const profileDocument = loginPage({
    heading: '个人资料',
    inputs: [new Input({ name: 'email', type: 'email', autocomplete: 'email' })],
    buttons: [new Button('保存资料')],
  });
  Object.assign(fixture.context.document, profileDocument);
  fixture.context.location.pathname = '/console/personal';
  fixture.context.location.href = 'https://anyrouter.top/console/personal';
  fixture.scope.qi = async () => {
    assert.equal(fixture.context.location.pathname, '/console/personal');
    return { userId: '210077', username: 'current-user', source: 'api' };
  };
  const continued = await fixture.api.runTask(task, callbacks);
  assert.equal(continued, null);
  assert.deepEqual(actions, ['confirm-account']);
  assert.deepEqual(navigations, [
    { url: 'https://anyrouter.top/console/personal', stage: 'checkin' },
    { url: 'https://anyrouter.top/console', stage: 'checkin' },
  ]);
  assert.match(task.steps.join('\n'), /个人资料身份已核验/);
  assert.deepEqual(
    task.steps.filter((step) => /签到页.*\/console$/.test(step)),
    ['进入签到页: /console'],
  );
  Object.assign(fixture.context.document, loginPage({ heading: '概览' }));
  fixture.context.location.pathname = '/console';
  fixture.context.location.href = 'https://anyrouter.top/console';
  fixture.scope.qi = async () => ({
    userId: '210077',
    username: 'current-user',
    source: 'api',
  });
  const completed = await fixture.api.runTask(task, callbacks);
  assert.equal(completed?.ok, true, completed?.message);
  assert.equal(requests.length, 1);
  assert.deepEqual(actions, ['confirm-account', 'checkin']);
  assert.equal(navigations.length, 2);
  assert.doesNotMatch(completed.steps.join('\n'), /页面已明确显示登录入口/);
});

test('page login: an unreadable profile identity stops without binding or checkin after the profile navigation', async () => {
  const profile = new Anchor('个人资料', { href: 'https://anyrouter.top/console/personal' });
  const navigation = new Element('div');
  const notice = new Element('div', { role: 'button' }, anyRouterLoginNotice);
  profile.parentElement = navigation;
  navigation.children = [profile];
  const fixture = runtime({
    origin: 'https://anyrouter.top',
    pathname: '/console',
    document: loginPage({
      heading: '概览',
      buttons: [
        navigation,
        notice,
        new Button('退出登录'),
        new Anchor('安全与访问', { href: 'https://anyrouter.top/console/auth' }),
      ],
    }),
  });
  navigation.parentElement = fixture.context.document.body;
  fixture.site.loginUrl = 'https://anyrouter.top/sign-in';
  fixture.scope.qi = async () => ({
    source: 'api',
    sessionRejected: true,
    identityPending: '当前用户接口拒绝当前会话；不采用页面保留的旧身份',
  });
  const navigations = [];
  const actions = [];
  Object.assign(fixture.scope, {
    U: async () => {},
    Wp: () => null,
    Lu: async () => ({ resolved: true, detected: false }),
    zu: async () => ({ resolved: true, detected: false }),
    hr: async () => {
      actions.push('fill-password');
      throw new Error('Unreadable profile identity cannot fill credentials');
    },
    gr: async () => {
      actions.push('submit-password');
      throw new Error('Unreadable profile identity cannot submit credentials');
    },
    executeSiteCheckin: async () => {
      actions.push('checkin');
      return { status: 'already', message: '已确认签到' };
    },
  });
  const task = {
    accountId: 'account-current',
    username: 'current-user',
    password: 'test-only',
    accountIdentityUserId: '210077',
    loginMethodPreference: 'auto',
    effectiveLoginMethod: 'auto',
    siteAccountCount: 1,
    stage: 'login',
    steps: [],
    site: {
      ...fixture.site,
      checkin: {
        method: 'workflow',
        workflow: {
          route: ['/console', '/console/personal'],
          identityPath: '/console/personal',
          steps: [],
        },
      },
    },
  };
  const callbacks = {
    async navigate(url, steps, stage) {
      navigations.push({ url, stage });
      task.steps = plain(steps);
      task.stage = stage;
    },
    async needsUser(message) {
      actions.push(`needs-user:${message}`);
    },
    async markStage() {},
    async saveIdentity() {
      actions.push('save-identity');
    },
    async confirmIdentity() {
      actions.push('confirm-identity');
    },
  };
  const first = await fixture.api.runTask(task, callbacks);
  assert.equal(first, null);
  assert.deepEqual(navigations, [
    { url: 'https://anyrouter.top/console/personal', stage: 'checkin' },
  ]);
  assert.equal(
    actions.some((action) => /save-identity|checkin|fill|submit/.test(action)),
    false,
  );
  const profileDocument = loginPage({
    heading: '个人资料',
    inputs: [new Input({ name: 'email', type: 'email', autocomplete: 'email' })],
    buttons: [new Button('保存资料')],
  });
  Object.assign(fixture.context.document, profileDocument);
  fixture.context.location.pathname = '/console/personal';
  fixture.context.location.href = 'https://anyrouter.top/console/personal';
  const stopped = await fixture.api.runTask(task, callbacks);
  assert.equal(stopped.ok, false);
  assert.match(stopped.message, /当前用户接口拒绝当前会话.*已停止签到/);
  assert.equal(navigations.length, 1);
  assert.deepEqual(actions, []);
});

for (const [pathname, regionTag, submit, links = []] of [
  ['/account', 'form', new Button('登录', { type: 'submit' })],
  ['/profile', 'div', new Button('Sign in')],
  ['/settings', 'form', new Input({ type: 'submit', value: 'Log in' })],
  ['/console/personal', 'form', new Button('登录', { type: 'submit' }), profileCommunityLinks()],
]) {
  test(`login success: visible credentials on ${pathname} take priority over stale session controls`, async () => {
    const region = new Element(regionTag);
    region.children = [
      new Input({ name: 'username', autocomplete: 'username' }),
      new Input({ type: 'password', autocomplete: 'current-password' }),
      submit,
    ];
    for (const child of region.children) child.parentElement = region;
    const document = loginPage({
      buttons: [new Element('h1', {}, '登录'), region, new Button('退出登录'), ...links],
    });
    const fixture = runtime({ document, pathname });
    fixture.scope.Nu = () => null;
    fixture.scope.nr = () => null;
    let identityReads = 0;
    fixture.scope.qi = async () => {
      identityReads += 1;
      return { source: 'api', userId: 'old-account' };
    };
    const state = await fixture.api.readLoginState(fixture.site, { stopOnLoginForm: true });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'login_form_visible');
    assert.equal(identityReads, 0);
    region.children = [];
    assert.equal(fixture.scope.ar(fixture.site), true);
  });
}

test('login success: a password editor is not a login form, but a visible login entry still blocks stale logout controls', () => {
  const editor = new Element('form');
  editor.children = [
    new Element('h2', {}, '修改登录密码'),
    new Input({ name: 'password', type: 'password' }),
    new Button('登录', { hidden: true }),
    new Button('保存密码'),
  ];
  for (const child of editor.children) child.parentElement = editor;
  const login = new Button('登录');
  const fixture = runtime({
    pathname: '/account',
    document: loginPage({ buttons: [editor, login, new Button('退出登录')] }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  assert.equal(fixture.scope.readLoginSnapshot(fixture.site).loginForm, false);
  assert.equal(fixture.scope.ar(fixture.site), false);
  assert.notEqual(fixture.api.readLoginOptions(fixture.site).status, 'already-logged-in');
  login.hidden = true;
  assert.equal(fixture.scope.ar(fixture.site), true);
  assert.equal(fixture.api.readLoginOptions(fixture.site).status, 'already-logged-in');
});

test('login success: a profile email editor is not a login form and stable live identity confirms it', async () => {
  const fixture = runtime({
    pathname: '/profile',
    document: loginPage({
      inputs: [new Input({ name: 'email', type: 'email', autocomplete: 'email' })],
      buttons: [new Button('保存资料')],
      heading: '个人资料',
    }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  fixture.scope.qi = async () => ({ source: 'api', userId: '42' });
  assert.equal(fixture.scope.On(fixture.site), false);
  const state = await fixture.api.readLoginState(fixture.site);
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_api_identity');
});

test('login success: a dashboard route, check-in navigation link and API check-in configuration remain insufficient', () => {
  const fixture = runtime({
    pathname: '/dashboard',
    document: loginPage({
      buttons: [new Anchor('每日签到', { href: 'https://site.test/checkin' })],
      heading: 'Dashboard',
    }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  for (const checkin of [
    { method: 'api', apiUrl: '/api/checkin' },
    { method: 'auto' },
    { method: 'none' },
  ])
    assert.equal(fixture.scope.ar({ ...fixture.site, checkin }), false);
});

test('login success: visible inline login failure is reported instead of missing-success evidence', async () => {
  const fixture = runtime({
    document: loginPage({
      buttons: [new Element('div', { role: 'alert' }, 'Login failed: invalid credentials')],
    }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  const state = await fixture.api.readLoginState(fixture.site);
  assert.equal(state.status, 'failed');
  assert.equal(state.reason, 'login_rejected');
  assert.match(state.detail, /invalid credentials/);
});

test('login success: post-OAuth account completion forms outrank stored authentication and success markers', async () => {
  const form = new Element('form');
  form.children = [
    new Element('h1', {}, 'Complete your profile'),
    new Input({ name: 'email', type: 'email' }),
  ];
  const fixture = runtime({
    pathname: '/user/setup',
    document: loginPage({
      buttons: [form, new Button('退出登录')],
      heading: 'Complete your profile',
    }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  const state = await fixture.api.readLoginState(fixture.site);
  assert.equal(state.status, 'blocked');
  assert.equal(state.reason, 'account_completion_required');
});

function orevxAccountPage({
  signOut = true,
  signOutLabel = 'Sign out',
  rowAttributes = {},
  menuAttributes = {},
  userAttributes = {},
} = {}) {
  const userControl = new Button('Yankangg302', {
    'aria-label': 'Current user: Yankangg302',
    'data-slot': 'button',
    ...userAttributes,
  });
  const menu = new Element('div', {
    role: 'treegrid',
    'aria-label': 'Account actions',
    'data-slot': 'sidebar-menu',
    ...menuAttributes,
  });
  const row = new Element('div', {
    role: 'row',
    'aria-label': signOutLabel,
    'data-slot': 'sidebar-menu-item',
    'data-key': 'sign-out',
    id: 'react-aria7857737485-_r_1a_-sign-out',
    ...rowAttributes,
  });
  const icon = new Element('svg', { class: 'iconify iconify--lucide size-4' });
  icon.parentElement = row;
  row.children = [icon];
  row.parentElement = menu;
  menu.children = signOut ? [row] : [];
  return loginPage({
    heading: 'Check-in',
    buttons: [userControl, menu],
  });
}

function orevxPageRuntime(options = {}) {
  const fixture = runtime({
    origin: 'https://orevx.ai',
    pathname: '/user/checkins',
    document: orevxAccountPage(options),
  });
  fixture.site = {
    id: 'orevx',
    loginUrl: 'https://orevx.ai/user/checkins',
    selectors: {},
    checkin: { method: 'auto' },
  };
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  return fixture;
}

test('Orevx page login: the real empty-text Sign out TreeGrid row confirms page login without admin-only attributes', async () => {
  const fixture = orevxPageRuntime();
  const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
  assert.equal(snapshot.logoutControl, true);
  assert.equal(snapshot.accountShellVisible, true);
  assert.equal(snapshot.loginForm, false);
  assert.equal(snapshot.loginEntry, false);
  const state = await fixture.api.readLoginState(fixture.site);
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'logout_control');
  assert.equal(state.identity, undefined);
  assert.equal(fixture.api.readPageIdentity(), null);
});

test('Orevx page login: the verified short sign-out key survives collapsed or localized account menus', async () => {
  for (const options of [
    { signOutLabel: '' },
    { signOutLabel: 'Se déconnecter', menuAttributes: { 'aria-label': 'Actions du compte' } },
  ]) {
    const fixture = orevxPageRuntime(options);
    assert.equal(fixture.scope.hasVisibleLogoutControl(fixture.site), true);
    const state = await fixture.api.readLoginState(fixture.site);
    assert.equal(state.status, 'authenticated');
    assert.equal(state.reason, 'logout_control');
  }
});

test('Orevx page login: a current-user header alone is pending and never supplies account identity', async () => {
  const fixture = orevxPageRuntime({ signOut: false });
  fixture.scope.qi = async () => null;
  const snapshot = fixture.scope.readLoginSnapshot(fixture.site);
  assert.equal(snapshot.accountShellVisible, true);
  assert.equal(snapshot.logoutControl, false);
  const state = await fixture.api.readLoginState(fixture.site, { timeoutMs: 600 });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'account_shell_unverified');
  assert.equal(state.identity, undefined);
  assert.equal(fixture.api.readPageIdentity(), null);
});

test('Orevx page login: hidden, disabled, aria-hidden and inert sign-out rows cannot prove login', async () => {
  for (const options of [
    { rowAttributes: { hidden: true } },
    { rowAttributes: { disabled: true } },
    { rowAttributes: { 'aria-disabled': 'true' } },
    { rowAttributes: { 'data-disabled': '' } },
    { menuAttributes: { hidden: true } },
    { menuAttributes: { 'aria-hidden': 'true' } },
    { menuAttributes: { inert: '' } },
  ]) {
    const fixture = orevxPageRuntime(options);
    fixture.scope.qi = async () => null;
    assert.equal(fixture.scope.hasVisibleLogoutControl(fixture.site), false);
    const state = await fixture.api.readLoginState(fixture.site, { timeoutMs: 600 });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'account_shell_unverified');
  }
  for (const userAttributes of [{ hidden: true }, { disabled: true }]) {
    const fixture = orevxPageRuntime({ signOut: false, userAttributes });
    assert.equal(fixture.scope.readLoginSnapshot(fixture.site).accountShellVisible, undefined);
  }
});

test('login success: aria-label, referenced labels and menu roles are read independently of visible control text', () => {
  const label = new Element('span', { id: 'logout-label' }, 'Sign out');
  for (const control of [
    new Button('Account', { 'aria-label': 'Sign out' }),
    new Element('div', { role: 'menuitem', 'aria-labelledby': 'logout-label' }),
    new Element('div', { role: 'treeitem', title: '退出当前账号' }),
  ]) {
    const fixture = runtime({ document: loginPage({ buttons: [control, label] }) });
    assert.equal(fixture.scope.hasVisibleLogoutControl(fixture.site), true);
  }
});

test('login success: business errors on authenticated pages do not become login rejection', async () => {
  for (const message of [
    'Network request failed',
    'sign-in failed',
    'Check-in failed: invalid credentials',
    '签到失败，请稍后重试',
    '抽奖失败：余额不足',
    'Insufficient balance',
    'Not enough credits to claim the daily reward',
  ]) {
    const fixture = runtime({
      pathname: '/user/checkins',
      document: loginPage({
        heading: 'Check-in',
        buttons: [
          new Button('Account', { 'aria-label': 'Sign out' }),
          new Element('div', { role: 'alert' }, message),
        ],
      }),
    });
    fixture.scope.Nu = () => null;
    fixture.scope.nr = () => null;
    const state = await fixture.api.readLoginState(fixture.site);
    assert.equal(state.status, 'authenticated', `${message}: ${state.detail}`);
    assert.equal(state.reason, 'logout_control');
  }
});

test('login success: profile password or binding errors remain separate from session verification', async () => {
  for (const message of [
    'Invalid password',
    '修改密码失败',
    'Password update failed: incorrect password',
    '绑定邮箱失败，请检查密码',
  ]) {
    const fixture = runtime({
      pathname: '/user/profile',
      document: loginPage({
        heading: 'Personal settings',
        inputs: [new Input({ type: 'password', name: 'password' })],
        buttons: [
          new Button('保存密码'),
          new Button('Sign out'),
          new Element('div', { role: 'alert' }, message),
        ],
      }),
    });
    fixture.scope.Nu = () => null;
    fixture.scope.nr = () => null;
    const state = await fixture.api.readLoginState(fixture.site);
    assert.equal(state.status, 'authenticated', `${message}: ${state.detail}`);
    assert.equal(state.reason, 'logout_control');
  }
});

test('login success: explicit session expiry and real credential errors retain priority on business or profile pages', async () => {
  for (const [pathname, message] of [
    ['/user/checkins', 'Your session has expired. Sign in again.'],
    ['/user/checkins', '签到失败，请重新登录'],
    ['/user/profile', '登录失败：凭据错误'],
  ]) {
    const fixture = runtime({
      pathname,
      document: loginPage({
        heading: 'Personal settings',
        buttons: [new Button('Sign out'), new Element('div', { role: 'alert' }, message)],
      }),
    });
    fixture.scope.Nu = () => null;
    fixture.scope.nr = () => null;
    const state = await fixture.api.readLoginState(fixture.site);
    assert.equal(state.status, 'failed', message);
    assert.equal(state.reason, 'login_rejected');
  }
});

test('login success: a footer login link does not suppress two fresh current-user readings', async () => {
  const footer = new Element('footer');
  const link = new Anchor('登录', { href: 'https://site.test/login' });
  link.parentElement = footer;
  footer.children = [link];
  const fixture = runtime({
    pathname: '/dashboard',
    document: loginPage({ heading: 'Dashboard', buttons: [footer] }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  let reads = 0;
  fixture.scope.qi = async () => {
    reads += 1;
    return { source: 'api', userId: '42' };
  };
  const state = await fixture.api.readLoginState(fixture.site);
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_api_identity');
  assert.equal(reads, 2);
});

test('page login: the original login preparation runs without an extra confirmation', async () => {
  const document = nativePage();
  const { scope, site } = runtime({ document });
  const actions = [];
  scope.ur = async (steps, root) => {
    assert.equal(root, document);
    actions.push('prepare');
  };
  await scope.pr(site, []);
  assert.deepEqual(actions, ['prepare']);
});

test('Agent Router relogin: an empty session starts GitHub login without waiting for the login timeout', async () => {
  const fixture = runtime({
    document: loginPage({ buttons: [new Button('使用 GitHub 继续')] }),
  });
  fixture.site.name = 'Agent Router';
  fixture.site.checkin = { method: 'relogin' };
  const identity = { userId: '299', username: 'github_191247', source: 'api' },
    events = [],
    handoffs = [],
    readIdentity = fixture.scope.qi,
    startedAt = fixture.now();
  let loggedIn = false,
    readsBeforeLogin = 0;
  Object.assign(fixture.scope, {
    U: async () => {},
    Wp: () => null,
    Lu: async () => ({ resolved: true, detected: false }),
    zu: async () => ({ resolved: true, detected: false }),
    Nu: () => null,
    nr: () => null,
    qi: async (...args) => {
      if (loggedIn) return identity;
      readsBeforeLogin += 1;
      return readIdentity(...args);
    },
    mr: async () => {},
    vr: async (site, log, hooks) => {
      await hooks.beforeClick();
      events.push({ type: 'oauth-click', at: fixture.now() });
      loggedIn = true;
      return true;
    },
    yr: async () => false,
    za: async () => {
      events.push({ type: 'balance', at: fixture.now() });
      return null;
    },
  });
  const result = await fixture.api.runTask(
    {
      accountId: 'agent-router-account',
      username: 'github_191247',
      effectiveLoginMethod: 'oauth',
      accountIdentityUserId: '299',
      siteAccountCount: 1,
      site: fixture.site,
      stage: 'relogin',
      steps: [],
    },
    {
      async markStage() {},
      async needsUser(message) {
        handoffs.push(message);
      },
      async saveIdentity(current) {
        assert.equal(current.userId, '299');
      },
      async confirmIdentity() {
        events.push({ type: 'identity-confirmed', at: fixture.now() });
      },
    },
  );
  assert.equal(result?.ok, true, result?.message);
  assert.deepEqual(events[0], { type: 'oauth-click', at: startedAt });
  assert.equal(readsBeforeLogin, 1);
  assert.equal(
    result.steps.filter((step) => /尚未收到网站返回的当前用户资料/.test(step)).length,
    1,
  );
  assert.ok(
    events.findIndex((event) => event.type === 'balance') >
      events.findIndex((event) => event.type === 'identity-confirmed'),
  );
  assert.deepEqual(handoffs, []);
});

test('page login: waiting for an OAuth result retains its deadline while the entry stays visible', async () => {
  const fixture = runtime({
    document: loginPage({ buttons: [new Button('使用 GitHub 继续')] }),
  });
  fixture.scope.Nu = () => null;
  fixture.scope.nr = () => null;
  const diagnostics = [],
    startedAt = fixture.now();
  const state = await fixture.api.readLoginState(fixture.site, { timeoutMs: 600, diagnostics });
  assert.equal(state.reason, 'login_entry_visible');
  assert.equal(fixture.now() - startedAt, 600);
  assert.deepEqual(diagnostics, []);
});

async function runAutomatic({
  document = nativePage(),
  pathname = '/login',
  resolve = (method) => method,
  omitResolver = false,
  alreadyLoggedIn = false,
  currentIdentity = { userId: '299', username: 'site-user', source: 'api' },
  pendingReason,
  boundId = '299',
  explicitMethod,
  oauthSelector,
} = {}) {
  const fixture = runtime({ document, pathname });
  if (oauthSelector) fixture.site.oauthButtonSelector = oauthSelector;
  const events = [],
    identities = [],
    navigations = [],
    handoffs = [],
    providerSelectors = [];
  Object.assign(fixture.scope, {
    U: async () => {},
    Wp: () => null,
    Lu: async () => ({ resolved: true, detected: false }),
    zu: async () => ({ resolved: true, detected: false }),
    Nu: () => null,
    nr: () => null,
    readLoginState: async (site) => {
      events.push('read-login-state');
      if (alreadyLoggedIn)
        return {
          status: 'authenticated',
          reason: 'stable_api_identity',
          detail: 'Fresh test session verified',
          identity: currentIdentity,
        };
      const page = fixture.scope.readLoginSnapshot(site);
      const reason =
        pendingReason ??
        (page.loginForm
          ? 'login_form_visible'
          : page.loginEntry
            ? 'login_entry_visible'
            : 'success_evidence_missing');
      return { status: 'pending', reason, detail: 'Test login state pending' };
    },
    qi: async () => (alreadyLoggedIn ? currentIdentity : null),
    Gi: () => null,
    dr: async (element) => {
      assert.match(element.innerText || element.textContent, /密码登录|password/i);
      events.push('native-entry-click');
    },
    pr: async () => {
      events.push('native-entry');
    },
    hr: async (site, username, password, log, beforeFill) => {
      await beforeFill?.();
      assert.equal(username, 'site-user');
      assert.equal(password, 'site-only-password');
      events.push('native-fill');
      return true;
    },
    gr: async (site, log, hooks) => {
      if (!(await hooks.beforeClick())) return false;
      events.push('native-submit');
      return false;
    },
    mr: async (site, log, method) => {
      providerSelectors.push(site.oauthButtonSelector);
      events.push(`provider-entry:${method}`);
    },
    vr: async (site, log, hooks, method) => {
      providerSelectors.push(site.oauthButtonSelector);
      await hooks.beforeClick();
      events.push(`provider-submit:${method}`);
      return false;
    },
    executeSiteCheckin: async () => {
      events.push('checkin');
      return { status: 'already', message: '已确认签到' };
    },
  });
  const task = {
    accountId: 'account-a',
    username: 'site-user',
    password: 'site-only-password',
    githubUsername: 'github-user',
    githubPassword: 'github-only-password',
    loginMethodPreference: explicitMethod ?? 'auto',
    effectiveLoginMethod: explicitMethod ?? 'auto',
    accountIdentityUserId: boundId,
    siteAccountCount: 2,
    siteAccountUserIds: { 300: 'other-user' },
    site: fixture.site,
    stage: 'login',
    steps: [],
  };
  const callbacks = {
    ...(!omitResolver
      ? {
          async resolveLoginMethod(method) {
            events.push(`resolve:${method}`);
            return resolve(method);
          },
        }
      : {}),
    async recordFormCredentialsSubmitted() {
      events.push('native-proof');
    },
    async markStage(stage) {
      events.push(`stage:${stage}`);
    },
    async clearSiteCookies() {
      events.push('clear-session');
      return { matched: 2, removed: 2, failed: 0 };
    },
    async navigate(url, log, stage) {
      navigations.push({ url, stage });
      task.steps = plain(log);
      task.stage = stage;
    },
    async needsUser(message) {
      handoffs.push(message);
    },
    async saveIdentity(identity) {
      identities.push(plain(identity));
    },
    async confirmIdentity() {
      events.push('confirm-identity');
    },
  };
  const result = await fixture.api.runTask(task, callbacks);
  return {
    task,
    result,
    events,
    identities,
    navigations,
    handoffs,
    providerSelectors,
    async resumeNavigation() {
      const nextPage = new URL(navigations.at(-1).url);
      Object.assign(fixture.context.location, {
        origin: nextPage.origin,
        pathname: nextPage.pathname,
        hash: nextPage.hash,
        href: nextPage.href,
      });
      return fixture.api.runTask(task, callbacks);
    },
  };
}

test('page login: automatic form selection is confirmed before filling and proving this account credentials', async () => {
  const outcome = await runAutomatic();
  assert.ok(!outcome.result.message.startsWith('异常'), outcome.result.message);
  assert.deepEqual(
    outcome.events.filter((event) => /resolve|fill|proof|submit/.test(event)),
    ['resolve:form', 'native-fill', 'native-proof', 'native-submit'],
  );
  assert.equal(
    outcome.events.some((event) => event.startsWith('provider-')),
    false,
  );
  assert.equal(outcome.events[0], 'read-login-state');
  assert.ok(outcome.events.indexOf('resolve:form') > outcome.events.indexOf('read-login-state'));
});

test('page login: automatic GitHub selection never sends the site password to provider controls', async () => {
  const outcome = await runAutomatic({
    document: loginPage({ buttons: [new Button('使用 GitHub 登录')] }),
  });
  assert.deepEqual(
    outcome.events.filter((event) => /resolve|proof|submit/.test(event)),
    ['resolve:github', 'provider-submit:github'],
  );
  assert.equal(
    outcome.events.some((event) => event.startsWith('native-')),
    false,
  );
});

test('page login: a folded password entry is clicked only after resolution and before filling or submission', async () => {
  const document = loginPage({
    buttons: [new Button('登录'), new Button('使用 GitHub 登录'), new Button('密码登录')],
  });
  const outcome = await runAutomatic({ document });
  assert.deepEqual(
    outcome.events.filter((event) => /resolve|click|fill|proof|submit/.test(event)),
    ['resolve:form', 'native-entry-click', 'native-fill', 'native-proof', 'native-submit'],
  );
  assert.equal(
    outcome.events.some((event) => event.startsWith('provider-')),
    false,
  );
  for (const options of [{ omitResolver: true }, { resolve: () => 'github' }]) {
    const rejected = await runAutomatic({ document, ...options });
    assert.equal(rejected.events.includes('native-entry-click'), false);
    assert.equal(
      rejected.events.some((event) => /fill|proof|submit/.test(event)),
      false,
    );
  }
});

test('page login: a missing or rejected resolution cannot fill or submit either credential family', async () => {
  for (const options of [
    { omitResolver: true },
    { resolve: () => 'github' },
    {
      resolve: () => {
        throw new Error('后台拒绝识别结果');
      },
    },
  ]) {
    const outcome = await runAutomatic(options);
    assert.equal(outcome.result.ok, false);
    assert.equal(
      outcome.events.some((event) => /fill|proof|submit/.test(event)),
      false,
    );
    assert.deepEqual(outcome.identities, []);
  }
});

test('page login: detected provider controls ignore a stale site selector without modifying its saved configuration', async () => {
  const document = loginPage({ buttons: [new Button('使用 GitHub 登录')] });
  const automatic = await runAutomatic({ document, oauthSelector: '#obsolete-oauth-button' });
  assert.equal(automatic.providerSelectors.length, 2);
  assert.equal(
    automatic.providerSelectors.every((selector) => !selector),
    true,
  );
  assert.equal(automatic.task.site.oauthButtonSelector, '#obsolete-oauth-button');
  const explicit = await runAutomatic({
    document,
    oauthSelector: '#explicit-oauth-button',
    explicitMethod: 'github',
  });
  assert.deepEqual(explicit.providerSelectors, [
    '#explicit-oauth-button',
    '#explicit-oauth-button',
  ]);
  assert.equal(
    explicit.events.some((event) => event.startsWith('resolve:')),
    false,
  );
});

test('page login: an explicit account method retains its override and does not resolve automatically', async () => {
  const outcome = await runAutomatic({ explicitMethod: 'form' });
  assert.equal(
    outcome.events.some((event) => event.startsWith('resolve:')),
    false,
  );
  assert.equal(outcome.events.includes('native-proof'), true);
  assert.equal(outcome.events.includes('native-submit'), true);
});

test('page login: a bound account opens the learned profile before checkin without guessing a login method', async () => {
  const outcome = await runAutomatic({
    document: loginPage({ heading: 'Dashboard' }),
    pathname: '/dashboard',
    alreadyLoggedIn: true,
  });
  assert.equal(outcome.result, null);
  assert.equal(outcome.events.includes('checkin'), false);
  assert.equal(outcome.events.includes('confirm-identity'), false);
  assert.deepEqual(outcome.navigations, [{ url: 'https://site.test/profile', stage: 'checkin' }]);
  const continued = await outcome.resumeNavigation();
  assert.equal(continued?.ok, true, continued?.message);
  assert.equal(outcome.events.includes('checkin'), true);
  assert.ok(outcome.events.indexOf('confirm-identity') < outcome.events.indexOf('checkin'));
  assert.equal(
    outcome.events.some((event) => event.startsWith('resolve:')),
    false,
  );
  assert.equal(outcome.task.accountIdentityUserId, '299');
});

test('page login: an unbound automatic account opens the learned profile before binding its current session', async () => {
  for (const options of [{}, { explicitMethod: 'form' }]) {
    const outcome = await runAutomatic({
      document: loginPage({ heading: 'Dashboard' }),
      pathname: '/dashboard',
      alreadyLoggedIn: true,
      boundId: null,
      ...options,
    });
    assert.equal(outcome.result, null);
    assert.deepEqual(outcome.identities, []);
    assert.equal(outcome.events.includes('checkin'), false);
    assert.deepEqual(outcome.navigations, [{ url: 'https://site.test/profile', stage: 'checkin' }]);
    const continued = await outcome.resumeNavigation();
    assert.equal(continued?.ok, true, continued?.message);
    assert.equal(outcome.identities.length, 1);
    assert.equal(outcome.identities[0].userId, '299');
    assert.equal(outcome.identities[0].username, 'site-user');
    assert.equal(outcome.identities[0].verifiedByCurrentSession, true);
    assert.equal(outcome.events.includes('checkin'), true);
    assert.equal(outcome.events.includes('clear-session'), false);
    assert.equal(outcome.navigations.length, 1);
    assert.deepEqual(outcome.handoffs, []);
    assert.equal(
      outcome.events.some((event) =>
        /native-|fill|proof|submit|provider-|clear-session/.test(event),
      ),
      false,
    );
  }
});

test('page login: an unbound account cannot bind from a session that belongs to another account or conflicts', async () => {
  for (const currentIdentity of [
    { userId: '300', username: 'other-user', source: 'api' },
    {
      userId: '299',
      username: 'site-user',
      source: 'api',
      identityConflict: '身份接口同时返回不同用户 ID（299、300）',
    },
  ]) {
    const outcome = await runAutomatic({
      document: loginPage({ heading: 'Dashboard' }),
      pathname: '/dashboard',
      alreadyLoggedIn: true,
      boundId: null,
      currentIdentity,
    });
    assert.equal(outcome.result, null);
    assert.equal(outcome.events.includes('checkin'), false);
    assert.equal(outcome.events.includes('clear-session'), false);
    assert.deepEqual(outcome.identities, []);
    assert.deepEqual(outcome.navigations, [{ url: 'https://site.test/profile', stage: 'checkin' }]);
    const continued = await outcome.resumeNavigation();
    assert.equal(outcome.events.includes('checkin'), false);
    if (currentIdentity.identityConflict) {
      assert.equal(continued.ok, false);
      assert.match(continued.message, /身份证据冲突.*保留当前登录状态/);
      assert.equal(outcome.events.includes('clear-session'), false);
      assert.equal(outcome.navigations.length, 1);
    } else {
      assert.equal(continued, null);
      assert.equal(outcome.events.includes('clear-session'), true);
      assert.deepEqual(outcome.navigations, [
        { url: 'https://site.test/profile', stage: 'checkin' },
        { url: 'https://site.test/login', stage: 'login' },
      ]);
    }
    assert.deepEqual(outcome.identities, []);
    assert.equal(
      outcome.events.some((event) => /native-|fill|proof|submit|provider-/.test(event)),
      false,
    );
  }
});

test('page login: unresolved account shells or identity APIs do not start OAuth or submit credentials', async () => {
  for (const pendingReason of [
    'account_shell_unverified',
    'session_token_missing',
    'session_probe_rejected',
    'identity_api_unavailable',
    'identity_response_unusable',
    'success_evidence_missing',
  ]) {
    const outcome = await runAutomatic({
      pathname: '/dashboard',
      document: loginPage({ heading: 'Dashboard' }),
      explicitMethod: 'oauth',
      pendingReason,
    });
    assert.equal(
      outcome.events.some((event) =>
        /resolve|provider-|fill|proof|submit|clear-session|checkin/.test(event),
      ),
      false,
      `${pendingReason}: ${outcome.result?.message}`,
    );
    assert.deepEqual(outcome.identities, []);
  }
});

function termsLoginPage({ dismiss = true, labels = ['拒絕', '同意並繼續'], delayed = false } = {}) {
  const document = nativePage({ hidden: true });
  document.body.children = document.body.children.filter((element) => element.tagName !== 'BUTTON');
  const entry = new Button('登入');
  const dialog = new Element(
    'div',
    { role: 'dialog' },
    `條款更新通知\n服務條款及隱私協議\n${labels.join('\n')}`,
  );
  const buttons = labels.map((label) => new Button(label));
  dialog.children = [new Element('h2', {}, '條款更新通知'), ...buttons];
  for (const button of dialog.children) button.parentElement = dialog;
  dialog.parentElement = document.body;
  entry.parentElement = document.body;
  document.body.children.push(entry, dialog);
  document.body.innerText = `API 金鑰 - Hiyo Free\n${dialog.innerText}\n登入`;
  const fixture = runtime({ document, origin: 'https://free.hiyo.top', pathname: '/' });
  const actions = [];
  let pendingDismiss = false;
  const hideDialog = () => {
    dialog.hidden = true;
    dialog.isConnected = false;
    document.body.innerText = 'API 金鑰 - Hiyo Free\n登入';
  };
  fixture.scope.qe = (element) => (element === entry && dialog.isConnected ? dialog : null);
  fixture.scope.M = async (button) => {
    actions.push(button.innerText);
    if (button === entry) {
      for (const input of document.querySelectorAll('input')) input.hidden = false;
    } else if (dismiss) {
      if (delayed) pendingDismiss = true;
      else hideDialog();
    }
    return 'dom';
  };
  fixture.scope.Me = (button) => actions.push(`DOM:${button.innerText}`);
  if (delayed) {
    const sleep = fixture.scope.w;
    fixture.scope.w = async (ms) => {
      await sleep(ms);
      if (pendingDismiss) {
        pendingDismiss = false;
        hideDialog();
      }
    };
  }
  return { ...fixture, document, entry, dialog, buttons, actions };
}

test('page login: Traditional Chinese terms disappear before the real password form is opened', async () => {
  const fixture = termsLoginPage({ delayed: true });
  const steps = [];
  let preparations = 0;
  await fixture.scope.pr(fixture.site, steps, {
    beforeClick: async () => {
      preparations += 1;
      return true;
    },
  });
  assert.deepEqual(fixture.actions, ['同意並繼續', '登入']);
  assert.ok(fixture.scope.Dn(fixture.site));
  assert.ok(preparations > 0);
  assert.match(steps.join('\n'), /已确认必需条款弹窗消失/);
});

test('page login: accepting terms replaces the old login entry before the current entry opens the form', async () => {
  const fixture = termsLoginPage();
  const currentEntry = new Button('登入');
  const click = fixture.scope.M;
  const clicked = [];
  fixture.dialog.hidden = true;
  fixture.dialog.isConnected = false;
  fixture.document.body.innerText = 'API 金鑰 - Hiyo Free\n登入';
  fixture.scope.M = async (button) => {
    clicked.push(button);
    if (button === currentEntry) {
      fixture.actions.push(button.innerText);
      for (const input of fixture.document.querySelectorAll('input')) input.hidden = false;
      return 'dom';
    }
    const result = await click(button);
    fixture.entry.isConnected = false;
    currentEntry.parentElement = fixture.document.body;
    fixture.document.body.children = fixture.document.body.children.map((element) =>
      element === fixture.entry ? currentEntry : element,
    );
    return result;
  };
  await fixture.scope.pr(fixture.site, [], {
    beforeClick: async () => {
      fixture.dialog.hidden = false;
      fixture.dialog.isConnected = true;
      fixture.document.body.innerText = fixture.dialog.innerText;
      return true;
    },
  });
  assert.deepEqual(clicked, [fixture.buttons.at(-1), currentEntry]);
  assert.deepEqual(fixture.actions, ['同意並繼續', '登入']);
  assert.ok(fixture.scope.Dn(fixture.site));
});

test('page login: a plain div terms notice waits for its container even when its accept button vanishes', async () => {
  const fixture = termsLoginPage({ dismiss: false });
  delete fixture.dialog.attributes.role;
  fixture.dialog.className = 'grid grid-cols-1';
  fixture.scope.M = async (button) => {
    fixture.actions.push(button.innerText);
    button.hidden = true;
    button.isConnected = false;
  };
  await assert.rejects(fixture.scope.pr(fixture.site, []), /条款更新通知尚未完成/);
  assert.deepEqual(fixture.actions, ['同意並繼續']);
  assert.equal(fixture.dialog.isConnected, true);
});

test('page login: a plain div terms notice can disappear and reveal the real login form', async () => {
  const fixture = termsLoginPage();
  delete fixture.dialog.attributes.role;
  fixture.dialog.className = 'grid grid-cols-1';
  await fixture.scope.pr(fixture.site, []);
  assert.deepEqual(fixture.actions, ['同意並繼續', '登入']);
  assert.ok(fixture.scope.Dn(fixture.site));
});

test('page login: Traditional Chinese refusal controls never accept terms', async () => {
  for (const labels of [
    ['拒絕', '拒絕同意並繼續', '同意並繼續'],
    ['拒绝同意并继续', '不同意並繼續', '取消同意並繼續', '接受並繼續'],
    ['拒絕同意並登入', '同意並登入'],
    ['拒絕我已閱讀並同意', '我已閱讀並同意'],
  ]) {
    const fixture = termsLoginPage({ labels });
    assert.equal(await fixture.scope.ur([]), true);
    assert.deepEqual(fixture.actions, [labels.at(-1)]);
  }
});

test('page login: an unchanged terms dialog fails before any background login click or false unlock', async () => {
  const fixture = termsLoginPage({ dismiss: false });
  const steps = [];
  await assert.rejects(
    fixture.scope.pr(fixture.site, steps),
    /条款更新通知尚未完成：点击「同意並繼續」后条款弹窗仍未消失/,
  );
  assert.deepEqual(fixture.actions, ['同意並繼續']);
  assert.equal(!!fixture.scope.Dn(fixture.site), false);
  assert.doesNotMatch(steps.join('\n'), /已确认必需条款弹窗消失|以解锁登录|已点击「登入」/);
});

test('page login: a remaining overlay stops both trusted and DOM clicks on the login entry', async () => {
  const fixture = termsLoginPage({ labels: [] });
  fixture.document.body.innerText = '网站内容';
  await assert.rejects(
    fixture.scope.dr(fixture.entry, fixture.site, []),
    /登录入口被弹窗遮挡：账密表单入口仍被 div 遮挡/,
  );
  assert.deepEqual(fixture.actions, []);
});

test('page login: a new overlay after a failed trusted click prevents the DOM fallback', async () => {
  const entry = new Button('登入');
  const fixture = runtime({ document: loginPage({ buttons: [entry] }) });
  const overlay = new Element('div', { class: 'grid grid-cols-1' });
  let blocked = false;
  const actions = [];
  fixture.scope.qe = () => (blocked ? overlay : null);
  fixture.scope.M = async () => {
    actions.push('trusted');
    blocked = true;
    throw new Error('目标控件被遮挡');
  };
  fixture.scope.Me = () => actions.push('dom');
  await assert.rejects(fixture.scope.dr(entry, fixture.site, []), /登录入口被弹窗遮挡/);
  assert.deepEqual(actions, ['trusted']);
});

test('page login: unattended terms failure returns the actual reason without asking the user to wait', async () => {
  const fixture = termsLoginPage({ dismiss: false });
  const handoffs = [];
  Object.assign(fixture.scope, {
    U: async () => {},
    Wp: () => null,
    Lu: async () => ({ resolved: true, detected: false }),
    zu: async () => ({ resolved: true, detected: false }),
    Nu: () => null,
    nr: () => null,
  });
  const result = await fixture.api.runTask(
    {
      accountId: 'terms-account',
      username: 'test-user',
      password: 'test-only',
      effectiveLoginMethod: 'form',
      unattended: true,
      stage: 'login',
      steps: [],
      site: fixture.site,
    },
    {
      async markStage() {},
      async needsUser(message) {
        handoffs.push(message);
      },
    },
  );
  assert.equal(result.ok, false);
  assert.match(result.message, /^条款更新通知尚未完成/);
  assert.deepEqual(handoffs, []);
  assert.deepEqual(fixture.actions, ['同意並繼續']);
});

for (const host of ['agentrouter.org', 'ps.air-outer.com']) {
  test(`Agent Router login: ${host} lists only site password, GitHub and Linux DO`, async () => {
    const origin = `https://${host}`;
    const button = (label) => new Button(label, { class: 'semi-button semi-button-light' });
    const password = button('使用 邮箱或用户名 登录');
    const github = button('使用 GitHub 继续');
    const linuxdo = button('使用 LinuxDO 继续');
    const document = loginPage({
      buttons: [
        new Anchor('控制台', { href: '/login' }),
        new Anchor('控制台', { href: '/login' }),
        github,
        linuxdo,
        password,
      ],
    });
    const { api, scope, site } = runtime({ document, origin });
    site.loginUrl = `${origin}/login`;
    const options = plain(api.readLoginOptions(site));
    assert.deepEqual(
      options.entries.map(({ key }) => key),
      ['form:site-password', 'github:github', 'oauth:linuxdo'],
    );
    const [native, githubEntry, linuxdoEntry] = options.entries;
    assert.equal(api.detectPageLogin(site, { loginEntry: native }).entry, password);
    assert.equal(scope.findSelectedLoginControl(githubEntry), github);
    assert.equal(scope.findSelectedLoginControl(linuxdoEntry), linuxdo);
    const clicked = [];
    scope.dr = async (control) => clicked.push(control);
    scope.jn = async () => true;
    await scope.pr({ ...site, loginEntry: native }, []);
    assert.deepEqual(clicked, [password]);
  });
}
