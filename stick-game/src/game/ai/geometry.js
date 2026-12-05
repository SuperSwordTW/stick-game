// Turns an arrangement of placed branches into the CNN input image, and
// answers geometric questions for the crafting board (bounds, hit-test).
// Branch shapes come from the branch images themselves (alpha masks generated
// into data/branchMasks.js), so what the player sees is what the AI sees.
// Shared by the browser and the Node scripts: no Phaser / DOM dependencies.
import { BRANCH_MASKS, MASK_RES } from '../data/branchMasks.js';

export const IMG = 32;          // CNN input is IMG x IMG, single channel
export const PX_PER_UNIT = 2;   // 16 board units fill the image
export const BOARD_UNITS = 16;
const MASK_UNITS = 8;           // a 128 px branch image spans 8 board units

// ------------------------------------------------------------ masks
const decoded = {};
function b64ToBytes (s)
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

// Uint8Array(MASK_RES*MASK_RES) of 0/1, or null for an unknown id
export function maskOf (id)
{
    if (decoded[id] !== undefined) return decoded[id];
    const m = BRANCH_MASKS[id];
    if (!m) return (decoded[id] = null);
    const bits = b64ToBytes(m.bits);
    const out = new Uint8Array(MASK_RES * MASK_RES);
    for (let i = 0; i < out.length; i++) out[i] = (bits[i >> 3] >> (i & 7)) & 1;
    return (decoded[id] = out);
}

// local branch coordinates (board units, image centre = 0,0) -> solid?
function sample (mask, lx, ly)
{
    const mx = Math.floor((lx + MASK_UNITS / 2) * MASK_RES / MASK_UNITS);
    const my = Math.floor((ly + MASK_UNITS / 2) * MASK_RES / MASK_UNITS);
    if (mx < 0 || my < 0 || mx >= MASK_RES || my >= MASK_RES) return false;
    return mask[my * MASK_RES + mx] === 1;
}

// ------------------------------------------------------- transforms
// piece: { id, x, y, rot (deg), flip (bool), scale? }
// flip mirrors the image vertically before rotating (Phaser setFlipY + setAngle).
export function pieceTransform (piece)
{
    const a = (piece.rot || 0) * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const k = piece.scale || 1;
    const f = piece.flip ? -1 : 1;
    return (p) => {
        const x = p[0] * k, y = p[1] * k * f;
        return [piece.x + x * c - y * s, piece.y + x * s + y * c];
    };
}

// board point -> branch-local point
export function pieceInverse (piece)
{
    const a = (piece.rot || 0) * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const k = piece.scale || 1;
    const f = piece.flip ? -1 : 1;
    return (X, Y) => {
        const dx = X - piece.x, dy = Y - piece.y;
        return [(dx * c + dy * s) / k, (-dx * s + dy * c) / (k * f)];
    };
}

// Convex hull of the placed piece in board units.
export function pieceHull (piece)
{
    const m = BRANCH_MASKS[piece.id];
    return m ? m.hull.map(pieceTransform(piece)) : [];
}

const EMPTY = [Infinity, Infinity, -Infinity, -Infinity];

function grow (b, pts)
{
    for (const [x, y] of pts)
    {
        if (x < b[0]) b[0] = x;
        if (y < b[1]) b[1] = y;
        if (x > b[2]) b[2] = x;
        if (y > b[3]) b[3] = y;
    }
    return b;
}

// [minX, minY, maxX, maxY] in board units (exact silhouette bounds)
export function pieceBounds (piece) { return grow([...EMPTY], pieceHull(piece)); }

export function arrangementBounds (pieces)
{
    const b = [...EMPTY];
    for (const p of pieces) grow(b, pieceHull(p));
    return b;
}

// Is board point (x, y) on the piece (within `slack` units)?
export function pieceHit (piece, x, y, slack = 0.3)
{
    const mask = maskOf(piece.id);
    if (!mask) return false;
    const inv = pieceInverse(piece);
    const offs = [[0, 0]];
    if (slack > 0) for (let i = 0; i < 8; i++) offs.push([Math.cos(i * Math.PI / 4) * slack, Math.sin(i * Math.PI / 4) * slack]);
    for (const [ox, oy] of offs)
    {
        const [lx, ly] = inv(x + ox, y + oy);
        if (sample(mask, lx, ly)) return true;
    }
    return false;
}

// ------------------------------------------------------ rasterising
// Rasterise into a Float32Array(size*size). The arrangement is centred on its
// bounding box (translation invariance); scale is kept so size still matters
// (a greatsword is bigger than a sword). Each output pixel is lit if any of
// SUB x SUB sample points inside it lands on a branch, so thin sticks never
// break up into dotted lines.
//   rasterize(pieces)                       -> CNN input (IMG, PX_PER_UNIT)
//   rasterize(pieces, null, 256, 16)        -> large preview image
// `centre` ([x, y] in board units) overrides the bounding-box centring.
const SUB = 3;
export function rasterize (pieces, out = null, size = IMG, pxPerUnit = PX_PER_UNIT, centre = null)
{
    out = out || new Float32Array(size * size);
    out.fill(0);
    if (!pieces.length) return out;
    const bb = arrangementBounds(pieces);
    if (!isFinite(bb[0])) return out;
    const [cx, cy] = centre || [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const toPx = (u, c) => (u - c) * pxPerUnit + size / 2;

    for (const p of pieces)
    {
        const mask = maskOf(p.id);
        if (!mask) continue;
        const inv = pieceInverse(p);
        const q = pieceBounds(p);
        const x0 = Math.max(0, Math.floor(toPx(q[0], cx)));
        const x1 = Math.min(size - 1, Math.ceil(toPx(q[2], cx)));
        const y0 = Math.max(0, Math.floor(toPx(q[1], cy)));
        const y1 = Math.min(size - 1, Math.ceil(toPx(q[3], cy)));
        for (let j = y0; j <= y1; j++)
        {
            for (let i = x0; i <= x1; i++)
            {
                if (out[j * size + i]) continue;
                let hit = false;
                for (let sj = 0; sj < SUB && !hit; sj++)
                {
                    const uy = cy + (j + (sj + 0.5) / SUB - size / 2) / pxPerUnit;
                    for (let si = 0; si < SUB && !hit; si++)
                    {
                        const ux = cx + (i + (si + 0.5) / SUB - size / 2) / pxPerUnit;
                        const [lx, ly] = inv(ux, uy);
                        hit = sample(mask, lx, ly);
                    }
                }
                if (hit) out[j * size + i] = 1;
            }
        }
    }
    return out;
}
