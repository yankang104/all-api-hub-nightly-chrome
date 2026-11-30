const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const runtimes = Promise.all(
  ['learning', 'records'].map(
    (module) =>
      import(pathToFileURL(path.join(workspace, 'src', 'modules', module, 'view.js')).href),
  ),
);

async function classifier() {
  const [learning, records] = await runtimes;
  const scope = Object.create(null);
  learning.appRuntime.register(scope);
  for (let step = 6; step <= 11; step++) records.appRuntime.initialize(scope, step);
  return scope;
}

async function contentClassifier() {
  const { createCheckinAutoContent } = await import(
    pathToFileURL(path.join(workspace, 'src', 'modules', 'checkin', 'content.js')).href
  );
  const scope = Object.create(null);
  const runtime = createCheckinAutoContent(scope);
  for (const initializer of runtime.initializers)
    if (initializer.order >= 276 && initializer.order <= 280) initializer.run();
  return scope;
}

const routeFailure =
  '身份核验页未能到达：当前页 /dashboard 不在学习路线上，已为此跳了 1 次仍未落到路线上。本轮跳转预算已用尽；为避免给错账号签到，已停止签到。';
const currentAccountReadFailure =
  '当前用户接口拒绝当前会话；不采用页面保留的旧身份；本轮未确认账号，已停止签到并保留当前登录状态';
const currentAccountReadLogs = [
  '身份接口 /api/user/self（当前会话；地址来源：本站预设）：HTTP 401',
  '身份接口 /api/user/self（网页本轮登录令牌；地址来源：本站预设）：HTTP 401',
  '当前用户接口拒绝当前会话；不采用页面保留的旧身份',
];

test('diagnostics: terminal identity-route failure beats earlier selector and login logs', async () => {
  const scope = await classifier();
  const result = scope.ua(routeFailure, [
    '找不到控件: text=密码登录',
    '已定位账号和密码字段',
    '已填好账号 3306',
    '已点提交登录',
    '登录结果已确认(/dashboard)',
    '工作流接入学习路线: 从当前业务页 /dashboard 进入 /profile',
    '进入签到页: /profile',
    '今天已经签到，无需再次签到',
  ]);
  assert.equal(result.code, 'identity-route-unreachable');
  assert.equal(result.message, routeFailure);
  assert.match(result.title, /身份|核验/);
  assert.equal(
    result.nextActions.some((action) => /重新学习|重录/.test(action)),
    false,
  );
});

test('diagnostics: newest meaningful failure is used when final message is generic', async () => {
  const scope = await classifier();
  const result = scope.ua('本轮执行失败', [
    '找不到控件: text=密码登录',
    '今天已经签到，无需再次签到',
    '已点提交登录',
    '登录结果已确认(/dashboard)',
    routeFailure,
  ]);
  assert.equal(result.code, 'identity-route-unreachable');
});

test('diagnostics: a genuine terminal missing-control failure remains a selector failure', async () => {
  const scope = await classifier();
  const result = scope.ua('找不到控件: #login-submit', [
    routeFailure,
    '已定位账号和密码字段',
    '登录结果已确认(/dashboard)',
  ]);
  assert.equal(result.code, scope.Z.SELECTOR_MISMATCH);
  assert.match(result.title, /控件/);
});

test('diagnostics: conflicting identity evidence outranks stale route and selector failures', async () => {
  const scope = await classifier();
  const failure =
    '身份证据冲突：本站接口同一响应返回不同用户 ID 299、300；目标用户 ID 299，复核后仍不一致，已停止签到。';
  const result = scope.ua(failure, [
    '找不到控件: #login-submit',
    routeFailure,
    '登录结果已确认(/dashboard)',
  ]);
  assert.equal(result.code, 'identity-evidence-conflict');
  assert.equal(result.message, failure);
  assert.match(result.title, /身份.*冲突/);
  assert.match(result.detail, /保留.*用户 ID/);
  assert.equal(
    result.nextActions.some((action) => /重新学习|重录/.test(action)),
    false,
  );
});

