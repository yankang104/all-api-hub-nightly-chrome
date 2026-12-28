const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const acorn = require('acorn');

const root = path.resolve(__dirname, '..');

function readScript(base, relativePath) {
  const kind = relativePath.startsWith('content-scripts/') ? 'content' : 'background';
  const files = base
    ? [path.join(root, base, relativePath)]
    : [
        ...fs
          .readdirSync(path.join(root, 'src', 'modules'))
          .map((module) =>
            path.join(
              root,
              'src',
              'modules',
              module,
              kind === 'content' ? 'content.js' : 'service.js',
            ),
          ),
        path.join(
          root,
          'src',
          'shared',
          kind === 'content' ? 'content-support.js' : 'background-platform.js',
        ),
        ...(kind === 'content'
          ? [
              'login-page.js',
              'notices.js',
              'account-session.js',
              'results.js',
              'workflow-replay.js',
              'site-checkin.js',
              'task-execution.js',
            ].map((filename) => path.join(root, 'src', 'modules', 'checkin', filename))
          : []),
        path.join(root, 'src', 'shared', 'account-identity.js'),
        path.join(root, 'src', 'shared', 'site-login-recipes.js'),
        path.join(root, 'src', 'modules', 'sites', 'checkin-presets.js'),
        path.join(root, 'src', 'modules', 'sites', 'workflow-pages.js'),
        path.join(root, 'src', 'modules', 'learning', 'progress.js'),
        path.join(root, 'src', 'modules', 'learning', 'identity-learning.js'),
        path.join(root, 'src', 'shared', 'login-state.js'),
        path.join(root, 'src', 'shared', 'checkin-results.js'),
        path.join(root, 'src', 'shared', 'rust-buffer.js'),
        path.join(root, 'output', 'rust', 'checkin-rules.js'),
        ...(kind === 'background' ? [path.join(root, 'src', 'entries', 'background.js')] : []),
      ].filter((filename) => fs.existsSync(filename));
  const functions = new Map();
  const constants = new Map();
  for (const filename of files) {
    const source = fs.readFileSync(filename, 'utf8');
    const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'VariableDeclarator' && node.id.name === 'loginReasons') {
        constants.set(node.id.name, source.slice(node.init.start, node.init.end));
      }
      if (node.type === 'FunctionDeclaration') {
        const found = functions.get(node.id.name) ?? [];
        found.push(source.slice(node.start, node.end));
        functions.set(node.id.name, found);
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value.type === 'string') visit(value);
      }
    }
    visit(ast);
  }
  return {
    functions(...names) {
      const sharedIdentityFunctions = [
        'checkinRules',
        'resolveSiteLogout',
        'readSavedWorkflowPaths',
        'compareBalances',
        'withRustF64',
        'encodeBalanceSnapshot',
        'loginCheckinConfirmed',
        'readPageBalanceSnapshot',
        'readIdentitySource',
        'usesLearnedPageIdentity',
        'readIdentityFieldRules',
        'normalizeIdentityFieldValue',
        'readAccountIdentifiers',
        'compareAccountIdentifiers',
        'canBindSubmittedFormIdentity',
        'selectAccountIdentity',
        'parseVisibleUserIdLabel',
        'identitySourceLabel',
        'identitiesEqual',
        'isIdentitySessionRejected',
        'parseIdentityResponse',
        'findIdentityMatch',
        'findIdentityOwner',
        'compareAccountIdentity',
        'identitySampleKey',
        'stableIdentitySamples',
        'sameIdentityReading',
        'readStableProfileScreenshot',
        'conflictingIdentitySamples',
        'resolveIdentityPage',
        'getRouteNavigationPath',
        'isIdentityElementVisible',
        'loginStateLog',
        'classifyLoginState',
        'classifyPageLoginState',
        'canStartLogin',
        'isLoginInterrupted',
      ];
      const implementation = [
        ...new Set([...sharedIdentityFunctions.filter((name) => functions.has(name)), ...names]),
      ]
        .map((name) => {
          const found = functions.get(name);
          assert.equal(found?.length, 1, `Expected one declaration of ${name}`);
          return found[0];
        })
        .join('\n');
      const stateNames = [
        ...new Set(
          implementation.match(/\b(?:bg[A-Z]\w*State|__contentScope\d*|__contentState\d*)\b/g) ??
            [],
        ),
      ];
      const bindings = stateNames
        .map(
          (name) =>
            `var ${name} = new Proxy(globalThis, {
              get(target, key) { return key === "store" ? target.z : target[key]; },
              set(target, key, value) { target[key] = value; return true; }
            });`,
        )
        .join('\n');
      const declarations = [...constants]
        .map(([name, value]) => `var ${name} = ${value};`)
        .join('\n');
      return `${bindings}\n${declarations}\n${implementation}`;
    },
  };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

