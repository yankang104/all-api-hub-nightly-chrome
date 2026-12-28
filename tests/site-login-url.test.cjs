const assert = require('node:assert/strict');
const test = require('node:test');

async function siteAddressFixture() {
  const { appRuntime, sharedUiRuntime } = await import('../src/modules/sites/view.js');
  const accounts = await import('../src/modules/accounts/view.js');
  const scope = {};
  sharedUiRuntime.initialize(scope, 0);
  sharedUiRuntime.initialize(scope, 1);
  scope.V = scope.td;
  scope.N = scope.nd;
  accounts.appRuntime.register(scope);
  appRuntime.register(scope);
  for (let step = 0; step <= 33; step++) appRuntime.initialize(scope, step);
  return scope;
}

async function siteEditorFixture(editing) {
  const scope = await siteAddressFixture();
  const learning = await import('../src/modules/learning/view.js');
  learning.appRuntime.register(scope);
  const slots = [];
  const probes = [];
  const submissions = [];
  let cursor = 0;
  scope.G = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (next) => {
          slots[index] = typeof next === 'function' ? next(slots[index]) : next;
        },
      ];
    },
    useRef(initial) {
      return (slots[cursor++] ??= { current: initial });
    },
    useEffect(effect, dependencies) {
      const index = cursor++;
      if (!slots[index] || dependencies.some((value, i) => slots[index][i] !== value)) {
        slots[index] = dependencies;
        effect();
      }
    },
  };
  const element = (type, props) => ({ type, props });
  scope.W = { jsx: element, jsxs: element, Fragment: 'fragment' };
  scope.w = { button: 'button' };
  scope.Lt = (url) => new URL(url).hostname;
  scope.H = ({ url }) => new Promise((resolve) => probes.push({ url, resolve }));
  function render(open = true) {
    cursor = 0;
    const editor = scope.Vo({
      open,
      editing,
      proxies: [],
      sites: [],
      onClose() {},
      onSubmit: (site) => submissions.push(site),
      onSubmitAndAddAccount: (site) => submissions.push(site),
    });
    const fields = editor.props.children.props.children.props.children;
    const siteFields = fields.find((field) => field?.type === scope.Bo).props;
    const address = scope.Bo(siteFields).props.children[0].props.children.props;
    const save = editing ? [fields.at(-1)] : fields.at(-1).props.children;
    return {
      form: siteFields.form,
      address,
      change: siteFields.onChange,
      checkin: fields.find((field) => field?.type === scope.Mo).props.onChange,
      save: save.map((button) => button.props),
    };
  }
  render();
  return {
    render,
    probes,
    submissions,
    enter(url) {
      render().address.onChange({ target: { value: url } });
    },
    blur() {
      const { address } = render();
      address.onBlur({ target: { value: address.value } });
    },
    selectCheckin(type) {
      const { form, checkin } = render();
      checkin(scope.createSiteCheckinTypePatch(form, type), { replaceCheckin: true });
    },
    async finish(index, templateId) {
      const template = scope.dn.find((entry) => entry.id === templateId);
      const probe = template && {
        templateId,
        templateLabel: template.label,
        preset: template.preset,
      };
      probes[index].resolve({ ok: true, feature: { probe } });
      await new Promise(setImmediate);
    },
  };
}

for (const [host, path] of [
  ['agentrouter.org', '/login'],
  ['ps.air-outer.com', '/login'],
  ['anyrouter.top', '/sign-in'],
]) {
  test(`${host} lets the user type a full custom login URL without inserting a path`, async () => {
    const editor = await siteEditorFixture();
    const url = `https://${host}/custom?lang=en#login`;
    let typed = '';
    for (const character of url) {
      typed += character;
      editor.enter(typed);
      assert.equal(editor.render().address.value, typed);
    }
    editor.blur();
    assert.equal(editor.probes[0].url, url);
    await editor.finish(0, host === 'anyrouter.top' ? 'anyrouter' : 'agentrouter');
    editor.render().save[0].onClick();
    assert.equal(editor.submissions[0].loginUrl, url);
  });

  test(`${host} fills in a root on blur or direct save`, async () => {
    const root = `https://${host}/`;
    const editor = await siteEditorFixture();
    editor.enter(root);
    editor.blur();
    await editor.finish(0);
    assert.equal(editor.render().address.value, `https://${host}${path}`);
    editor.blur();
    assert.equal(editor.probes.length, 1);
    for (const button of [0, 1]) {
      const direct = await siteEditorFixture();
      direct.enter(root);
      direct.render().save[button].onClick();
      assert.equal(direct.submissions[0].loginUrl, `https://${host}${path}`);
    }
  });
}

