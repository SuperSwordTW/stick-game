// Training-data generator for the weapon CNN. Pure JS (no Phaser / DOM / Node
// APIs) so the trainer, the evaluator and scripts/make-dataset.mjs share it.
//
// A sample is a weapon blueprint from data/templates.js, randomly perturbed the
// way a real player's build differs from the blueprint, then rasterised from
// the branch images' alpha masks (ai/geometry.js):
//   * shape substitution: a sibling shape of the same kind (any straight stick
//     for another, a club for a short log, ...), so the CNN learns the weapon's
//     silhouette rather than an exact recipe;
//   * placement slop: each piece shifted by up to half a board unit and turned
//     up to 12 degrees either way (the bench allows any angle);
//   (no per-piece flips: the art is drawn diagonally, so flipping a "/" stick
//   turns it into "\\" and flipping a fork points it the other way);
//   * global pose: any angle, random mirror, slight scale change.
import { BRANCH_IDS } from '../data/branches.js';
import { TEMPLATES, transformArrangement } from '../data/templates.js';
import { rasterize, IMG, PX_PER_UNIT } from './geometry.js';

// Shapes a player could plausibly use in place of each other. Only shapes that
// are drawn with the same orientation convention are grouped (all straight and
// stubby sticks run bottom-left -> top-right; forks open upwards, ...).
const GROUPS = [
    ['straight_1', 'straight_2', 'straight_3', 'straight_4', 'straight_5'],
    ['stubby_1', 'stubby_2', 'stubby_3', 'stubby_4'],
    ['fork_1', 'fork_2', 'fork_4'],
    ['arc_1', 'arc_3'],
    ['corner_1', 'corner_3']
];
export const SUBS = {};
for (const g of GROUPS) for (const id of g) SUBS[id] = g.filter(o => o !== id);

export function augment (template, rng, strength = 1)
{
    const pieces = template.map(p => ({ ...p }));

    for (const p of pieces)
    {
        // shape substitution
        if (SUBS[p.id] && rng() < 0.25 * strength)
        {
            const opts = SUBS[p.id];
            p.id = opts[Math.floor(rng() * opts.length)];
        }
        // placement slop
        p.x += (rng() - 0.5) * 1.0 * strength;
        p.y += (rng() - 0.5) * 1.0 * strength;
        p.rot += (rng() - 0.5) * 24 * strength;
    }

    // any angle: the bench rotates branches freely, so whole builds can be at any angle too
    const rot = rng() * 360;
    const scale = 1 + (rng() - 0.5) * 0.12 * strength;
    return transformArrangement(pieces, rot, rng() < 0.5, scale);
}

// One labelled training example.
export function makeSample (weaponId, label, rng, strength = 1)
{
    const variants = TEMPLATES[weaponId];
    const pieces = augment(variants[Math.floor(rng() * variants.length)], rng, strength);
    return { x: rasterize(pieces), label, pieces };
}

// ------------------------------------------------------ image samples
// Hand-drawn reference weapons (scripts/build-image-samples.mjs). Each is a
// cropped silhouette mask; it is scaled so its size (shapeSize) matches the
// class's blueprints (the drawings use a bigger scale than the board), then
// posed and rasterised like a player's build: centred on its bounding box,
// PX_PER_UNIT px per board unit, a pixel lit if any of SUB x SUB points hits.

// size of a point cloud [[x, y], ...]: its widest extent over all directions
// (max caliper width). Unlike a main-axis length this also suits bent shapes
// (U-shaped nunchucks, a flail with its chain hanging sideways).
export function shapeSize (pts, cell)
{
    let best = 0;
    for (let k = 0; k < 36; k++)
    {
        const a = k * Math.PI / 36, c = Math.cos(a), s = Math.sin(a);
        let l0 = Infinity, l1 = -Infinity;
        for (const [x, y] of pts)
        {
            const u = x * c + y * s;
            if (u < l0) l0 = u;
            if (u > l1) l1 = u;
        }
        best = Math.max(best, l1 - l0);
    }
    return best + cell;
}

