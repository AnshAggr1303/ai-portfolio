#!/usr/bin/env node
// Locks an issue's eval files with SHA-256 hashes so the judge can prove nobody changed them.
//   node scripts/eval-lock.mjs lock <n>     write evals/<n>/lock.json
//   node scripts/eval-lock.mjs verify <n>   exit 1 if any file was changed, removed or added
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [mode, n] = process.argv.slice(2);
if (!['lock', 'verify'].includes(mode) || !/^\d+$/.test(n ?? '')) {
  console.error('usage: node scripts/eval-lock.mjs lock|verify <issue>');
  process.exit(2);
}

// Every file that belongs to issue n's suite
const evalFiles = () => {
  const own = (dir, test) => (existsSync(dir) ? readdirSync(dir).filter(test).map((f) => join(dir, f)) : []);
  return [
    ...own(join('evals', n), (f) => f === 'spec.md'),
    ...own('tests', (f) => f.startsWith(`eval-${n}-`)),
    ...own('e2e', (f) => f === `eval-${n}.spec.ts` || f.startsWith(`eval-${n}-`)),
  ].sort();
};
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const lockPath = join('evals', n, 'lock.json');

if (mode === 'lock') {
  const files = Object.fromEntries(evalFiles().map((f) => [f, hash(f)]));
  if (Object.keys(files).length < 2) { console.error('nothing to lock: spec.md and at least one suite needed'); process.exit(1); }
  writeFileSync(lockPath, JSON.stringify({ issue: +n, lockedAt: new Date().toISOString(), files }, null, 2) + '\n');
  console.log(`locked ${Object.keys(files).length} files for #${n}`);
} else {
  if (!existsSync(lockPath)) { console.error(`no ${lockPath}`); process.exit(1); }
  const { files } = JSON.parse(readFileSync(lockPath, 'utf8'));
  const now = evalFiles();
  const problems = [
    ...Object.keys(files).filter((f) => !existsSync(f)).map((f) => `removed: ${f}`),
    ...Object.entries(files).filter(([f, h]) => existsSync(f) && hash(f) !== h).map(([f]) => `changed: ${f}`),
    ...now.filter((f) => !(f in files)).map((f) => `added: ${f}`),
  ];
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`#${n}: ${now.length} eval files match the lock`);
}