test('changing the host drops previous defaults and keeps explicit choices', async () => {
  const editor = await siteEditorFixture();
  editor.enter('https://agentrouter.org/custom');
  assert.equal(editor.render().form.checkin.method, 'relogin');
  editor.render().change({ name: 'Test', proxyId: 'proxy' });
  editor.enter('https://anyrouter.top/custom');
  const { form } = editor.render();
  assert.equal(form.loginMethod, 'auto');
  assert.deepEqual(form.checkin, { method: 'auto' });
  assert.equal(form.identitySource, undefined);
  assert.equal(form.oauthButtonSelector, undefined);
  editor.enter('https://other.test/login');
  assert.equal(editor.render().form.loginMethod, 'form');
  assert.deepEqual(editor.render().form.checkin, { method: 'auto' });
  assert.equal(editor.render().form.adapter, undefined);
  editor.render().change({ loginMethod: 'manual' });
  editor.selectCheckin('button');
  editor.enter('https://agentrouter.org/custom');
  assert.equal(editor.render().form.loginMethod, 'manual');
  assert.equal(editor.render().form.checkin.method, 'auto');
  assert.equal(editor.render().form.name, 'Test');
  assert.equal(editor.render().form.proxyId, 'proxy');
});

test('a late probe cannot replace a newer URL or enable save during the new probe', async () => {
  const editor = await siteEditorFixture();
  editor.enter('https://agentrouter.org/custom');
  editor.blur();
  editor.enter('https://anyrouter.top/new');
  assert.equal(editor.render().save[0].disabled, false);
  editor.blur();
  await editor.finish(0, 'agentrouter');
  assert.equal(editor.render().address.value, 'https://anyrouter.top/new');
  assert.equal(editor.render().save[0].disabled, true);
  editor.render().change({ loginMethod: 'manual' });
  editor.selectCheckin('button');
  await editor.finish(1, 'anyrouter');
  assert.equal(editor.render().form.loginMethod, 'manual');
  assert.equal(editor.render().form.checkin.method, 'auto');
  assert.equal(editor.render().save[0].disabled, false);
});

test('switching sites keeps an explicit relogin choice without copying the former logout defaults', async () => {
  const editor = await siteEditorFixture();
  editor.enter('https://agentrouter.org/custom');
  editor.selectCheckin('button');
  editor.selectCheckin('relogin');
  editor.render().checkin({ logoutSelector: '#my-logout' });
  editor.enter('https://other.test/login');
  const { checkin } = editor.render().form;
  assert.equal(checkin.method, 'relogin');
  assert.equal(checkin.logoutSelector, '#my-logout');
  assert.equal(checkin.logoutApiUrl, undefined);
  assert.equal(checkin.logoutMenuSelector, undefined);
  assert.equal(checkin.logoutStorageKeys, undefined);
});

test('custom fields keep only the edited values when changing the host', async () => {
  const editor = await siteEditorFixture();
  const plain = editor.render().form;
  editor.enter('https://agentrouter.org/custom');
  const { form, change } = editor.render();
  change({ selectors: { ...form.selectors, username: '#my-user' } });
  change({ identitySource: { ...form.identitySource, pagePath: '/my-profile' } });
  editor.enter('https://other.test/login');
  assert.deepEqual(editor.render().form.selectors, { ...plain.selectors, username: '#my-user' });
  assert.deepEqual(editor.render().form.identitySource, { pagePath: '/my-profile' });
});

test('the latest probe supplies defaults and wins even when an earlier request finishes last', async () => {
  const editor = await siteEditorFixture();
  editor.enter('https://agentrouter.org/custom');
  editor.blur();
  editor.enter('https://other.test/login');
  editor.blur();
  await editor.finish(1, 'anyrouter');
  assert.equal(editor.render().form.checkin.method, 'auto');
  await editor.finish(0, 'agentrouter');
  assert.equal(editor.render().address.value, 'https://other.test/login');
  assert.equal(editor.render().form.checkin.method, 'auto');
  assert.equal(editor.render().save[0].disabled, false);
});

