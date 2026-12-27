import { readFile } from 'node:fs/promises';

const [world, version, file] = process.argv.slice(2);
if (
  !/^[a-z0-9][a-z0-9-]{1,47}$/.test(world ?? '') ||
  !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/.test(version ?? '') ||
  !file ||
  !process.env.ARCADY_TOKEN
) {
  throw Error('Set ARCADY_TOKEN and run node deploy.mjs my-world 1.0.0 dist/world.js');
}
const body = await readFile(file);
if (!body.length || body.length > 1_000_000_000) throw Error('Choose a nonempty module up to 1 GB.');
async function post(route, data) {
  const res = await fetch('https://arcady.app/api/dev/' + route + '/' + world + '/' + version, {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + process.env.ARCADY_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok)
    throw Error((await res.json().catch(() => null))?.error || 'Arcady request failed ' + res.status);
  return res.json();
}
const grant = await post('versions', { bytes: body.length });
const target = new URL(grant.url);
if (target.protocol !== 'https:' || !target.hostname.endsWith('.r2.cloudflarestorage.com'))
  throw Error('Unexpected upload destination.');
const upload = await fetch(target, { method: 'PUT', body, redirect: 'error', headers: grant.headers });
if (!upload.ok) throw Error('Storage returned ' + upload.status);
await post('complete', { id: grant.id });
console.log('Saved ' + world + ' ' + version + ' to your private Arcade.');
