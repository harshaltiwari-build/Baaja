// The app's shell: what a device saves so it always opens, and what gets installed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PORT = 4911;
const at = (path) => fetch(`http://localhost:${PORT}${path}`);
let server;
before(async () => {
  server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ready) => server.stdout.once('data', ready));
});
after(() => server.kill());

test('every script is in the copy a device keeps, and every file of it carries its version', async () => {
  const worker = await (await at('/sw.js')).text();
  const version = worker.match(/const VERSION = '([0-9a-f]{12})'/)?.[1];
  assert.ok(version, 'the server fills in the version');
  const shell = Function(`${worker.match(/const SHELL = \[[\s\S]*?\];/)[0]} return SHELL;`)();
  const scripts = (await readdir(new URL('../public/', import.meta.url))).filter((f) => f.endsWith('.js') && f !== 'sw.js').map((f) => `/${f}`);
  assert.deepEqual(scripts.filter((s) => !shell.includes(s)), []);
  for (const path of shell) {
    const response = await at(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('x-baaja'), version, path);
  }
});

test('every icon theme installs as Baaja with its own icons', async () => {
  for (const [path, folder] of [['/manifest.webmanifest', '/icons/'], ...['ink', 'light', 'sunset', 'ocean'].map((i) => [`/manifest-${i}.webmanifest`, `/icons/${i}/`])]) {
    const response = await at(path);
    assert.match(response.headers.get('content-type'), /manifest/);
    const manifest = await response.json();
    assert.equal(manifest.name, 'Baaja');
    assert.equal(manifest.id, '/');
    assert.equal(manifest.icons.length, 3);
    for (const { src, sizes } of [...manifest.icons, ...manifest.screenshots]) {
      if (src.startsWith('/icons/')) assert.equal(src.slice(0, src.lastIndexOf('/') + 1), folder);
      const png = Buffer.from(await (await at(src)).arrayBuffer());
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
    }
  }
  assert.equal((await at('/manifest-other.webmanifest')).status, 404);
});

test('nothing outside the public folder is served', async () => {
  for (const path of ['/..%2fserver.mjs', '/%2e%2e/auth.mjs', '/..%5cserver.mjs']) assert.equal((await at(path)).status, 404, path);
  // No such page: the app itself answers and says so.
  for (const path of ['/.env', '/..%2f..%2f.git']) if ((await at(path)).ok) assert.match(await (await at(path)).text(), /<title>Baaja web player/, path);
});

test('pages carry the safety headers', async () => {
  const { headers } = await at('/');
  for (const name of ['content-security-policy', 'strict-transport-security', 'cross-origin-opener-policy', 'x-content-type-options', 'referrer-policy']) assert.ok(headers.get(name), name);
  assert.match(headers.get('permissions-policy'), /picture-in-picture=\(\)/); // no floating video when music starts
});
