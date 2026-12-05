// Browser-side wrapper around the trained CNN.
import { CNN } from './cnn.js';
import { rasterize } from './geometry.js';
import { similarityFrom } from './similarity.js';
import { WEAPON_IDS, GUN_IDS, gradeFor, damageFor } from '../data/weapons.js';

let net = null;
let model = null;

export function initRecognizer (json)
{
    model = json;
    net = CNN.fromJSON(json);
}

export function recognizerReady () { return !!net; }

export function allowedClasses ({ guns })
{
    return WEAPON_IDS.filter(id => guns || !GUN_IDS.includes(id));
}

// pieces: [{id,x,y,rot,flip}] in board units
// returns { id, similarity, grade, damage } (similarity is never shown to the player)
export function recognize (pieces, opts = {})
{
    if (!net || !pieces.length) return null;
    const f = net.forward(rasterize(pieces));
    const r = similarityFrom(f, model.prototypes, allowedClasses(opts), model.classes, model.calib, model.rotations || 8);
    const grade = gradeFor(r.similarity);
    return {
        id: r.id,
        similarity: r.similarity,
        grade,
        damage: damageFor(r.id, r.similarity),
        pose: r.pose
    };
}
