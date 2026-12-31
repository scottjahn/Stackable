/** What a phone needs before it installs the game. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filesIn } from '../pwa/offlineCopy';

const folder = join(import.meta.dirname, '../public');
const manifest = JSON.parse(readFileSync(join(folder, 'manifest.webmanifest'), 'utf8'));

function sizeOf(path: string): string {
  const file = readFileSync(join(folder, path));
  if (path.endsWith('.png')) return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
  // A JPEG is a row of blocks; the one that starts the picture holds its size.
  let at = 2;
  while (![0xc0, 0xc1, 0xc2].includes(file[at + 1]!)) at += 2 + file.readUInt16BE(at + 2);
  return `${file.readUInt16BE(at + 7)}x${file.readUInt16BE(at + 5)}`;
}

describe('the installed game', () => {
  it('is an app of its own beside other games on the same address', () => {
    // An id counts from the root of the address, not from the game's folder: "./" is the same app for every game on
    // github.io, and a phone that has one of them does not offer the others. Without an id, start_url is used.
    expect(manifest.id).toBeUndefined();
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
  });

  it('has every picture in the size it promises', () => {
    const pictures = [...manifest.icons, ...manifest.screenshots, ...manifest.shortcuts.flatMap((one: { icons: unknown[] }) => one.icons)];
    for (const { src, sizes } of pictures) expect(`${src} ${sizeOf(src)}`).toBe(`${src} ${sizes}`);
    for (const purpose of ['any', 'maskable'])
      for (const sizes of ['192x192', '512x512']) expect(manifest.icons).toContainEqual(expect.objectContaining({ purpose, sizes }));
  });

  it('has shortcuts to screens that exist', () => {
    const app = readFileSync(join(folder, '../src/ui/App.tsx'), 'utf8');
    for (const { url } of manifest.shortcuts) expect(app).toContain(`case '${url.replace('./#', '')}':`);
  });

  it('keeps the icons on the device, but not the pictures for installing', () => {
    const kept = filesIn(folder).map((file) => file.url);
    expect(kept).toContain('icon-192.png');
    expect(kept).toContain('manifest.webmanifest');
    expect(existsSync(join(folder, 'screenshots'))).toBe(true);
    expect(kept.filter((url) => url.startsWith('screenshots'))).toEqual([]);
  });
});
