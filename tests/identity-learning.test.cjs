const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { before, after, test } = require('node:test');

let identity;
let IdentitySourceLearner;
let identitySourceSummary;
const originalStyle = global.getComputedStyle;
before(async () => {
  identity = await import(
    pathToFileURL(path.resolve(__dirname, '../src/shared/account-identity.js'))
  );
  ({ IdentitySourceLearner, identitySourceSummary } = await import(
    pathToFileURL(path.resolve(__dirname, '../src/modules/learning/identity-learning.js'))
  ));
  global.getComputedStyle = (node) => ({
    display: node.hidden ? 'none' : 'block',
    visibility: 'visible',
    opacity: '1',
  });
});
after(() => {
  global.getComputedStyle = originalStyle;
});

function pageFixture({
  text = 'ID: 194516',
  attributes = { 'data-testid': 'current-user-id' },
  tag = 'span',
} = {}) {
  function element(tag, attrs = {}, text = '') {
    const values = new Map(Object.entries(attrs));
    return {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      textContent: text,
      innerText: text,
      children: [],
      parentElement: null,
      id: attrs.id ?? '',
      className: attrs.class ?? '',
      readOnly: Object.hasOwn(attrs, 'readonly'),
      disabled: Object.hasOwn(attrs, 'disabled'),
      type: attrs.type ?? '',
      value: attrs.value ?? '',
      hidden: false,
      getAttribute: (name) => values.get(name) ?? null,
      hasAttribute: (name) => values.has(name),
      setAttribute(name, value) {
        values.set(name, value);
        if (name === 'id') this.id = value;
      },
      getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 24 }),
      querySelector: () => null,
      closest(selector) {
        if (this.inUserList && /role="(?:list|grid)"/.test(selector)) return this;
        if (selector === 'form' && this.inLoginForm)
          return { querySelector: () => element('input', { type: 'password' }) };
        return null;
      },
      matches(selector) {
        return matches(this, selector);
      },
    };
  }
  const body = element('body', {}, '个人资料\n用户 ID: 194516');
  const main = element('main', { id: 'profile' });
  const node = element(tag, attributes, text);
  body.children = [main];
  main.parentElement = body;
  main.children = [node];
  node.parentElement = main;
  function matches(node, selector) {
    const found = selector
      .trim()
      .match(/^([a-z][\w-]*)?(?:\[([\w-]+)="([^"]*)"\])?(?::nth-of-type\((\d+)\))?$/i);
    if (!found) return false;
    if (found[1] && node.tagName.toLowerCase() !== found[1].toLowerCase()) return false;
    if (found[2] && node.getAttribute(found[2]) !== found[3]) return false;
    if (found[4]) {
      const siblings = node.parentElement.children.filter(
        (other) => other.tagName === node.tagName,
      );
      if (siblings.indexOf(node) + 1 !== Number(found[4])) return false;
    }
    return true;
  }
  const listeners = new Map();
  const document = {
    body,
    documentElement: null,
    querySelector: () => null,
    querySelectorAll(selector) {
      return [body, main, ...main.children].filter((node) => {
        return selector.split(',').some((selection) => {
          const parts = selection.split('>').map((part) => part.trim());
          let current = node;
          for (let index = parts.length - 1; index >= 0; index--) {
            if (!current || !matches(current, parts[index])) return false;
            current = current.parentElement;
          }
          return true;
        });
      });
    },
    addEventListener(name, callback) {
      const callbacks = listeners.get(name) ?? [];
      callbacks.push(callback);
      listeners.set(name, callbacks);
    },
    removeEventListener(name, callback) {
      listeners.set(
        name,
        (listeners.get(name) ?? []).filter((item) => item !== callback),
      );
    },
  };
  const location = {
    origin: 'https://site.test',
    pathname: '/member/preferences',
    hash: '',
    href: 'https://site.test/member/preferences',
  };
  function emit(name, target = node, extra = {}) {
    const event = {
      composedPath: () => [target, main, body],
      preventDefault() {
        this.prevented = true;
      },
      stopImmediatePropagation() {
        this.stopped = true;
      },
      ...extra,
    };
    for (const callback of listeners.get(name) ?? []) {
      callback(event);
      if (event.stopped) break;
    }
    return event;
  }
  return { document, location, node, main, body, emit, element };
}

function learnerFixture(options = {}) {
  const page = pageFixture(options.page);
  const sent = [];
  const learner = new IdentitySourceLearner({
    site: { id: 'site-a', loginUrl: 'https://site.test/login' },
    document: page.document,
    location: page.location,
    window: {},
    readLoginState: () => ({ status: 'authenticated' }),
    readSessionStatus: async () => ({ sessionRejected: false }),
    wait: async () => {},
    send: async (observation) => {
      sent.push(structuredClone(observation));
      return { ok: true };
    },
    ...options,
  });
  return { ...page, learner, sent };
}

test('identity learning: the current-user response supplies exact JSON paths', () => {
  const result = identity.discoverIdentityResponse({
    success: true,
    id: 'request-9',
    data: { user: { id: 194516, username: 'github_194515', email: 'alice@example.test' } },
  });
  assert.equal(result.identity.userId, '194516');
  assert.deepEqual(result.responseFields, {
    userId: 'data.user.id',
    username: 'data.user.username',
    email: 'data.user.email',
  });
});

test('identity learning: configured namespaces and name-only fields retain their actual paths', () => {
  const result = identity.discoverIdentityResponse(
    { result: { principal: { uid: 'member-a', tenant: 4, screen_name: 'alice' } } },
    { userId: 'result.principal.uid', username: 'result.principal.screen_name' },
  );
  assert.equal(result.identity.userId, 'member-a');
  assert.deepEqual(result.responseFields, {
    userId: 'result.principal.uid',
    username: 'result.principal.screen_name',
  });
  assert.equal(
    identity.discoverIdentityResponse({ data: [{ id: 'someone-else' }] }).identity,
    null,
  );
  assert.equal(identity.discoverIdentityResponse({ data: { nickname: 'Alice' } }).identity, null);
});

test('identity learning: resource discovery excludes foreign, account-specific and action URLs', () => {
  const urls = [
    '/backend/whoami',
    '/api/account/current',
    '/api/v1/auth/me',
    '/api/user/self',
    'https://foreign.test/api/user/self',
    '/api/user/194516/profile',
    '/api/user/self?token=secret',
    '/api/user/list',
    '/api/user/logout',
    '/api/checkin/me',
    '/assets/profile.js',
  ].map((name) => ({ name: new URL(name, 'https://site.test').href }));
  assert.deepEqual(identity.discoverIdentityEndpoints(urls, 'https://site.test'), [
    '/backend/whoami',
    '/api/account/current',
    '/api/v1/auth/me',
    '/api/user/self',
  ]);
});

test('identity learning: selecting an ID badge stores its label rule and reuses it for another account', () => {
  const { node, document } = pageFixture();
  const descriptor = identity.describeIdentityField(node, 'userId', document);
  assert.deepEqual(descriptor, {
    value: '194516',
    selector: 'span[data-testid="current-user-id"]',
    rule: { kind: 'text', prefix: 'ID: ' },
  });
  node.innerText = node.textContent = 'ID: 200701';
  assert.equal(identity.readIdentityField(node, 'userId', descriptor.rule), '200701');
  assert.doesNotMatch(
    JSON.stringify({ selector: descriptor.selector, rule: descriptor.rule }),
    /194516/,
  );
});

