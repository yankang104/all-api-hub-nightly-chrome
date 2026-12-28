const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const buildRules = require('../scripts/build-rules.cjs');

const workspace = path.resolve(__dirname, '..');

test('Rust build: generated Wasm digest covers every domain module', async () => {
  const { sourceDigest } = await import(
    pathToFileURL(path.join(workspace, 'output/rust/checkin-rules.js')).href
  );
  assert.equal(sourceDigest, buildRules.rulesSourceDigest());
  const source = fs.readFileSync(path.join(workspace, 'src/shared/checkin-rules.rs'), 'utf8');
  for (const module of [
    'accounts/identity.rs',
    'accounts/login-state.rs',
    'sites/checkin.rs',
    'learning/progress.rs',
    'proxies/lease.rs',
    'slider/trajectory.rs',
    'checkin/engine.rs',
    'checkin/queue.rs',
    'checkin/workflow.rs',
    'records/checkin-results.rs',
    'settings/launch.rs',
  ]) {
    assert.ok(source.includes(module), `missing Rust domain module ${module}`);
  }
});

test('Rust build: matching generated rules build without invoking a compiler', () => {
  const previous = process.env.RUSTC;
  process.env.RUSTC = 'unavailable-compiler-for-cache-test';
  try {
    buildRules();
  } finally {
    if (previous === undefined) delete process.env.RUSTC;
    else process.env.RUSTC = previous;
  }
});
