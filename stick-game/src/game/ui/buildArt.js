// Art for crafted items: instead of the stock weapon picture, every crafted
// weapon / cheval-de-frise is drawn from the branches the player actually
// arranged at the bench. The arrangement is stored on the item (item.pieces,
// so it survives saves) and drawn on demand into a texture of the same size as
// the stock art, so every place that shows the item can use it as a drop-in.
import { transformArrangement, TEMPLATES } from '../data/templates.js';
import { arrangementBounds, rasterize } from '../ai/geometry.js';

const BRANCH_PX = 128;      // branch image size
const BRANCH_UNIT = 16;     // px per board unit in the branch art

// Turn a build so it points the way the stock art does (weapon towards +x,
// handle on the left), using the pose the recogniser matched it in:
// build ~= transform(blueprint, rot, mirror)  =>  blueprint ~= mirror(rotate(build, -rot)).
// Also strips everything but the data needed to redraw it.
// id: the recognised weapon, used to settle which end is the handle (see
// alignToBlueprint): the pose alone is often half a turn off for long,
// nearly symmetric builds like swords.
export function orientBuild (pieces, pose, id = null)
{
    let out = pieces.map(p => ({ id: p.id, x: p.x, y: p.y, rot: p.rot, flip: !!p.flip }));
    if (pose)
    {
        out = transformArrangement(out, -pose.rot, false);
        if (pose.mirror) out = transformArrangement(out, 0, true);
    }
    out = alignToBlueprint(out, id);
    const b = arrangementBounds(out);
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const r = (v) => Math.round(v * 1000) / 1000;
    return out.map(p => ({ id: p.id, x: r(p.x - cx), y: r(p.y - cy), rot: r(((p.rot % 360) + 360) % 360), flip: !!p.flip }));
}

// The recogniser's pose comes from the closest CNN prototype, and it is often
// off: a sword at 0 and 180 degrees looks almost alike to it (a long stick with
// a crosspiece near one end), and an "L"-shaped pistol a quarter turn off
// looks much the same too, so a build could come out with the blade pointing
// back at the hand or the gun's barrel pointing up. Settle it geometrically:
// try the build in every pose the board allows (8 turns of 45 degrees, each
// also mirrored) and keep whichever overlaps one of the weapon's blueprints
// best (blueprints point towards +x, handle / grip on the left / below).
const FLIPS = [];   // [rot, mirror]; as is first, so it wins ties
for (const mirror of [false, true]) for (let rot = 0; rot < 360; rot += 45) FLIPS.push([rot, mirror]);
function overlap (a, b)
{
    let both = 0, any = 0;
    for (let i = 0; i < a.length; i++) { both += a[i] && b[i]; any += a[i] || b[i]; }
    return any ? both / any : 0;
}
export function alignToBlueprint (pieces, id)
{
    const variants = id && TEMPLATES[id];
    if (!variants || !pieces.length || id === 'cheval') return pieces;
    const size = 48, ppu = 3;   // 16 board units, a little finer than the CNN input
    const refs = variants.map(v => rasterize(v, null, size, ppu));
    let best = pieces, bestScore = -1;
    for (const [rot, mirror] of FLIPS)
    {
        const cand = rot || mirror ? transformArrangement(pieces, rot, mirror) : pieces;
        const img = rasterize(cand, null, size, ppu);
        const score = Math.max(...refs.map(r => overlap(img, r)));
        if (score > bestScore + 1e-6) { bestScore = score; best = cand; }
    }
    return best;
}

// Draw `pieces` (board units) into a new w x h canvas texture, fitted with
// `pad` px of margin and centred. Returns the texture key.
export function drawBuild (scene, key, pieces, w, h, pad = 6)
{
    const textures = scene.textures;
    if (textures.exists(key)) return key;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const b = arrangementBounds(pieces);
    if (isFinite(b[0]))
    {
        const ppu = Math.min((w - 2 * pad) / Math.max(0.5, b[2] - b[0]), (h - 2 * pad) / Math.max(0.5, b[3] - b[1]));
        const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
        ctx.imageSmoothingEnabled = true;
        for (const p of pieces)
        {
            const src = textures.exists('branch_' + p.id) && textures.get('branch_' + p.id).getSourceImage();
            if (!src) continue;
            ctx.save();
            ctx.translate(w / 2 + (p.x - cx) * ppu, h / 2 + (p.y - cy) * ppu);
            ctx.rotate((p.rot || 0) * Math.PI / 180);
            ctx.scale(ppu / BRANCH_UNIT, (p.flip ? -1 : 1) * ppu / BRANCH_UNIT);
            ctx.drawImage(src, -BRANCH_PX / 2, -BRANCH_PX / 2, BRANCH_PX, BRANCH_PX);
            ctx.restore();
        }
    }
    textures.addCanvas(key, canvas);
    return key;
}

// Texture key for a crafted weapon (128x128 like the weapon_* art). Items
// crafted before this feature have no pieces and keep the stock picture.
export function weaponTexture (scene, item)
{
    if (!item?.pieces?.length) return 'weapon_' + item.id;
    // (also fixes weapons crafted and saved before the handle check existed)
    const key = 'build_' + item.uid;
    return drawBuild(scene, key, scene.textures.exists(key) ? item.pieces : alignToBlueprint(item.pieces, item.id), 128, 128);
}

// Picture of a weapon's first blueprint, drawn with the real branch art: shown
// beside shape hints (SHAPE_HINTS in systems/QuestGuide.js).
export function shapeTexture (scene, id)
{
    return drawBuild(scene, 'shape_' + id, TEMPLATES[id][0], 96, 96, 6);
}

// Texture key for a crafted cheval-de-frise (128x56 like the barricade art).
export function chevalTexture (scene, item)
{
    if (!item?.pieces?.length) return 'barricade';
    return drawBuild(scene, 'build_' + item.uid, item.pieces, 128, 56, 3);
}
