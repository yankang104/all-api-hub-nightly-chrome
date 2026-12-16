const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const source = path.resolve(__dirname, '../src/shared/checkin-rules.rs');
const directory = path.resolve(__dirname, '../output/rust');
const entry = path.join(directory, 'checkin-rules.js');

function buildRules(force = false) {
  const digest = createHash('sha256')
    .update(fs.readFileSync(source, 'utf8').replaceAll('\r\n', '\n'))
    .digest('hex');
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
