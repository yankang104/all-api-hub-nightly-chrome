const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);

test('Rust proxy connection rules distinguish direct, missing and wrong exits', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.proxy_connection_decision(false, false, false), 0);
  assert.equal(rules.proxy_connection_decision(false, true, false), 1);
  assert.equal(rules.proxy_connection_decision(true, false, false), 2);
  assert.equal(rules.proxy_connection_decision(true, true, true), 0);
  assert.equal(rules.proxy_connection_decision(true, true, false), 3);
});

test('Rust site family rules map configured types without changing family names', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.site_family_for_type(1), 1);
  assert.equal(rules.site_family_for_type(2), 2);
  assert.equal(rules.site_family_for_type(3), 3);
  assert.equal(rules.site_family_for_type(0), 0);
  assert.equal(rules.site_family_for_type(99), 0);
});
