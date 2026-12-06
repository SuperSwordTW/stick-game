// Tutorial guidance: for the quest the player should do next, works out the
// concrete next step (hint text), where to go in the world (targets) and
// what to highlight inside the crafting bench (bench.focus).
//
//   { questId, step, targets: [{ x, y, r, label }], bench: { focus, weapon, hint } }
//
// bench.focus: 'craft' | 'gem' | 'close' | null
// keys: the buttons this step needs pressed ('E', 'R', 'Tab', '1-9', 'LMB' ...):
// the HUD shows them as pulsing keycaps. Leave them out while the player still
// has to walk somewhere first.
// Weapon names and key names in step text are wrapped in {braces} so the UI
// highlights them.
import { S, branchTotal, equipped } from '../state.js';
import { WEAPONS, FAMILIES } from '../data/weapons.js';
import { TEMPLATES } from '../data/templates.js';
import { GEM_IDS } from '../data/gems.js';
import { PEDESTAL_COST } from './Workshop.js';


const dist = (g, o) => Math.hypot(o.x - g.player.x, o.y - g.player.y);
const byDist = (g, list) => list.slice().sort((a, b) => dist(g, a) - dist(g, b));

const NEAR = 100;   // a little over the interaction range (Game.nearestInteractable)
const benchTarget = (g) => ({ x: g.bench.x, y: g.bench.y + 10, r: 46, label: '[E] 工作臺' });

// nearest branch pickups on the ground, else the nearest tree that still has branches
function branchSources (g, max = 3)
{
    const drops = byDist(g, g.pickups.filter(p => p.kind === 'branch').map(p => ({ x: p.spr.x, y: p.spr.y })));
    if (drops.length) return { targets: drops.slice(0, max).map((d, i) => ({ ...d, r: 18, label: i === 0 ? '樹枝' : '' })), fromTrees: false };
    const tree = byDist(g, g.trees.filter(t => t.left > 0))[0];
    return { targets: tree ? [{ x: tree.x, y: tree.y, r: 40, label: '[E] 搖樹' }] : [], fromTrees: true };
}

function gatherBranches (g, need, why)
{
    const have = branchTotal();
    const src = branchSources(g);
    let how = '走過去撿起地上的樹枝', keys = [];
    if (src.fromTrees)
    {
        const t = src.targets[0];
        const near = t && dist(g, { x: t.x, y: t.y - 20 }) < 80;
        how = near ? '按 {E} 搖樹，把樹枝搖下來' : '走到樹旁邊：搖樹（{E}）會掉樹枝';
        if (near) keys = ['E'];
    }
    return { step: `${how}（${have}/${need}）${why}`.trim(), targets: src.targets, keys };
}

const blueprintSize = (id) => TEMPLATES[id]?.[0]?.length ?? 2;

// Shape hints for weapons the player can't be expected to guess. The HUD and
// the bench show a picture of the blueprint (`shape`) next to the text.
export const SHAPE_HINTS = {
    cheval: '{拒馬}長得像「＊」：兩根樹枝交叉成 X，再加一根橫的穿過中間。'
};

// "make a <weapon> at the bench": gather enough branches first, then go to the
// bench. With a family (FAMILIES.sword ...) any of its weapons counts; the
// family's main weapon is the shape the tutorial points at.
function craftAtBench (g, weapon, family = null)
{
    const main = family ? family.main : weapon;
    const accept = family ? family.ids : [weapon];
    const name = family ? family.name : WEAPONS[weapon].name;
    const need = blueprintSize(main);
    const shape = SHAPE_HINTS[main] ? main : null;
    const tip = shape ? '\n' + SHAPE_HINTS[main] : '';
    if (branchTotal() < need)
    {
        const r = gatherBranches(g, need, `來做{${name}}`);
        return { ...r, step: r.step + tip, shape };
    }
    return {
        step: `到工作臺（{E}）拼出{${name}}` + tip,
        targets: [benchTarget(g)],
        keys: dist(g, g.bench) < NEAR ? ['E'] : [],
        shape,
        bench: { focus: 'craft', weapon: main, accept, name, shape }
    };
}