test('identity learning: the live Orevx ID badge ignores changing registration age across accounts', () => {
  const { node, document } = pageFixture({
    tag: 'div',
    attributes: {},
    text: 'ID 10496, Registered for 89 days',
  });
  const descriptor = identity.describeIdentityField(node, 'userId', document);
  assert.equal(descriptor.value, '10496');
  assert.deepEqual(descriptor.rule, { kind: 'text', prefix: 'ID ', stopAt: ',' });
  assert.equal(identity.readIdentityField(node, 'userId'), '10496');
  assert.doesNotMatch(JSON.stringify(descriptor.rule), /10496|89|Registered/);
  node.innerText = node.textContent = 'ID 200701, Registered for 90 days';
  assert.equal(identity.readIdentityField(node, 'userId', descriptor.rule), '200701');
  assert.deepEqual(
    identity.readIdentitySource({
      identitySource: {
        pageFieldRules: { userId: descriptor.rule },
        pageFields: { userId: descriptor.selector },
      },
    }).pageFieldRules.userId,
    descriptor.rule,
  );
});

test('identity learning: an ID repeated in its registration age still has one bounded extraction', () => {
  const { node, document } = pageFixture({ text: 'ID 89, Registered for 89 days' });
  const descriptor = identity.describeIdentityField(node, 'userId', document);
  assert.equal(descriptor.value, '89');
  assert.deepEqual(descriptor.rule, { kind: 'text', prefix: 'ID ', stopAt: ',' });
});

test('identity learning: a current-user profile card discovers the visible ID and its reusable reading rule', () => {
  const { node, main, body, document, location } = pageFixture({
    tag: 'div',
    attributes: {},
    text: 'ID 10496, Registered for 89 days',
  });
  location.pathname = '/user/profile';
  location.href = `${location.origin}${location.pathname}`;
  body.innerText = body.textContent = '';
  main.innerText = main.textContent = 'ID 10496, Registered for 89 days\nCURRENT USER\nYankangg302';
  const first = identity.readVisibleAccountIdentity(
    document,
    location,
    {},
    { collectSource: true },
  );
  assert.equal(first.userId, '10496');
  assert.equal(first.evidence, 'profile-card');
  assert.deepEqual(first.identitySource.pageFieldRules.userId, {
    kind: 'text',
    prefix: 'ID ',
    stopAt: ',',
  });
  node.innerText = node.textContent = 'ID 200701, Registered for 90 days';
  main.innerText = main.textContent =
    'ID 200701, Registered for 90 days\nCURRENT USER\nAnotherUser';
  const next = identity.readVisibleAccountIdentity(document, location, first.identitySource);
  assert.equal(next.userId, '200701');
});

test('identity learning: an unrelated ID badge and a user-list ID cannot become the current profile identity', () => {
  const { node, main, body, document, location } = pageFixture({
    tag: 'div',
    attributes: {},
    text: 'ID 10496, Registered for 89 days',
  });
  location.pathname = '/user/profile';
  location.href = `${location.origin}${location.pathname}`;
  body.innerText = body.textContent = '';
  main.innerText = main.textContent = 'Subscription information\nID 10496, Registered for 89 days';
  assert.equal(identity.readVisibleAccountIdentity(document, location), null);
  main.innerText = main.textContent = 'ID 10496, Registered for 89 days\nCURRENT USER\nYankangg302';
  node.inUserList = true;
  assert.equal(identity.readVisibleAccountIdentity(document, location), null);
});

test('identity learning: account-valued DOM IDs are replaced by a reusable structural selector', () => {
  const { node, document } = pageFixture({ attributes: { id: 'user-194516' } });
  const descriptor = identity.describeIdentityField(node, 'userId', document);
  assert.equal(descriptor.selector, '[id="profile"] > span');
  node.setAttribute('id', 'user-200701');
  node.innerText = node.textContent = 'ID: 200701';
  assert.equal(document.querySelectorAll(descriptor.selector)[0], node);
  assert.equal(identity.readIdentityField(node, 'userId', descriptor.rule), '200701');
});

test('identity learning: compact labels are stripped and attribute values cannot replace visible IDs', () => {
  for (const text of ['ID:194516', 'UID:194516', '用户 ID：194516']) {
    const { node, document } = pageFixture({
      text,
      attributes: { 'data-testid': 'current-user-id', 'data-user-id': 'tenant-77' },
    });
    const descriptor = identity.describeIdentityField(node, 'userId', document);
    assert.equal(descriptor.value, '194516');
    assert.equal(descriptor.rule.kind, 'text');
    assert.equal(identity.readIdentityField(node, 'userId', descriptor.rule), '194516');
  }
  const { node, document } = pageFixture({ text: 'Email:alice@example.test' });
  const email = identity.describeIdentityField(node, 'email', document);
  assert.equal(email.value, 'alice@example.test');
  assert.equal(email.rule.prefix, 'Email:');
});

test('identity learning: explicit page mappings select the chosen user ID namespace', () => {
  const { node, body, document, location } = pageFixture();
  const descriptor = identity.describeIdentityField(node, 'userId', document);
  body.innerText = '个人资料\n用户 ID: tenant-77';
  const source = {
    pagePath: location.pathname,
    pageFields: { userId: descriptor.selector },
    pageFieldRules: { userId: descriptor.rule },
  };
  const result = identity.readVisibleAccountIdentity(document, location, source, {
    collectSource: true,
  });
  assert.equal(result.userId, '194516');
  assert.equal(result.identitySource.pageFields.userId, descriptor.selector);
  assert.deepEqual(result.identitySource.pageFieldRules.userId, descriptor.rule);
});

test('identity learning: missing fields, changed labels and duplicate matches never use a stale body ID', () => {
  const { node, document, location, main, element } = pageFixture();
  const source = {
    pagePath: location.pathname,
    pageFields: { userId: 'span[data-testid="current-user-id"]' },
    pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
  };
  node.innerText = node.textContent = '订单: 194516';
  assert.equal(identity.readVisibleAccountIdentity(document, location, source), null);
  node.innerText = node.textContent = 'ID: 194516';
  const duplicate = element('span', { 'data-testid': 'current-user-id' }, 'ID: 194516');
  duplicate.parentElement = main;
  main.children.push(duplicate);
  assert.match(
    identity.readVisibleAccountIdentity(document, location, source).identityConflict,
    /多个可见元素/,
  );
});

test('identity learning: editable credentials, hidden controls and masked email are unreadable', () => {
  const fixture = pageFixture({
    tag: 'input',
    text: '',
    attributes: { id: 'login', value: 'alice' },
  });
  assert.equal(identity.describeIdentityField(fixture.node, 'username', fixture.document), null);
  fixture.node.readOnly = true;
  assert.equal(
    identity.describeIdentityField(fixture.node, 'username', fixture.document).value,
    'alice',
  );
  fixture.node.type = 'hidden';
  assert.equal(identity.describeIdentityField(fixture.node, 'username', fixture.document), null);
  fixture.node.type = 'text';
  fixture.node.value = 'a***@example.test';
  assert.equal(identity.describeIdentityField(fixture.node, 'email', fixture.document), null);
});

