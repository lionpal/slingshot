import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ZipWriter, BlobWriter, TextReader } from '@zip.js/zip.js';
import { prepareUpload, readHeader, readTable } from '@arcady/sdk/archive';

test('a version carries its models beside the code at the expected byte offsets', async () => {
  const zip = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  await zip.add('world.js', new TextReader('start()'));
  await zip.add('models/ship.glb', new TextReader('ship'));
  const packed = await prepareUpload(await zip.close());
  const { index, code } = readHeader(await packed.slice(0, 16).arrayBuffer());
  const codeStart = 16 + index;
  const files = readTable(await packed.slice(16, codeStart).arrayBuffer(), codeStart + code, packed.size);
  assert.equal(await packed.slice(codeStart, codeStart + code).text(), 'start()');
  const ship = files.get('models/ship.glb');
  assert.equal(await packed.slice(ship.start, ship.start + ship.size).text(), 'ship');
});

test('media inventory contains the launch models and excludes local soundtracks', () => {
  const media = JSON.parse(readFileSync(new URL('../media.json', import.meta.url), 'utf8'));
  for (const name of ['hauler', 'dart', 'moon-chunk', 'fighter'])
    assert.ok(media['models/slingshot/' + name + '.glb']);
  for (const [file, digest] of Object.entries(media)) {
    assert.match(file, /^(models|sounds)\/slingshot\/(voice\/)?[a-zA-Z0-9_-]+\.(glb|mp3)$/);
    assert.doesNotMatch(file, /\/music-/);
    assert.match(digest, /^[0-9a-f]{64}$/);
  }
});
