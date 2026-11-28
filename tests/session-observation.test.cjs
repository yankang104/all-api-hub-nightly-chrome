const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const observation = import(
  pathToFileURL(path.join(root, 'src/shared/session-observation.js')).href
);
const identities = import(pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href);
const login = import(pathToFileURL(path.join(root, 'src/shared/login-state.js')).href);
const origin = 'https://site.test';
const site = { id: 'a', loginUrl: `${origin}/login` };

function browser(reply = () => ({ data: { id: 123, username: 'alice' } })) {
  const listeners = new Set();
  const requests = [];
  class Xhr extends EventTarget {
    open(method, url) {
      this.url = new URL(url, window.document.baseURI).href;
      this.method = method;
    }
    send(body) {
      this.body = body;
      this.status = 200;
      this.responseURL = this.url;
      this.responseType = this.responseType || '';
      this.responseText = JSON.stringify(reply(this.url));
      this.response =
        this.responseType === 'json' ? JSON.parse(this.responseText) : this.responseText;
      this.dispatchEvent(new Event('loadend'));
    }
    getResponseHeader() {
      return 'application/json';
    }
  }
  const window = {
    location: { origin },
    document: { baseURI: `${origin}/` },
    XMLHttpRequest: Xhr,
    addEventListener(type, callback) {
      assert.equal(type, 'message');
      listeners.add(callback);
    },
    postMessage(data, target) {
      assert.equal(target, origin);
      queueMicrotask(() => {
        for (const callback of listeners) callback({ source: window, origin, data });
      });
    },
    fetch(input, options) {
      const url = new URL(typeof input === 'string' ? input : input.url, window.document.baseURI)
        .href;
      const response = Response.json(reply(url));
      Object.defineProperty(response, 'url', { value: url });
      const operation = Promise.resolve(response);
      requests.push({ input, options, operation, response });
      return operation;
    },
  };
  return { window, requests, listeners };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('session responses: the original fetch Promise, options and response remain usable', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  const fixture = browser();
  const store = installSessionObserver(fixture.window);
  const options = { credentials: 'include', headers: { 'X-Test': 'original' } };
  const operation = fixture.window.fetch('/api/me', options);
  assert.equal(operation, fixture.requests[0].operation);
  assert.equal(fixture.requests[0].options, options);
  const response = await operation;
  assert.deepEqual(await response.json(), { data: { id: 123, username: 'alice' } });
  await tick();
  assert.equal(store.snapshot()[0].endpoint, `${origin}/api/me`);
  assert.equal(store.snapshot()[0].identity, undefined);
  assert.equal(store.snapshot()[0].responseFields, undefined);
  // 主页面先取得资料，较晚启动的隔离脚本仍能读取这次真实返回。
  const client = createSessionEvidenceClient(fixture.window);
  const candidate = await client.read(site);
  assert.equal(candidate.source, 'observed-candidate');
  assert.deepEqual(candidate.identitySource, { endpoint: '/api/me' });
  assert.equal(candidate.userId, undefined);
});

test('session responses: a later fetch network failure invalidates the account and preserves the original rejection', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  for (const endpoint of ['/api/me', '/account/current']) {
    const fixture = browser(() => ({ data: { currentUser: { id: 123, username: 'alice' } } }));
    const originalFetch = fixture.window.fetch;
    const failure = new TypeError('Failed to fetch');
    let reject = false;
    fixture.window.fetch = function (...args) {
      if (!reject) return Reflect.apply(originalFetch, this, args);
      const operation = Promise.reject(failure);
      fixture.requests.push({ operation });
      return operation;
    };
    const store = installSessionObserver(fixture.window);
    await fixture.window.fetch(endpoint);
    await tick();
    assert.equal(store.snapshot()[0].endpoint, `${origin}${endpoint}`);
    assert.equal(store.snapshot()[0].identity, undefined);

    reject = true;
    const operation = fixture.window.fetch(endpoint);
    assert.equal(operation, fixture.requests[1].operation);
    await assert.rejects(operation, (error) => error === failure);
    await tick();
    const [entry] = store.snapshot();
    assert.equal(entry.endpoint, `${origin}${endpoint}`);
    assert.equal(entry.identity, undefined);
    assert.equal(entry.replayable, false);
    const result = await createSessionEvidenceClient(fixture.window).read(site);
    assert.equal(result.source, 'observed-candidate');
    assert.deepEqual(result.identitySource, { endpoint });
    assert.equal(result.userId, undefined);
  }
});

