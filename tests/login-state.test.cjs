const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const esbuild = require('esbuild');
const vm = require('node:vm');

const bundle = esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../src/shared/login-state.js')],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
});
const moduleObject = { exports: {} };
vm.runInNewContext(bundle.outputFiles[0].text, {
  module: moduleObject,
  exports: moduleObject.exports,
  Date,
  URL,
  setTimeout,
});
const { LoginStateResolver, classifyLoginState } = moduleObject.exports;
const user = (userId, source = 'api') => ({ userId, source, username: 'current-user' });
const pageSuccessControls = [
  ['successIndicator', 'success_indicator'],
  ['logoutControl', 'logout_control'],
  ['checkinControl', 'checkin_control'],
];

function resolver({ identities = [], pages = [{ sameOrigin: true }], onRead, readMs = 0 } = {}) {
  let now = 0;
  let identityReads = 0;
  let pageReads = 0;
  const reader = new LoginStateResolver({
    readPage: () => pages[Math.min(pageReads++, pages.length - 1)],
    readIdentity: async (site, options) => {
      onRead?.(options);
      now += readMs;
      return identities[Math.min(identityReads++, identities.length - 1)];
    },
    sleep: async (ms) => {
      now += ms;
    },
    now: () => now,
  });
  return { reader, now: () => now, identityReads: () => identityReads };
}

test('login state: OAuth returning to the same page confirms two fresh server identities promptly', async () => {
  const fixture = resolver({
    identities: [user('42'), user('42')],
    onRead(options) {
      assert.equal(options.timeoutMs, 8000 - fixture.now());
      assert.equal(options.discover, true);
    },
  });
  const state = await fixture.reader.wait({ loginUrl: 'https://site.test/login' });
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_api_identity');
  assert.equal(fixture.identityReads(), 2);
  assert.equal(fixture.now(), 300);
});

test('login state: a saved profile and empty identity reads cannot confirm an account shell', async () => {
  const fixture = resolver({
    identities: [null],
    pages: [{ sameOrigin: true, accountShellVisible: true }],
  });
  const state = await fixture.reader.wait(
    { checkin: { workflow: { identityPath: '/profile' } } },
    { timeoutMs: 600 },
  );
  assert.equal(state.reason, 'account_shell_unverified');
  assert.equal(state.status, 'pending');
  assert.equal(fixture.identityReads(), 2);
  assert.equal(fixture.now(), 600);
});

test('login state: a saved current-user API confirms before entering a learned check-in page', async () => {
  const fixture = resolver({
    identities: [user('3693'), user('3693')],
    pages: [{ sameOrigin: true, accountShellVisible: true }],
  });
  const state = await fixture.reader.wait({
    loginUrl: 'https://gogogo.aiqingxiang.xyz/login',
    identitySource: { endpoint: '/api/v1/auth/me' },
    checkin: { workflow: { identityPath: '/check-in' } },
  });
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_api_identity');
  assert.equal(state.identity.userId, '3693');
  assert.equal(fixture.identityReads(), 2);
});

test('login state: a saved profile waits for real login evidence on the original page', async () => {
  const fixture = resolver({
    identities: [user('3693'), user('3693')],
    pages: [
      { sameOrigin: true, loginForm: true, logoutControl: true },
      { sameOrigin: true, accountShellVisible: true },
      { sameOrigin: true, logoutControl: true },
    ],
  });
  const state = await fixture.reader.wait(
    { loginUrl: 'https://site.test/login', identitySource: { pagePath: '/profile' } },
    { readAccountIdentity: false },
  );
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'logout_control');
  assert.equal(state.identity, undefined);
  assert.equal(fixture.identityReads(), 0);
  assert.equal(fixture.now(), 600);
});

test('login state: page checks return immediately on login controls or verification without an identity request', async () => {
  for (const [page, status, reason] of [
    ...pageSuccessControls.map(([control, reason]) => [
      { [control]: true },
      'authenticated',
      reason,
    ]),
    ...pageSuccessControls.map(([control]) => [
      { [control]: true, loginEntry: true },
      'pending',
      'login_entry_visible',
    ]),
    [{ loginForm: true }, 'pending', 'login_form_visible'],
    [{ loginForm: true, logoutControl: true }, 'pending', 'login_form_visible'],
    [{ loginEntry: true }, 'pending', 'login_entry_visible'],
    [{ accountShellVisible: true, loginEntry: true }, 'pending', 'login_entry_visible'],
    [{ secondFactor: '短信验证码', logoutControl: true }, 'blocked', 'second_factor_pending'],
  ]) {
    for (const options of [{ readAccountIdentity: false }, { preferPageControls: true }]) {
      const fixture = resolver({ pages: [{ sameOrigin: true, ...page }] });
      const state = await fixture.reader.wait(
        {},
        { ...options, stopOnLoginForm: true, timeoutMs: 600 },
      );
      assert.equal(state.status, status);
      assert.equal(state.reason, reason);
      assert.equal(state.identity, undefined);
      assert.equal(fixture.identityReads(), 0);
      assert.equal(fixture.now(), 0);
    }
  }
});