test('diagnostics: latest conflicting user IDs are recognized with a generic final message', async () => {
  const scope = await classifier();
  const result = scope.ua('本轮执行失败', [
    '找不到控件: #profile',
    '身份读取返回不同用户 ID：299、300，无法确认当前账号。',
  ]);
  assert.equal(result.code, 'identity-evidence-conflict');
});

test('diagnostics: terminal selector failure remains authoritative after a past identity conflict', async () => {
  const scope = await classifier();
  const result = scope.ua('找不到控件: #checkin-submit', [
    '身份证据冲突：299、300',
    '已重新核对当前用户 ID 299 与目标用户 ID 299 一致',
  ]);
  assert.equal(result.code, scope.Z.SELECTOR_MISMATCH);
});

test('diagnostics: unconfirmed identity explains credential and ID checks for all login methods', async () => {
  const scope = await classifier();
  const result = scope.ua('个人资料页当前登录的不是账号 3306，已停止签到。');
  assert.equal(result.code, scope.Z.IDENTITY_UNCONFIRMED);
  assert.doesNotMatch(result.detail, /没法自己换号/);
  assert.match(result.detail, /自动换号/);
  assert.match(result.nextActions[0], /当前用户 ID.*目标用户 ID/);
  assert.match(result.nextActions[1], /本账号保存的登录凭据/);
});

test('diagnostics: login and Token identity failures are classified as unconfirmed identity', async () => {
  const scope = await classifier();
  for (const message of [
    '登录身份核验未通过：本账号已绑定用户 ID 299，当前尚未返回用户 ID，已停止签到。',
    'Token 身份尚未确认：当前身份未知，已停止签到。',
    'Token 身份未能确认：第二次登录身份不稳定，已停止签到。',
  ]) {
    const result = scope.ua(message, ['找不到控件: #old-login-button']);
    assert.equal(result.code, scope.Z.IDENTITY_UNCONFIRMED, message);
    assert.match(result.nextActions[0], /当前用户 ID.*目标用户 ID/);
  }
});

test('diagnostics: Orevx OAuth completion without login evidence has a concrete failure category', async () => {
  const scope = await classifier();
  const result = scope.ua('OAuth 授权后缺少明确的登录成功证据', [
    '发现登录表单，需要重新登录',
    '已勾选登录协议与隐私政策',
    '第三方登录入口已可见，无需展开账密表单',
    '已按账号选择点击「Google」登录入口: Sign in with Google',
    '登录后缺少明确成功证据，可能凭据错误或站点需要补充成功标志',
  ]);
  assert.equal(result.code, scope.Z.LOGIN_UNCONFIRMED);
  assert.equal(result.title, '尚未确认当前登录账号');
  assert.match(result.detail, /当前会话证据/);
  assert.match(result.nextActions[0], /第三方授权.*返回本站/);
  assert.doesNotMatch(result.detail, /凭据错误|密码错误/);
});

test('diagnostics: latest missing login evidence outranks an earlier login form or selector log', async () => {
  const scope = await classifier();
  const result = scope.ua('本轮执行失败', [
    '找不到控件: #old-login-button',
    '发现登录表单，需要重新登录',
    '登录后缺少明确成功证据，可能凭据错误或站点需要补充成功标志',
  ]);
  assert.equal(result.code, scope.Z.LOGIN_UNCONFIRMED);
});

test('diagnostics: rejected current-account reads preserve the login state and suggest refreshing the profile', async () => {
  const scope = await classifier();
  for (const message of [
    currentAccountReadFailure,
    '当前用户接口拒绝当前会话',
    '不采用页面保留的旧身份',
    '本轮未确认账号，已停止签到并保留当前登录状态',
    '本轮执行失败',
  ]) {
    const result = scope.ua(message, currentAccountReadLogs);
    assert.equal(result.code, scope.Z.LOGIN_UNCONFIRMED, message);
    assert.match(result.detail, /扩展尚未成功读取当前账号/);
    assert.match(result.detail, /已停止签到，并保留当前登录状态/);
    assert.match(result.nextActions[0], /刷新本站个人资料页.*页面加载完成后重新执行/);
    assert.doesNotMatch(
      [result.detail, ...result.nextActions].join('\n'),
      /cookie|密码错误|核对密码|改密码|自动重新.*登录/i,
    );
  }
});

