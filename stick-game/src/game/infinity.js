// Infinity mode (unlocked by clearing the last chapter): one endless night.
// Waves are generated on the fly and keep getting harder: more monsters, new
// kinds joining in, tougher, harder-hitting and faster ones, and a boss every
// BOSS_EVERY waves. The best wave reached is kept per difficulty.
import { CHAPTERS } from './data/chapters.js';
import { loadInfinity } from './state.js';
import { difficulty } from './difficulty.js';

export const PREP_TIME = 45000;     // ms to get ready before the first wave
export const WAVE_BREAK = 12000;    // ms between waves
export const REFILL_EVERY = 3;      // trees and pebbles grow back every N waves
const BOSS_EVERY = 5;
const BOSSES = ['caterpillar', 'giant_beaver', 'butterfly', 'queen', 'scorpion', 'inferno_lizard'];

// The chapter definition Game uses while in infinity mode.
export const INFINITY = {
    title: '無限模式', num: '無限', name: '無限模式',
    infinite: true,
    campHp: 500,
    hpScale: 1.6,          // starts as tough as the last chapter
    unlockTurrets: true,
    unlockGuns: true,
    quests: [],
    waves: []
};

// How much stronger every monster of wave n (1, 2, 3 ...) is.
export function waveBoost (n)
{
    const k = n - 1;
    return {
        hp: 1 + 0.12 * k,                       // +12% HP a wave
        dmg: 1 + 0.06 * k,                      // +6% damage a wave
        speed: Math.min(1.5, 1 + 0.02 * k)      // +2% speed a wave, up to +50%
    };
}

// Wave n as a list of groups, like the chapter waves in chapters.js.
export function makeWave (n)
{
    const spread = Math.max(9000, 20000 - n * 600);   // the whole wave arrives faster and faster
    const group = (type, count, delay = 0) => count > 0 && { type, count, every: Math.round(spread / count), delay };
    const wave = [
        group('termite', Math.min(24, 6 + 2 * n)),
        group('woodpecker', n >= 2 ? Math.min(14, 1 + Math.floor(n / 2)) : 0, 2000),
        group('beaver', n >= 3 ? Math.min(8, Math.floor(n / 3)) : 0, 3000),
        group('lizard', n >= 4 ? Math.min(8, Math.floor((n - 1) / 3)) : 0, 5000),
        group('ant', n >= 6 ? Math.min(14, Math.floor(n / 2)) : 0, 4000)
    ];
    if (n % BOSS_EVERY === 0)
    {
        const i = n / BOSS_EVERY - 1;
        // after a full round of bosses, they come two at a time
        wave.unshift({ type: BOSSES[i % BOSSES.length], count: 1 + Math.floor(i / BOSSES.length), every: 4000, delay: 1500 });
    }
    return wave.filter(Boolean);
}

// ---------------------------------------------------------- best record
const BEST_KEY = 'zhizhi-infinity-best';

function bests ()
{
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; }
    catch { return {}; }
}

export function bestWave (d = difficulty())
{
    return bests()[d] || 0;
}

// Record `waves` cleared; returns true if it is a new best.
export function recordWaves (waves, d = difficulty())
{
    const b = bests();
    if (waves <= (b[d] || 0)) return false;
    b[d] = waves;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* kept nowhere */ }
    return true;
}

// Start (or restart) an infinity run from the state saved at the final dawn.
export function startInfinity (scene)
{
    const fromSave = loadInfinity(CHAPTERS.length - 1);
    scene.scene.start('Game', { fromSave, infinite: true });
}