test('session responses: XHR status zero clears the previous account with a readable request-failure reason', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  const fixture = browser();
  const originalSend = fixture.window.XMLHttpRequest.prototype.send;
  let reject = false;
  fixture.window.XMLHttpRequest.prototype.send = function (...args) {
    if (!reject) return Reflect.apply(originalSend, this, args);
    this.status = 0;
    this.responseURL = '';
    this.dispatchEvent(new Event('loadend'));
  };
  const store = installSessionObserver(fixture.window);
  const xhr = new fixture.window.XMLHttpRequest();
  xhr.open('GET', '/account/current');
  xhr.send();
  assert.equal(store.snapshot()[0].endpoint, `${origin}/account/current`);
  assert.equal(store.snapshot()[0].identity, undefined);
  reject = true;
  const failed = new fixture.window.XMLHttpRequest();
  failed.open('GET', '/account/current');
  failed.send();
  assert.equal(failed.status, 0);
  assert.equal(store.snapshot()[0].identity, undefined);
  const result = await createSessionEvidenceClient(fixture.window).read(site);
  assert.equal(result.source, 'observed-candidate');
  assert.deepEqual(result.identitySource, { endpoint: '/account/current' });
  assert.equal(result.userId, undefined);
});

test('session responses: XHR text and JSON responses remain intact and produce the same account fields', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  for (const responseType of ['', 'json']) {
    const fixture = browser();
    installSessionObserver(fixture.window);
    const xhr = new fixture.window.XMLHttpRequest();
    xhr.responseType = responseType;
    xhr.open('GET', '/account/current');
    xhr.send('original-request-body');
    assert.equal(xhr.body, 'original-request-body');
    assert.equal(xhr.responseURL, `${origin}/account/current`);
    const candidate = await createSessionEvidenceClient(fixture.window).read(site);
    assert.equal(candidate.source, 'observed-candidate');
    assert.equal(candidate.userId, undefined);
    assert.deepEqual(responseType ? xhr.response : JSON.parse(xhr.responseText), {
      data: { id: 123, username: 'alice' },
    });
  }
});

test('session responses: relative fetch URLs follow the page base and XHR keeps the URL resolved when opened', async () => {
  const { installSessionObserver } = await observation;
  const fixture = browser();
  fixture.window.document.baseURI = `${origin}/console/personal`;
  const store = installSessionObserver(fixture.window);
  const response = await fixture.window.fetch('api/me');
  assert.equal(response.url, `${origin}/console/api/me`);
  assert.equal((await response.json()).data.id, 123);
  await tick();
  assert.equal(store.snapshot()[0].endpoint, `${origin}/console/api/me`);

  fixture.window.document.baseURI = `${origin}/account/`;
  const xhr = new fixture.window.XMLHttpRequest();
  xhr.open('GET', 'current');
  fixture.window.document.baseURI = `${origin}/other/`;
  xhr.send();
  assert.equal(xhr.responseURL, `${origin}/account/current`);
  assert.equal(store.snapshot()[1].endpoint, `${origin}/account/current`);
});

test('session responses: unfamiliar endpoints with explicit current-user data are not retained', async () => {
  const { SessionObservationStore } = await observation;
  const store = new SessionObservationStore(origin);
  const request = store.begin('/graphql', 'POST');
  store.receive(request, 200, {
    data: { viewer: { id: 'u-123', login: 'alice', token: 'must-not-leave-page' } },
  });
  assert.deepEqual(store.snapshot(), []);
});

test('session responses: current-user responses with query parameters are never retained as candidates', async () => {
  const { SessionObservationStore, installSessionObserver, createSessionEvidenceClient } =
    await observation;
  const fixture = browser();
  const store = installSessionObserver(fixture.window);
  store.receive(store.begin('/api/me?_=123&access_token=private-value'), 200, {
    data: { id: 123, username: 'alice' },
  });
  assert.deepEqual(store.snapshot(), []);
  assert.equal(await createSessionEvidenceClient(fixture.window).read(site), null);
  for (const query of ['user%5fid=456', 'userId=456', 'ID=456', 'email=someone%40test.com']) {
    const selected = new SessionObservationStore(origin);
    selected.receive(selected.begin(`/api/me?${query}`), 200, {
      data: { id: 456, username: 'someone' },
    });
    assert.deepEqual(selected.snapshot(), [], query);
  }
});