test('diagnostics: current-account HTTP 401 logs do not prove an expired browser session', async () => {
  const scope = await classifier();
  for (const message of [
    ...currentAccountReadLogs.slice(0, 2),
    '当前用户接口 /api/user/self：HTTP401',
  ]) {
    assert.equal(scope.ua(message).code, scope.Z.LOGIN_UNCONFIRMED, message);
    assert.equal(
      scope.ua('本轮执行失败', ['找不到控件: #old-login-button', message]).code,
      scope.Z.LOGIN_UNCONFIRMED,
      message,
    );
  }
});

test('diagnostics: explicit login rejection and expired sessions remain authoritative after rejected identity reads', async () => {
  const scope = await classifier();
  const rejected = scope.ua(
    '登录状态核验[login_rejected]：站点返回登录失败：用户名或密码错误，HTTP 401',
    currentAccountReadLogs,
  );
  assert.equal(rejected.code, scope.Z.LOGIN_REJECTED);
  for (const message of [
    '登录接口返回 HTTP 401：凭据有误',
    '登录状态已失效，请重新登录',
    '当前会话已过期，请重新登录',
  ]) {
    assert.equal(scope.ua(message, currentAccountReadLogs).code, scope.Z.AUTH_EXPIRED, message);
  }
});

test('diagnostics: content classifies rejected current-account reads as unconfirmed and stops automatic retries', async () => {
  const scope = await contentClassifier();
  for (const message of [
    currentAccountReadFailure,
    '当前用户接口拒绝当前会话',
    '不采用页面保留的旧身份',
    '本轮未确认账号，已停止签到并保留当前登录状态',
    '本轮执行失败',
    '登录状态核验[session_probe_rejected]：当前用户接口请求被拒绝',
  ]) {
    const code = scope.Jp(message, currentAccountReadLogs);
    assert.equal(code, scope.Q.LOGIN_UNCONFIRMED, message);
    assert.equal(scope.Xp(code, 0).retry, false, message);
  }
  for (const message of [
    ...currentAccountReadLogs.slice(0, 2),
    '当前用户接口 /api/user/self：HTTP401',
  ]) {
    assert.equal(scope.Jp(message), scope.Q.LOGIN_UNCONFIRMED, message);
    assert.equal(
      scope.Jp('本轮执行失败', ['找不到控件: #old-login-button', message]),
      scope.Q.LOGIN_UNCONFIRMED,
      message,
    );
  }
});

test('diagnostics: content keeps explicit login rejection and expired-session failures after rejected identity reads', async () => {
  const scope = await contentClassifier();
  for (const message of [
    '登录接口返回 HTTP 401：凭据有误',
    '登录状态核验[login_rejected]：站点返回登录失败：凭据有误，HTTP 401',
    '登录状态已失效，请重新登录',
    '当前会话已过期，请重新登录',
  ]) {
    assert.equal(scope.Jp(message, currentAccountReadLogs), scope.Q.AUTH_EXPIRED, message);
    assert.equal(scope.Xp(scope.Q.AUTH_EXPIRED, 0).retry, true, message);
  }
});

test('diagnostics: an active verification requirement remains manual despite missing login evidence', async () => {
  const scope = await classifier();
  const result = scope.ua('登录成功尚未确认，页面要求验证码', [
    'OAuth 授权后缺少明确的登录成功证据',
  ]);
  assert.equal(result.code, scope.Z.MANUAL_REQUIRED);
});

