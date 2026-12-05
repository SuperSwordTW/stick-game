// Trains the weapon-recognition CNN on procedurally generated branch
// arrangements and writes public/models/weapon-cnn.json. The samples come from
// src/game/ai/dataset.js (blueprints + augmentation, rasterised from the branch
// images' masks), mixed with the hand-drawn reference images in
// scripts/data/image-samples.json (built by scripts/build-image-samples.mjs from
// scripts/dataset-preview/new_datasets/labels.csv). Preview everything first
// with `npm run dataset`.
//
//   npm run train                 (default settings)
//   node scripts/train-cnn.mjs --epochs 14 --per-class 700
//   --image-share 0.3   share of a class's samples drawn from its images (classes without images: 0)
//   --no-images         train on the blueprints only
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CNN } from '../src/game/ai/cnn.js';
import { rasterize, IMG } from '../src/game/ai/geometry.js';
import { WEAPON_IDS } from '../src/game/data/weapons.js';
import { TEMPLATES, makeRng, transformArrangement } from '../src/game/data/templates.js';
import { augment, makeSet as makeDataset, makeJunk, decodeImageSamples, makeImageSample } from '../src/game/ai/dataset.js';
import { similarityFrom } from '../src/game/ai/similarity.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
}, []));
const EPOCHS = +(args.epochs || 12);
const PER_CLASS = +(args['per-class'] || 600);
const BATCH = 32;
const LR = +(args.lr || 0.0025);
const IMAGE_SHARE = +(args['image-share'] ?? 0.3);


const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '../public/models/weapon-cnn.json');
const rng = makeRng(20261205);
const CALIBRATE_ONLY = process.argv.includes('--calibrate-only');
const net = CALIBRATE_ONLY ? CNN.fromJSON(JSON.parse(readFileSync(OUT, 'utf8'))) : new CNN(WEAPON_IDS, IMG).init(rng);

for (const id of WEAPON_IDS) if (!TEMPLATES[id]) throw new Error('No template for ' + id);

const IMAGES_FILE = resolve(here, 'data/image-samples.json');
const images = !args['no-images'] && existsSync(IMAGES_FILE) ? decodeImageSamples(JSON.parse(readFileSync(IMAGES_FILE, 'utf8')), WEAPON_IDS) : [];
console.log(images.length
    ? `hand-drawn images: ${images.length} (${new Set(images.map(i => i.weapon)).size} classes), image share ${IMAGE_SHARE}`
    : 'hand-drawn images: none (blueprints only)');

const makeSet = (n, strength) => makeDataset(WEAPON_IDS, n, rng, strength, images, IMAGE_SHARE);

function evaluate (set)
{
    let ok = 0, loss = 0;
    for (const s of set)
    {
        const f = net.forward(s.x);
        let best = 0;
        for (let i = 1; i < f.p.length; i++) if (f.p[i] > f.p[best]) best = i;
        if (best === s.label) ok++;
        loss += -Math.log(Math.max(1e-9, f.p[s.label]));
    }
    return { acc: ok / set.length, loss: loss / set.length };
}

// validation: blueprint builds only (what players make), plus the images on their own
const val = makeDataset(WEAPON_IDS, 60, rng, 1);
const valImages = images.flatMap(img => Array.from({ length: 20 }, () => makeImageSample(img, rng, 1)));
let t = 0;
const start = Date.now();
for (let epoch = 1; epoch <= (CALIBRATE_ONLY ? 0 : EPOCHS); epoch++)
{
    // fresh augmentations every epoch; start gentle, finish at full strength
    const strength = Math.min(1.15, 0.6 + epoch / EPOCHS * 0.6);
    const train = makeSet(PER_CLASS, strength);
    const lr = LR * (epoch > EPOCHS * 0.7 ? 0.3 : 1);
    let loss = 0;
    for (let i = 0; i < train.length; i += BATCH)
    {
        const batch = train.slice(i, i + BATCH);
        for (const s of batch) loss += net.backward(net.forward(s.x), s.label);
        net.step(lr, batch.length, ++t);
    }
    const v = evaluate(val);
    const vi = valImages.length ? evaluate(valImages) : null;
    console.log(`epoch ${epoch}/${EPOCHS}  train-loss ${(loss / train.length).toFixed(3)}  val-acc ${(v.acc * 100).toFixed(1)}%  val-loss ${v.loss.toFixed(3)}` +
        (vi ? `  image-acc ${(vi.acc * 100).toFixed(1)}%` : '') + `  (${((Date.now() - start) / 1000).toFixed(0)}s)`);
}