test('login state: OAuth with a remaining login entry needs stable identity despite a stale logout control', async () => {
  const pages = [{ sameOrigin: true, loginEntry: true, logoutControl: true }];
  const options = { preferPageControls: true, serverOnly: true, timeoutMs: 600 };
  const waiting = resolver({ pages, identities: [null] });
  const pending = await waiting.reader.wait({}, options);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.reason, 'login_entry_visible');
  assert.equal(waiting.now(), 600);

  const returned = resolver({ pages, identities: [user('42'), user('42')] });
  const confirmed = await returned.reader.wait({}, options);
  assert.equal(confirmed.reason, 'stable_api_identity');
  assert.equal(confirmed.identity.userId, '42');
  assert.equal(returned.identityReads(), 2);
});

test('login state: a real login entry outranks stale page controls during an identity read', async () => {
  for (const [control] of pageSuccessControls) {
    const fixture = resolver({
      pages: [{ sameOrigin: true, loginEntry: true, [control]: true }],
      identities: [null],
    });
    const state = await fixture.reader.wait({}, { stopOnLoginForm: true, timeoutMs: 600 });
    assert.equal(state.reason, 'login_entry_visible', control);
    assert.equal(state.identity, undefined);
    assert.equal(fixture.identityReads(), 1);
  }
});

test('login state: a real login entry prevents old profile fields from proving login', async () => {
  const fixture = resolver({
    pages: [{ sameOrigin: true, loginEntry: true, accountShellVisible: true }],
    identities: [user('42', 'visible')],
  });
  const state = await fixture.reader.wait(
    { identitySource: { pagePath: '/profile' } },
    { stopOnLoginForm: true, timeoutMs: 600 },
  );
  assert.equal(state.reason, 'login_entry_visible');
  assert.equal(state.identity, undefined);
  assert.equal(fixture.identityReads(), 1);
});

test('login state: a login form blocks saved identity reads until the form disappears', async () => {
  const fixture = resolver({
    pages: [
      { sameOrigin: true, loginForm: true, logoutControl: true },
      { sameOrigin: true, logoutControl: true },
    ],
    identities: [user('old-account')],
  });
  const state = await fixture.reader.wait({}, { preferPageControls: true });
  assert.equal(state.reason, 'logout_control');
  assert.equal(fixture.identityReads(), 0);
  assert.equal(fixture.now(), 300);
});

test('login state: learned page navigation cannot replace unstable or conflicting current identities', async () => {
  const disagreement = '网站接口返回的当前账号与页面个人资料不同，等待页面更新';
  for (const [identities, reason] of [
    [[user('3693'), user('3694'), user('3695')], 'identity_unstable'],
    [[{ source: 'api', identityPending: disagreement }], 'identity_sources_disagree'],
    [[{ source: 'api', identityConflict: '两个不同的当前用户 ID' }], 'identity_conflict'],
  ]) {
    const fixture = resolver({
      identities,
      pages: [{ sameOrigin: true, accountShellVisible: true }],
    });
    const state = await fixture.reader.wait(
      {
        loginUrl: 'https://gogogo.aiqingxiang.xyz/login',
        identitySource: { endpoint: '/api/v1/auth/me' },
        checkin: { workflow: { identityPath: '/check-in' } },
      },
      { timeoutMs: 600 },
    );
    assert.equal(state.reason, reason);
    assert.equal(state.status, reason === 'identity_conflict' ? 'failed' : 'pending');
    assert.ok(fixture.identityReads() > 0);
  }
});

test('login state: a refused current session keeps its cause before learned page navigation', async () => {
  for (const identity of [null, { source: 'api', sessionRejected: true }]) {
    const fixture = resolver({
      identities: [identity],
      pages: [{ sameOrigin: true, accountShellVisible: true }],
      onRead(options) {
        options.diagnostics.push('身份接口 /api/v1/auth/me（当前会话）：HTTP 401');
      },
    });
    const state = await fixture.reader.wait(
      {
        loginUrl: 'https://gogogo.aiqingxiang.xyz/login',
        identitySource: { endpoint: '/api/v1/auth/me' },
        checkin: { workflow: { identityPath: '/check-in' } },
      },
      { timeoutMs: 600 },
    );
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'session_probe_rejected');
    assert.equal(state.identity, undefined);
    assert.ok(fixture.identityReads() > 0);
  }
});

