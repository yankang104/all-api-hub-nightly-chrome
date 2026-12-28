const assert = require('node:assert/strict');
const test = require('node:test');

test('Workflow editor and execution share action rules and execution checks the saved route', async () => {
  const { validateLearnedWorkflow } = await import('../src/modules/learning/view.js');
  const { checkinService } = await import('../src/modules/checkin/service.js');
  const site = { loginUrl: 'https://site.test/login' };
  const workflow = { route: ['/home', '/daily'], steps: [{ type: 'scroll', ratio: 2 }] };
  const messages = ['工作流第 1的 ratio 必须是 0..1 的数字'];
  assert.deepEqual(validateLearnedWorkflow(site, workflow), messages);
  assert.deepEqual(checkinService.workflowErrors(site, workflow), messages);
  workflow.steps = [{ type: 'click', selector: '#claim', path: '/daily', routeIndex: 0 }];
  assert.deepEqual(validateLearnedWorkflow(site, workflow), []);
  assert.deepEqual(checkinService.workflowErrors(site, workflow), [
    '工作流第 1的操作页面与学习路线序号不一致',
  ]);
});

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

function workflowPanel(tree) {
  return descendants(tree).find((node) => node.props['data-site-workflow']);
}

function workflowSteps(tree) {
  return descendants(tree).filter((node) => node.props['data-workflow-step']);
}

function stepAt(tree, index) {
  const step = workflowSteps(tree).find((node) => node.props['data-workflow-step'] === index);
  assert.ok(step, `Missing workflow step ${index}`);
  return step;
}

function descriptionOf(step) {
  return textOf(descendants(step).find((node) => node.props['data-workflow-description']));
}

function pageOf(step) {
  return textOf(descendants(step).find((node) => node.props['data-workflow-page']));
}

function branchesOf(step) {
  return step.props.children
    .flat(Infinity)
    .filter((child) => child?.props?.['data-workflow-branch']);
}

function workflowActionButton(node, stepIndex, action) {
  const button = descendants(node).find(
    (element) =>
      element.type === 'button' &&
      element.props['data-workflow-step-action'] === stepIndex &&
      element.props['data-workflow-action'] === action,
  );
  assert.ok(button, `Missing ${action} action for workflow step ${stepIndex}`);
  return button;
}

function stageTab(panel, id) {
  const tab = descendants(panel).find((node) => node.props['data-workflow-stage-tab'] === id);
  assert.ok(tab, `Missing workflow stage tab ${id}`);
  return tab;
}

function stagePanel(panel, id) {
  const stage = descendants(panel).find((node) => node.props['data-workflow-stage-panel'] === id);
  assert.ok(stage, `Missing workflow stage panel ${id}`);
  return stage;
}

function flowNode(panel, id) {
  return stagePanel(panel, id);
}

function stageTabIds(panel) {
  return descendants(panel)
    .filter((node) => node.props['data-workflow-stage-tab'])
    .map((node) => node.props['data-workflow-stage-tab']);
}

function routeMap(panel) {
  const map = descendants(panel).find((node) => node.props['data-workflow-route-map']);
  assert.ok(map, 'Missing workflow route map');
  return map;
}

function exceptionDetails(panel) {
  const details = descendants(panel).find((node) => node.props['data-workflow-exceptions']);
  assert.ok(details, 'Missing workflow exception details');
  return details;
}

function savedSite(id, workflow) {
  return {
    id,
    name: id,
    loginUrl: 'https://shared.test/login',
    checkin: { method: 'workflow', workflow },
  };
}

function account(id, siteId) {
  return { id, siteId, username: `${id}-user`, password: `${id}-password` };
}

async function siteCardFixture() {
  const sites = await import('../src/modules/sites/view.js');
  const accounts = await import('../src/modules/accounts/view.js');
  const learning = await import('../src/modules/learning/view.js');
  const proxies = await import('../src/modules/proxies/view.js');
  const element = (type, props, key) => {
    assert.notEqual(type, undefined);
    return { type, props, key };
  };
  const scope = new Proxy(
    {
      G: {
        useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
        useEffect() {},
      },
      W: { jsx: element, jsxs: element, Fragment: 'fragment' },
      w: { section: 'section', span: 'motion.span', div: 'motion.div' },
      R: (...classNames) => classNames.filter(Boolean).join(' '),
      Lt: (url) => new URL(url).hostname,
      se: () => ({ family: 'unknown' }),
      te: () => ({ balance: null }),
      F: () => ({ missing: 0 }),
      ce: () => '未获取',
    },
    { get: (target, key) => (key in target ? target[key] : key) },
  );
  accounts.appRuntime.register(scope);
  learning.appRuntime.register(scope);
  proxies.sharedUiRuntime.register(scope);
  sites.appRuntime.register(scope);
  scope.P = scope.wd;
  scope.L = scope.Td;
  return {
    scope,
    render(site, siteAccounts = [], options = {}) {
      return scope.ro({
        site,
        accounts: siteAccounts,
        proxies: [],
        proxyUsage: {},
        statusOf: () => 'pending',
        resultOf: () => undefined,
        liveOf: () => undefined,
        balanceOf: () => undefined,
        isQueued: () => false,
        selectedAccountIds: new Set(),
        ...options,
        onSaveWorkflow: options.onSaveWorkflow ?? (async () => {}),
        onRemoveWorkflow: options.onRemoveWorkflow ?? (async () => {}),
      });
    },
  };
}

