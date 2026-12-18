import { existsSync, readdirSync, readFileSync, realpathSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';

// Traverse installed packages, including pnpm's virtual store and all dev deps.
const seen = new Set();
const packages = new Map();
const allowed = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'CC0-1.0', 'Unlicense', 'Python-2.0', 'BlueOak-1.0.0']);
function visit(directory) {
  if (!existsSync(directory)) return;
  const real = realpathSync(directory);
  if (seen.has(real)) return;
  seen.add(real);
  const manifest = join(real, 'package.json');
  if (real.split(/[\\/]/).includes('node_modules') && existsSync(manifest)) {
    const p = JSON.parse(readFileSync(manifest, 'utf8'));
    const license = typeof p.license === 'string' ? p.license : 'UNKNOWN';
    // Conservative policy: every branch of an SPDX expression must be allowed.
    const tokens = license.replace(/[()]/g, ' ').split(/\s+/).filter(Boolean);
    const approved = tokens.length > 0 && tokens.some(t => allowed.has(t)) && tokens.every(t => allowed.has(t) || t === 'AND' || t === 'OR');
    packages.set(`${p.name}@${p.version}:${license}`, { name: p.name, version: p.version, license, status: approved ? 'allowed' : 'REVIEW_REQUIRED' });
  }
  for (const entry of readdirSync(real, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.pnpm' || real.endsWith('node_modules') || real.endsWith('.pnpm') || real.split(/[\\/]/).at(-1).startsWith('@')) {
      if (entry.isDirectory() || entry.isSymbolicLink()) visit(join(real, entry.name));
    }
  }
}
for (const root of ['node_modules', 'frontend/node_modules', 'backend/node_modules', 'packages/shared/node_modules']) visit(resolve(root));
if (!packages.size) throw new Error('No installed dependencies found; install the frozen workspace including dev dependencies first.');
const inventory = [...packages.values()].sort((a, b) => `${a.name}@${a.version}:${a.license}`.localeCompare(`${b.name}@${b.version}:${b.license}`, 'en'));
mkdirSync('reports', { recursive: true });
writeFileSync('reports/dependency-licenses.json', JSON.stringify({
  lockfileSha256: createHash('sha256').update(readFileSync('pnpm-lock.yaml')).digest('hex'),
  policy: 'docs/security/release-assurance.md', inventory,
}, null, 2) + '\n');
const flagged = inventory.filter(p => p.status !== 'allowed');
for (const p of flagged) console.error(`License review required: ${p.name}@${p.version}: ${p.license}`);
console.log(`Inventoried ${inventory.length} dependencies; ${flagged.length} require review. Report: reports/dependency-licenses.json`);
if (flagged.length) process.exitCode = 1;