test('diagnostics: shared login state reasons identify the actual pending or failed step', async () => {
  const scope = await classifier();
  const cases = [
    ['oauth_pending', scope.Z.LOGIN_UNCONFIRMED],
    ['login_form_visible', scope.Z.LOGIN_UNCONFIRMED],
    ['login_entry_visible', scope.Z.LOGIN_UNCONFIRMED],
    ['success_evidence_missing', scope.Z.LOGIN_UNCONFIRMED],
    ['account_shell_unverified', scope.Z.LOGIN_UNCONFIRMED],
    ['session_token_missing', scope.Z.LOGIN_UNCONFIRMED],
    ['session_probe_rejected', scope.Z.LOGIN_UNCONFIRMED],
    ['identity_api_unavailable', scope.Z.LOGIN_UNCONFIRMED],
    ['identity_response_unusable', scope.Z.LOGIN_UNCONFIRMED],
    ['identity_sources_disagree', scope.Z.LOGIN_UNCONFIRMED],
    ['identity_verifying', scope.Z.IDENTITY_UNCONFIRMED],
    ['identity_unstable', scope.Z.IDENTITY_UNCONFIRMED],
    ['identity_conflict', scope.Z.IDENTITY_EVIDENCE_CONFLICT],
    ['challenge_pending', scope.Z.MANUAL_REQUIRED],
    ['second_factor_pending', scope.Z.MANUAL_REQUIRED],
    ['account_completion_required', scope.Z.ACCOUNT_COMPLETION_REQUIRED],
    ['login_rejected', scope.Z.LOGIN_REJECTED],
  ];
  for (const [reason, expected] of cases) {
    const result = scope.ua('本轮执行失败', [
      '找不到控件: #old-login-button',
      `登录状态核验[${reason}]：当前步骤尚未完成`,
    ]);
    assert.equal(result.code, expected, reason);
  }
});

test('diagnostics: a website response disagreeing with the visible account explains the stopped task', async () => {
  const scope = await classifier();
  for (const source of ['网站接口返回', '网站返回']) {
    const failure = `${source}的当前账号与页面个人资料不同，等待页面更新；本轮未确认账号，已停止签到并保留当前登录状态`;
    const result = scope.ua(failure, ['找不到控件: #old-login-button']);
    assert.equal(result.code, scope.Z.LOGIN_UNCONFIRMED);
    assert.match(result.detail, /网站刚返回的账号与页面个人资料不同/);
    assert.match(result.detail, /本账号本轮已停止签到/);
    assert.match(result.detail, /其他账号仍按队列原有规则处理/);
    assert.match(result.nextActions[1], /用户 ID.*唯一登录名.*重新执行/);
  }
});

test('diagnostics: completing an OAuth account is distinguished from missing login evidence', async () => {
  const scope = await classifier();
  const result = scope.ua(
    'OAuth 授权后缺少明确的登录成功证据：授权后仍需完成注册、绑定或补充账号资料',
  );
  assert.equal(result.code, scope.Z.ACCOUNT_COMPLETION_REQUIRED);
  assert.match(result.title, /账号设置/);
});

test('diagnostics: final login rejection preserves the server error and ignores an old selector failure', async () => {
  const scope = await classifier();
  const failure = '登录后缺少明确成功证据：站点返回登录失败：用户名或密码错误';
  const result = scope.ua(failure, ['找不到控件: #old-login-button']);
  assert.equal(result.code, scope.Z.LOGIN_REJECTED);
  assert.equal(result.message, failure);
});

test('diagnostics: missing login evidence after logout is a session-switch failure', async () => {
  const scope = await classifier();
  const result = scope.ua('退出后的登录状态尚未确认：没有取得当前会话证据。已停止第二次登录。', [
    '登录状态核验[success_evidence_missing]：未取得可见登录成功控件',
  ]);
  assert.equal(result.code, scope.Z.SESSION_SWITCH_FAILED);
  assert.match(result.detail, /退出或换号证据/);
});