test('a previous probe cannot replace the settings for a reopened editor', async () => {
  const editor = await siteEditorFixture();
  editor.enter('https://agentrouter.org/custom');
  editor.blur();
  editor.render(false);
  editor.render(true);
  editor.enter('https://other.test/login');
  await editor.finish(0, 'agentrouter');
  assert.equal(editor.render().address.value, 'https://other.test/login');
  assert.equal(editor.render().form.loginMethod, 'form');
});

test('editing an existing site preserves its own settings when the address changes', async () => {
  const saved = {
    loginUrl: 'https://other.test/login',
    name: 'Other',
    loginMethod: 'manual',
    checkin: { method: 'button', buttonSelector: '#reward' },
  };
  const editor = await siteEditorFixture(saved);
  editor.enter('https://anyrouter.top/custom');
  editor.blur();
  assert.equal(editor.probes.length, 0);
  editor.render().save[0].onClick();
  assert.deepEqual(editor.submissions[0], { ...saved, loginUrl: 'https://anyrouter.top/custom' });
});

test('editing an existing site replaces old check-in settings when the type changes', async () => {
  const saved = {
    loginUrl: 'https://other.test/login',
    name: 'Other',
    loginMethod: 'manual',
    checkin: {
      method: 'workflow',
      url: '/rewards',
      buttonSelector: '#reward',
      logoutApiUrl: '/legacy/logout',
      logoutMenuSelector: '#legacy-menu',
      logoutSelector: '#legacy-sign-out',
      logoutStorageKeys: ['legacy-user'],
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
      workflow: {
        identityPath: '/profile',
        steps: [{ type: 'click', selector: '#claim' }],
        route: ['/profile'],
      },
    },
  };
  const expectedByType = {
    none: {
      method: 'none',
      learnedLoginAsCheckin: true,
      learnedLoginAsCheckinSource: 'explicit',
    },
    button: { method: 'auto' },
    relogin: {
      method: 'relogin',
      logoutApiUrl: '/legacy/logout',
      logoutMenuSelector: '#legacy-menu',
      logoutSelector: '#legacy-sign-out',
      logoutStorageKeys: ['legacy-user'],
    },
  };
  for (const [type, expectedCheckin] of Object.entries(expectedByType)) {
    const editor = await siteEditorFixture(structuredClone(saved));
    editor.selectCheckin(type);
    editor.render().save[0].onClick();
    assert.deepEqual(editor.submissions[0], {
      ...saved,
      checkin: expectedCheckin,
      checkinConfigured: true,
    });
  }
});

async function siteStoreFixture(sites = []) {
  const scope = await siteAddressFixture();
  const { appRuntime } = await import('../src/modules/sites/view.js');
  const learning = await import('../src/modules/learning/view.js');
  const proxies = await import('../src/modules/proxies/view.js');
  learning.appRuntime.register(scope);
  proxies.appRuntime.register(scope);
  const data = { sites, proxies: [] };
  scope.X = (operation) => operation();
  scope.M = { sites: 'sites', proxies: 'proxies' };
  scope.Ft = () => `site-${data.sites.length}`;
  scope.z = {
    get: (key) => structuredClone(data[key]),
    set: (key, value) => (data[key] = structuredClone(value)),
  };
  return {
    data,
    ...appRuntime.storeProperties.store_Li_addSite(scope),
    ...appRuntime.storeProperties.store_Li_addSites(scope),
    ...appRuntime.storeProperties.store_Li_updateSite(scope),
  };
}