test('login state: a missing later read preserves identity disagreement before learned page navigation', async () => {
  const disagreement = '网站接口返回的当前账号与页面个人资料不同，等待页面更新';
  const fixture = resolver({
    identities: [{ source: 'api', identityPending: disagreement }, null],
    pages: [{ sameOrigin: true, accountShellVisible: true }],
  });
  const state = await fixture.reader.wait(
    {
      loginUrl: 'https://site.test/login',
      identitySource: { endpoint: '/api/v1/auth/me' },
      checkin: { workflow: { identityPath: '/check-in' } },
    },
    { timeoutMs: 600 },
  );
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'identity_sources_disagree');
  assert.equal(state.detail, disagreement);
  assert.equal(fixture.identityReads(), 2);
});

test('login state: login errors and verification cannot advance to a learned profile', async () => {
  for (const [pageState, reason] of [
    [{ loginError: '密码错误' }, 'login_rejected'],
    [{ challenge: { kind: '安全验证' } }, 'challenge_pending'],
    [{ secondFactor: '二次验证' }, 'second_factor_pending'],
  ]) {
    const fixture = resolver({ pages: [{ sameOrigin: true, ...pageState }] });
    const state = await fixture.reader.wait({
      checkin: { workflow: { identityPath: '/profile' } },
    });
    assert.equal(state.reason, reason);
    assert.equal(fixture.identityReads(), 0);
  }
});

for (const [method, identitySource, source, reason] of [
  [
    'button',
    { pagePath: '/profile', pageFields: { userId: '#user-id' } },
    'visible',
    'stable_page_identity',
  ],
  ['relogin', { pagePath: '/console/personal' }, 'visible', 'stable_page_identity'],
  ['none', { pagePath: '/member/preferences' }, 'visible', 'stable_page_identity'],
  ['relogin', { pagePath: '/console/personal', endpoint: '/api/me' }, 'api', 'stable_api_identity'],
]) {
  test(`login state: ${method} uses ${source} identity for the saved profile`, async () => {
    const serverOnlyReads = [];
    const fixture = resolver({
      identities: [user('42', source), user('42', source)],
      pages: [{ sameOrigin: true, accountShellVisible: true }],
      onRead(options) {
        serverOnlyReads.push(options.serverOnly);
      },
    });
    const state = await fixture.reader.wait(
      { identitySource, checkin: { method } },
      { serverOnly: true },
    );
    assert.deepEqual(serverOnlyReads, [source === 'api', source === 'api']);
    assert.equal(state.reason, reason);
    assert.equal(fixture.now(), 300);
  });
}

test('login state: rejected samples without a message cannot confirm the previous profile', () => {
  const page = { sameOrigin: true, logoutControl: true };
  const state = classifyLoginState(page, [user('42'), { ...user('42'), sessionRejected: true }]);
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'session_probe_rejected');
  assert.equal(state.identity, undefined);
});

test('login state: page success controls preserve stable current-user details', () => {
  for (const [control] of pageSuccessControls) {
    const current = {
      ...user('42'),
      endpoint: '/api/user/me',
      email: 'current@example.test',
    };
    const state = classifyLoginState({ sameOrigin: true, [control]: true }, [user('42'), current]);
    assert.equal(state.status, 'authenticated', control);
    assert.equal(state.reason, 'stable_api_identity', control);
    assert.equal(state.identity, current, control);
    assert.equal(state.identity.userId, '42', control);
    assert.equal(state.identity.email, 'current@example.test', control);
  }
});

test('login state: page success controls wait for two independent current-user reads', async () => {
  for (const [control] of pageSuccessControls) {
    const current = { ...user('42'), endpoint: '/api/user/me' };
    const fixture = resolver({
      identities: [user('42'), current],
      pages: [{ sameOrigin: true, [control]: true }],
      onRead(options) {
        assert.equal(options.serverOnly, true);
      },
    });
    const state = await fixture.reader.wait({}, { serverOnly: true });
    assert.equal(state.status, 'authenticated', control);
    assert.equal(state.reason, 'stable_api_identity', control);
    assert.equal(state.identity, current, control);
    assert.equal(fixture.identityReads(), 2, control);
    assert.equal(fixture.now(), 0, control);
  }
});

test('login state: a page success control cannot count one identity read as two', async () => {
  for (const [control] of pageSuccessControls) {
    const candidate = classifyLoginState({ sameOrigin: true, [control]: true }, [user('42')]);
    assert.equal(candidate.status, 'pending', control);
    assert.equal(candidate.reason, 'identity_verifying', control);
    const fixture = resolver({
      identities: [user('42')],
      pages: [{ sameOrigin: true, [control]: true }],
      readMs: 300,
    });
    const state = await fixture.reader.wait({}, { timeoutMs: 300 });
    assert.equal(state.status, 'pending', control);
    assert.equal(state.reason, 'identity_unstable', control);
    assert.equal(state.identity, undefined, control);
    assert.equal(fixture.identityReads(), 1, control);
  }
});

