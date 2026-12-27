import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

// Pin the exact example media at build time. The player only sees files in the ZIP.
const media = JSON.parse(await readFile(new URL('./media.json', import.meta.url), 'utf8'));
const origin = 'https://slingshot.arcady.dev/worlds/slingshot/1.0.0/';
const local = process.env.SLINGSHOT_MEDIA;
const includeMusic = process.argv.includes('--soundtrack');
const folder = includeMusic ? 'dist/soundtrack' : 'dist/game';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function stage([path, hash]) {
  const dest = join(folder, path);
  if (digest(await readFile(dest).catch(() => '')) === hash) return;
  let data;
  if (local) {
    data = await readFile(join(local, path));
  } else {
    const response = await fetch(new URL(path, origin), {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error('Could not fetch ' + path + ' (' + response.status + ')');
    data = new Uint8Array(await response.arrayBuffer());
  }
  if (digest(data) !== hash) throw Error('Unexpected media content: ' + path);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, data);
}

const queue = Object.entries(media).values();
async function worker() {
  for (const entry of queue) await stage(entry);
}
await Promise.all(Array.from({ length: 4 }, worker));

const soundtrack = process.env.SLINGSHOT_SOUNDTRACK;
if (includeMusic) {
  if (!soundtrack) throw Error('Set SLINGSHOT_SOUNDTRACK to your local soundtrack folder.');
  for (const track of ['music-ride', 'music-dive', 'music-horizon']) {
    const file = track + '.mp3';
    await copyFile(join(soundtrack, file), join(folder, 'sounds', 'slingshot', file));
  }
}
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outfile: join(folder, 'world.js'),
  define: { __SOUNDTRACK__: String(Boolean(soundtrack)) },
});
