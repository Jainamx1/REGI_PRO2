import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as esbuild from 'esbuild-wasm';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const assetsDir = path.join(distDir, 'assets');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(assetsDir, { recursive: true });

// 1. Build Tailwind CSS (pure JS Tailwind v3 CLI)
const tailwindCli = path.join(rootDir, 'node_modules', 'tailwindcss', 'lib', 'cli.js');
execFileSync(
  process.execPath,
  [
    tailwindCli,
    '-i',
    path.join(rootDir, 'src', 'index.css'),
    '-o',
    path.join(assetsDir, 'tailwind.css'),
    '--minify',
  ],
  { stdio: 'inherit' }
);

// 2. Bundle React + TypeScript + Fontsource CSS/WOFF2 using esbuild-wasm (no native binaries)
await esbuild.build({
  entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  outdir: assetsDir,
  entryNames: 'app',
  assetNames: 'fonts/[name]-[hash]',
  alias: {
    '@shared': path.join(rootDir, 'shared'),
    '@': path.join(rootDir, 'src'),
  },
  loader: {
    '.woff2': 'file',
    '.woff': 'file',
    '.ttf': 'file',
    '.svg': 'file',
    '.png': 'file',
  },
});

// 3. Combine Tailwind CSS + esbuild-extracted font CSS cleanly
const tailwindCss = fs.readFileSync(path.join(assetsDir, 'tailwind.css'), 'utf8');
const bundleCssPath = path.join(assetsDir, 'app.css');
const bundleCss = fs.existsSync(bundleCssPath) ? fs.readFileSync(bundleCssPath, 'utf8') : '';
fs.writeFileSync(path.join(assetsDir, 'styles.css'), `${bundleCss}\n${tailwindCss}`, 'utf8');
fs.rmSync(path.join(assetsDir, 'tailwind.css'), { force: true });
fs.rmSync(bundleCssPath, { force: true });

// 4. Write hardened dist/index.html
const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self';"
    />
    <title>PropertyDesk — Demo</title>
    <link rel="stylesheet" href="./assets/styles.css" />
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased">
    <div id="root"></div>
    <script type="module" src="./assets/app.js"></script>
  </body>
</html>
`;

fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
console.log('Built frontend bundle into dist/ using pure-JS/WASM tools.');