test('login state: changing identities remain pending with page success controls until two reads agree', async () => {
  for (const [control] of pageSuccessControls) {
    const changing = resolver({
      identities: [user('42'), user('43'), user('44'), user('45')],
      pages: [{ sameOrigin: true, [control]: true }],
    });
    const pending = await changing.reader.wait({}, { timeoutMs: 900 });
    assert.equal(pending.status, 'pending', control);
    assert.equal(pending.reason, 'identity_unstable', control);
    assert.equal(pending.identity, undefined, control);
    assert.equal(changing.identityReads(), 4, control);
    const settled = resolver({
      identities: [user('42'), user('43'), user('43')],
      pages: [{ sameOrigin: true, [control]: true }],
    });
    const confirmed = await settled.reader.wait({}, { timeoutMs: 900 });
    assert.equal(confirmed.status, 'authenticated', control);
    assert.equal(confirmed.identity.userId, '43', control);
    assert.equal(settled.identityReads(), 3, control);
  }
});

test('login state: rejected current-user reads override page success controls and earlier identity details', async () => {
  const detail = '当前用户接口拒绝当前会话；不采用页面保留的旧身份';
  for (const [control] of pageSuccessControls) {
    const fixture = resolver({
      identities: [user('42'), { source: 'api', sessionRejected: true, identityPending: detail }],
      pages: [{ sameOrigin: true, [control]: true }],
    });
    const state = await fixture.reader.wait({});
    assert.equal(state.status, 'pending', control);
    assert.equal(state.reason, 'session_probe_rejected', control);
    assert.equal(state.identity, undefined, control);
    assert.equal(fixture.identityReads(), 2, control);
    let reads = 0;
    const diagnostics = resolver({
      identities: [user('42'), null],
      pages: [{ sameOrigin: true, [control]: true }],
      onRead(options) {
        if (++reads === 2) options.diagnostics.push('身份接口 /api/user/me（当前会话）：HTTP 401');
      },
    });
    const rejected = await diagnostics.reader.wait({
      loginUrl: 'https://site.test/login',
      identitySource: { endpoint: '/api/user/me' },
    });
    assert.equal(rejected.status, 'pending', control);
    assert.equal(rejected.reason, 'session_probe_rejected', control);
    assert.equal(rejected.identity, undefined, control);
    assert.equal(diagnostics.identityReads(), 2, control);
  }
});

test('login state: a missing re-read cannot turn a stale logout control into confirmed login', async () => {
  const fixture = resolver({
    identities: [user('42'), null],
    pages: [{ sameOrigin: true, logoutControl: true }],
  });
  const state = await fixture.reader.wait({}, { timeoutMs: 600 });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'identity_unstable');
  assert.equal(state.identity, undefined);
  assert.ok(fixture.identityReads() >= 2);
});

test('login state: an identity disagreement cannot be replaced by a stale logout control after a missing read', async () => {
  const detail = '网站接口返回的当前账号与页面个人资料不同，等待页面更新';
  const fixture = resolver({
    identities: [{ source: 'api', identityPending: detail }, null],
    pages: [{ sameOrigin: true, logoutControl: true }],
  });
  const state = await fixture.reader.wait({}, { timeoutMs: 600 });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'identity_sources_disagree');
  assert.equal(state.detail, detail);
  assert.equal(state.identity, undefined);
  assert.ok(fixture.identityReads() >= 2);
});

test('login state: page success without live identity remains usable and never supplies cached account details', async () => {
  for (const [control, reason] of pageSuccessControls) {
    for (const identity of [null, user('42', 'storage')]) {
      const fixture = resolver({
        identities: [identity],
        pages: [{ sameOrigin: true, [control]: true }],
      });
      const state = await fixture.reader.wait({});
      assert.equal(state.status, 'authenticated', control);
      assert.equal(state.reason, reason, control);
      assert.equal(state.identity, undefined, control);
      assert.equal(fixture.identityReads(), 1, control);
      assert.equal(fixture.now(), 0, control);
    }
    const reader = new LoginStateResolver({
      readPage: () => ({ sameOrigin: true, [control]: true }),
    });
    const state = await reader.wait({});
    assert.equal(state.status, 'authenticated', control);
    assert.equal(state.reason, reason, control);
    assert.equal(state.identity, undefined, control);
  }
});

test('login state: redirects, cached users, balance and display names cannot prove login', async () => {
  for (const identities of [
    [user('42', 'storage'), user('42', 'storage')],
    [{ source: 'api', displayName: 'Current User' }],
    [null],
  ]) {
    const fixture = resolver({
      identities,
      pages: [{ sameOrigin: true, navigated: true, balance: '$500', checkinMethod: 'api' }],
    });
    const state = await fixture.reader.wait({}, { timeoutMs: 600 });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'success_evidence_missing');
  }
});

test('login state: a failed or changing re-read cannot reuse earlier identity evidence', async () => {
  for (const identities of [
    [user('42'), null],
    [user('42'), user('43'), user('44')],
    [{ source: 'api', username: 'first' }, { source: 'api', username: 'second' }, null],
  ]) {
    const fixture = resolver({ identities });
    const state = await fixture.reader.wait({}, { timeoutMs: 600 });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'identity_unstable');
  }
});

