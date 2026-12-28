const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const acorn = require('acorn');

const workspace = path.resolve(__dirname, '..');
const sources = Object.fromEntries(
  Object.entries({
    management: 'src/entries/management-app.js',
    accounts: 'src/modules/accounts/view.js',
    learning: 'src/modules/learning/view.js',
  }).map(([name, filename]) => [name, fs.readFileSync(path.join(workspace, filename), 'utf8')]),
);

function sourceNode(source, predicate) {
  const matches = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (predicate(node)) matches.push(node);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value?.type) visit(value);
    }
  }
  visit(acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' }));
  assert.equal(matches.length, 1);
  return source.slice(matches[0].start, matches[0].end);
}

function namedFunction(source, name) {
  return sourceNode(
    source,
    (node) =>
      ['FunctionDeclaration', 'FunctionExpression'].includes(node.type) && node.id?.name === name,
  );
}

const learningInstructions = vm.runInNewContext(`(${namedFunction(sources.learning, 'Pa')})`);

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object') return textOf(node.props?.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

function descendants(tree) {
  const elements = [];
  function visit(node) {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object' && 'props' in node) {
      elements.push(node);
      visit(node.props.children);
    }
  }
  visit(tree);
  return elements;
}

function accountFixture({
  siteCheckinMethod = 'auto',
  learning,
  onSetCheckinType = () => {},
  checkinTypeEditingDisabled = false,
  checkinTypeSaving = false,
} = {}) {
  const element = (type, props) => ({ type, props });
  const scope = new Proxy(
    {
      G: {
        useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
        useEffect() {},
      },
      W: { jsx: element, jsxs: element },
      w: { div: 'motion.div', span: 'motion.span', button: 'motion.button' },
      Ki: () => ({ noun: '签到', done: '已签到', pending: '待签到' }),
      ea: () => undefined,
      q: () => '2026-11-30',
      Ua: () => null,
      te: () => ({ balance: null }),
      Or: () => [],
      Wa: () => '',
      R: (...classes) => classes.filter(Boolean).join(' '),
      Na: (kind) => (kind === 'login' ? '登录' : '登录与签到'),
      ka: (preview, count) => count,
      Pa: learningInstructions,
    },
    { get: (target, key) => (key in target ? target[key] : key) },
  );
  const accountRow = vm.runInNewContext(`(${namedFunction(sources.accounts, 'Aa')})`, {
    scope,
  });
  return accountRow({
    account: { id: 'account-a', username: 'member-a', siteId: 'site-a' },
    status: 'pending',
    siteCheckinMethod,
    learning,
    onSetCheckinType,
    checkinTypeEditingDisabled,
    checkinTypeSaving,
    onLearn() {},
    onRun() {},
    onRemove() {},
  });
}

for (const [siteCheckinMethod, label] of [
  ['auto', '点击签到按钮'],
  ['button', '点击签到按钮'],
  ['workflow', '点击签到按钮'],
  ['claim', '点击签到按钮'],
  ['none', '登录即签到'],
  ['relogin', '退出再登录'],
]) {
  test(`check-in type: ${siteCheckinMethod} selects its type directly beside learning`, () => {
    const tree = accountFixture({ siteCheckinMethod });
    const select = descendants(tree).find((node) => node.props['aria-label'] === '签到类型');
    const options = descendants(select).filter((node) => node.type === 'option');
    assert.equal(select.type, 'select');
    assert.deepEqual(
      options.map((option) => [option.props.value, textOf(option)]),
      [
        ['button', '点击签到按钮'],
        ['none', '登录即签到'],
        ['relogin', '退出再登录'],
      ],
    );
    assert.equal(
      textOf(options.find((option) => option.props.value === select.props.value)),
      label,
    );
    assert.equal(select.props['data-account-checkin-type'], siteCheckinMethod);
    assert.equal(select.props.disabled, false);
  });
}

