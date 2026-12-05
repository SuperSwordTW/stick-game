// Dataset tool for the weapon CNN. The trainer generates fresh samples every
// epoch with the same code (src/game/ai/dataset.js); this script lets you look
// at them, check the blueprints, or save a fixed dataset to disk.
//
//   npm run dataset                               check blueprints + write previews
//   node scripts/make-dataset.mjs --per-class 500 --out data/weapons
//        -> data/weapons.bin  (uint8, one 32x32 image per sample, 0 or 255)
//           data/weapons.json (classes, labels, image size, settings)
//   options: --strength 1  --seed 7  --preview-samples 12  --no-preview
//
// Previews (scripts/dataset-preview/):
//   blueprints.png  one row per weapon, every blueprint variant, each branch in
//                   its own shade, drawn on the 16x16 board; the weapon points right
//   samples.png     one row per weapon: the 32x32 images the CNN actually sees
//   branches.png    the 25 branch masks (as the AI sees them) with their ids in row order
//   images.png      one row per hand-drawn reference image (scripts/data/image-samples.json):
//                   the image fitted to its class's blueprint size, then 32x32 augmented samples
//   (--no-images leaves the hand-drawn images out of the previews and the export)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { WEAPON_IDS } from '../src/game/data/weapons.js';
import { BRANCH_IDS } from '../src/game/data/branches.js';
import { TEMPLATES, makeRng } from '../src/game/data/templates.js';
import { rasterize, arrangementBounds, IMG, BOARD_UNITS } from '../src/game/ai/geometry.js';
import { makeSample, makeSet, decodeImageSamples, makeImageSample, rasterizeImage, blueprintLength } from '../src/game/ai/dataset.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
}, []));
const here = dirname(fileURLToPath(import.meta.url));
const STRENGTH = +(args.strength || 1);
const rng = makeRng(+(args.seed || 7));
const IMAGES_FILE = resolve(here, 'data/image-samples.json');
const images = !args['no-images'] && existsSync(IMAGES_FILE) ? decodeImageSamples(JSON.parse(readFileSync(IMAGES_FILE, 'utf8')), WEAPON_IDS) : [];
const IMAGE_SHARE = +(args['image-share'] ?? 0.3);

// ----------------------------------------------------------- PNG out
const CRC = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
});
const crc32 = (buf) => {
    let c = -1;
    for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
};
function chunk (type, data)
{
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
}
// gray: Uint8Array(w*h)
function writeGrayPNG (file, gray, w, h)
{
    const raw = Buffer.alloc((w + 1) * h);
    for (let y = 0; y < h; y++) Buffer.from(gray.buffer, gray.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 0;
    writeFileSync(file, Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
    ]));
}

class Sheet
{
    constructor (cols, rows, cell, pad = 4)
    {
        Object.assign(this, { cols, rows, cell, pad });
        this.w = cols * (cell + pad) + pad;
        this.h = rows * (cell + pad) + pad;
        this.px = new Uint8Array(this.w * this.h).fill(40);
    }

    // img: Float32Array(size*size) with values 0..1 (or shade levels), scaled up to the cell
    put (col, row, img, size, bg = 0, levels = null)
    {
        const ox = this.pad + col * (this.cell + this.pad), oy = this.pad + row * (this.cell + this.pad);
        const k = this.cell / size;
        for (let y = 0; y < this.cell; y++)
        {
            for (let x = 0; x < this.cell; x++)
            {
                const v = img[Math.floor(y / k) * size + Math.floor(x / k)];
                this.px[(oy + y) * this.w + ox + x] = v ? (levels ? levels[v] : 255) : bg;
            }
        }
    }

    save (file) { writeGrayPNG(file, this.px, this.w, this.h); }
}

// ---------------------------------------------------- blueprint check
const SHADES = [0, 250, 190, 140, 215, 165, 120];
let problems = 0;
console.log('Blueprint sizes (board is 16 x 16 units):');
for (const id of WEAPON_IDS)
{
    if (!TEMPLATES[id]) { console.log(`  ${id}: NO TEMPLATE`); problems++; continue; }
    const sizes = TEMPLATES[id].map((tpl) => {
        const unknown = tpl.filter(p => !BRANCH_IDS.includes(p.id)).map(p => p.id);
        if (unknown.length) { problems++; return `unknown branch ${unknown.join(',')}`; }
        const b = arrangementBounds(tpl);
        const w = b[2] - b[0], h = b[3] - b[1];
        const bad = w > BOARD_UNITS || h > BOARD_UNITS;
        if (bad) problems++;
        return `${w.toFixed(1)}x${h.toFixed(1)}${bad ? ' TOO BIG' : ''}`;
    });
    console.log(`  ${id.padEnd(13)} ${sizes.join('   ')}`);
}
if (problems) console.log(`!! ${problems} blueprint problem(s) above`);