for (const [host, loginPath, loginMethod, checkinMethod] of [
  ['agentrouter.org', '/login', 'github', 'relogin'],
  ['ps.air-outer.com', '/login', 'github', 'relogin'],
  ['anyrouter.top', '/sign-in', 'auto', 'auto'],
]) {
  test(`${host} applies its default settings on add and keeps custom settings on edit`, async () => {
    const store = await siteStoreFixture();
    const root = `https://${host}`;
    await store.addSite({ name: host, loginUrl: root });
    const [site] = store.data.sites;
    assert.equal(site.loginUrl, `${root}${loginPath}`);
    assert.equal(site.loginMethod, loginMethod);
    assert.equal(site.checkin.method, checkinMethod);
    const custom = {
      loginUrl: `${root}/custom?lang=en#login`,
      loginMethod: 'manual',
      checkin: { method: 'button', buttonSelector: '#reward' },
    };
    await store.updateSite(site.id, custom);
    const { checkinPath, checkin, ...adapter } = site.adapter;
    const expected = { ...site, ...custom, adapter, checkinConfigured: true };
    assert.deepEqual(store.data.sites[0], expected);
    await store.updateSite(site.id, { loginUrl: `${root}/` });
    assert.deepEqual(store.data.sites[0], { ...expected, loginUrl: `${root}${loginPath}` });
  });

  test(`${host} preserves the full address when reading and importing browser bookmarks`, async () => {
    const scope = await siteAddressFixture();
    const url = `https://${host}/custom?locale=zh#signin`;
    const { links } = scope.go([{ children: [{ title: host, url }] }]);
    const [site] = scope.Do(links.map(scope.Eo), []).additions;
    assert.equal(site.loginUrl, url);
    assert.equal(site.checkin.method, checkinMethod);
  });

  test(`${host} treats a saved root and its default login page as one import`, async () => {
    const root = `https://${host}`;
    const store = await siteStoreFixture([{ id: 'saved', name: host, loginUrl: root }]);
    const site = { name: host, loginUrl: `${root}${loginPath}`, loginMethod: 'manual' };
    assert.equal(await store.addSites([site], new Set()), 0);
    assert.equal(await store.addSites([site], new Set(), true), 1);
    assert.equal(store.data.sites[1].loginMethod, 'manual');
    assert.equal(store.data.sites[1].checkin.method, checkinMethod);
  });
}

test('AnyRouter upgrades a saved root without changing a learned or selected check-in', async () => {
  const scope = await siteAddressFixture();
  for (const checkin of [
    { method: 'none', learnedLoginAsCheckin: true },
    { method: 'button', buttonSelector: '#reward' },
  ]) {
    const saved = { name: 'AnyRouter', loginUrl: 'https://anyrouter.top/', checkin };
    assert.deepEqual(scope.Ti(saved), { ...saved, loginUrl: 'https://anyrouter.top/sign-in' });
  }
});

test('a batch can import roots without a separate list of saved addresses', async () => {
  const store = await siteStoreFixture();
  const added = await store.addSites([
    { name: 'Agent Router', loginUrl: 'ps.air-outer.com' },
    { name: 'AnyRouter', loginUrl: 'anyrouter.top' },
    { name: 'Duplicate', loginUrl: 'https://anyrouter.top/sign-in' },
  ]);
  assert.equal(added, 2);
  assert.deepEqual(
    store.data.sites.map((site) => site.loginUrl),
    ['https://ps.air-outer.com/login', 'https://anyrouter.top/sign-in'],
  );
});

test('Agent Router drops only the former default identity endpoint on the management page', async () => {
  const scope = await siteAddressFixture();
  const identitySource = {
    storageKey: 'user',
    storageType: 'localStorage',
    pagePath: '/console/personal',
  };
  const legacy = { ...identitySource, endpoint: '/api/user/self' };
  const custom = { ...legacy, responseFields: { userId: 'data.id' } };
  for (const host of ['agentrouter.org', 'ps.air-outer.com']) {
    const site = { loginUrl: `https://${host}/login`, checkin: { method: 'none' } };
    assert.deepEqual(scope.Ti({ ...site, identitySource: legacy }).identitySource, identitySource);
    assert.deepEqual(scope.Ti({ ...site, identitySource: custom }).identitySource, custom);
  }
});

test('reopening a site keeps its saved identity source separate from the initial preset', async () => {
  const scope = await siteAddressFixture();
  const site = { loginUrl: 'https://agentrouter.org/login', checkin: { method: 'relogin' } };
  for (const identitySource of [
    { endpoint: '/api/user/self' },
    { pagePath: '/member#/profile', pageFields: { userId: '#account-id' } },
  ]) {
    const saved = scope.Ti({ ...site, identitySource });
    const reopened = scope.Ti(structuredClone(saved));
    assert.deepEqual(reopened.identitySource, identitySource);
  }
});

test('a router name in a different URL does not replace the site configuration', async () => {
  const scope = await siteAddressFixture();
  for (const url of [
    'https://other.test/?next=agentrouter.org',
    'https://anyrouter.top.example.org/',
  ]) {
    assert.equal(scope.Eo({ name: 'Other', url }).checkin.method, 'auto');
  }
  assert.equal(scope.vn('Agent Router').id, 'agentrouter');
  assert.equal(scope.vn('AnyRouter').id, 'anyrouter');
});