test('login state: a later disagreement keeps its precise cause instead of an earlier incomplete sample', async () => {
  const detail = '网站返回的当前账号与页面个人资料不同，等待页面更新';
  const fixture = resolver({
    identities: [user('42'), { source: 'api', identityPending: detail }],
  });
  const state = await fixture.reader.wait({}, { timeoutMs: 600 });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'identity_sources_disagree');
  assert.equal(state.detail, detail);
  assert.equal(state.identity, undefined);
});

test('login state: updated personal details can resolve a temporary account disagreement', async () => {
  const fixture = resolver({
    identities: [
      { source: 'api', identityPending: '网站返回的当前账号与页面个人资料不同，等待页面更新' },
      user('42'),
      user('42'),
    ],
  });
  const state = await fixture.reader.wait({});
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_api_identity');
  assert.equal(state.identity.userId, '42');
});

test('login state: name-only sites can confirm complete stable login identifiers', async () => {
  const identity = { source: 'visible', email: 'person@example.test' };
  const fixture = resolver({ identities: [identity, { ...identity }] });
  const state = await fixture.reader.wait({});
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_page_identity');
});

test('login state: authorization, verification, completion and login errors outrank success controls', () => {
  for (const [page, status, reason] of [
    [{ sameOrigin: false }, 'pending', 'oauth_pending'],
    [{ secondFactor: '二次验证验证码' }, 'blocked', 'second_factor_pending'],
    [{ challenge: { kind: 'Turnstile' } }, 'blocked', 'challenge_pending'],
    [{ completionRequired: true }, 'blocked', 'account_completion_required'],
    [{ loginError: 'Invalid credentials' }, 'failed', 'login_rejected'],
    [{ loginForm: true }, 'pending', 'login_form_visible'],
  ]) {
    const state = classifyLoginState(
      { sameOrigin: true, logoutControl: true, successIndicator: true, ...page },
      [user('42'), user('42')],
    );
    assert.equal(state.status, status);
    assert.equal(state.reason, reason);
  }
  const conflict = classifyLoginState({ sameOrigin: true, logoutControl: true }, [
    { source: 'api', identityConflict: 'multiple user IDs' },
  ]);
  assert.equal(conflict.status, 'failed');
  assert.equal(conflict.reason, 'identity_conflict');
  const changing = classifyLoginState({ sameOrigin: true, logoutControl: true }, [
    user('42'),
    user('43'),
  ]);
  assert.equal(changing.status, 'pending');
  assert.equal(changing.reason, 'identity_unstable');
});

test('login state: a verification step appearing during an identity request still prevents success', async () => {
  const fixture = resolver({
    identities: [user('42'), user('42')],
    pages: [
      { sameOrigin: true },
      { sameOrigin: true },
      { sameOrigin: true },
      { sameOrigin: true, secondFactor: '二次验证验证码', logoutControl: true },
    ],
  });
  const state = await fixture.reader.wait({});
  assert.equal(state.status, 'blocked');
  assert.equal(state.reason, 'second_factor_pending');
  assert.equal(fixture.identityReads(), 2);
});

test('login state: returning to the login form breaks the sequence of current-user reads', async () => {
  const ready = { sameOrigin: true };
  for (const pages of [
    [ready, ready, { ...ready, loginForm: true }, ready],
    [ready, { ...ready, loginForm: true }, ready],
  ]) {
    const fixture = resolver({
      identities: [user('42'), user('42'), user('43'), user('43')],
      pages,
    });
    const state = await fixture.reader.wait({}, { timeoutMs: 1800 });
    assert.equal(state.status, 'authenticated');
    assert.equal(state.identity.userId, '43');
    assert.equal(fixture.identityReads(), 4);
  }
});

test('login state: a form appearing during a read is actionable without retaining the old profile', async () => {
  const ready = { sameOrigin: true };
  const fixture = resolver({
    identities: [user('42')],
    pages: [ready, { ...ready, loginForm: true }, ready],
  });
  const state = await fixture.reader.wait({}, { stopOnLoginForm: true });
  assert.equal(state.reason, 'login_form_visible');
  assert.equal(state.identity, undefined);
  assert.equal(fixture.identityReads(), 1);
});

test('login state: a verification screen interrupts even a pending identity read', async () => {
  const ready = { sameOrigin: true };
  const fixture = resolver({
    identities: [{ identityPending: '页面正在更新' }, user('42'), user('42')],
    pages: [ready, { ...ready, secondFactor: '邮箱验证' }, ready],
  });
  const state = await fixture.reader.wait({});
  assert.equal(state.status, 'blocked');
  assert.equal(state.reason, 'second_factor_pending');
  assert.equal(fixture.identityReads(), 1);
});