test("identity learning: selecting another user's list row never creates an identity field", () => {
  const { node, document } = pageFixture();
  node.inUserList = true;
  assert.equal(identity.describeIdentityField(node, 'userId', document), null);
});

test('identity learning: a pick is blocked from both site actions and action recording', (t) => {
  const fixture = learnerFixture();
  fixture.learner.start();
  t.after(() => fixture.learner.stop());
  let siteClicks = 0;
  let recordedClicks = 0;
  fixture.document.addEventListener('click', () => {
    recordedClicks++;
  });
  fixture.document.addEventListener('click', () => {
    siteClicks++;
  });
  fixture.learner.pick('userId');
  const pointer = fixture.emit('pointerdown');
  const click = fixture.emit('click');
  assert.equal(pointer.prevented, true);
  assert.equal(click.prevented, true);
  assert.equal(siteClicks, 0);
  assert.equal(recordedClicks, 0);
  assert.deepEqual(fixture.learner.source.pageFieldRules.userId, { kind: 'text', prefix: 'ID: ' });
  assert.doesNotMatch(JSON.stringify(fixture.learner.source), /194516/);
  const observed = fixture.learner.readVisible();
  assert.deepEqual(observed.selectedFields, ['userId']);
  assert.equal(observed.userId, '194516');
});

test('identity learning: selecting a nickname cannot establish a unique login name', (t) => {
  const fixture = learnerFixture({ page: { text: 'Alice', attributes: { id: 'nickname' } } });
  fixture.learner.start();
  t.after(() => fixture.learner.stop());
  fixture.learner.pick('username');
  fixture.emit('click');
  assert.equal(fixture.learner.source.pageFields, undefined);
  assert.match(fixture.learner.status, /显示昵称/);
  fixture.emit('keydown', fixture.node, { key: 'Escape' });
  assert.equal(fixture.learner.picking, null);
});

test('identity learning: API source acquisition rereads the current session twice before reporting', async () => {
  let reads = 0;
  const fixture = learnerFixture({
    site: { loginUrl: 'https://site.test/login', username: 'alice' },
    getProgress: () => ({ signedIn: true, loginAt: 1 }),
    requestIdentity: async (site, token, options) => {
      reads++;
      assert.equal(token, undefined);
      assert.equal(options.serverOnly, true);
      return {
        userId: 'current-member',
        username: 'alice',
        source: 'api',
        identitySource: {
          endpoint: '/backend/whoami',
          responseFields: { userId: 'result.user.uid' },
        },
      };
    },
  });
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.equal(reads, 2);
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].stable, true);
  assert.equal(fixture.sent[0].identitySource.responseFields.userId, 'result.user.uid');
  assert.equal(fixture.learner.source.endpoint, '/backend/whoami');
  fixture.body.innerText = '个人资料';
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试通过：从站点接口读到 用户 ID「current-member」/);
  assert.match(fixture.learner.status, /登录名「alice」/);
  assert.equal(reads, 4);
  assert.equal(fixture.sent.length, 2);
  assert.equal(fixture.sent[0].profilePageTested, undefined);
  assert.equal(fixture.sent[1].profilePageTested, true);
  assert.equal(fixture.sent[1].path, '/member/preferences');
});

test('identity learning: a tested profile saves both matching API and visible field locations', async () => {
  const fixture = learnerFixture({
    requestIdentity: async () => ({
      source: 'api',
      userId: '194516',
      identitySource: { endpoint: '/api/current', responseFields: { userId: 'user.id' } },
    }),
  });
  fixture.main.innerText = 'CURRENT USER\nID: 194516';
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  const [tested] = fixture.sent;
  assert.equal(tested.identity.source, 'api');
  assert.equal(tested.identitySource.endpoint, '/api/current');
  assert.equal(tested.identitySource.pageFields.userId, 'span[data-testid="current-user-id"]');
  assert.equal(tested.identitySource.pagePath, fixture.location.pathname);
});

test('identity learning: the profile supplies a missing ID without adopting an unrelated API name', async () => {
  for (const response of [null, { source: 'api', username: 'member' }]) {
    const fixture = learnerFixture({
      site: {
        loginUrl: 'https://site.test/login',
        username: 'alice@example.test',
        accountIdentityUserId: '194516',
        identitySource: { endpoint: '/api/current' },
      },
      requestIdentity: async () => response,
    });
    fixture.learner.active = true;
    await fixture.learner.testRecognition();
    assert.equal(fixture.sent.length, 1);
    assert.equal(fixture.sent[0].identity.source, 'visible');
    assert.equal(fixture.sent[0].identity.userId, '194516');
    assert.equal(fixture.sent[0].identity.username, undefined);
    assert.match(fixture.learner.status, /接口未提供完整身份.*个人资料页/);
  }
});

test('identity learning: a rejected or conflicting API never authorizes a visible profile', async () => {
  for (const response of [{ sessionRejected: true }, { userId: 'other' }]) {
    const fixture = learnerFixture({
      site: { loginUrl: 'https://site.test/login', identitySource: { endpoint: '/api/current' } },
      requestIdentity: async () => ({ source: 'api', ...response }),
    });
    fixture.learner.active = true;
    await fixture.learner.testRecognition();
    assert.match(fixture.learner.status, /测试失败.*拒绝|测试失败.*不同/);
    assert.equal(fixture.learner.readVisible(), null);
    assert.deepEqual(fixture.sent, []);
  }
});

test('identity learning: changing API identity or source across samples cannot be reported', async () => {
  for (const changed of ['id', 'source']) {
    let reads = 0;
    const fixture = learnerFixture({
      getProgress: () => ({ signedIn: true, loginAt: 1 }),
      requestIdentity: async () => ({
        userId: ++reads === 2 && changed === 'id' ? 'another-member' : 'current-member',
        source: 'api',
        identitySource: {
          endpoint: reads === 2 && changed === 'source' ? '/api/user/info' : '/api/user/self',
          responseFields: { userId: 'data.id' },
        },
      }),
    });
    fixture.learner.active = true;
    await fixture.learner.probe();
    assert.equal(fixture.sent.length, 0, changed);
  }
});

test('identity learning: navigation during an API read discards its source and account values', async () => {
  let resume;
  let reads = 0;
  const fixture = learnerFixture({
    getProgress: () => ({ signedIn: true }),
    requestIdentity: async () => {
      if (++reads === 1)
        await new Promise((resolve) => {
          resume = resolve;
        });
      return {
        userId: 'current-member',
        source: 'api',
        identitySource: { endpoint: '/api/user/self', responseFields: { userId: 'data.id' } },
      };
    },
  });
  fixture.learner.active = true;
  const pending = fixture.learner.probe();
  fixture.location.pathname = '/other';
  resume();
  await pending;
  assert.equal(fixture.sent.length, 0);
});