test('AnyRouter uses the sign-in page for a new root address and bookmarks', async () => {
  const scope = await siteAddressFixture();
  assert.equal(scope._n('anyrouter.top'), 'https://anyrouter.top/sign-in');
  for (const url of ['https://anyrouter.top', 'https://anyrouter.top/']) {
    assert.equal(scope._n(url), 'https://anyrouter.top/sign-in');
    const site = scope.Eo({ name: 'AnyRouter', url });
    assert.equal(site.loginUrl, 'https://anyrouter.top/sign-in');
    assert.equal(site.checkin.method, 'auto');
  }
});

test('AnyRouter keeps explicit login paths, queries and fragments', async () => {
  const scope = await siteAddressFixture();
  for (const path of [
    '/login',
    '/sign-in',
    '/sign-in?redirect=%2Fconsole',
    '/custom?lang=en#signin',
    '/?lang=zh',
    '/#signin',
  ]) {
    const url = `https://anyrouter.top${path}`;
    assert.equal(scope._n(url), url);
    assert.equal(scope.Eo({ name: 'AnyRouter', url }).loginUrl, url);
  }
});

for (const host of ['agentrouter.org', 'ps.air-outer.com']) {
  test(`${host} uses the Agent Router preset and keeps explicit login addresses`, async () => {
    const scope = await siteAddressFixture();
    const base = `https://${host}`;
    const site = scope.Eo({ name: 'Agent Router', url: base });
    assert.equal(site.loginUrl, `${base}/login`);
    assert.equal(site.checkin.method, 'relogin');
    assert.equal(scope.vn(host).id, 'agentrouter');
    assert.equal(scope._n(host), `${base}/login`);
    for (const path of ['/login?redirect=%2Fconsole', '/custom?lang=en#signin', '/#signin']) {
      const url = `${base}${path}`;
      assert.equal(scope._n(url), url);
      assert.equal(scope.Eo({ name: 'Agent Router', url }).loginUrl, url);
    }
  });
}

test('changing a new site check-in type keeps probe results from restoring old check-in paths', async () => {
  const editor = await siteEditorFixture();
  editor.enter('https://k40.shengqainbang.cn/login');
  assert.equal(editor.render().form.checkin.method, 'button');
  assert.equal(editor.render().form.adapter.checkinPath, '/check-in');
  editor.blur();
  editor.selectCheckin('button');
  await editor.finish(0, 'linxi');
  const { form, save } = editor.render();
  assert.deepEqual(form.checkin, { method: 'auto' });
  assert.equal(form.checkinConfigured, true);
  assert.equal(Object.hasOwn(form.adapter, 'checkinPath'), false);
  assert.equal(Object.hasOwn(form.adapter, 'checkin'), false);
  assert.equal(form.adapter.family, 'sub2api');
  save[0].onClick();
  const [submitted] = editor.submissions;
  assert.deepEqual(submitted.checkin, { method: 'auto' });
  assert.equal(submitted.checkinConfigured, true);
  assert.equal(Object.hasOwn(submitted.adapter, 'checkinPath'), false);
  assert.equal(Object.hasOwn(submitted.adapter, 'checkin'), false);
});

test('TaBiAI has no check-in preset and loading never adds former button rules', async () => {
  const scope = await siteAddressFixture();
  const template = scope.vn('https://tabitoken.com/');
  const site = scope.Eo({ name: 'TaBiAI', url: 'https://tabitoken.com/' });
  assert.equal(Object.hasOwn(template.preset, 'checkin'), false);
  assert.equal(Object.hasOwn(template.preset.adapter, 'checkinPath'), false);
  assert.equal(Object.hasOwn(template.preset.adapter, 'checkin'), false);
  assert.deepEqual(site.checkin, { method: 'auto' });
  assert.deepEqual(scope.Ti(site).checkin, site.checkin);
  const savedCheckin = {
    method: 'button',
    buttonSelector: 'button >> text=立即签到',
    alreadySelector: 'button >> text=已签到',
    alreadyText: ['已签到', '今日已签到'],
  };
  assert.deepEqual(scope.Ti({ ...site, checkin: savedCheckin }).checkin, savedCheckin);
});

test('TaBiAI preserves custom profile controls, completion text and navigation', async () => {
  const scope = await siteAddressFixture();
  const site = scope.Eo({ name: 'TaBiAI', url: 'https://tabitoken.com/' });
  const checkin = {
    ...site.checkin,
    buttonSelector: '#my-button',
    alreadySelector: '#my-status',
    alreadyText: ['My custom status'],
    entry: { steps: [{ selector: '#my-profile' }] },
  };
  assert.deepEqual(scope.Ti({ ...site, checkin }).checkin, checkin);
});
