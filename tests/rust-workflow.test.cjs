const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const esbuild = require('esbuild');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);
const bundle = esbuild.buildSync({
  stdin: {
    contents: `
      import { initializeContentModules } from './src/shared/content-runtime.js';
      import { createSharedAutoContent } from './src/shared/content-support.js';
      import { createCheckinAutoContent } from './src/modules/checkin/content.js';
      import { createLearningAutoContent } from './src/modules/learning/content.js';
      import { createSliderAutoContent } from './src/modules/slider/content.js';
      export function createRuntime() {
        const scope = Object.create(null);
        initializeContentModules({
          shared: createSharedAutoContent(scope),
          checkin: createCheckinAutoContent(scope),
          learning: createLearningAutoContent(scope),
          slider: createSliderAutoContent(scope),
        });
        return scope;
      }
    `,
    resolveDir: workspace,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
}).outputFiles[0].text;

function runtime(currentPath) {
  const moduleObject = { exports: {} };
  vm.runInNewContext(bundle, {
    module: moduleObject,
    exports: moduleObject.exports,
    location: new URL(currentPath, 'https://site.test'),
    URL,
    Event,
    console,
    setTimeout,
    document: {},
  });
  return moduleObject.exports.createRuntime();
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const site = { loginUrl: 'https://site.test/login' };

test('Rust workflow: an active session goes to identification before any login method', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.checkin_entry(true, true, true), 0);
  assert.equal(rules.checkin_entry(false, true, false), 1);
  assert.equal(rules.checkin_entry(false, false, true), 2);
  assert.equal(rules.checkin_entry(false, false, false), 3);
});

test('Rust workflow: visit the profile, verify identity, then prepare the page', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const { workflow_page_action: pageAction } = checkinRules();
  assert.equal(pageAction(true, true, false, false, false, false, false, false), 1);
  assert.equal(pageAction(true, true, false, false, false, false, true, false), 1);
  assert.equal(pageAction(true, true, false, true, false, false, false, true), 1);
  assert.equal(pageAction(true, true, true, false, false, false, false, false), 3);
  assert.equal(pageAction(true, true, true, false, false, false, true, false), 3);
  assert.equal(pageAction(true, true, true, false, false, true, true, false), 2);
  assert.equal(pageAction(true, true, false, false, false, true, true, false), 0);
  assert.equal(pageAction(true, true, false, true, false, true, true, true), 0);
});

test('Rust workflow: a confirmed account leaves even after failure and verifies only once', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.checkin_completion(true, false, true), 2);
  assert.equal(rules.checkin_completion(true, true, true), 2);
  assert.equal(rules.checkin_completion(false, true, true), 1);
  assert.equal(rules.checkin_completion(false, false, true), 0);
  assert.equal(rules.logout_action(false, false, false), 3);
  assert.equal(rules.logout_action(false, false, true), 2);
  assert.equal(rules.logout_action(false, true, false), 1);
  assert.equal(rules.logout_action(true, true, false), 0);
});

test('Rust records: keep both daily endpoints and stop sampling confirmed results', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.daily_balance_positions(100, NaN, NaN), 3);
  assert.equal(rules.daily_balance_positions(90, 100, 120), 1);
  assert.equal(rules.daily_balance_positions(110, 100, 120), 0);
  assert.equal(rules.daily_balance_positions(120, 100, 120), 2);
  assert.equal(rules.balance_sample_limit(true, false, true, true, false, false), 1);
  assert.equal(rules.balance_sample_limit(false, true, true, true, false, false), 1);
  assert.equal(rules.balance_sample_limit(false, false, true, true, true, false), 12);
  assert.equal(rules.balance_sample_limit(false, false, true, false, true, false), 8);
  assert.equal(rules.balance_sample_limit(false, false, true, true, false, true), 3);
});

test('Rust proxies: preserve previous ports and skip reserved ports until exhausted', async () => {
  const { withRustU32 } = await load('src/shared/rust-buffer.js');
  const ports = withRustU32([8080, 8082, 8082, 8080, 0, 0], (rules, pointer, length) => {
    rules.assign_listener_ports(pointer, length, 1, 1, 8080, 8083);
    return Array.from(new Uint32Array(rules.memory.buffer, pointer, length).slice(2));
  });
  assert.deepEqual(ports, [8082, 8081, 8083, 0]);
});