test('identity learning: API probes use the shared identity reader without a recorded login event', async () => {
  let reads = 0;
  const fixture = learnerFixture({
    requestIdentity: async () => {
      reads++;
      return {
        userId: 'current-member',
        username: 'study104',
        source: 'api',
        identitySource: {
          endpoint: '/api/user/self',
          responseFields: { userId: 'data.id', username: 'data.username' },
        },
      };
    },
  });
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.equal(reads, 2);
  assert.equal(fixture.sent.length, 1);
  assert.match(fixture.learner.status, /已识别 用户 ID「current-member」/);
  assert.match(fixture.learner.status, /登录名「study104」/);
});

test('identity learning: missing API fields opens the account profile page for the current account', async () => {
  const page = pageFixture();
  page.location.pathname = '/member/home';
  page.location.href = 'https://site.test/member/home';
  const navigations = [];
  const learner = new IdentitySourceLearner({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/login',
      identitySource: { pagePath: '/member/profile' },
    },
    document: page.document,
    location: page.location,
    window: {},
    readLoginState: () => ({ status: 'authenticated' }),
    navigate: (url, field) => navigations.push({ url, field }),
    getProgress: () => ({ signedIn: true, loginAt: 1 }),
    requestIdentity: async () => null,
    send: async () => ({ ok: true }),
  });
  learner.active = true;
  await learner.probe();
  assert.deepEqual(navigations, [{ url: 'https://site.test/member/profile', field: null }]);
  assert.match(learner.status, /正在进入对应账号的个人资料页/);
});

test('identity learning: a field choice on another page opens the profile page and carries the choice', () => {
  const page = pageFixture();
  page.location.pathname = '/member/home';
  page.location.href = 'https://site.test/member/home';
  const navigations = [];
  const learner = new IdentitySourceLearner({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/login',
      identitySource: { pagePath: '/member/profile' },
    },
    document: page.document,
    location: page.location,
    window: {},
    readLoginState: () => ({ status: 'authenticated' }),
    navigate: (url, field) => navigations.push({ url, field }),
    requestIdentity: async () => null,
    send: async () => ({ ok: true }),
  });
  learner.active = true;
  learner.pick('userId');
  assert.equal(learner.picking, null);
  assert.deepEqual(navigations, [{ url: 'https://site.test/member/profile', field: 'userId' }]);
  assert.match(learner.status, /正在进入对应账号的个人资料页/);
});

test('identity learning: the profile page stores the selected field with that page path', (t) => {
  const page = pageFixture();
  page.location.pathname = '/member/profile';
  page.location.href = 'https://site.test/member/profile';
  const learner = new IdentitySourceLearner({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/login',
      identitySource: { pagePath: '/member/profile' },
    },
    document: page.document,
    location: page.location,
    window: {},
    readLoginState: () => ({ status: 'authenticated' }),
    readSessionStatus: async () => ({ sessionRejected: false }),
    navigate: () => assert.fail('must not navigate away from the profile page'),
    requestIdentity: async () => null,
    send: async () => ({ ok: true }),
  });
  learner.start();
  t.after(() => learner.stop());
  learner.pick('userId');
  assert.equal(learner.picking, 'userId');
  page.emit('click');
  assert.equal(learner.picking, null);
  assert.equal(learner.source.pagePath, '/member/profile');
  assert.deepEqual([...learner.selectedFields], ['userId']);
  assert.deepEqual(learner.readVisible().selectedFields, ['userId']);
});

test('identity learning: a saved page identity keeps the trigger from replacing its status', async () => {
  const page = pageFixture();
  page.location.pathname = '/member/profile';
  page.location.href = 'https://site.test/member/profile';
  const navigations = [];
  const learner = new IdentitySourceLearner({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/login',
      identitySource: { pagePath: '/member/profile' },
    },
    document: page.document,
    location: page.location,
    window: {},
    readLoginState: () => ({ status: 'authenticated' }),
    navigate: (url, field) => navigations.push({ url, field }),
    getProgress: () => ({ signedIn: true, loginAt: 1 }),
    requestIdentity: async () => null,
    send: async () => ({ ok: true }),
  });
  learner.active = true;
  await learner.report({
    path: '/member/profile',
    identity: { userId: '194516', source: 'visible' },
    identitySource: {
      pagePath: '/member/profile',
      pageFields: { userId: 'span[data-testid="current-user-id"]' },
    },
  });
  await learner.probe();
  assert.deepEqual(navigations, []);
  assert.doesNotMatch(learner.status, /身份接口未返回可核对字段/);
  assert.match(learner.status, /已识别 用户 ID「194516」/);
  assert.match(learner.status, /读取位置：\/member\/profile → 用户 ID字段/);
});

test('identity learning: a visible password field does not block profile identity selection', (t) => {
  const fixture = learnerFixture();
  fixture.document.querySelectorAll = (selector) =>
    selector === 'input[type="password"]' ? [fixture.element('input', { type: 'password' })] : [];
  fixture.learner.start();
  t.after(() => fixture.learner.stop());
  fixture.learner.pick('userId');
  assert.equal(fixture.learner.picking, 'userId');
  assert.match(fixture.learner.status, /点击页面中自己的用户 ID/);
});

test('identity learning: Traditional Chinese profile navigation and visible labels map to the account page', () => {
  const link = {
    nodeType: 1,
    tagName: 'A',
    hidden: false,
    innerText: '個人資料',
    textContent: '個人資料',
    parentElement: null,
    getAttribute: (name) => (name === 'href' ? '/profile' : ''),
    hasAttribute: () => false,
    closest: () => null,
  };
  const document = {
    querySelectorAll: (selector) => (selector === 'a[href]' ? [link] : []),
  };
  const location = {
    origin: 'https://free.hiyo.top',
    pathname: '/dashboard',
    hash: '',
    href: 'https://free.hiyo.top/dashboard',
  };
  assert.equal(
    identity.resolveIdentityPage({ loginUrl: 'https://free.hiyo.top/login' }, document, location),
    'https://free.hiyo.top/profile',
  );
  const profileDocument = {
    body: { innerText: '個人設定\n用戶名 study104\n郵箱 330627052@qq.com' },
    querySelectorAll: () => [],
  };
  const profile = identity.readVisibleAccountIdentity(profileDocument, {
    ...location,
    pathname: '/profile',
    href: 'https://free.hiyo.top/profile',
  });
  assert.equal(profile.username, 'study104');
  assert.equal(profile.email, '330627052@qq.com');
});

test('identity learning: the summary names every recognized field, value and read location', () => {
  const summary = identitySourceSummary(
    {
      userId: '194516',
      username: 'study104',
      email: '330627052@qq.com',
      source: 'visible',
    },
    {
      pagePath: '/profile',
      pageFields: { userId: '#user-id', username: '#user-name' },
    },
  );
  assert.match(summary, /用户 ID「194516」/);
  assert.match(summary, /登录名「study104」/);
  assert.match(summary, /邮箱「330627052@qq\.com」/);
  assert.match(summary, /读取位置：\/profile → 用户 ID、登录名字段/);
});