test('session responses: account lists, public users, action IDs and failed responses never authenticate', async () => {
  const { SessionObservationStore } = await observation;
  for (const [url, body, status = 200, method = 'GET'] of [
    ['/users', { data: [{ id: 123 }] }],
    ['/users/123/profile', { id: 123, username: 'alice' }],
    ['/users/alice/profile', { id: 123, username: 'alice' }],
    ['/user/alice/profile', { id: 123, username: 'alice' }],
    ['/people/alice/profile', { id: 123, username: 'alice' }],
    ['/account/alice/info', { id: 123, username: 'alice' }],
    ['/api/me/settings/save', { data: { id: 123 } }],
    ['/leaderboard', { currentUser: { id: 123 } }],
    ['/products', { id: 123, name: 'an item' }],
    ['/orders/create', { data: { id: 123 } }, 200, 'POST'],
    ['/graphql', { data: { viewer: null, id: 123 } }, 200, 'POST'],
    ['/api/login', { data: { user: {}, id: 123 } }, 200, 'POST'],
    ['/api/me?user_id=123', { data: { id: 123 } }],
    ['/api/me', { success: false, data: { id: 123 } }],
    ['/api/me', { data: { id: 123 } }, 500],
    ['/api/logout', { user: { id: 123 } }, 200, 'POST'],
  ]) {
    const store = new SessionObservationStore(origin);
    store.receive(store.begin(url, method), status, body);
    assert.equal(
      store.candidates().some((entry) => entry.replayable),
      false,
      url,
    );
  }
});

test('session responses: login/logout and explicit reset invalidate in-flight results from the old account', async () => {
  const { SessionObservationStore } = await observation;
  for (const action of ['/auth/login', '/api/logout', 'reset']) {
    const store = new SessionObservationStore(origin);
    const old = store.begin('/api/me');
    if (action === 'reset') store.reset();
    else store.begin(action, 'POST');
    const current = store.begin('/api/me');
    store.receive(current, 200, { data: { id: 456, username: 'bob' } });
    store.receive(old, 200, { data: { id: 123, username: 'alice' } });
    assert.deepEqual(
      store.snapshot().map((entry) => entry.endpoint),
      [`${origin}/api/me`],
      action,
    );
    assert.equal(store.snapshot()[0].identity, undefined);
  }
});

test('session responses: a late older request cannot overwrite a newer response for the same endpoint', async () => {
  const { SessionObservationStore } = await observation;
  const store = new SessionObservationStore(origin);
  const older = store.begin('/api/me');
  const newer = store.begin('/api/me');
  store.receive(newer, 200, { id: 456 });
  store.receive(older, 200, { id: 123 });
  assert.equal(store.snapshot()[0].endpoint, `${origin}/api/me`);
  assert.equal(store.snapshot()[0].identity, undefined);
  store.receive(older, 401, null);
  assert.equal(store.snapshot()[0].endpoint, `${origin}/api/me`);
  assert.equal(store.snapshot()[0].replayable, true);
});

test('session responses: HTML, unusable JSON and response errors invalidate an earlier candidate', async () => {
  const { SessionObservationStore } = await observation;
  for (const endpoint of ['/api/me', '/account/current']) {
    for (const body of [
      null,
      { success: false, data: { id: 123 } },
      {},
      {
        errors: [{ message: 'not authenticated' }],
        data: { viewer: { id: 123 } },
      },
    ]) {
      const store = new SessionObservationStore(origin);
      store.receive(store.begin(endpoint), 200, { data: { viewer: { id: 123 } } });
      assert.equal(store.snapshot()[0].endpoint, `${origin}${endpoint}`);
      store.receive(store.begin(endpoint), 200, body);
      const [entry] = store.snapshot();
      assert.equal(entry.identity, undefined);
      assert.equal(entry.replayable, false);
    }
  }
});

test('session responses: expired observations disappear and an explicit rejection clears previously captured identities', async () => {
  const { SessionObservationStore } = await observation;
  let now = 1000;
  const store = new SessionObservationStore(origin, () => now);
  store.receive(store.begin('/api/me'), 200, { id: 123 });
  now += 15001;
  assert.deepEqual(store.snapshot(), []);
  store.receive(store.begin('/api/me'), 200, { id: 456 });
  store.receive(store.begin('/account/current'), 401, { data: { id: 456 } });
  const [rejection] = store.snapshot();
  assert.equal(rejection.endpoint, `${origin}/account/current`);
  assert.equal(rejection.replayable, false);
  assert.equal(rejection.identity, undefined);
});

