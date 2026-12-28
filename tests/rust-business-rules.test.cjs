const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);

test('Rust login rules decide credential requirements and usable identity', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.checkin_login_requirement(6, true, false, false, false, false, false), 0);
  assert.equal(rules.checkin_login_requirement(1, true, false, false, false, false, false), 3);
  assert.equal(rules.checkin_login_requirement(2, true, false, false, false, false, false), 4);
  assert.equal(rules.checkin_login_requirement(4, true, false, false, false, false, false), 6);
  assert.equal(rules.checkin_login_requirement(9, true, true, true, true, true, true), 1);
  assert.equal(!!rules.can_use_checkin_identity(6, false, false, false), false);
  assert.equal(!!rules.can_use_checkin_identity(6, true, false, false), true);
  assert.equal(!!rules.can_use_checkin_identity(1, false, false, false), true);
  const { accountService } = await load('src/modules/accounts/service.js');
  assert.equal(accountService.loginRequirements('unknown', { username: 'alice' }).ok, false);
  assert.equal(accountService.canUseCheckinIdentity('unknown', {}), false);
});

test('Rust identity rules permit missing IDs but stop on conflicting or unverified evidence', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  const confirmed = 1;
  const mismatch = 2;
  const unknown = 0;
  assert.equal(rules.account_match(true, false, true, false, false, false, true, true), confirmed);
  assert.equal(rules.account_match(true, false, true, true, false, false, true, true), mismatch);
  assert.equal(rules.account_match(true, true, true, false, false, false, true, true), mismatch);
  assert.equal(rules.account_match(false, false, true, false, false, false, true, true), unknown);
  assert.equal(!!rules.stable_identity(true, false, false, false, true), true);
  assert.equal(!!rules.stable_identity(true, false, false, true, true), false);
  assert.equal(!!rules.stable_identity(true, true, false, false, true), false);
});

test('Rust direct check-in rules start once and disable repeated unsupported attempts', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const { withRustF64 } = await load('src/shared/rust-buffer.js');
  const rules = checkinRules();
  assert.equal(
    !!rules.can_start_direct_checkin(true, false, false, true, true, false, 1, false, 0, 100),
    true,
  );
  assert.equal(
    !!rules.can_start_direct_checkin(true, false, false, true, true, false, 2, false, 0, 100),
    false,
  );
  assert.equal(
    !!rules.can_start_direct_checkin(true, false, false, true, true, true, 1, false, 0, 100),
    false,
  );
  assert.equal(
    !!rules.can_start_direct_checkin(true, false, false, true, true, false, 1, true, 0, 100),
    false,
  );

  const attempt = (verdict, statistics = [0, 0, 0]) =>
    withRustF64(statistics, (rules, pointer, length) => {
      const action = rules.finish_direct_attempt(pointer, verdict, 1000);
      return {
        action,
        statistics: Array.from(new Float64Array(rules.memory.buffer, pointer, length)),
      };
    });
  assert.deepEqual(attempt(0), { action: 0, statistics: [0, 0, 0] });
  assert.deepEqual(attempt(5), { action: 1, statistics: [0, 0, 3] });
  assert.deepEqual(attempt(1), { action: 2, statistics: [1, 0, 1] });
  assert.equal(attempt(1, [2, 0, 1]).statistics[1], 86_401_000);
  assert.equal(attempt(3).statistics[2], 3);
});

test('Rust site flow separates configured, workflow and learned login check-in', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.site_checkin_flow(false, false, false), 0);
  assert.equal(rules.site_checkin_flow(true, false, false), 1);
  assert.equal(rules.site_checkin_flow(false, true, true), 2);
  assert.equal(rules.site_checkin_flow(false, true, false), 0);
});