test('site workflow cards render only each site saved route and steps, even on one host', async () => {
  const fixture = await siteCardFixture();
  const first = savedSite('site-first', {
    route: ['/first/profile', '/first/reward'],
    steps: [{ type: 'click', selector: 'text=First reward', routeIndex: 1 }],
  });
  const second = savedSite('site-second', {
    route: ['/second/account', '/second/gift'],
    steps: [{ type: 'click', selector: '#second-gift', routeIndex: 1 }],
  });
  const firstPanel = workflowPanel(fixture.render(first, [account('first-account', first.id)]));
  const secondPanel = workflowPanel(
    fixture.render(second, [account('second-account', second.id)], {
      sharedFlowFrom: first,
    }),
  );
  assert.equal(firstPanel.type, 'details');
  assert.equal(firstPanel.props['data-site-workflow'], first.id);
  assert.equal(firstPanel.props['data-workflow-method'], 'workflow');
  assert.deepEqual(stageTabIds(firstPanel), ['login', 'identity', 'checkin', 'result', 'logout']);
  assert.deepEqual(stageTabIds(secondPanel), stageTabIds(firstPanel));
  assert.equal(stageTab(firstPanel, 'login').props['aria-selected'], true);
  assert.equal(stagePanel(firstPanel, 'login').props.hidden, false);
  assert.equal(stagePanel(firstPanel, 'checkin').props.hidden, true);
  assert.match(textOf(routeMap(firstPanel)), /\/first\/profile.*\/first\/reward/);
  assert.equal(routeMap(stagePanel(firstPanel, 'checkin')), routeMap(firstPanel));
  assert.match(textOf(firstPanel), /点击「First reward」/);
  assert.doesNotMatch(textOf(firstPanel), /second|undefined/);
  assert.match(textOf(routeMap(secondPanel)), /\/second\/account.*\/second\/gift/);
  assert.match(textOf(secondPanel), /#second-gift/);
  assert.doesNotMatch(textOf(secondPanel), /\/first\/|First reward|undefined/);

  const unlearnedPanel = workflowPanel(
    fixture.render({ ...second, checkin: { method: 'auto' } }, [], { sharedFlowFrom: first }),
  );
  assert.equal(unlearnedPanel.props['data-workflow-method'], 'auto');
  assert.match(textOf(unlearnedPanel), /本站流程 · 自动识别/);
  assert.match(textOf(flowNode(unlearnedPanel, 'checkin')), /不回放旧学习步骤/);
  assert.deepEqual(stageTabIds(unlearnedPanel), stageTabIds(firstPanel));
  assert.equal(
    descendants(unlearnedPanel).some((node) => node.props['data-workflow-route-map']),
    false,
  );
  assert.doesNotMatch(textOf(unlearnedPanel), /First reward/);
});

test('login and identity stages expose safe site URLs and configured identity sources', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render({
      id: 'site-identity-urls',
      name: 'Identity URLs',
      loginUrl: 'https://identity.test/sign-in?from=extension',
      identitySource: {
        endpoint: '/api/user/me?token=secret',
        pagePath: '/account/profile?view=private',
      },
      checkin: { method: 'auto', url: '/check-in' },
    }),
  );

  assert.match(textOf(stageTab(panel, 'login')), /登录.*\/sign-in/);
  assert.match(textOf(stageTab(panel, 'identity')), /个人信息识别.*\/account\/profile/);
  assert.doesNotMatch(textOf(stageTab(panel, 'identity')), /api/);
  assert.match(
    textOf(stagePanel(panel, 'identity')),
    /身份接口.*\/api\/user\/me.*身份页.*\/account\/profile/,
  );
  assert.doesNotMatch(textOf(panel), /\?from=|\?token=|\?view=|secret/);

  const currentPagePanel = workflowPanel(
    fixture.render({
      id: 'site-current-identity',
      name: 'Current Identity',
      loginUrl: 'https://current.test/login',
      checkin: { method: 'auto' },
    }),
  );
  assert.match(textOf(stageTab(currentPagePanel, 'identity')), /个人信息识别.*当前页/);
  assert.match(textOf(stagePanel(currentPagePanel, 'identity')), /身份来源.*当前页/);
});

test('site workflow: the two page addresses use the saved profile and actual check-in action', async () => {
  const fixture = await siteCardFixture();
  for (const checkinPath of ['/app#/daily', '/app#/my-card', '/app#daily']) {
    const site = savedSite('page-addresses', {
      identityPath: '/old',
      checkinPath,
      route: ['/old', checkinPath],
      steps: [],
    });
    site.identitySource = { endpoint: '/api/v1/auth/me', pagePath: '/app#/my-card' };
    const panel = workflowPanel(fixture.render(site));
    const pages = descendants(panel).find((node) => node.props['data-workflow-pages']);
    assert.equal(
      textOf(pages),
      '个人信息页https://shared.test/app#/my-card签到页https://shared.test' + checkinPath,
    );
    assert.match(textOf(stageTab(panel, 'identity')), /my-card/);
    assert.ok(textOf(stageTab(panel, 'checkin')).endsWith(checkinPath));
    assert.match(textOf(stagePanel(panel, 'identity')), /身份接口.*auth\/me/);
  }
});