test('session observer: unrelated, foreign and query-bearing responses are not copied or parsed', async () => {
  const { installSessionObserver } = await observation;
  const fixture = browser(() => ({ data: { currentUser: { id: 123 } } }));
  const store = installSessionObserver(fixture.window);
  let copies = 0;
  for (const endpoint of [
    '/api/products',
    '/graphql',
    '/users/alice/profile',
    '/api/me?_=123',
    'https://foreign.test/api/me',
  ]) {
    const operation = fixture.window.fetch(endpoint);
    const { response } = fixture.requests.at(-1);
    const clone = response.clone.bind(response);
    response.clone = () => {
      copies += 1;
      return clone();
    };
    await operation;
    await tick();
  }
  assert.equal(copies, 0);
  assert.deepEqual(store.snapshot(), []);
});

test('session bridge: a forged page message can nominate only a safe endpoint, not provide identity', async () => {
  const { createSessionEvidenceClient } = await observation;
  const fixture = browser();
  fixture.window.addEventListener('message', (event) => {
    if (event.data?.action !== 'read') return;
    fixture.window.postMessage(
      {
        channel: 'aah-current-session-v1',
        action: 'snapshot',
        requestId: event.data.requestId,
        entries: [
          {
            endpoint: `${origin}/api/me`,
            method: 'GET',
            replayable: true,
            sequence: 1,
            identity: { userId: 'spoofed-user', username: 'attacker' },
          },
        ],
      },
      origin,
    );
  });
  const candidate = await createSessionEvidenceClient(fixture.window).read(site);
  assert.equal(candidate.source, 'observed-candidate');
  assert.deepEqual(candidate.identitySource, { endpoint: '/api/me' });
  assert.equal(candidate.userId, undefined);
  assert.equal(candidate.username, undefined);
});

test('session bridge: unrelated or unsafe page-supplied endpoints are rejected', async () => {
  const { createSessionEvidenceClient } = await observation;
  for (const endpoint of [
    `${origin}/api/claim`,
    `${origin}/users/alice/profile`,
    `${origin}/user/alice/profile`,
    `${origin}/people/alice/profile`,
    `${origin}/account/alice/info`,
    `${origin}/api/me/settings/save`,
    `${origin}/api/me?user_id=123`,
    `${origin}/api/me#other-user`,
    'https://foreign.test/api/me',
    'https://alice:secret@site.test/api/me',
  ]) {
    const fixture = browser();
    fixture.window.addEventListener('message', (event) => {
      if (event.data?.action !== 'read') return;
      fixture.window.postMessage(
        {
          channel: 'aah-current-session-v1',
          action: 'snapshot',
          requestId: event.data.requestId,
          entries: [{ endpoint, method: 'GET', replayable: true, sequence: 1 }],
        },
        origin,
      );
    });
    assert.equal(await createSessionEvidenceClient(fixture.window).read(site), null, endpoint);
  }
});
test('session bridge: foreign requests are not adopted without the site explicit endpoint configuration', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  const fixture = browser();
  const store = installSessionObserver(fixture.window);
  store.receive(store.begin('https://api.site.test/api/me'), 200, { id: 999 });
  const client = createSessionEvidenceClient(fixture.window);
  assert.equal(await client.read(site), null);
  assert.equal(
    await client.read({ ...site, identitySource: { endpoint: 'https://api.site.test/api/me' } }),
    null,
  );
  client.reset();
  assert.equal(await client.read(site), null);
});

test('session bridge: the newest safe endpoint is only a candidate, never an identity', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  const fixture = browser();
  const store = installSessionObserver(fixture.window);
  store.receive(store.begin('/api/me'), 200, { id: 123 });
  store.receive(store.begin('/account/current'), 200, { id: 456 });
  const candidate = await createSessionEvidenceClient(fixture.window).read(site);
  assert.equal(candidate.source, 'observed-candidate');
  assert.deepEqual(candidate.identitySource, { endpoint: '/account/current' });
  assert.equal(candidate.userId, undefined);
});

