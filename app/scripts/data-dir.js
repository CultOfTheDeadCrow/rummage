// Chooses the directory that is served at /data/v1/ (CONTEXT D-01, D-02).
//
//   RUMMAGE_DATA_DIR  an explicit directory; wins over everything else
//   RUMMAGE_DATA      fixture | real | spike (default: real)
//     fixture  the committed golden fixture, for Jest, Playwright and CI
//     real     the full pipeline build in out/v1 (gitignored)
//     spike    the committed spike data under deploy/spike/data/v1
//
// Shared by the Metro middleware, the test server and the generator scripts.
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const DATA_CHOICES = {
  fixture: path.join(REPO_ROOT, 'server', 'pipeline', 'tests', 'fixtures', 'expected'),
  real: path.join(REPO_ROOT, 'out', 'v1'),
  spike: path.join(REPO_ROOT, 'deploy', 'spike', 'data', 'v1'),
};

function dataDir() {
  const explicit = process.env.RUMMAGE_DATA_DIR;
  let dir;
  let choice = 'explicit';
  if (explicit) {
    dir = path.resolve(explicit);
  } else {
    choice = process.env.RUMMAGE_DATA || 'real';
    if (!Object.prototype.hasOwnProperty.call(DATA_CHOICES, choice)) {
      throw new Error(`RUMMAGE_DATA must be one of fixture, real, spike (got "${choice}")`);
    }
    dir = DATA_CHOICES[choice];
  }
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    let message = `The data directory ${dir} does not exist.`;
    if (choice === 'real') {
      message += ' Build it with the pipeline: see server/pipeline/README.md';
    }
    throw new Error(message);
  }
  return dir;
}

module.exports = { dataDir, DATA_CHOICES };