test('site workflow: all saved profiles offer the same check when the API cannot identify the account', async () => {
  const fixture = await siteCardFixture();
  const site = savedSite('session-profile', {
    route: ['/user', '/user/checkins'],
    identityPath: '/user',
    checkinPath: '/user/checkins',
    steps: [],
  });
  site.loginUrl = 'https://orevx.ai/login';
  const loginText = (settings) =>
    textOf(stagePanel(workflowPanel(fixture.render({ ...site, ...settings })), 'login'));
  assert.match(loginText({}), /缺少会话 Token.*已保存的个人信息页/);
  for (const settings of [
    { loginUrl: 'https://free.hiyo.top/login' },
    { loginUrl: 'https://orevx.ai.example.test/login' },
    { loginUrl: 'https://orevx.ai:8443/login' },
    { loginUrl: 'http://orevx.ai/login' },
    { identitySource: { endpoint: '/api/me' } },
    { identitySource: { pagePath: '/user', tokenKey: 'custom-token' } },
    { tokenConfig: { identityEndpoint: '/api/current' } },
  ]) {
    assert.match(loginText(settings), /接口超时.*缺少会话 Token.*已保存的个人信息页/);
  }
});

test('site workflow: an identity endpoint alone supplies no personal page address', async () => {
  const fixture = await siteCardFixture();
  const site = savedSite('missing-profile', {
    checkinPath: '/daily',
    route: ['/daily'],
    steps: [],
  });
  site.identitySource = { endpoint: '/api/v1/auth/me' };
  const panel = workflowPanel(fixture.render(site));
  assert.match(textOf(stageTab(panel, 'identity')), /未记录/);
  assert.match(textOf(panel), /个人信息页未记录签到页https:\/\/shared.test\/daily/);
  assert.doesNotMatch(textOf(panel), /\/profile/);
});

