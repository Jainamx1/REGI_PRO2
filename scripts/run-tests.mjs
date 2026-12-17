import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const testsRoot = path.join(process.cwd(), 'dist-tests', 'tests');

function collectTestFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTestFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.test.js')) {
      results.push(full);
    }
  }
  return results;
}

const files = collectTestFiles(testsRoot);
if (files.length === 0) {
  console.error('No compiled test files found.');
  process.exit(1);
}

execFileSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