test('session identity: identity values injected into page messages are ignored', async () => {
  const { SiteIdentityResolver } = await identities;
  const candidate = {
    source: 'observed-candidate',
    identitySource: { endpoint: '/api/me' },
    userId: 'spoofed-user',
    username: 'attacker',
  };
  let requests = 0;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => null,
    readObserved: async () => candidate,
    fetch: async (url) => {
      requests += 1;
      const response = Response.json({ userId: 'alice-id', username: 'alice' });
      Object.defineProperty(response, 'url', { value: url });
      return response;
    },
  });
  const identity = await resolver.read(site);
  assert.equal(identity.userId, 'alice-id');
  assert.equal(identity.username, 'alice');
  assert.equal(requests, 1);
});

test('session identity: an observed safe GET endpoint is read independently on each confirmation', async () => {
  const { SiteIdentityResolver, stableIdentitySamples } = await identities;
  const requests = [];
  const candidate = {
    source: 'observed-candidate',
    identitySource: { endpoint: '/internal/whoami' },
  };
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => null,
    readObserved: async () => candidate,
    fetch: async (url) => {
      requests.push(url);
      const response = Response.json({ data: { id: 123 } });
      Object.defineProperty(response, 'url', { value: url });
      return response;
    },
  });
  const first = await resolver.read(site);
  assert.equal(first.userId, '123');
  assert.deepEqual(requests, [`${origin}/internal/whoami`]);
  const second = await resolver.read(site);
  assert.equal(stableIdentitySamples(first, second), true);
  assert.deepEqual(requests, [`${origin}/internal/whoami`, `${origin}/internal/whoami`]);
});

test('session identity: an independently read API identity is corroborated by visible profile identity', async () => {
  const { SiteIdentityResolver } = await identities;
  const { LoginStateResolver } = await login;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ userId: '123', source: 'visible', evidence: 'structured-fields' }),
    readObserved: async () => ({
      source: 'observed-candidate',
      identitySource: { endpoint: '/api/me' },
    }),
    fetch: async (url) => {
      const response = Response.json({ id: 123 });
      Object.defineProperty(response, 'url', { value: url });
      return response;
    },
  });
  let now = 0;
  const state = await new LoginStateResolver({
    readPage: () => ({ sameOrigin: true }),
    readIdentity: (site, options) => resolver.read(site, undefined, options),
    now: () => now,
    sleep: async (ms) => {
      now += ms;
    },
  }).wait(site);
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'network_page_identity');
});

test('session identity: a JSON login rejection cannot confirm the user returned alongside it', async () => {
  const { SiteIdentityResolver } = await identities;
  let body;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ userId: '123', source: 'visible' }),
    readObserved: async () => ({
      source: 'observed-candidate',
      identitySource: { endpoint: '/api/me' },
    }),
    fetch: async () => Response.json(body),
  });
  for (const rejection of [
    { code: 403 },
    { status: 401 },
    { code: 200, status: '403' },
    { message: 'unauthorized' },
  ]) {
    body = { ...rejection, data: { id: 123, username: 'previous-account' } };
    const identity = await resolver.read(site);
    assert.equal(identity.sessionRejected, true, JSON.stringify(rejection));
    assert.equal(identity.userId, undefined);
  }
});

test('session identity: an API rejection cannot be replaced by a visible page identity', async () => {
  const { SiteIdentityResolver } = await identities;
  for (const status of [401, 403]) {
    const resolver = new SiteIdentityResolver({
      getOrigin: () => origin,
      readPage: () => ({ userId: '123', source: 'visible' }),
      readObserved: async () => ({
        source: 'observed-candidate',
        identitySource: { endpoint: '/api/me' },
      }),
      fetch: async () => Response.json({ success: false }, { status }),
    });
    assert.ok((await resolver.read(site)).identityPending, `HTTP ${status}`);
  }
});

test('session identity: a configured endpoint does not wait for page-provided candidates', async () => {
  const { SiteIdentityResolver } = await identities;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => null,
    readObserved: async () => assert.fail('The saved endpoint already supplies the read location'),
    fetch: async () => Response.json({ id: 123 }),
  });
  for (const config of [
    { identitySource: { endpoint: '/api/me' } },
    { tokenConfig: { identityEndpoint: '/api/me' } },
  ]) {
    const identity = await resolver.read({ ...site, ...config });
    assert.equal(identity.userId, '123');
  }
});

