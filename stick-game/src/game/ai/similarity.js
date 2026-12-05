// "How similar is this build to the system's idea of the weapon?"
// Combines the classifier's confidence (restricted to the classes the player
// has unlocked) with the cosine similarity between the build's CNN embedding
// and the closest reference-blueprint prototype (any variant, any pose),
// then calibrates per class so every weapon uses the same grade scale.

function cosine (a, b)
{
    let d = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? d / Math.sqrt(na * nb) : 0;
}

// forward: CNN.forward result; allowed: class ids that may be predicted
// calib: { classId: [lo, hi] } raw-similarity medians for very / slightly sloppy builds
// rotations: poses per blueprint variant stored in the model (model.rotations, 8 in older models)
export function similarityFrom (forward, prototypes, allowed, classes = Object.keys(prototypes), calib = null, rotations = 8)
{
    let best = -1, bestP = -1, total = 0;
    classes.forEach((id, i) => {
        if (!allowed.includes(id)) return;
        total += forward.p[i];
        if (forward.p[i] > bestP) { bestP = forward.p[i]; best = i; }
    });
    const id = classes[best];
    const conf = total > 0 ? bestP / total : 0;
    const protos = Array.isArray(prototypes[id][0]) ? prototypes[id] : [prototypes[id]];
    let cos = 0, bestProto = -1;
    protos.forEach((p, i) => {
        const c = cosine(forward.e, p);
        if (c > cos) { cos = c; bestProto = i; }
    });
    const raw = Math.pow(conf, 0.5) * Math.pow(cos, 4);
    let similarity = raw;
    if (calib?.[id])
    {
        // very sloppy -> 0.5, slightly sloppy -> 0.85, beyond that up to 1
        const [lo, hi] = calib[id];
        const t = (raw - lo) / Math.max(0.02, hi - lo);
        similarity = Math.max(0, Math.min(1, 0.5 + 0.35 * t));
    }
    return { id, confidence: conf, cosine: cos, raw, similarity, pose: poseOf(bestProto, protos.length, rotations) };
}

// The trainer stores prototypes per blueprint variant as `rotations` evenly
// spaced angles x (unmirrored, mirrored), in that order (scripts/train-cnn.mjs).
// The best match therefore tells how the build is posed relative to its
// blueprint: build ~= transformArrangement(blueprint, rot, mirror).
function poseOf (i, count, rotations)
{
    const per = rotations * 2;
    if (i < 0 || count % per) return null;
    return { variant: Math.floor(i / per), rot: Math.floor((i % per) / 2) * 360 / rotations, mirror: i % 2 === 1 };
}
