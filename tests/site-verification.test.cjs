const assert = require('node:assert/strict');
const { test } = require('node:test');

async function verificationFixture(t) {
  const { createSliderAutoContent } = await import('../src/modules/slider/content.js');
  const { initializeContentModules } = await import('../src/shared/content-runtime.js');
  const scope = {};
  initializeContentModules({ slider: createSliderAutoContent(scope) });
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  scope.w = async (milliseconds) => {
    assert.ok(milliseconds > 0);
    now += milliseconds;
  };
  scope.x = () => 'current-task';
  scope.Nu = () => null;
  scope.zp = () => false;
  scope.vu = () => false;
  scope.yu = () => false;
  const log = [];
  const unexpectedPrompt = () => assert.fail('No confirmation is needed');
  return {
    scope,
    log,
    onArrival: () => scope.Lu(log, unexpectedPrompt, 1000),
    onLogin: (options) => scope.zu(log, unexpectedPrompt, 1000, options),
    onCheckin: (stopWhenReady) =>
      scope.Vp(log, unexpectedPrompt, 1000, 500, '签到点击', { stopWhenReady }),
  };
}

test('site verification: an ordinary arrival returns immediately without a prompt', async (t) => {
  const { onArrival } = await verificationFixture(t);
  assert.deepEqual(await onArrival(), { detected: false, resolved: true });
  assert.equal(Date.now(), 0);
});

test('site verification: the original login observer respects the requested window', async (t) => {
  const { scope, onLogin } = await verificationFixture(t);
  scope.Nu = (includePendingResponse) => {
    assert.equal(includePendingResponse, false);
    return null;
  };
  assert.deepEqual(await onLogin({ includePendingResponse: false, appearanceWaitMs: 625 }), {
    detected: false,
    resolved: true,
  });
  assert.equal(Date.now(), 625);
});

for (const action of ['onLogin', 'onCheckin']) {
  test(`site verification: ${action} continues as soon as the page is ready`, async (t) => {
    const fixture = await verificationFixture(t);
    const ready = () => true;
    const result = await fixture[action](
      action === 'onLogin' ? { appearanceWaitMs: 2500, stopWhenReady: ready } : ready,
    );
    assert.deepEqual(result, { detected: false, resolved: true });
    assert.equal(Date.now(), 0);
  });
}

for (const resolves of [true, false]) {
  test(`site verification: an automatic site check ${resolves ? 'ends naturally' : 'times out'}`, async (t) => {
    const { scope, onArrival, log } = await verificationFixture(t);
    scope.yu = () => !resolves || Date.now() < 1100;
    scope.Nu = () => (scope.yu() ? { category: 'managed', kind: 'Cloudflare' } : null);
    assert.deepEqual(await onArrival(), { detected: true, resolved: resolves, kind: 'Cloudflare' });
    assert.equal(Date.now(), resolves ? 1100 : 1600);
    assert.match(log[0], /等待页面自然完成/);
  });
}

test('site verification: a cancelled task cannot continue after a page update', async (t) => {
  const { scope, onCheckin } = await verificationFixture(t);
  let active = 'current-task';
  scope.x = () => active;
  const result = await onCheckin(() => {
    active = null;
    return true;
  });
  assert.equal(result.resolved, false);
  assert.match(result.error, /任务已停止/);
});
