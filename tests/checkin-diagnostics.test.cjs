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

test('diagnostics: unfinished terms identify the blocked login step instead of a selector problem', async () => {
  const scope = await classifier();
  for (const title of ['条款更新通知', '條款更新通知']) {
    const failure = `${title}尚未完成：点击「同意並繼續」后条款弹窗仍未消失，已停止当前账号登录`;
    const result = scope.ua(failure, ['找不到控件: text=密码登录']);
    assert.equal(result.code, scope.Z.TERMS_PENDING);
    assert.equal(result.message, failure);
    assert.match(result.title, /条款更新通知/);
    assert.match(result.detail, /尚未进入登录表单/);
    assert.match(result.detail, /失败.*继续处理下一个账号/);
    assert.match(result.nextActions.join(''), /阅读.*本人意愿.*重新执行/);
    assert.doesNotMatch(result.nextActions.join(''), /学习|重录|选择器|等待|点.*继续/);
  }
});

test('diagnostics: an explicit obscured login entry takes precedence over generic missing-control advice', async () => {
  const scope = await classifier();
  const failure =
    '登录入口被弹窗遮挡：账密表单入口仍被 div.grid.grid-cols-1 遮挡，已停止当前账号登录；找不到登录表单';
  for (const message of [failure, '本轮执行失败']) {
    const result = scope.ua(message, ['找不到控件: #old-login', failure]);
    assert.equal(result.code, scope.Z.LOGIN_OBSCURED);
    assert.match(result.title, /登录入口.*弹窗/);
    assert.match(result.detail, /失败.*继续处理下一个账号/);
    assert.match(result.nextActions.join(''), /遮挡弹窗.*处理该弹窗.*重新执行/);
    assert.doesNotMatch(result.nextActions.join(''), /学习|重录|选择器|等待/);
  }
});

const oldLoginBlockageLogs = [
  '找不到控件: text=密码登录',
  '当前遮挡层没有可安全点击的公告关闭按钮，未对归属不明的浮层按 Esc',
  '账密表单入口仍被 div.grid.grid-cols-1 遮挡，改用 DOM 点击',
];

test('diagnostics: an old unrecognized login form points to the last unresolved entry blockage', async () => {
  const scope = await classifier();
  const result = scope.ua('未能识别登录表单', oldLoginBlockageLogs);
  assert.equal(result.code, scope.Z.LOGIN_OBSCURED);
  assert.match(result.title, /登录入口.*弹窗/);
  assert.doesNotMatch(result.nextActions.join(''), /学习|重录/);
});

test('diagnostics: resolved old login blockage does not mask a later unrecognized form', async () => {
  const scope = await classifier();
  for (const resolved of [
    '遮挡已清除，继续点击',
    '已确认对应公告消失或目标遮挡解除：关闭',
    '公告关闭点击回执未确认，但已确认对应弹窗消失或目标遮挡解除：关闭',
    '已确认必需条款弹窗消失，继续登录',
    '账密表单已可见，无需前置点击',
    '已定位账号和密码字段',
    '登录结果已确认(/dashboard)',
  ]) {
    const result = scope.ua('未能识别登录表单', [...oldLoginBlockageLogs, resolved]);
    assert.equal(result.code, scope.Z.SELECTOR_MISMATCH, resolved);
  }
});

test('diagnostics: a new login blockage after a resolved one remains actionable', async () => {
  const scope = await classifier();
  for (const resolved of ['遮挡已清除，继续点击', '已确认必需条款弹窗消失，继续登录']) {
    const result = scope.ua('未能识别登录表单', [
      ...oldLoginBlockageLogs,
      resolved,
      '登录入口仍被 div.modal 遮挡，改用 DOM 点击',
    ]);
    assert.equal(result.code, scope.Z.LOGIN_OBSCURED, resolved);
  }
});

