let cv = null;

try {
  importScripts('./opencv.js');
  cv = self.cv;

  if (typeof cv === 'function') {
    cv = cv();
  }
} catch (_err) {}

if (cv && cv.Mat && cv.matchTemplate) {
  postMessage('ready');
} else {
  postMessage('error');
}

let maskedCcoeffSupported = null;

function buildAlphaMask(template) {
  const total = template.width * template.height;
  const mask = new cv.Mat(template.height, template.width, cv.CV_8UC1);
  let opaque = 0;
  for (let i = 0; i < total; i++) {
    const on = template.data[i * 4 + 3] >= 32 ? 255 : 0;
    mask.data[i] = on;
    if (on) opaque++;
  }
  const ratio = opaque / total;
  if (ratio < 0.05 || ratio > 0.97) {
    mask.delete();
    return null;
  }
  return mask;
}

self.onmessage = async (e) => {
  if (!cv) {
    postMessage({ id: e.data.id, error: 'OpenCV 未加载' });
    return;
  }

  const { id, search, template, useMask } = e.data;
  const disposables = [];
  const cleanup = () => {
    for (const mat of disposables) {
      try {
        mat.delete();
      } catch (_err) {}
    }
    disposables.length = 0;
  };

  try {
    const src = cv.matFromImageData(search);
    disposables.push(src);
    const templ = cv.matFromImageData(template);
    disposables.push(templ);

    const templateData = template.data;
    let templateSum = 0;
    let templateSqSum = 0;
    let templateValid = 0;
    const templateLength = template.width * template.height;
    for (let i = 0; i < templateLength; i++) {
      const p = i * 4;
      if (templateData[p + 3] < 128) continue;
      const gray =
        0.299 * templateData[p] + 0.587 * templateData[p + 1] + 0.114 * templateData[p + 2];
      templateSum += gray;
      templateSqSum += gray * gray;
      templateValid++;
    }
    if (templateValid === 0) {
      cleanup();
      postMessage({ id, error: '模板没有有效像素' });
      return;
    }
    const templateMean = templateSum / templateValid;
    const templateVar = Math.max(0, templateSqSum / templateValid - templateMean * templateMean);
    if (Math.sqrt(templateVar) < 1) {
      cleanup();
      postMessage({ id, uniform: true });
      return;
    }

    let alphaMask = null;
    if (useMask) {
      alphaMask = buildAlphaMask(template);
      if (!alphaMask) {
        alphaMask = null;
      } else {
        disposables.push(alphaMask);
      }
    }

    if (alphaMask && maskedCcoeffSupported === false) {
      cleanup();
      postMessage({ id, maskUnsupported: true });
      return;
    }

    const dst = new cv.Mat();
    disposables.push(dst);

    if (alphaMask) {
      try {
        cv.matchTemplate(src, templ, dst, cv.TM_CCOEFF_NORMED, alphaMask);
        maskedCcoeffSupported = true;
      } catch (maskError) {
        maskedCcoeffSupported = false;
        cleanup();
        postMessage({ id, maskUnsupported: true });
        return;
      }
    } else {
      const empty = new cv.Mat();
      disposables.push(empty);
      cv.matchTemplate(src, templ, dst, cv.TM_CCOEFF_NORMED, empty);
    }

    const result = cv.minMaxLoc(dst);
    const maxVal = result.maxVal;
    const maxLoc = result.maxLoc;
    cleanup();

    if (!Number.isFinite(maxVal)) {
      postMessage({ id, error: '匹配结果不是有限值' });
      return;
    }
    postMessage({ id, x: maxLoc.x, y: maxLoc.y, maxVal, masked: !!alphaMask });
  } catch (err) {
    cleanup();
    postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
