// Reads every branch image listed in src/game/data/branches.js and writes
// src/game/data/branchMasks.js: a binary silhouette per branch (from the alpha
// channel) plus its convex hull in board units. The crafting board (hit-test,
// fitting) and the CNN rasteriser use these masks, so the AI sees exactly the
// shapes the player sees.
//
//   npm run masks             (also run automatically by `npm run dataset` / `npm run train`)
//   node scripts/build-branch-masks.mjs --stats   prints size / main axis of every shape
//
// No dependencies: a small PNG decoder (8-bit, non-interlaced) is included.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { BRANCHES } from '../src/game/data/branches.js';

const here = dirname(fileURLToPath(import.meta.url));
const ASSET_DIR = resolve(here, '../public/assets');
const OUT = resolve(here, '../src/game/data/branchMasks.js');

const IMG_PX = 128;          // branch image size
const PX_PER_UNIT = 16;      // art scale (see ART_GUIDE.md)
const RES = 64;              // mask resolution (2 image px per mask px)
const ALPHA_MIN = 128;       // alpha >= this counts as solid

// ------------------------------------------------------------------ PNG
export function decodePNG (buf)
{
    if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
    let off = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0, palette = null, trns = null;
    const idat = [];
    while (off < buf.length)
    {
        const len = buf.readUInt32BE(off);
        const kind = buf.toString('latin1', off + 4, off + 8);
        const data = buf.subarray(off + 8, off + 8 + len);
        if (kind === 'IHDR')
        {
            w = data.readUInt32BE(0); h = data.readUInt32BE(4);
            depth = data[8]; type = data[9]; interlace = data[12];
        }
        else if (kind === 'PLTE') palette = data;
        else if (kind === 'tRNS') trns = data;
        else if (kind === 'IDAT') idat.push(data);
        else if (kind === 'IEND') break;
        off += 12 + len;
    }
    if (depth !== 8 || interlace) throw new Error(`unsupported PNG (bit depth ${depth}, interlace ${interlace}); save as 8-bit non-interlaced`);
    const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
    if (!ch) throw new Error('unsupported PNG colour type ' + type);
    const raw = inflateSync(Buffer.concat(idat));
    const stride = w * ch;
    const px = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++)
    {
        const f = raw[y * (stride + 1)];
        const src = y * (stride + 1) + 1;
        for (let i = 0; i < stride; i++)
        {
            const a = i >= ch ? px[y * stride + i - ch] : 0;
            const b = y ? px[(y - 1) * stride + i] : 0;
            const c = y && i >= ch ? px[(y - 1) * stride + i - ch] : 0;
            let v = raw[src + i];
            if (f === 1) v += a;
            else if (f === 2) v += b;
            else if (f === 3) v += (a + b) >> 1;
            else if (f === 4)
            {
                const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            px[y * stride + i] = v & 255;
        }
    }
    // alpha channel as Uint8Array(w*h)
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++)
    {
        if (type === 6) alpha[i] = px[i * 4 + 3];
        else if (type === 4) alpha[i] = px[i * 2 + 1];
        else if (type === 3) alpha[i] = trns && px[i] < trns.length ? trns[px[i]] : 255;
        else alpha[i] = 255;
    }
    // px: raw samples (ch per pixel; palette indices for colour type 3)
    return { w, h, alpha, palette, px, ch, type };
}

// ----------------------------------------------------------------- hull
function convexHull (pts)
{
    pts = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], hi = [];
    for (const p of pts)
    {
        while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
        lo.push(p);
    }
    for (let i = pts.length - 1; i >= 0; i--)
    {
        const p = pts[i];
        while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
        hi.push(p);
    }
    return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// ----------------------------------------------------------------- main
// (only when run directly: other scripts import decodePNG from here)
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) buildMasks();

function buildMasks ()
{
const STATS = process.argv.includes('--stats');
const masks = {};
const statLines = [];
for (const [id, def] of Object.entries(BRANCHES))
{
    const file = resolve(ASSET_DIR, def.file);
    const png = decodePNG(readFileSync(file));
    if (png.w !== IMG_PX || png.h !== IMG_PX) throw new Error(`${def.file} is ${png.w}x${png.h}, expected ${IMG_PX}x${IMG_PX}`);

    const k = IMG_PX / RES;
    const bits = new Uint8Array(RES * RES / 8);
    const corners = [];
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let my = 0; my < RES; my++)
    {
        for (let mx = 0; mx < RES; mx++)
        {
            let solid = false;
            for (let dy = 0; dy < k && !solid; dy++) for (let dx = 0; dx < k && !solid; dx++)
            {
                solid = png.alpha[(my * k + dy) * IMG_PX + mx * k + dx] >= ALPHA_MIN;
            }
            if (!solid) continue;
            const i = my * RES + mx;
            bits[i >> 3] |= 1 << (i & 7);
            // mask pixel corners in board units (image centre = origin)
            for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]])
            {
                corners.push([(mx + cx) * k / PX_PER_UNIT - 4, (my + cy) * k / PX_PER_UNIT - 4]);
            }
            const ux = (mx + 0.5) * k / PX_PER_UNIT - 4, uy = (my + 0.5) * k / PX_PER_UNIT - 4;
            n++; sx += ux; sy += uy; sxx += ux * ux; syy += uy * uy; sxy += ux * uy;
        }
    }
    if (!n) throw new Error(def.file + ' is fully transparent');
    const hull = convexHull(corners).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    masks[id] = { bits: Buffer.from(bits).toString('base64'), hull };

    if (STATS)
    {
        // principal axis (screen coords: +y is down, angle measured clockwise from +x)
        const mx = sx / n, my = sy / n;
        const cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
        const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        const ax = [Math.cos(ang), Math.sin(ang)], ay = [-ax[1], ax[0]];
        let l0 = Infinity, l1 = -Infinity, w0 = Infinity, w1 = -Infinity;
        for (const [x, y] of corners)
        {
            const u = (x - mx) * ax[0] + (y - my) * ax[1], v = (x - mx) * ay[0] + (y - my) * ay[1];
            l0 = Math.min(l0, u); l1 = Math.max(l1, u); w0 = Math.min(w0, v); w1 = Math.max(w1, v);
        }
        const xs = hull.map(p => p[0]), ys = hull.map(p => p[1]);
        statLines.push(`${id.padEnd(11)} axis ${(ang * 180 / Math.PI).toFixed(0).padStart(4)}°  length ${(l1 - l0).toFixed(2)}  width ${(w1 - w0).toFixed(2)}  ` +
            `centroid (${mx.toFixed(2)}, ${my.toFixed(2)})  bbox x[${Math.min(...xs).toFixed(2)}, ${Math.max(...xs).toFixed(2)}] y[${Math.min(...ys).toFixed(2)}, ${Math.max(...ys).toFixed(2)}]  area ${(n / 64).toFixed(2)}`);
    }
}

const header = `// AUTO-GENERATED by scripts/build-branch-masks.mjs from the images in
// public/assets/branches/. Do not edit: run \`npm run masks\` after changing the art.
//
// bits: ${RES}x${RES} silhouette, row-major, 1 bit per pixel (LSB first), base64.
//       The mask covers the 128x128 image, i.e. board units -4..4 on both axes.
// hull: convex hull of the silhouette in board units (image centre = 0,0).
`;
writeFileSync(OUT, `${header}export const MASK_RES = ${RES};\nexport const BRANCH_MASKS = ${JSON.stringify(masks, null, 1)};\n`);
console.log(`wrote ${Object.keys(masks).length} branch masks -> src/game/data/branchMasks.js`);
if (STATS) console.log(statLines.join('\n'));
}
