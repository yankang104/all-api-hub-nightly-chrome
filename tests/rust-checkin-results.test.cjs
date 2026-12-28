const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);
const resultRules = load('src/shared/checkin-results.js');

async function response(status, body, contentType = 'application/json') {
  const { readCheckinResponse, checkinAlreadyWords, checkinSuccessWords } = await resultRules;
  return readCheckinResponse(
    status,
    contentType,
    body,
    { already: checkinAlreadyWords, success: checkinSuccessWords },
    (text, words) => words.some((word) => text.toLowerCase().includes(word)),
  );
}

test('Rust results: actual Wasm selects HTTP transport evidence before claimed success', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  for (const [status, expected] of [
    [401, 4],
    [403, 4],
    [404, 5],
    [405, 5],
    [408, 6],
    [500, 6],
    [200, 7],
  ]) {
    assert.equal(rules.checkin_response_transport(status, true), expected);
    assert.equal(
      rules.resolve_checkin_response(status, true, true, 2, 2, true, true, 0, 1, true, true, true),
      expected,
    );
  }
});

test('Rust results: response adapter preserves status precedence and invalid JSON results', async () => {
  assert.equal((await response(401, '{"success":true}')).verdict, 'auth-expired');
  assert.equal((await response(404, '签到成功')).verdict, 'unsupported');
  assert.equal((await response(500, '{"success":true}')).verdict, 'unreadable');
  assert.equal((await response(200, '<html>签到成功</html>', 'text/html')).verdict, 'unsupported');
  assert.equal((await response(400, 'not json')).verdict, 'unsupported');
  assert.equal((await response(200, 'not json')).verdict, 'unreadable');
  assert.equal((await response(200, '签到成功', 'text/plain')).verdict, 'claims-success');
});

test('Rust results: strict JSON flag types and already-message priority remain unchanged', async () => {
  assert.equal(
    (await response(200, '{"success":"true","code":"0","ret":"1"}')).verdict,
    'unreadable',
  );
  assert.equal((await response(200, '{"success":false,"already":true}')).verdict, 'claims-failure');
  assert.equal(
    (await response(200, '{"success":false,"message":"今日已签到"}')).verdict,
    'claims-already',
  );
  assert.equal(
    (await response(200, '{"success":true,"data":{"success":false}}')).verdict,
    'claims-failure',
  );
  assert.equal((await response(200, '{"code":0}')).verdict, 'claims-success');
  assert.equal((await response(200, '{"ret":1}')).verdict, 'claims-success');
});

test('Rust results: history and negated text cannot claim a current reward', async () => {
  for (const message of [
    '昨天签到成功',
    '累计已签到 12 天',
    '尚未签到',
    'not checked in',
    'already logged in',
  ]) {
    assert.equal(
      (await response(200, JSON.stringify({ success: true, message }))).verdict,
      'unreadable',
    );
  }
  assert.equal(
    (await response(200, '{"message":"签到成功，累计签到12天"}')).verdict,
    'claims-success',
  );
});

test('Rust results: actual Wasm computes balance reward, usage and account quota', async () => {
  const { withRustF64 } = await load('src/shared/rust-buffer.js');
  const output = withRustF64([1, 10, 2, 0, 0, 1, 12, 3, 0, 0], (rules, pointer, length) => {
    rules.compare_checkin_balances(pointer, length);
    return Array.from(new Float64Array(rules.memory.buffer, pointer, 5));
  });
  assert.deepEqual(output, [3, 3, 1, 2, 12]);
});

test('Rust results: balance adapter preserves visible-source comparability and Unicode paths', async () => {
  const { compareBalances } = await resultRules;
  const before = { quota: 10, usedQuota: 2, fromVisibleText: true, visiblePath: '/账号/😀' };
  assert.deepEqual(compareBalances(null, before), { verdict: 'unknown' });
  assert.deepEqual(compareBalances(before, { ...before, visiblePath: '/账号/😃' }), {
    verdict: 'unknown',
  });
  assert.equal(compareBalances(before, { ...before, quota: 12 }).reward, 2);
  assert.equal(
    compareBalances(before, { ...before, quota: 12, fromVisibleText: false, visiblePath: '/other' })
      .verdict,
    'rewarded',
  );
  assert.equal(
    compareBalances(before, { ...before, quota: 9, usedQuota: 3 }).verdict,
    'already-used',
  );
  assert.equal(compareBalances(before, { ...before, quota: 9 }).verdict, 'unchanged');
  assert.equal(compareBalances(before, { ...before, quota: 12, symbol: '¥' }).balanceSymbol, '¥');
});

test('Rust results: existing floating point tolerance and nonfinite number behavior remain intact', async () => {
  const { compareBalances } = await resultRules;
  const before = { quota: 10, usedQuota: 2 };
  assert.equal(compareBalances(before, { ...before, quota: 10 + 1e-10 }).verdict, 'unchanged');
  assert.equal(compareBalances(before, { ...before, quota: 10 + 1e-8 }).verdict, 'rewarded');
  const notNumber = compareBalances(before, { ...before, quota: NaN });
  assert.equal(notNumber.verdict, 'unchanged');
  assert.equal(Number.isNaN(notNumber.reward), true);
  assert.equal(compareBalances(before, { ...before, quota: Infinity }).verdict, 'rewarded');
});