test('Rust settings: restore superseded changes and sync only an idle current request', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.launch_mode_action(2, 2, false), 0);
  assert.equal(rules.launch_mode_action(1, 2, false), 1);
  assert.equal(rules.launch_mode_action(1, 2, true), 2);
  assert.equal(rules.can_sync_launch_mode(1, 2, 2), 0);
  assert.equal(rules.can_sync_launch_mode(0, 1, 2), 0);
  assert.equal(rules.can_sync_launch_mode(0, 2, 2), 1);
});

test('Rust workflow: actual Wasm finds the later occurrence of a repeated URL', async () => {
  const { withRustU32 } = await load('src/shared/rust-buffer.js');
  const result = withRustU32([5, 1, 1, 0, 0, 5, 9, 5], (rules, pointer, length) => {
    const status = rules.workflow_route_position(pointer, length);
    const values = new Uint32Array(rules.memory.buffer, pointer, length);
    return { status, currentIndex: values[3], nextIndex: values[4] };
  });
  assert.deepEqual(result, { status: 1, currentIndex: 2, nextIndex: 0xffffffff });
});

test('Rust workflow: route adapter selects next, final, missing and business entry pages', async () => {
  const { resolveWorkflowRoute } = await load('src/modules/checkin/workflow-rules.js');
  const route = ['/dashboard', '/profile', '/dashboard'];
  assert.deepEqual(resolveWorkflowRoute(route, '/dashboard', '/login', 0), {
    status: 2,
    currentIndex: 0,
    nextIndex: 1,
  });
  assert.deepEqual(resolveWorkflowRoute(route, '/dashboard', '/login', 1), {
    status: 1,
    currentIndex: 2,
    nextIndex: undefined,
  });
  assert.equal(resolveWorkflowRoute(route, '/unlearned', '/login', 1).nextIndex, 1);
  assert.equal(resolveWorkflowRoute(['/login'], '/unlearned', '/login', 0).status, 4);
  assert.equal(resolveWorkflowRoute([], '/unlearned', '/login', 0).status, 0);
});

test('Rust workflow: content route replay uses Rust cursor and rejects cross-origin routes', () => {
  const scope = runtime('/dashboard');
  const logs = [];
  const route = ['/dashboard', '/profile', '/dashboard'];
  assert.deepEqual(plain(scope.lf(site, route, logs, 0)), {
    status: 'navigate',
    url: 'https://site.test/profile',
    routeIndex: 0,
  });
  assert.deepEqual(plain(scope.lf(site, route, logs, 1)), { status: 'ready', routeIndex: 2 });
  assert.equal(scope.lf(site, ['/dashboard', 'https://other.test/profile'], logs).status, 'failed');
  assert.equal(scope.lf(site, ['/login'], logs).message, '学习路线没有可进入的业务页面');
});

test('Rust workflow: step ownership distinguishes route position from URL navigation', async () => {
  const { workflowStepTarget } = await load('src/modules/checkin/workflow-rules.js');
  assert.equal(workflowStepTarget({ path: '/dashboard', routeIndex: 2 }, 0, '/dashboard'), 0);
  assert.equal(workflowStepTarget({ path: '/dashboard', routeIndex: 2 }, 2, '/dashboard'), 1);
  assert.equal(workflowStepTarget({ path: '/profile' }, undefined, '/dashboard'), 2);
  assert.equal(workflowStepTarget({}, undefined, '/dashboard'), 1);
  const scope = runtime('/dashboard');
  assert.equal(await scope.ff(site, { routeIndex: 2 }, [], {}, { routeIndex: 0 }), null);
  assert.deepEqual(plain(await scope.ff(site, { path: '/profile' }, [], {}, {})), {
    status: 'navigate',
    url: 'https://site.test/profile',
  });
});

test('Rust workflow: the confirmed profile cursor runs only the final check-in page actions', async () => {
  const scope = runtime('/dashboard');
  scope.Uu = () => ({ kind: 'unknown' });
  const executedSelectors = [];
  scope.pf = async (site, step) => {
    if (step.type === 'assert') return { status: 'success', message: '签到成功' };
    executedSelectors.push(step.selector);
    return null;
  };
  const workflow = {
    route: ['/dashboard', '/profile', '/dashboard'],
    identityPath: '/profile',
    checkinPath: '/dashboard',
    steps: [
      { type: 'click', selector: '#open-profile', path: '/dashboard', routeIndex: 0 },
      { type: 'click', selector: '#return-dashboard', path: '/profile', routeIndex: 1 },
      { type: 'click', selector: '#check-in', path: '/dashboard', routeIndex: 2 },
      { type: 'assert', text: ['签到成功'], result: 'success' },
    ],
  };
  const result = await scope.mf(site, workflow, [], { workflowRouteIndex: 2 });
  assert.equal(result.status, 'success');
  assert.deepEqual(executedSelectors, ['#check-in']);
});

