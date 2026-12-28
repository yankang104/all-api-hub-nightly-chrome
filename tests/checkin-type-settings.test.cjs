const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');

const learningView = import(
  pathToFileURL(path.resolve(__dirname, '../src/modules/learning/view.js')).href
);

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

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object') return textOf(node.props.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

async function settingsFixture(checkin, preset, checkinTypeEditingDisabled = false) {
  const { appRuntime } = await learningView;
  const element = (type, props) => ({ type, props });
  const scope = {
    W: { jsx: element, jsxs: element },
    Q: 'field',
    $: 'input-style',
    t: 'learning-icon',
    pe: 'flow-icon',
    R: (...classNames) => classNames.filter(Boolean).join(' '),
    mn: (site) => site.checkin?.method === 'workflow',
    vn: () => preset,
  };
  appRuntime.register(scope);
  let form = {
    id: 'site-a',
    loginUrl: 'https://example.test/login',
    name: 'Example',
    checkin,
  };
  const changes = [];
  const calls = [];
  const render = () =>
    scope.Mo({
      form,
      checkinTypeEditingDisabled,
      onChange(patch, options) {
        changes.push(patch);
        calls.push({ patch, options });
        form = options?.replaceCheckin
          ? { ...form, checkin: patch }
          : { ...form, checkin: { ...form.checkin, ...patch } };
      },
    });
  return {
    render,
    changes,
    calls,
    instructions: scope.Pa,
    typePatch: scope.createSiteCheckinTypePatch,
    get form() {
      return form;
    },
    select(type) {
      const selector = descendants(render()).find(
        (node) => node.props['aria-label'] === '签到类型',
      );
      selector.props.onChange({ target: { value: type } });
    },
  };
}

test('check-in type: the selector offers the three supported operations', async () => {
  const fixture = await settingsFixture({ method: 'auto' });
  const selector = descendants(fixture.render()).find(
    (node) => node.props['aria-label'] === '签到类型',
  );
  assert.equal(selector.type, 'select');
  assert.deepEqual(
    selector.props.children.map((option) => [option.props.value, textOf(option)]),
    [
      ['button', '点击签到按钮'],
      ['none', '登录即签到'],
      ['relogin', '退出再登录'],
    ],
  );
});

test('check-in type: the shared patch function returns clean settings and does not change the site', async () => {
  const expectedPatches = {
    button: { method: 'auto' },
    none: {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
    },
    relogin: { method: 'relogin', logoutApiUrl: '/account/logout' },
  };
  for (const type of ['button', 'none', 'relogin']) {
    const fixture = await settingsFixture({ method: 'none', logoutApiUrl: '/account/logout' });
    const before = structuredClone(fixture.form);
    const patch = fixture.typePatch(fixture.form, type);
    assert.deepEqual(patch, expectedPatches[type]);
    assert.deepEqual(fixture.form, before);
    assert.deepEqual(fixture.changes, []);
    fixture.select(type);
    assert.deepEqual(fixture.changes, [patch]);
    assert.deepEqual(fixture.calls, [{ patch, options: { replaceCheckin: true } }]);
    assert.deepEqual(fixture.form.checkin, expectedPatches[type]);
  }
  const { appRuntime } = await learningView;
  assert.ok(appRuntime.bindingNames.includes('createSiteCheckinTypePatch'));
});

test('check-in type: opening the settings preserves each existing method and workflow', async () => {
  for (const method of ['auto', 'button', 'workflow', 'claim', 'api', 'none', 'relogin']) {
    const checkin = {
      method,
      url: '/claim',
      workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
    };
    const before = structuredClone(checkin);
    const fixture = await settingsFixture(checkin);
    const selector = descendants(fixture.render()).find(
      (node) => node.props['aria-label'] === '签到类型',
    );
    assert.equal(
      selector.props.value,
      method === 'none' || method === 'relogin' ? method : 'button',
    );
    assert.deepEqual(fixture.form.checkin, before);
    assert.deepEqual(fixture.changes, []);
  }
});