test('login state: a stale success control cannot confirm a missing second sample', () => {
  for (const [control] of pageSuccessControls) {
    const state = classifyLoginState({ sameOrigin: true, [control]: true }, [user('42'), null]);
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'identity_unstable');
    assert.equal(state.identity, undefined);
  }
});

test('login state: a visible login form avoids probes and waiting while an established page is immediate', async () => {
  const loggedOut = resolver({
    identities: [user('42')],
    pages: [{ sameOrigin: true, loginForm: true }],
  });
  const first = await loggedOut.reader.wait({}, { stopOnLoginForm: true });
  assert.equal(first.reason, 'login_form_visible');
  assert.equal(loggedOut.now(), 0);
  assert.equal(loggedOut.identityReads(), 0);
  const loggedIn = resolver({ pages: [{ sameOrigin: true, logoutControl: true }] });
  const second = await loggedIn.reader.wait({});
  assert.equal(second.status, 'authenticated');
  assert.equal(loggedIn.now(), 0);
  assert.equal(loggedIn.identityReads(), 1);
});

test('login state: an account shell with a remaining login link still verifies two fresh current-user responses', async () => {
  const fixture = resolver({
    identities: [user('42'), user('42')],
    pages: [
      {
        sameOrigin: true,
        loginEntry: true,
        accountShellVisible: true,
        accountShellSource: 'Current user account controls',
      },
    ],
  });
  const state = await fixture.reader.wait({}, { stopOnLoginForm: true });
  assert.equal(state.status, 'authenticated');
  assert.equal(state.reason, 'stable_api_identity');
  assert.equal(state.identity.userId, '42');
  assert.equal(fixture.identityReads(), 2);
});

test('login state: every site reads the live session even when a real login entry remains visible without a known account shell', async () => {
  for (const loginUrl of ['https://site.test/login', 'https://unknown-new.test/auth/login']) {
    const fixture = resolver({
      identities: [
        { ...user('42'), endpoint: '/api/user/self' },
        { ...user('42'), endpoint: '/api/user/self' },
      ],
      pages: [{ sameOrigin: true, loginEntry: true }],
    });
    const state = await fixture.reader.wait({ loginUrl }, { stopOnLoginForm: true });
    assert.equal(state.status, 'authenticated', loginUrl);
    assert.equal(state.reason, 'stable_api_identity');
    assert.equal(state.identity.userId, '42');
    assert.match(state.detail, /\/api\/user\/self/);
    assert.equal(fixture.identityReads(), 2);
  }
});

test('login state: a visible login entry includes its matched label and same-origin path', () => {
  const state = classifyLoginState({
    sameOrigin: true,
    loginEntry: true,
    loginEntrySource: '登录 /auth/login',
  });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'login_entry_visible');
  assert.equal(state.detail, '页面仍显示登录入口，等待本站更新登录状态（登录 /auth/login）');
});

test('login state: a visible login entry without a source preserves its original detail', () => {
  for (const source of [{}, { loginEntrySource: '' }]) {
    const state = classifyLoginState({ sameOrigin: true, loginEntry: true, ...source });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'login_entry_visible');
    assert.equal(state.detail, '页面仍显示登录入口，等待本站更新登录状态');
  }
});

test('login state: personal navigation without identity reports the remaining login entry source', () => {
  const state = classifyLoginState({
    sameOrigin: true,
    accountShellVisible: true,
    accountShellSource: '本站个人资料导航',
    loginEntry: true,
    loginEntrySource: '登录 /auth/login',
  });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'account_shell_unverified');
  assert.equal(
    state.detail,
    '本站个人资料导航已显示，但尚未读取当前账号，仍需核验当前会话和账号身份；页面同时显示登录入口（登录 /auth/login）',
  );
  assert.equal(state.identity, undefined);
});

test('login state: account shell diagnostics support missing sources and no remaining login entry', () => {
  for (const sources of [{}, { loginEntrySource: '' }]) {
    const state = classifyLoginState({
      sameOrigin: true,
      accountShellVisible: true,
      loginEntry: true,
      ...sources,
    });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'account_shell_unverified');
    assert.equal(
      state.detail,
      '当前账号区域已显示，但尚未读取当前账号，仍需核验当前会话和账号身份；页面同时显示登录入口',
    );
  }
  const state = classifyLoginState({
    sameOrigin: true,
    accountShellVisible: true,
    accountShellSource: '本站个人资料导航',
    loginEntrySource: '登录 /auth/login',
  });
  assert.equal(state.reason, 'account_shell_unverified');
  assert.equal(
    state.detail,
    '本站个人资料导航已显示，但尚未读取当前账号，仍需核验当前会话和账号身份',
  );
});

