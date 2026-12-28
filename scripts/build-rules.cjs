const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const source = path.resolve(__dirname, '../src/shared/checkin-rules.rs');
const directory = path.resolve(__dirname, '../output/rust');
const entry = path.join(directory, 'checkin-rules.js');
const workspace = path.resolve(__dirname, '..');

function rustSourceFiles(filename, visited = new Set()) {
  if (visited.has(filename)) return visited;
  visited.add(filename);
  const content = fs.readFileSync(filename, 'utf8');
  for (const match of content.matchAll(/#\[path\s*=\s*"([^"]+)"\]\s*mod\s+\w+\s*;/g)) {
    rustSourceFiles(path.resolve(path.dirname(filename), match[1]), visited);
  }
  return visited;
}

function rulesSourceDigest() {
  const digest = createHash('sha256');
  for (const filename of [...rustSourceFiles(source)].sort()) {
    digest.update(path.relative(workspace, filename).replaceAll('\\', '/'));
    digest.update('\0');
    digest.update(fs.readFileSync(filename, 'utf8').replaceAll('\r\n', '\n'));
    digest.update('\0');
  }
  return digest.digest('hex');
}

function buildRules(force = false) {
  const digest = rulesSourceDigest();
  const header = `export const sourceDigest = '${digest}';`;
  if (!force && fs.existsSync(entry) && fs.readFileSync(entry, 'utf8').startsWith(header)) return;
  fs.mkdirSync(directory, { recursive: true });
  const wasm = execFileSync(process.env.RUSTC || 'rustc', [
    source,
    '--edition=2024',
    '--target=wasm32-unknown-unknown',
    '--crate-type=cdylib',
    '-Copt-level=z',
    '-Cpanic=abort',
    '-Cstrip=symbols',
    ...(process.env.RUST_SYSROOT ? ['--sysroot', process.env.RUST_SYSROOT] : []),
    '-o',
    '-',
  ]);
  const bytes = Array.from(wasm);
  fs.writeFileSync(
    entry,
    `${header}
export function checkinRules() {
  return (checkinRules.instance ??= new WebAssembly.Instance(
    new WebAssembly.Module(new Uint8Array([${bytes.join(',')}]))
  )).exports;
}
`,
  );
}

if (require.main === module) buildRules(true);
module.exports = buildRules;
module.exports.rulesSourceDigest = rulesSourceDigest;
