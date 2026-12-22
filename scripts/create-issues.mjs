#!/usr/bin/env node
// Creates the labels and the backlog issues in order.
// Dependencies are written as #P<plan number> in backlog/issues.json and rewritten to real
// issue numbers as each issue is created. Run from the repo root: node scripts/create-issues.mjs [backlog/file.json]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const label = (name, color, description) => {
  try { gh('label', 'create', name, '--color', color, '--description', description); } catch { /* exists */ }
};

label('autobuild', '5319e7', 'Work for the overnight agents');
label('in-progress', 'fbca04', 'A builder is on it');
label('blocked', 'd73a4a', 'Needs a human');

const issues = JSON.parse(readFileSync(process.argv[2] ?? 'backlog/issues.json', 'utf8'));
const real = new Map(); // plan number -> real issue number

for (const it of issues) {
  const body = it.body.replace(/#P(\d+)\b/g, (m, n) => (real.has(+n) ? `#${real.get(+n)}` : m));
  const url = gh('issue', 'create', '--title', it.title, '--body', body, '--label', 'autobuild');
  const num = +url.split('/').pop();
  real.set(it.n, num);
  console.log(`plan #${it.n} -> issue #${num}  ${it.title}`);
}
