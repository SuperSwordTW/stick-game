// Persistent player/game state (inventory, crafted weapons, progress) plus
// localStorage save/load. Changes are broadcast through `bus` so the HUD can
// redraw.
import { Events } from 'phaser';
import { BRANCH_IDS, BRANCHES, randomBranchId } from './data/branches.js';
import { GEM_IDS } from './data/gems.js';

export const bus = new Events.EventEmitter();
const SAVE_KEY = 'zhizhi-save-v1';

let uidSeq = 1;

export function newState (chapter = 0)
{
    const branches = {};
    for (const id of BRANCH_IDS) branches[id] = 0;
    const gems = {};
    for (const id of GEM_IDS) gems[id] = 0;
    return {
        chapter,
        branches,
        pebbles: 0,
        arrows: 0,
        gems,
        weapons: [],          // { uid, id, similarity, grade, damage, gem }
        structures: [],       // un-placed chevals: { uid, hp, damage, grade }
        equipped: null,       // weapon uid
        everCrafted: [],
        flags: {}
    };
}

export const state = { current: newState() };

export function S () { return state.current; }

export function changed (what = 'all')
{
    bus.emit('state', what);
}

export function branchTotal (s = S())
{
    return Object.values(s.branches).reduce((a, b) => a + b, 0);
}

export function addBranch (id, n = 1)
{
    S().branches[id] += n;
    changed('branches');
}

// Spend n branches of any type, taking from the most plentiful first.
export function spendAnyBranches (n)
{
    const s = S();
    if (branchTotal(s) < n) return false;
    for (let i = 0; i < n; i++)
    {
        let best = null;
        for (const id of BRANCH_IDS) if (s.branches[id] > 0 && (!best || s.branches[id] > s.branches[best])) best = id;
        s.branches[best]--;
    }
    changed('branches');
    return true;
}

export function addWeapon (w)
{
    const s = S();
    const item = { uid: 'w' + Date.now().toString(36) + (uidSeq++), gem: null, ...w };
    s.weapons.push(item);
    if (!s.everCrafted.includes(w.id)) s.everCrafted.push(w.id);
    changed('weapons');
    return item;
}

export function weaponByUid (uid)
{
    return S().weapons.find(w => w.uid === uid) || null;
}

export function equipped ()
{
    return weaponByUid(S().equipped);
}

export function equip (uid)
{
    S().equipped = uid;
    changed('weapons');
}

export function removeWeapon (uid)
{
    const s = S();
    const i = s.weapons.findIndex(w => w.uid === uid);
    if (i < 0) return null;
    const [w] = s.weapons.splice(i, 1);
    if (s.equipped === uid) s.equipped = s.weapons[0]?.uid || null;
    changed('weapons');
    return w;
}

export function hasSave ()
{
    try { return !!localStorage.getItem(SAVE_KEY); }
    catch { return false; }
}

// The game is saved at the start of every chapter. The latest save is the
// current run (retry / restart); every chapter's start is also kept so the
// chapter select can replay any chapter reached so far.
const CHAPTERS_KEY = 'zhizhi-chapters-v1';

export function save (extra = {})
{
    try
    {
        const data = JSON.stringify({ ...S(), ...extra });
        localStorage.setItem(SAVE_KEY, data);
        const starts = chapterStarts();
        starts[S().chapter] = JSON.parse(data);
        localStorage.setItem(CHAPTERS_KEY, JSON.stringify(starts));
    }
    catch (e) { console.warn('save failed', e); }
}

function use (raw)
{
    if (!raw) return null;
    state.current = { ...newState(raw.chapter), ...raw, branches: migrateBranches(raw.branches) };
    changed();
    return state.current;
}

export function load ()
{
    try { return use(JSON.parse(localStorage.getItem(SAVE_KEY))); }
    catch { return null; }
}

// { chapterIndex: saved state at that chapter's start }
export function chapterStarts ()
{
    try
    {
        const starts = JSON.parse(localStorage.getItem(CHAPTERS_KEY)) || {};
        // saves from before the chapter select only hold the current run
        if (!Object.keys(starts).length)
        {
            const cur = JSON.parse(localStorage.getItem(SAVE_KEY));
            if (cur) starts[cur.chapter] = cur;
        }
        return starts;
    }
    catch { return {}; }
}

// highest chapter index the player has reached
export function unlockedChapter ()
{
    return Math.max(0, ...Object.keys(chapterStarts()).map(Number));
}

// Load the state saved at the start of chapter `idx` as the current run.
export function loadChapter (idx)
{
    const raw = chapterStarts()[idx];
    if (!raw) return null;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(raw)); } catch { /* ignore */ }
    return use(raw);
}

// Saves from before the hand-drawn branch art hold the old shape ids (stick,
// fork_y, ...): keep the count, but turn each one into a random new shape.
function migrateBranches (saved = {})
{
    const out = newState().branches;
    for (const [id, n] of Object.entries(saved))
    {
        if (BRANCHES[id]) out[id] += n;
        else for (let i = 0; i < n; i++) out[randomBranchId()]++;
    }
    return out;
}

export function clearSave ()
{
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