// average size (shapeSize) of a weapon's blueprints, in board units
const blueprintLen = {};
export function blueprintLength (weaponId)
{
    if (blueprintLen[weaponId]) return blueprintLen[weaponId];
    const SIZE = 128, PPU = 8;   // 16 board units at 8 px per unit
    const lens = TEMPLATES[weaponId].map((tpl) => {
        const img = rasterize(tpl, null, SIZE, PPU);
        const pts = [];
        for (let i = 0; i < img.length; i++) if (img[i]) pts.push([(i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5]);
        return shapeSize(pts, 1) / PPU;
    });
    return (blueprintLen[weaponId] = lens.reduce((a, b) => a + b, 0) / lens.length);
}

function bytesFromBase64 (s)
{
    if (typeof atob === 'function')
    {
        const bin = atob(s);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    return new Uint8Array(Buffer.from(s, 'base64'));
}

// JSON from scripts/build-image-samples.mjs -> [{ weapon, label, file, w, h, mask, pts, len }]
// (samples whose weapon is not in `classes` are dropped)
export function decodeImageSamples (json, classes)
{
    const out = [];
    for (const s of json?.samples || [])
    {
        const label = classes.indexOf(s.weapon);
        if (label < 0) continue;
        const bits = bytesFromBase64(s.bits);
        const mask = new Uint8Array(s.w * s.h);
        const pts = [];
        for (let i = 0; i < mask.length; i++)
        {
            mask[i] = (bits[i >> 3] >> (i & 7)) & 1;
            if (mask[i]) pts.push([(i % s.w) + 0.5 - s.w / 2, Math.floor(i / s.w) + 0.5 - s.h / 2]);
        }
        out.push({ weapon: s.weapon, label, file: s.file, w: s.w, h: s.h, mask, pts, len: shapeSize(pts, 1) });
    }
    return out;
}

const SUB = 3;
// Rasterise an image sample. pose: { rot (deg), mirror, scale (board units per
// mask px), shear }. Mask coords are centred on the mask (0, 0 = middle).
export function rasterizeImage (img, pose, size = IMG, pxPerUnit = PX_PER_UNIT)
{
    const out = new Float32Array(size * size);
    const a = pose.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const m = pose.mirror ? -1 : 1, k = pose.scale, sh = pose.shear || 0;
    // mask -> board units: mirror x, shear, scale, rotate
    const fwd = (x, y) => {
        const X = (x * m + sh * y) * k, Y = y * k;
        return [X * c - Y * s, X * s + Y * c];
    };
    const inv = (X, Y) => {
        const x1 = (X * c + Y * s) / k, y1 = (-X * s + Y * c) / k;
        return [(x1 - sh * y1) * m, y1];
    };
    // bounding box of the posed silhouette (pixel centres +- half a pixel)
    let b0 = Infinity, b1 = Infinity, b2 = -Infinity, b3 = -Infinity;
    for (const [x, y] of img.pts)
    {
        for (const [ox, oy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]])
        {
            const [X, Y] = fwd(x + ox, y + oy);
            if (X < b0) b0 = X; if (Y < b1) b1 = Y;
            if (X > b2) b2 = X; if (Y > b3) b3 = Y;
        }
    }
    const cx = (b0 + b2) / 2, cy = (b1 + b3) / 2;
    const toPx = (u, cc) => (u - cc) * pxPerUnit + size / 2;
    const i0 = Math.max(0, Math.floor(toPx(b0, cx))), i1 = Math.min(size - 1, Math.ceil(toPx(b2, cx)));
    const j0 = Math.max(0, Math.floor(toPx(b1, cy))), j1 = Math.min(size - 1, Math.ceil(toPx(b3, cy)));
    const hw = img.w / 2, hh = img.h / 2;
    for (let j = j0; j <= j1; j++)
    {
        for (let i = i0; i <= i1; i++)
        {
            let hit = false;
            for (let sj = 0; sj < SUB && !hit; sj++)
            {
                const Y = cy + (j + (sj + 0.5) / SUB - size / 2) / pxPerUnit;
                for (let si = 0; si < SUB && !hit; si++)
                {
                    const X = cx + (i + (si + 0.5) / SUB - size / 2) / pxPerUnit;
                    const [x, y] = inv(X, Y);
                    const mx = Math.floor(x + hw), my = Math.floor(y + hh);
                    hit = mx >= 0 && my >= 0 && mx < img.w && my < img.h && img.mask[my * img.w + mx] === 1;
                }
            }
            if (hit) out[j * size + i] = 1;
        }
    }
    return out;
}

// A random pose for an image sample: any angle, mirror, sized to the class's
// blueprints (+- 12 % x strength), slight shear.
export function imagePose (img, rng, strength = 1)
{
    const fit = blueprintLength(img.weapon) / img.len;
    return {
        rot: rng() * 360,
        mirror: rng() < 0.5,
        scale: fit * (1 + (rng() - 0.5) * 0.24 * strength),
        shear: (rng() - 0.5) * 0.2 * strength
    };
}

export function makeImageSample (img, rng, strength = 1)
{
    return { x: rasterizeImage(img, imagePose(img, rng, strength)), label: img.label, image: img.file };
}

// n samples per class, shuffled. classes: array of weapon ids (label = index).
// images (from decodeImageSamples): for classes that have some, `imageShare`
// of the n samples come from the hand-drawn images instead of the blueprints.
export function makeSet (classes, n, rng, strength = 1, images = null, imageShare = 0.3)
{
    const set = [];
    classes.forEach((id, label) => {
        if (!TEMPLATES[id]) throw new Error('No template for ' + id);
        const mine = images ? images.filter(im => im.label === label) : [];
        const fromImages = mine.length ? Math.round(n * imageShare) : 0;
        for (let i = 0; i < n - fromImages; i++) set.push(makeSample(id, label, rng, strength));
        for (let i = 0; i < fromImages; i++) set.push(makeImageSample(mine[Math.floor(rng() * mine.length)], rng, strength));
    });
    for (let i = set.length - 1; i > 0; i--)
    {
        const j = Math.floor(rng() * (i + 1));
        [set[i], set[j]] = [set[j], set[i]];
    }
    return set;
}

// A random heap of 1-4 branches as a player might throw together: used to
// measure how "junk" scores (it should grade Common).
export function makeJunk (rng)
{
    const n = 1 + Math.floor(rng() * 4);
    const pieces = [];
    for (let k = 0; k < n; k++)
    {
        pieces.push({
            id: BRANCH_IDS[Math.floor(rng() * BRANCH_IDS.length)],
            x: (rng() - 0.5) * 7, y: (rng() - 0.5) * 7,
            rot: Math.floor(rng() * 8) * 45, flip: rng() < 0.5
        });
    }
    return pieces;
}
