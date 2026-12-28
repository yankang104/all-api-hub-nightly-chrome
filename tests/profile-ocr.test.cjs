const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { inflateRawSync } = require('node:zlib');
const { buildSync } = require('esbuild');

const chineseProfile =
  '7dS/b9NAFAfw5x8lN5yw0wFd1WCcJsDq1guoCM5xVBgDLIxOG7G3Uyd0DidUJAvC5ogJCYm17AwWYWDgD4AthKGrEQMIhYYmxIIQn5H4IRZ/F0v+6PmddXcPIM//DQKkq5QJvQTYPHT3hH4CVLpyvSP0CqjMuvpIxMwBTG80fJFHAWArcIT9Tawc15XPD0WuY3UxGmX8H4ZFyvpZXqbc8wtCZ2XKG8/E9YzSoJHxfcrgYtb6LPB7Wa7DDrgsP8h5fjNqFvZHCgJ+CuL3Bblw4db8/UODkcRN0BV+m8hyiq+AxCmAXHuuSyKPMMhyqvdHFZA4w6BI7T0Q1TM4cvl+yRCsjwHzoR2uesJ6j0Gt06Sp/YFHYEVQ2/doaj1wCoSm11sTtzCi0Car5vx8QosAXMOfLoOsGaV5f1nMT2iefxYG1AQgP76auSSsv2VNPSqkuTn4WPjmFknx+OzTK9N6YqV4p1q8a7FlY10zgtMxerf/4fXWLmjaupY4HdpRyT5AlfpG2JW27527+Yr5xQM09cfxguyF5V7oVOv4AdjBUutOFJk9kvR3VNkMTTek1br6Fmy+1GpTarok+f7mUDHDSxMfNq2xH874YEE2Qxj7htpHY5dnfOeL4oWSGzqtM7gz8WNH/b/7NXWNlsouqbw4ibpdm5/f5IFfTDx+4qhrbNlwiYEgRts2f9PcxZqWuF6lQyUZJZMH+WkAUXU6Faf7Q36x43/qefL8tXwF';
const englishProfile =
  '7dgxbxMxFAfwZ1lyGB7x6uFU4Bs46hJEaL6KI75Axw5FZ+ukhOFI+TiMZ13VLIisbE1VRgZXLCcR3VHfNQKlzfWCxAL+b9H9FL17tmPHACEhId2z5gDwWXT3YwBYdvcoATTdwysATfbxX51diqK7XxeLpVjTzj6Kplb0O3uJmFrBWOd+IkutoJ09r33V61oP/JGn8Pf8Xv1BwLr/e9RfzOwe4wvojO0+f0JCQkJC/o348wYAiJICnLpYkyNA18VzgNLFmYmh37bZbDyLABZErswV9Ptd/BAgIUNnM8LbNktUjhx9oIJJBErER6vNU9paf0ErRwVTCAnBd+RRH83yYxBMAcwIapJl+L3V49QMGr8GpkmmsGp93yjTd770Xknkrb7IqsGmnp4mUmKvvT+LO68ppZoIgbTV6yXIxhPvsRi3e/hUe3nrE6JJr90LhWndn+FtPbfeUGitfziM5vmgmT8zQ7QhgG3zxz0repX08xOhNETbimDb/My4I0feU4RT3fhwGAoJCQn5D+5/xvWuREE2n8tfj1gHr3+7WGAP/7+us9mBVoTv5Y8hesx/uyJjkYN0yVvNZfTK2cwlr0dfKDuCFX05olt+/SOJvS9mVTYW8aCYTYpZHBecVeD4uNz2Ec+Vf1+c5iv55PpFND3E6fVkiNMchthb0Hv3Ofmq9nM7UamdIB7i3CohpoYIQZP7nmZ1P1MzUOdmwvAAUu8vNEGREHrvvoW62p+Zm/hcT0reh7PaVzt8UnlfeH+hVcmxaPd57v3In1MusucMDkZNPQAP+zd1/azxksEr9oiv+8PmZqLOVwLxkO3uj/fX9fv2z8zV8flNFM0n/TOrfP/JEOl2/2Nk+aUf3/V7Y8fpJS8Wq/V7q/z4Ssdped8nC+9PUmM4Lqmz2UlqlZ8/ckXpaMfhqZn/AtTmYLd50OqPN+ts4/2B7uGD4t16Odj6/nyHb1xW8S1f7Vj4/bv1Trb8afhNDAkJCQnZNz8B';

function renderMonochromeProfile(width, height, encodedPixels) {
  const bits = inflateRawSync(Buffer.from(encodedPixels, 'base64'));
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let pixel = 0; pixel < width * height; pixel++) {
    if (bits[pixel >> 3] & (1 << (pixel % 8))) rgba.fill(0, pixel * 4, pixel * 4 + 3);
  }
  return { width, height, data: rgba };
}

function loadWorkerOcr() {
  const bundle = buildSync({
    entryPoints: [path.join(__dirname, '../src/modules/accounts/profile-ocr.js')],
    bundle: true,
    platform: 'browser',
    target: 'chrome120',
    format: 'iife',
    globalName: 'profileOcr',
    write: false,
  });
  const context = {
    TextDecoder,
    TextEncoder,
    ArrayBuffer,
    chrome: { runtime: { getURL: (resource) => 'chrome-extension://local/' + resource } },
    fetch: async (url) => {
      const resource = new URL(url);
      assert.equal(resource.protocol, 'chrome-extension:');
      assert.equal(resource.host, 'local');
      return new Response(await fs.readFile(path.join(__dirname, '../public', resource.pathname)));
    },
  };
  vm.runInNewContext(bundle.outputFiles[0].text, context, {
    contextCodeGeneration: { strings: false, wasm: true },
  });
  return context.profileOcr;
}

test('profile OCR reads two synthetic accounts with bundled models and no browser window', async () => {
  const { recognizeProfileText } = loadWorkerOcr();
  const { readProfileScreenshotIdentity } = await import('../src/shared/account-identity.js');
  const chineseText = await recognizeProfileText(renderMonochromeProfile(256, 112, chineseProfile));
  const englishText = await recognizeProfileText(renderMonochromeProfile(384, 168, englishProfile));
  assert.deepEqual(readProfileScreenshotIdentity(chineseText), {
    source: 'visible',
    evidence: 'screenshot',
    userId: '271865',
    email: 'demo@example.com',
  });
  assert.deepEqual(readProfileScreenshotIdentity(englishText), {
    source: 'visible',
    evidence: 'screenshot',
    userId: '871246',
    email: 'jane@example.org',
  });
});
