// Persistent player/game state (inventory, crafted weapons, progress) plus
// localStorage save/load. Changes are broadcast through `bus` so the HUD can
// redraw.
import { Events } from 'phaser';
import { BRANCH_IDS, BRANCHES, randomBranchId } from './data/branches.js';
import { GEM_IDS } from './data/gems.js';
import { DEV_MODE } from './dev.js';

export const bus = new Events.EventEmitter();
// Dev mode keeps its own saves, so chapters opened through it never count as
// reached in a normal game. (v2: v1 saves were polluted by dev-mode unlocks.)
const KEY_SUFFIX = DEV_MODE ? '-dev' : '';
const SAVE_KEY = 'zhizhi-save-v2' + KEY_SUFFIX;

// Storage that can't lose progress mid-session: every write is kept in memory
// too, and reads prefer it, so finishing a chapter always unlocks and opens the
// next one even when the browser refuses to store it (storage full, private
// mode ...). Then it is only lost on reload, with a warning in the console.
const mem = {};
const LEGACY_KEYS = ['zhizhi-save-v1', 'zhizhi-chapters-v1', 'zhizhi-unlocked-v1'];
function store (key, value)
{
    mem[key] = value;
    try { localStorage.setItem(key, value); return; }
    catch { /* full? retry once after freeing what we no longer use */ }
    try
    {
        for (const k of LEGACY_KEYS) localStorage.removeItem(k);
        localStorage.setItem(key, value);
    }
    catch (e) { console.warn(`save: the browser refused to store ${key}; progress is kept until the page is reloaded`, e); }
}
function fetchKey (key)
{
    if (key in mem) return mem[key];
    try { return localStorage.getItem(key); }
    catch { return null; }
}
function drop (key)
{
    delete mem[key];
    try { localStorage.removeItem(key); } catch { /* ignore */ }
}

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
    return !!fetchKey(SAVE_KEY);
}

// The game is saved at the start of every chapter. The latest save is the
// current run (retry / restart); every chapter's start is also kept so the
// chapter select can replay any chapter reached so far.
//
// progress: true when a chapter was just cleared (dawn) and this is the next
// chapter's start. Starts saved for chapters after it come from an older run
// (the player went back and replayed an earlier chapter): they don't have what
// was won since (gems, weapons ...), so they are dropped. Those chapters stay
// unlocked and continue from this newer start (see loadChapter).
const CHAPTERS_KEY = 'zhizhi-chapters-v2' + KEY_SUFFIX;
const UNLOCK_KEY = 'zhizhi-unlocked-v2' + KEY_SUFFIX;

export function save (extra = {}, { progress = false } = {})
{
    // reaching a chapter unlocks it even if the rest of the save goes wrong
    store(UNLOCK_KEY, String(Math.max(S().chapter, unlockedChapter())));
    try
    {
        const data = JSON.stringify({ ...S(), ...extra });
        store(SAVE_KEY, data);
        const starts = chapterStarts();
        const ch = S().chapter;
        starts[ch] = JSON.parse(data);
        if (progress) for (const k of Object.keys(starts)) if (Number(k) > ch) delete starts[k];
        store(CHAPTERS_KEY, JSON.stringify(starts));
    }
    catch (e) { console.warn('save failed', e); }
}

// chapter the current run is on (the last save), or null
export function currentChapter ()
{
    try { return JSON.parse(fetchKey(SAVE_KEY))?.chapter ?? null; }
    catch { return null; }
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
    try { return use(JSON.parse(fetchKey(SAVE_KEY))); }
    catch { return null; }
}

// { chapterIndex: saved state at that chapter's start }
export function chapterStarts ()
{
    try
    {
        const starts = JSON.parse(fetchKey(CHAPTERS_KEY)) || {};
        // saves from before the chapter select only hold the current run
        if (!Object.keys(starts).length)
        {
            const cur = JSON.parse(fetchKey(SAVE_KEY));
            if (cur) starts[cur.chapter] = cur;
        }
        return starts;
    }
    catch { return {}; }
}

// highest chapter index the player has reached
export function unlockedChapter ()
{
    let stored = 0;
    stored = Number(fetchKey(UNLOCK_KEY)) || 0;
    return Math.max(0, stored, ...Object.keys(chapterStarts()).map(Number));
}

// Load the state saved at the start of chapter `idx` as the current run.
// A chapter that was reached but whose start was dropped (see save) continues
// from the latest earlier start, so nothing won since is lost.
export function loadChapter (idx)
{
    const starts = chapterStarts();
    let raw = starts[idx];
    if (!raw && idx <= unlockedChapter())
    {
        const prev = Math.max(-1, ...Object.keys(starts).map(Number).filter(k => k < idx));
        if (prev >= 0) raw = { ...starts[prev], chapter: idx, world: starts[prev].world };
    }
    if (!raw) return null;
    store(SAVE_KEY, JSON.stringify(raw));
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
    drop(SAVE_KEY);
}

// ---------------------------------------------------------------- infinity
// Clearing the last chapter unlocks infinity mode and keeps what the player
// had at that dawn (weapons, materials, the camp's structures): every infinity
// run starts from a fresh copy of it. Never touches the chapter saves.
const INFINITY_KEY = 'zhizhi-infinity-v1' + KEY_SUFFIX;

export function saveInfinityStart (extra = {})
{
    try { store(INFINITY_KEY, JSON.stringify({ ...S(), ...extra })); }
    catch (e) { console.warn('infinity save failed', e); }
}

export function infinityUnlocked ()
{
    return DEV_MODE || !!fetchKey(INFINITY_KEY);
}

// Make the infinity start the current state. Returns true if it came with a
// saved world (false: dev mode before any clear, a fresh state).
export function loadInfinity (chapter)
{
    let raw = null;
    try { raw = JSON.parse(fetchKey(INFINITY_KEY)); } catch { /* none */ }
    if (!raw) { state.current = newState(chapter); changed(); return false; }
    use({ ...raw, chapter });
    return !!raw.world;
}