test('check-in type: recording locks the selector and logout fields with an explanation', async () => {
  for (const locked of [true, false]) {
    const fixture = await settingsFixture({ method: 'relogin' }, undefined, locked);
    const elements = descendants(fixture.render());
    const controls = elements.filter(
      (node) => ['select', 'input'].includes(node.type) && node.props['aria-label'],
    );
    assert.equal(controls.length, 4);
    assert.ok(controls.every((control) => control.props.disabled === locked));
    const typeField = elements.find(
      (node) => node.type === 'field' && node.props.label === '签到类型',
    );
    assert.equal(
      typeField.props.hint,
      locked
        ? '更改签到类型或退出设置前，请先结束或放弃本次学习'
        : '本站账号共用。先保存签到类型，再开始学习。',
    );
    assert.deepEqual(fixture.changes, []);
  }
});

test('check-in type: choosing login-as-checkin replaces old settings with a clean login-as-checkin configuration', async () => {
  const originalCheckin = {
    method: 'workflow',
    url: '/rewards',
    buttonSelector: '#legacy-button',
    logoutApiUrl: '/account/logout',
    logoutMenuSelector: '#account-menu',
    logoutSelector: '#logout',
    logoutStorageKeys: ['user'],
    learnedLoginAsCheckin: false,
    workflow: { identityPath: '/profile', steps: [{ type: 'click', selector: '#claim' }] },
  };
  const before = structuredClone(originalCheckin);
  const fixture = await settingsFixture(originalCheckin);
  fixture.select('none');
  assert.deepEqual(fixture.form.checkin, {
    method: 'none',
    learnedLoginAsCheckin: true,
    learnedLoginAsCheckinSource: 'explicit',
  });
  assert.deepEqual(fixture.calls.at(-1).options, { replaceCheckin: true });
  assert.deepEqual(originalCheckin, before);
  assert.equal(fixture.form.loginUrl, 'https://example.test/login');
  assert.match(textOf(fixture.render()), /不需要点击签到按钮/);
});

test('check-in type: choosing button check-in drops login-as-checkin and recorded workflow settings', async () => {
  const fixture = await settingsFixture({
    method: 'none',
    url: '/rewards',
    buttonSelector: '#legacy-button',
    logoutApiUrl: '/account/logout',
    learnedLoginAsCheckin: true,
    learnedLoginAsCheckinSource: 'explicit',
    workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
  });
  fixture.select('button');
  assert.deepEqual(fixture.form.checkin, { method: 'auto' });
  assert.deepEqual(fixture.calls.at(-1).options, { replaceCheckin: true });
});

test('check-in type: relogin uses saved logout settings first and fills missing settings from the relogin preset', async () => {
  const fixture = await settingsFixture(
    {
      method: 'none',
      url: '/custom-account',
      buttonSelector: '#legacy-button',
      logoutApiUrl: '/custom/logout',
      logoutMenuSelector: '#custom-menu',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
      workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
    },
    {
      preset: {
        checkin: {
          method: 'relogin',
          url: '/console',
          logoutApiUrl: '/api/user/logout',
          logoutMenuSelector: '#preset-menu',
          logoutSelector: 'text=退出',
          logoutStorageKeys: ['user', 'token', 'access_token'],
        },
      },
    },
  );
  fixture.select('relogin');
  assert.deepEqual(fixture.form.checkin, {
    method: 'relogin',
    logoutApiUrl: '/custom/logout',
    logoutMenuSelector: '#custom-menu',
    logoutSelector: 'text=退出',
    logoutStorageKeys: ['user', 'token', 'access_token'],
  });
  assert.deepEqual(fixture.calls.at(-1).options, { replaceCheckin: true });
});

test('check-in type: a relogin preset fills logout defaults when the site has none', async () => {
  const fixture = await settingsFixture(
    { method: 'button', url: '/rewards', buttonSelector: '#claim' },
    {
      preset: {
        checkin: {
          method: 'relogin',
          url: '/console',
          logoutApiUrl: '/api/user/logout',
          logoutMenuSelector: '#preset-menu',
          logoutSelector: 'text=退出',
          logoutStorageKeys: ['user', 'token'],
        },
      },
    },
  );
  fixture.select('relogin');
  assert.deepEqual(fixture.form.checkin, {
    method: 'relogin',
    logoutApiUrl: '/api/user/logout',
    logoutMenuSelector: '#preset-menu',
    logoutSelector: 'text=退出',
    logoutStorageKeys: ['user', 'token'],
  });
});