test('layered site process keeps five shared stages and nests the learned check-in branch', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render(
      savedSite('site-process', {
        route: ['/profile', '/reward'],
        identityPath: '/profile',
        checkinPath: '/reward',
        steps: [{ type: 'click', selector: '#claim', label: '签到', routeIndex: 1 }],
      }),
    ),
  );

  assert.deepEqual(stageTabIds(panel), ['login', 'identity', 'checkin', 'result', 'logout']);
  const tabs = descendants(panel).filter((node) => node.props['data-workflow-stage-tab']);
  assert.deepEqual(
    tabs.map((tab) => tab.props.role),
    ['tab', 'tab', 'tab', 'tab', 'tab'],
  );
  assert.deepEqual(
    tabs.map((tab) => tab.props['aria-selected']),
    [true, false, false, false, false],
  );
  assert.equal(
    stageTab(panel, 'login').props['aria-controls'],
    stagePanel(panel, 'login').props.id,
  );
  assert.equal(stagePanel(panel, 'login').props.hidden, false);
  assert.equal(stagePanel(panel, 'identity').props.hidden, true);
  assert.equal(stagePanel(panel, 'checkin').props.role, 'tabpanel');

  const entries = descendants(panel).filter((node) => node.props['data-workflow-entry']);
  assert.deepEqual(
    entries.map((node) => node.props['data-workflow-entry']),
    ['login', 'identity'],
  );
  assert.match(textOf(entries), /显示登录页.*已有账号登录.*个人信息识别/);
  assert.match(textOf(stagePanel(panel, 'login')), /本站登录入口.*login/);
  assert.match(textOf(stagePanel(panel, 'login')), /已有账号登录.*跳过登录/);
  assert.match(textOf(stagePanel(panel, 'login')), /只看到账号区域.*已保存的个人信息页/);
  assert.match(textOf(stagePanel(panel, 'login')), /接口超时.*缺少会话 Token/);
  assert.match(textOf(stagePanel(panel, 'identity')), /身份来源.*身份页.*profile/);
  assert.match(
    textOf(stagePanel(panel, 'identity')),
    /提交前确认当前是其他账号.*退出旧账号.*登录目标账号.*再次识别/,
  );
  assert.match(textOf(stagePanel(panel, 'identity')), /提交后换号.*停止当前账号/);
  assert.match(textOf(stagePanel(panel, 'checkin')), /签到方式 · 学习流程.*\/reward/);
  assert.match(textOf(stagePanel(panel, 'checkin')), /按学习步骤签到 · 1 步/);
  assert.match(
    textOf(stagePanel(panel, 'result')),
    /总额度 = 剩余额度.*已用额度.*金额未知.*不重复操作/,
  );
  assert.match(
    textOf(stagePanel(panel, 'logout')),
    /每个账号结束后.*清除本站 Cookie.*确认已退出.*继续下一个账号/,
  );
  assert.match(textOf(stagePanel(panel, 'logout')), /退出失败.*保留签到结果/);
  assert.doesNotMatch(textOf(panel), /保留当前登录|已有目标账号会话/);

  const visits = descendants(routeMap(panel)).filter(
    (node) => 'data-workflow-route-visit' in node.props,
  );
  assert.equal(visits.length, 2);
  assert.match(textOf(visits[0]), /#1.*\/profile.*身份/);
  assert.match(textOf(visits[1]), /#2.*\/reward.*签到.*1 步/);

  const actions = descendants(panel).find((node) => node.props['data-workflow-actions-details']);
  assert.equal(actions.type, 'details');
  assert.equal(actions.props.open, true);
  const groups = descendants(actions).filter((node) =>
    Object.hasOwn(node.props, 'data-workflow-page-group'),
  );
  assert.deepEqual(
    groups.map((node) => node.props['data-workflow-page-group']),
    ['/reward'],
  );
  assert.match(textOf(groups[0]), /\/reward · #2.*1 步.*点击「签到」/);
  const repeatedPageLabel = descendants(stepAt(groups[0], '1')).find(
    (node) => node.props['data-workflow-page'] === '1',
  );
  assert.equal(repeatedPageLabel.props.className, 'sr-only');
  assert.equal(routeMap(stagePanel(panel, 'checkin')), routeMap(panel));
  assert.equal(descendants(stagePanel(panel, 'checkin')).includes(actions), true);
  const selectedStages = [];
  fixture.scope.G.useState = (initial) => [
    typeof initial === 'function' ? initial() : initial,
    (value) => selectedStages.push(value),
  ];
  const interactive = workflowPanel(
    fixture.render(savedSite('site-nav', { route: [], steps: [] })),
  );
  descendants(interactive)
    .find((node) => node.props['data-workflow-entry'] === 'identity')
    .props.onClick();
  stageTab(interactive, 'checkin').props.onClick();
  stageTab(interactive, 'result').props.onClick();
  stageTab(interactive, 'logout').props.onClick();
  assert.deepEqual(selectedStages, ['identity', 'checkin', 'result', 'logout']);
  const exceptions = exceptionDetails(panel);
  assert.equal(exceptions.type, 'details');
  assert.equal(exceptions.props.open, undefined);
  assert.match(textOf(panel.props.children[0]), /4 页|2 页/);
  assert.match(textOf(exceptions), /全程检查/);
  assert.match(textOf(exceptions), /普通公告关闭后继续/);
  assert.match(textOf(exceptions), /停止当前账号，继续队列/);
  assert.match(textOf(exceptions), /提交后不重复操作/);
});

test('relogin branch contains balance, logout, second login, second identity and amount comparison', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render({
      id: 'site-relogin',
      name: 'Relogin',
      loginUrl: 'https://relogin.test/sign-in?from=extension',
      checkin: {
        method: 'relogin',
        logoutApiUrl: '/api/logout?token=must-not-render',
      },
    }),
  );

  assert.equal(panel.props['data-workflow-method'], 'relogin');
  assert.deepEqual(stageTabIds(panel), ['login', 'identity', 'checkin', 'result', 'logout']);
  const checkin = stagePanel(panel, 'checkin');
  const reloginBranch = descendants(checkin).find(
    (node) => node.props['data-workflow-relogin-branch'],
  );
  assert.ok(reloginBranch);
  assert.equal(descendants(checkin).includes(reloginBranch), true);
  assert.deepEqual(
    descendants(reloginBranch)
      .filter((node) => node.props['data-workflow-relogin-step'])
      .map((node) => node.props['data-workflow-relogin-step']),
    [`balance`, `logout`, `login-again`, `identity-again`],
  );
  assert.match(textOf(checkin), /签到方式 · 退出再登录/);
  assert.match(textOf(checkin), /记录退出前余额.*读取当前账号余额并保存为退出前基线/);
  assert.match(textOf(checkin), /退出.*\/api\/logout.*调用配置的退出接口/);
  assert.match(textOf(checkin), /再次登录.*\/sign-in.*完成第二次登录/);
  assert.match(textOf(checkin), /再次识别.*当前页.*连续核对当前账号/);
  assert.doesNotMatch(textOf(panel), /保留第二次登录|保留当前登录/);
  assert.doesNotMatch(textOf(panel), /must-not-render|[?]from=/);
  assert.match(
    textOf(stagePanel(panel, 'result')),
    /比较退出前与第二次登录后的总额度.*身份一致.*金额未知/,
  );
  assert.match(
    textOf(stagePanel(panel, 'logout')),
    /再退出第二次登录的账号.*调用本站退出接口.*logout/,
  );

  const buttonLogoutPanel = workflowPanel(
    fixture.render({
      id: 'site-relogin-button',
      name: 'Relogin button',
      loginUrl: 'https://relogin-button.test/login',
      checkin: { method: 'relogin', logoutSelector: '#logout-private' },
    }),
  );
  assert.match(textOf(stagePanel(buttonLogoutPanel, 'checkin')), /退出.*退出按钮/);
  assert.doesNotMatch(textOf(buttonLogoutPanel), /#logout-private/);
});