for (const base of ['', 'output/chrome-mv3']) {
  const label = base || 'main';
  const content = readScript(base, 'content-scripts/auto-login.js');
  const background = readScript(base, 'background/checkin-service.js');

  for (const [kind, script, names, compare] of [
    ['content', content, ['xi', 'Ji', 'Yi', 'Xi', 'Zi'], 'Zi'],
    ['background', background, ['compareIdentity'], 'compareIdentity'],
  ]) {
    const context = vm.createContext({});
    vm.runInContext(script.functions(...names), context);

    test(`${label}/${kind}: ID 304 confirms despite a different account note`, () => {
      assert.equal(
        context[compare](
          { userId: '304', username: '3914', source: 'visible' },
          '3914认识',
          '304',
          {},
        ).match,
        'confirmed',
      );
    });

    test(`${label}/${kind}: matching text cannot override ID 303 versus 304`, () => {
      for (const source of ['api', 'storage', 'visible']) {
        assert.equal(
          context[compare]({ userId: '303', username: '3914', source }, '3914', '304', {
            pageAccountMatch: '3914',
          }).match,
          'mismatch',
        );
      }
    });

    test(`${label}/${kind}: a missing ID allows an exact login name but not a page hint`, () => {
      assert.equal(
        context[compare]({ username: '3914', source: 'visible' }, '3914', '304', {}).match,
        'confirmed',
      );
      assert.equal(
        context[compare](null, '3914', '304', { pageAccountMatch: '3914' }).match,
        'unknown',
      );
    });

    test(`${label}/${kind}: another account's ID is always rejected`, () => {
      assert.equal(
        context[compare]({ userId: '304', username: '3914', source: 'visible' }, '3914', '304', {
          knownUsers: { 304: 'other account' },
        }).match,
        'mismatch',
      );
    });
  }

  async function replay({
    pageId = '304',
    boundId = '304',
    steps = [],
    samples,
    cookies,
    formSubmitted = false,
    identitySaveOk = true,
    canSaveIdentity = true,
    pageIdentity,
    profileScreenshots,
    stage = 'checkin',
    loginMethod = 'form',
    workflow = true,
    siteAccountCount = 2,
    pathname = '/profile',
    identityPath = '/profile',
    workflowRoute = ['/login', identityPath],
    checkinPath,
    profileLinks = [],
    identitySource,
    boundUsername,
    boundEmail,
    username = '3914认识',
    githubSubmitted = false,
    githubCredentials = false,
    loginState = {
      status: 'pending',
      reason: 'login_form_visible',
      detail: '页面显示登录表单',
    },
    loginStates,
    pageSnapshot,
    postLoginState = loginState.status === 'authenticated'
      ? loginState
      : { status: 'authenticated', reason: 'logout_control', detail: '登录后已显示退出按钮' },
    identityConfirmed = false,
    pageText = '',
    checkinMethod,
    checkinSuccessText,
    pageResult = 'already',
    unattended = false,
    verification,
    balanceBefore,
    balanceAfter = null,
    invokeCheckinHooks = false,
    checkinResult,
    workflowPhases = [],
    beforeWorkflowAction,
    checkpointLoginForm = false,
    onIdentityPage = workflow,
    profileEntry = false,
    readIdentity,
    resolveLoginState,
    useLoginStateResolver = false,
    logoutSettings,
    logoutResponse,
    visibleLogout,
  } = {}) {
    const actions = {
      checkins: 0,
      clears: 0,
      confirms: 0,
      identities: [],
      navigations: [],
      navigationSteps: [],
      handoffs: [],
      handoffSteps: [],
      identityReads: 0,
      visibleIdentityReads: 0,
      profileScreenshotReads: 0,
      identityTokens: [],
      balanceReads: 0,
      savedBalances: [],
      githubLogouts: 0,
      logoutRequests: [],
      logoutClicks: [],
      loginReads: 0,
      oauthClicks: 0,
      credentialFills: 0,
      noticeChecks: [],
      loginPreparations: [],
      verificationReads: 0,
      checkpoints: [],
      stages: [],
      entryCalls: 0,
      operationOrder: [],
    };
    let now = 1000;
    let sampleIndex = 0;
    let latestLoginState = loginState;
    let loginStateResolver;
    const identity = () => {
      const sample = samples ? samples[Math.min(sampleIndex++, samples.length - 1)] : pageId;
      if (sample == null) return null;
      return typeof sample === 'object'
        ? sample
        : { userId: sample, username: '3914', source: 'visible' };
    };
    const clock = class extends Date {
      static now() {
        return now;
      }
    };
    function verificationStep(phase) {
      actions.verificationReads += 1;
      return verification?.(actions, phase) ?? { resolved: true, detected: false };
    }
    const emptyStorage = {
      length: 0,
      key() {},
      removeItem() {},
      getItem() {
        return null;
      },
    };
    const context = vm.createContext({
      URL,
      Date: clock,
      console: { log() {} },
      location: new URL(pathname, 'https://skybaby.us.ci'),
      document: {
        body: { innerText: pageText },
        querySelectorAll: (selector) => {
          if (selector === 'button, a, [role="button"]' && visibleLogout) return [visibleLogout];
          return selector === 'a[href]'
            ? profileLinks.filter((link) => link.getAttribute('href'))
            : [];
        },
      },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
      localStorage: emptyStorage,
      sessionStorage: emptyStorage,
      fetch: async (url, options) => {
        actions.logoutRequests.push({ url, method: options.method });
        return { ok: true, text: async () => JSON.stringify(logoutResponse) };
      },
      Mf: JSON.parse,
      O: () => true,
      jf: (payload) => payload.message,
      k: async (selector) => selector,
      B: async () => null,
      M: async (selector) => actions.logoutClicks.push(selector),
      Wm: '切换账号:',
      Km: '切换 GitHub:',
      Gm: 1,
      Xm: '进入签到页: ',
      Zm: '学习路线进度:',
      sh: ['切换账号:', '切换 GitHub:', '恢复登录:'],
      Qm: 2,
      $m: 1,
      eh: 3,
      rh: '个人资料身份已核验:',
      ih: '本轮已全新登录:',
      nh: 12000,
      ad: 6000,
      od: 400,
      $: 300000,
      p: (site) => site.checkin?.method === 'workflow',
      rf: () => workflow,
      af: () => workflowRoute.includes(pathname),
      cf: () => onIdentityPage,
      of: () =>
        checkinPath === undefined ||
        context.location.pathname + context.location.hash === checkinPath,
      lh: () => false,
      uh: () => false,
      xm: () => false,
      An: () => stage === 'relogin',
      ir: () => true,
      W: (site, url) => new URL(url).origin === new URL(site.loginUrl).origin,
      Uu: () => ({ kind: pageResult }),
      Dr: () => 'https://skybaby.us.ci',
      readLoginState: async (site, options) => {
        actions.loginPreparations.push({ kind: 'state' });
        if (useLoginStateResolver) latestLoginState = await loginStateResolver.wait(site, options);
        else if (resolveLoginState) latestLoginState = await resolveLoginState();
        else if (loginStates)
          latestLoginState = loginStates[Math.min(actions.loginReads, loginStates.length - 1)];
        else latestLoginState = options.stopOnLoginForm ? loginState : postLoginState;
        actions.loginReads += 1;
        return latestLoginState;
      },
      readLoginSnapshot: () => {
        if (pageSnapshot) return { sameOrigin: true, ...pageSnapshot(actions) };
        if (['checkin', 'checkin-reward', 'checkin-result'].includes(stage) && !checkpointLoginForm)
          return { sameOrigin: true, logoutControl: true };
        return {
          sameOrigin: true,
          loginForm: latestLoginState.reason === 'login_form_visible',
          loginEntry: latestLoginState.reason === 'login_entry_visible',
          logoutControl: latestLoginState.status === 'authenticated',
        };
      },
      mr: async () => {},
      vr: async () => {
        actions.oauthClicks += 1;
        return true;
      },
      yr: async () => false,
      pr: async () => {},
      hr: async () => {
        actions.credentialFills += 1;
        return true;
      },
      gr: async () => true,
      ea: () => true,
      za: async () => {
        actions.balanceReads += 1;
        return balanceAfter;
      },
      qi: async (site, token, options) => {
        actions.identityReads += 1;
        actions.identityTokens.push(token ?? null);
        if (readIdentity) return readIdentity(site, token, options, actions, context.location);
        return profileEntry && !actions.entryCalls ? null : identity();
      },
      kp: async () => {
        actions.entryCalls += 1;
        actions.operationOrder.push('open-profile');
        return { status: 'ready' };
      },
      Bi: () => {
        actions.visibleIdentityReads += 1;
        if (typeof pageIdentity === 'function') return pageIdentity(actions);
        return pageIdentity === undefined ? identity() : pageIdentity;
      },
      w: async (ms) => {
        now += ms;
      },
      U: async (site, log, options) => {
        actions.noticeChecks.push(plain(options ?? {}));
        actions.loginPreparations.push({ kind: 'notice' });
      },
      lr: async (log, options) => {
        actions.loginPreparations.push({ kind: 'terms', beforeClick: options.beforeClick });
        return false;
      },
      di: () => {},
      Wp: () => null,
      nr: () => null,
      Lu: async () => verificationStep('page'),
      zu: async () => verificationStep('before'),
      Vp: async () => verificationStep('after'),
      qm: '恢复登录:',
      Jm: 2,
      executeSiteCheckin: async (site, log, callbacks) => {
        if (checkpointLoginForm) {
          context.An = () => true;
          context.ir = () => false;
        }
        for (const phase of workflowPhases) {
          if (phase === 'action') beforeWorkflowAction?.(context.location);
          if (phase === 'submitted') {
            await callbacks.beforeCheckinSubmit();
            actions.checkins += 1;
            actions.operationOrder.push('checkin');
            await callbacks.afterCheckinClick({ checkinAction: true });
            continue;
          }
          const checkpoint = await callbacks.workflowCheckpoint({ phase, step: { type: 'click' } });
          actions.checkpoints.push(plain(checkpoint));
          if (checkpoint) return checkpoint;
        }
        if (invokeCheckinHooks) {
          if (!(await callbacks.beforeCheckinClick())) return { status: 'interrupted' };
          if (site.checkin.method === 'button') await callbacks.beforeCheckinSubmit();
        }
        if (!workflowPhases.includes('submitted')) {
          actions.checkins += 1;
          actions.operationOrder.push('checkin');
        }
        if (invokeCheckinHooks) await callbacks.afterCheckinClick();
        if (balanceAfter) await callbacks.saveBalance(balanceAfter);
        return checkinResult ?? { status: 'already', message: '已确认签到' };
      },
    });
    if (useLoginStateResolver) {
      const { LoginStateResolver } = await import(
        pathToFileURL(path.join(root, 'src/shared/login-state.js')).href
      );
      loginStateResolver = new LoginStateResolver({
        readPage: (site) => context.readLoginSnapshot(site),
        readIdentity: (site, options) => context.qi(site, undefined, options),
        sleep: context.w,
        now: () => now,
      });
    }
    vm.runInContext(
      content.functions(
        'xi',
        'Ji',
        'Yi',
        'Xi',
        'Zi',
        'Qi',
        '$i',
        'clearConfiguredLoginStorage',
        'sf',
        'zf',
        'performSiteLogout',
        'endBrowserSession',
        'clickLogoutButton',
        'findVisibleLogoutControl',
        'isLogoutControlVisible',
        'isExternalLoginMethod',
        'resolveCheckinIdentityAction',
        'ah',
        'oh',
        'ch',
        'lh',
        'dh',
        'fh',
        'ph',
        'mh',
        'runCheckinTask',
      ),
      context,
    );
    const task = {
      accountId: 'account-3914',
      unattended,
      context: { balanceBefore },
      username,
      password: 'test-only',
      apiToken: loginMethod === 'token' ? 'test-only-token' : undefined,
      effectiveLoginMethod: loginMethod,
      accountIdentityUserId: boundId,
      accountIdentityUsername: boundUsername,
      accountIdentityEmail: boundEmail,
      formCredentialsSubmitted: formSubmitted,
      identityConfirmed,
      githubCredentialsSubmitted: githubSubmitted,
      ...(githubSubmitted || githubCredentials
        ? { githubUsername: 'saved-github-login', githubPassword: 'saved-github-password' }
        : {}),
      siteAccountCount,
      siteAccountUserIds: { 303: '3241rgs' },
      stage,
      steps,
      site: {
        id: 'skybaby',
        loginUrl: 'https://skybaby.us.ci/login',
        loginMethod,
        ...(loginMethod === 'token'
          ? {
              tokenConfig: {
                storageKey: 'token',
                storageType: 'localStorage',
                headerName: 'Authorization',
                headerPrefix: 'Bearer ',
              },
            }
          : {}),
        ...(identitySource ? { identitySource } : {}),
        checkin: {
          method: checkinMethod ?? (profileEntry ? 'button' : workflow ? 'workflow' : 'none'),
          ...(checkinSuccessText ? { successText: checkinSuccessText } : {}),
          ...logoutSettings,
          ...(profileEntry
            ? { entry: { readySelector: '#profile', steps: [{ selector: '#avatar' }] } }
            : {}),
          ...(workflow
            ? {
                workflow: {
                  route: workflowRoute,
                  identityPath,
                  ...(checkinPath === undefined ? {} : { checkinPath }),
                  steps: [],
                },
              }
            : {}),
        },
      },
    };
    const result = await context.runCheckinTask(task, {
      ...(profileScreenshots
        ? {
            async readProfileScreenshot() {
              actions.operationOrder.push('read-profile-screenshot');
              return profileScreenshots[actions.profileScreenshotReads++];
            },
          }
        : {}),
      async saveBalance(snapshot) {
        actions.savedBalances.push(plain(snapshot));
      },
      async clearSiteCookies() {
        actions.clears += 1;
        actions.operationOrder.push('clear-session');
        return cookies ?? { matched: 2, removed: 2, failed: 0 };
      },
      async navigate(url, log, stage) {
        if (stage === 'login') actions.operationOrder.push('open-login');
        actions.navigations.push({ url, stage });
        actions.navigationSteps.push(plain(log));
      },
      async needsUser(message, log) {
        actions.handoffs.push(message);
        actions.handoffSteps.push(plain(log ?? []));
      },
      async confirmIdentity() {
        actions.confirms += 1;
        actions.operationOrder.push('confirm-identity');
      },
      ...(githubSubmitted || githubCredentials
        ? {
            async startGithubLogout() {
              actions.githubLogouts += 1;
            },
          }
        : {}),
      ...(canSaveIdentity
        ? {
            async saveIdentity(identity) {
              actions.identities.push(plain(identity));
              if (!identitySaveOk) throw Error('后台拒绝更新账号身份');
            },
          }
        : {}),
      async markStage(stage) {
        actions.stages.push(stage);
      },
    });
    if (identitySaveOk) assert.ok(!result?.message?.startsWith('异常:'), result?.message);
    assert.equal(task.accountIdentityUserId, boundId);
    return { actions, result };
  }

  function assertSwitchBeforeCheckin({ actions, result }) {
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 1);
    assert.deepEqual(actions.operationOrder.slice(-2), ['clear-session', 'open-login']);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
    assert.deepEqual(actions.handoffs, []);
    assert.deepEqual(actions.savedBalances, []);
    assert.deepEqual(actions.identities, []);
  }

  function profileScreenshot(fields) {
    return { ok: true, identity: { source: 'visible', evidence: 'screenshot', ...fields } };
  }

  const screenshotProfile = {
    unattended: true,
    workflowRoute: ['/profile', '/check-in'],
    checkinPath: '/check-in',
    identitySource: { endpoint: '/account/current', pagePath: '/profile' },
    samples: [null],
    pageIdentity: null,
    profileScreenshots: [
      profileScreenshot({ userId: '304' }),
      profileScreenshot({ userId: '304' }),
    ],
  };

  for (const stage of ['login', 'relogin-verify']) {
    test(`${label}: ${stage} uses the saved profile screenshot when already on the personal page without a workflow`, async () => {
      const { actions, result } = await replay({
        ...screenshotProfile,
        stage,
        workflow: false,
        checkinMethod: stage === 'login' ? 'button' : 'relogin',
        loginState: { status: 'authenticated', reason: 'logout_control', detail: '已登录' },
        balanceAfter: { quota: 123, usedQuota: 0 },
      });
      assert.equal(result?.ok, true, result?.message);
      assert.equal(actions.profileScreenshotReads, 2);
      assert.equal(actions.confirms, 1);
      assert.equal(actions.checkins, stage === 'login' ? 1 : 0);
      assert.deepEqual(actions.savedBalances, [{ quota: 123, usedQuota: 0 }]);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
    });
  }

  test(`${label}: login on the saved profile uses a matching page email before a screenshot when the API only has an unbound ID`, async () => {
    const { SiteIdentityResolver } = await import(
      pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
    );
    const email = 'member@example.test';
    const reader = new SiteIdentityResolver({
      getOrigin: () => 'https://skybaby.us.ci',
      readPage: () => ({ source: 'visible', email }),
      fetch: async () => Response.json({ id: 305 }),
    });
    const { actions, result } = await replay({
      ...screenshotProfile,
      stage: 'login',
      workflow: false,
      checkinMethod: 'button',
      boundId: null,
      boundEmail: email,
      username: email,
      useLoginStateResolver: true,
      pageSnapshot: () => ({ accountShellVisible: true }),
      readIdentity: (site, token, options) => reader.read(site, token, options),
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.identityReads, 2);
    assert.equal(actions.profileScreenshotReads, 0);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.checkins, 1);
  });

  for (const source of ['api', 'visible']) {
    test(`${label}: profile screenshot is skipped for a readable ${source} account`, async () => {
      const { actions, result } = await replay({
        ...screenshotProfile,
        samples: [{ source, userId: '304' }],
      });
      assert.equal(result, null);
      assert.equal(actions.profileScreenshotReads, 0);
      assert.equal(actions.confirms, 1);
      assert.deepEqual(actions.navigations, [
        { url: 'https://skybaby.us.ci/check-in', stage: 'checkin' },
      ]);
    });
  }

  for (const [fields, account] of [
    [{ userId: '304' }, {}],
    [
      { email: 'member@example.test' },
      {
        boundEmail: 'member@example.test',
        samples: [{ source: 'api', displayName: '会员' }],
        pageIdentity: { source: 'visible', displayName: '会员' },
      },
    ],
    [{ username: 'member' }, { boundUsername: 'member' }],
  ]) {
    test(`${label}: profile screenshot confirms two matching ${Object.keys(fields)[0]} samples before opening check-in`, async () => {
      const { actions, result } = await replay({
        ...screenshotProfile,
        ...account,
        profileScreenshots: [profileScreenshot(fields), profileScreenshot(fields)],
      });
      assert.equal(result, null, result?.message);
      assert.deepEqual(actions.operationOrder, [
        'read-profile-screenshot',
        'read-profile-screenshot',
        'confirm-identity',
      ]);
      assert.deepEqual(actions.navigations, [
        { url: 'https://skybaby.us.ci/check-in', stage: 'checkin' },
      ]);
      assert.equal(actions.checkins, 0);
      assert.deepEqual(actions.identities, []);
    });
  }

  test(`${label}: profile screenshot of another account returns to login before submission`, async () => {
    const other = profileScreenshot({ userId: '303' });
    const attempt = await replay({ ...screenshotProfile, profileScreenshots: [other, other] });
    assert.equal(attempt.actions.profileScreenshotReads, 2);
    assert.equal(attempt.actions.confirms, 0);
    assertSwitchBeforeCheckin(attempt);
  });

  test(`${label}: a login form appearing after the first profile screenshot stops the second read`, async () => {
    const { actions, result } = await replay({
      ...screenshotProfile,
      pageSnapshot: ({ profileScreenshotReads }) => ({
        logoutControl: true,
        loginForm: profileScreenshotReads > 0,
      }),
    });
    assert.equal(actions.profileScreenshotReads, 1);
    assert.equal(result?.ok, false, result?.message);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
  });

  for (const [change, afterShot, status, page, reason] of [
    ['an expired login', 1, { sessionRejected: true }, null, /拒绝当前会话/],
    ['a changed user ID', 2, {}, { source: 'visible', userId: '303' }, /截图.*不一致/],
    ['a changed email', 1, {}, { source: 'visible', email: 'other@example.test' }, /截图.*不一致/],
  ]) {
    test(`${label}: ${change} during profile screenshot recognition prevents confirmation without a new website request`, async () => {
      const { SiteIdentityResolver } = await import(
        pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
      );
      let websiteRequests = 0;
      const reader = new SiteIdentityResolver({
        getOrigin: () => 'https://skybaby.us.ci',
        readObserved: async () => status,
        readPage: () => page,
        fetch: async () => {
          websiteRequests++;
          return Response.json({});
        },
      });
      const { actions, result } = await replay({
        ...screenshotProfile,
        boundEmail: 'member@example.test',
        readIdentity: (site, token, options, { profileScreenshotReads }) =>
          profileScreenshotReads < afterShot ? null : reader.read(site, token, options),
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, reason);
      assert.equal(websiteRequests, 0);
      assert.equal(actions.profileScreenshotReads, afterShot);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
    });
  }

  test(`${label}: a matching screenshot email cannot override a different ID already read from the site`, async () => {
    const email = 'member@example.test';
    const shot = profileScreenshot({ userId: '304', email });
    const { actions, result } = await replay({
      ...screenshotProfile,
      boundId: null,
      boundEmail: email,
      readIdentity: (site, token, options) =>
        options.pageOnly ? null : { source: 'api', userId: '305' },
      profileScreenshots: [shot, shot],
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /截图.*不一致/);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.navigations, []);
  });

  for (const [scenario, options] of [
    ['a login form', { pageSnapshot: () => ({ loginForm: true, logoutControl: true }) }],
    ['a rejected session', { samples: [{ source: 'api', sessionRejected: true }] }],
    ['conflicting IDs', { samples: [{ source: 'api', identityConflict: '两个用户 ID' }] }],
    ['an unresolved account', { samples: [{ source: 'api', identityPending: '账号不一致' }] }],
  ]) {
    test(`${label}: profile screenshot cannot override ${scenario}`, async () => {
      const { actions, result } = await replay({ ...screenshotProfile, ...options });
      assert.equal(actions.profileScreenshotReads, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.equal(result?.ok, false, result?.message);
    });
  }

  for (const [scenario, profileScreenshots, reason] of [
    ['unavailable', [{ ok: false, error: '个人资料页截图失败' }], /截图失败/],
    [
      'unstable',
      [profileScreenshot({ userId: '304' }), profileScreenshot({ userId: '303' })],
      /不一致/,
    ],
  ]) {
    test(`${label}: ${scenario} profile screenshot stops without switching accounts`, async () => {
      const { actions, result } = await replay({ ...screenshotProfile, profileScreenshots });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, reason);
      assert.equal(actions.profileScreenshotReads, profileScreenshots.length);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.checkins, 0);
      assert.deepEqual(actions.navigations, []);
      assert.deepEqual(actions.identities, []);
    });
  }

  function accountChangedAfterSubmission({ checkins }) {
    return { userId: checkins ? '303' : '304', source: 'visible' };
  }

  async function replayProfileAfterSwitch(site, changed, profileStage) {
    assertSwitchBeforeCheckin(changed);
    assert.deepEqual(changed.actions.stages, []);
    const login = await replay({
      ...site,
      stage: changed.actions.navigations[0].stage,
      pathname: '/login',
      steps: changed.actions.navigationSteps[0],
      useLoginStateResolver: true,
      pageSnapshot: ({ credentialFills }) => ({ loginForm: !credentialFills, logoutControl: true }),
    });
    assert.equal(login.result, null);
    assert.equal(login.actions.credentialFills, 1);
    assert.equal(login.actions.checkins, 0);
    assert.deepEqual(login.actions.navigations, [
      { url: `https://skybaby.us.ci${site.identitySource.pagePath}`, stage: profileStage },
    ]);
    return replay({
      ...site,
      stage: login.actions.navigations[0].stage,
      pathname: site.identitySource.pagePath,
      steps: login.actions.navigationSteps[0],
      formSubmitted: true,
      pageId: '304',
    });
  }

  const logoutTask = {
    stage: 'logout',
    unattended: true,
    identityConfirmed: true,
    loginState: { status: 'authenticated', reason: 'logout_control', detail: '已登录' },
  };

  test(`${label}: a submitted login form takes precedence over stale success controls until the form disappears`, async () => {
    const login = {
      stage: 'login',
      pathname: '/portal',
      identitySource: { pagePath: '/space/card' },
      identityPath: '/space/card',
      workflowRoute: ['/portal', '/space/card', '/club/stamp'],
      checkinPath: '/club/stamp',
      useLoginStateResolver: true,
      unattended: true,
    };
    const rejected = await replay({
      ...login,
      pageSnapshot: () => ({ loginForm: true, logoutControl: true }),
    });
    assert.equal(rejected.result?.ok, false);
    assert.match(rejected.result.message, /登录表单/);
    assert.equal(rejected.actions.credentialFills, 1);
    assert.equal(rejected.actions.identityReads, 0);
    assert.equal(rejected.actions.checkins, 0);
    assert.deepEqual(rejected.actions.navigations, []);

    const accepted = await replay({
      ...login,
      pageSnapshot: ({ credentialFills }) => ({ loginForm: !credentialFills, logoutControl: true }),
    });
    assert.equal(accepted.result, null);
    assert.equal(accepted.actions.credentialFills, 1);
    assert.equal(accepted.actions.identityReads, 0);
    assert.equal(accepted.actions.checkins, 0);
    assert.deepEqual(accepted.actions.navigations, [
      { url: 'https://skybaby.us.ci/space/card', stage: 'checkin' },
    ]);
  });

  for (const stage of ['login', 'verify']) {
    test(`${label}: ${stage} opens the learned profile for an empty API result but stops on unstable identity`, async () => {
      const landing = {
        stage,
        pathname: '/dashboard',
        identitySource: { pagePath: '/member/card', endpoint: '/api/me' },
        identityPath: '/member/card',
        workflowRoute: ['/member/card', '/daily/stamp'],
        checkinPath: '/daily/stamp',
        useLoginStateResolver: true,
        pageSnapshot: () => ({ accountShellVisible: true }),
      };
      const identity = { source: 'api', userId: '304' };
      const profile = [{ url: 'https://skybaby.us.ci/member/card', stage: 'checkin' }];
      const shell = await replay({ ...landing, samples: [null] });
      assert.deepEqual(shell.actions.navigations, profile);
      assert.equal(shell.actions.identityReads, 0);
      assert.equal(shell.actions.confirms, 0);
      const probing = { ...landing, pageSnapshot: () => ({}) };
      const empty = await replay({
        ...probing,
        readIdentity(site, token, options) {
          options.diagnostics.push('身份接口 /api/me（当前会话）：未返回有效的当前用户字段');
          return null;
        },
      });
      assert.equal(empty.actions.identityReads, 1);
      assert.deepEqual(empty.actions.navigations, profile);
      assert.equal(empty.actions.confirms, 0);
      assert.equal(empty.actions.checkins, 0);
      assert.equal(empty.actions.credentialFills, 0);
      const unstable = await replay({ ...probing, samples: [identity, null] });
      assert.deepEqual(unstable.actions.navigations, []);
      assert.equal(unstable.actions.checkins, 0);
      assert.equal(unstable.actions.credentialFills, 0);

      const visible = await replay({
        ...landing,
        pageSnapshot: () => ({ logoutControl: true }),
      });
      assert.deepEqual(visible.actions.navigations, profile);
      assert.equal(visible.actions.identityReads, 0);

      const verified = await replay({ ...probing, samples: [identity, identity] });
      assert.deepEqual(verified.actions.navigations, profile);
      assert.equal(verified.actions.identityReads, 2);
      assert.equal(verified.actions.confirms, 0);
      assert.equal(verified.actions.checkins, 0);
    });
  }

  for (const [failure, reason] of [
    ['timeout', 'identity_api_unavailable'],
    ['missing fields', 'identity_response_unusable'],
  ]) {
    test(`${label}: Cookie and hint refusals followed by Token ${failure} require a matching profile before check-in`, async () => {
      const { SiteIdentityResolver } = await import(
        pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
      );
      const profilePath = '/account/settings';
      const requests = [];
      let currentProfile;
      const reader = new SiteIdentityResolver({
        getOrigin: () => 'https://skybaby.us.ci',
        readStorage: (key) => ({ user: '{"id":304}', session: 'test-session' })[key],
        userIdHeaders: (userId) => ({ 'New-API-User': userId }),
        readPage: () => currentProfile,
        fetch: async (url, { headers }) => {
          if (!headers.Authorization) {
            requests.push(headers['New-API-User'] ? 'hint' : 'cookie');
            return Response.json({}, { status: 401 });
          }
          requests.push('token');
          if (failure === 'timeout') throw new DOMException('Timed out', 'AbortError');
          return Response.json({});
        },
      });
      const account = {
        identitySource: { endpoint: '/api/v1/auth/me', tokenKey: 'session' },
        identityPath: profilePath,
        workflowRoute: [profilePath, '/daily'],
        checkinPath: '/daily',
        unattended: true,
        useLoginStateResolver: true,
        pageSnapshot: () => ({}),
        readIdentity: (site, token, options) => reader.read(site, token, options),
      };
      const landing = await replay({ ...account, stage: 'login', pathname: '/dashboard' });
      assert.deepEqual(requests.slice(0, 3), ['cookie', 'hint', 'token']);
      assert.deepEqual(landing.actions.navigations, [
        { url: 'https://skybaby.us.ci/account/settings', stage: 'checkin' },
      ]);
      const steps = landing.actions.navigationSteps[0];
      assert.ok(steps.some((step) => step.includes(`登录状态核验[${reason}]`)));
      assert.equal(landing.actions.confirms, 0);
      assert.equal(landing.actions.checkins, 0);
      assert.equal(landing.actions.credentialFills, 0);
      assert.equal(landing.actions.clears, 0);
      const profile = { ...account, stage: 'checkin', pathname: profilePath, steps };
      const unknown = await replay(profile);
      assert.equal(unknown.actions.confirms, 0);
      assert.equal(unknown.actions.checkins, 0);
      assert.deepEqual(unknown.actions.navigations, []);
      currentProfile = { source: 'visible', userId: '303' };
      assertSwitchBeforeCheckin(await replay(profile));
      currentProfile = { source: 'visible', userId: '304' };
      const verified = await replay(profile);
      assert.equal(verified.actions.identityReads, 2);
      assert.equal(verified.actions.confirms, 1);
      assert.equal(verified.actions.checkins, 0);
      assert.deepEqual(verified.actions.navigations, [
        { url: 'https://skybaby.us.ci/daily', stage: 'checkin' },
      ]);
      const daily = await replay({
        ...account,
        stage: 'checkin',
        pathname: '/daily',
        steps: verified.actions.navigationSteps[0],
        identityConfirmed: true,
        workflowPhases: ['before', 'action', 'result'],
        pageIdentity: null,
      });
      assert.equal(daily.result?.ok, true, daily.result?.message);
      assert.equal(daily.actions.checkins, 1);
    });
  }

  test(`${label}: login, profile, check-in and logout share one confirmed account`, async () => {
    const account = {
      username: '330627052@qq.com',
      boundId: '3693',
      identityPath: '/profile',
      checkinPath: '/check-in',
      workflowRoute: ['/login', '/profile', '/check-in'],
      identitySource: { endpoint: '/api/v1/auth/me', pagePath: '/profile' },
      unattended: true,
      useLoginStateResolver: true,
      pageSnapshot: () => ({ accountShellVisible: true, logoutControl: true }),
      samples: [{ userId: '3693', source: 'api' }],
    };
    const login = await replay({ ...account, stage: 'login', pathname: '/console' });
    assert.equal(login.result, null);
    assert.equal(login.actions.identityReads, 0);
    assert.deepEqual(login.actions.navigations, [
      { url: 'https://skybaby.us.ci/profile', stage: 'checkin' },
    ]);
    const profile = await replay({
      ...account,
      stage: login.actions.navigations[0].stage,
      pathname: '/profile',
      steps: login.actions.navigationSteps[0],
    });
    assert.equal(profile.result, null);
    assert.equal(profile.actions.identityReads, 2);
    assert.equal(profile.actions.confirms, 1);
    assert.deepEqual(profile.actions.navigations, [
      { url: 'https://skybaby.us.ci/check-in', stage: 'checkin' },
    ]);
    const checkin = await replay({
      ...account,
      stage: 'checkin',
      pathname: '/check-in',
      identityConfirmed: true,
      steps: profile.actions.navigationSteps[0],
      pageIdentity: null,
      workflowPhases: ['before', 'action', 'after', 'result'],
      balanceAfter: { quota: 149.5562, usedQuota: 0 },
    });
    assert.equal(checkin.result?.ok, true, checkin.result?.message);
    assert.equal(checkin.actions.checkins, 1);
    assert.equal(checkin.actions.identityReads, 0);
    assert.deepEqual(checkin.actions.savedBalances, [{ quota: 149.5562, usedQuota: 0 }]);
    const logout = await replay({
      ...account,
      stage: 'logout',
      pathname: '/check-in',
      identityConfirmed: true,
      steps: checkin.result.steps,
      pageIdentity: null,
    });
    assert.equal(logout.result, null);
    assert.equal(logout.actions.identityReads, 0);
    assert.equal(logout.actions.clears, 1);
    assert.deepEqual(logout.actions.navigations, [
      { url: 'https://skybaby.us.ci/login', stage: 'verify-logout' },
    ]);
    const verification = await replay({
      ...account,
      stage: 'verify-logout',
      pathname: '/login',
      identityConfirmed: true,
      steps: logout.actions.navigationSteps[0],
      pageSnapshot: () => ({ loginForm: true }),
    });
    assert.equal(verification.result?.ok, true, verification.result?.message);
    assert.equal(verification.actions.identityReads, 0);
    assert.equal(verification.actions.credentialFills, 0);
  });

  test(`${label}: final logout clears the matched browser session and only verifies after navigation`, async () => {
    const { result, actions } = await replay(logoutTask);
    assert.equal(result, null);
    assert.equal(actions.clears, 1);
    assert.equal(actions.identityReads, 0);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.stages, ['verify-logout']);
    assert.deepEqual(actions.navigations, [
      { url: 'https://skybaby.us.ci/login', stage: 'verify-logout' },
    ]);
    const verification = await replay({ stage: 'verify-logout', unattended: true });
    assert.equal(verification.result.ok, true);
    assert.match(verification.result.message, /显示登录入口/);
    assert.equal(verification.actions.credentialFills, 0);
    assert.equal(verification.actions.checkins, 0);
    assert.equal(verification.actions.clears, 0);
    assert.equal(verification.actions.identityReads, 0);
  });

  test(`${label}: direct check-in confirms the browser account before its first logout`, async () => {
    for (const userId of ['304', '303']) {
      const { actions, result } = await replay({
        ...logoutTask,
        identityConfirmed: false,
        useLoginStateResolver: true,
        pageSnapshot: () => ({ logoutControl: true }),
        samples: [{ userId, source: 'api' }],
      });
      assert.equal(actions.identityReads, 2);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, userId === '304' ? 1 : 0);
      if (userId === '304') {
        assert.equal(result, null);
        assert.deepEqual(actions.navigations, [
          { url: 'https://skybaby.us.ci/login', stage: 'verify-logout' },
        ]);
      } else {
        assert.equal(result?.ok, false, result?.message);
        assert.match(result.message, /当前账号与任务不符/);
        assert.deepEqual(actions.navigations, []);
      }
    }
  });

  test(`${label}: final logout prefers a visible logout button and never clicks an account deletion or external link`, async () => {
    for (const [control, shouldClick] of [
      [{ textContent: '退出登录' }, true],
      [{ textContent: '注销账号' }, false],
      [{ textContent: '退出登录', href: 'https://external.test/logout' }, false],
    ]) {
      const { actions, result } = await replay({ ...logoutTask, visibleLogout: control });
      assert.equal(result, null);
      assert.equal(actions.clears, shouldClick ? 0 : 1);
      assert.deepEqual(actions.logoutClicks, shouldClick ? [control] : []);
    }
  });

  test(`${label}: final logout uses the site endpoint after the second login without signing in again`, async () => {
    const { actions, result } = await replay({
      ...logoutTask,
      checkinMethod: 'relogin',
      logoutSettings: { logoutApiUrl: 'https://skybaby.us.ci/logout', logoutSelector: '#logout' },
      logoutResponse: { success: true },
    });
    assert.equal(result, null);
    assert.deepEqual(actions.logoutRequests, [
      { url: 'https://skybaby.us.ci/logout', method: 'GET' },
    ]);
    assert.equal(actions.clears, 0);
    assert.equal(actions.logoutClicks.length, 0);
    assert.equal(actions.navigations[0].stage, 'verify-logout');
    assert.equal(actions.checkins, 0);
    assert.equal(actions.balanceReads, 0);
  });

  test(`${label}: a menu logout stores the verification step before a possible redirect`, async () => {
    const { actions, result } = await replay({
      ...logoutTask,
      logoutSettings: { logoutMenuSelector: '#user', logoutSelector: '#exit' },
    });
    assert.equal(result, null);
    assert.deepEqual(actions.logoutClicks, ['#user', '#exit']);
    assert.deepEqual(actions.stages, ['verify-logout']);
    assert.equal(actions.navigations[0].stage, 'verify-logout');
  });

  test(`${label}: a changed identity, rejected logout or residual session cannot report a successful logout`, async () => {
    for (const [options, reason] of [
      [{ pageId: '303' }, /账号与任务不符/],
      [{ stage: 'verify-logout' }, /仍未看到登录入口/],
      [{ cookies: { failed: 1 } }, /Cookie 未清除/],
      [
        {
          logoutSettings: { logoutApiUrl: 'https://skybaby.us.ci/logout' },
          logoutResponse: { success: false, message: '拒绝退出' },
        },
        /拒绝退出/,
      ],
      [{ logoutSettings: { logoutApiUrl: 'https://external.test/logout' } }, /不是本站地址/],
    ]) {
      const { actions, result } = await replay({ ...logoutTask, ...options });
      assert.equal(result.ok, false);
      assert.match(result.message, reason);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.credentialFills, 0);
      assert.deepEqual(actions.navigations, []);
      assert.equal(actions.clears, options.cookies ? 1 : 0);
    }
  });

  async function replayProfileRoute({
    path = '/profile',
    pageId = '299',
    steps = [],
    apiIdentity = false,
    workflowReady = false,
    siteOrigin = 'https://site.test',
    identityPath = '/profile',
    route = [identityPath],
    checkinPath,
    identityConfirmed = false,
    workflowRouteIndex,
    identitySource,
    unattended = false,
    readIdentity,
  } = {}) {
    const actions = {
      checkins: 0,
      clears: 0,
      confirms: 0,
      identities: [],
      navigations: [],
      handoffs: [],
      workflowCalls: 0,
      routeIndexes: [],
      workflowRouteIndexes: [],
    };
    let now = 1000;
    const identity = () => ({
      userId: pageId,
      username: '3306',
      source: apiIdentity ? 'api' : 'visible',
      ...(apiIdentity ? { endpoint: '/api/user/self' } : {}),
    });
    const clock = class extends Date {
      static now() {
        return now;
      }
    };
    const emptyStorage = { length: 0, key() {}, removeItem() {} };
    const context = vm.createContext({
      URL,
      Date: clock,
      console: { log() {} },
      location: new URL(path, siteOrigin),
      document: { body: { innerText: '' } },
      localStorage: emptyStorage,
      sessionStorage: emptyStorage,
      Wm: '切换账号:',
      Km: '自动切换 GitHub 账号:',
      Um: '自动重试:',
      qm: '学习流程恢复登录:',
      Xm: '进入签到页: ',
      Zm: '学习路线进度:',
      Qm: 2,
      $m: 1,
      eh: 3,
      sh: [
        '切换账号:',
        '自动切换 GitHub 账号:',
        '自动重试:',
        '学习流程恢复登录:',
        '开始第二次登录',
        '已清除',
        '已调用站点退出接口',
      ],
      Gm: 1,
      rh: '个人资料身份已核验:',
      ih: '本轮已全新登录:',
      nh: 12000,
      $: 300000,
      p: (site) => site.checkin?.method === 'workflow',
      W: (site, url) => new URL(url, site.loginUrl).origin === new URL(site.loginUrl).origin,
      xm: () => false,
      An: () => false,
      ir: () => true,
      Gi: () => null,
      readLoginSnapshot: () => ({ sameOrigin: true, logoutControl: true }),
      qi: async (site, token, options) =>
        readIdentity ? readIdentity(site, token, options) : identity(),
      Bi: identity,
      w: async (ms) => {
        now += ms;
      },
      U: async () => {},
      lr: async () => false,
      di: () => {},
      Wp: () => null,
      Lu: async () => ({ resolved: true, detected: false }),
      zu: async () => ({ resolved: true, detected: false }),
      executeSiteCheckin: async (site, log, callbacks) => {
        actions.workflowCalls += 1;
        actions.workflowRouteIndexes.push(callbacks.workflowRouteIndex);
        if (path !== (checkinPath ?? route.at(-1)) && !workflowReady) {
          log.push(`工作流接入学习路线: 从当前业务页 ${path} 进入 ${identityPath}`);
          return { status: 'navigate', url: `${siteOrigin}${identityPath}` };
        }
        actions.checkins += 1;
        return { status: 'already', message: '已确认签到' };
      },
    });
    vm.runInContext(
      content.functions(
        'xi',
        'Ji',
        'Yi',
        'Xi',
        'Zi',
        'Qi',
        '$i',
        'isExternalLoginMethod',
        'resolveCheckinIdentityAction',
        'ah',
        'oh',
        'ch',
        'lh',
        'uh',
        'dh',
        'fh',
        'ph',
        'mh',
        'ef',
        'nf',
        'rf',
        'af',
        'of',
        'sf',
        'cf',
        'runCheckinTask',
      ),
      context,
    );
    const task = {
      accountId: 'account-3306',
      unattended,
      username: '3306',
      password: 'test-only',
      accountIdentityUserId: '299',
      formCredentialsSubmitted: false,
      identityConfirmed,
      workflowRouteIndex,
      siteAccountCount: 2,
      siteAccountUserIds: { 300: 'other-account' },
      stage: 'checkin',
      steps,
      site: {
        id: 'site-a',
        loginUrl: `${siteOrigin}/login`,
        ...(identitySource
          ? { identitySource }
          : apiIdentity
            ? { identitySource: { endpoint: '/api/user/self' } }
            : {}),
        checkin: {
          method: 'workflow',
          workflow: {
            route,
            identityPath,
            ...(checkinPath === undefined ? {} : { checkinPath }),
            steps: [],
          },
        },
      },
    };
    const result = await context.runCheckinTask(task, {
      async clearSiteCookies() {
        actions.clears += 1;
        return { matched: 2, removed: 2, failed: 0 };
      },
      async navigate(url, log, stage) {
        actions.navigations.push({ url, stage, steps: plain(log) });
      },
      async needsUser(message, log) {
        actions.handoffs.push({ message, steps: plain(log) });
      },
      async confirmIdentity() {
        actions.confirms += 1;
      },
      async saveIdentity(identity) {
        actions.identities.push(plain(identity));
      },
      async saveWorkflowRouteIndex(routeIndex) {
        actions.routeIndexes.push(routeIndex);
      },
      async markStage() {},
    });
    assert.ok(!result?.message?.startsWith('异常:'), result?.message);
    assert.equal(task.accountIdentityUserId, '299');
    return { actions, result };
  }

  test(`${label}: switching from ID 300 to 299 resets only the learned-route redirect budget`, async () => {
    const beforeSwitch = [
      '工作流接入学习路线: 从当前业务页 /dashboard 进入 /profile',
      '进入签到页: /profile',
    ];
    const oldSession = await replayProfileRoute({ pageId: '300', steps: beforeSwitch });
    assert.equal(oldSession.actions.checkins, 0);
    assert.equal(oldSession.actions.clears, 1);
    assert.equal(oldSession.actions.navigations[0].stage, 'login');
    const afterLogin = [
      ...oldSession.actions.navigations[0].steps,
      '已提交账号 3306 的登录凭据',
      '本轮已全新登录:3306',
      '登录结果已确认(/dashboard)',
    ];
    const newSession = await replayProfileRoute({
      path: '/dashboard',
      pageId: '299',
      steps: afterLogin,
    });
    assert.equal(newSession.result, null);
    assert.deepEqual(newSession.actions.handoffs, []);
    assert.equal(newSession.actions.navigations.length, 1);
    assert.equal(newSession.actions.navigations[0].url, 'https://site.test/profile');
    assert.equal(newSession.actions.navigations[0].stage, 'checkin');
    const verified = await replayProfileRoute({
      pageId: '299',
      steps: newSession.actions.navigations[0].steps,
    });
    assert.equal(verified.result?.ok, true);
    assert.equal(verified.actions.checkins, 1);
    assert.equal(verified.actions.confirms, 1);
    assert.deepEqual(verified.actions.identities, []);
  });

  test(`${label}: a genuine redirect loop within the same login still stops with its reason`, async () => {
    const { actions, result } = await replayProfileRoute({
      path: '/dashboard',
      steps: [
        '切换账号: 本站 Cookie 已清除，重新打开登录页',
        '本轮已全新登录:3306',
        '工作流接入学习路线: 从当前业务页 /dashboard 进入 /profile',
        '进入签到页: /profile',
      ],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, []);
    assert.equal(actions.handoffs.length, 1);
    assert.match(actions.handoffs[0].message, /当前页 \/dashboard.*跳了 1 次/);
    assert.match(actions.handoffs[0].message, /身份核验页未能到达/);
  });

  test(`${label}: redirecting the saved profile twice stops before check-in`, async () => {
    const { actions, result } = await replayProfileRoute({
      path: '/dashboard',
      steps: ['进入个人信息页: /profile', '进入个人信息页: /profile'],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, []);
    assert.equal(actions.handoffs.length, 1);
    assert.match(actions.handoffs[0].message, /个人信息页 \/profile 已跳转 2 次仍未到达/);
  });

  test(`${label}: redirect-budget reset never clears the fixed target account ID`, async () => {
    const { actions, result } = await replayProfileRoute({
      pageId: '300',
      steps: [
        '工作流接入学习路线: 从当前业务页 /dashboard 进入 /profile',
        '进入签到页: /profile',
        '切换账号: 本站 Cookie 已清除，重新打开登录页',
        '本轮已全新登录:3306',
      ],
    });
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.identities, []);
    assert.equal(result?.ok, false);
    assert.match(result.message, /切换次数上限/);
  });

  test(`${label}: stable current-user API still opens the learned profile before check-in`, async () => {
    const { actions, result } = await replayProfileRoute({
      path: '/dashboard',
      apiIdentity: true,
      workflowReady: true,
    });
    assert.equal(result, null);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.workflowCalls, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.equal(actions.navigations.length, 1);
    assert.equal(actions.navigations[0].url, 'https://site.test/profile');
    assert.equal(actions.navigations[0].stage, 'checkin');
    assert.deepEqual(actions.handoffs, []);
  });

  for (const site of [
    {
      name: 'daily rewards',
      siteOrigin: 'https://daily.test',
      identityPath: '/account/details',
      route: ['/landing', '/account/details', '/menu/rewards', '/rewards/daily'],
      checkinPath: '/rewards/daily',
    },
    {
      name: 'attendance center',
      siteOrigin: 'https://attendance.test',
      identityPath: '/member/profile',
      route: ['/landing', '/member/profile', '/events', '/attendance'],
    },
    {
      name: 'a custom hash route',
      siteOrigin: 'https://workspace.test',
      identityPath: '/app/#/space/card',
      route: ['/landing', '/app/#/space/card', '/app/#/menu', '/app/#/club/stamp'],
      checkinPath: '/app/#/club/stamp',
    },
  ]) {
    test(`${label}: ${site.name} verifies its profile then opens its saved check-in page directly`, async () => {
      const finalPath = site.checkinPath ?? site.route.at(-1);
      const finalRouteIndex = site.route.length - 1;
      const afterLogin = await replayProfileRoute({
        ...site,
        path: '/landing',
        apiIdentity: true,
        identityConfirmed: true,
      });
      assert.equal(afterLogin.result, null);
      assert.equal(afterLogin.actions.workflowCalls, 0);
      assert.equal(afterLogin.actions.checkins, 0);
      assert.equal(afterLogin.actions.navigations.length, 1);
      assert.equal(afterLogin.actions.navigations[0].url, `${site.siteOrigin}${site.identityPath}`);

      const onProfile = await replayProfileRoute({
        ...site,
        path: site.identityPath,
        apiIdentity: true,
        identityConfirmed: true,
        steps: afterLogin.actions.navigations[0].steps,
      });
      assert.equal(onProfile.result, null);
      assert.equal(onProfile.actions.confirms, 1);
      assert.equal(onProfile.actions.workflowCalls, 0);
      assert.equal(onProfile.actions.checkins, 0);
      assert.deepEqual(onProfile.actions.routeIndexes, [finalRouteIndex]);
      assert.equal(onProfile.actions.navigations.length, 1);
      assert.equal(onProfile.actions.navigations[0].url, `${site.siteOrigin}${finalPath}`);
      assert.ok(
        onProfile.actions.navigations[0].steps.some((step) =>
          step.startsWith('个人资料身份已核验:'),
        ),
      );

      const onCheckin = await replayProfileRoute({
        ...site,
        path: finalPath,
        apiIdentity: true,
        identityConfirmed: true,
        workflowRouteIndex: finalRouteIndex,
        steps: onProfile.actions.navigations[0].steps,
      });
      assert.equal(onCheckin.result?.ok, true, onCheckin.result?.message);
      assert.equal(onCheckin.actions.workflowCalls, 1);
      assert.equal(onCheckin.actions.checkins, 1);
      assert.equal(onCheckin.actions.confirms, 0);
      assert.deepEqual(onCheckin.actions.workflowRouteIndexes, [finalRouteIndex]);
      assert.deepEqual(onCheckin.actions.navigations, []);
      assert.deepEqual(onCheckin.actions.handoffs, []);
    });
  }

  test(`${label}: a different profile account cannot open or submit the saved check-in page`, async () => {
    const { actions, result } = await replayProfileRoute({
      path: '/account/profile',
      identityPath: '/account/profile',
      route: ['/landing', '/account/profile', '/rewards'],
      checkinPath: '/rewards',
      pageId: '300',
      apiIdentity: true,
      identityConfirmed: true,
    });
    assert.equal(result, null);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.workflowCalls, 0);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.routeIndexes, []);
    assert.equal(actions.clears, 1);
    assert.equal(actions.navigations.length, 1);
    assert.equal(actions.navigations[0].stage, 'login');
    assert.equal(actions.navigations[0].url, 'https://site.test/login');
  });

  test(`${label}: a shared profile and check-in page verifies then signs in without navigation`, async () => {
    const { actions, result } = await replayProfileRoute({
      path: '/member/home',
      identityPath: '/member/home',
      route: ['/landing', '/member/home'],
      checkinPath: '/member/home',
      identityConfirmed: true,
      apiIdentity: true,
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.workflowCalls, 1);
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.workflowRouteIndexes, [1]);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: prior account confirmation cannot approve an unreadable learned profile`, async () => {
    const { actions, result } = await replayProfileRoute({
      identityConfirmed: true,
      unattended: true,
      route: ['/profile', '/rewards'],
      checkinPath: '/rewards',
      readIdentity: async () => null,
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /无法.*身份|无法确认/);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.workflowCalls, 0);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.routeIndexes, []);
    assert.deepEqual(actions.navigations, []);
    assert.ok(result.steps.every((step) => !step.startsWith('个人资料身份已核验:')));
  });

  test(`${label}: the saved profile overrides an old check-in identity path throughout the run`, async () => {
    const workflow = {
      identityPath: '/check-in',
      route: ['/landing', '/profile', '/check-in'],
      checkinPath: '/check-in',
      identitySource: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
      unattended: true,
    };
    const beforeProfile = await replayProfileRoute({ ...workflow, path: '/landing' });
    assert.equal(beforeProfile.result, null);
    assert.equal(beforeProfile.actions.checkins, 0);
    assert.equal(beforeProfile.actions.navigations[0].url, 'https://site.test/profile');

    const onProfile = await replayProfileRoute({
      ...workflow,
      path: '/profile',
      steps: beforeProfile.actions.navigations[0].steps,
    });
    assert.equal(onProfile.result, null);
    assert.equal(onProfile.actions.confirms, 1);
    assert.equal(onProfile.actions.checkins, 0);
    assert.equal(onProfile.actions.navigations[0].url, 'https://site.test/check-in');
    assert.deepEqual(onProfile.actions.routeIndexes, [2]);
    assert.ok(
      onProfile.actions.navigations[0].steps.some((step) => step.startsWith('个人资料身份已核验:')),
    );

    const onCheckin = await replayProfileRoute({
      ...workflow,
      path: '/check-in',
      steps: onProfile.actions.navigations[0].steps,
      identityConfirmed: true,
      workflowRouteIndex: 2,
      readIdentity: async () => null,
    });
    assert.equal(onCheckin.result?.ok, true, onCheckin.result?.message);
    assert.equal(onCheckin.actions.checkins, 1);
    assert.equal(onCheckin.actions.confirms, 0);
    assert.deepEqual(onCheckin.actions.navigations, []);
    assert.deepEqual(onCheckin.actions.workflowRouteIndexes, [2]);
    assert.ok(onCheckin.result.steps.some((step) => step.startsWith('个人资料身份已核验:')));
  });

  test(`${label}: stable API identity of another user cannot run the workflow from a business page`, async () => {
    const fromDashboard = await replayProfileRoute({
      path: '/dashboard',
      pageId: '300',
      apiIdentity: true,
      workflowReady: true,
    });
    assert.equal(fromDashboard.result, null);
    assert.equal(fromDashboard.actions.workflowCalls, 0);
    assert.equal(fromDashboard.actions.checkins, 0);
    assert.equal(fromDashboard.actions.clears, 0);
    assert.equal(fromDashboard.actions.navigations[0].url, 'https://site.test/profile');
    const { actions, result } = await replayProfileRoute({
      pageId: '300',
      apiIdentity: true,
      steps: fromDashboard.actions.navigations[0].steps,
    });
    assert.equal(result, null);
    assert.equal(actions.workflowCalls, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 1);
    assert.equal(actions.navigations[0].stage, 'login');
    assert.deepEqual(actions.identities, []);
  });

  test(`${label}: a read-only menu entry can open the profile before account confirmation`, async () => {
    const { actions, result } = await replay({
      workflow: false,
      profileEntry: true,
      pathname: '/dashboard',
      pageId: '304',
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.entryCalls, 1);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.deepEqual(actions.operationOrder, ['open-profile', 'confirm-identity', 'checkin']);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: a different account exposed by the menu entry cannot perform check-in`, async () => {
    const { actions, result } = await replay({
      workflow: false,
      profileEntry: true,
      pathname: '/dashboard',
      pageId: '303',
    });
    assert.equal(result, null);
    assert.equal(actions.entryCalls, 1);
    assert.equal(actions.clears, 1);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.navigations[0].stage, 'login');
  });

  test(`${label}: an unreadable profile opened through the menu never performs check-in`, async () => {
    const { actions, result } = await replay({
      workflow: false,
      profileEntry: true,
      pathname: '/dashboard',
      pageId: null,
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /无法.*身份|无法确认/);
    assert.equal(actions.entryCalls, 1);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
  });

  for (const phase of ['action', 'result']) {
    test(`${label}: a confirmed workflow uses the page without another identity request at ${phase}`, async () => {
      const { actions, result } = await replay({
        identityConfirmed: true,
        steps: ['个人资料身份已核验:'],
        identitySource: { endpoint: '/api/me' },
        workflowPhases: [phase],
        pageIdentity: { userId: '304', source: 'visible' },
        readIdentity: async () => assert.fail('The account was already confirmed for this run'),
      });
      assert.equal(result?.ok, true, result?.message);
      assert.equal(actions.checkins, 1);
      assert.equal(actions.identityReads, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.confirms, 0);
      assert.deepEqual(actions.navigations, []);
      assert.deepEqual(actions.identities, []);
    });
  }

  test(`${label}: workflow entry opens the profile then stops on actual API/page disagreement`, async () => {
    const { SiteIdentityResolver } = await import(
      pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
    );
    const resolver = new SiteIdentityResolver({
      getOrigin: () => 'https://site.test',
      readObserved: async () => ({
        source: 'observed-candidate',
        identitySource: { endpoint: '/api/me' },
      }),
      readPage: () => ({ userId: '300', source: 'visible' }),
      fetch: async () => Response.json({ id: 299 }),
    });
    const fromDashboard = await replayProfileRoute({
      path: '/dashboard',
      apiIdentity: true,
      workflowReady: true,
      readIdentity: (site, token, options) =>
        resolver.read(site, token, { ...options, timeoutMs: 50 }),
    });
    assert.equal(fromDashboard.result, null);
    assert.equal(fromDashboard.actions.checkins, 0);
    assert.equal(fromDashboard.actions.navigations[0].url, 'https://site.test/profile');
    const { actions, result } = await replayProfileRoute({
      apiIdentity: true,
      steps: fromDashboard.actions.navigations[0].steps,
      readIdentity: (site, token, options) =>
        resolver.read(site, token, { ...options, timeoutMs: 50 }),
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /当前账号与页面个人资料不同.*保留当前登录状态/);
    assert.equal(actions.workflowCalls, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: workflow entry stops if page disagreement appears on the second API sample`, async () => {
    const { SiteIdentityResolver } = await import(
      pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
    );
    let pageReads = 0;
    const resolver = new SiteIdentityResolver({
      getOrigin: () => 'https://site.test',
      readObserved: async () => ({
        source: 'observed-candidate',
        identitySource: { endpoint: '/api/me' },
      }),
      readPage: () => ({ userId: ++pageReads === 1 ? '299' : '300', source: 'visible' }),
      fetch: async () => Response.json({ id: 299 }),
    });
    const fromDashboard = await replayProfileRoute({
      path: '/dashboard',
      apiIdentity: true,
      workflowReady: true,
      readIdentity: (site, token, options) =>
        resolver.read(site, token, { ...options, timeoutMs: 50 }),
    });
    assert.equal(fromDashboard.result, null);
    assert.equal(fromDashboard.actions.checkins, 0);
    assert.equal(fromDashboard.actions.navigations[0].url, 'https://site.test/profile');
    const { actions, result } = await replayProfileRoute({
      apiIdentity: true,
      steps: fromDashboard.actions.navigations[0].steps,
      readIdentity: (site, token, options) =>
        resolver.read(site, token, { ...options, timeoutMs: 50 }),
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /当前账号与页面个人资料不同.*保留当前登录状态/);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.workflowCalls, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: Token execution reports an absent read location without calling it expired`, async () => {
    const { SiteIdentityResolver } = await import(
      pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
    );
    const resolver = new SiteIdentityResolver({
      getOrigin: () => 'https://skybaby.us.ci',
      fetch: async () => assert.fail('A missing endpoint must not cause a guessed request'),
    });
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'token',
      workflow: false,
      readIdentity: (site, token, options) => resolver.read(site, token, options),
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /未取得本站当前用户接口地址.*尚未验证 Token/);
    assert.doesNotMatch(result.message, /Token 无效|Token.*过期/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
  });

  test(`${label}: profile waiting rechecks the live API instead of accepting stale page samples`, async () => {
    const { actions, result } = await replay({
      samples: [
        { userId: '303', username: 'other-user', source: 'visible' },
        { userId: '304', username: '3914', source: 'api' },
        { userId: '304', username: '3914', source: 'api' },
        { userId: '304', username: '3914', source: 'visible' },
      ],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.ok(actions.identityReads >= 3);
  });

  test(`${label}: persistent disagreement between actual response and page stops without clearing or signing in`, async () => {
    const { actions, result } = await replay({
      pageIdentity: { userId: '303', username: 'other-user', source: 'visible' },
      samples: [
        {
          source: 'api',
          identityPending: '网站返回的当前账号与页面个人资料不同，等待页面更新',
        },
      ],
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /当前账号与页面个人资料不同.*已停止签到并保留当前登录状态/);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.oauthClicks, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.identities, []);
  });

  test(`${label}: conflicting identity evidence stops check-in and preserves the session`, async () => {
    const { actions, result } = await replay({
      samples: [
        {
          source: 'api',
          identityConflict: '身份接口同时返回不同用户 ID（303、304）',
        },
      ],
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /身份证据冲突.*保留当前登录状态/);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.identities, []);
    assert.deepEqual(actions.handoffs, []);
  });

  test(`${label}: a name mentioned in ordinary page text cannot confirm the selected account`, async () => {
    const { actions } = await replay({
      username: 'alice',
      boundId: null,
      boundUsername: 'alice',
      samples: [null],
      pageText: '感谢用户 alice 的反馈',
      workflow: false,
      stage: 'checkin',
    });
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
  });

  test(`${label}: Agent Router keeps a successful second login separate from its reward amount`, async () => {
    for (const pageResult of ['unknown', 'already', 'success']) {
      const { result, actions } = await replay({
        stage: 'relogin-verify',
        checkinMethod: 'relogin',
        workflow: false,
        samples: [{ userId: '304', source: 'visible', evidence: 'profile-card' }],
        pageResult,
      });
      assert.equal(actions.confirms, 1);
      assert.equal(result?.ok, true, result?.message);
      assert.equal(result.metrics.verdict, 'unknown');
      assert.match(result.message, pageResult === 'unknown' ? /奖励金额未知/ : /今日签到已完成/);
    }
  });

  test(`${label}: Agent Router distinguishes a reward from normal balance use`, async () => {
    for (const [quota, usedQuota, expected] of [
      [90, 10, false],
      [100, 0, false],
      [102, 10, true],
    ]) {
      const { result } = await replay({
        stage: 'relogin-verify',
        workflow: false,
        checkinMethod: 'relogin',
        pageResult: 'unknown',
        balanceBefore: { quota: 100, usedQuota: 0 },
        balanceAfter: { quota, usedQuota },
      });
      assert.equal(result.ok, true, result.message);
      assert.equal(result.metrics.verdict === 'rewarded', expected, result.message);
    }
  });

  test(`${label}: unattended login does not open an interactive method or wait for a prompt`, async () => {
    for (const loginMethod of ['manual', 'passkey']) {
      for (const stage of ['login', 'relogin']) {
        const { actions, result } = await replay({ unattended: true, loginMethod, stage });
        assert.equal(result?.ok, false);
        assert.match(result.message, /本人/);
        assert.equal(actions.oauthClicks, 0);
        assert.equal(actions.checkins, 0);
        assert.deepEqual(actions.handoffs, []);
      }
    }
  });

  test(`${label}: unattended manual accounts can use a verified existing login`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      loginMethod: 'manual',
      stage: 'login',
      workflow: false,
      loginState: { status: 'authenticated', reason: 'stable_api_identity', detail: '已登录' },
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
  });

  for (const loginMethod of ['manual', 'passkey']) {
    test(`${label}: unattended ${loginMethod} keeps another user's login intact`, async () => {
      for (const workflow of [false, true]) {
        const other = { userId: '303', source: 'api' };
        const { actions, result } = await replay({
          unattended: true,
          loginMethod,
          stage: 'login',
          workflow,
          loginState: {
            status: 'authenticated',
            reason: 'stable_api_identity',
            detail: '当前登录的是其他账号',
            identity: other,
          },
          samples: [other],
        });
        assert.equal(actions.clears, 0);
        assert.equal(actions.checkins, 0);
        assert.equal(actions.oauthClicks, 0);
        assert.deepEqual(actions.navigations, []);
        assert.deepEqual(actions.handoffs, []);
        assert.deepEqual(actions.identities, []);
        assert.equal(result?.ok, false);
        assert.match(result.message, /本人操作.*保留当前登录状态/);
        assert.doesNotMatch(result.steps.join('\n'), /清除当前会话/);
      }
    });
  }

  test(`${label}: automatic tasks keep the page, pre-click and post-click verification sequence`, async () => {
    const phases = [];
    const { actions, result } = await replay({
      unattended: true,
      workflow: false,
      checkinMethod: 'button',
      invokeCheckinHooks: true,
      verification: (_, phase) => {
        phases.push(phase);
        return { detected: true, resolved: true, kind: 'Site check' };
      },
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(phases[0], 'page');
    assert.ok(phases.includes('before'));
    assert.equal(phases.at(-1), 'after');
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.handoffs, []);
  });

  test(`${label}: a workflow redirect preserves the confirmed account without another identity request`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      workflowPhases: ['action'],
      pageIdentity: { userId: '304', source: 'visible' },
      readIdentity: async () => assert.fail('The redirect must reuse the confirmed account'),
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.identityReads, 0);
  });

  for (const unattended of [false, true]) {
    test(`${label}: a changed account just before a button click switches before submission (unattended: ${unattended})`, async () => {
      const attempt = await replay({
        unattended,
        workflow: false,
        checkinMethod: 'button',
        identityConfirmed: true,
        invokeCheckinHooks: true,
        samples: ['304', '303'],
      });
      assertSwitchBeforeCheckin(attempt);
      assert.deepEqual(attempt.actions.stages, []);
    });

    test(`${label}: a changed account after a button click cannot restart login or submission (unattended: ${unattended})`, async () => {
      const { actions, result } = await replay({
        unattended,
        workflow: false,
        checkinMethod: 'button',
        identityConfirmed: true,
        invokeCheckinHooks: true,
        pageIdentity: accountChangedAfterSubmission,
        balanceAfter: { quota: 200, usedQuota: 0 },
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, /账号.*变化/);
      assert.equal(actions.checkins, 1);
      assert.deepEqual(actions.stages, ['checkin-result']);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
      assert.deepEqual(actions.savedBalances, []);
    });
  }

  test(`${label}: a button check-in on the profile waits for the target account after switching`, async () => {
    const site = {
      workflow: false,
      checkinMethod: 'button',
      invokeCheckinHooks: true,
      unattended: true,
      identitySource: { pagePath: '/member/card' },
    };
    const changed = await replay({
      ...site,
      pathname: '/member/card',
      identityConfirmed: true,
      samples: ['304', '303'],
    });
    const profile = await replayProfileAfterSwitch(site, changed, 'verify');
    assert.equal(profile.result?.ok, true, profile.result?.message);
    assert.deepEqual(profile.actions.operationOrder, ['confirm-identity', 'checkin']);
    assert.deepEqual(profile.actions.stages, ['checkin', 'checkin-result']);
    assert.equal(profile.actions.checkins, 1);
    assert.equal(profile.actions.clears, 0);
  });

  for (const [page, reason] of [
    [{ loginForm: true }, /登录表单/],
    [{ secondFactor: '短信验证码' }, /短信验证码/],
    [{ loginError: '会话过期' }, /会话过期/],
    [{ completionRequired: true }, /补充账号资料/],
    [{ sameOrigin: false }, /本站/],
  ]) {
    test(`${label}: ${Object.keys(page)[0]} supersedes a stale identity when resuming a check-in`, async () => {
      const { actions, result } = await replay({
        unattended: true,
        workflow: false,
        identityConfirmed: true,
        pageSnapshot: () => ({ logoutControl: true, ...page }),
        samples: [{ userId: '304', source: 'api' }],
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, reason);
      assert.equal(actions.checkins, 0);
      assert.deepEqual(actions.savedBalances, []);
      assert.deepEqual(actions.identities, []);
    });
  }

  test(`${label}: a login form appearing before the button submission stops the confirmed account`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      workflow: false,
      identityConfirmed: true,
      checkinMethod: 'button',
      invokeCheckinHooks: true,
      pageSnapshot: ({ visibleIdentityReads }) => ({ loginForm: visibleIdentityReads >= 1 }),
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /登录表单/);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: a login form before an attended button click overrides a stale different user`, async () => {
    const { actions, result } = await replay({
      workflow: false,
      checkinMethod: 'button',
      identityConfirmed: true,
      invokeCheckinHooks: true,
      samples: ['304', '303'],
      checkpointLoginForm: true,
      pageSnapshot: ({ visibleIdentityReads }) => ({ loginForm: visibleIdentityReads >= 1 }),
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /登录表单|登录入口/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.stages, []);
  });

  for (const page of [{ loginForm: true, logoutControl: true }, { loginEntry: true }]) {
    test(`${label}: ${Object.keys(page)[0]} on a resumed workflow returns to login before opening the learned profile`, async () => {
      const { actions, result } = await replay({
        stage: 'checkin',
        pathname: '/landing',
        identityPath: '/personal/card',
        checkinPath: '/daily/stamp',
        workflowRoute: ['/landing', '/personal/card', '/daily/stamp'],
        unattended: true,
        pageSnapshot: () => page,
        samples: [{ userId: '304', source: 'api' }],
      });
      assert.equal(result, null);
      assert.deepEqual(actions.navigations, [
        { url: 'https://skybaby.us.ci/login', stage: 'login' },
      ]);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
    });
  }

  test(`${label}: a login form during the first binding prevents saving an old account`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      formSubmitted: true,
      boundId: null,
      pageSnapshot: ({ identityReads }) => ({ loginForm: identityReads >= 2 }),
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /登录表单/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.identities, []);
  });

  test(`${label}: a learned action returns to login even when a stale API reports the target user`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      checkpointLoginForm: true,
      workflowPhases: ['action'],
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
    assert.equal(actions.clears, 0);
  });

  test(`${label}: a learned result cannot restart a possibly submitted action after logout`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      workflowPhases: ['result'],
      pageSnapshot: () => ({ loginForm: true }),
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /登录表单/);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.savedBalances, []);
  });

  for (const phase of ['before', 'waiting', 'action', 'after']) {
    test(`${label}: a changed workflow account at ${phase} switches before submission`, async () => {
      const attempt = await replay({
        unattended: true,
        identityConfirmed: true,
        steps: ['个人资料身份已核验:'],
        workflowPhases: [phase],
        pageIdentity: { userId: '303', source: 'visible' },
      });
      assertSwitchBeforeCheckin(attempt);
      assert.equal(attempt.actions.checkpoints[0].status, 'interrupted');
      assert.deepEqual(attempt.actions.stages, []);
    });
  }

  for (const phase of ['before', 'waiting', 'action', 'after', 'result']) {
    test(`${label}: a changed workflow account at ${phase} cannot restart a submitted action`, async () => {
      const { actions, result } = await replay({
        unattended: true,
        identityConfirmed: true,
        steps: ['个人资料身份已核验:'],
        workflowPhases: ['action', 'submitted', phase],
        pageIdentity: accountChangedAfterSubmission,
        balanceAfter: { quota: 200, usedQuota: 0 },
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, /账号.*变化/);
      assert.equal(actions.checkins, 1);
      assert.deepEqual(actions.stages, ['checkin-result']);
      assert.equal(actions.checkpoints.at(-1).status, 'interrupted');
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
      assert.deepEqual(actions.identities, []);
      assert.deepEqual(actions.savedBalances, []);
    });
  }

  for (const [sample, reason] of [
    [{ sessionRejected: true }, /未接受当前登录状态/],
    [{ identityPending: '接口和页面的用户不同' }, /接口和页面的用户不同/],
    [{ identityConflict: '两个用户 ID' }, /身份证据冲突/],
    [{ source: 'api', userId: '303' }, /账号.*变化/],
  ]) {
    test(`${label}: a login screen cannot restart a disputed learned action with ${Object.keys(sample)[0]}`, async () => {
      const { actions, result } = await replay({
        unattended: true,
        identityConfirmed: true,
        steps: ['个人资料身份已核验:'],
        checkpointLoginForm: true,
        workflowPhases: ['action'],
        samples: [sample],
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, reason);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
    });
  }

  test(`${label}: a login form during an early API sample stops a learned identity binding`, async () => {
    const options = {
      unattended: true,
      boundId: null,
      formSubmitted: true,
      identitySource: { endpoint: '/api/user/self' },
      pageSnapshot: ({ identityReads }) => ({ logoutControl: true, loginForm: identityReads >= 2 }),
      samples: [{ userId: '304', source: 'api' }],
    };
    const beforeProfile = await replay({
      ...options,
      pathname: '/dashboard',
      onIdentityPage: false,
    });
    assert.equal(beforeProfile.result, null);
    assert.equal(beforeProfile.actions.checkins, 0);
    assert.deepEqual(beforeProfile.actions.identities, []);
    assert.deepEqual(beforeProfile.actions.navigations, [
      { url: 'https://skybaby.us.ci/profile', stage: 'checkin' },
    ]);
    const { actions, result } = await replay(options);
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /登录表单/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.identities, []);
  });

  test(`${label}: a login screen on a later learned step cannot repeat an earlier submission`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      workflowPhases: ['action', 'submitted', 'before'],
      pageSnapshot: ({ checkins }) => ({ loginForm: checkins > 0 }),
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /登录表单/);
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.stages, ['checkin-result']);
    assert.deepEqual(actions.navigations, []);
  });

  for (const [name, page, userId, pageResult, ok, message] of [
    ['same user', {}, '304', 'already', true, /今日已签到/],
    ['missing receipt', {}, '304', 'unknown', false, /未能确认|无法确认/],
    ['account change', {}, '303', 'already', false, /账号.*变化/],
    ['logged out', { loginForm: true }, '304', 'already', false, /登录表单/],
  ]) {
    test(`${label}: after a submission redirect the extension only reads the receipt for ${name}`, async () => {
      const { actions, result } = await replay({
        unattended: true,
        identityConfirmed: true,
        stage: 'checkin-result',
        pageSnapshot: () => page,
        samples: [{ userId, source: 'api' }],
        pageResult,
      });
      assert.equal(result?.ok, ok, result?.message);
      assert.match(result.message, message);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.credentialFills, 0);
      assert.deepEqual(actions.navigations, []);
    });
  }

  test(`${label}: a reward redirect cannot credit or act on another account`, async () => {
    for (const userId of ['304', '303']) {
      const { actions, result } = await replay({
        unattended: true,
        identityConfirmed: true,
        workflow: false,
        checkinMethod: 'auto',
        stage: 'checkin-reward',
        samples: [{ userId, source: 'api' }],
      });
      assert.equal(result.ok, userId === '304', result.message);
      assert.equal(actions.checkins, userId === '304' ? 1 : 0);
      if (userId !== '304') assert.match(result.message, /进入领奖页.*账号发生变化/);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
    }
  });

  test(`${label}: verification during result collection cannot credit a stale identity`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      workflow: false,
      identityConfirmed: true,
      pageSnapshot: ({ checkins }) => (checkins ? { secondFactor: '邮箱验证' } : {}),
      samples: [{ userId: '304', source: 'api' }],
      balanceAfter: { quota: 123, usedQuota: 0 },
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /邮箱验证/);
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.savedBalances, []);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: an account change while waiting for the result cannot overwrite the balance`, async () => {
    for (const finalId of ['304', '303']) {
      const balanceAfter = { quota: 123, usedQuota: 2 };
      const { actions, result } = await replay({
        unattended: true,
        workflow: false,
        identityConfirmed: true,
        balanceAfter,
        samples: [
          { userId: '304', source: 'api' },
          { userId: finalId, source: 'api' },
        ],
      });
      assert.equal(result?.ok, finalId === '304', result?.message);
      assert.deepEqual(actions.savedBalances, finalId === '304' ? [balanceAfter] : []);
    }
  });

  test(`${label}: an unverified login reward keeps the reason without waiting for user input`, async () => {
    const { result, actions } = await replay({
      unattended: true,
      workflow: false,
      checkinResult: { status: 'unverified', message: '本站未显示今日签到结果' },
    });
    assert.equal(result.ok, false);
    assert.equal(result.message, '本站未显示今日签到结果');
    assert.deepEqual(actions.handoffs, []);
  });

  for (const checkinMethod of ['none', 'relogin', 'button']) {
    test(`${label}: ${checkinMethod} switches after confirmation when the account changes before check-in`, async () => {
      const attempt = await replay({
        workflow: false,
        stage: 'checkin',
        identityConfirmed: true,
        checkinMethod,
        samples: [{ userId: '303', source: 'api' }],
      });
      assertSwitchBeforeCheckin(attempt);
    });
  }

  test(`${label}: alternating personal IDs cannot confirm or switch to the last read on timeout`, async () => {
    for (const userIds of [
      ['303', '304'],
      ['304', '303'],
    ]) {
      let index = 0;
      const { actions, result } = await replay({
        stage: 'checkin',
        workflow: false,
        identitySource: { pagePath: '/profile' },
        readIdentity: () => ({ source: 'api', userId: userIds[index++ % userIds.length] }),
      });
      assert.equal(actions.confirms, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, /身份仍在变化/);
    }
  });

  for (const stage of ['relogin', 'relogin-verify']) {
    test(`${label}: GitHub ${stage} rejects an account change while reading the second login balance`, async () => {
      const { actions, result } = await replay({
        stage,
        workflow: false,
        checkinMethod: 'relogin',
        loginMethod: 'github',
        githubCredentials: true,
        identityConfirmed: true,
        pathname: '/console/personal',
        identitySource: { pagePath: '/console/personal' },
        samples: [{ userId: '304', source: 'visible', evidence: 'profile-card' }],
        pageIdentity: ({ balanceReads }) => ({
          userId: balanceReads ? '305' : '304',
          source: 'visible',
          evidence: 'profile-card',
        }),
        balanceAfter: { quota: 123, usedQuota: 0 },
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, /记录重登结果时账号发生变化.*305/);
      assert.equal(actions.confirms, 1);
      assert.equal(actions.balanceReads, 1);
      assert.deepEqual(actions.savedBalances, []);
      assert.equal(actions.githubLogouts, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.checkins, 0);
      assert.deepEqual(actions.navigations, []);
    });

    test(`${label}: GitHub ${stage} stops on a different profile without restarting the login reward`, async () => {
      const { actions, result } = await replay({
        stage,
        workflow: false,
        checkinMethod: 'relogin',
        loginMethod: 'github',
        githubCredentials: true,
        identityConfirmed: true,
        pathname: '/console/personal',
        identitySource: { pagePath: '/console/personal' },
        samples: [
          { userId: '305', username: 'github_other', source: 'visible', evidence: 'profile-card' },
        ],
        balanceAfter: { quota: 123, usedQuota: 0 },
      });
      assert.equal(result, null);
      assert.equal(actions.oauthClicks, stage === 'relogin' ? 1 : 0);
      assert.equal(actions.githubLogouts, 0);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.confirms, 0);
      assert.deepEqual(actions.identities, []);
      assert.equal(actions.balanceReads, 0);
      assert.deepEqual(actions.savedBalances, []);
      assert.equal(actions.handoffs.length, 1);
      assert.match(actions.handoffs[0], /第二次登录身份核验未通过.*305/);
    });

    test(`${label}: ${stage} cannot finish for a different user or conflicting identity`, async () => {
      for (const sample of [
        { userId: '300', username: '3914', source: 'api' },
        { source: 'api', identityConflict: '身份接口同时返回不同用户 ID（299、300）' },
      ]) {
        const { actions, result } = await replay({
          boundId: '299',
          samples: [sample],
          stage,
          siteAccountCount: 1,
        });
        assert.equal(result, null);
        assert.equal(actions.confirms, 0);
        assert.equal(actions.checkins, 0);
        assert.equal(actions.balanceReads, 0);
        assert.deepEqual(actions.identities, []);
        assert.equal(actions.handoffs.length, 1);
        assert.match(actions.handoffs[0], /第二次登录身份核验未通过/);
        assert.ok(
          Array.isArray(actions.handoffSteps[0]),
          'identity handoff preserves the actual log',
        );
        assert.equal(
          actions.handoffSteps[0].some((line) => /第二次登录成功，签到完成/.test(line)),
          false,
        );
      }
    });

    test(`${label}: ${stage} records a successful result only after stable target identity`, async () => {
      const { actions, result } = await replay({
        boundId: '299',
        samples: [{ userId: '299', username: '3914', source: 'api' }],
        stage,
      });
      assert.equal(result?.ok, true);
      assert.equal(actions.confirms, 1);
      assert.ok(actions.identityReads >= 2);
      assert.equal(actions.balanceReads, 1);
      assert.equal(result.metrics.verdict, 'unknown');
      assert.deepEqual(actions.savedBalances, []);
      assert.deepEqual(actions.handoffs, []);
    });
  }

  test(`${label}: token second login rejects an existing identity object unless the target matches`, async () => {
    for (const sample of [
      { userId: '300', username: '3914', source: 'api' },
      { source: 'api', identityConflict: '身份接口同时返回不同用户 ID（299、300）' },
    ]) {
      const { actions, result } = await replay({
        boundId: '299',
        samples: [sample],
        stage: 'relogin',
        loginMethod: 'token',
      });
      assert.equal(result?.ok, false);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.balanceReads, 0);
      assert.deepEqual(actions.identities, []);
      assert.deepEqual(actions.identityTokens, ['test-only-token']);
    }
  });

  test(`${label}: token second login keeps the explicitly verified token identity through result confirmation`, async () => {
    const { actions, result } = await replay({
      boundId: '299',
      samples: [{ userId: '299', username: '3914', source: 'api' }],
      stage: 'relogin',
      loginMethod: 'token',
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.identityReads, 1);
    assert.deepEqual(actions.identityTokens, ['test-only-token']);
    assert.ok(actions.balanceReads > 0);
  });

  test(`${label}: non-workflow login success with a missing fixed ID cannot confirm or finish`, async () => {
    const { actions, result } = await replay({
      boundId: '299',
      samples: [{ username: '3914', source: 'api' }],
      stage: 'verify',
      workflow: false,
      siteAccountCount: 1,
    });
    assert.equal(result, null);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.balanceReads, 0);
    assert.deepEqual(actions.identities, []);
    assert.equal(actions.handoffs.length, 1);
    assert.match(actions.handoffs[0], /身份|用户 ID/);
  });

  for (const stage of ['login', 'checkin', 'verify', 'relogin-verify']) {
    test(`${label}: ${stage} opens the saved identity page without requesting the dashboard identity`, async () => {
      const { actions, result } = await replay({
        stage,
        workflow: false,
        pathname: '/console',
        identitySource: { pagePath: '/console/personal' },
        useLoginStateResolver: true,
        pageSnapshot: () => ({ logoutControl: true }),
      });
      assert.equal(result, null);
      assert.equal(actions.identityReads, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.balanceReads, 0);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.handoffs, []);
      assert.deepEqual(actions.navigations, [
        {
          url: 'https://skybaby.us.ci/console/personal',
          stage: stage === 'login' ? 'checkin' : stage,
        },
      ]);
    });
  }

  test(`${label}: relogin reuses the confirmed account when the page has no additional ID`, async () => {
    for (const missingIdentity of [null, { username: '3914', source: 'api' }]) {
      const { actions, result } = await replay({
        stage: 'login',
        workflow: false,
        checkinMethod: 'relogin',
        unattended: true,
        invokeCheckinHooks: true,
        pathname: '/console',
        identitySource: { pagePath: '/console/personal' },
        loginState: {
          status: 'authenticated',
          reason: 'stable_api_identity',
          detail: '当前用户接口连续确认本账号',
          identity: { userId: '304', username: '3914', source: 'api' },
        },
        samples: [missingIdentity],
      });
      assert.equal(result?.ok, true, result?.message);
      assert.equal(actions.confirms, 1);
      assert.equal(actions.checkins, 1);
      assert.equal(actions.identityReads, 0);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.logoutRequests, []);
      assert.deepEqual(actions.logoutClicks, []);
      assert.deepEqual(actions.savedBalances, []);
      assert.deepEqual(actions.handoffs, []);
      assert.deepEqual(actions.navigations, []);
    }
  });

  test(`${label}: relogin resumes from the confirmed profile before starting the second login`, async () => {
    const { actions, result } = await replay({
      workflow: false,
      checkinMethod: 'relogin',
      unattended: true,
      identityConfirmed: true,
      invokeCheckinHooks: true,
      pathname: '/console/personal',
      identitySource: { pagePath: '/console/personal' },
      samples: [{ userId: '304', source: 'visible', evidence: 'profile-card' }],
      checkinResult: {
        status: 'relogin',
        url: 'https://skybaby.us.ci/login',
        message: '已退出，准备重新登录',
      },
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.savedBalances, []);
    assert.deepEqual(actions.handoffs, []);
    assert.deepEqual(actions.navigations, [
      { url: 'https://skybaby.us.ci/login', stage: 'relogin' },
    ]);
  });

  test(`${label}: relogin confirms the second login once and then saves its result`, async () => {
    const { actions, result } = await replay({
      stage: 'relogin-verify',
      workflow: false,
      checkinMethod: 'relogin',
      unattended: true,
      pathname: '/console/personal',
      identitySource: { pagePath: '/console/personal' },
      loginState: {
        status: 'authenticated',
        reason: 'success_indicator',
        detail: '页面显示登录成功标志',
      },
      samples: [{ userId: '304', source: 'api' }, { userId: '304', source: 'api' }, null],
      balanceAfter: { quota: 123, usedQuota: 0 },
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.identityReads, 2);
    assert.equal(actions.balanceReads, 1);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.savedBalances, [{ quota: 123, usedQuota: 0 }]);
    assert.deepEqual(actions.handoffs, []);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: relogin only switches a known different account before the first logout`, async () => {
    for (const stage of ['login', 'relogin-verify']) {
      for (const [identityEvidence, reason] of [
        [{ userId: '303', source: 'api' }, /账号.*变化/],
        [{ sessionRejected: true }, /未接受当前登录状态/],
        [{ identityConflict: '两个当前用户 ID' }, /身份证据冲突/],
      ]) {
        const { actions, result } = await replay({
          stage,
          workflow: false,
          checkinMethod: 'relogin',
          unattended: true,
          invokeCheckinHooks: true,
          pathname: '/console',
          identitySource: { pagePath: '/console/personal' },
          loginState: {
            status: 'authenticated',
            reason: 'stable_api_identity',
            detail: '当前用户接口连续确认本账号',
            identity: { userId: '304', username: '3914', source: 'api' },
          },
          pageIdentity: identityEvidence,
          balanceAfter: { quota: 123, usedQuota: 0 },
        });
        if (stage === 'login' && identityEvidence.userId === '303') {
          assertSwitchBeforeCheckin({ actions, result });
          continue;
        }
        assert.equal(result?.ok, false, result?.message);
        assert.match(result.message, reason);
        assert.equal(actions.identityReads, 0);
        assert.equal(actions.checkins, 0);
        assert.equal(actions.clears, 0);
        assert.deepEqual(actions.savedBalances, []);
        assert.deepEqual(actions.navigations, []);
        assert.deepEqual(actions.logoutRequests, []);
        assert.deepEqual(actions.logoutClicks, []);
      }
    }
  });

  test(`${label}: relogin does not revisit a profile after the current login was confirmed`, async () => {
    for (const stage of ['login', 'relogin-verify']) {
      const phase = stage === 'login' ? '本轮登录' : '第二次登录';
      for (const [pathname, steps] of [
        ['/console/personal', []],
        ['/console', [`身份读取进入资料页: /console/personal（${phase}）`]],
      ]) {
        const { actions, result } = await replay({
          stage,
          steps,
          workflow: false,
          checkinMethod: 'relogin',
          unattended: true,
          invokeCheckinHooks: true,
          pathname,
          identitySource: { pagePath: '/console/personal' },
          loginState: {
            status: 'authenticated',
            reason: 'stable_api_identity',
            detail: '当前用户接口连续确认本账号',
            identity: { userId: '304', username: '3914', source: 'api' },
          },
          pageIdentity: null,
          balanceAfter: { quota: 123, usedQuota: 0 },
        });
        assert.equal(result?.ok, true, result?.message);
        assert.equal(actions.identityReads, 0);
        assert.equal(actions.checkins, stage === 'login' ? 1 : 0);
        assert.equal(actions.clears, 0);
        assert.deepEqual(actions.savedBalances, [{ quota: 123, usedQuota: 0 }]);
        assert.deepEqual(actions.navigations, []);
        assert.deepEqual(actions.logoutRequests, []);
        assert.deepEqual(actions.logoutClicks, []);
      }
    }
  });

  test(`${label}: second login verifies a stable profile card before saving its result`, async () => {
    const { actions, result } = await replay({
      stage: 'relogin-verify',
      workflow: false,
      pathname: '/console/personal',
      identitySource: { pagePath: '/console/personal' },
      samples: [
        { userId: '304', username: 'github_3914', source: 'visible', evidence: 'profile-card' },
      ],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.confirms, 1);
    assert.ok(actions.identityReads >= 2);
    assert.ok(actions.balanceReads > 0);
    assert.deepEqual(actions.identities, []);
    assert.deepEqual(actions.handoffs, []);
  });

  test(`${label}: a different visible GitHub user clears the existing session and restarts login`, async () => {
    const { actions, result } = await replay({
      loginMethod: 'github',
      samples: [
        { userId: '305', username: 'github_other', source: 'visible', evidence: 'profile-card' },
      ],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 1);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
    assert.deepEqual(actions.handoffs, []);
  });

  test(`${label}: a name-only first form login saves its stable exact login identity before check-in`, async () => {
    const { actions, result } = await replay({
      boundId: null,
      username: '3914',
      formSubmitted: true,
      samples: [{ username: '3914', source: 'api' }],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.identityReads, 2);
    assert.deepEqual(actions.identities, [
      { username: '3914', source: 'api', verifiedByManagedLogin: true },
    ]);
  });

  test(`${label}: saved name-only identities reuse the same workflow without logging in again`, async () => {
    const { actions, result } = await replay({
      boundId: null,
      boundUsername: 'site-3914',
      samples: [{ username: 'site-3914', source: 'api' }],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.deepEqual(actions.handoffs, []);
  });

  test(`${label}: first GitHub binding uses its own credentials and stable site ID despite a generated name`, async () => {
    const { actions, result } = await replay({
      loginMethod: 'github',
      boundId: null,
      githubSubmitted: true,
      samples: [
        { userId: '304', username: 'github_987', source: 'visible', evidence: 'profile-card' },
      ],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.identities[0].userId, '304');
    assert.equal(actions.identities[0].verifiedByManagedLogin, true);
  });

  test(`${label}: a GitHub session with this account's matching provider identity is reused`, async () => {
    const { actions, result } = await replay({
      loginMethod: 'github',
      boundId: null,
      githubCredentials: true,
      samples: [{ userId: '304', username: 'saved-github-login', source: 'api' }],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.clears, 0);
    assert.equal(actions.githubLogouts, 0);
    assert.deepEqual(actions.identities, []);
  });

  for (const stage of ['login', 'relogin']) {
    test(`${label}: ${stage} prepares notices and terms before diagnosing the current session`, async () => {
      const { actions, result } = await replay({
        stage,
        loginMethod: 'oauth',
        loginState: {
          status: 'authenticated',
          reason: 'logout_control',
          detail: '页面显示可见的退出登录控件',
        },
      });
      assert.deepEqual(
        actions.loginPreparations.slice(0, 3).map(({ kind }) => kind),
        ['notice', 'terms', 'state'],
      );
      assert.equal(typeof actions.loginPreparations[1].beforeClick, 'function');
      assert.equal(actions.noticeChecks[0].waitForAppear, true);
      assert.equal(actions.oauthClicks, 0);
      assert.equal(actions.credentialFills, 0);
      assert.equal(actions.clears, 0);
      if (stage === 'login') {
        assert.equal(result?.ok, true, result?.message);
        assert.equal(actions.checkins, 1);
        assert.equal(actions.confirms, 1);
      } else {
        assert.equal(result, null);
        assert.equal(actions.checkins, 0);
        assert.equal(actions.confirms, 0);
        assert.match(actions.handoffs[0], /退出操作没有真正结束会话/);
      }
    });
  }

  test(`${label}: an existing OAuth session verifies its bound account without searching for a provider entry`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'oauth',
      username: 'googkang',
      samples: [{ userId: '304', username: 'Yankangg302', source: 'api' }],
      loginState: {
        status: 'authenticated',
        reason: 'logout_control',
        detail: '页面显示可见的退出登录控件',
      },
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.clears, 0);
    assert.equal(actions.loginReads, 1);
    assert.equal(actions.noticeChecks[0].waitForAppear, true);
  });

  test(`${label}: an unbound automatic account binds a matching existing browser session before check-in`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      workflow: false,
      loginMethod: 'auto',
      boundId: null,
      username: 'existing-user',
      samples: [{ userId: '304', username: 'existing-user', source: 'api' }],
      useLoginStateResolver: true,
      pageSnapshot: () => ({ accountShellVisible: true }),
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.identityReads, 2);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.oauthClicks, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.handoffs, []);
    assert.equal(actions.identities.length, 1);
    assert.equal(actions.identities[0].userId, '304');
    assert.equal(actions.identities[0].username, 'existing-user');
    assert.equal(actions.identities[0].source, 'api');
    assert.equal(actions.identities[0].verifiedByCurrentSession, true);
    assert.notEqual(actions.identities[0].verifiedByManagedLogin, true);
    assert.deepEqual(actions.operationOrder, ['confirm-identity', 'checkin']);
  });

  test(`${label}: an unbound form account saves a stable logged-in profile identity before running the workflow`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      workflow: true,
      loginMethod: 'form',
      boundId: null,
      username: '3914',
      workflowPhases: ['before', 'action', 'result'],
      samples: [
        { userId: '304', username: '3914', source: 'visible', evidence: 'profile-card' },
        { userId: '304', username: '3914', source: 'visible', evidence: 'profile-card' },
      ],
      useLoginStateResolver: true,
      pageSnapshot: () => ({ accountShellVisible: true }),
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.identityReads, 2);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.handoffs, []);
    assert.equal(actions.identities.length, 1);
    assert.equal(actions.identities[0].userId, '304');
    assert.equal(actions.identities[0].username, '3914');
    assert.equal(actions.identities[0].source, 'visible');
    assert.equal(actions.identities[0].verifiedByCurrentSession, true);
    assert.notEqual(actions.identities[0].verifiedByManagedLogin, true);
    assert.deepEqual(actions.operationOrder, ['confirm-identity', 'checkin']);
    assert.deepEqual(actions.checkpoints, [null, null, null]);
  });

  test(`${label}: an unbound logged-in page with another account's identity still clears the session and starts login`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      workflow: false,
      loginMethod: 'auto',
      boundId: null,
      username: '3914',
      samples: [{ userId: '303', username: 'other-user', source: 'api' }],
      loginState: {
        status: 'authenticated',
        reason: 'stable_api_identity',
        detail: '当前浏览器已登录其他账号',
      },
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.credentialFills, 0);
    assert.deepEqual(actions.identities, []);
    assert.equal(actions.clears, 1);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
  });

  test(`${label}: an unbound logged-in page with conflicting identity evidence cannot bind or check in`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      workflow: false,
      loginMethod: 'auto',
      boundId: null,
      username: '3914',
      samples: [
        {
          source: 'api',
          identityConflict: '身份接口同时返回不同用户 ID（303、304）',
        },
      ],
      loginState: {
        status: 'authenticated',
        reason: 'stable_api_identity',
        detail: '当前浏览器已有登录会话',
      },
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /身份证据冲突.*保留当前登录状态/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.credentialFills, 0);
    assert.deepEqual(actions.identities, []);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: an unbound logged-in page cannot bind from unreadable or changing identity samples`, async () => {
    for (const samples of [
      [null],
      [
        { userId: '304', username: '3914', source: 'api' },
        { userId: '305', username: '3914', source: 'api' },
      ],
    ]) {
      const { actions, result } = await replay({
        stage: 'login',
        workflow: false,
        loginMethod: 'auto',
        boundId: null,
        username: '3914',
        samples,
        loginState: {
          status: 'authenticated',
          reason: 'stable_api_identity',
          detail: '当前浏览器已有登录会话',
        },
      });
      assert.equal(result?.ok, false, result?.message);
      assert.match(result.message, /无法确认当前登录身份.*保留当前登录状态/);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.credentialFills, 0);
      assert.deepEqual(actions.identities, []);
      assert.equal(actions.clears, 0);
      assert.deepEqual(actions.navigations, []);
    }
  });

  test(`${label}: a rejected session without profile evidence cannot bind or check in an unbound account`, async () => {
    const { actions, result } = await replay({
      stage: 'checkin',
      workflow: false,
      boundId: null,
      username: '3914',
      samples: [{ sessionRejected: true }],
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /未接受当前登录状态/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
    assert.deepEqual(actions.identities, []);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: an existing form-login session matching this account is reused without clearing cookies`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      boundId: null,
      boundUsername: '3914',
      username: '3914',
      loginState: {
        status: 'authenticated',
        reason: 'logout_control',
        detail: '页面显示可见的退出登录控件',
      },
      samples: [{ username: '3914', source: 'api' }],
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.clears, 0);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.confirms, 1);
  });

  test(`${label}: a verified login account supplies the profile identity without more requests`, async () => {
    for (const stage of ['login', 'verify']) {
      const { actions, result } = await replay({
        stage,
        loginState: {
          status: 'authenticated',
          reason: 'stable_api_identity',
          detail: '当前用户接口连续确认本账号',
          identity: { userId: '304', username: '3914', source: 'api' },
        },
        samples: [{ userId: '304', username: '3914', source: 'api' }],
        workflowPhases: ['before', 'action', 'result'],
      });
      assert.equal(result?.ok, true, result?.message);
      assert.equal(actions.checkins, 1);
      assert.equal(actions.confirms, 1);
      assert.equal(actions.clears, 0);
      assert.equal(actions.credentialFills, 0);
      assert.equal(actions.identityReads, 0);
      assert.deepEqual(actions.navigations, []);
      assert.deepEqual(actions.handoffs, []);
      assert.deepEqual(actions.operationOrder, ['confirm-identity', 'checkin']);
      assert.deepEqual(actions.checkpoints, [null, null, null]);
    }
  });

  test(`${label}: an already identified different login account cannot reach the saved check-in action`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginState: {
        status: 'authenticated',
        reason: 'stable_api_identity',
        detail: '当前用户接口连续确认其他账号',
        identity: { userId: '303', username: 'other-account', source: 'api' },
      },
      samples: [{ userId: '303', username: 'other-account', source: 'api' }],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.clears, 1);
  });

  test(`${label}: a logged-in Bearer session completes account recognition and the saved check-in action`, async () => {
    const { SiteIdentityResolver } = await import(
      pathToFileURL(path.join(root, 'src/shared/account-identity.js')).href
    );
    const { LoginStateResolver } = await import(
      pathToFileURL(path.join(root, 'src/shared/login-state.js')).href
    );
    const requests = [];
    const site = {
      id: 'skybaby',
      loginUrl: 'https://skybaby.us.ci/login',
      identitySource: { endpoint: '/api/user/self' },
    };
    const reader = new SiteIdentityResolver({
      getOrigin: () => 'https://skybaby.us.ci',
      readPage: () => null,
      readObserved: async () => ({
        source: 'observed-candidate',
        identitySource: { endpoint: '/api/user/self' },
        authorization: 'Bearer logged-in-checkin-session',
      }),
      fetch: async (url, options) => {
        requests.push({ url, ...options });
        return options.headers.Authorization === 'Bearer logged-in-checkin-session'
          ? Response.json({ success: true, data: { id: 304, username: '3914' } })
          : Response.json({ success: false }, { status: 401 });
      },
    });
    const login = new LoginStateResolver({
      readPage: () => ({ sameOrigin: true, successIndicator: true }),
      readIdentity: (currentSite, options) => reader.read(currentSite, undefined, options),
    });
    const { actions, result } = await replay({
      stage: 'login',
      identitySource: site.identitySource,
      workflowPhases: ['before', 'action', 'result'],
      resolveLoginState: () => login.wait(site, { timeoutMs: 2000 }),
      readIdentity: (currentSite, token, options) => reader.read(currentSite, token, options),
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.handoffs, []);
    assert.deepEqual(actions.operationOrder, ['confirm-identity', 'checkin']);
    assert.deepEqual(actions.checkpoints, [null, null, null]);
    assert.equal(actions.identityReads, 0);
    assert.ok(requests.some((request) => request.headers.Authorization));
    assert.ok(requests.every((request) => request.url === 'https://skybaby.us.ci/api/user/self'));
    assert.doesNotMatch(JSON.stringify(result), /logged-in-checkin-session/);
  });

  test(`${label}: an authenticated OAuth page clears its session and restarts login for a different bound user ID`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'oauth',
      boundId: '305',
      samples: [{ userId: '304', username: 'googkang', source: 'api' }],
      loginState: {
        status: 'authenticated',
        reason: 'stable_api_identity',
        detail: '当前用户接口连续返回用户 ID 304',
      },
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.clears, 1);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
    assert.deepEqual(actions.identities, []);
    assert.deepEqual(actions.handoffs, []);
  });

  test(`${label}: an authenticated OAuth page with unreadable identity preserves the current login`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'oauth',
      samples: [null],
      loginState: {
        status: 'authenticated',
        reason: 'logout_control',
        detail: '页面显示可见的退出登录控件',
      },
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /无法.*身份|无法确认/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.identities, []);
    assert.deepEqual(actions.handoffs, []);
  });

  for (const profileSource of ['configured', 'visible link']) {
    const profileLink = {
      parentElement: null,
      hidden: false,
      innerText: '个人资料',
      getAttribute(name) {
        return name === 'href' ? '/profile' : name === 'aria-label' ? '个人资料' : null;
      },
      hasAttribute() {
        return false;
      },
      closest(selector) {
        return selector.includes('nav') ? {} : null;
      },
    };
    const profileOptions =
      profileSource === 'configured'
        ? { identitySource: { pagePath: '/profile' } }
        : { identityPath: null, profileLinks: [profileLink] };

    test(`${label}: profile selection uses the ${profileSource} page when no workflow profile takes precedence`, async () => {
      const { actions, result } = await replay({
        stage: 'login',
        username: 'profile-route-test@example.test',
        pathname: '/console',
        identityPath: '/check-in',
        workflowRoute: ['/console', '/profile', '/check-in'],
        useLoginStateResolver: true,
        pageSnapshot: () => ({ accountShellVisible: true, logoutControl: true }),
        samples: [null],
        ...profileOptions,
      });
      assert.equal(result, null);
      assert.deepEqual(actions.navigations, [
        { url: 'https://skybaby.us.ci/profile', stage: 'checkin' },
      ]);
      assert.equal(actions.identityReads, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.credentialFills, 0);
    });

    test(`${label}: learned profile selection stays on the ${profileSource} page when identity remains unavailable`, async () => {
      const { actions, result } = await replay({
        stage: 'login',
        username: 'profile-route-test@example.test',
        pathname: '/profile',
        identityPath: '/check-in',
        workflowRoute: ['/console', '/profile', '/check-in'],
        useLoginStateResolver: true,
        pageSnapshot: () => ({ accountShellVisible: true }),
        samples: [null],
        ...profileOptions,
      });
      assert.equal(result, null);
      assert.deepEqual(actions.navigations, []);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.credentialFills, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.handoffs.length, 1);
      assert.match(actions.handoffs[0], /当前登录状态尚未确认/);
    });
  }

  test(`${label}: a saved current-user identity confirms on the profile page and continues the learned check-in flow`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      username: 'current-user-api-test@example.test',
      boundId: '3693',
      pathname: '/profile',
      identityPath: '/check-in',
      workflowRoute: ['/console', '/profile', '/check-in'],
      identitySource: { endpoint: '/api/v1/auth/me', pagePath: '/profile' },
      useLoginStateResolver: true,
      pageSnapshot: () => ({ accountShellVisible: true }),
      samples: [{ userId: '3693', username: 'current-user-api-test', source: 'api' }],
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.ok(actions.identityReads >= 2);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
    assert.deepEqual(actions.navigations, []);
    assert.deepEqual(actions.handoffs, []);
    assert.deepEqual(actions.operationOrder, ['confirm-identity', 'checkin']);
    assert.ok(result.steps.some((step) => step.includes('登录状态核验[stable_api_identity]')));
  });

  test(`${label}: an arrived profile stays selected when its navigation link disappears`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      username: 'arrived-profile-test@example.test',
      pathname: '/profile',
      identityPath: null,
      workflowRoute: ['/console', '/profile', '/check-in'],
      steps: ['身份读取进入资料页: /profile（本轮登录）'],
      useLoginStateResolver: true,
      pageSnapshot: () => ({ accountShellVisible: true }),
      samples: [null],
    });
    assert.equal(result, null);
    assert.deepEqual(actions.navigations, []);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.handoffs.length, 1);
    assert.match(actions.handoffs[0], /当前登录状态尚未确认/);
  });

  for (const stage of ['login', 'verify', 'verify-oauth', 'checkin']) {
    test(`${label}: ${stage} uses the displayed pages even when a different profile link is visible`, async () => {
      const { readSavedWorkflowPages } = await import(
        pathToFileURL(path.join(root, 'src/modules/sites/workflow-pages.js')).href
      );
      const identityPath = '/workspace#/member/card';
      const checkinPath = '/workspace#/daily/stamp';
      const workflowRoute = [identityPath, checkinPath];
      const identitySource =
        stage === 'login'
          ? {
              pagePath: '/workspace#/chosen',
              pageFields: { userId: '#member-id' },
              endpoint: '/api/me',
            }
          : undefined;
      const pages = readSavedWorkflowPages({
        loginUrl: 'https://skybaby.us.ci/login',
        identitySource,
        checkin: {
          method: 'workflow',
          workflow: { route: workflowRoute, identityPath, checkinPath },
        },
      });
      const profilePath = identitySource?.pagePath ?? identityPath;
      assert.equal(pages.profile, 'https://skybaby.us.ci' + profilePath);
      assert.equal(pages.checkin, 'https://skybaby.us.ci' + checkinPath);
      const workflow = {
        ...screenshotProfile,
        identityPath,
        checkinPath,
        workflowRoute,
        identitySource,
        useLoginStateResolver: true,
        pageSnapshot: () => ({ accountShellVisible: true }),
        profileLinks: [
          {
            innerText: '个人资料',
            getAttribute: (name) => (name === 'href' ? '/wrong-profile' : null),
            hasAttribute: () => false,
            closest: () => ({}),
          },
        ],
      };
      const landing = await replay({ ...workflow, stage, pathname: '/portal' });
      assert.deepEqual(landing.actions.navigations, [{ url: pages.profile, stage: 'checkin' }]);
      assert.equal(landing.actions.checkins, 0);
      assert.equal(landing.actions.confirms, 0);
      assert.equal(landing.actions.credentialFills, 0);
      const steps = landing.actions.navigationSteps[0];
      const redirected = await replay({ ...workflow, steps, pathname: '/portal' });
      assert.deepEqual(redirected.actions.navigations, []);
      assert.equal(redirected.actions.checkins, 0);
      const profile = await replay({ ...workflow, steps, pathname: profilePath });
      assert.equal(profile.actions.profileScreenshotReads, 2);
      assert.equal(profile.actions.confirms, 1);
      assert.equal(profile.actions.checkins, 0);
      assert.deepEqual(profile.actions.navigations, [{ url: pages.checkin, stage: 'checkin' }]);
    });
  }

  test(`${label}: changing the profile route during a read cannot confirm the account`, async () => {
    const { actions, result } = await replay({
      ...screenshotProfile,
      readIdentity(site, token, options, actions, location) {
        location.hash = '#/other';
        return { userId: '304', source: 'visible' };
      },
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /已离开个人信息页/);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: changing the saved hash route just before clicking stops the action`, async () => {
    const { actions, result } = await replay({
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      pathname: '/app#/daily',
      workflowRoute: ['/profile', '/app#/daily'],
      checkinPath: '/app#/daily',
      workflowPhases: ['action'],
      beforeWorkflowAction(location) {
        location.hash = '#/other';
      },
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /已离开保存的签到网址/);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: a visible profile link is used only after login is confirmed`, async () => {
    const profileLink = {
      parentElement: null,
      hidden: false,
      innerText: '个人资料',
      getAttribute(name) {
        return name === 'href' ? '/account/profile' : name === 'aria-label' ? '个人资料' : null;
      },
      hasAttribute() {
        return false;
      },
      closest(selector) {
        return selector.includes('nav') ? {} : null;
      },
    };
    for (const stage of ['login', 'verify']) {
      const workflow = {
        identityPath: null,
        workflowRoute: ['/console', '/account/profile', '/rewards/daily'],
        checkinPath: '/rewards/daily',
      };
      const landing = {
        ...workflow,
        stage,
        pathname: '/console',
        profileLinks: [profileLink],
        boundId: null,
        formSubmitted: true,
        useLoginStateResolver: true,
        samples: [null],
      };
      const pending = await replay({
        ...landing,
        pageSnapshot: () => ({ accountShellVisible: true }),
      });
      assert.deepEqual(pending.actions.navigations, [], stage);
      assert.equal(pending.actions.checkins, 0, stage);
      assert.equal(pending.actions.confirms, 0, stage);
      assert.equal(pending.actions.credentialFills, 0, stage);
      assert.equal(pending.actions.clears, 0, stage);
      const { actions, result } = await replay({
        ...landing,
        pageSnapshot: () => ({ accountShellVisible: true, logoutControl: true }),
      });
      assert.equal(result, null, stage);
      assert.deepEqual(actions.navigations, [
        { url: 'https://skybaby.us.ci/account/profile', stage: 'checkin' },
      ]);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.credentialFills, 0);

      const verified = await replay({
        ...workflow,
        stage: actions.navigations[0].stage,
        pathname: '/account/profile',
        steps: actions.navigationSteps[0],
        onIdentityPage: true,
        boundId: null,
        formSubmitted: true,
        loginState: {
          status: 'authenticated',
          reason: 'stable_visible_identity',
          detail: '个人资料连续返回当前用户 ID',
        },
        samples: [{ userId: '304', username: '3914', source: 'visible', evidence: 'profile-card' }],
      });
      assert.equal(verified.result, null);
      assert.equal(verified.actions.checkins, 0);
      assert.equal(verified.actions.confirms, 1);
      assert.equal(verified.actions.clears, 0);
      assert.equal(verified.actions.credentialFills, 0);
      assert.ok(verified.actions.identityReads >= 2);
      assert.equal(verified.actions.identities[0]?.verifiedByManagedLogin, true);
      assert.deepEqual(verified.actions.operationOrder, ['confirm-identity']);
      assert.deepEqual(verified.actions.navigations, [
        { url: 'https://skybaby.us.ci/rewards/daily', stage: 'checkin' },
      ]);
      assert.ok(
        verified.actions.navigationSteps[0].some((step) => step.startsWith('个人资料身份已核验:')),
      );

      const checkedIn = await replay({
        ...workflow,
        stage: 'checkin',
        pathname: '/rewards/daily',
        steps: verified.actions.navigationSteps[0],
        boundId: '304',
        identityConfirmed: true,
        samples: [null],
        unattended: true,
        workflowPhases: ['before', 'action', 'result'],
      });
      assert.equal(checkedIn.result?.ok, true, checkedIn.result?.message);
      assert.equal(checkedIn.actions.checkins, 1);
      assert.equal(checkedIn.actions.confirms, 0);
      assert.deepEqual(checkedIn.actions.checkpoints, [null, null, null]);
      assert.deepEqual(checkedIn.actions.navigations, []);
    }
  });

  for (const stage of ['login', 'verify', 'relogin-verify']) {
    test(`${label}: ${stage} timeout with a saved profile cannot turn a blank page into a successful login`, async () => {
      const { actions, result } = await replay({
        stage,
        pathname: '/landing',
        identitySource: { pagePath: '/space/my-card' },
        identityPath: '/space/my-card',
        workflowRoute: ['/landing', '/space/my-card', '/club/stamp'],
        checkinPath: '/club/stamp',
        useLoginStateResolver: true,
        formSubmitted: stage !== 'login',
        pageSnapshot: () => ({}),
        samples: [null],
      });
      assert.deepEqual(actions.navigations, []);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.credentialFills, 0);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.clears, 0);
      if (stage === 'login') assert.match(actions.handoffs[0], /尚未确认/);
      else assert.equal(result?.ok, false);
    });
  }

  test(`${label}: pending account shell without a profile link does not guess a route or repeat submitted credentials`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      pathname: '/console',
      identityPath: '/console',
      formSubmitted: true,
      loginState: {
        status: 'pending',
        reason: 'account_shell_unverified',
        detail: '当前会话尚未取得有效的身份读取证据',
      },
      samples: [null],
    });
    assert.equal(result, null);
    assert.deepEqual(actions.navigations, []);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.equal(actions.credentialFills, 0);
  });

  for (const stage of ['login', 'verify', 'verify-oauth', 'checkin']) {
    test(`${label}: missing tokens on another site require the saved profile at ${stage}`, async () => {
      const missingToken = {
        status: 'pending',
        reason: 'session_token_missing',
        detail: '当前页面没有可用的会话 Token',
      };
      const login = {
        ...screenshotProfile,
        stage,
        loginMethod: stage === 'verify' ? 'form' : 'oauth',
        loginState: missingToken,
        postLoginState: missingToken,
        pageSnapshot: () => ({}),
        identitySource: {
          pagePath: '/profile',
          tokenKey: 'auth-token',
          endpoint: 'https://server.orevx.ai/api/user/me',
        },
      };
      const { actions } = await replay({ ...login, pathname: '/dashboard' });
      assert.deepEqual(actions.navigations, [
        { url: 'https://skybaby.us.ci/profile', stage: 'checkin' },
      ]);
      assert.equal(actions.profileScreenshotReads, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.clears, 0);
      assert.equal(actions.credentialFills, 0);
      assert.equal(actions.oauthClicks, 0);
      assert.equal(actions.checkins, 0);
      const profile = await replay({
        ...login,
        stage: 'checkin',
        pathname: '/profile',
        steps: actions.navigationSteps[0],
      });
      assert.equal(profile.actions.profileScreenshotReads, 2);
      assert.equal(profile.actions.confirms, 1);
      assert.deepEqual(profile.actions.navigations, [
        { url: 'https://skybaby.us.ci/check-in', stage: 'checkin' },
      ]);
    });
  }

  test(`${label}: unavailable or unstable login evidence cannot start OAuth or clear the existing session`, async () => {
    for (const state of [
      {
        status: 'pending',
        reason: 'success_evidence_missing',
        detail: '当前用户接口未返回可核对字段',
      },
      {
        status: 'pending',
        reason: 'identity_unstable',
        detail: '当前登录身份尚未形成连续一致的有效样本',
      },
      {
        status: 'blocked',
        reason: 'challenge_pending',
        detail: '安全验证尚未完成',
      },
      {
        status: 'blocked',
        reason: 'account_completion_required',
        detail: '授权后仍需完成账号资料',
      },
      ...[
        'account_shell_unverified',
        'session_token_missing',
        'session_probe_rejected',
        'identity_api_unavailable',
        'identity_response_unusable',
      ].map((reason) => ({
        status: 'pending',
        reason,
        detail: '当前会话尚未取得有效的身份读取证据',
      })),
    ]) {
      const { actions, result } = await replay({
        stage: 'login',
        loginMethod: 'oauth',
        samples: [null],
        loginState: state,
      });
      assert.equal(result, null, state.reason);
      assert.equal(actions.oauthClicks, 0, state.reason);
      assert.equal(actions.credentialFills, 0, state.reason);
      assert.equal(actions.clears, 0, state.reason);
      assert.equal(actions.checkins, 0, state.reason);
      assert.deepEqual(actions.identities, [], state.reason);
      assert.equal(actions.handoffs.length, 1, state.reason);
      assert.doesNotMatch(actions.handoffs[0], /未找到.*Google|更新.*登录方式/);
    }
  });

  test(`${label}: an explicit visible OAuth entry is required before starting the saved login method`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'oauth',
      samples: [{ userId: '304', source: 'api' }],
      loginState: {
        status: 'pending',
        reason: 'login_entry_visible',
        detail: '页面显示 Google 登录入口',
      },
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.oauthClicks, 1);
    assert.equal(actions.checkins, 1);
  });

  test(`${label}: clicking OAuth without a confirmed returned session cannot bind an account or record check-in success`, async () => {
    for (const stage of ['login', 'relogin']) {
      const loginEntry = {
        status: 'pending',
        reason: 'login_entry_visible',
        detail: '页面仍显示登录入口，等待本站更新登录状态',
      };
      const { actions, result } = await replay({
        stage,
        loginMethod: 'oauth',
        workflow: false,
        postLoginState: loginEntry,
        samples: [null],
        loginState: loginEntry,
      });
      assert.equal(actions.oauthClicks, 1, stage);
      assert.equal(result?.ok, false, stage);
      assert.match(result.message, /未能确认登录成功|登录未确认成功/, stage);
      assert.equal(actions.checkins, 0, stage);
      assert.equal(actions.confirms, 0, stage);
      assert.deepEqual(actions.identities, [], stage);
    }
  });

  test(`${label}: OAuth completed during page preparation is rechecked before looking for Google`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'oauth',
      samples: [{ userId: '304', source: 'api' }],
      loginStates: [
        {
          status: 'pending',
          reason: 'login_entry_visible',
          detail: '页面仍显示登录入口',
        },
        {
          status: 'authenticated',
          reason: 'logout_control',
          detail: '弹窗授权返回后已显示当前用户菜单',
        },
      ],
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.loginReads, 2);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 1);
    assert.ok(result.steps.some((step) => /准备登录期间已确认当前会话登录/.test(step)));
  });

  test(`${label}: a disappearing login entry and an API timeout open the saved profile before a button check-in`, async () => {
    const { actions } = await replay({
      stage: 'login',
      pathname: '/dashboard',
      workflow: false,
      checkinMethod: 'button',
      identitySource: { endpoint: '/account/current', pagePath: '/member/card' },
      loginStates: [
        { status: 'pending', reason: 'login_entry_visible', detail: '页面显示登录入口' },
        { status: 'pending', reason: 'identity_api_unavailable', detail: '请求超时' },
      ],
    });
    assert.deepEqual(actions.navigations, [
      { url: 'https://skybaby.us.ci/member/card', stage: 'checkin' },
    ]);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.confirms, 0);
  });

  test(`${label}: a disappearing login entry triggers another session diagnosis instead of a missing-provider error`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'oauth',
      samples: [null],
      loginStates: [
        {
          status: 'pending',
          reason: 'login_entry_visible',
          detail: '页面显示登录入口',
        },
        {
          status: 'pending',
          reason: 'success_evidence_missing',
          detail: '页面更新后尚未取得会话证据',
        },
      ],
    });
    assert.equal(result, null);
    assert.equal(actions.loginReads, 2);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.checkins, 0);
    assert.match(actions.handoffs[0], /当前登录状态尚未确认/);
    assert.doesNotMatch(actions.handoffs[0], /未找到.*Google|更新.*登录方式/);
  });

  test(`${label}: a still authenticated page prevents a second login even when the identity API is unavailable`, async () => {
    const { actions, result } = await replay({
      stage: 'relogin',
      loginMethod: 'oauth',
      samples: [null],
      loginState: {
        status: 'authenticated',
        reason: 'logout_control',
        detail: '页面仍显示退出登录控件',
      },
    });
    assert.equal(result, null);
    assert.equal(actions.oauthClicks, 0);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.match(actions.handoffs[0], /退出操作没有真正结束会话/);
  });

  test(`${label}: missing evidence after logout cannot be treated as a completed logout`, async () => {
    const { actions, result } = await replay({
      stage: 'relogin',
      loginMethod: 'form',
      samples: [null],
      loginState: {
        status: 'pending',
        reason: 'success_evidence_missing',
        detail: '没有读到登录或退出证据',
      },
    });
    assert.equal(result, null);
    assert.equal(actions.credentialFills, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 0);
    assert.match(actions.handoffs[0], /退出后的登录状态尚未确认/);
  });

  test(`${label}: an account's own Token establishes its first stable API user ID`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'token',
      boundId: null,
      samples: [{ userId: '304', source: 'api' }],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.clears, 1);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.identities[0].userId, '304');
    assert.equal(actions.identities[0].verifiedByManagedLogin, true);
    assert.deepEqual(actions.identityTokens.slice(0, 2), ['test-only-token', 'test-only-token']);
  });

  test(`${label}: unstable first Token identity cannot bind or run check-in`, async () => {
    const { actions, result } = await replay({
      stage: 'login',
      loginMethod: 'token',
      boundId: null,
      samples: [
        { userId: '304', source: 'api' },
        { userId: '305', source: 'api' },
      ],
    });
    assert.equal(result?.ok, false);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.identities, []);
    assert.match(result.message, /稳定/);
  });

  test(`${label}: a profile redirect loop during second verification stops without another login`, async () => {
    const { actions, result } = await replay({
      stage: 'relogin-verify',
      workflow: false,
      pathname: '/console',
      identitySource: { pagePath: '/console/personal' },
      samples: [{ username: '3914', source: 'visible' }],
      steps: ['身份读取进入资料页: /console/personal（第二次登录）'],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
    assert.equal(actions.handoffs.length, 1);
    assert.match(actions.handoffSteps[0].join('\n'), /身份核验页未能到达/);
  });

  test(`${label}: replay continues for stable ID 304 and never clears its cookies`, async () => {
    const { actions, result } = await replay();
    assert.equal(result?.ok, true);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.clears, 0);
  });

  test(`${label}: check-in without a configured identity route confirms two live identity samples`, async () => {
    const { actions, result } = await replay({
      workflow: false,
      samples: [
        { userId: '304', username: '3914', source: 'api' },
        { userId: '304', username: '3914', source: 'api' },
      ],
    });
    assert.equal(result?.ok, true);
    assert.equal(actions.identityReads, 2);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.clears, 0);
  });

  test(`${label}: submitting form credentials cannot confirm a bound account whose identity is unreadable`, async () => {
    const { actions, result } = await replay({
      stage: 'verify',
      formSubmitted: true,
      samples: [null],
    });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /无法.*身份|无法确认/);
    assert.ok(actions.identityReads > 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: a different stable account without a configured profile restarts login`, async () => {
    const attempt = await replay({
      workflow: false,
      samples: [
        { userId: '304', username: '3914', source: 'api' },
        { userId: '303', username: 'other-user', source: 'api' },
      ],
    });
    assertSwitchBeforeCheckin(attempt);
    assert.equal(attempt.actions.confirms, 0);
  });

  test(`${label}: an unreadable account without a configured profile preserves the current login`, async () => {
    const { actions, result } = await replay({ workflow: false, samples: [null] });
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /无法.*身份|无法确认/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.clears, 0);
    assert.deepEqual(actions.navigations, []);
  });

  test(`${label}: ID 303 switches once and cannot reach the check-in action`, async () => {
    const { actions, result } = await replay({ pageId: '303' });
    assert.equal(result, null);
    assert.equal(actions.clears, 1);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
  });

  test(`${label}: a transient matching ID cannot pass the profile check`, async () => {
    const attempt = await replay({ samples: ['304', '303', '303'] });
    assertSwitchBeforeCheckin(attempt);
    assert.equal(attempt.actions.confirms, 0);
  });

  test(`${label}: an unbound account starts its own login without relearning the site workflow`, async () => {
    const { actions, result } = await replay({ boundId: null });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.clears, 1);
    assert.equal(actions.identities.length, 0);
    assert.deepEqual(actions.handoffs, []);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
  });

  test(`${label}: a first form login with unreadable identity cannot start the shared workflow`, async () => {
    const { actions, result } = await replay({
      boundId: null,
      formSubmitted: true,
      samples: [null],
    });
    assert.equal(result, null);
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.ok(actions.identityReads > 0);
    assert.equal(actions.handoffs.length, 1);
    assert.deepEqual(actions.identities, []);
  });

  test(`${label}: another saved account's ID after form submission starts a switch without binding`, async () => {
    const attempt = await replay({
      pageId: '303',
      boundId: null,
      formSubmitted: true,
    });
    assertSwitchBeforeCheckin(attempt);
    assert.equal(attempt.actions.confirms, 0);
    assert.ok(attempt.actions.identityReads > 0);
  });

  test(`${label}: a new ID cannot bind a different email after the first form submission`, async () => {
    const attempt = await replay({
      username: 'member@example.test',
      boundId: null,
      formSubmitted: true,
      samples: [{ source: 'api', userId: '305', email: 'other@example.test' }],
    });
    assertSwitchBeforeCheckin(attempt);
    assert.equal(attempt.actions.confirms, 0);
  });

  test(`${label}: changing first-login identity samples cannot bind or check in`, async () => {
    const { actions, result } = await replay({
      boundId: null,
      formSubmitted: true,
      samples: ['304', '305'],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.identityReads, 2);
    assert.deepEqual(actions.identities, []);
    assert.equal(actions.handoffs.length, 1);
  });

  test(`${label}: failed first-identity persistence stops before check-in`, async () => {
    const { actions, result } = await replay({
      boundId: null,
      formSubmitted: true,
      identitySaveOk: false,
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /后台拒绝/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.equal(actions.identities.length, 1);
  });

  test(`${label}: a missing first-identity persistence callback cannot allow check-in`, async () => {
    const { actions, result } = await replay({
      boundId: null,
      formSubmitted: true,
      canSaveIdentity: false,
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /无法保存.*首次/);
    assert.equal(actions.checkins, 0);
    assert.equal(actions.confirms, 0);
    assert.deepEqual(actions.identities, []);
  });

  test(`${label}: exhausted switching is reported as identity failure`, async () => {
    const { actions, result } = await replay({ pageId: '303', steps: ['切换账号: 已清除'] });
    assert.equal(actions.clears, 0);
    assert.equal(actions.checkins, 0);
    assert.match(result.message, /切换次数上限/);
    assert.doesNotMatch(result.message, /无法清除.*Cookie/);
  });

  test(`${label}: a first form login binds a stable ID before starting the shared workflow`, async () => {
    const { actions, result } = await replay({ boundId: null, formSubmitted: true });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.equal(actions.confirms, 1);
    assert.equal(actions.identityReads, 2);
    assert.deepEqual(actions.identities, [
      { userId: '304', username: '3914', source: 'visible', verifiedByManagedLogin: true },
    ]);
  });

  for (const stage of ['login', 'verify', 'checkin']) {
    test(`${label}: ${stage} cannot use form submission to bypass a different bound ID`, async () => {
      const { actions, result } = await replay({
        stage,
        formSubmitted: true,
        pageId: '303',
        loginState: { status: 'authenticated', reason: 'stable_api_identity', detail: '已登录' },
      });
      assert.equal(result, null);
      assert.equal(actions.checkins, 0);
      assert.equal(actions.confirms, 0);
      assert.deepEqual(actions.identities, []);
      assert.equal(actions.clears, 1);
    });
  }

  test(`${label}: a changed workflow account signs in again and rechecks the saved profile before submitting once`, async () => {
    const site = {
      identityPath: '/member/card',
      checkinPath: '/daily/stamp',
      workflowRoute: ['/login', '/member/card', '/daily/stamp'],
      identitySource: { pagePath: '/member/card' },
    };
    const changed = await replay({
      ...site,
      pathname: site.checkinPath,
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      samples: ['304', '303'],
      workflowPhases: ['before', 'action', 'submitted'],
    });
    assert.equal(changed.actions.identityReads, 0);
    assert.equal(changed.actions.checkpoints[1].status, 'interrupted');
    const profile = await replayProfileAfterSwitch(site, changed, 'checkin');
    assert.equal(profile.result, null);
    assert.equal(profile.actions.confirms, 1);
    assert.equal(profile.actions.checkins, 0);
    assert.deepEqual(profile.actions.navigations, [
      { url: 'https://skybaby.us.ci/daily/stamp', stage: 'checkin' },
    ]);
    const checked = await replay({
      ...site,
      pathname: site.checkinPath,
      steps: profile.actions.navigationSteps[0],
      identityConfirmed: true,
      workflowPhases: ['before', 'action', 'submitted', 'result'],
    });
    assert.equal(checked.result?.ok, true, checked.result?.message);
    assert.equal(checked.actions.checkins, 1);
    assert.deepEqual(checked.actions.stages, ['checkin-result']);
    assert.equal(checked.actions.clears, 0);
    assert.deepEqual(checked.actions.navigations, []);
  });

  test(`${label}: an unchanged confirmed workflow continues through action and result checks`, async () => {
    const { actions, result } = await replay({
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      samples: [{ userId: '304', source: 'api' }],
      workflowPhases: ['before', 'action', 'result'],
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.checkpoints, [null, null, null]);
    assert.equal(actions.clears, 0);
  });

  test(`${label}: a success message cannot override an account change after workflow submission`, async () => {
    const { actions, result } = await replay({
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      samples: ['304', '303'],
      pageText: '签到成功，今天 +$8.00',
      checkinSuccessText: ['签到成功', '今天 +'],
      pageResult: 'success',
      checkinResult: { status: 'success', message: '页面显示签到成功' },
      workflowPhases: ['action', 'submitted', 'result'],
    });
    assert.equal(actions.checkins, 1);
    assert.equal(result?.ok, false, result?.message);
    assert.match(result.message, /学习流程中的账号发生变化/);
  });

  test(`${label}: missing extra identity fields do not erase a confirmed workflow session`, async () => {
    const { actions, result } = await replay({
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      samples: [null],
      workflowPhases: ['action', 'result'],
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.checkpoints, [null, null]);
  });

  for (const [identityPath, checkinPath, route] of [
    ['/profile', '/dashboard', ['/dashboard', '/profile', '/dashboard']],
    ['/account/details', '/rewards/daily', ['/account/details', '/rewards/daily']],
  ]) {
    test(`${label}: learned-page identity continuity preserves a confirmed account on ${checkinPath}`, async () => {
      const balanceAfter = { quota: 55.589, usedQuota: 0 };
      const { actions, result } = await replay({
        unattended: true,
        identityConfirmed: true,
        steps: ['个人资料身份已核验:'],
        boundId: null,
        boundUsername: 'study104',
        username: '330627052@qq.com',
        pathname: checkinPath,
        identityPath,
        workflowRoute: route,
        onIdentityPage: false,
        identitySource: { pagePath: identityPath, pageFields: { username: '#profile-name' } },
        samples: [null],
        workflowPhases: ['before', 'action', 'after', 'result'],
        balanceAfter,
      });
      assert.equal(result?.ok, true, result?.message);
      assert.equal(actions.checkins, 1);
      assert.deepEqual(actions.checkpoints, [null, null, null, null]);
      assert.deepEqual(actions.savedBalances, [balanceAfter]);
      assert.deepEqual(actions.navigations, []);
      assert.equal(actions.clears, 0);
      assert.equal(actions.confirms, 0);
      assert.equal(actions.identityReads, 0);
    });
  }

  test(`${label}: learned-page identity continuity also applies before saving the final balance`, async () => {
    const balanceAfter = { quota: 55.589, usedQuota: 0 };
    const { actions, result } = await replay({
      unattended: true,
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      pathname: '/dashboard',
      workflowRoute: ['/profile', '/dashboard'],
      onIdentityPage: false,
      identitySource: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
      samples: [null],
      balanceAfter,
    });
    assert.equal(result?.ok, true, result?.message);
    assert.equal(actions.checkins, 1);
    assert.deepEqual(actions.savedBalances, [balanceAfter]);
  });

  for (const [name, options] of [
    ['identity page', { pathname: '/profile', onIdentityPage: true }],
    ['outside learned route', { pathname: '/keys' }],
    ['API identity', { identitySource: { endpoint: '/api/me' } }],
    ['partial identity', { samples: [{ source: 'visible', email: 'unmapped@example.test' }] }],
  ]) {
    test(`${label}: a confirmed workflow needs no additional identity on ${name}`, async () => {
      const { actions, result } = await replay({
        unattended: true,
        identityConfirmed: true,
        steps: ['个人资料身份已核验:'],
        pathname: '/dashboard',
        workflowRoute: ['/profile', '/dashboard'],
        onIdentityPage: false,
        identitySource: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
        samples: [null],
        workflowPhases: ['action'],
        ...options,
      });
      assert.equal(result?.ok, true, result?.message);
      assert.equal(actions.identityReads, 0);
      assert.equal(actions.checkins, 1);
      assert.deepEqual(actions.savedBalances, []);
    });
  }

  test(`${label}: learned-page identity continuity cannot start without this run's account confirmation`, async () => {
    const { actions, result } = await replay({
      unattended: true,
      identityConfirmed: false,
      pathname: '/dashboard',
      workflowRoute: ['/profile', '/dashboard'],
      onIdentityPage: false,
      identitySource: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
      samples: [null],
      workflowPhases: ['action'],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, [
      { url: 'https://skybaby.us.ci/profile', stage: 'checkin' },
    ]);
    assert.deepEqual(actions.savedBalances, []);
  });

  for (const phase of ['action', 'result']) {
    for (const [sample, reason] of [
      [{ source: 'api', sessionRejected: true }, /未接受当前登录状态/],
      [{ source: 'visible', identityConflict: '两个当前账号' }, /身份证据冲突/],
      [{ source: 'visible', userId: '303' }, /账号.*变化/],
    ]) {
      test(`${label}: learned-page identity continuity does not hide ${Object.keys(sample)[1]} at ${phase}`, async () => {
        const { actions, result } = await replay({
          unattended: true,
          identityConfirmed: true,
          steps: ['个人资料身份已核验:'],
          pathname: '/dashboard',
          workflowRoute: ['/profile', '/dashboard'],
          onIdentityPage: false,
          identitySource: { pagePath: '/profile', pageFields: { userId: '#profile-id' } },
          samples: [sample],
          workflowPhases: [phase],
        });
        if (sample.userId === '303' && phase === 'action') {
          assertSwitchBeforeCheckin({ actions, result });
          return;
        }
        assert.equal(result?.ok, false, result?.message);
        assert.match(result.message, reason);
        assert.equal(actions.checkins, 0);
        assert.deepEqual(actions.savedBalances, []);
        assert.equal(actions.clears, 0);
      });
    }
  }

  test(`${label}: a confirmed workflow returns to login when its session expires`, async () => {
    const { actions, result } = await replay({
      identityConfirmed: true,
      steps: ['个人资料身份已核验:'],
      samples: [null],
      checkpointLoginForm: true,
      workflowPhases: ['action'],
    });
    assert.equal(result, null);
    assert.equal(actions.checkins, 0);
    assert.deepEqual(actions.navigations, [{ url: 'https://skybaby.us.ci/login', stage: 'login' }]);
  });

  for (const stage of ['login', 'verify-oauth']) {
    for (const failure of ['exhausted', 'cookie-residue']) {
      test(`${label}: GitHub ${stage} returns its ${failure} failure instead of waiting forever`, async () => {
        const { actions, result } = await replay({
          stage,
          loginMethod: 'github',
          githubCredentials: true,
          workflow: false,
          samples: [{ userId: '305', source: 'api' }],
          steps: failure === 'exhausted' ? ['切换 GitHub: 已尝试'] : [],
          ...(failure === 'cookie-residue'
            ? { cookies: { matched: 2, removed: 1, failed: 1 } }
            : {}),
        });
        assert.equal(result?.ok, false, JSON.stringify(result));
        assert.match(result.message, failure === 'exhausted' ? /切换次数上限/ : /无法清理/);
        assert.equal(actions.checkins, 0);
        assert.equal(actions.githubLogouts, 0);
        assert.deepEqual(actions.navigations, []);
      });
    }
  }

  test(`${label}: a first GitHub binding reports exhausted switching to the caller`, async () => {
    const { actions, result } = await replay({
      stage: 'verify-oauth',
      loginMethod: 'github',
      githubCredentials: true,
      boundId: null,
      workflow: false,
      samples: [null],
      steps: ['切换 GitHub: 已尝试'],
    });
    assert.equal(result?.ok, false);
    assert.match(result.message, /切换次数上限/);
    assert.equal(actions.checkins, 0);
  });

  test(`${label}: actual cookie residue stops navigation and check-in`, async () => {
    const { actions, result } = await replay({
      pageId: '303',
      cookies: { matched: 2, removed: 1, failed: 1 },
    });
    assert.equal(actions.clears, 1);
    assert.equal(actions.navigations.length, 0);
    assert.equal(actions.checkins, 0);
    assert.match(result.message, /无法清除.*Cookie/);
  });

  function learningContext() {
    const site = { id: 'skybaby', loginUrl: 'https://skybaby.us.ci/login' };
    const account = { id: 'account-3914', siteId: site.id, username: '3914', label: '3914认识' };
    const state = {
      accounts: [account],
      sites: [site],
      session: {
        runId: 'learn-1',
        accountId: account.id,
        siteId: site.id,
        events: [{ type: 'click', loginAction: 'submit', path: '/login', at: 1 }],
      },
    };
    const context = vm.createContext({
      URL,
      t: { get: async (key) => state[key] },
      r: { accounts: 'accounts', sites: 'sites' },
      n: {
        get: async () => state.session,
        set: async (key, session) => {
          state.session = session;
        },
      },
      a: (tab) => `learn:${tab}`,
      learningProxies: { isTopFrame: (frame) => frame === 0 },
      Mu: /(?:^|\/)(?:logout|log-out|signout|sign-out)(?:\/|$)/i,
      Lu: /退出登录|登出|log out/i,
      learningTasks: {
        isSameOrigin: (selected, value) =>
          new URL(value).origin === new URL(selected.loginUrl).origin,
      },
      learningSites: { getConfig: (id, sites) => sites.find((selected) => selected.id === id) },
      ownsSessionPage: async (session, sender) =>
        new URL(sender.url).origin === new URL(site.loginUrl).origin,
      checkinEvidence: () => 'none',
    });
    vm.runInContext(
      background.functions(
        'accountsForSite',
        'readHashRoute',
        'eventPath',
        'isLogoutEvent',
        'isLogoutPath',
        'learnedIdentityValues',
        'learningIdentityTarget',
        'compareLearningIdentity',
        'chooseLearnedIdentity',
        'mergeLearnedSource',
        'sanitizeLearnedIdentitySource',
        'isLearningLoginAction',
        'findLatestLearningLogin',
        'latestLearningLogin',
        'saveLearningProgress',
        'readLearningProfile',
        'sameLearningPath',
        'recordLearningIdentity',
        'prepareLearnedAccountIdentity',
        'prepareLearnedIdentitySource',
      ),
      context,
    );
    const sender = { tab: { id: 7 }, frameId: 0, url: 'https://skybaby.us.ci/profile' };
    const observation = {
      path: '/profile',
      stable: true,
      identity: { userId: '304', username: '3914', source: 'visible' },
    };
    const workflow = { identityPath: '/profile' };
    return { context, state, site, account, sender, observation, workflow };
  }

  test(`${label}: learning binds ID from the recorded profile page`, async () => {
    const { context, state, site, account, sender, observation, workflow } = learningContext();
    assert.equal((await context.recordLearningIdentity(observation, sender, 'learn-1')).ok, true);
    const identity = await context.prepareLearnedAccountIdentity(
      state.session,
      account,
      site,
      workflow,
    );
    assert.deepEqual(plain(identity), {
      userId: '304',
      username: '3914',
      source: 'visible',
      verifiedByLearning: true,
    });
    assert.equal(
      await context.prepareLearnedAccountIdentity(state.session, account, site, {
        identityPath: '/other',
      }),
      null,
    );
  });

  test(`${label}: learning accepts the current page identity without a recorded login`, async () => {
    const { context, state, site, account, sender, observation, workflow } = learningContext();
    state.session.events = [];
    assert.equal((await context.recordLearningIdentity(observation, sender, 'learn-1')).ok, true);
    assert.ok(state.session.learnedIdentities['/profile']);
    const identity = await context.prepareLearnedAccountIdentity(
      state.session,
      account,
      site,
      workflow,
    );
    assert.equal(identity.userId, '304');
    assert.equal(identity.username, '3914');
  });

  test(`${label}: learning refuses changing IDs and preserves another account's binding`, async () => {
    const { context, state, site, account, sender, observation, workflow } = learningContext();
    await context.recordLearningIdentity(observation, sender, 'learn-1');
    state.accounts.push({
      id: 'another',
      siteId: site.id,
      identity: { userId: '304' },
    });
    await assert.rejects(
      () => context.prepareLearnedAccountIdentity(state.session, account, site, workflow),
      /已绑定给本站其他账号/,
    );
    state.accounts.pop();
    await context.recordLearningIdentity(
      { ...observation, identity: { ...observation.identity, userId: '303' } },
      sender,
      'learn-1',
    );
    await assert.rejects(
      () => context.prepareLearnedAccountIdentity(state.session, account, site, workflow),
      /出现过不同账号身份/,
    );
  });

  test(`${label}: a new learning login cannot reuse the previous login's profile identity`, async () => {
    const { context, state, site, account, sender, observation, workflow } = learningContext();
    await context.recordLearningIdentity(observation, sender, 'learn-1');
    state.session.events.push({ type: 'click', loginAction: 'submit', path: '/login', at: 5 });
    await assert.rejects(
      () => context.prepareLearnedAccountIdentity(state.session, account, site, workflow),
      /上一次登录/,
    );
  });

  test(`${label}: only the active learning page can submit an identity`, async () => {
    const { context, sender, observation } = learningContext();
    for (const other of [
      { ...sender, frameId: 1 },
      { ...sender, url: 'https://other.example/profile' },
    ]) {
      assert.equal((await context.recordLearningIdentity(observation, other, 'learn-1')).ok, false);
    }
    assert.equal((await context.recordLearningIdentity(observation, sender, 'expired')).ok, false);
  });

  test(`${label}: learning monitor requires stable samples and awaits saving on flush`, async () => {
    let currentId = '303';
    let tick;
    let clears = 0;
    let acknowledge;
    const sent = [];
    const context = vm.createContext({
      location: { pathname: '/profile', hash: '' },
      Bi: () => ({ userId: currentId, username: '3914', source: 'visible' }),
      setInterval(callback) {
        tick = callback;
        return 1;
      },
      clearInterval() {
        clears += 1;
      },
      w: async () => {},
    });
    vm.runInContext(content.functions('createLearningIdentityMonitor'), context);
    const monitor = context.createLearningIdentityMonitor((observation) => {
      sent.push(plain(observation));
      return new Promise((resolve) => {
        acknowledge = resolve;
      });
    });
    monitor.start();
    currentId = '304';
    tick();
    await Promise.resolve();
    assert.equal(sent.length, 0);
    tick();
    await Promise.resolve();
    assert.equal(sent[0].identity.userId, '304');
    monitor.stop();
    let flushed = false;
    const flush = monitor.flush().then(() => {
      flushed = true;
    });
    await Promise.resolve();
    assert.equal(flushed, false);
    acknowledge({ ok: true });
    await flush;
    assert.equal(flushed, true);
    assert.equal(clears, 1);
    assert.equal(sent.length, 1);
  });
}
