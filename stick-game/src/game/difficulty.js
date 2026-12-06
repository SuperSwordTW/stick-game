// Difficulty setting: 'easy' (the original tuning) or 'hard'. Chosen in the
// chapter select and remembered between visits. Read once per chapter start
// (Game) and per monster spawn (Enemy), so changing it never alters a chapter
// that is already running.
import { MONSTERS } from './data/monsters.js';

export const DIFFICULTIES = {
    easy: {
        label: '簡單',
        desc: '正常的難度',
        hp: 1, dmg: 1, speed: 1, cd: 1, count: 1, campHp: 1,
        knockback: true
    },
    hard: {
        label: '困難',
        desc: '怪物更多、更硬、更痛、更快，也不會被擊退；木匠的家更脆弱',
        hp: 1.6,       // monster HP
        dmg: 1.5,      // every hit, breath, dart, cloud, dust and sting
        speed: 1.15,   // move speed
        cd: 0.8,       // time between attacks / boss specials
        count: 1.4,    // basic monsters per wave (bosses stay at their count)
        campHp: 0.5,   // carpenter's house HP
        knockback: false   // hits (and the water gem) never push monsters back
    }
};

const KEY = 'zhizhi-difficulty';
let current = 'easy';
try { if (DIFFICULTIES[localStorage.getItem(KEY)]) current = localStorage.getItem(KEY); }
catch { /* no storage: stay on easy */ }

export function difficulty () { return current; }
export function diff () { return DIFFICULTIES[current]; }

export function setDifficulty (id)
{
    if (!DIFFICULTIES[id]) return;
    current = id;
    try { localStorage.setItem(KEY, id); } catch { /* kept for this session */ }
}

// A monster's stats with the current difficulty applied. `boost` adds more
// on top (infinity mode's per-wave { dmg, speed } multipliers).
export function monsterDef (type, boost = null)
{
    const base = MONSTERS[type];
    const d = diff();
    const dmg = d.dmg * (boost?.dmg ?? 1);
    const speed = d.speed * (boost?.speed ?? 1);
    if (dmg === 1 && speed === 1 && d.cd === 1 && d.hp === 1) return base;
    const def = {
        ...base,
        hp: base.hp * d.hp,
        dmg: Math.round(base.dmg * dmg),
        speed: base.speed * speed,
        cd: base.cd * d.cd
    };
    if (base.fart) def.fart = { ...base.fart, dps: base.fart.dps * dmg, every: base.fart.every * d.cd };
    if (base.dust) def.dust = { ...base.dust, dps: base.dust.dps * dmg };
    if (base.sting) def.sting = { ...base.sting, dmg: Math.round(base.sting.dmg * dmg), every: base.sting.every * d.cd };
    if (base.eggs) def.eggs = { ...base.eggs, every: base.eggs.every * d.cd };
    return def;
}

// How many of a wave group spawn.
export function waveCount (type, count)
{
    return MONSTERS[type].boss ? count : Math.round(count * diff().count);
}
