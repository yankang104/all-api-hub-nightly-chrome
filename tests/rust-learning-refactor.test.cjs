const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);

test('Rust learning evidence rejects login and account navigation before accepting check-in labels', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(
    rules.classify_click_evidence(
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
    ),
    0,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
    ),
    0,
  );
  assert.equal(
    rules.classify_click_evidence(false, true, true, false, false, false, false, false, true, true),
    1,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      true,
      true,
    ),
    0,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      true,
      true,
    ),
    0,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      true,
      true,
    ),
    3,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      true,
      true,
    ),
    2,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ),
    0,
  );
  assert.equal(
    rules.classify_click_evidence(
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ),
    1,
  );
});

test('Rust after-text evidence gives already-checked-in priority over success text', async () => {
  const { checkinRules } = await load('output/rust/checkin-rules.js');
  const rules = checkinRules();
  assert.equal(rules.classify_after_text_evidence(true, true), 3);
  assert.equal(rules.classify_after_text_evidence(false, true), 2);
  assert.equal(rules.classify_after_text_evidence(false, false), 0);
});
