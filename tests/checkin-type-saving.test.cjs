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
      checkin: {
        method: 'button',
        logoutApiUrl: '/logout',
        workflow: { identityPath: '/profile', steps: [], route: ['/profile'] },
      },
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
  await fixture.saveType('teacher', 'none');
  assert.equal(fixture.sites[0].checkin.method, 'none');
  assert.equal(fixture.sites[0].checkin.learnedLoginAsCheckinSource, 'explicit');
  assert.equal(fixture.sites[0].checkin.logoutApiUrl, '/logout');
  assert.deepEqual(Object.keys(fixture.saves[0].patch), ['checkin']);
  assert.deepEqual(fixture.accounts, accountsBefore);
  assert.deepEqual(fixture.sites[1], otherSiteBefore);
  assert.equal(fixture.savingSiteIds.size, 0);
  assert.match(fixture.messages[0], /签到类型已保存/);
  await fixture.saveType('peer', 'relogin');
  assert.equal(fixture.saves[1].siteId, 'site-a');
  assert.equal(fixture.sites[0].checkin.method, 'relogin');
  assert.equal(fixture.sites[0].checkin.logoutApiUrl, '/logout');
  await fixture.saveType('teacher', 'button');
  assert.equal(fixture.sites[0].checkin.method, 'auto');
  assert.equal(fixture.sites[0].checkin.workflowReplayDisabled, true);
  assert.deepEqual(fixture.accounts, accountsBefore);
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
  assert.equal(fixture.sites[0].checkin.method, 'none');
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
