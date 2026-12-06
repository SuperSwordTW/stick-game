// Monster stats. `anim` is the animation prefix from assets.js ANIMS
// (<anim>_move / _attack / _death, plus _charge for lizards).
// `scale` is the size relative to a normal monster of that kind; ART_SCALE
// below turns the hand-drawn frames (64 / 96 / 128 px) into that size.
//
// prefers: what the monster goes after first
//   'camp'       straight for the carpenter's house
//   'player'     Zhizhi if he's within aggro range, else camp
//   'structure'  barricades / pedestals first (beavers gnaw wood)
export const MONSTERS = {
    termite: {
        name: '白蟻', anim: 'termite', hp: 24, speed: 58, dmg: 4, cd: 900, range: 24, radius: 16,
        structMult: 2, prefers: 'camp', aggro: 110, scale: 1
    },
    ant: {
        name: '蟻兵', anim: 'ant', hp: 18, speed: 75, dmg: 3, cd: 800, range: 22, radius: 14,
        structMult: 1.5, prefers: 'player', aggro: 260, scale: 0.9
    },
    woodpecker: {
        name: '啄木鳥', anim: 'woodpecker', hp: 18, speed: 92, dmg: 5, cd: 700, range: 24, radius: 16,
        structMult: 1.5, prefers: 'player', aggro: 320, flying: true, scale: 1
    },
    beaver: {
        name: '河狸', anim: 'beaver', hp: 48, speed: 66, dmg: 7, cd: 1000, range: 28, radius: 20,
        structMult: 3, prefers: 'structure', aggro: 80, scale: 1
    },
    lizard: {
        name: '噴火蜥蜴', anim: 'lizard', hp: 58, speed: 46, dmg: 4, cd: 2600, range: 110, radius: 20,
        structMult: 1.5, prefers: 'camp', aggro: 170, scale: 1, breath: { charge: 1000, duration: 900, ticks: 4, burn: true }
    },
    giant_beaver: {
        name: '巨型河狸（小頭目）', anim: 'beaver', hp: 420, speed: 55, dmg: 15, cd: 1100, range: 46, radius: 34,
        structMult: 3, prefers: 'structure', aggro: 140, scale: 1.9, boss: 'mini', gemChance: 0.5
    },
    queen: {
        name: '蟻后（頭目）', anim: 'queen', hp: 1300, speed: 24, dmg: 16, cd: 1400, range: 70, radius: 52,
        structMult: 2, prefers: 'camp', aggro: 200, scale: 1.25, boss: 'boss', gemChance: 1, dropsManual: true,
        eggs: { every: 6000, count: 3, hatch: 2600 }
    },
    inferno_lizard: {
        name: '煉獄蜥蜴（頭目）', anim: 'lizard', hp: 1900, speed: 34, dmg: 9, cd: 2200, range: 190, radius: 44,
        structMult: 2, prefers: 'camp', aggro: 260, scale: 2.3, boss: 'boss', gemChance: 0.6, tint: 0xff9a7a,
        breath: { charge: 900, duration: 1200, ticks: 6, burn: true }
    },

    // ---- chapter bosses (art in public/assets/monsters/boss) ----------------
    // Chapter 2: chews through barricades and towers; every so often it stops
    // and farts, leaving a white cloud behind it that slows and hurts Zhizhi.
    caterpillar: {
        name: '毛毛蟲（頭目）', anim: 'caterpillar', hp: 700, speed: 40, dmg: 12, cd: 1100, range: 40, radius: 34,
        structMult: 3, prefers: 'structure', aggro: 160, scale: 1, boss: 'boss', gemChance: 0.6,
        fart: { every: 7000, near: 260, cloudR: 80, lasts: 5500, dps: 6, slow: 0.5 }
    },
    // Chapter 3, phase 1: a cocoon that lands near the camp and never moves.
    // It cracks as it is hit (one art frame per stage). Break it before `hatch`
    // ms and the butterfly comes out weakened; otherwise it hatches at full HP.
    cocoon: {
        name: '巨繭（頭目）', anim: 'cocoon', hp: 520, speed: 0, dmg: 0, cd: 99999, range: 0, radius: 36,
        structMult: 1, prefers: 'camp', aggro: 0, scale: 1, boss: 'boss', gemChance: 0,
        cocoon: { hatch: 25000, into: 'butterfly', weakened: 0.6 }, spawnR: [380, 460], upright: true
    },
    // Chapter 3, phase 2: flies over walls, keeps its distance and alternates a
    // spread of poison darts with poison dust patches dropped around Zhizhi.
    butterfly: {
        name: '蝴蝶（頭目）', anim: 'butterfly', hp: 1300, speed: 70, dmg: 9, cd: 2300, range: 210, radius: 40,
        structMult: 1.5, prefers: 'player', aggro: 520, flying: true, scale: 1, boss: 'boss', gemChance: 1, dropsManual: true,
        darts: { count: 3, spread: 0.32, speed: 300, poison: 3000 },
        dust: { count: 3, r: 52, lasts: 3800, dps: 8, poison: 2500 }
    },
    // Chapter 4: pincer strikes up close; every `sting.every` ms, with its target
    // in reach, it raises its tail, marks a spot in front of it and stings it
    // there (the 4th art frame): heavy and poisonous, but it can be dodged.
    scorpion: {
        name: '蠍子（頭目）', anim: 'scorpion', hp: 2000, speed: 40, dmg: 14, cd: 1300, range: 46, radius: 44,
        structMult: 2.5, prefers: 'camp', aggro: 260, scale: 1, boss: 'boss', gemChance: 0.8,
        sting: { every: 5200, reach: 95, near: 150, r: 50, dmg: 30, poison: 4000 }
    }
};

// Frame size -> on-screen size for each animation set, chosen so the new art
// is about as big as the old sprites (a termite is ~45 px across).
export const ART_SCALE = { termite: 0.75, ant: 0.75, woodpecker: 0.8, beaver: 0.62, lizard: 0.55, queen: 0.95,
    caterpillar: 0.8, cocoon: 0.75, butterfly: 0.8, scorpion: 0.85 };
