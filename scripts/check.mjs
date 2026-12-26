#!/usr/bin/env node
// Cross-platform ESM syntax check for Windows, macOS, and Linux
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.cwd());
const targets = [];

function walkJs(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkJs(full);
    } else if (entry.endsWith('.js') || entry.endsWith('.mjs')) {
      targets.push(full);
    }
  }
}

walkJs(join(root, 'src'));
walkJs(join(root, 'scripts'));
walkJs(join(root, 'test'));

let checked = 0;
for (const file of targets) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  checked += 1;
}
console.log(`Syntax OK (${checked} files).`);