test('session identity: a 403 HTML challenge can use independently visible profile fields', async () => {
  const { SiteIdentityResolver } = await identities;
  const diagnostics = [];
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ userId: '123', source: 'visible', evidence: 'structured-fields' }),
    fetch: async () =>
      new Response('<h1>Access verification</h1>', {
        status: 403,
        headers: { 'Content-Type': 'text/html' },
      }),
  });
  const identity = await resolver.read(
    { ...site, identitySource: { endpoint: '/api/me' } },
    undefined,
    { diagnostics },
  );
  assert.equal(identity.userId, '123');
  assert.equal(identity.source, 'visible');
  assert.match(diagnostics.join('\n'), /HTTP 403.*HTML/);
});

test('session observer: the manifest starts MAIN observation before the isolated task script and the build includes it', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.content_scripts[0].world, 'MAIN');
  assert.equal(manifest.content_scripts[0].run_at, 'document_start');
  assert.equal(manifest.content_scripts[0].all_frames, undefined);
  assert.deepEqual(manifest.content_scripts[0].js, ['content-scripts/session-observer.js']);
  assert.equal(manifest.content_scripts[1].run_at, 'document_idle');
  assert.ok(
    fs.existsSync(path.join(root, 'output/chrome-mv3/content-scripts/session-observer.js')),
  );
});

test('session observer: invalid fetch addresses keep the original rejected Promise', async () => {
  const { installSessionObserver } = await observation;
  const fixture = browser();
  let originalOperation;
  fixture.window.fetch = function (input) {
    originalOperation = fetch(input);
    return originalOperation;
  };
  installSessionObserver(fixture.window);
  let operation;
  assert.doesNotThrow(() => {
    operation = fixture.window.fetch('https://[');
  });
  assert.equal(operation, originalOperation);
  await assert.rejects(operation, TypeError);
});

test('session responses: an older failure does not invalidate a newer in-flight response', async () => {
  const { SessionObservationStore } = await observation;
  for (const [status, body] of [
    [401, null],
    [200, {}],
    [0, null],
  ]) {
    const store = new SessionObservationStore(origin);
    const older = store.begin('/api/me');
    const newer = store.begin('/api/me');
    store.receive(older, status, body);
    store.receive(newer, 200, { id: 456 });
    assert.equal(store.candidates().length, 1);
    assert.equal(store.candidates()[0].replayable, true);
    assert.equal(store.candidates()[0].sequence, newer.sequence);
  }
});

test('session responses: a later failure excludes older in-flight responses across endpoints', async () => {
  const { SessionObservationStore } = await observation;
  const store = new SessionObservationStore(origin);
  const older = store.begin('/api/me');
  const newer = store.begin('/account/current');
  store.receive(newer, 401, null);
  store.receive(older, 200, { id: 123 });
  assert.deepEqual(
    store.snapshot().map((entry) => entry.endpoint),
    [`${origin}/account/current`],
  );
  assert.equal(store.snapshot()[0].replayable, false);
});

test('session identity: observed session rejection is independently reread instead of using stale profile identity', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  const { SiteIdentityResolver } = await identities;
  const { LoginStateResolver } = await login;
  for (const status of [401, 403]) {
    const fixture = browser();
    const store = installSessionObserver(fixture.window);
    store.receive(store.begin('/api/me'), 200, { id: 123 });
    store.receive(store.begin('/api/me'), status, null);
    const client = createSessionEvidenceClient(fixture.window);
    const requests = [];
    const resolver = new SiteIdentityResolver({
      getOrigin: () => origin,
      readObserved: () => client.read(site),
      readPage: () => ({ userId: '123', source: 'visible' }),
      fetch: async (url) => {
        requests.push(url);
        return Response.json({ success: false }, { status });
      },
    });
    let now = 0;
    const state = await new LoginStateResolver({
      readPage: () => ({ sameOrigin: true }),
      readIdentity: (site, options) => resolver.read(site, undefined, options),
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    }).wait(site, { timeoutMs: 600 });
    assert.equal(state.status, 'pending', `HTTP ${status}`);
    assert.equal(requests.length, 1);
    assert.ok(requests.every((url) => url === `${origin}/api/me`));
  }
});

