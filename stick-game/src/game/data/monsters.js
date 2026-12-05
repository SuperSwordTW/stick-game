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
    }
};

// Frame size -> on-screen size for each animation set, chosen so the new art
// is about as big as the old sprites (a termite is ~45 px across).
export const ART_SCALE = { termite: 0.75, ant: 0.75, woodpecker: 0.8, beaver: 0.62, lizard: 0.55, queen: 0.95 };