test('check-in type: changing the select saves the chosen type for the current account site', () => {
  const changes = [];
  const tree = accountFixture({ onSetCheckinType: (...args) => changes.push(args) });
  const select = descendants(tree).find((node) => node.props['aria-label'] === '签到类型');
  select.props.onChange({ target: { value: 'relogin' } });
  assert.deepEqual(changes, [['account-a', 'relogin']]);
  assert.equal(select.props.value, 'button');
});

test('check-in type: recording keeps its type visible and locks its select', () => {
  const tree = accountFixture({
    siteCheckinMethod: 'none',
    learning: { kind: 'login', checkinMethod: 'relogin', eventCount: 2 },
  });
  const select = descendants(tree).find((node) => node.props['aria-label'] === '签到类型');
  const panel = descendants(tree).find((node) => node.props['data-learning-panel']);
  assert.equal(select.props.value, 'relogin');
  assert.equal(select.props.disabled, true);
  assert.match(select.props.title, /先结束或放弃/);
  assert.match(textOf(panel), /签到类型：退出再登录/);
  assert.match(textOf(panel), /更改类型请先结束或放弃本次学习/);
});

test('check-in type: another account recording the same site locks the select', () => {
  const tree = accountFixture({ checkinTypeEditingDisabled: true });
  const select = descendants(tree).find((node) => node.props['aria-label'] === '签到类型');
  assert.equal(select.props.disabled, true);
  assert.match(select.props.title, /本站正在进行的学习/);
});

test('check-in type: saving locks the select and learning until the site update completes', () => {
  const tree = accountFixture({ checkinTypeSaving: true });
  const select = descendants(tree).find((node) => node.props['aria-label'] === '签到类型');
  const learnButton = descendants(tree).find((node) => node.props['aria-label'] === '学习本站流程');
  assert.equal(select.props.disabled, true);
  assert.match(select.props.title, /正在保存/);
  assert.equal(learnButton.props.disabled, true);
});

test('check-in type: login-as-checkin recording has no redundant conversion button', () => {
  const tree = accountFixture({
    siteCheckinMethod: 'none',
    learning: {
      kind: 'both',
      checkinMethod: 'none',
      eventCount: 2,
      loginAsCheckinAvailable: true,
    },
  });
  const panel = descendants(tree).find((node) => node.props['data-learning-panel']);
  assert.match(textOf(panel), /签到类型：登录即签到/);
  assert.equal(
    descendants(panel).some((node) => node.props['data-learning-login-as-checkin']),
    false,
  );
});

test('login-as-checkin instructions require evidence before counting success', () => {
  const text = learningInstructions('both', 'none');
  assert.match(text, /核对今天是否已签到/);
  assert.match(text, /签到成功提示或总额度增加/);
  assert.match(text, /证据不足时不记成功/);
  assert.match(text, /队列继续处理下一个账号/);
  assert.doesNotMatch(text, /登录成功后即视为完成签到|登录成功即算完成|会停在「需处理」/);
});

function assertReloginInstructions(text) {
  assert.match(text, /本站已有退出设置/);
  assert.match(text, /已登录时先退出，再用本账号登录/);
  assert.match(text, /打开个人资料页确认身份/);
  assert.match(text, /结束学习/);
  assert.match(text, /更新登录步骤和账号识别/);
  assert.match(text, /保留「退出再登录」方式/);
  assert.match(text, /不用找签到按钮/);
}

test('relogin learning: the instructions explain the saved logout setting and login demonstration', () => {
  assertReloginInstructions(learningInstructions('login', 'relogin'));
  assert.match(learningInstructions('login', 'relogin'), /不会保存账号或密码内容/);
  assert.match(learningInstructions('both', 'auto'), /完成一次签到/);
  assert.doesNotMatch(learningInstructions('both', 'auto'), /先退出/);
});

test('relogin learning: the account tooltip explains the demonstration before recording starts', () => {
  const tree = accountFixture({ siteCheckinMethod: 'relogin' });
  const learnButton = descendants(tree).find((node) => node.props['aria-label'] === '学习本站流程');
  assertReloginInstructions(learnButton.props.title);
});