test('identity learning: action labels such as 更新资料 are not treated as the login name', () => {
  const location = {
    origin: 'https://site.test',
    pathname: '/profile',
    hash: '',
    href: 'https://site.test/profile',
  };
  const actionOnly = identity.readVisibleAccountIdentity(
    {
      body: { innerText: '個人資料\n更新资料' },
      querySelectorAll: () => [],
    },
    location,
  );
  assert.notEqual(actionOnly?.username, '更新资料');
  const profile = identity.readVisibleAccountIdentity(
    {
      body: { innerText: '個人資料\n用戶名 study104\n更新资料' },
      querySelectorAll: () => [],
    },
    location,
  );
  assert.equal(profile.username, 'study104');
});

test('identity learning: a selected field can be retested and cleared on the profile page', async (t) => {
  const page = pageFixture();
  page.location.pathname = '/member/profile';
  page.location.href = 'https://site.test/member/profile';
  let cleared = 0;
  const learner = new IdentitySourceLearner({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/login',
      identitySource: { pagePath: '/member/profile' },
    },
    document: page.document,
    location: page.location,
    window: {},
    readLoginState: () => ({ status: 'authenticated' }),
    readSessionStatus: async () => ({ sessionRejected: false }),
    clearIdentity: async () => {
      cleared += 1;
      return { ok: true };
    },
    requestIdentity: async () => null,
    send: async () => ({ ok: true }),
  });
  learner.start();
  t.after(() => learner.stop());
  learner.pick('userId');
  page.emit('click');
  await new Promise(setImmediate);
  assert.match(learner.status, /测试通过：从个人资料页读到 用户 ID「194516」/);
  assert.match(learner.status, /下次执行仍按此位置读取/);
  learner.source.pageFields.userId = 'span[data-testid="missing-field"]';
  await learner.testRecognition();
  assert.match(learner.status, /测试失败：用户 ID未读到/);
  learner.clearRecognition();
  assert.equal(cleared, 1);
  assert.equal(learner.source.pageFields, undefined);
  assert.match(learner.status, /已清除当前页面的身份识别结果/);
  assert.equal(learner.readVisible(), null);
  await learner.probe(true);
  assert.match(learner.status, /已清除当前页面的身份识别结果/);
  learner.pick('userId');
  page.emit('click');
  assert.equal(learner.readVisible().userId, '194516');
});

test('identity learning: restoring the same session identity needs no recorded login action', async (t) => {
  const statuses = [];
  const fixture = learnerFixture({
    learnedIdentity: {
      identity: { userId: '194516', username: 'study104', source: 'visible' },
      sourceDescriptor: {
        pagePath: '/member/preferences',
        pageFields: { userId: 'span[data-testid="current-user-id"]' },
        pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
      },
    },
    requestIdentity: async () => null,
    onStatus: (text, picking, recognized) => statuses.push({ text, picking, recognized }),
  });
  fixture.learner.start();
  t.after(() => fixture.learner.stop());
  await fixture.learner.probe();
  assert.match(fixture.learner.status, /登录名「study104」/);
  assert.doesNotMatch(fixture.learner.status, /接口未返回/);
  assert.equal(fixture.learner.source.pageFields.userId, 'span[data-testid="current-user-id"]');
  fixture.learner.pick('userId');
  assert.match(statuses.at(-1).text, /点击页面中自己的用户 ID/);
  assert.match(statuses.at(-1).recognized, /登录名「study104」/);
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试通过/);
  assert.match(statuses.at(-1).recognized, /用户 ID「194516」/);
  fixture.learner.clearRecognition();
  assert.equal(fixture.learner.hasConfirmedIdentity(), false);
  assert.equal(statuses.at(-1).recognized, '');
});

test('identity learning: a new login does not restore the previous login identity', () => {
  const fixture = learnerFixture({
    getProgress: () => ({ loginAt: 2000 }),
    learnedIdentity: {
      loginAt: 1000,
      identity: { userId: 'old-member', source: 'visible' },
      sourceDescriptor: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
    },
  });
  assert.equal(fixture.learner.hasConfirmedIdentity(), false);
  assert.equal(fixture.learner.identity, null);
  assert.equal(fixture.learner.source.pageFields, undefined);
});

test('identity learning: login routes do not trigger automatic profile navigation', async () => {
  let reads = 0;
  const fixture = learnerFixture({
    readLoginState: () => ({ status: 'pending', reason: 'login_form_visible' }),
    requestIdentity: async () => {
      reads += 1;
      return null;
    },
    navigate: () => assert.fail('must not navigate away from the login route'),
  });
  fixture.location.pathname = '/login';
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.equal(reads, 0);
});

for (const path of ['/', '/account', '/member', '/sign-in']) {
  for (const [status, reason] of [
    ['pending', 'login_form_visible'],
    ['pending', 'login_entry_visible'],
    ['pending', 'oauth_pending'],
    ['failed', 'login_rejected'],
    ['blocked', 'second_factor_pending'],
    ['blocked', 'challenge_pending'],
  ]) {
    test(`identity learning: ${reason} on ${path} waits for login before reading or navigating`, async () => {
      let reads = 0;
      const navigations = [];
      const fixture = learnerFixture({
        site: {
          id: 'site-a',
          loginUrl: `https://site.test${path}`,
          identitySource: { pagePath: '/member/profile' },
        },
        readLoginState: () => ({ status, reason }),
        requestIdentity: async () => {
          reads += 1;
          return null;
        },
        navigate: (url) => navigations.push(url),
      });
      fixture.location.pathname = path;
      fixture.location.href = `https://site.test${path}`;
      fixture.learner.active = true;
      await fixture.learner.probe();
      fixture.learner.pick('userId');
      assert.equal(reads, 0);
      assert.deepEqual(navigations, []);
      assert.equal(fixture.learner.readVisible(), null);
      assert.equal(fixture.learner.picking, null);
      assert.match(fixture.learner.status, /先完成登录/);
      assert.deepEqual(fixture.sent, []);
    });
  }
}

test('identity learning: an unknown login state cannot open the profile after an empty response', async () => {
  const navigations = [];
  const fixture = learnerFixture({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/',
      identitySource: { pagePath: '/member/profile' },
    },
    readLoginState: () => ({ status: 'pending', reason: 'success_evidence_missing' }),
    requestIdentity: async () => null,
    navigate: (url) => navigations.push(url),
  });
  fixture.location.pathname = '/';
  fixture.location.href = 'https://site.test/';
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.deepEqual(navigations, []);
  assert.match(fixture.learner.status, /尚未确认登录成功/);
});

test('identity learning: two matching current-user readings can confirm an otherwise unknown page', async () => {
  let reads = 0;
  const fixture = learnerFixture({
    readLoginState: () => ({ status: 'pending', reason: 'account_shell_unverified' }),
    requestIdentity: async () => {
      reads += 1;
      return {
        source: 'api',
        userId: 'current-member',
        identitySource: { endpoint: '/api/user/self', responseFields: { userId: 'data.id' } },
      };
    },
  });
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.equal(reads, 2);
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].stable, true);
  assert.equal(fixture.sent[0].identity.userId, 'current-member');
});

