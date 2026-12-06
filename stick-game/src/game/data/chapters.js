// Chapters: quests, unlocks and enemy waves.
// Quest `check(game)` is polled every frame while the quest is active.
// A wave is a list of groups: { type, count, every (ms between spawns), delay (ms) }
// Enemy HP = base HP x chapter hpScale x (1 + WAVE_HP_STEP x wave index);
// bosses skip the per-wave step (see Game.nextWave).

import { FAMILIES } from './weapons.js';

// Quest text: wrap a weapon name or a key in {braces} to highlight it in the HUD.
const crafted = (id) => (g) => g.state.everCrafted.includes(id);
const craftedAny = (ids) => (g) => ids.some(id => g.state.everCrafted.includes(id));

// +8% HP for basic mobs per wave within a chapter (wave 5 = +32%)
export const WAVE_HP_STEP = 0.08;

export const CHAPTERS = [
    {
        title: '第一章　甦醒', num: '第一章', name: '甦醒',
        script: 'chapter1',
        campHp: 500,
        hpScale: 1,
        blueprints: ['sword'],
        quests: [
            { id: 'repair', text: '搖樹（{E}）收集樹枝，再按 {R} 修補自己', check: (g) => g.state.flags.repaired },
            { id: 'craft_sword', text: '到工作臺做一把{劍}保護自己（{劍}、{大劍}、{雙劍}都可以）', check: craftedAny(FAMILIES.sword.ids) },
            { id: 'first_fight', text: '打倒怪物！', check: (g) => g.state.flags.firstFightWon },
            { id: 'go_home', text: '跑回老木匠的家', check: (g) => g.distToCamp() < 150 }
        ],
        waves: [
            [{ type: 'termite', count: 9, every: 2000 }]
        ]
    },
    {
        title: '第二章　防線', num: '第二章', name: '防線',
        campHp: 500,
        hpScale: 1.15,
        blueprints: ['cheval', 'slingshot', 'bow'],
        quests: [
            { id: 'build_cheval', text: '做一個{拒馬}並放置（{B}）', check: (g) => g.state.flags.placedCheval },
            { id: 'craft_slingshot', text: '做一把{彈弓}', check: crafted('slingshot') },
            { id: 'gather_pebbles', text: '收集 10 顆石頭當彈藥', check: (g) => g.state.pebbles >= 10 }
        ],
        waves: [
            [{ type: 'termite', count: 8, every: 1800 }, { type: 'woodpecker', count: 2, every: 4000, delay: 6000 }],
            [{ type: 'termite', count: 8, every: 1500 }, { type: 'woodpecker', count: 4, every: 2500, delay: 3000 }],
            [{ type: 'caterpillar', count: 1, every: 0, delay: 2000 }, { type: 'termite', count: 6, every: 2000 }, { type: 'woodpecker', count: 4, every: 3000, delay: 6000 }]
        ]
    },
    {
        title: '第三章　塔台', num: '第三章', name: '塔台',
        campHp: 500,
        hpScale: 1.35,
        blueprints: [],
        unlockTurrets: true,
        quests: [
            { id: 'build_pedestal', text: '蓋一座塔台（{B}）', check: (g) => g.pedestals.length > 0 },
            { id: 'mount_weapon', text: '把武器裝到塔台上（{E}）', check: (g) => g.pedestals.some(p => p.weapon) }
        ],
        waves: [
            [{ type: 'termite', count: 10, every: 1400 }, { type: 'woodpecker', count: 3, every: 3000, delay: 5000 }],
            [{ type: 'termite', count: 10, every: 1200 }, { type: 'woodpecker', count: 5, every: 2200, delay: 3000 }],
            [{ type: 'woodpecker', count: 6, every: 1800 }, { type: 'termite', count: 12, every: 1000, delay: 2000 }],
            [{ type: 'termite', count: 10, every: 1200 }, { type: 'woodpecker', count: 4, every: 2500, delay: 2000 }, { type: 'beaver', count: 2, every: 4000, delay: 4000 }, { type: 'lizard', count: 2, every: 5000, delay: 6000 }],
            [{ type: 'cocoon', count: 1, every: 0, delay: 1500 }, { type: 'termite', count: 6, every: 2000, delay: 3000 }, { type: 'woodpecker', count: 4, every: 3000, delay: 8000 }]
        ]
    },
    {
        title: '第四章　寶石與槍', num: '第四章', name: '寶石與槍',
        campHp: 500,
        hpScale: 1.6,
        blueprints: ['pistol'],
        unlockGuns: true,
        // the gem quest needs a gem in hand: the only boss with one comes in the
        // last wave, and a fresh start (or one already socketed) has none
        startGem: true,
        quests: [
            { id: 'craft_pistol', text: '做一把{槍}（{手槍}或任何一種槍都可以）', check: craftedAny(FAMILIES.gun.ids) },
            { id: 'socket_gem', text: '把寶石鑲到近戰武器上', check: (g) => g.state.flags.socketed }
        ],
        waves: [
            [{ type: 'termite', count: 10, every: 1200 }, { type: 'woodpecker', count: 4, every: 2500, delay: 3000 }],
            [{ type: 'termite', count: 12, every: 1000 }, { type: 'woodpecker', count: 6, every: 1800, delay: 2000 }],
            [{ type: 'termite', count: 10, every: 1100 }, { type: 'woodpecker', count: 5, every: 2000, delay: 2000 }, { type: 'beaver', count: 1, every: 0, delay: 5000 }],
            [{ type: 'giant_beaver', count: 1, every: 0 }, { type: 'termite', count: 8, every: 1200 }, { type: 'woodpecker', count: 4, every: 2500, delay: 2000 }, { type: 'beaver', count: 3, every: 3000, delay: 3000 }, { type: 'lizard', count: 3, every: 4000, delay: 5000 }],
            [{ type: 'scorpion', count: 1, every: 0, delay: 1500 }, { type: 'termite', count: 8, every: 1500, delay: 3000 }, { type: 'woodpecker', count: 5, every: 2500, delay: 5000 }, { type: 'beaver', count: 2, every: 4000, delay: 7000 }, { type: 'lizard', count: 2, every: 5000, delay: 9000 }]
        ],
    }
];