test('Rust workflow: old steps cannot leave the saved check-in page or reload its absolute URL', async () => {
  const scope = runtime('/app#/daily');
  scope.Uu = () => ({ kind: 'unknown' });
  const selectors = [];
  scope.pf = async (site, step) => {
    if (step.type === 'assert') return { status: 'success', message: '签到成功' };
    selectors.push(step.selector);
    return null;
  };
  const workflow = {
    route: ['/app#/card', '/app#/daily'],
    identityPath: '/app#/card',
    checkinPath: '/app#/daily',
    steps: [
      { type: 'navigate', url: '/old' },
      { type: 'click', selector: '#back', path: '/app#/card' },
      { type: 'click', selector: '#claim', path: 'https://site.test/app#/daily', routeIndex: 1 },
      { type: 'assert', text: ['签到成功'], result: 'success' },
    ],
  };
  const result = await scope.mf(site, workflow, [], { workflowRouteIndex: 1 });
  assert.equal(result.status, 'success');
  assert.deepEqual(selectors, ['#claim']);
});

test('Rust workflow: legacy repeated route indexing preserves branch visit positions', async () => {
  const { assignWorkflowStepRoutes } = await load('src/modules/checkin/workflow-rules.js');
  const workflow = {
    steps: [
      { type: 'if', condition: { type: 'path', pattern: '/dashboard' }, then: [{ type: 'click' }] },
      {
        type: 'if',
        condition: { type: 'path', pattern: '/profile' },
        then: [
          {
            type: 'if',
            condition: { type: 'path', pattern: '/profile' },
            then: [{ type: 'wait' }],
            else: [],
          },
        ],
      },
      { type: 'click', selector: '#checkin' },
    ],
  };
  const route = ['/dashboard', '/profile', '/dashboard'];
  const indexed = assignWorkflowStepRoutes(workflow, route, (value) => value);
  assert.deepEqual(
    indexed.map((step) => step.routeIndex),
    [0, 1, 2],
  );
  assert.equal(indexed[0].then[0].routeIndex, 0);
  assert.equal(indexed[1].then[0].then[0].routeIndex, 1);
  assert.equal(indexed[2].path, '/dashboard');
  assert.equal(workflow.steps[2].routeIndex, undefined);
});

test('Rust workflow: page token identities cannot collide when route pages repeat', async () => {
  const { assignWorkflowStepRoutes } = await load('src/modules/checkin/workflow-rules.js');
  const workflow = {
    steps: [
      { type: 'if', condition: { type: 'path', pattern: '/not-in-route' }, then: [] },
      { type: 'click' },
    ],
  };
  const result = assignWorkflowStepRoutes(workflow, ['/a', '/a', '/b'], (value) => value);
  assert.deepEqual(
    result.map((step) => step.routeIndex),
    [0, 1],
  );
});

test('Rust workflow: saved route positions, unique routes and invalid conditions keep their semantics', async () => {
  const { assignWorkflowStepRoutes } = await load('src/modules/checkin/workflow-rules.js');
  const positioned = { steps: [{ type: 'click', routeIndex: 1 }] };
  assert.equal(
    assignWorkflowStepRoutes(positioned, ['/a', '/a'], (value) => value),
    positioned.steps,
  );
  const unique = { steps: [{ type: 'click' }] };
  assert.equal(
    assignWorkflowStepRoutes(unique, [], (value) => value),
    unique.steps,
  );
  assert.equal(
    assignWorkflowStepRoutes(unique, ['/a', '/b'], (value) => value),
    unique.steps,
  );
  const invalid = {
    steps: [
      {
        type: 'if',
        condition: { type: 'path', pattern: 'https://other.test' },
        then: [{ type: 'click' }],
      },
      { type: 'click' },
    ],
  };
  const result = assignWorkflowStepRoutes(invalid, ['/a', '/a'], () => null);
  assert.equal(result[0].routeIndex, undefined);
  assert.equal(result[0].then[0].routeIndex, undefined);
  assert.equal(result[1].routeIndex, 0);
});