test('identity learning: login expiry during an identity response cannot open the profile', async () => {
  let loginState = { status: 'authenticated', reason: 'logout_control' };
  const navigations = [];
  const fixture = learnerFixture({
    site: {
      id: 'site-a',
      loginUrl: 'https://site.test/',
      identitySource: { pagePath: '/member/profile' },
    },
    readLoginState: () => loginState,
    requestIdentity: async () => {
      loginState = { status: 'pending', reason: 'login_form_visible' };
      return null;
    },
    navigate: (url) => navigations.push(url),
  });
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.deepEqual(navigations, []);
  assert.deepEqual(fixture.sent, []);
  assert.match(fixture.learner.status, /尚未确认登录成功/);
});

test('identity learning: a login form hides a restored identity before the first status update', (context) => {
  const statuses = [];
  const fixture = learnerFixture({
    readLoginState: () => ({ status: 'pending', reason: 'login_form_visible' }),
    learnedIdentity: {
      identity: { userId: 'old-member', source: 'visible' },
      sourceDescriptor: { pagePath: '/member/preferences', pageFields: { userId: '#user-id' } },
    },
    onStatus: (text, picking, recognized) => statuses.push({ text, recognized }),
  });
  fixture.learner.start();
  context.after(() => fixture.learner.stop());
  assert.doesNotMatch(JSON.stringify(statuses), /old-member|已识别/);
  assert.match(statuses.at(-1).text, /先完成登录/);
  assert.equal(fixture.learner.hasConfirmedIdentity(), false);
});

test('identity learning: the login button works if the session expires while picking', (context) => {
  let state = { status: 'authenticated' };
  const statuses = [];
  const fixture = learnerFixture({
    readLoginState: () => state,
    learnedIdentity: {
      identity: { userId: 'old-member', source: 'visible' },
      sourceDescriptor: { pagePath: '/member/preferences', pageFields: { userId: '#user-id' } },
    },
    onStatus: (text, picking, recognized) => statuses.push({ text, picking, recognized }),
  });
  fixture.learner.start();
  context.after(() => fixture.learner.stop());
  fixture.learner.pick('userId');
  assert.equal(fixture.learner.picking, 'userId');
  state = { status: 'pending', reason: 'login_form_visible' };
  const loginButton = fixture.element('button', { type: 'submit' }, '登录');
  assert.equal(fixture.emit('pointerdown', loginButton).prevented, undefined);
  assert.equal(fixture.emit('click', loginButton).stopped, undefined);
  assert.equal(statuses.at(-1).picking, null);
  assert.equal(statuses.at(-1).recognized, '');
  assert.match(statuses.at(-1).text, /先完成登录/);
  assert.equal(fixture.learner.hasConfirmedIdentity(), false);
});

test('identity learning: a new login on the same page invalidates the previous empty response', async () => {
  let loginAt = 1000;
  const navigations = [];
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/',
      identitySource: { pagePath: '/member/profile' },
    },
    getProgress: () => ({ loginAt }),
    requestIdentity: async () => null,
    navigate: (url) => navigations.push(url),
  });
  fixture.learner.active = true;
  const pending = fixture.learner.probe();
  loginAt = 2000;
  await pending;
  assert.deepEqual(navigations, []);
  assert.doesNotMatch(fixture.learner.status, /正在进入/);
  await fixture.learner.probe();
  assert.deepEqual(navigations, ['https://site.test/member/profile']);
});

test('identity learning: a second login on the same page clears the old displayed identity', async () => {
  let loginAt = 1000;
  const statuses = [];
  const fixture = learnerFixture({
    getProgress: () => ({ loginAt }),
    onStatus: (text, picking, recognized) => statuses.push({ text, recognized }),
  });
  fixture.learner.active = true;
  await fixture.learner.reportVisible({
    path: '/member/preferences',
    identity: { userId: 'old-member', source: 'visible' },
    identitySource: { pagePath: '/member/preferences', pageFields: { userId: '#user-id' } },
  });
  assert.match(statuses.at(-1).recognized, /old-member/);
  loginAt = 2000;
  fixture.learner.readVisible();
  assert.equal(statuses.at(-1).recognized, '');
  assert.equal(fixture.learner.hasConfirmedIdentity(), false);
});

test('identity learning: a challenge between samples ends the read even if the page resumes', async () => {
  let state = { status: 'authenticated' };
  let reads = 0;
  const fixture = learnerFixture({
    readLoginState: () => state,
    requestIdentity: async () => ({
      source: 'api',
      userId: ++reads === 1 ? 'previous-member' : 'current-member',
      identitySource: { endpoint: '/api/user/self', responseFields: { userId: 'data.id' } },
    }),
    wait: async () => {
      if (reads > 1) return;
      state = { status: 'blocked', reason: 'challenge_pending' };
      assert.equal(fixture.learner.readVisible(), null);
      state = { status: 'authenticated' };
    },
  });
  fixture.learner.active = true;
  await fixture.learner.probe();
  assert.equal(reads, 1);
  assert.deepEqual(fixture.sent, []);
  await fixture.learner.probe();
  assert.equal(reads, 3);
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].identity.userId, 'current-member');
  assert.equal(fixture.sent[0].stable, true);
});

test('identity learning: a blocked login discards the result of a manual retest', async () => {
  let state = { status: 'authenticated' };
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/',
      identitySource: { endpoint: '/api/user/self' },
    },
    readLoginState: () => state,
    requestIdentity: async () => {
      state = { status: 'blocked', reason: 'second_factor_pending' };
      return { source: 'api', userId: 'old-member' };
    },
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.equal(fixture.learner.identity, null);
  assert.match(fixture.learner.status, /先完成登录/);
  assert.doesNotMatch(fixture.learner.status, /测试通过|old-member/);
});

test('identity learning: returning to login while saving cannot restore the old account label', async () => {
  let state = { status: 'authenticated' };
  const fixture = learnerFixture({
    readLoginState: () => state,
    send: async () => {
      state = { status: 'failed', reason: 'login_rejected' };
      return { ok: true };
    },
  });
  fixture.learner.active = true;
  const result = await fixture.learner.reportVisible({
    path: '/member/preferences',
    identity: { userId: 'old-member', source: 'visible' },
    identitySource: { pagePath: '/member/preferences', pageFields: { userId: '#user-id' } },
  });
  assert.equal(result.ignored, true);
  assert.equal(fixture.learner.identity, null);
  assert.match(fixture.learner.status, /先完成登录/);
});

test('identity learning: retesting a saved profile reads its current user card without API discovery', async () => {
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      accountIdentityUserId: '194516',
      identitySource: { pagePath: '/member/preferences' },
    },
    requestIdentity: () => assert.fail('The saved profile does not need an API request'),
    readProfileScreenshot: () =>
      assert.fail('The current user card already identifies the account'),
  });
  fixture.body.innerText = '个人设置';
  fixture.main.innerText = 'CURRENT USER\nID: 194516';
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.equal(fixture.sent.length, 1);
  const [observation] = fixture.sent;
  assert.equal(observation.profilePageTested, true);
  assert.equal(observation.identity.source, 'visible');
  assert.equal(observation.identity.userId, '194516');
  assert.equal(observation.identitySource.pagePath, '/member/preferences');
  assert.equal(observation.identitySource.pageFields.userId, 'span[data-testid="current-user-id"]');
});