test('login state: account shell and remaining login entry cannot replace rejected identity samples', () => {
  const detail = '当前用户接口拒绝当前会话；不采用页面保留的旧身份';
  const state = classifyLoginState(
    {
      sameOrigin: true,
      accountShellVisible: true,
      accountShellSource: '本站个人资料导航',
      loginEntry: true,
      loginEntrySource: '登录 /auth/login',
    },
    [user('42'), { source: 'api', sessionRejected: true, identityPending: detail }],
  );
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'session_probe_rejected');
  assert.equal(state.detail, detail);
  assert.equal(state.identity, undefined);
});

test('login state: remaining login entries cannot replace the configured interface failure cause', async () => {
  for (const accountShellVisible of [true, false]) {
    for (const [diagnostic, reason] of [
      ['HTTP 401', 'session_probe_rejected'],
      ['HTTP 403', 'session_probe_rejected'],
      ['HTTP 503', 'identity_api_unavailable'],
    ]) {
      const fixture = resolver({
        identities: [null],
        pages: [
          {
            sameOrigin: true,
            accountShellVisible,
            accountShellSource: '本站个人资料导航',
            loginEntry: true,
            loginEntrySource: '登录 /auth/login',
          },
        ],
        onRead(options) {
          options.diagnostics.push(`身份接口 /api/user/me（当前会话）：${diagnostic}`);
        },
      });
      const state = await fixture.reader.wait(
        {
          loginUrl: 'https://site.test/login',
          identitySource: { endpoint: '/api/user/me' },
        },
        { stopOnLoginForm: true, timeoutMs: 600 },
      );
      assert.equal(state.status, 'pending', diagnostic);
      assert.equal(state.reason, reason, diagnostic);
      assert.ok(state.detail.includes(diagnostic));
      assert.equal(state.identity, undefined);
      if (accountShellVisible && diagnostic === 'HTTP 503') {
        assert.match(state.detail, /本站个人资料导航已显示，但尚未读取当前账号/);
        assert.match(state.detail, /登录 \/auth\/login/);
      }
    }
  }
});

test('login state: a real login form still interrupts after an identity interface timeout', async () => {
  const fixture = resolver({
    identities: [null],
    pages: [
      { sameOrigin: true, accountShellVisible: true, loginEntry: true },
      { sameOrigin: true, loginForm: true },
    ],
    onRead(options) {
      options.diagnostics.push('身份接口 /api/user/me（当前会话）：请求超时');
    },
  });
  const state = await fixture.reader.wait(
    {
      loginUrl: 'https://site.test/login',
      identitySource: { endpoint: '/api/user/me' },
    },
    { stopOnLoginForm: true, timeoutMs: 600 },
  );
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'login_form_visible');
  assert.equal(state.detail, '页面仍显示登录表单，尚未完成登录');
  assert.equal(fixture.identityReads(), 1);
  assert.equal(fixture.now(), 0);
});

test('login state: a real login entry is actionable only after reading a session with no current identity', async () => {
  const fixture = resolver({
    identities: [null],
    pages: [{ sameOrigin: true, loginEntry: true }],
  });
  const state = await fixture.reader.wait({}, { stopOnLoginForm: true, timeoutMs: 600 });
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'login_entry_visible');
  assert.ok(fixture.identityReads() > 0);
});

test('login state: a remaining login entry cannot hide an interrupted or changing current-user identity', async () => {
  for (const identities of [
    [user('42'), null],
    [user('42'), user('43'), user('44')],
  ]) {
    const fixture = resolver({
      identities,
      pages: [{ sameOrigin: true, loginEntry: true }],
    });
    const state = await fixture.reader.wait({}, { stopOnLoginForm: true, timeoutMs: 600 });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'identity_unstable');
    assert.ok(fixture.identityReads() >= 2);
  }
});

test('login state: account shell text, cached users and an interrupted fresh read never establish a session', async () => {
  for (const identities of [[null], [user('42', 'storage')], [user('42'), null]]) {
    const fixture = resolver({
      identities,
      pages: [{ sameOrigin: true, accountShellVisible: true }],
    });
    const state = await fixture.reader.wait({}, { timeoutMs: 600 });
    assert.equal(state.status, 'pending');
    assert.equal(
      state.reason,
      identities[0]?.source === 'api' ? 'identity_unstable' : 'account_shell_unverified',
    );
    assert.equal(state.identity, undefined);
  }
});