test('each site method renders its own short action, path, and evidence label', async () => {
  const fixture = await siteCardFixture();
  const cases = [
    {
      id: 'button',
      checkin: { method: 'button', url: '/button-checkin?token=secret' },
      method: 'button',
      expected: [/点击签到按钮/, /\/button-checkin/, /已签到则不再点击/],
      operation: /保存点击前余额.*点击签到按钮一次/,
      hidden: /secret/,
    },
    {
      id: 'auto',
      checkin: { method: 'auto', url: '/auto-checkin' },
      method: 'auto',
      expected: [/自动查找签到/, /\/auto-checkin/, /不回放旧学习步骤/],
      operation: /查找签到入口.*不回放旧学习步骤/,
      hidden: /\?/,
    },
    {
      id: 'login-as-checkin',
      checkin: { method: 'none', learnedLoginAsCheckin: true },
      method: 'login-as-checkin',
      expected: [/登录即签到/, /当前页/, /已有登录不等于本轮成功/],
      operation: /确认本轮登录.*本轮实际登录/,
      hidden: /undefined/,
    },
    {
      id: 'api',
      checkin: { method: 'api', apiUrl: 'https://api.example.test/v1/checkin?token=secret' },
      method: 'api',
      expected: [/调用签到接口/, /https:\/\/api\.example\.test\/v1\/checkin/, /只提交一次/],
      operation: /保存本轮提交标记.*调用签到接口一次/,
      hidden: /secret/,
    },
    {
      id: 'claim',
      checkin: { method: 'claim', url: '/claim?code=secret' },
      method: 'claim',
      expected: [/领取并提交/, /\/claim/, /已领取不重复提交/],
      operation: /打开领取入口.*填写并提交领取/,
      hidden: /secret/,
    },
    {
      id: 'unsupported',
      checkin: { method: 'legacy' },
      method: 'unsupported',
      expected: [/无法执行/, /签到方式未配置/, /需要修正站点设置/],
      operation: /读取签到方式.*无法执行/,
      hidden: /undefined/,
    },
  ];

  for (const siteCase of cases) {
    const panel = workflowPanel(
      fixture.render({
        id: siteCase.id,
        name: siteCase.id,
        loginUrl: `https://${siteCase.id}.test/login`,
        checkin: siteCase.checkin,
      }),
    );
    assert.equal(panel.props['data-workflow-method'], siteCase.method);
    const checkin = flowNode(panel, 'checkin');
    for (const pattern of siteCase.expected) assert.match(textOf(checkin), pattern);
    const operations = descendants(checkin).find(
      (node) => node.props['data-workflow-operation-group'] === `checkin-${siteCase.method}`,
    );
    assert.match(textOf(operations), siteCase.operation);
    assert.ok(
      descendants(operations).filter((node) => node.props['data-workflow-operation'] !== undefined)
        .length > 0,
    );
    if (siteCase.method === 'login-as-checkin') {
      assert.match(textOf(stagePanel(panel, 'result')), /本轮登录后出现成功提示/);
      assert.match(textOf(stagePanel(panel, 'result')), /本轮登录前后的总额度/);
    }
    assert.doesNotMatch(textOf(panel), siteCase.hidden);
    assert.equal(
      descendants(panel).some((node) => node.props['data-workflow-recorded-actions']),
      false,
    );
  }
});

