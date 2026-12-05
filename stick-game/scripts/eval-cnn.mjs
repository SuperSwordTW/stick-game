// Evaluates public/models/weapon-cnn.json: per-class accuracy on clean
// blueprints (all 16 poses), on augmented builds and on the hand-drawn
// reference images (scripts/data/image-samples.json), plus the confusions.
//   npm run eval
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CNN } from '../src/game/ai/cnn.js';
import { rasterize } from '../src/game/ai/geometry.js';
import { similarityFrom } from '../src/game/ai/similarity.js';
import { gradeFor } from '../src/game/data/weapons.js';
import { TEMPLATES, makeRng, transformArrangement } from '../src/game/data/templates.js';
import { augment, decodeImageSamples, makeImageSample } from '../src/game/ai/dataset.js';

const here = dirname(fileURLToPath(import.meta.url));
const json = JSON.parse(readFileSync(resolve(here, '../public/models/weapon-cnn.json'), 'utf8'));
const net = CNN.fromJSON(json);
const all = json.classes;
const rng = makeRng(99);
const IMAGES_FILE = resolve(here, 'data/image-samples.json');
const images = existsSync(IMAGES_FILE) ? decodeImageSamples(JSON.parse(readFileSync(IMAGES_FILE, 'utf8')), all) : [];
const classify = (x) => similarityFrom(net.forward(x), json.prototypes, all, all, json.calib, json.rotations || 8);

const rows = [];
for (const id of all)
{
    let cleanOk = 0, cleanN = 0, augOk = 0, augN = 0;
    const conf = {}, grades = {};
    const sims = [];
    for (const tpl of TEMPLATES[id])
    {
        for (let r = 0; r < 8; r++) for (const m of [false, true])
        {
            const res = similarityFrom(net.forward(rasterize(transformArrangement(tpl, r * 45, m))), json.prototypes, all, all, json.calib, json.rotations || 8);
            cleanN++;
            if (res.id === id) cleanOk++; else conf[res.id] = (conf[res.id] || 0) + 1;
            sims.push(res.similarity);
            const g = gradeFor(res.similarity).name;
            grades[g] = (grades[g] || 0) + 1;
        }
        for (let i = 0; i < 40; i++)
        {
            const res = similarityFrom(net.forward(rasterize(augment(tpl, rng, 1))), json.prototypes, all, all, json.calib, json.rotations || 8);
            augN++;
            if (res.id === id) augOk++;
        }
    }
    // hand-drawn images of this class, 40 random poses each
    let imgOk = 0, imgN = 0;
    for (const img of images.filter(im => im.weapon === id))
    {
        for (let i = 0; i < 40; i++)
        {
            const res = classify(makeImageSample(img, rng, 1).x);
            imgN++;
            if (res.id === id) imgOk++; else conf['img:' + res.id] = (conf['img:' + res.id] || 0) + 1;
        }
    }
    const imgCol = imgN ? `${(imgOk / imgN * 100).toFixed(0).padStart(3)}%` : '   -';
    sims.sort((a, b) => a - b);
    rows.push(`${id.padEnd(14)} clean ${(cleanOk / cleanN * 100).toFixed(0).padStart(3)}%  aug ${(augOk / augN * 100).toFixed(0).padStart(3)}%  images ${imgCol}  sim-median ${sims[sims.length >> 1].toFixed(2)}  grades ${JSON.stringify(grades)}  confused-with ${JSON.stringify(conf)}`);
}
console.log(rows.join('\n'));
