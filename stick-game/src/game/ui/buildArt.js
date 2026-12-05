// Art for crafted items: instead of the stock weapon picture, every crafted
// weapon / cheval-de-frise is drawn from the branches the player actually
// arranged at the bench. The arrangement is stored on the item (item.pieces,
// so it survives saves) and drawn on demand into a texture of the same size as
// the stock art, so every place that shows the item can use it as a drop-in.
import { transformArrangement } from '../data/templates.js';
import { arrangementBounds } from '../ai/geometry.js';

const BRANCH_PX = 128;      // branch image size
const BRANCH_UNIT = 16;     // px per board unit in the branch art

// Turn a build so it points the way the stock art does (weapon towards +x,
// handle on the left), using the pose the recogniser matched it in:
// build ~= transform(blueprint, rot, mirror)  =>  blueprint ~= mirror(rotate(build, -rot)).
// Also strips everything but the data needed to redraw it.
export function orientBuild (pieces, pose)
{
    let out = pieces.map(p => ({ id: p.id, x: p.x, y: p.y, rot: p.rot, flip: !!p.flip }));
    if (pose)
    {
        out = transformArrangement(out, -pose.rot, false);
        if (pose.mirror) out = transformArrangement(out, 0, true);
    }
    const b = arrangementBounds(out);
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const r = (v) => Math.round(v * 1000) / 1000;
    return out.map(p => ({ id: p.id, x: r(p.x - cx), y: r(p.y - cy), rot: r(((p.rot % 360) + 360) % 360), flip: !!p.flip }));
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
    return drawBuild(scene, 'build_' + item.uid, item.pieces, 128, 128);
}

// Texture key for a crafted cheval-de-frise (128x56 like the barricade art).
export function chevalTexture (scene, item)
{
    if (!item?.pieces?.length) return 'barricade';
    return drawBuild(scene, 'build_' + item.uid, item.pieces, 128, 56, 3);
}