test('diagnostics: a terminal missing control stays authoritative after old or explicit login blockage', async () => {
  const scope = await classifier();
  for (const logs of [
    oldLoginBlockageLogs,
    [...oldLoginBlockageLogs, '账密表单已可见，无需前置点击'],
    [...oldLoginBlockageLogs, '已确认必需条款弹窗消失，继续登录'],
    ['登录入口被弹窗遮挡：登录入口仍被 div.modal 遮挡，已停止当前账号登录'],
  ]) {
    const result = scope.ua('找不到控件: #checkin-submit', logs);
    assert.equal(result.code, scope.Z.SELECTOR_MISMATCH);
  }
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

const ambiguousCheckinTargetFailure =
  '工作流页面控件快照命中 8 个签到候选，无法确定唯一目标，已停止';
const ambiguousCheckinTargetLogs = [
  '登录状态核验[login_form_visible]：页面仍显示登录表单，尚未完成登录',
  '身份接口 /api/v1/auth/me（当前会话）：HTTP 401',
  '登录状态核验[stable_api_identity]：连续两次返回一致的用户 ID 3693',
  '已确认当前登录账号：用户 ID 3693 一致',
  ambiguousCheckinTargetFailure,
  '身份接口 /api/v1/auth/me（当前会话）：HTTP 401',
  '退出前已核对当前账号',
  '已清除本站浏览器登录信息',
  '登录状态核验[login_form_visible]：页面仍显示登录表单，尚未完成登录',
  '已确认本站显示登录入口',
];

test('diagnostics: an ambiguous check-in target is not reported as an unconfirmed login after logout', async () => {
  const scope = await classifier();
  const result = scope.ua(
    `${ambiguousCheckinTargetFailure} · 已确认本站显示登录入口`,
    ambiguousCheckinTargetLogs,
  );
  assert.equal(result.code, 'checkin-target-ambiguous');
  assert.match(result.title, /签到控件/);
  assert.match(result.detail, /未点击/);
  assert.doesNotMatch(result.detail, /尚未成功读取当前账号|保留当前登录状态/);
});

test('diagnostics: content keeps ambiguous check-in targets final despite earlier identity reads', async () => {
  const scope = await contentClassifier();
  const code = scope.Jp(ambiguousCheckinTargetFailure, [
    ...ambiguousCheckinTargetLogs,
    '工作流已跳过今日已完成的前置奖励',
  ]);
  assert.equal(code, 'checkin-target-ambiguous');
  assert.equal(scope.Xp(code, 0).retry, false);
  assert.equal(
    scope.Jp('登录状态已失效，请重新登录', [ambiguousCheckinTargetFailure]),
    scope.Q.AUTH_EXPIRED,
  );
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

test('diagnostics: a missing browser click response is not a network failure or a retry', async () => {
  const view = await classifier();
  const content = await contentClassifier();
  for (const message of [
    '工作流点击失败: 浏览器级鼠标点击失败：可信点击阶段「CDP Input.dispatchMouseEvent」超时（点击结果可能未知） · 已确认本站显示登录入口',
    '浏览器未确认点击，未能确认本次签到结果，未重复点击',
  ]) {
    const result = view.ua(message, []);
    assert.equal(result.title, '浏览器未确认点击');
    const code = content.Jp(message, []);
    assert.equal(code, result.code);
    assert.equal(content.Xp(code, 0).retry, false);
  }
  assert.equal(view.ua('网络连接超时', []).code, view.Z.NETWORK_FAILURE);
});

test('diagnostics: content keeps a missing workflow receipt final after normal identity reuse', async () => {
  const scope = await contentClassifier();
  const identityReuseLog =
    '当前学习步骤页不提供身份字段，沿用本轮身份页核验结果；发现账号变化或登录失效仍停止';
  const code = scope.Jp('工作流步骤已执行完，未读到签到结果证据', [identityReuseLog]);
  assert.equal(code, scope.Q.CHECKIN_UNVERIFIED);
  assert.equal(scope.Xp(code, 0).retry, false);
});

test('diagnostics: content excludes normal identity reuse from expired-session evidence', async () => {
  const scope = await contentClassifier();
  const identityReuseLog =
    '当前学习步骤页不提供身份字段，沿用本轮身份页核验结果；发现账号变化或登录失效仍停止';
  const genericFailure = scope.Jp('本轮执行失败', [identityReuseLog]);
  assert.notEqual(genericFailure, scope.Q.AUTH_EXPIRED);
  assert.equal(scope.Xp(genericFailure, 0).retry, false);
  const expiredSession = scope.Jp('登录状态已失效，请重新登录', [identityReuseLog]);
  assert.equal(expiredSession, scope.Q.AUTH_EXPIRED);
  assert.equal(scope.Xp(expiredSession, 0).retry, true);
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

test('diagnostics: personal verification ends the unattended attempt and allows a new run', async () => {
  const scope = await classifier();
  for (const message of [
    '网站要求本人输入一次性验证码，已停止本次签到',
    '网站要求本人完成滑块验证，已停止本次签到',
    '扫码登录需要本人操作，已停止本次登录',
    '通行密钥需要本人操作，已停止本次登录',
    '重新登录需要本人操作，已保留当前登录状态',
    'OAuth 尚未返回本站，请在授权页完成操作',
  ]) {
    const result = scope.ua(message, ['今天已经签到，无需再次签到']);
    assert.equal(result.code, scope.Z.MANUAL_REQUIRED, message);
    assert.match(result.detail, /失败.*下一个账号/);
    assert.match(result.nextActions.join(''), /重新执行/);
    assert.doesNotMatch(
      [result.detail, ...result.nextActions].join(''),
      /等你|接着往下跑|切到扩展打开/,
    );
  }
});

test('diagnostics: account changes and missing identity override earlier success text', async () => {
  const scope = await classifier();
  for (const message of [
    '当前账号发生变化，已停止签到。请核对账号后重试。',
    '提交签到前时账号发生变化，已停止本次签到。',
    '记录签到结果时无法确认当前账号，已停止本次签到。',
    '无法核对学习流程中的当前账号。',
    'OAuth 返回后的账号身份核验未通过：账号不匹配。',
    '本轮未确认当前页面属于该账号，已拒绝记录签到成功和增加量',
  ]) {
    const result = scope.ua(message, ['今天已经签到，无需再次签到']);
    assert.equal(result.code, scope.Z.IDENTITY_UNCONFIRMED, message);
    assert.match(result.nextActions[0], /当前用户 ID.*目标用户 ID/);
  }
});

test('diagnostics: lack of a check-in result does not imply a successful login reward', async () => {
  const scope = await classifier();
  for (const message of [
    '工作流步骤已执行完，未读到签到结果证据',
    '退出后重新登录成功，但未确认今日签到。请查看本站今日签到记录或余额。',
    '页面没有显示今天的签到结果，无法确认「登录即签到」已完成',
    '本站未显示今日签到结果',
  ]) {
    const result = scope.ua(message, ['今天已经签到，无需再次签到']);
    assert.equal(result.code, scope.Z.CHECKIN_UNVERIFIED, message);
    assert.match(result.title, /签到结果/);
    assert.match(result.nextActions[0], /签到记录/);
    assert.doesNotMatch(result.detail, /配置为|已完成签到|已把该账号记为今日完成/);
  }
  const staleSuccess = scope.ua('本轮执行失败', [routeFailure, '今天已经签到，无需再次签到']);
  assert.equal(staleSuccess.code, scope.Z.IDENTITY_ROUTE_UNREACHABLE);
});

test('diagnostics: a submitted check-in with no confirmed result is final and does not submit again', async () => {
  const scope = await classifier();
  const result = scope.ua('提交后未能确认今日签到结果，未重复提交');
  assert.equal(result.code, 'checkin-submitted-unverified');
  assert.match(result.title, /签到结果/);
  assert.match(result.detail, /已提交签到操作/);
  assert.match(result.detail, /未重复提交/);
  assert.match(result.detail, /队列会继续处理下一个账号/);
  assert.doesNotMatch(
    [result.detail, ...result.nextActions].join(''),
    /手动标记|本人确认|核对当前账号|点.*继续|重新提交/,
  );
});

test('diagnostics: unattended verification guidance does not ask the user to resume or mark success', async () => {
  const scope = await classifier();
  const verification = scope.ua('网站要求本人输入一次性验证码，已停止本次签到');
  assert.match(verification.detail, /结束本次任务.*失败.*继续处理下一个账号/);
  assert.doesNotMatch(
    [verification.detail, ...verification.nextActions].join(''),
    /点.*继续|手动标记|确认签到成功|核对当前账号/,
  );
});

test('diagnostics: the run deadline and a repeated identity redirect have distinct causes', async () => {
  const scope = await classifier();
  const timeout = scope.ua('签到超过 10 分钟未完成，后台已结束任务', ['找不到控件: #login']);
  assert.equal(timeout.code, 'checkin-timeout');
  assert.match(timeout.detail, /失败.*下一个账号/);
  assert.match(timeout.nextActions[0], /签到记录/);
  const redirect = scope.ua('身份核验页未能到达：已尝试 /profile，站点仍返回 /login；停止重复跳转');
  assert.equal(redirect.code, scope.Z.IDENTITY_ROUTE_UNREACHABLE);
});

test('checkin progress: result collection has a clear active label', async () => {
  const { appRuntime } = await import(
    pathToFileURL(path.join(workspace, 'src', 'modules', 'checkin', 'view.js')).href
  );
  const scope = Object.create(null);
  appRuntime.register(scope);
  appRuntime.initialize(scope, 3);
  appRuntime.initialize(scope, 4);
  assert.equal(scope.qi('checkin-result'), '正在读取签到结果');
  assert.equal(scope.qi('checkin-reward'), '正在领取签到奖励');
});

test('records: balance comparisons follow shared reward rules', async () => {
  const [, records] = await runtimes;
  const scope = Object.create(null);
  records.appRuntime.register(scope);
  const spent = scope.jr(
    { quota: 100, usedQuota: 0, fromVisibleText: true, visiblePath: '/balance' },
    { quota: 90, usedQuota: 10, fromVisibleText: true, visiblePath: '/balance' },
  );
  assert.equal(spent.verdict, 'already-used');
  assert.equal(spent.source, 'balance-diff');
  const differentPages = scope.jr(
    { quota: 100, usedQuota: 0, fromVisibleText: true, visiblePath: '/a' },
    { quota: 110, usedQuota: 0, fromVisibleText: true, visiblePath: '/b' },
  );
  assert.equal(differentPages.verdict, 'unknown');
  assert.equal(differentPages.source, 'balance-diff');
  const rewarded = scope.jr({ quota: 100, usedQuota: 0 }, { quota: 110, usedQuota: 0 });
  assert.equal(rewarded.verdict, 'rewarded');
  assert.equal(rewarded.reward, 10);
});

test('records: daily and previous-day changes omit missing lifetime usage but keep true zero', async () => {
  const [, records] = await runtimes;
  const scope = Object.create(null);
  records.appRuntime.register(scope);
  const profile = { quota: 241.53, usedQuota: null, source: 'visible', at: 1 };
  const api = { quota: 241.53, usedQuota: 3539.61, source: 'api', at: 3 };
  const [latest, previous] = scope.Or({
    daily: {
      '2026-12-23': { first: profile, latest: profile },
      '2026-12-24': { first: { ...profile, at: 2 }, latest: api },
      '2026-12-25': {
        first: { quota: 10, usedQuota: 0, at: 4 },
        latest: { quota: 9, usedQuota: 1, at: 5 },
      },
    },
  });
  assert.equal(previous.withinDayDelta, 0);
  assert.equal(previous.previousDayDelta, 0);
  assert.equal(latest.withinDayDelta, 0);
});

test('records: history omits a change between incomparable pages', async () => {
  const [, records] = await runtimes;
  const scope = Object.create(null);
  records.appRuntime.register(scope);
  const profile = {
    quota: 50,
    usedQuota: null,
    fromVisibleText: true,
    visiblePath: '/profile',
    at: 1,
  };
  const otherPage = { ...profile, quota: 500, visiblePath: '/points', at: 3 };
  const [latest] = scope.Or({
    daily: {
      '2026-12-24': { first: profile, latest: profile },
      '2026-12-25': { first: { ...profile, at: 2 }, latest: otherPage },
    },
  });
  assert.equal(latest.withinDayDelta, undefined);
  assert.equal(latest.previousDayDelta, undefined);
});

test('records: the failure filter and totals exclude older tasks needing attention', async () => {
  const [, records] = await runtimes;
  const accounts = [{ id: 'failed' }, { id: 'attention' }, { id: 'done' }];
  const totals = new Map();
  const rows = [];
  function element(type, props, key) {
    if (props.label) totals.set(props.label, props.value);
    if (type === 'article') rows.push([key, props.children[0].at(-1)]);
    return props.children;
  }
  const scope = {
    k: { useMemo: (read) => read(), useState: () => ['失败'] },
    O: { jsx: element, jsxs: element },
    $: (...classes) => classes.join(' '),
    Am: {},
    km: { attention: '需处理', failed: '失败', done: '已完成', pending: '待签到' },
  };
  records.sharedUiRuntime.register(scope);
  scope.Nm({
    sites: [],
    accounts,
    statusOf: (id) => (id === 'failed' ? 'pending' : id),
    resultOf: (id) => ({ ok: id === 'done', message: id, steps: [id] }),
  });
  assert.equal(totals.get('需处理'), 1);
  assert.equal(totals.get('失败'), 1);
  assert.equal(totals.get('成功率'), '50%');
  assert.deepEqual(rows, [['failed', '失败']]);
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
