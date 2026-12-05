// Turns the hand-drawn reference weapons in scripts/dataset-preview/new_datasets/
// (listed in its labels.csv) into silhouettes the CNN trainer can use.
//
//   npm run images      (also run automatically by `npm run dataset` / `npm run train`)
//   node scripts/build-image-samples.mjs --dir <folder with labels.csv> --out <file.json>
//
// For every labelled image:
//   * the label is mapped onto a game weapon class (LABEL_TO_WEAPON below;
//     labels mapped to null are skipped);
//   * every non-white pixel is foreground (wood, stones and string alike);
//   * the silhouette is cropped and stored as a bit mask. The trainer scales each
//     image so its size (widest extent, shapeSize() in dataset.js) matches the
//     class's blueprints, since the drawings use a larger scale than the board
//     (about 31 px per board unit).
// The trainer augments these (any angle, mirror, size, shear) and rasterises them
// exactly like a player's build: see imageSample() in src/game/ai/dataset.js.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG } from './build-branch-masks.mjs';
import { WEAPON_IDS } from '../src/game/data/weapons.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
}, []));
const here = dirname(fileURLToPath(import.meta.url));
const DIR = resolve(process.cwd(), String(args.dir || resolve(here, 'dataset-preview/new_datasets')));
const OUT = resolve(process.cwd(), String(args.out || resolve(here, 'data/image-samples.json')));

const WHITE = 240;   // a pixel is background if all of R, G, B are >= this
const DOWN = 4;      // source px per mask px (any foreground pixel in the block = solid)

// labels.csv label_en -> game weapon id (null = no matching weapon: skipped)
const LABEL_TO_WEAPON = {
    sword: 'sword',
    two_handed_sword: 'sword',
    greatsword: 'greatsword',
    axe: 'axe',
    hammer: 'hammer',
    flail: 'meteor_hammer',
    nunchaku: 'nunchucks',
    spear: 'spear',
    trident: 'trident',
    bow: 'bow',
    slingshot: 'slingshot',
    pistol: 'pistol',
    shotgun: 'shotgun',
    sniper_rifle: 'sniper_rifle',
    smg: 'smg',
    rifle: 'rifle',
    staff: 'staff',
    shield: 'shield',
    club: null
};

// ------------------------------------------------------------- csv
function readCSV (file)
{
    const text = readFileSync(file, 'utf8').replace(/^﻿/, '');
    const [head, ...lines] = text.split(/\r?\n/).filter(l => l.trim());
    const cols = head.split(',');
    // the last column (parts) may itself contain commas: keep the rest of the line
    return lines.map((line) => {
        const cells = line.split(',');
        const row = {};
        cols.forEach((c, i) => { row[c] = i === cols.length - 1 ? cells.slice(i).join(',') : cells[i]; });
        return row;
    });
}

// ---------------------------------------------------------- image
function foreground (png)
{
    const { w, h, px, ch, type, palette, alpha } = png;
    const fg = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++)
    {
        if (alpha[i] < 128) continue;
        let r, g, b;
        if (type === 3) { const k = px[i] * 3; r = palette[k]; g = palette[k + 1]; b = palette[k + 2]; }
        else if (ch <= 2) r = g = b = px[i * ch];
        else { r = px[i * ch]; g = px[i * ch + 1]; b = px[i * ch + 2]; }
        if (r < WHITE || g < WHITE || b < WHITE) fg[i] = 1;
    }
    return fg;
}

function convert (png)
{
    const fg = foreground(png);
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = 0; y < png.h; y++)
    {
        for (let x = 0; x < png.w; x++)
        {
            if (!fg[y * png.w + x]) continue;
            if (x < x0) x0 = x; if (x > x1) x1 = x;
            if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
    }
    if (x1 < 0) throw new Error('image is blank');
    const w = Math.ceil((x1 - x0 + 1) / DOWN), h = Math.ceil((y1 - y0 + 1) / DOWN);
    const bits = new Uint8Array(Math.ceil(w * h / 8));
    let n = 0;
    for (let my = 0; my < h; my++)
    {
        for (let mx = 0; mx < w; mx++)
        {
            let solid = false;
            for (let dy = 0; dy < DOWN && !solid; dy++)
            {
                const y = y0 + my * DOWN + dy;
                if (y > y1) break;
                for (let dx = 0; dx < DOWN && !solid; dx++)
                {
                    const x = x0 + mx * DOWN + dx;
                    if (x <= x1 && fg[y * png.w + x]) solid = true;
                }
            }
            if (!solid) continue;
            const i = my * w + mx;
            bits[i >> 3] |= 1 << (i & 7);
            n++;
        }
    }
    return { w, h, bits: Buffer.from(bits).toString('base64'), area: n };
}

// ------------------------------------------------------------ main
const rows = readCSV(resolve(DIR, 'labels.csv'));
const samples = [];
const skipped = [];
for (const row of rows)
{
    const label = row.label_en?.trim();
    if (!(label in LABEL_TO_WEAPON)) throw new Error(`labels.csv: unknown label "${label}" (${row.filename}); add it to LABEL_TO_WEAPON`);
    const weapon = LABEL_TO_WEAPON[label];
    if (!weapon) { skipped.push(`${row.filename} (${label}: no matching weapon)`); continue; }
    if (!WEAPON_IDS.includes(weapon)) throw new Error(`LABEL_TO_WEAPON maps ${label} to unknown weapon ${weapon}`);
    const png = decodePNG(readFileSync(resolve(DIR, row.filename)));
    const m = convert(png);
    samples.push({ file: row.filename, label, weapon, variant: row.variant, parts: row.parts, ...m });
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({
    source: 'scripts/dataset-preview/new_datasets/labels.csv',
    note: 'AUTO-GENERATED by scripts/build-image-samples.mjs. bits: w x h silhouette, row-major, 1 bit per pixel (LSB first), base64.',
    downsample: DOWN,
    samples
}));

const per = {};
for (const s of samples) per[s.weapon] = (per[s.weapon] || 0) + 1;
console.log(`wrote ${samples.length} image samples -> ${OUT}`);
console.log('  per class: ' + WEAPON_IDS.map(id => `${id} ${per[id] || 0}`).join(', '));
if (skipped.length) console.log('  skipped: ' + skipped.join('; '));
