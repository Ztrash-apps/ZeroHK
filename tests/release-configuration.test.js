const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('el instalador publica actualizaciones en Ztrash-apps/ZeroHK', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.build.appId, 'com.ztrash.zerohk');
  assert.equal(pkg.build.win.target[0].target, 'nsis');
  assert.deepEqual(pkg.build.publish[0], { provider: 'github', owner: 'Ztrash-apps', repo: 'ZeroHK', releaseType: 'release' });
  assert.ok(pkg.build.asarUnpack.includes('ahk-control.ahk'));
  assert.match(pkg.scripts.release, /--publish always/);
});

test('GitHub Actions publica únicamente al crear etiquetas de versión', () => {
  const workflow = fs.readFileSync('.github/workflows/release.yml', 'utf8');
  assert.match(workflow, /tags:\s*\r?\n\s*- "v\*"/);
  assert.match(workflow, /permissions:\s*\r?\n\s*contents: write/);
  assert.match(workflow, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /dist\/latest\.yml/);
  assert.doesNotMatch(workflow, /npm run release/);
});
