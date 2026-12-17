import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPropertyDeskServer } = require('../dist-server/server/index.js');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PROPERTYDESK_PORT || 43110);
const URL_TO_OPEN = `http://${HOST}:${PORT}`;

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findEdgePath() {
  return EDGE_CANDIDATES.find((candidate) => fs.existsSync(candidate)) ?? null;
}

const server = createPropertyDeskServer();
server.listen(PORT, HOST, () => {
  console.log(`PropertyDesk local workspace running at ${URL_TO_OPEN}`);

  if (process.argv.includes('--no-browser')) {
    return;
  }

  const edgePath = findEdgePath();
  if (edgePath) {
    const child = spawn(edgePath, [`--app=${URL_TO_OPEN}`], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    console.log('Opened PropertyDesk in a standalone Microsoft Edge app window.');
  } else {
    console.log(`Open ${URL_TO_OPEN} in Microsoft Edge or Chrome to view PropertyDesk.`);
  }
});
