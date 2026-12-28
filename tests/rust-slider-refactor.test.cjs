const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const workspace = path.resolve(__dirname, '..');
const load = (filename) => import(pathToFileURL(path.join(workspace, filename)).href);

function sliderGeometry() {
  return {
    viewportWidth: 500,
    viewportHeight: 400,
    panelRect: { x: 0, y: 0, width: 500, height: 400 },
    backgroundRect: { x: 100, y: 100, width: 300, height: 200 },
    trackRect: { x: 110, y: 340, width: 280, height: 30 },
    handleRect: { x: 115, y: 345, width: 30, height: 20 },
    pieceRect: { x: 130, y: 120, width: 40, height: 40 },
  };
}

function sliderImage() {
  return {
    source: 'viewport-screenshot',
    imageScaleX: 2,
    imageScaleY: 2,
    cropOffsetX: 0,
    cropOffsetPieceX: 0,
  };
}

function sliderCandidate() {
  return {
    x: 320,
    confidence: 0.9,
    confidenceMargin: 0.1,
    rivalCount: 0,
    candidateCount: 1,
    templateOffsetX: 0,
    templateWidth: 80,
    templateOriginalWidth: 40,
  };
}

test('Rust slider geometry rejects incomplete view and invalid control rectangles', async () => {
  const { validateSliderGeometry } = await load('src/modules/slider/service.js');
  assert.equal(validateSliderGeometry(sliderGeometry()), null);
  const viewport = sliderGeometry();
  viewport.viewportWidth = 50;
  assert.equal(validateSliderGeometry(viewport), '页面视口尺寸无效');
  const cropped = sliderGeometry();
  cropped.backgroundRect.x = -20;
  assert.equal(validateSliderGeometry(cropped), '滑块背景图没有完整显示在当前视口');
  const piece = sliderGeometry();
  piece.pieceRect.width = 0;
  assert.equal(validateSliderGeometry(piece), '拼图块几何信息无效');
});

test('Rust slider probe distance respects piece width and remaining track', async () => {
  const { calculateProbeDistance } = await load('src/modules/slider/service.js');
  const geometry = sliderGeometry();
  assert.equal(calculateProbeDistance(geometry), 48);
  geometry.pieceRect = undefined;
  assert.equal(calculateProbeDistance(geometry), 38);
  geometry.trackRect.width = 40;
  assert.equal(calculateProbeDistance(geometry), 12);
});

test('Rust slider plan converts image distance to handle travel', async () => {
  const { buildSliderPlan } = await load('src/modules/slider/service.js');
  const result = buildSliderPlan(sliderGeometry(), sliderImage(), sliderCandidate(), 1);
  assert.equal(result.ok, true);
  assert.equal(result.plan.gapX, 160);
  assert.equal(result.plan.distance, 126);
  assert.equal(result.plan.diagnostics.imageDistance, 130);
  assert.equal(result.plan.diagnostics.handleRange, 250);
  assert.equal(result.plan.diagnostics.pieceRange, 260);
  assert.equal(result.plan.diagnostics.correctionPx, 1);
});

test('Rust slider plan reports ambiguous and out-of-range candidates', async () => {
  const { buildSliderPlan } = await load('src/modules/slider/service.js');
  const ambiguous = sliderCandidate();
  ambiguous.rivalCount = 1;
  ambiguous.confidence = 0.8;
  assert.equal(
    buildSliderPlan(sliderGeometry(), sliderImage(), ambiguous).errorCode,
    'match-ambiguous',
  );
  const close = sliderCandidate();
  close.confidenceMargin = 0.005;
  close.confidence = 0.7;
  assert.equal(
    buildSliderPlan(sliderGeometry(), sliderImage(), close).errorCode,
    'match-ambiguous',
  );
  const outside = sliderCandidate();
  outside.x = 20;
  const result = buildSliderPlan(sliderGeometry(), sliderImage(), outside);
  assert.equal(result.ok, false);
  assert.equal(result.errorCode, 'distance-out-of-range');
  assert.match(result.error, /识别出的拼图距离超出范围/);
});