test('Rust learning progress keeps login evidence, logout reset and login-as-checkin eligibility', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const { withRustU32 } = await load('src/shared/rust-buffer.js');
  const rules = checkinRules();
  const login = [0, 1, 1, 0, 0, 0, 0];
  const profile = [0, 0, 0, 0, 1, 0, 0];
  const logout = [1, 0, 0, 0, 0, 0, 0];
  const pending = [0, 0, 0, 0, 2, 0, 0];
  const navigation = [0, 0, 0, 0, 0, 0, 0];
  const oauth = [0, 0, 0, 1, 0, 0, 0];
  const checkinPage = [0, 0, 0, 0, 0, 1, 0];
  const reward = [0, 0, 0, 0, 0, 1, 2];
  const summarize = (events) =>
    withRustU32([0, 0, 0, 0, 0, 0, 0, ...events.flat()], (rules, pointer, length) => {
      rules.learning_progress(pointer, length, true);
      return Array.from(new Uint32Array(rules.memory.buffer, pointer, 7));
    });
  assert.deepEqual(summarize([login, profile]), [1, 0, 1, 1, 1, 0, 1]);
  assert.deepEqual(summarize([login, navigation]), [0, 0, 1, 0, 1, 0, 0]);
  assert.deepEqual(summarize([oauth, navigation]), [0, 0, 0, 0, 1, 0, 0]);
  assert.deepEqual(summarize([oauth, profile]), [1, 0, 0, 1, 1, 0, 1]);
  assert.deepEqual(summarize([login, profile, checkinPage]), [2, 0, 1, 1, 1, 0, 0]);
  assert.deepEqual(summarize([login, profile, oauth]), [0, 0, 1, 0, 1, 0, 0]);
  assert.deepEqual(summarize([login, profile, pending]), [0, 0, 1, 0, 1, 0, 0]);
  assert.deepEqual(summarize([login, profile, logout]), [0, 0, 0, 0, 0, 1, 0]);
  assert.deepEqual(summarize([pending, reward]), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(summarize([login, reward, profile]), [1, 0, 1, 1, 1, 0, 1]);
  assert.deepEqual(summarize([profile, reward, pending]), [0, 0, 0, 0, 0, 0, 0]);
  for (const newLogin of [login, oauth]) {
    assert.deepEqual(
      summarize([profile, reward, newLogin, profile]),
      summarize([newLogin, profile]),
    );
    assert.deepEqual(
      summarize([profile, reward, logout, newLogin, profile]),
      summarize([newLogin, profile]),
    );
  }
  assert.equal(rules.learning_session_status(100, 1_800_101, 0), 1);
  assert.equal(rules.learning_session_status(100, 1_800_100, 100), 2);
  assert.equal(rules.learning_session_status(100, 1_800_100, 99), 0);
});

test('Learning waits for a confirmed login at the same address and keeps the latest login when events arrive late', async () => {
  const { summarizeLearningProgress, findLatestLearningLogin } = await load(
    'src/modules/learning/progress.js',
  );
  const readers = {
    eventPath: (event) => event.path,
    isLoginPath: () => false,
    isLogoutEvent: () => false,
    isCheckinPath: () => false,
    checkinEvidence: () => 'none',
  };
  const login = [
    { type: 'navigation', path: '/account', at: 1 },
    { type: 'fill', fieldRole: 'password', hasValue: true, path: '/account', at: 2 },
    { type: 'click', loginAction: 'submit', path: '/account', at: 3 },
  ];
  for (let count = 1; count <= login.length; count++) {
    const progress = summarizeLearningProgress(login.slice(0, count), 'both', readers);
    assert.equal(progress.stage, 'login');
    assert.equal(progress.loginAsCheckinAvailable, false);
  }
  const confirmed = [
    ...login,
    { type: 'login-state', status: 'authenticated', path: '/account', at: 5 },
    { type: 'fill', fieldRole: 'password', key: 'Enter', path: '/account', at: 4 },
  ];
  const progress = summarizeLearningProgress(confirmed, 'both', readers);
  assert.equal(progress.stage, 'profile');
  assert.equal(progress.pages, 1);
  assert.equal(progress.actions, 3);
  assert.equal(progress.loginAsCheckinAvailable, true);
  assert.equal(summarizeLearningProgress(confirmed, 'login', readers).stage, 'done');
  assert.equal(
    findLatestLearningLogin([...confirmed, login.at(-1)], readers.checkinEvidence).at,
    4,
  );
  for (const status of ['pending', 'blocked', 'failed']) {
    const interrupted = [...confirmed, { type: 'login-state', status, path: '/account', at: 6 }];
    assert.equal(summarizeLearningProgress(interrupted, 'login', readers).stage, 'login');
    assert.equal(
      summarizeLearningProgress(interrupted, 'both', readers).loginAsCheckinAvailable,
      false,
    );
  }
});