test('check-in type: an unknown site gets no guessed logout endpoint or selector', async () => {
  const fixture = await settingsFixture({ method: 'auto' });
  fixture.select('relogin');
  assert.deepEqual(fixture.form.checkin, { method: 'relogin' });
  const inputs = descendants(fixture.render()).filter(
    (node) => node.type === 'input' && node.props['aria-label'],
  );
  assert.deepEqual(
    inputs.map((input) => [input.props['aria-label'], input.props.value]),
    [
      ['签到退出接口', ''],
      ['退出菜单选择器', ''],
      ['退出按钮选择器', ''],
    ],
  );
  assert.match(textOf(fixture.render()), /填写退出接口或退出按钮选择器/);
  assert.match(textOf(fixture.render()), /学习只更新登录步骤和账号识别，保留退出设置/);
});

test('check-in type: a button preset does not provide relogin settings', async () => {
  const fixture = await settingsFixture(
    { method: 'auto' },
    { preset: { checkin: { method: 'button', logoutApiUrl: '/not-a-relogin-default' } } },
  );
  fixture.select('relogin');
  assert.deepEqual(fixture.form.checkin, { method: 'relogin' });
});

test('check-in type: logout input changes merge locally without clearing other relogin settings', async () => {
  const fixture = await settingsFixture({
    method: 'relogin',
    logoutApiUrl: '/saved/logout',
    logoutStorageKeys: ['user'],
  });
  const values = {
    签到退出接口: '/session/logout',
    退出菜单选择器: '#member-menu',
    退出按钮选择器: '#sign-out',
  };
  const fieldByLabel = {
    签到退出接口: 'logoutApiUrl',
    退出菜单选择器: 'logoutMenuSelector',
    退出按钮选择器: 'logoutSelector',
  };
  for (const input of descendants(fixture.render()).filter(
    (node) => node.type === 'input' && node.props['aria-label'],
  )) {
    const label = input.props['aria-label'];
    input.props.onChange({ target: { value: values[label] } });
    const call = fixture.calls.at(-1);
    assert.deepEqual(call.patch, { [fieldByLabel[label]]: values[label] });
    assert.equal(call.options, undefined);
  }
  assert.equal(fixture.calls.length, 3);
  assert.deepEqual(fixture.form.checkin, {
    method: 'relogin',
    logoutApiUrl: '/session/logout',
    logoutMenuSelector: '#member-menu',
    logoutSelector: '#sign-out',
    logoutStorageKeys: ['user'],
  });
});

test('check-in type: stored workflow replay and record preservation controls are gone', async () => {
  for (const checkin of [
    {
      method: 'none',
      workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
      workflowReplayDisabled: true,
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
    },
    {
      method: 'workflow',
      workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
    },
  ]) {
    const fixture = await settingsFixture(checkin);
    const tree = fixture.render();
    const buttonLabels = descendants(tree)
      .filter((node) => node.type === 'button')
      .map(textOf);
    assert.ok(!buttonLabels.includes('重新启用学习流程回放'));
    assert.ok(!buttonLabels.includes('自动识别（自主签到）'));
    assert.ok(!buttonLabels.some((label) => label.includes('自动识别')));
    assert.doesNotMatch(textOf(tree), /重新启用学习流程回放/);
    assert.doesNotMatch(textOf(tree), /保留记录|仅保留记录|保留但不执行/);
    assert.deepEqual(fixture.changes, []);
  }
});

test('check-in type: login-as-checkin instructions end after login and account confirmation', async () => {
  const fixture = await settingsFixture({ method: 'none' });
  const instructions = fixture.instructions('both', 'none');
  assert.match(instructions, /登录即签到/);
  assert.match(instructions, /个人资料页确认身份/);
  assert.match(instructions, /结束学习/);
  assert.match(instructions, /不需要寻找签到按钮/);
  assert.doesNotMatch(instructions, /完成一次签到/);
});
