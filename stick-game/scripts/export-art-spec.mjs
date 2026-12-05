// Writes scripts/art-spec.json (asset manifest + weapon silhouettes) for the
// Python placeholder generator. Run via `npm run placeholders`.
// Branch images are final hand-drawn art, so they are not generated.
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../src/game/assets.js';
import { TEMPLATES } from '../src/game/data/templates.js';
import { rasterize, arrangementBounds } from '../src/game/ai/geometry.js';

const here = dirname(fileURLToPath(import.meta.url));

// Weapon silhouette: blueprint variant 0 rasterised to fit a 120x120 square,
// as rows of '0'/'1' (the generator centres it on the 128x128 icon).
const SIZE = 120;
const weapons = {};
for (const [id, variants] of Object.entries(TEMPLATES))
{
    const b = arrangementBounds(variants[0]);
    const ppu = SIZE / Math.max(b[2] - b[0], b[3] - b[1]);
    const img = rasterize(variants[0], null, SIZE, ppu);
    const rows = [];
    for (let y = 0; y < SIZE; y++) rows.push(Array.from(img.subarray(y * SIZE, (y + 1) * SIZE), v => (v ? 1 : 0)).join(''));
    weapons[id] = rows;
}

writeFileSync(resolve(here, 'art-spec.json'), JSON.stringify({ assets: ASSETS, weapons }, null, 1));
console.log('wrote art-spec.json with', ASSETS.length, 'assets');