// ----------------------------------------------------------- previews
if (!args['no-preview'])
{
    const dir = resolve(here, 'dataset-preview');
    mkdirSync(dir, { recursive: true });

    // blueprints: each piece in its own shade, board-sized frame (16 units)
    const BP = 128, ppu = BP / BOARD_UNITS;
    const maxVar = Math.max(...WEAPON_IDS.map(id => TEMPLATES[id]?.length || 0));
    const bp = new Sheet(maxVar, WEAPON_IDS.length, BP);
    WEAPON_IDS.forEach((id, row) => (TEMPLATES[id] || []).forEach((tpl, col) => {
        const b = arrangementBounds(tpl);
        const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        const img = new Float32Array(BP * BP);
        tpl.forEach((p, i) => {
            const one = rasterize([p], null, BP, ppu, c);
            for (let k = 0; k < one.length; k++) if (one[k]) img[k] = 1 + (i % (SHADES.length - 1));
        });
        bp.put(col, row, img, BP, 70, SHADES);
    }));
    bp.save(resolve(dir, 'blueprints.png'));

    // samples exactly as the CNN sees them
    const N = +(args['preview-samples'] || 12);
    const sm = new Sheet(N, WEAPON_IDS.length, IMG * 3);
    WEAPON_IDS.forEach((id, row) => {
        for (let i = 0; i < N; i++) sm.put(i, row, makeSample(id, row, rng, STRENGTH).x, IMG);
    });
    sm.save(resolve(dir, 'samples.png'));

    // branch masks
    const br = new Sheet(5, 5, 96);
    BRANCH_IDS.forEach((id, i) => br.put(i % 5, Math.floor(i / 5), rasterize([{ id, x: 0, y: 0, rot: 0 }], null, 96, 12, [0, 0]), 96, 70));
    br.save(resolve(dir, 'branches.png'));

    // hand-drawn images: fitted (16 x 16 board units, like the blueprints), then CNN samples
    if (images.length)
    {
        const im = new Sheet(1 + N, images.length, IMG * 3);
        images.forEach((img, row) => {
            im.put(0, row, rasterizeImage(img, { rot: 0, mirror: false, scale: blueprintLength(img.weapon) / img.len, shear: 0 }, BP, ppu), BP, 70);
            for (let i = 0; i < N; i++) im.put(1 + i, row, makeImageSample(img, rng, STRENGTH).x, IMG);
        });
        im.save(resolve(dir, 'images.png'));
        console.log(`\nHand-drawn images: ${images.length} (fitted to the blueprint length of their class)`);
    }

    console.log(`\nwrote previews to scripts/dataset-preview/ (rows: ${WEAPON_IDS.join(', ')})`);
}

// --------------------------------------------------------- export set
if (args.out)
{
    const per = +(args['per-class'] || 500);
    const set = makeSet(WEAPON_IDS, per, rng, STRENGTH, images, IMAGE_SHARE);
    const base = resolve(process.cwd(), String(args.out));
    mkdirSync(dirname(base), { recursive: true });
    const bin = new Uint8Array(set.length * IMG * IMG);
    set.forEach((s, i) => { for (let k = 0; k < IMG * IMG; k++) bin[i * IMG * IMG + k] = s.x[k] ? 255 : 0; });
    writeFileSync(base + '.bin', bin);
    writeFileSync(base + '.json', JSON.stringify({
        classes: WEAPON_IDS, img: IMG, count: set.length, perClass: per, strength: STRENGTH,
        imageShare: images.length ? IMAGE_SHARE : 0, images: images.length,
        imageShare: images.length ? IMAGE_SHARE : 0, images: images.length,
        format: 'uint8, count x img x img, row-major, 0 or 255', labels: set.map(s => s.label)
    }));
    console.log(`wrote ${set.length} samples -> ${base}.bin / .json`);
}