test('relogin learning: the live panel uses the session method and hides the conversion button', () => {
  const tree = accountFixture({
    learning: {
      kind: 'login',
      checkinMethod: 'relogin',
      eventCount: 4,
      guide: { hint: '全程不要退出，请完成一次签到' },
      loginAsCheckinAvailable: true,
    },
  });
  const panel = descendants(tree).find((node) => node.props['data-learning-panel']);
  const endButton = descendants(tree).find((node) => node.props['aria-label'] === '结束学习');
  assertReloginInstructions(textOf(panel));
  assertReloginInstructions(endButton.props.title);
  assert.doesNotMatch(textOf(panel), /全程不要退出/);
  assert.equal(
    descendants(panel).some((node) => node.props['data-learning-login-as-checkin']),
    false,
  );
});

test('general learning: the current guide remains without a redundant login-as-checkin button', () => {
  const tree = accountFixture({
    learning: {
      kind: 'both',
      checkinMethod: 'auto',
      eventCount: 3,
      guide: { hint: '先登录，再完成一次签到' },
      loginAsCheckinAvailable: true,
    },
  });
  const panel = descendants(tree).find((node) => node.props['data-learning-panel']);
  assert.match(textOf(panel), /先登录，再完成一次签到/);
  assert.equal(
    descendants(panel).some((node) => node.props['data-learning-login-as-checkin']),
    false,
  );
  assert.doesNotMatch(textOf(panel), /登录即签到（没有签到按钮）/);
});

test('relogin learning: the start response stores the actual method and explains the next steps', async () => {
  let learning = new Map();
  const messages = [];
  const scope = {
    H: async () => ({
      ok: true,
      feature: {
        learning: { active: true, kind: 'login', checkinMethod: 'relogin', eventCount: 0 },
      },
    }),
    Pa: learningInstructions,
  };
  const startLearning = vm.runInNewContext(`(${namedFunction(sources.management, 'Kt')})`, {
    scope,
    Ct: { current: new Set() },
    _t: (update) => {
      learning = update(learning);
    },
    Yt() {},
    Jt() {},
    J: (message) => messages.push(message),
  });
  assert.equal(await startLearning('account-a', 'both'), true);
  assert.equal(learning.get('account-a').kind, 'login');
  assert.equal(learning.get('account-a').checkinMethod, 'relogin');
  assertReloginInstructions(messages[0]);
  assert.doesNotMatch(messages[0], /全程不要点「退出登录」/);
});

test('relogin learning: polling updates the method when all other progress stays the same', async () => {
  const previous = new Map([
    ['account-a', { kind: 'login', checkinMethod: 'auto', eventCount: 2 }],
  ]);
  let learning = previous;
  const scope = {
    H: async () => ({
      ok: true,
      feature: {
        learningSessions: [
          { accountId: 'account-a', kind: 'login', checkinMethod: 'relogin', eventCount: 2 },
        ],
      },
    }),
    fu: () => true,
  };
  const learningEffect = sourceNode(
    sources.management,
    (node) =>
      node.type === 'CallExpression' &&
      sources.management.slice(node.callee.start, node.callee.end).includes('scope.G.useEffect') &&
      node.arguments[0]?.type === 'ArrowFunctionExpression' &&
      sources.management
        .slice(node.arguments[0].start, node.arguments[0].end)
        .includes('GET_LEARNING'),
  );
  let poll;
  vm.runInNewContext(learningEffect, {
    scope: {
      ...scope,
      G: {
        useEffect: (effect) => {
          poll = effect;
        },
      },
    },
    _t: (update) => {
      learning = update(learning);
    },
    Ct: { current: new Set() },
    window: { setTimeout: () => 1, clearTimeout() {} },
  });
  const stop = poll();
  await new Promise(setImmediate);
  assert.notEqual(learning, previous);
  assert.equal(learning.get('account-a').checkinMethod, 'relogin');
  stop();
});