test('identity learning: a rejected login between profile samples invalidates the old account card', async () => {
  let sessionRejected = false;
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      accountIdentityUserId: '194516',
      identitySource: { pagePath: '/member/preferences' },
    },
    learnedIdentity: {
      identity: { userId: '194516', source: 'visible' },
      sourceDescriptor: { pagePath: '/member/preferences' },
    },
    requestIdentity: () => assert.fail('The saved profile does not need an API request'),
    readSessionStatus: async () => ({ sessionRejected }),
    readProfileScreenshot: () => assert.fail('A screenshot cannot override a rejected login'),
    wait: async () => {
      sessionRejected = true;
    },
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.deepEqual(fixture.sent, []);
  assert.equal(fixture.learner.identity, null);
  assert.match(fixture.learner.status, /测试失败.*拒绝/);
});

test('identity learning: rejected login blocks automatic navigation and reporting of selected fields', async () => {
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      identitySource: { pagePath: '/member/profile' },
    },
    requestIdentity: async () => ({ source: 'api', sessionRejected: true }),
    readSessionStatus: async () => ({ sessionRejected: true }),
    navigate: () => assert.fail('The website has rejected the current login'),
  });
  fixture.learner.active = true;
  await fixture.learner.probe();
  const result = await fixture.learner.reportVisible({
    identity: { userId: '194516', source: 'visible', selectedFields: ['userId'] },
    path: fixture.location.pathname,
  });
  assert.equal(result.ignored, true);
  assert.deepEqual(fixture.sent, []);
  assert.match(fixture.learner.status, /拒绝|先完成登录/);
});

test('identity learning: login expiry during screenshot recognition prevents saving the old account', async () => {
  let sessionRejected = false;
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      accountIdentityEmail: 'alice@example.test',
      identitySource: { pagePath: '/member/preferences' },
    },
    readSessionStatus: async () => ({ sessionRejected }),
    readProfileScreenshot: async () => {
      sessionRejected = true;
      return {
        ok: true,
        identity: { source: 'visible', email: 'alice@example.test', evidence: 'screenshot' },
      };
    },
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.deepEqual(fixture.sent, []);
  assert.match(fixture.learner.status, /测试失败.*拒绝/);
});

for (const [change, currentText, screenshotFields] of [
  ['a different page ID', '用户 ID: 770', {}],
  ['a different page email', '邮箱: bob@example.test', {}],
  ['a conflicting screenshot ID', '用户 ID: 194516', { userId: '771' }],
]) {
  test(`identity learning: ${change} during screenshot recognition prevents saving`, async () => {
    const email = 'alice@example.test';
    const fixture = learnerFixture({
      site: {
        loginUrl: 'https://site.test/login',
        accountIdentityEmail: email,
        identitySource: { pagePath: '/member/preferences' },
      },
      requestIdentity: () => assert.fail('A screenshot must not trigger a website request'),
      readProfileScreenshot: async () => {
        fixture.body.innerText = `个人资料\n${currentText}`;
        return {
          ok: true,
          identity: { source: 'visible', evidence: 'screenshot', email, ...screenshotFields },
        };
      },
    });
    fixture.learner.active = true;
    await fixture.learner.testRecognition();
    assert.deepEqual(fixture.sent, []);
    assert.equal(fixture.learner.identity, null);
    assert.match(fixture.learner.status, /测试失败.*截图.*不一致/);
  });
}

test('identity learning: a manual test uses visible fields and can replace a saved profile page', async () => {
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      identitySource: {
        pagePath: '/member/preferences',
        pageFields: { userId: 'span[data-testid="current-user-id"]' },
        pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
      },
    },
  });
  const hidden = fixture.element('span', { 'data-testid': 'current-user-id' }, 'ID: wrong-member');
  hidden.hidden = true;
  hidden.parentElement = fixture.main;
  fixture.main.children.push(hidden);
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试通过.*用户 ID「194516」/);
  fixture.node.innerText = fixture.node.textContent = 'ID: next-member';
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试通过.*用户 ID「next-member」/);
  assert.equal(fixture.learner.identity.userId, 'next-member');
  fixture.location.pathname = '/another-page';
  fixture.body.innerText = '个人资料\n用户 ID: 9917';
  fixture.main.children = [];
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试通过.*用户 ID「9917」.*\/another-page/);
  assert.deepEqual(fixture.sent.at(-1).identitySource, { pagePath: '/another-page' });
  assert.equal(fixture.sent.at(-1).profilePageTested, true);
  assert.equal(fixture.learner.source.pageFields, undefined);
  assert.equal(fixture.learner.source.pageFieldRules, undefined);
  assert.equal(fixture.learner.profileDestination(), null);
});

test('identity learning: an API-only test saves the current hash route without the old page fields', async () => {
  const navigations = [];
  const reads = [];
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      identitySource: {
        pagePath: '/old-profile',
        pageFields: { userId: '#old-id' },
        pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
      },
    },
    navigate: (url) => navigations.push(url),
    requestIdentity: async (site, token, options) => {
      reads.push({ source: site.identitySource, options });
      return {
        source: 'api',
        userId: 'current-account',
        identitySource: { endpoint: '/api/current-user', responseFields: { userId: 'user.id' } },
      };
    },
  });
  fixture.location.hash = '#/my-account';
  fixture.body.innerText = '个人设置';
  fixture.main.children = [];
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.equal(reads.length, 2);
  assert.ok(
    reads.every(
      ({ source, options }) => options.discover && !source.pageFields && !source.pagePath,
    ),
  );
  assert.equal(fixture.sent.length, 1);
  const [observation] = fixture.sent;
  assert.equal(observation.profilePageTested, true);
  assert.equal(observation.stable, true);
  assert.equal(observation.identity.userId, 'current-account');
  assert.equal(observation.path, '/member/preferences#/my-account');
  assert.deepEqual(observation.identitySource, {
    endpoint: '/api/current-user',
    responseFields: { userId: 'user.id' },
    pagePath: observation.path,
  });
  assert.equal(fixture.learner.source.pagePath, observation.path);
  assert.equal(fixture.learner.source.pageFields, undefined);
  assert.deepEqual(navigations, []);
  const restored = learnerFixture({
    site: fixture.learner.site,
    learnedIdentity: fixture.learner.learnedIdentity,
  });
  assert.equal(restored.learner.source.pagePath, observation.path);
  assert.equal(restored.learner.source.pageFields, undefined);
});

test('identity learning: selecting a field previews the value without an explicit page test', async (context) => {
  const fixture = learnerFixture();
  fixture.learner.start();
  context.after(() => fixture.learner.stop());
  fixture.learner.pick('userId');
  fixture.emit('click');
  await new Promise(setImmediate);
  assert.match(fixture.learner.status, /测试通过/);
  assert.deepEqual(fixture.sent, []);
  await fixture.learner.testRecognition();
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].profilePageTested, true);
  assert.deepEqual(fixture.sent[0].selectedFields, ['userId']);
  assert.equal(
    fixture.sent[0].identitySource.pageFields.userId,
    'span[data-testid="current-user-id"]',
  );
});

