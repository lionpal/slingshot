import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('installs @arcady/sdk directly and pins its integrity', () => {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const sdk = lock.packages['node_modules/@arcady/sdk'];
  assert.ok(sdk);
  assert.equal(lock.packages['node_modules/arcady-sdk'], undefined);
  assert.match(sdk.integrity, /^sha512-/);
  assert.equal(lock.packages[''].dependencies['@arcady/sdk'], sdk.resolved);
  assert.equal(sdk.resolved, `https://arcady.app/world-guide/arcady-sdk-${sdk.version}.tgz`);
  for (const [path, pkg] of Object.entries(lock.packages)) {
    assert.doesNotMatch(path, /(^|\/)node_modules\/arcady$/);
    assert.notEqual(pkg.name, 'arcady');
  }
});
