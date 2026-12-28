const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const vm = require('node:vm');
const acorn = require('acorn');

const workspace = path.resolve(__dirname, '..');
const managementSource = fs.readFileSync(
  path.join(workspace, 'src/entries/management-app.js'),
  'utf8',
);
const managementTree = acorn.parse(managementSource, {
  ecmaVersion: 'latest',
  sourceType: 'module',
});
const learningView = import(
  pathToFileURL(path.join(workspace, 'src/modules/learning/view.js')).href
);

const cleanNoneCheckin = {
  method: 'none',
  learnedLoginAsCheckin: true,
  learnedLoginAsCheckinSource: 'explicit',
};

const legacyCheckin = {
  method: 'button',
  url: '/old-checkin',
  buttonSelector: '#old-claim',
  alreadySelector: '#old-already',
  claimText: '旧签到文本',
  claimMinLength: 10,
  logoutApiUrl: '/logout',
  logoutMenuSelector: '#old-menu',
  logoutSelector: '#old-logout',
  logoutStorageKeys: ['user', 'token'],
  learnedLoginAsCheckin: true,
  learnedLoginAsCheckinSource: 'legacy',
  workflow: {
    identityPath: '/profile',
    steps: [{ type: 'click', selector: '#old-claim' }],
    route: ['/profile'],
  },
  workflowReplayDisabled: true,
};

function findSavingFunction(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'FunctionDeclaration' && node.id.name === 'setAccountSiteCheckinType') {
    return node;
  }
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      const result = findSavingFunction(child);
      if (result) return result;
    }
  }
  return null;
}

const savingFunctionNode = findSavingFunction(managementTree);
const savingFunctionSource = managementSource.slice(
  savingFunctionNode.start,
  savingFunctionNode.end,
);

async function savingFixture(saveSite) {
  const sites = [
    {
      id: 'site-a',
      name: 'Site A',
      loginUrl: 'https://example.test/login',
      checkin: structuredClone(legacyCheckin),
    },
    { id: 'site-b', checkin: { method: 'button' } },
  ];
  const accounts = [
    { id: 'teacher', siteId: 'site-a', username: 'teacher', password: 'teacher-password' },
    { id: 'peer', siteId: 'site-a', username: 'peer', password: 'peer-password' },
  ];
  const scope = { vn: () => undefined };
  (await learningView).appRuntime.register(scope);
  const messages = [];
  const saves = [];
  let savingSiteIds = new Set();
  const saveType = vm.runInNewContext(`(${savingFunctionSource})`, {
    scope,
    n: accounts,
    t: sites,
    Error,
    setSavingCheckinTypeSiteIds: (update) => {
      savingSiteIds = update(savingSiteIds);
    },
    J: (message) => messages.push(message),
    T: async (siteId, patch) => {
      saves.push({ siteId, patch: structuredClone(patch) });
      if (saveSite) await saveSite(siteId, patch);
      const index = sites.findIndex((site) => site.id === siteId);
      sites[index] = { ...sites[index], ...structuredClone(patch) };
    },
  });
  return {
    accounts,
    sites,
    messages,
    saves,
    saveType,
    get savingSiteIds() {
      return savingSiteIds;
    },
  };
}

test('check-in type saving: selecting a type saves only the owning site and keeps account data', async () => {
  const fixture = await savingFixture();
  const accountsBefore = structuredClone(fixture.accounts);
  const otherSiteBefore = structuredClone(fixture.sites[1]);
  const siteBefore = structuredClone(fixture.sites[0]);
  await fixture.saveType('teacher', 'none');
  assert.deepEqual(fixture.sites[0].checkin, cleanNoneCheckin);
  assert.deepEqual(fixture.saves[0].siteId, 'site-a');
  assert.deepEqual(Object.keys(fixture.saves[0].patch), ['checkin']);
  assert.deepEqual(fixture.saves[0].patch.checkin, cleanNoneCheckin);
  assert.deepEqual({ ...fixture.sites[0], checkin: siteBefore.checkin }, siteBefore);
  assert.deepEqual(fixture.accounts, accountsBefore);
  assert.deepEqual(fixture.sites[1], otherSiteBefore);
  assert.equal(fixture.savingSiteIds.size, 0);
  assert.match(fixture.messages[0], /签到类型已保存/);
  await fixture.saveType('peer', 'relogin');
  assert.equal(fixture.saves[1].siteId, 'site-a');
  assert.deepEqual(fixture.sites[0].checkin, { method: 'relogin' });
  await fixture.saveType('teacher', 'button');
  assert.deepEqual(fixture.sites[0].checkin, { method: 'auto' });
  assert.deepEqual(fixture.accounts, accountsBefore);
  assert.deepEqual(fixture.sites[1], otherSiteBefore);
});