test('session identity: server-only reads still stop on conflicting visible profile identity', async () => {
  const { SiteIdentityResolver } = await identities;
  for (const serverOnly of [false, true]) {
    const resolver = new SiteIdentityResolver({
      getOrigin: () => origin,
      readPage: () => ({ userId: '456', source: 'visible' }),
      fetch: async () => Response.json({ id: 123 }),
    });
    const identity = await resolver.read(
      { ...site, identitySource: { endpoint: '/api/me' } },
      undefined,
      { serverOnly, timeoutMs: 50 },
    );
    assert.match(identity.identityPending, /当前账号与页面个人资料不同/);
    assert.equal(identity.userId, undefined);
  }
});

test('session identity: server-only reads do not supplement server identity with page fields', async () => {
  const { SiteIdentityResolver } = await identities;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ userId: '123', username: 'alice', source: 'visible' }),
    fetch: async () => Response.json({ id: 123 }),
  });
  const identity = await resolver.read(
    { ...site, identitySource: { endpoint: '/api/me' } },
    undefined,
    { serverOnly: true },
  );
  assert.equal(identity.userId, '123');
  assert.equal(identity.username, undefined);
  assert.equal(identity.pageCorroborated, undefined);
});

test('session identity: a verified location survives observation expiry but every identity is reread', async () => {
  const { SessionObservationStore } = await observation;
  const { SiteIdentityResolver } = await identities;
  let now = 0;
  let currentId = 123;
  const store = new SessionObservationStore(origin, () => now);
  store.receive(store.begin('/api/me'), 200, { id: currentId });
  const requests = [];
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => null,
    readObserved: async () =>
      store.candidates().length
        ? { source: 'observed-candidate', identitySource: { endpoint: '/api/me' } }
        : null,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return Response.json({ id: currentId });
    },
  });
  assert.equal((await resolver.read(site)).userId, '123');
  now = 16000;
  currentId = 456;
  assert.deepEqual(store.snapshot(), []);
  assert.equal((await resolver.read(site)).userId, '456');
  assert.equal(requests.length, 2);
  assert.ok(
    requests.every(
      ({ url, options }) => url === `${origin}/api/me` && options.cache === 'no-store',
    ),
  );
  assert.equal((await resolver.read(site, 'account-token')).userId, '456');
  assert.equal(requests[2].options.credentials, 'omit');
  assert.equal(requests[2].options.headers.Authorization, 'Bearer account-token');
});

test('session identity: expired rejected observations never restore a stale page login', async () => {
  const { SessionObservationStore } = await observation;
  const { SiteIdentityResolver } = await identities;
  let now = 0;
  let status = 401;
  const store = new SessionObservationStore(origin, () => now);
  store.receive(store.begin('/api/me'), status, null);
  const requests = [];
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ userId: '123', source: 'visible' }),
    readObserved: async () =>
      store.candidates().length
        ? { source: 'observed-candidate', identitySource: { endpoint: '/api/me' } }
        : null,
    fetch: async (url) => {
      requests.push(url);
      return Response.json(status === 200 ? { id: 123 } : { success: false }, { status });
    },
  });
  assert.ok((await resolver.read(site)).identityPending);
  now = 16000;
  assert.ok((await resolver.read(site)).identityPending);
  assert.equal(requests.length, 2);
  status = 200;
  assert.equal((await resolver.read(site)).userId, '123');
  assert.equal(requests.length, 3);
});

test('session identity: a new observed location and edited saved location replace the previous transport', async () => {
  const { SiteIdentityResolver } = await identities;
  let endpoint = '/api/me';
  const requests = [];
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => null,
    readObserved: async () => ({ source: 'observed-candidate', identitySource: { endpoint } }),
    fetch: async (url) => {
      requests.push(url);
      return Response.json({ id: 123 });
    },
  });
  await resolver.read(site);
  endpoint = '/account/current';
  await resolver.read(site);
  await resolver.read({ ...site, identitySource: { endpoint: '/configured/me' } });
  await resolver.read({ ...site, identitySource: { endpoint: '/other/me' } });
  assert.deepEqual(
    requests,
    ['/api/me', '/account/current', '/configured/me', '/other/me'].map(
      (path) => `${origin}${path}`,
    ),
  );
});

