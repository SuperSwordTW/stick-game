// Regenerates ART_GUIDE.md from the asset manifest: node scripts/make-art-guide.mjs
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../src/game/assets.js';

const here = dirname(fileURLToPath(import.meta.url));
const rows = ASSETS.map(a => {
    const size = a.type === 'sheet' ? `${a.w * a.frames}×${a.h} (${a.frames} frames of ${a.w}×${a.h})` : `${a.w}×${a.h}`;
    return `| public/assets/${a.file} | ${size} | ${a.key ? 'magenta keyed' : 'opaque'} |`;
});

const md = `# Art guide (for the art team)

Every image in the game is a **placeholder JPG**. Replace any file with final art
of the **same file name and pixel size** and the game picks it up, with no code changes.

## Rules

* **Transparency:** JPG has no alpha. Paint the background of sprites in pure
  magenta **#FF00FF**; the game keys it out when loading (with a soft edge, so slight
  JPG fringes are fine). Files marked *opaque* below (screens, tiles) are drawn as they are.
* **Want real alpha?** Save a PNG instead and change the extension for that entry in
  \`src/game/assets.js\`. Keying is skipped automatically for PNGs.
* **Spritesheets** are a single horizontal strip with frame 1 on the left. Frame counts
  follow the design doc (e.g. Termite Move = 4, Beaver Run = 6, Queen Ant Lay eggs = 6).
* **Facing:** Zhizhi faces **right**; the game mirrors the sprite. Monsters
  (\`monsters/<monster>/*.png\`) are top-down and face **down** the screen; the game rotates
  them towards where they are going. Each action is one horizontal strip of square frames
  (64, 96 or 128 px); the frame count is the strip width ÷ height.
* **Branches** (\`branches/樹枝_<shape>_NN.png\`, 128×128, transparent PNG) are final art,
  drawn at **16 px per board unit** with the branch centred. The image *is* the geometry: the
  crafting board and the AI recogniser use its alpha channel. After changing one, run
  \`npm run masks\` (or \`npm run dataset\` to also preview the training data), then retrain.
* **Weapons** (\`weapons/*.jpg\`, 128×128) point **right** with the handle on the left. They are
  used for icons, the held weapon and pedestal turrets.
* \`npm run placeholders\` recreates any missing placeholder. It never overwrites existing
  files unless you run the Python script with \`--force\`.

## File list (${ASSETS.length} files)

| File | Size | Background |
|---|---|---|
${rows.join('\n')}
`;
writeFileSync(resolve(here, '../ART_GUIDE.md'), md);
console.log('wrote ART_GUIDE.md');