test('check-in type saving: direct relogin keeps only saved logout settings while other choices clear them', async () => {
  const fixture = await savingFixture();
  await fixture.saveType('teacher', 'relogin');
  assert.deepEqual(fixture.sites[0].checkin, {
    method: 'relogin',
    logoutApiUrl: '/logout',
    logoutMenuSelector: '#old-menu',
    logoutSelector: '#old-logout',
    logoutStorageKeys: ['user', 'token'],
  });
  await fixture.saveType('peer', 'button');
  assert.deepEqual(fixture.sites[0].checkin, { method: 'auto' });
  await fixture.saveType('teacher', 'relogin');
  assert.deepEqual(fixture.sites[0].checkin, { method: 'relogin' });
});

test('check-in type patch: every choice returns one complete clean configuration', async () => {
  let preset;
  const scope = { vn: () => preset };
  (await learningView).appRuntime.register(scope);
  const site = { loginUrl: 'https://example.test/login', checkin: structuredClone(legacyCheckin) };
  assert.deepEqual(scope.createSiteCheckinTypePatch(site, 'button'), { method: 'auto' });
  assert.deepEqual(scope.createSiteCheckinTypePatch(site, 'none'), cleanNoneCheckin);
  assert.deepEqual(scope.createSiteCheckinTypePatch(site, 'relogin'), {
    method: 'relogin',
    logoutApiUrl: '/logout',
    logoutMenuSelector: '#old-menu',
    logoutSelector: '#old-logout',
    logoutStorageKeys: ['user', 'token'],
  });
  assert.deepEqual(
    scope.createSiteCheckinTypePatch(
      { loginUrl: 'https://example.test/login', checkin: { method: 'auto' } },
      'relogin',
    ),
    { method: 'relogin' },
  );
  preset = {
    preset: {
      checkin: {
        method: 'relogin',
        url: '/preset-url',
        logoutApiUrl: '/preset-logout',
        logoutMenuSelector: '#preset-menu',
        logoutSelector: 'text=退出',
        logoutStorageKeys: ['preset-user'],
      },
    },
  };
  assert.deepEqual(
    scope.createSiteCheckinTypePatch(
      {
        loginUrl: 'https://example.test/login',
        checkin: { method: 'none', logoutApiUrl: '/saved-logout' },
      },
      'relogin',
    ),
    {
      method: 'relogin',
      logoutApiUrl: '/saved-logout',
      logoutMenuSelector: '#preset-menu',
      logoutSelector: 'text=退出',
      logoutStorageKeys: ['preset-user'],
    },
  );
  preset = { preset: { checkin: { method: 'button', logoutApiUrl: '/not-relogin' } } };
  assert.deepEqual(
    scope.createSiteCheckinTypePatch(
      { loginUrl: 'https://example.test/login', checkin: { method: 'auto' } },
      'relogin',
    ),
    { method: 'relogin' },
  );
});

test('check-in type saving: saving remains active until the stored type is available', async () => {
  let completeSave;
  const pendingSave = new Promise((resolve) => {
    completeSave = resolve;
  });
  const fixture = await savingFixture(() => pendingSave);
  const operation = fixture.saveType('teacher', 'none');
  assert.equal(fixture.savingSiteIds.has('site-a'), true);
  assert.equal(fixture.sites[0].checkin.method, 'button');
  assert.deepEqual(fixture.messages, []);
  completeSave();
  await operation;
  assert.equal(fixture.savingSiteIds.size, 0);
  assert.deepEqual(fixture.sites[0].checkin, cleanNoneCheckin);
});

test('check-in type saving: a failed save keeps the stored type and reports the failure', async () => {
  const fixture = await savingFixture(async () => {
    throw new Error('退出重登需要填写退出接口或退出按钮选择器');
  });
  const siteBefore = structuredClone(fixture.sites[0]);
  await fixture.saveType('teacher', 'relogin');
  assert.deepEqual(fixture.sites[0], siteBefore);
  assert.equal(fixture.savingSiteIds.size, 0);
  assert.equal(fixture.messages.length, 1);
  assert.match(fixture.messages[0], /签到类型保存失败：退出重登需要填写退出接口或退出按钮选择器/);
  assert.doesNotMatch(fixture.messages[0], /已保存/);
});
