const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const esbuild = require('esbuild');

const bundle = esbuild.buildSync({
  stdin: {
    contents: `
      export { checkinRules } from './output/rust/checkin-rules.js';
      export { classifyLoginState, LoginStateResolver } from './src/shared/login-state.js';
    `,
    resolveDir: path.resolve(__dirname, '..'),
  },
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
const { checkinRules, classifyLoginState, LoginStateResolver } = moduleObject.exports;
const rules = checkinRules();
const reasons = {
  oauthPending: 0,
  secondFactorPending: 1,
  challengePending: 2,
  accountCompletionRequired: 3,
  loginRejected: 4,
  loginFormVisible: 5,
  identitySourcesDisagree: 6,
  identityConflict: 7,
  stableApiIdentity: 8,
  identityUnstable: 9,
  identityVerifying: 10,
  pageControls: 11,
  networkPageIdentity: 12,
  stablePageIdentity: 13,
  sessionProbeRejected: 14,
  successIndicator: 15,
  logoutControl: 16,
  checkinControl: 17,
  accountShellUnverified: 18,
  loginEntryVisible: 19,
  successEvidenceMissing: 20,
  sessionTokenMissing: 21,
  identityResponseUnusable: 22,
  identityApiUnavailable: 23,
  none: 0xffffffff,
};
const user = (userId, properties = {}) => ({ source: 'api', userId, ...properties });
const flags = (value, length) => Array.from({ length }, (_, index) => !!(value & (1 << index)));

function expectedLoginState(values) {
  const [
    sameOrigin,
    secondFactor,
    challenge,
    completionRequired,
    loginError,
    loginForm,
    identityPending,
    identityConflict,
    stable,
    previousIdentity,
    currentIdentity,
    repeatedRead,
  ] = values;
  if (!sameOrigin) return reasons.oauthPending;
  if (secondFactor) return reasons.secondFactorPending;
  if (challenge) return reasons.challengePending;
  if (completionRequired) return reasons.accountCompletionRequired;
  if (loginError) return reasons.loginRejected;
  if (loginForm) return reasons.loginFormVisible;
  if (identityPending) return reasons.identitySourcesDisagree;
  if (identityConflict) return reasons.identityConflict;
  if (stable) return reasons.stableApiIdentity;
  if (previousIdentity || (currentIdentity && repeatedRead)) return reasons.identityUnstable;
  if (currentIdentity) return reasons.identityVerifying;
  return reasons.pageControls;
}

function waitAction(properties = {}) {
  const state = {
    afterIdentity: false,
    status: 0,
    reason: reasons.successEvidenceMissing,
    lastIdentityReason: reasons.none,
    lastProbeReason: reasons.none,
    stopOnLoginForm: false,
    identityReader: true,
    loginForm: false,
    deadlineReached: false,
    successControls: false,
    ...properties,
  };
  return rules.login_wait_action(
    state.afterIdentity,
    state.status,
    state.reason,
    state.lastIdentityReason,
    state.lastProbeReason,
    state.stopOnLoginForm,
    state.identityReader,
    state.loginForm,
    state.deadlineReached,
    state.successControls,
  );
}

function fixture({ identities, pages, readMs = 0 }) {
  let now = 0;
  let pageReads = 0;
  const identityReads = [];
  const sleeps = [];
  const reader = new LoginStateResolver({
    readPage: () => pages[Math.min(pageReads++, pages.length - 1)],
    readIdentity: async () => {
      identityReads.push(now);
      now += readMs;
      return identities[Math.min(identityReads.length - 1, identities.length - 1)];
    },
    now: () => now,
    sleep: async (duration) => {
      sleeps.push(duration);
      now += duration;
    },
  });
  return { reader, identityReads, sleeps, now: () => now };
}

test('rust login state: the twelve-boolean ABI preserves every priority combination', () => {
  assert.equal(rules.login_state.length, 12);
  for (let combination = 0; combination < 4096; combination++) {
    const values = flags(combination, 12);
    assert.equal(rules.login_state(...values), expectedLoginState(values), `${combination}`);
  }
});

test('rust login state: page controls have one ordered winner without overriding identity', () => {
  const orderedReasons = [
    reasons.successIndicator,
    reasons.logoutControl,
    reasons.checkinControl,
    reasons.accountShellUnverified,
    reasons.loginEntryVisible,
  ];
  for (let combination = 0; combination < 32; combination++) {
    const controls = flags(combination, 5);
    const winner = controls.indexOf(true);
    const expected = winner < 0 ? reasons.successEvidenceMissing : orderedReasons[winner];
    assert.equal(rules.login_page_evidence(...controls), expected, `${combination}`);
    assert.equal(
      rules.login_state_evidence(reasons.pageControls, false, false, false, ...controls),
      expected,
      `${combination}`,
    );
    for (const state of [
      reasons.identityConflict,
      reasons.identityUnstable,
      reasons.identityVerifying,
    ])
      assert.equal(rules.login_state_evidence(state, false, false, false, ...controls), state);
  }
});

test('rust login state: selected identity evidence retains rejection and corroboration precedence', () => {
  for (let combination = 0; combination < 8; combination++) {
    const [sessionRejected, pageCorroborated, apiIdentity] = flags(combination, 3);
    const controls = [true, true, true, true, true];
    assert.equal(
      rules.login_state_evidence(
        reasons.identitySourcesDisagree,
        sessionRejected,
        pageCorroborated,
        apiIdentity,
        ...controls,
      ),
      sessionRejected ? reasons.sessionProbeRejected : reasons.identitySourcesDisagree,
    );
    assert.equal(
      rules.login_state_evidence(
        reasons.stableApiIdentity,
        false,
        pageCorroborated,
        apiIdentity,
        ...controls,
      ),
      pageCorroborated
        ? reasons.networkPageIdentity
        : apiIdentity
          ? reasons.stableApiIdentity
          : reasons.stablePageIdentity,
    );
  }
});

test('rust login state: configured probe causes preserve their original priority', () => {
  const orderedReasons = [
    reasons.sessionTokenMissing,
    reasons.sessionProbeRejected,
    reasons.identityResponseUnusable,
    reasons.identityApiUnavailable,
  ];
  for (let combination = 0; combination < 16; combination++) {
    const causes = flags(combination, 4);
    const winner = causes.indexOf(true);
    assert.equal(
      rules.login_probe_reason(...causes) >>> 0,
      winner < 0 ? reasons.none : orderedReasons[winner],
    );
  }
});

test('rust login state: form observations clear samples and remembered identity outranks bare controls', () => {
  for (let reason = 0; reason <= reasons.identityApiUnavailable; reason++) {
    for (let combination = 0; combination < 8; combination++) {
      const [authenticated, identity, remembered] = flags(combination, 3);
      const expected =
        reason === reasons.loginFormVisible ? 1 : authenticated && !identity && remembered ? 2 : 0;
      assert.equal(
        rules.login_observed_state(reason, authenticated, identity, remembered),
        expected,
      );
    }
  }
  for (let combination = 0; combination < 8; combination++) {
    const [previousIdentity, currentIdentity, identityPending] = flags(combination, 3);
    assert.equal(
      rules.login_sample_update(previousIdentity, currentIdentity, identityPending),
      Number(previousIdentity) | (Number(currentIdentity || identityPending) << 1),
    );
  }
});

test('rust login state: blocked pages and rejected sessions interrupt before a new identity read', () => {
  for (let status = 0; status < 4; status++) {
    for (let reason = 0; reason <= reasons.identityApiUnavailable; reason++) {
      for (const stopOnLoginForm of [false, true]) {
        const expected =
          status === 2 ||
          status === 3 ||
          reason === reasons.oauthPending ||
          reason === reasons.sessionProbeRejected ||
          (stopOnLoginForm && reason === reasons.loginFormVisible);
        assert.equal(!!rules.login_wait_interrupted(status, reason, stopOnLoginForm), expected);
      }
    }
  }
});

test('rust login state: the wait decisions preserve probe, sample and deadline priority', () => {
  const cases = [
    [{}, 2],
    [{ status: 1 }, 2],
    [{ status: 1, identityReader: false }, 1],
    [{ status: 1, deadlineReached: true }, 1],
    [{ identityReader: false }, 0],
    [{ loginForm: true, reason: reasons.loginFormVisible }, 0],
    [{ deadlineReached: true }, 1],
    [{ deadlineReached: true, lastIdentityReason: reasons.identityVerifying }, 5],
    [{ deadlineReached: true, lastIdentityReason: reasons.identitySourcesDisagree }, 6],
    [{ deadlineReached: true, lastProbeReason: reasons.identityApiUnavailable }, 7],
    [
      {
        deadlineReached: true,
        reason: reasons.accountShellUnverified,
        lastProbeReason: reasons.identityApiUnavailable,
      },
      8,
    ],
    [
      {
        deadlineReached: true,
        reason: reasons.loginEntryVisible,
        lastProbeReason: reasons.sessionTokenMissing,
      },
      7,
    ],
    [{ afterIdentity: true, status: 1, lastProbeReason: reasons.sessionProbeRejected }, 3],
    [{ afterIdentity: true, status: 1 }, 1],
    [{ afterIdentity: true, reason: reasons.identityVerifying }, 256],
    [{ afterIdentity: true, reason: reasons.identityUnstable }, 256],
    [{ afterIdentity: true, reason: reasons.identitySourcesDisagree }, 256],
    [{ afterIdentity: true, reason: reasons.identityVerifying, successControls: true }, 260],
    [
      {
        afterIdentity: true,
        reason: reasons.identityVerifying,
        successControls: true,
        deadlineReached: true,
      },
      260,
    ],
    [{ afterIdentity: true, reason: reasons.identityVerifying, deadlineReached: true }, 261],
    [{ afterIdentity: true, reason: reasons.identityUnstable, deadlineReached: true }, 261],
    [
      {
        afterIdentity: true,
        reason: reasons.identitySourcesDisagree,
        lastIdentityReason: reasons.identityUnstable,
        deadlineReached: true,
      },
      262,
    ],
    [{ afterIdentity: true, reason: reasons.loginEntryVisible, stopOnLoginForm: true }, 1],
    [
      {
        afterIdentity: true,
        reason: reasons.loginEntryVisible,
        stopOnLoginForm: true,
        lastIdentityReason: reasons.identitySourcesDisagree,
      },
      0,
    ],
    [
      {
        afterIdentity: true,
        reason: reasons.loginEntryVisible,
        stopOnLoginForm: true,
        lastProbeReason: reasons.identityApiUnavailable,
      },
      0,
    ],
  ];
  for (const [properties, expected] of cases)
    assert.equal(waitAction(properties), expected, JSON.stringify(properties));
});

test('rust login state: current-user stability still outranks every visible success control', () => {
  const page = {
    sameOrigin: true,
    successIndicator: true,
    logoutControl: true,
    checkinControl: true,
    accountShellVisible: true,
    loginEntry: true,
  };
  for (const [samples, reason, status] of [
    [[], 'success_indicator', 'authenticated'],
    [[user('42')], 'identity_verifying', 'pending'],
    [[user('42'), null], 'identity_unstable', 'pending'],
    [[user('42'), user('43')], 'identity_unstable', 'pending'],
    [[user('42'), user('42')], 'stable_api_identity', 'authenticated'],
    [
      [user('42'), user('42', { pageCorroborated: true })],
      'network_page_identity',
      'authenticated',
    ],
    [[user('42'), user('42', { sessionRejected: true })], 'session_probe_rejected', 'pending'],
  ]) {
    const state = classifyLoginState(page, samples);
    assert.equal(state.reason, reason);
    assert.equal(state.status, status);
  }
});

test('rust login state: controls accelerate the second independent read without changing poll timing', async () => {
  for (const control of [null, 'successIndicator', 'logoutControl', 'checkinControl']) {
    const page = { sameOrigin: true, ...(control ? { [control]: true } : {}) };
    const scenario = fixture({ identities: [user('42'), user('42')], pages: [page] });
    const state = await scenario.reader.wait({});
    assert.equal(state.reason, 'stable_api_identity');
    assert.deepEqual(scenario.identityReads, control ? [0, 0] : [0, 300]);
    assert.deepEqual(scenario.sleeps, control ? [] : [300]);
  }
});

test('rust login state: exhausting the deadline never converts a single sample into authentication', async () => {
  const scenario = fixture({
    identities: [user('42')],
    pages: [{ sameOrigin: true, successIndicator: true }],
    readMs: 300,
  });
  const state = await scenario.reader.wait({}, { timeoutMs: 300 });
  assert.equal(state.reason, 'identity_unstable');
  assert.equal(state.identity, undefined);
  assert.deepEqual(scenario.identityReads, [0]);
  assert.deepEqual(scenario.sleeps, []);
  assert.equal(scenario.now(), 300);
});

test('rust login state: a blocked screen after an identity read wins before remembered failure', async () => {
  const scenario = fixture({
    identities: [user('42'), { identityPending: '网站当前身份仍在更新' }],
    pages: [
      { sameOrigin: true },
      { sameOrigin: true },
      { sameOrigin: true },
      { sameOrigin: true, secondFactor: '邮箱验证', successIndicator: true },
    ],
  });
  const state = await scenario.reader.wait({});
  assert.equal(state.reason, 'second_factor_pending');
  assert.equal(state.status, 'blocked');
  assert.deepEqual(scenario.identityReads, [0, 300]);
});
