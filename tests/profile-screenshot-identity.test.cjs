const assert = require('node:assert/strict');
const { before, test } = require('node:test');

let readProfileScreenshotIdentity;
before(async () => {
  ({ readProfileScreenshotIdentity } = await import('../src/shared/account-identity.js'));
});

test('profile screenshot: a single labeled field can identify the account', () => {
  for (const [text, account] of [
    ['用户 ID：3693', { userId: '3693' }],
    ['User ID\nmember-123', { userId: 'member-123' }],
    ['UID #0003', { userId: '0003' }],
    ['登录名\n小明_1', { username: '小明_1' }],
    ['Username: alice.test', { username: 'alice.test' }],
    ['电子邮箱：alice+me@example.test', { email: 'alice+me@example.test' }],
    ['Email address\nme@example.test', { email: 'me@example.test' }],
    ['当前账号 alice@example.test', { email: 'alice@example.test' }],
    ['个人资料\nme@example.test', { email: 'me@example.test' }],
  ]) {
    assert.deepEqual(readProfileScreenshotIdentity(text), {
      source: 'visible',
      evidence: 'screenshot',
      ...account,
    });
  }
});

test('profile screenshot: combine labeled values and omit unrelated screenshot content', () => {
  const text = [
    '个人信息',
    '用户 ID: 3693, 用户名: alice 邮箱: alice@example.test',
    '昵称: 星星',
    '当前余额 $149.5562',
    'UID 3693',
    '排行榜',
    '用户 ID: 1000',
    '用户名: bob',
    '邮箱: bob@example.test',
  ].join('\n');
  assert.deepEqual(readProfileScreenshotIdentity(text), {
    source: 'visible',
    evidence: 'screenshot',
    userId: '3693',
    username: 'alice',
    email: 'alice@example.test',
  });
});

test('profile screenshot: ignore other people, dialogs and the learning overlay', () => {
  for (const section of [
    '其他用户',
    '用户列表',
    '邀请人',
    'Leaderboard',
    '网站公告',
    '联系客服',
    'Customer Support',
    '弹窗',
    'Open dialog',
    '② 请核对当前账号',
    '在个人资料页点「测试账号」。',
  ]) {
    const text = `${section}\n用户 ID: 42\n邮箱: other@example.test`;
    assert.equal(readProfileScreenshotIdentity(text), null, section);
    assert.deepEqual(readProfileScreenshotIdentity(`${text}\n个人资料\n用户名: alice`), {
      source: 'visible',
      evidence: 'screenshot',
      username: 'alice',
    });
  }
});

test('profile screenshot: never use balances, nicknames, masked or incomplete fields', () => {
  for (const text of [
    '昵称: Alice\n账户余额: 100\n订单 ID: 456',
    'Nickname: Alice\nBalance: $4.00',
    '个人资料\n昵称\nuser@example.test',
    '个人资料\n联系客服\nsupport@example.test',
    'alice@example.test',
    '用户名: al***ce',
    '用户 ID: 369***',
    '用户名: 保存',
    '邮箱: al•••@example.test',
    '电子邮件: alice@example',
    '用户名: alice@example',
    '用户名\n余额',
    '用户 ID\n昵称: Alice',
  ]) {
    assert.equal(readProfileScreenshotIdentity(text), null, text);
  }
});

test('profile screenshot: conflicting fields invalidate the whole reading', () => {
  for (const text of [
    '用户 ID: 42\nUID: 43\n用户名: alice',
    '用户 ID: 42\n用户名: alice\n登录名: bob',
    '电子邮箱: a@example.test\nEmail: b@example.test',
    '个人资料\na@example.test\nb@example.test',
    '用户 ID: 42 用户 ID: 43',
    '用户 ID: 42; 用户 ID: 43',
  ]) {
    assert.equal(readProfileScreenshotIdentity(text), null, text);
  }
});
