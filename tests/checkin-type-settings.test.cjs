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
  scope.Yn = () => [];
  let form = {
    id: 'site-a',
    loginUrl: 'https://example.test/login',
    name: 'Example',
    checkin,
  };
  const changes = [];
  const render = () =>
    scope.Mo({
      form,
      checkinTypeEditingDisabled,
      onChange(patch) {
        changes.push(patch);
        form = { ...form, checkin: { ...form.checkin, ...patch } };
      },
    });
  return {
    render,
    changes,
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

test('check-in type: the shared patch function does not save or change the site', async () => {
  for (const type of ['button', 'none', 'relogin']) {
    const fixture = await settingsFixture({ method: 'none', logoutApiUrl: '/account/logout' });
    const before = structuredClone(fixture.form);
    const patch = fixture.typePatch(fixture.form, type);
    assert.deepEqual(fixture.form, before);
    assert.deepEqual(fixture.changes, []);
    fixture.select(type);
    assert.deepEqual(fixture.changes, [patch]);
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

test('check-in type: choosing login-as-checkin preserves site data and disables old replay', async () => {
  const originalCheckin = {
    method: 'workflow',
    url: '/rewards',
    logoutApiUrl: '/account/logout',
    workflow: { identityPath: '/profile', steps: [{ type: 'click', selector: '#claim' }] },
  };
  const before = structuredClone(originalCheckin);
  const fixture = await settingsFixture(originalCheckin);
  fixture.select('none');
  assert.equal(fixture.form.checkin.method, 'none');
  assert.equal(fixture.form.checkin.learnedLoginAsCheckin, true);
  assert.equal(fixture.form.checkin.learnedLoginAsCheckinSource, 'explicit');
  assert.equal(fixture.form.checkin.workflowReplayDisabled, true);
  assert.equal(fixture.form.checkin.url, '/rewards');
  assert.equal(fixture.form.checkin.logoutApiUrl, '/account/logout');
  assert.deepEqual(fixture.form.checkin.workflow, before.workflow);
  assert.deepEqual(originalCheckin, before);
  assert.equal(fixture.form.loginUrl, 'https://example.test/login');
  assert.match(textOf(fixture.render()), /不需要点击签到按钮/);
});

test('check-in type: choosing button check-in clears login-as-checkin and keeps recorded data', async () => {
  const fixture = await settingsFixture({
    method: 'none',
    learnedLoginAsCheckin: true,
    learnedLoginAsCheckinSource: 'explicit',
    workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
  });
  fixture.select('button');
  assert.equal(fixture.form.checkin.method, 'auto');
  assert.equal(fixture.form.checkin.workflowReplayDisabled, true);
  assert.equal(fixture.form.checkin.learnedLoginAsCheckin, undefined);
  assert.equal(fixture.form.checkin.learnedLoginAsCheckinSource, undefined);
  assert.deepEqual(fixture.form.checkin.workflow.route, ['/profile']);
});

test('check-in type: relogin restores known logout settings and preserves custom settings', async () => {
  const fixture = await settingsFixture(
    {
      method: 'none',
      url: '/custom-account',
      logoutApiUrl: '/custom/logout',
      logoutMenuSelector: '#custom-menu',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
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
  assert.equal(fixture.form.checkin.method, 'relogin');
  assert.equal(fixture.form.checkin.url, '/custom-account');
  assert.equal(fixture.form.checkin.logoutApiUrl, '/custom/logout');
  assert.equal(fixture.form.checkin.logoutMenuSelector, '#custom-menu');
  assert.equal(fixture.form.checkin.logoutSelector, 'text=退出');
  assert.deepEqual(fixture.form.checkin.logoutStorageKeys, ['user', 'token', 'access_token']);
  assert.equal(fixture.form.checkin.learnedLoginAsCheckin, undefined);
  assert.equal(fixture.form.checkin.learnedLoginAsCheckinSource, undefined);
  assert.equal(fixture.form.checkin.workflowReplayDisabled, true);
});

test('check-in type: an unknown site gets no guessed logout endpoint or selector', async () => {
  const fixture = await settingsFixture({ method: 'auto' });
  fixture.select('relogin');
  assert.equal(fixture.form.checkin.method, 'relogin');
  assert.equal(fixture.form.checkin.logoutApiUrl, undefined);
  assert.equal(fixture.form.checkin.logoutSelector, undefined);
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
  assert.equal(fixture.form.checkin.logoutApiUrl, undefined);
});

test('check-in type: logout input changes update the same site check-in settings', async () => {
  const fixture = await settingsFixture({ method: 'relogin', logoutStorageKeys: ['user'] });
  const values = {
    签到退出接口: '/session/logout',
    退出菜单选择器: '#member-menu',
    退出按钮选择器: '#sign-out',
  };
  for (const input of descendants(fixture.render()).filter(
    (node) => node.type === 'input' && node.props['aria-label'],
  )) {
    input.props.onChange({ target: { value: values[input.props['aria-label']] } });
  }
  assert.equal(fixture.form.checkin.method, 'relogin');
  assert.equal(fixture.form.checkin.logoutApiUrl, '/session/logout');
  assert.equal(fixture.form.checkin.logoutMenuSelector, '#member-menu');
  assert.equal(fixture.form.checkin.logoutSelector, '#sign-out');
  assert.deepEqual(fixture.form.checkin.logoutStorageKeys, ['user']);
});

test('check-in type: existing workflow review and re-enable controls remain available', async () => {
  const fixture = await settingsFixture({
    method: 'none',
    workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
  });
  const tree = fixture.render();
  assert.match(textOf(tree), /查看保存的流程/);
  const enableReplay = descendants(tree).find(
    (node) => node.type === 'button' && textOf(node) === '重新启用学习流程回放',
  );
  enableReplay.props.onClick();
  assert.equal(fixture.form.checkin.method, 'workflow');
  assert.equal(fixture.form.checkin.workflowReplayDisabled, false);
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