test('session identity: an explicit token uses the observed endpoint without sending browser cookies', async () => {
  const { installSessionObserver, createSessionEvidenceClient } = await observation;
  const { SiteIdentityResolver } = await identities;
  const fixture = browser();
  const store = installSessionObserver(fixture.window);
  store.receive(store.begin('/api/me'), 200, { id: 456 });
  const client = createSessionEvidenceClient(fixture.window);
  const requests = [];
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readObserved: () => client.read(site),
    readPage: () => ({ userId: '456', source: 'visible' }),
    fetch: async (url, options) => {
      requests.push({ url, options });
      return Response.json({ id: 123 });
    },
  });
  const identity = await resolver.read(
    { ...site, tokenConfig: { storageKey: 'token', headerName: 'X-Session', headerPrefix: '' } },
    'alice-token',
  );
  assert.equal(identity.userId, '123');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, `${origin}/api/me`);
  assert.equal(requests[0].options.credentials, 'omit');
  assert.equal(requests[0].options.headers['X-Session'], 'alice-token');
});

test('session identity: a missing token identity location reports missing configuration, not expired credentials', async () => {
  const { SiteIdentityResolver } = await identities;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readObserved: async () => null,
    fetch: async () => assert.fail('No endpoint was provided'),
  });
  await assert.rejects(
    resolver.read({ ...site, tokenConfig: { storageKey: 'token' } }, 'account-token'),
    /未取得本站当前用户接口地址.*尚未验证 Token/,
  );
});

test('session identity: a rejected page request still supplies its read location when the isolated script starts late', async () => {
  const { SessionObservationStore } = await observation;
  const { SiteIdentityResolver } = await identities;
  let now = 0;
  const store = new SessionObservationStore(origin, () => now);
  store.receive(store.begin('/api/me'), 401, null);
  now = 16000;
  assert.equal(store.candidates()[0].replayable, false);
  let requests = 0;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ userId: '123', source: 'visible' }),
    readObserved: async () => ({
      source: 'observed-candidate',
      identitySource: { endpoint: new URL(store.candidates()[0].endpoint).pathname },
    }),
    fetch: async () => {
      requests += 1;
      return Response.json({ success: false }, { status: 401 });
    },
  });
  assert.ok((await resolver.read(site)).identityPending);
  assert.equal(requests, 1);
  store.begin('/api/login', 'POST');
  assert.deepEqual(store.candidates(), []);
});

test('session identity: server-only name responses still reconcile against visible login names', async () => {
  const { SiteIdentityResolver } = await identities;
  const resolver = new SiteIdentityResolver({
    getOrigin: () => origin,
    readPage: () => ({ username: 'bob', source: 'visible' }),
    fetch: async () => Response.json({ username: 'alice' }),
  });
  const identity = await resolver.read(
    { ...site, identitySource: { endpoint: '/api/me' } },
    undefined,
    { serverOnly: true, timeoutMs: 50 },
  );
  assert.match(identity.identityPending, /当前账号与页面个人资料不同/);
  assert.equal(identity.username, undefined);
});

test('session identity: explicit rejection blocks stale success indicators but a visible login form remains actionable', async () => {
  const { LoginStateResolver } = await login;
  const wait = (readPage) => {
    let now = 0;
    return new LoginStateResolver({
      readPage,
      readIdentity: async () => ({
        source: 'api',
        sessionRejected: true,
        identityPending: '当前用户接口拒绝当前会话',
      }),
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    }).wait(site, { timeoutMs: 600 });
  };
  const staleSuccess = await wait(() => ({
    sameOrigin: true,
    logoutControl: true,
    successIndicator: true,
  }));
  assert.equal(staleSuccess.status, 'pending');
  assert.equal(staleSuccess.reason, 'session_probe_rejected');
  const loginForm = await wait(() => ({ sameOrigin: true, loginForm: true }));
  assert.equal(loginForm.status, 'pending');
  assert.equal(loginForm.reason, 'login_form_visible');
});

test('session observer: invalid XHR URLs retain native open exceptions', async () => {
  const { installSessionObserver } = await observation;
  const fixture = browser();
  const originalOpen = fixture.window.XMLHttpRequest.prototype.open;
  let originalError;
  fixture.window.XMLHttpRequest.prototype.open = function (method, url) {
    if (url === 'https://[') throw (originalError = new DOMException('Invalid URL', 'SyntaxError'));
    return Reflect.apply(originalOpen, this, [method, url]);
  };
  installSessionObserver(fixture.window);
  const xhr = new fixture.window.XMLHttpRequest();
  assert.throws(
    () => xhr.open('GET', 'https://['),
    (error) => error === originalError,
  );
});
