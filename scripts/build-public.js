import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'public');
if (output !== join(root, 'public')) throw new Error('Unexpected build directory');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'forest-scene.js', 'forest-theme.css', 'manifest.webmanifest', 'sw.js', 'visitor-counter.js', 'icons', 'admin']) {
  await cp(join(root, file), join(output, file), { recursive: true });
}
console.log('Built public assets from the explicit allowlist; no server files or credentials included.');