test('login state: configured identity endpoint failures preserve their cause and remain pending', async () => {
  const site = {
    loginUrl: 'https://site.test/login',
    identitySource: { endpoint: '/api/user/me' },
  };
  for (const [diagnostic, reason] of [
    ['当前页面没有可用的会话 Token（存储键 auth-token）', 'session_token_missing'],
    ['HTTP 401', 'session_probe_rejected'],
    ['HTTP 403', 'session_probe_rejected'],
    ['HTTP 403；返回 HTML 页面，可能是访问验证或登录页', 'identity_api_unavailable'],
    ['HTTP 503', 'identity_api_unavailable'],
    ['返回 HTML 页面，可能是访问验证或登录页', 'identity_api_unavailable'],
    ['请求失败或被站点访问校验拦截', 'identity_api_unavailable'],
    ['请求超时', 'identity_api_unavailable'],
    ['响应发生跳转，未采用身份', 'identity_api_unavailable'],
    ['未返回有效的当前用户字段', 'identity_response_unusable'],
    ['JSON / CBOR 用户资料解析失败', 'identity_response_unusable'],
  ]) {
    const diagnostics = [];
    const fixture = resolver({
      identities: [null],
      pages: [{ sameOrigin: true, accountShellVisible: true }],
      onRead(options) {
        options.diagnostics.push(`身份接口 /api/user/me（当前会话）：${diagnostic}`);
      },
    });
    const state = await fixture.reader.wait(site, { timeoutMs: 600, diagnostics });
    assert.equal(state.status, 'pending', diagnostic);
    assert.equal(state.reason, reason, diagnostic);
    assert.ok(state.detail.includes(diagnostic));
    assert.equal(state.identity, undefined);
    assert.ok(diagnostics.some((message) => message.endsWith(diagnostic)));
  }
});

test('login state: guessed or foreign endpoint errors cannot replace the configured identity cause', async () => {
  for (const [site, diagnostic] of [
    [{ loginUrl: 'https://site.test/login' }, '身份接口 /api/user/self（当前会话）：HTTP 401'],
    [
      {
        loginUrl: 'https://site.test/login',
        identitySource: { endpoint: '/backend/current-user' },
      },
      '身份接口 /api/user/self（当前会话）：HTTP 401',
    ],
    [
      {
        loginUrl: 'https://site.test/login',
        identitySource: { endpoint: 'https://identity.site.test/api/user/me' },
      },
      '身份接口 https://foreign.test/api/user/me（本站 Token）：HTTP 401',
    ],
  ]) {
    const fixture = resolver({
      identities: [null],
      onRead(options) {
        options.diagnostics.push(diagnostic);
      },
    });
    const state = await fixture.reader.wait(site, { timeoutMs: 600 });
    assert.equal(state.status, 'pending');
    assert.equal(state.reason, 'success_evidence_missing');
  }
});

test('login state: progress diagnostics need only push and preserve the configured probe failure', async () => {
  const messages = [];
  const diagnostics = {
    push(message) {
      messages.push(message);
    },
  };
  const fixture = resolver({
    identities: [null],
    pages: [{ sameOrigin: true, accountShellVisible: true }],
    onRead(options) {
      options.diagnostics.push('身份接口 /api/user/me（当前会话）：HTTP 401');
    },
  });
  const state = await fixture.reader.wait(
    {
      loginUrl: 'https://site.test/login',
      identitySource: { endpoint: '/api/user/me' },
    },
    { timeoutMs: 600, diagnostics },
  );
  assert.equal(state.status, 'pending');
  assert.equal(state.reason, 'session_probe_rejected');
  assert.ok(messages.length > 0);
  assert.ok(messages.every((message) => message.endsWith('HTTP 401')));
});

test('login state: each wait reports a repeated missing identity diagnostic once', async () => {
  const diagnostic = '尚未收到网站返回的当前用户资料，本站也未保存读取地址；不会猜测接口地址';
  const diagnostics = [];
  const fixture = resolver({
    identities: [null],
    onRead(options) {
      options.diagnostics.push(diagnostic);
      options.diagnostics.push(diagnostic);
    },
  });
  const first = await fixture.reader.wait({}, { timeoutMs: 900, diagnostics });
  assert.equal(first.reason, 'success_evidence_missing');
  assert.equal(fixture.identityReads(), 3);
  assert.deepEqual(diagnostics, [diagnostic]);

  const second = await fixture.reader.wait({}, { timeoutMs: 900, diagnostics });
  assert.equal(second.reason, 'success_evidence_missing');
  assert.equal(fixture.identityReads(), 6);
  assert.deepEqual(diagnostics, [diagnostic, diagnostic]);
});

test('login state: new diagnostics remain ordered and repeated probe reasons remain available', async () => {
  const diagnostics = [];
  const first = '身份接口 /api/user/me（当前会话）：HTTP 503';
  const second = '身份接口 /api/user/me（当前会话）：未返回有效的当前用户字段';
  let reads = 0;
  const fixture = resolver({
    identities: [null],
    pages: [{ sameOrigin: true, accountShellVisible: true }],
    onRead(options) {
      options.diagnostics.push(reads++ === 0 ? first : second);
    },
  });
  const state = await fixture.reader.wait(
    {
      loginUrl: 'https://site.test/login',
      identitySource: { endpoint: '/api/user/me' },
    },
    { timeoutMs: 1200, diagnostics },
  );
  assert.equal(fixture.identityReads(), 4);
  assert.deepEqual(diagnostics, [first, second]);
  assert.equal(state.reason, 'identity_response_unusable');
  assert.ok(state.detail.includes(second));
});