test('Submitting a check-in or draw keeps the confirmed login and ends the learning guide', async () => {
  const { summarizeLearningProgress, findLatestLearningLogin } = await load(
    'src/modules/learning/progress.js',
  );
  for (const evidence of ['action', 'confirmed', 'already']) {
    const submit = { type: 'click', loginAction: 'submit', path: '/daily', at: 3 };
    const readers = {
      eventPath: (event) => event.path,
      isLoginPath: () => false,
      isLogoutEvent: () => false,
      isCheckinPath: (path) => path === '/daily',
      checkinEvidence: (event) => (event === submit ? evidence : 'none'),
    };
    const events = [
      { type: 'click', loginAction: 'oauth', path: '/', at: 1 },
      { type: 'login-state', status: 'authenticated', path: '/account', at: 2 },
      submit,
    ];
    const progress = summarizeLearningProgress(events, 'both', readers);
    assert.equal(progress.stage, 'done');
    assert.equal(progress.signedIn, true);
    assert.equal(progress.checkin, evidence);
    assert.equal(progress.loginAsCheckinAvailable, false);
    assert.equal(findLatestLearningLogin(events, readers.checkinEvidence).at, 1);
    const resumed = summarizeLearningProgress(
      [
        ...events,
        { type: 'login-state', status: 'failed', path: '/daily', at: 4 },
        { type: 'click', loginAction: 'oauth', path: '/', at: 5 },
        { type: 'login-state', status: 'authenticated', path: '/account', at: 6 },
        submit,
      ],
      'both',
      readers,
    );
    assert.equal(resumed.stage, 'profile');
    assert.equal(resumed.checkin, 'none');
    assert.equal(resumed.loginAsCheckinAvailable, true);
  }
});

test('Rust proxy lease rules preserve the active holder and transfer only from its source', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.acquire_proxy_lease(0, 1, false), 2);
  assert.equal(rules.acquire_proxy_lease(1, 2, true), 1);
  assert.equal(rules.acquire_proxy_lease(1, 2, false), 3);
  assert.equal(rules.transfer_proxy_lease(1, 1, 2, true), 4);
  assert.equal(rules.transfer_proxy_lease(1, 1, 2, false), 1);
  assert.equal(rules.release_proxy_lease(1, 2, true), 0);
  assert.equal(rules.release_proxy_lease(1, 2, false), 5);
  assert.equal(rules.recover_proxy_lease(1, true, true), 0);
  assert.equal(rules.recover_proxy_lease(1, false, true), 5);
  assert.equal(!!rules.can_recover_proxy(true, 0, false), false);
});

test('Rust balance rules select the latest usable baseline and count only new rewards', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const { withRustF64 } = await load('src/shared/rust-buffer.js');
  const rules = checkinRules();
  const index = withRustF64(
    [100, 10, 2, 0, 120, 12, 3, 1, 500, 1, 1, 1],
    (rules, pointer, length) => rules.recent_balance_index(pointer, length, 200, 200),
  );
  assert.equal(index, 1);
  assert.equal(!!rules.new_daily_reward(false, 5), true);
  assert.equal(!!rules.new_daily_reward(true, 5), false);
  assert.equal(!!rules.new_daily_reward(false, 0), false);
  assert.equal(rules.manual_reward_baseline(true, 100, 200, false, 5, 0), 1);
  assert.equal(rules.manual_reward_baseline(true, 100, 200, true, 0, 8), 2);
  assert.equal(rules.manual_reward_baseline(false, 0, 200, false, 0, 0), 0);
});

test('Rust slider trajectory keeps drag bounds, final position and probe shape', async () => {
  const { createDragPath, createProbePath } = await load('src/modules/slider/service.js');
  const random = () => 0.5;
  const points = createDragPath(100, 20, 30, 400, 200, random);
  assert.ok(points.length >= 14 && points.length <= 23);
  assert.equal(points.at(-1).x, 120);
  assert.equal(points.at(-1).y, 30);
  assert.ok(points.every((point) => point.x >= 20 && point.x <= 120 && point.delayMs > 0));
  const probe = createProbePath(20, 30, 40, random);
  assert.equal(probe.length, 7);
  assert.equal(probe.at(-1).x, 60);
  assert.ok(probe.every((point) => point.y === 30 && point.delayMs >= 16));
});