// Prototypes: one embedding per blueprint variant per pose (8 rotations x
// mirror). Similarity is measured against the closest one, so a faithful build
// in any orientation scores close to 1.
// Branches rotate freely at the bench, so poses are stored every 360/ROTATIONS degrees.
const ROTATIONS = 24;
const prototypes = {};
WEAPON_IDS.forEach((id) => {
    prototypes[id] = [];
    for (const tpl of TEMPLATES[id])
    {
        for (let r = 0; r < ROTATIONS; r++)
        {
            for (const m of [false, true])
            {
                const f = net.forward(rasterize(transformArrangement(tpl, r * 360 / ROTATIONS, m)));
                prototypes[id].push(Array.from(f.e, v => Math.round(v * 1000) / 1000));
            }
        }
    }
});

// Per-class calibration: raw similarity differs between shapes (a long thin
// spear vs a solid shield), so map each class's raw score onto a common scale
// using its own "slightly sloppy" (hi) and "very sloppy" (lo) medians.
const median = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
const calib = {};
WEAPON_IDS.forEach((id) => {
    const hi = [], lo = [];
    for (const tpl of TEMPLATES[id])
    {
        for (let i = 0; i < 30; i++)
        {
            for (const [arr, st] of [[hi, 0.35], [lo, 1.3]])
            {
                const r = similarityFrom(net.forward(rasterize(augment(tpl, rng, st))), prototypes, WEAPON_IDS, WEAPON_IDS, null);
                arr.push(r.id === id ? r.similarity : 0);
            }
        }
    }
    calib[id] = [Math.round(median(lo) * 1000) / 1000, Math.round(median(hi) * 1000) / 1000];
});

const json = { ...net.toJSON(), prototypes, rotations: ROTATIONS, calib, trainedAt: new Date().toISOString(),
    trainedWith: { epochs: EPOCHS, perClass: PER_CLASS, images: images.length, imageShare: images.length ? IMAGE_SHARE : 0 } };

// Similarity statistics, useful for tuning the grade thresholds in weapons.js
const stat = (arr) => {
    arr.sort((a, b) => a - b);
    const q = (p) => arr[Math.floor(p * (arr.length - 1))].toFixed(3);
    return `p10 ${q(0.1)}  p50 ${q(0.5)}  p90 ${q(0.9)}`;
};
const sims = { clean: [], light: [], full: [], junk: [] };
const all = WEAPON_IDS;
WEAPON_IDS.forEach((id) => {
    for (const tpl of TEMPLATES[id])
    {
        sims.clean.push(similarityFrom(net.forward(rasterize(transformArrangement(tpl, rng() * 360, rng() < 0.5))), json.prototypes, all, all, json.calib).similarity);
        for (let i = 0; i < 10; i++)
        {
            sims.light.push(similarityFrom(net.forward(rasterize(augment(tpl, rng, 0.4))), json.prototypes, all, all, json.calib).similarity);
            sims.full.push(similarityFrom(net.forward(rasterize(augment(tpl, rng, 1))), json.prototypes, all, all, json.calib).similarity);
        }
    }
});
for (let i = 0; i < 300; i++)
{
    sims.junk.push(similarityFrom(net.forward(rasterize(makeJunk(rng))), json.prototypes, all, all, json.calib).similarity);
}
for (const k of Object.keys(sims)) console.log(`similarity ${k.padEnd(5)}: ${stat(sims[k])}`);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(json));
console.log('wrote', OUT);