const GUIDES = {
    // ---------------------------------------------------------- chapter 1
    repair: (g) => {
        if (branchTotal() < 3) return gatherBranches(g, 3, '來修補自己');
        return { step: '按 {R} 用 3 根樹枝修補裂開的身體', targets: [], keys: ['R'] };
    },
    craft_sword: (g) => craftAtBench(g, 'sword', FAMILIES.sword),
    first_fight: (g) => {
        const e = g.enemies.find(en => en.alive && en.firstFight);
        if (!e) return { step: '有東西來了……準備好！', targets: [] };
        return { step: '用滑鼠瞄準，按{左鍵}攻擊！', targets: [{ x: e.x, y: e.y, r: 34, label: '攻擊！' }], keys: ['LMB'] };
    },
    go_home: (g) => ({
        step: '跑回老木匠家旁邊的營火',
        targets: [{ x: g.campfire.x, y: g.campfire.y + 10, r: 44, label: '營火' }]
    }),

    // ---------------------------------------------------------- chapter 2
    build_cheval: (g) => {
        if (!S().structures.length) return craftAtBench(g, 'cheval');
        if (!g.build) return { step: '按 {B} 進入建造模式', targets: [], keys: ['B'] };
        if (g.build.type !== 'cheval') return { step: '按 {1} 選擇拒馬', targets: [], keys: ['1'] };
        return { step: '在小木偶附近{點一下}放置（{R} 旋轉）', targets: [], keys: ['LMB', 'R'] };
    },
    craft_slingshot: (g) => craftAtBench(g, 'slingshot'),
    gather_pebbles: (g) => {
        const nodes = g.pebbleNodes.map(n => ({ x: n.x, y: n.y }))
            .concat(g.pickups.filter(p => p.kind === 'pebble').map(p => ({ x: p.spr.x, y: p.spr.y })));
        const near = byDist(g, nodes).slice(0, 3).map((n, i) => ({ ...n, r: 20, label: i === 0 ? '石頭' : '' }));
        return { step: `走過石頭就能撿起來（${S().pebbles}/10）`, targets: near };
    },

    // ---------------------------------------------------------- chapter 3
    build_pedestal: (g) => {
        if (!g.build)
        {
            if (branchTotal() < PEDESTAL_COST) return gatherBranches(g, PEDESTAL_COST, '來蓋塔台');
            return { step: '按 {B} 進入建造模式', targets: [], keys: ['B'] };
        }
        if (g.build.type !== 'pedestal') return { step: '按 {2} 選擇塔台', targets: [], keys: ['2'] };
        return { step: '在小木偶附近{點一下}放置塔台', targets: [], keys: ['LMB'] };
    },
    mount_weapon: (g) => {
        const w = equipped();
        if (!S().weapons.some(x => WEAPONS[x.id].kind !== 'structure'))
        {
            // any weapon can go on a turret: point at a sword, but accept them all
            const r = craftAtBench(g, 'sword', FAMILIES.sword);
            if (r.bench) Object.assign(r.bench, { name: '武器', accept: Object.keys(WEAPONS).filter(id => WEAPONS[id].kind !== 'structure') });
            return r;
        }
        if (!w || WEAPONS[w.id].kind === 'structure') return { step: '先裝備一把武器（數字鍵 {1-9} 或滑鼠滾輪）', targets: [], keys: ['1-9'] };
        const p = byDist(g, g.pedestals.filter(pd => !pd.destroyed && !pd.weapon))[0];
        if (!p) return { step: '蓋一座空的塔台（{B}）來裝武器', targets: [], keys: ['B'] };
        return { step: `站在塔台旁邊按 {E}，裝上你的{${WEAPONS[w.id].name}}`, targets: [{ x: p.x, y: p.y, r: 36, label: '[E] 裝上' }], keys: dist(g, p) < NEAR ? ['E'] : [] };
    },

    // ---------------------------------------------------------- chapter 4
    craft_pistol: (g) => craftAtBench(g, 'pistol', FAMILIES.gun),
    socket_gem: (g) => {
        const s = S();
        if (!GEM_IDS.some(id => s.gems[id])) return { step: '需要一顆寶石：頭目有機會掉落', targets: [] };
        const w = equipped();
        if (w && WEAPONS[w.id].kind === 'melee' && !w.gem)
        {
            return { step: '按 {Tab} 打開背包 →「寶石」，鑲到手上的武器', targets: [], keys: ['Tab'], bench: { focus: 'gem', hint: '辨識出近戰武器後，點寶石格就能鑲寶石。' } };
        }
        const melee = s.weapons.find(x => WEAPONS[x.id].kind === 'melee' && !x.gem);
        if (melee) return { step: '先裝備一把沒鑲寶石的近戰武器（{1-9} / 滾輪）', targets: [], keys: ['1-9'] };
        const r = craftAtBench(g, 'sword', FAMILIES.sword);
        r.step = '寶石只能鑲在近戰武器上。' + r.step;
        r.bench = { focus: 'gem', hint: '拼出近戰武器並辨識後，點寶石格鑲寶石。' };
        return r;
    }
};

// The guide for whatever the player should do right now (day phase only).
export function questGuide (g)
{
    if (!g?.player || g.phase !== 'day' || !g.quests.length) return null;
    const seq = g.chapter.script === 'chapter1';
    const open = g.quests.filter(q => !q.done);
    // quests whose condition is already met will tick off as soon as the
    // world runs again (e.g. right after repairing inside the bench)
    if (!open.length)
    {
        if (seq) return null;
        return {
            questId: null,
            step: '任務都完成了！夜晚馬上就來，快做好準備（按 {N} 立刻開始）',
            targets: [],
            keys: ['N'],
            bench: { focus: 'close' }
        };
    }
    const next = open.find(q => !q.check(g));
    if (!next || (seq && open[0] !== next))
    {
        return { questId: open[0].id, pending: true, step: '完成了！離開工作臺繼續。', targets: [], bench: { focus: 'close' } };
    }
    const fn = GUIDES[next.id];
    const r = fn ? fn(g) : { step: '', targets: [] };
    return { questId: next.id, step: r.step, targets: r.targets || [], keys: r.keys || [], bench: r.bench || null, shape: r.shape || null };
}