test('repeated pages keep compact visit positions and action counts', async () => {
  const fixture = await siteCardFixture();
  const tree = fixture.render(
    savedSite('site-repeat', {
      route: ['/profile', '/reward', '/profile', '/reward'],
      identityPath: '/profile',
      checkinPath: '/reward',
      steps: [
        {
          type: 'click',
          selector: '#open-reward',
          label: '打开奖励页',
          path: '/wrong',
          routeIndex: 0,
        },
        { type: 'click', selector: '#first-claim', label: '首次领取', routeIndex: 1 },
        { type: 'click', selector: '#return-to-reward', label: '返回奖励页', routeIndex: 2 },
        { type: 'assert', text: ['Completed'], result: 'success', routeIndex: 3 },
      ],
    }),
  );
  const panel = workflowPanel(tree);
  assert.equal(workflowSteps(panel).length, 4);
  const visits = descendants(panel).filter((node) => 'data-workflow-route-visit' in node.props);
  assert.match(textOf(visits[0]), /#1.*\/profile.*身份.*1 步/);
  assert.match(textOf(visits[1]), /#2.*\/reward.*签到.*1 步/);
  assert.match(textOf(visits[2]), /#3.*\/profile.*身份.*1 步/);
  assert.match(textOf(visits[3]), /#4.*\/reward.*签到.*1 步/);
  assert.deepEqual(stageTabIds(panel), ['login', 'identity', 'checkin', 'result', 'logout']);
  assert.match(textOf(flowNode(panel, 'identity')), /身份来源.*身份页.*\/profile/);
  assert.match(
    textOf(flowNode(panel, 'checkin')),
    /签到方式 · 学习流程.*\/reward.*按学习步骤签到 · 4 步/,
  );
  assert.match(textOf(panel.props.children[0]), /4 页 \/ 4 步/);
  assert.equal(pageOf(stepAt(panel, '1')), '/profile · #1');
  assert.equal(descriptionOf(stepAt(panel, '1')), '点击「打开奖励页」');
  const actions = descendants(panel).find((node) => node.props['data-workflow-actions-details']);
  assert.equal(actions.props.open, true);
  assert.equal(
    descendants(panel).some((node) => node.props['data-workflow-next']),
    false,
  );
  assert.doesNotMatch(descriptionOf(stepAt(panel, '1')), /#open-reward|\/wrong/);
});

test('legacy steps use the current page without guessing from the route or navigation target', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render(
      savedSite('site-legacy', {
        route: ['/known-route'],
        steps: [
          { type: 'navigate', url: '/navigation-target' },
          { type: 'click', selector: '#old-step' },
          { type: 'wait', ms: 100, path: '/saved-step-page' },
          { type: 'click', selector: '#missing-visit', routeIndex: 3 },
        ],
      }),
    ),
  );
  assert.equal(pageOf(stepAt(panel, '1')), '当前页');
  assert.equal(descriptionOf(stepAt(panel, '1')), '打开本站页面 /navigation-target');
  assert.equal(pageOf(stepAt(panel, '3')), '/saved-step-page');
  assert.equal(pageOf(stepAt(panel, '4')), '#4');
  assert.doesNotMatch(
    textOf(descendants(stepAt(panel, '1')).find((node) => node.props['data-workflow-page'])),
    /known-route|navigation-target/,
  );
  const noRoute = workflowPanel(
    fixture.render(savedSite('site-no-route', { steps: [{ type: 'wait', ms: 100 }] })),
  );
  assert.match(textOf(routeMap(noRoute)), /页面路线未记录/);
  assert.equal(pageOf(stepAt(noRoute, '1')), '当前页');
});

test('path conditions supply the page for their matching branch and readable control names', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render(
      savedSite('site-condition-page', {
        route: [],
        steps: [
          {
            type: 'if',
            condition: { type: 'path', pattern: '/dashboard/overview*' },
            then: [
              {
                type: 'click',
                selector: '#root > div:nth-of-type(2) > button',
                fingerprint: { tag: 'button', text: '立即签到' },
              },
            ],
            else: [
              {
                type: 'click',
                selector: '#notice-close',
                fingerprint: { tag: 'button', aria: '关闭提示' },
              },
            ],
          },
        ],
      }),
    ),
  );
  assert.equal(pageOf(stepAt(panel, '1')), '/dashboard/overview');
  assert.equal(pageOf(stepAt(panel, '1.then.1')), '/dashboard/overview');
  assert.equal(pageOf(stepAt(panel, '1.else.1')), '当前页');
  assert.equal(descriptionOf(stepAt(panel, '1.then.1')), '点击「立即签到」');
  assert.equal(descriptionOf(stepAt(panel, '1.else.1')), '点击「关闭提示」');
  assert.doesNotMatch(descriptionOf(stepAt(panel, '1.then.1')), /#root|nth-of-type/);
});

test('workflow editing moves and deletes middle steps while preserving routes and branch rules', async () => {
  const fixture = await siteCardFixture();
  const savedWorkflows = [];
  const workflow = {
    route: ['/reward'],
    identityPath: '/reward',
    checkinPath: '/reward',
    steps: [
      { type: 'click', selector: '#prepare', label: '准备', routeIndex: 0, path: '/reward' },
      {
        type: 'if',
        condition: { type: 'path', pattern: '/reward' },
        routeIndex: 0,
        then: [{ type: 'click', selector: '#claim', label: '签到', routeIndex: 0 }],
        else: [{ type: 'wait', ms: 200, routeIndex: 0 }],
      },
      { type: 'scroll', ratio: 0.4, routeIndex: 0 },
    ],
  };
  const tree = fixture.render(savedSite('site-edit', structuredClone(workflow)), [], {
    onSaveWorkflow: async (updatedWorkflow) => {
      savedWorkflows.push(updatedWorkflow);
    },
  });
  const panel = workflowPanel(tree);

  await workflowActionButton(stepAt(panel, '1'), '1', 'move-down').props.onClick();
  assert.deepEqual(
    savedWorkflows.at(-1).steps.map((step) => step.type),
    ['if', 'click', 'scroll'],
  );
  assert.deepEqual(savedWorkflows.at(-1).route, ['/reward']);
  assert.equal(savedWorkflows.at(-1).steps[1].routeIndex, 0);
  assert.equal(savedWorkflows.at(-1).steps[1].path, '/reward');

  await workflowActionButton(stepAt(panel, '2.else.1'), '2.else.1', 'delete').props.onClick();
  assert.equal(savedWorkflows.at(-1).steps[1].else, undefined);

  assert.equal(
    workflowActionButton(stepAt(panel, '2.then.1'), '2.then.1', 'delete').props.disabled,
    true,
  );

  await workflowActionButton(stepAt(panel, '2'), '2', 'delete').props.onClick();
  assert.deepEqual(
    savedWorkflows.at(-1).steps.map((step) => step.type),
    ['click', 'scroll'],
  );
});

test('workflow editing blocks cross-page moves and removal of the final required step', async () => {
  const fixture = await siteCardFixture();
  const workflow = {
    route: ['/profile', '/reward'],
    steps: [
      { type: 'click', selector: '#profile', label: '资料', routeIndex: 0 },
      { type: 'click', selector: '#reward', label: '签到', routeIndex: 1 },
    ],
  };
  const panel = workflowPanel(fixture.render(savedSite('site-page-lock', workflow)));
  assert.equal(workflowActionButton(stepAt(panel, '1'), '1', 'move-down').props.disabled, true);
  assert.equal(workflowActionButton(stepAt(panel, '2'), '2', 'move-up').props.disabled, true);

  const singlePanel = workflowPanel(
    fixture.render(
      savedSite('site-single-step', {
        route: ['/reward'],
        steps: [{ type: 'click', selector: '#reward', label: '签到', routeIndex: 0 }],
      }),
    ),
  );
  assert.equal(workflowActionButton(stepAt(singlePanel, '1'), '1', 'delete').props.disabled, true);

  const navigatePanel = workflowPanel(
    fixture.render(
      savedSite('site-navigate-lock', {
        route: ['/start'],
        steps: [
          { type: 'navigate', url: '/start', routeIndex: 0 },
          { type: 'click', selector: '#claim', label: '签到', routeIndex: 0 },
        ],
      }),
    ),
  );
  assert.equal(
    workflowActionButton(stepAt(navigatePanel, '1'), '1', 'move-down').props.disabled,
    true,
  );
  assert.equal(
    workflowActionButton(stepAt(navigatePanel, '2'), '2', 'move-up').props.disabled,
    true,
  );
});

test('workflow editing removes the whole saved workflow after confirmation', async () => {
  const fixture = await siteCardFixture();
  let removed = 0;
  const tree = fixture.render(
    savedSite('site-remove', {
      route: ['/reward'],
      steps: [{ type: 'click', selector: '#claim', label: '签到', routeIndex: 0 }],
    }),
    [],
    {
      onRemoveWorkflow: async () => {
        removed += 1;
      },
    },
  );
  const originalConfirm = globalThis.confirm;
  globalThis.confirm = () => false;
  try {
    const removeButton = descendants(workflowPanel(tree)).find(
      (node) => node.props['data-workflow-remove'],
    );
    await removeButton.props.onClick();
    assert.equal(removed, 0);
    globalThis.confirm = () => true;
    await removeButton.props.onClick();
  } finally {
    globalThis.confirm = originalConfirm;
  }
  assert.equal(removed, 1);
});

test('condition branches stay separate and each branch continues at the following shared step', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render(
      savedSite('site-branches', {
        route: ['/profile', '/reward', '/finished'],
        steps: [
          {
            type: 'if',
            routeIndex: 0,
            condition: { type: 'text', words: ['Claim available'] },
            then: [
              { type: 'click', selector: '#claim', routeIndex: 1 },
              {
                type: 'if',
                routeIndex: 1,
                condition: { type: 'selector', selector: '#confirmation' },
                then: [{ type: 'click', selector: '#confirm', routeIndex: 1 }],
                else: [{ type: 'wait', selector: '#settled', routeIndex: 1 }],
              },
            ],
            else: [{ type: 'assert', text: ['Already claimed'], routeIndex: 0 }],
          },
          { type: 'assert', text: ['Saved'], result: 'success', routeIndex: 2 },
        ],
      }),
    ),
  );
  const decision = stepAt(panel, '1');
  assert.equal(descriptionOf(decision), '如果页面出现「Claim available」');
  const [thenBranch, elseBranch] = branchesOf(decision);
  assert.equal(thenBranch.props['data-workflow-branch'], 'then');
  assert.equal(elseBranch.props['data-workflow-branch'], 'else');
  assert.match(textOf(thenBranch), /满足时/);
  assert.match(textOf(elseBranch), /不满足时/);
  assert.doesNotMatch(descriptionOf(stepAt(thenBranch, '1.then.1')), /Already claimed/);
  assert.doesNotMatch(descriptionOf(stepAt(elseBranch, '1.else.1')), /#claim|#confirm|#settled/);
  assert.equal(descriptionOf(stepAt(panel, '1.then.1')), '点击页面上的操作入口');
  assert.equal(descriptionOf(stepAt(panel, '1.then.2')), '如果页面存在目标控件');
  assert.equal(descriptionOf(stepAt(panel, '1.else.1')), '检查页面是否显示「Already claimed」');
  assert.equal(workflowSteps(panel).length, 7);
});

test('a missing else branch skips directly to the shared continuation without replaying then', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render(
      savedSite('site-empty-else', {
        route: ['/reward'],
        steps: [
          {
            type: 'if',
            routeIndex: 0,
            condition: { type: 'path', pattern: '/reward*' },
            then: [{ type: 'click', selector: '#conditional-claim', routeIndex: 0 }],
          },
          { type: 'wait', selector: '#final-status', routeIndex: 0 },
        ],
      }),
    ),
  );
  const elseBranch = branchesOf(stepAt(panel, '1'))[1];
  assert.match(textOf(elseBranch), /不满足时 · 直接继续/);
  assert.doesNotMatch(textOf(elseBranch), /#conditional-claim/);
});

