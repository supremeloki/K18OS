#!/usr/bin/env node
'use strict';

/*
 * Cross-platform entry point for the release build.
 *
 * vercel-build.sh stays the single source of truth for what a release contains
 * and which gates it must pass; Vercel runs it with bash. On a developer
 * machine, `npm run build` used to fail on Windows because `bash` resolves to
 * the WSL launcher, which refuses to run when no distribution is installed.
 *
 * This wrapper finds a real GNU bash (Git for Windows is the usual one),
 * refuses the WSL stub, and runs the same script from the repository root. No
 * build step is duplicated, so the local artifact and the deployed artifact
 * stay byte-for-byte the same code path.
 *
 * Usage: npm run build   (or: node tools/build.cjs)
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'vercel-build.sh');

// The WSL launcher lives in System32 and is named bash.exe too. It looks like a
// usable shell until it is run, so it is excluded by path before any check.
const WSL_STUBS = new Set([
  path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'bash.exe').toLowerCase(),
  path.join(process.env.SystemRoot || 'C:/Windows', 'Sysnative', 'bash.exe').toLowerCase()
]);

function candidates() {
  if (process.platform !== 'win32') return ['bash'];
  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')
  ].filter(Boolean);
  const found = roots.map(root => path.join(root, 'Git', 'bin', 'bash.exe'));
  if (process.env.GIT_BASH) found.unshift(process.env.GIT_BASH);
  return found.filter(candidate => fs.existsSync(candidate) && !WSL_STUBS.has(candidate.toLowerCase()));
}

function usable(candidate) {
  const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
  return probe.status === 0 && /GNU bash/i.test(probe.stdout || '');
}

function main() {
  if (!fs.existsSync(SCRIPT)) {
    console.error('build: vercel-build.sh is missing at ' + SCRIPT);
    process.exitCode = 1;
    return;
  }
  const shell = candidates().find(usable);
  if (!shell) {
    console.error(
      process.platform === 'win32'
        ? 'build: no GNU bash found. Install Git for Windows (it ships bash.exe) or set GIT_BASH to its path.'
        : 'build: no bash found on PATH.'
    );
    process.exitCode = 1;
    return;
  }
  console.log('build: running vercel-build.sh with ' + shell);
  const run = spawnSync(shell, [SCRIPT], { cwd: ROOT, stdio: 'inherit' });
  if (run.error) {
    console.error('build: ' + run.error.message);
    process.exitCode = 1;
    return;
  }
  process.exitCode = run.status ?? 1;
}

main();
