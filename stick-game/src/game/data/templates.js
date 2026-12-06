// Reference branch arrangements ("blueprints") for every weapon class, built
// from the 25 stick shapes in branches.js. The CNN is trained on randomly
// perturbed versions of these (see ai/dataset.js) so it learns the *shape* of
// a weapon rather than an exact recipe. Variant [0] is also shown to the
// player as the blueprint ghost in the crafting bench.
//
// Coordinates are board units; the weapon points towards +x. Rotations are
// multiples of 45 degrees so every blueprint can be rebuilt on the board.
// How the images are drawn (rot 0):
//   straight_* / stubby_*   diagonal "/" (thick or knobbed end top-right)
//   fork_*                  prongs up, stem down
//   arc_1 ">"   arc_2 hook  arc_3 ")"   arc_4 "∩"   arc_5 "S"
//   corner_1 "Γ"  corner_2 "^"  corner_3 curved "Γ"  corner_4 "7"  corner_5 zigzag
// so for straight/stubby sticks:  H = horizontal (end at +x), V = vertical (end up),
// D = "/" diagonal, B = "\" diagonal.

const H = 45, V = -45, D = 0, B = 90;
const P = (id, x, y, rot = 0, flip = false) => ({ id, x, y, rot, flip });

export const TEMPLATES = {
    staff: [
        [P('straight_1', 0, 0, H)],
        [P('straight_3', 0, 0, H)],
        [P('straight_5', 0, 0, H)]
    ],
    twin_swords: [
        [P('straight_1', 0, -1.5, H), P('straight_1', 0, 1.5, H)],
        [P('straight_3', 0, -1.5, H), P('straight_3', 0, 1.5, H)],
        [P('straight_1', 0, -1.5, H), P('straight_3', 0, 1.5, H)]
    ],
    nunchucks: [
        [P('stubby_1', -3.5, 0, H), P('stubby_1', 3.5, 0, H)],
        [P('stubby_1', -3, 0, H), P('stubby_1', 2, 2, B)],
        [P('stubby_1', -3.5, 0, H), P('stubby_2', 3.5, 0, H)]
    ],
    meteor_hammer: [
        [P('arc_5', -2.5, 0, H), P('stubby_3', 4, 0, H)],
        [P('corner_5', -2.5, 0, H), P('stubby_3', 4, 0, H)],
        [P('arc_5', -2.5, 0, H), P('stubby_2', 4, 0, H)]
    ],
    spear: [
        [P('straight_1', -2, 0, H), P('arc_1', 3.5, 0, 0)],
        [P('straight_3', -2, 0, H), P('corner_2', 3.5, 0, 90)],
        [P('straight_5', -2, 0, H), P('arc_1', 3.5, 0, 0)]
    ],
    trident: [
        [P('straight_1', -3, 0, H), P('fork_5', 3.5, 0, 90)],
        [P('straight_3', -3, 0, H), P('fork_5', 3.5, 0, 90)],
        [P('straight_1', -3, 0, H), P('fork_2', 3.5, 0, 90)]
    ],
    // sword-like weapons have the guard a quarter of the way along, so they
    // can't be confused with a hammer ("T": head at the very end) in any pose
    sword: [
        [P('straight_1', 1.5, 0, H), P('stubby_1', -0.8, 0, V)],
        [P('straight_3', 1.5, 0, H), P('stubby_5', -0.6, 0, V)],
        [P('straight_1', 1.5, 0, H), P('straight_4', -0.8, 0, V)],
        // "Y + I": a Y fork (stem = grip, prongs = guard) with the blade
        // laid in the crotch between the two prongs, sticking out past them
        [P('fork_1', -1.5, 0, 90), P('straight_1', 2.5, 0, H)],
        [P('fork_1', -1.5, 0, 90), P('straight_3', 2.5, 0, H)],
        [P('fork_4', -1.5, 0, 90), P('straight_1', 2.5, 0, H)]
    ],
    greatsword: [
        [P('straight_1', 2, -0.6, H), P('straight_3', 2, 0.6, H), P('stubby_1', -0.5, 0, V)],
        [P('straight_3', 1, 0, H), P('stubby_1', 5, 0, H), P('stubby_1', -1.5, 0, V)],
        [P('straight_3', 2, -0.6, H), P('straight_3', 2, 0.6, H), P('stubby_5', -0.4, 0, V)]
    ],
    // axe: blade clearly to one side of the handle (spear heads are centred)
    axe: [
        [P('straight_1', -1, 0, H), P('arc_3', 2.5, -2.8, 0)],
        [P('straight_1', -1, 0, H), P('stubby_2', 2.5, -2.6, V)],
        [P('straight_3', -1, 0, H), P('arc_3', 2.5, -2.8, 0)]
    ],
    hammer: [
        [P('straight_1', -1, 0, H), P('stubby_1', 3.5, 0, V)],
        [P('straight_3', -1, 0, H), P('stubby_3', 3.5, 0, V)],
        [P('straight_1', -1, 0, H), P('stubby_5', 3.5, 0, V)]
    ],
    bow: [
        [P('arc_3', 1, 0, 0), P('straight_4', -1, 0, V)],
        [P('arc_1', 1, 0, 0), P('straight_4', -1, 0, V)],
        [P('arc_3', 1, 0, 0), P('straight_4', -1, 0, V), P('straight_1', 1, 0, H)]
    ],
    slingshot: [
        [P('fork_1', 0, 0, 90)],
        [P('fork_2', 0, 0, 90)],
        [P('fork_4', 0, 0, 90)],
        // "U + I": a U-shaped arc with a handle stick below its bottom
        // (outside the curve, unlike a bow whose string spans the opening)
        [P('arc_4', 0, 0, -90), P('straight_1', -5.8, 0, H)],
        [P('arc_3', 0, 0, 180), P('straight_3', -4.8, 0, H)],
        [P('arc_4', 0, 0, -90), P('stubby_1', -4, 0, H)]
    ],
    pistol: [
        [P('corner_1', 0, 0, 0)],
        [P('corner_3', 0, 0, 0)],
        [P('stubby_1', 1, -1.5, H), P('stubby_1', -1.5, 1.5, V)]
    ],
    shotgun: [
        // short, fat double barrel (two short logs), so it can't pass for a rifle
        [P('stubby_1', 2, -0.9, H), P('stubby_1', 2, 0.9, H), P('stubby_1', -3, 2, D)],
        [P('stubby_2', 2, -0.9, H), P('stubby_2', 2, 0.9, H), P('stubby_1', -3, 2, D)],
        [P('stubby_1', 2, -0.9, H), P('stubby_1', 2, 0.9, H), P('stubby_2', -3, 2, D)]
    ],
    sniper_rifle: [
        [P('straight_1', 2.5, 0, H), P('stubby_1', -3.5, 2, D), P('straight_4', 1.5, -1.5, H)],
        [P('straight_3', 2.5, 0, H), P('stubby_2', -3.5, 2, D), P('straight_4', 1.5, -1.5, H)],
        [P('straight_1', 2.5, 0, H), P('stubby_1', -3.5, 2, D), P('stubby_1', 1, -1.5, H)]
    ],
    smg: [
        [P('corner_1', 0, 0, 0), P('stubby_1', 1.5, 2, V)],
        [P('corner_3', 0, 0, 0), P('stubby_1', 1.5, 2, V)],
        [P('corner_1', 0, 0, 0), P('stubby_4', 1.5, 2, V)]
    ],
    rifle: [
        [P('straight_1', 2.5, 0, H), P('stubby_1', -3.5, 2, D)],
        [P('straight_3', 2.5, 0, H), P('stubby_2', -3.5, 2, D)],
        [P('straight_5', 2.5, 0, H), P('stubby_1', -3.5, 2, D)]
    ],
    gatling_gun: [
        [P('straight_1', 1, -1.2, H), P('straight_1', 1, 0, H), P('straight_1', 1, 1.2, H), P('stubby_1', -3.5, 0, V)],
        [P('straight_3', 1, -1.2, H), P('straight_3', 1, 0, H), P('straight_3', 1, 1.2, H), P('stubby_5', -3.5, 0, V)],
        [P('straight_1', 1, -1.2, H), P('straight_3', 1, 0, H), P('straight_1', 1, 1.2, H), P('stubby_1', -3.5, 0, V)]
    ],
    shield: [
        [P('stubby_1', -1.8, 0, V), P('stubby_1', 0, 0, V), P('stubby_1', 1.8, 0, V)],
        [P('straight_3', -1.8, 0, V), P('straight_3', 0, 0, V), P('straight_3', 1.8, 0, V)],
        [P('stubby_2', -1, 0, V), P('stubby_2', 1, 0, V), P('stubby_1', 0, 0, H)]
    ],
    cheval: [
        [P('straight_1', 0, 0, H), P('straight_3', 0, 0, D), P('straight_3', 0, 0, B)],
        [P('straight_1', 0, 0, D), P('straight_1', 0, 0, B), P('stubby_1', 0, 0, H)],
        [P('straight_3', 0, 0, H), P('straight_1', 0, 0, D), P('straight_1', 0, 0, B)],
        // "xxx": a row of crossed short logs
        [P('stubby_1', -5, 0, D), P('stubby_1', -5, 0, B), P('stubby_1', 0, 0, D), P('stubby_1', 0, 0, B), P('stubby_1', 5, 0, D), P('stubby_1', 5, 0, B)],
        // "||||": a fence of four or more long sticks side by side, spaced
        // wider than a shield's tightly packed planks
        [P('straight_1', -3.3, 0, V), P('straight_1', -1.1, 0, V), P('straight_1', 1.1, 0, V), P('straight_1', 3.3, 0, V)],
        [P('straight_1', -4.4, 0, V), P('straight_1', -2.2, 0, V), P('straight_1', 0, 0, V), P('straight_1', 2.2, 0, V), P('straight_1', 4.4, 0, V)]
    ]
};

// Deterministic-able RNG (mulberry32) so training runs are reproducible.
export function makeRng (seed = 1234)
{
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Apply a global rotation/mirror to a whole arrangement.
export function transformArrangement (pieces, rotDeg, mirror, scale = 1)
{
    const a = rotDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return pieces.map(p => {
        const y0 = mirror ? -p.y : p.y;
        const x = p.x * scale, y = y0 * scale;
        return {
            id: p.id,
            x: x * c - y * s,
            y: x * s + y * c,
            rot: (mirror ? -p.rot : p.rot) + rotDeg,
            flip: mirror ? !p.flip : p.flip,
            scale: (p.scale || 1) * scale
        };
    });
}