test('sequential conditions render one tree row per saved step rather than expanding every path', async () => {
  const fixture = await siteCardFixture();
  const steps = Array.from({ length: 9 }, (_, index) => ({
    type: 'if',
    routeIndex: 0,
    condition: { type: 'selector', selector: `#condition-${index}` },
    then: [{ type: 'click', selector: `#then-${index}`, routeIndex: 0 }],
    else: [{ type: 'click', selector: `#else-${index}`, routeIndex: 0 }],
  }));
  steps.push({ type: 'assert', text: ['Done'], result: 'success', routeIndex: 0 });
  const panel = workflowPanel(
    fixture.render(savedSite('site-many-branches', { route: ['/reward'], steps })),
  );
  assert.equal(workflowSteps(panel).length, 28);
  assert.match(textOf(panel.props.children[0]), /28 步/);
  assert.equal(descendants(panel).filter((node) => node.props['data-workflow-branch']).length, 18);
});

test('all action descriptions use the learning view formatter and never expose saved fill contents', async () => {
  const fixture = await siteCardFixture();
  const steps = [
    { type: 'navigate', url: '/reward' },
    { type: 'click', selector: 'text=Continue', key: 'Enter', anchor: { rx: 0.25, ry: 0.5 } },
    { type: 'fill', selector: '#secret', label: '签到内容', value: 'must-not-render' },
    { type: 'fill', selector: '#choice', label: '奖励选项', control: 'select', choice: 2 },
    { type: 'fill', selector: '#agree', label: '同意规则', control: 'checkbox', checked: true },
    { type: 'scroll', ratio: 0.5, container: '#content' },
    { type: 'drag', selector: '#start', label: '滑块', toSelector: '#end' },
    { type: 'wait', ms: 250 },
    { type: 'assert', text: ['Done'], result: 'success' },
  ].map((step) => ({ ...step, routeIndex: 0 }));
  const panel = workflowPanel(
    fixture.render(savedSite('site-actions', { route: ['/reward'], steps })),
  );
  for (const [index, step] of steps.entries()) {
    assert.equal(descriptionOf(stepAt(panel, String(index + 1))), fixture.scope.Ao(step));
  }
  assert.match(descriptionOf(stepAt(panel, '2')), /按 Enter 键操作「Continue」/);
  assert.match(descriptionOf(stepAt(panel, '4')), /在「奖励选项」中选择一项/);
  assert.match(descriptionOf(stepAt(panel, '6')), /滚动当前区域到 50% 的位置/);
  assert.doesNotMatch(descriptionOf(stepAt(panel, '2')), /#|25%|50%/);
  assert.doesNotMatch(textOf(panel), /must-not-render/);
});

test('relearning replaces the displayed site workflow for existing and new accounts without changing credentials', async () => {
  const fixture = await siteCardFixture();
  const firstAccount = account('first-account', 'site-relearn');
  const secondAccount = account('second-account', 'site-relearn');
  const siteAccounts = [firstAccount, secondAccount];
  const credentialsBefore = structuredClone(siteAccounts);
  const previousSite = savedSite('site-relearn', {
    route: ['/old-page'],
    steps: [{ type: 'click', selector: '#old-action', routeIndex: 0 }],
  });
  assert.match(textOf(workflowPanel(fixture.render(previousSite, siteAccounts))), /#old-action/);
  const updatedSite = savedSite('site-relearn', {
    route: ['/latest-profile', '/latest-reward'],
    steps: [{ type: 'click', selector: '#latest-action', routeIndex: 1 }],
  });
  siteAccounts.push(account('new-account', 'site-relearn'));
  const tree = fixture.render(updatedSite, siteAccounts, {
    learnedSteps: new Map([['first-account', [{ text: 'Stale account preview' }]]]),
  });
  const panel = workflowPanel(tree);
  assert.equal(descendants(tree).filter((node) => node.props['data-site-workflow']).length, 1);
  assert.match(textOf(panel), /\/latest-profile/);
  assert.match(textOf(panel), /#latest-action/);
  assert.match(textOf(routeMap(panel)), /\/latest-profile.*\/latest-reward/);
  assert.doesNotMatch(
    textOf(panel),
    /old-page|old-action|Stale account preview|first-account-user|password/,
  );
  const accountRows = descendants(tree).filter((node) => node.type === fixture.scope.Aa);
  assert.deepEqual(
    accountRows.map((node) => node.props.account),
    siteAccounts,
  );
  assert.equal(accountRows[0].props.account, firstAccount);
  assert.equal(accountRows[1].props.account, secondAccount);
  assert.deepEqual(siteAccounts.slice(0, 2), credentialsBefore);
});

test('a saved workflow with no extra actions still shows its actual route', async () => {
  const fixture = await siteCardFixture();
  const panel = workflowPanel(
    fixture.render({
      ...savedSite('site-login-only', { route: ['/profile'], steps: [] }),
      checkin: {
        method: 'none',
        learnedLoginAsCheckin: true,
        workflow: { route: ['/profile'], steps: [] },
      },
    }),
  );
  assert.match(textOf(panel.props.children[0]), /1 页 \/ 0 步/);
  assert.match(textOf(routeMap(panel)), /\/profile/);
  assert.match(textOf(panel), /没有记录额外动作/);
  assert.equal(workflowSteps(panel).length, 0);
});
