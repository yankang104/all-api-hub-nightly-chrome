import { createOCREngine } from '../../vendor/tesseract-wasm.js';

async function readOcrResource(path) {
  const response = await fetch(chrome.runtime.getURL(path));
  if (!response.ok) throw Error(`读取本地文字识别资源失败：${path}（HTTP ${response.status}）`);
  return response.arrayBuffer();
}

export async function recognizeProfileText(image) {
  const [wasmBinary, model] = await Promise.all([
    readOcrResource('identity-ocr/tesseract-core.wasm'),
    readOcrResource('identity-ocr/chi_sim.traineddata'),
  ]);
  const engine = await createOCREngine({ wasmBinary });
  try {
    engine.loadModel(model);
    engine.setVariable('user_defined_dpi', '150');
    engine.loadImage(image);
    return engine.getText().replace(/^(用户|user)[ \t]*1D(?=[ \t:：#])/gim, '$1 ID');
  } finally {
    engine.destroy();
  }
}