test('identity learning: an empty automatic read cannot redirect an explicit page test', async () => {
  let finishProbe;
  const navigations = [];
  const fixture = learnerFixture({
    site: { loginUrl: 'https://site.test/login', identitySource: { pagePath: '/old-profile' } },
    navigate: (url) => navigations.push(url),
    requestIdentity: () => {
      if (finishProbe) return null;
      return new Promise((resolve) => {
        finishProbe = resolve;
      });
    },
  });
  fixture.learner.active = true;
  const probe = fixture.learner.probe();
  const test = fixture.learner.testRecognition();
  finishProbe(null);
  await Promise.all([test, probe]);
  assert.deepEqual(navigations, []);
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].profilePageTested, true);
});

test('identity learning: a manual test cannot save the login page or an empty page', async () => {
  const fixture = learnerFixture({
    readLoginState: () => ({ status: 'pending', reason: 'login_form_visible' }),
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /先完成登录/);
  fixture.learner.readLoginState = () => ({ status: 'authenticated' });
  fixture.body.innerText = '空白页';
  fixture.main.children = [];
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试失败.*未读到登录账号/);
  assert.deepEqual(fixture.sent, []);
});

test('identity learning: a tested profile can rely on two matching local screenshot readings', async () => {
  const email = 'alice@example.test';
  const guide = { hidden: false };
  let screenshots = 0;
  const fixture = learnerFixture({
    site: {
      username: email,
      loginUrl: 'https://site.test/login',
      accountIdentityEmail: email,
    },
    requestIdentity: async () => ({ source: 'api', username: 'member' }),
    readProfileScreenshot: async () => {
      screenshots++;
      assert.equal(guide.hidden, true);
      return { ok: true, identity: { source: 'visible', email, evidence: 'screenshot' } };
    },
  });
  fixture.document.querySelector = (selector) =>
    selector === '[data-checkin-learning-guide]' ? guide : null;
  fixture.location.hash = '#/profile';
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.equal(screenshots, 2);
  assert.equal(guide.hidden, false);
  assert.equal(fixture.sent.length, 1);
  assert.equal(fixture.sent[0].identity.email, email);
  assert.equal(fixture.sent[0].identity.userId, undefined);
  assert.deepEqual(fixture.sent[0].identitySource, { pagePath: '/member/preferences#/profile' });
  assert.equal(fixture.sent[0].profilePageTested, true);
  assert.match(fixture.learner.status, /测试通过.*截图/);
});

test('identity learning: an exact API email takes priority over an unrelated profile ID', async () => {
  let reads = 0;
  const email = 'alice@example.test';
  const fixture = learnerFixture({
    site: { username: email, loginUrl: 'https://site.test/login', accountIdentityEmail: email },
    requestIdentity: async () => ({
      source: 'api',
      email,
      ...(reads++ ? { username: 'alice' } : {}),
      identitySource: { endpoint: '/me', responseFields: { email: 'user.email' } },
    }),
    readProfileScreenshot: () => assert.fail('The email already confirms the target'),
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.equal(reads, 2);
  assert.equal(fixture.sent[0].identity.source, 'api');
  assert.equal(fixture.sent[0].identity.email, email);
  assert.equal(fixture.sent[0].identity.userId, undefined);
});

test('identity learning: one selected field is sufficient if a second field disappears', async () => {
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      username: 'alice',
      accountIdentityUserId: '194516',
      identitySource: {
        pagePath: '/member/preferences',
        pageFields: { userId: 'span[data-testid="current-user-id"]', email: '#missing' },
        pageFieldRules: { userId: { kind: 'text', prefix: 'ID: ' } },
      },
    },
    readProfileScreenshot: () => assert.fail('The visible ID already confirms the target'),
  });
  fixture.learner.active = true;
  fixture.learner.selectedFields = new Set(['userId', 'email']);
  await fixture.learner.testRecognition();
  assert.deepEqual(fixture.sent[0].selectedFields, ['userId']);
});

test('identity learning: a different profile cannot be saved or replaced by a screenshot', async () => {
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      username: 'alice',
      accountIdentityUserId: 'other',
    },
    readProfileScreenshot: () => assert.fail('A mismatch cannot be overridden'),
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.deepEqual(fixture.sent, []);
  assert.match(fixture.learner.status, /测试失败.*194516.*other/);
});

test('identity learning: a new page or a different account between test samples prevents saving', async () => {
  for (const change of ['page', 'account']) {
    const fixture = learnerFixture({
      wait: async () => {
        if (change === 'page') fixture.location.hash = '#/checkin';
        else fixture.body.innerText = '个人资料\n用户 ID: 9917';
      },
    });
    fixture.learner.active = true;
    await fixture.learner.testRecognition();
    assert.deepEqual(fixture.sent, []);
    assert.doesNotMatch(fixture.learner.status, /测试通过/);
  }
});

test('identity learning: a rejected page test keeps the old profile address and the real reason', async () => {
  const fixture = learnerFixture({
    site: { loginUrl: 'https://site.test/login', identitySource: { pagePath: '/old-profile' } },
    send: async () => ({ ok: true, ignored: true, reason: '账号与学习目标不符' }),
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.equal(fixture.learner.source.pagePath, '/old-profile');
  assert.equal(fixture.learner.status, '账号与学习目标不符');
});

test('identity learning: finishing a lesson waits for the manual profile test to be saved', async () => {
  const saving = Promise.withResolvers();
  const saved = Promise.withResolvers();
  const fixture = learnerFixture({
    send: async (observation) => {
      saving.resolve(observation);
      return saved.promise;
    },
  });
  fixture.learner.active = true;
  const testing = fixture.learner.testRecognition();
  const observation = await saving.promise;
  let finished = false;
  const finishing = fixture.learner.flush().then(() => {
    finished = true;
  });
  await new Promise(setImmediate);
  assert.equal(finished, false);
  assert.doesNotMatch(fixture.learner.status, /测试通过/);
  saved.resolve({ ok: true });
  await Promise.all([testing, finishing]);
  assert.equal(finished, true);
  assert.equal(fixture.learner.source.pagePath, observation.path);
  assert.match(fixture.learner.status, /测试通过/);
});

test('identity learning: clearing during an API probe keeps its late result from restoring identity', async () => {
  let finishRead;
  const fixture = learnerFixture({
    requestIdentity: () =>
      new Promise((resolve) => {
        finishRead = resolve;
      }),
  });
  fixture.learner.active = true;
  const pending = fixture.learner.probe();
  fixture.learner.clearRecognition();
  finishRead(null);
  await pending;
  assert.equal(fixture.learner.identity, null);
  assert.match(fixture.learner.status, /已清除当前页面的身份识别结果/);
  assert.equal(fixture.sent.length, 0);
});

test('identity learning: a pending API response with field values cannot pass retesting', async () => {
  const fixture = learnerFixture({
    site: {
      loginUrl: 'https://site.test/login',
      identitySource: { endpoint: '/api/user/self' },
    },
    requestIdentity: async () => ({
      source: 'api',
      userId: 'unconfirmed',
      identityPending: '当前登录身份尚未确认',
    }),
  });
  fixture.learner.active = true;
  await fixture.learner.testRecognition();
  assert.match(fixture.learner.status, /测试失败：当前登录身份尚未确认/);
  assert.equal(fixture.learner.identity, null);
});
