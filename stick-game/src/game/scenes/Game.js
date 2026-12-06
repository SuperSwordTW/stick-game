import { Scene, Math as PMath, Input, Textures } from 'phaser';
import { Combat } from '../systems/Combat.js';
import { BossFx } from '../systems/BossFx.js';
import { Enemy } from '../systems/Enemy.js';
import { Player } from '../systems/Player.js';
import { Barricade, Pedestal, Camp, placeTowerArt } from '../systems/Structures.js';
import { CHAPTERS, WAVE_HP_STEP } from '../data/chapters.js';
import { MONSTERS, ART_SCALE } from '../data/monsters.js';
import { BRANCHES, TREES, randomBranchId } from '../data/branches.js';
import { WEAPONS } from '../data/weapons.js';
import { GEMS, GEM_IDS } from '../data/gems.js';
import { makeRng } from '../data/templates.js';
import { chevalTexture } from '../ui/buildArt.js';
import { questGuide } from '../systems/QuestGuide.js';
import { S, bus, changed, equip, equipped, removeWeapon, save, saveInfinityStart, spendAnyBranches, branchTotal } from '../state.js';
import { repairSelf, repairCamp, CAMP_REPAIR_COST, PEDESTAL_COST } from '../systems/Workshop.js';
import { FONT } from '../ui/widgets.js';
import { diff, waveCount } from '../difficulty.js';
import { INFINITY, PREP_TIME, WAVE_BREAK, REFILL_EVERY, makeWave, waveBoost, bestWave, recordWaves } from '../infinity.js';

const WORLD_W = 2400, WORLD_H = 1800;
const CAMP_X = 1200, CAMP_Y = 860;
// shown once chapter 1 starts, before Zhizhi drops off the windowsill
const INTRO_STORY = ['在老木匠消失的那晚，小木偶從窗台掉了出來。'];
const NIGHT_COUNTDOWN = 10000;   // ms from finishing the day's quests to nightfall (chapter 2 on)
const TREE_BRANCHES_PER_DAY = 6;
const EGG_SCALE = MONSTERS.ant.scale * ART_SCALE.ant;   // ant eggs / hatching match the ant soldier

// Ground: 32 px tiles (public/assets/tiles). Ponds block Zhizhi but monsters
// wade through, so a pond can never trap them on their way to the camp.
const TILE = 32;
const PONDS = [
    { x: 430, y: 1330, rx: 120, ry: 80 },
    { x: 1960, y: 440, rx: 140, ry: 90 }
];

export class Game extends Scene
{
    constructor ()
    {
        super('Game');
    }

    create (data)
    {
        this.enemies = [];
        this.barricades = [];
        this.pedestals = [];
        this.trees = [];
        this.pickups = [];
        this.pebbleNodes = [];
        this.eggs = [];
        this.waveToken = 0;
        this.pendingSpawns = 0;
        this.phase = 'day';
        this.nightLeft = null;     // ms until the night starts by itself (countdown after the quests)
        this.quests = [];
        this.prompt = '';
        this.build = null;
        this.lost = false;
        this.infinite = !!data?.infinite;   // infinity mode: endless waves, see infinity.js
        this.waveIdx = -1;
        this.waveBreak = false;
        this.combat = new Combat(this);
        this.bossFx = new BossFx(this);

        this.physics.world.setBounds(0, 0, WORLD_W, WORLD_H);
        this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
        this.input.mouse?.disableContextMenu();

        this.buildWorld();

        this.player = new Player(this, CAMP_X - 70, CAMP_Y + 120);
        this.cameras.main.startFollow(this.player.sprite, true, 0.12, 0.12);

        this.enemyGroup = this.physics.add.group();
        // Zhizhi walks through the house and the chevals-de-frise (monsters don't);
        // only pedestals stop him
        this.physics.add.collider(this.player.sprite, this.blockers, null, (spr, zone) => zone.owner?.kind === 'pedestal');
        this.physics.add.collider(this.player.sprite, this.water);
        this.physics.add.collider(this.enemyGroup, this.blockers, (spr, zone) => {
            if (zone.owner && spr.enemy)
            {
                spr.enemy.blockedBy = zone.owner;
                spr.enemy.blockedAt = this.time.now;
            }
        }, (spr) => !spr.enemy?.def.flying);

        // darkness overlay (fixed to the camera)
        this.night = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x060a22, 1).setAlpha(0).setOrigin(0).setScrollFactor(0).setDepth(4000);

        // quest guidance markers: drawn above the darkness so they show at night
        this.guide = null;
        this.guideGfx = this.add.graphics().setDepth(4002);
        this.guideLabel = this.add.text(0, 0, '', { fontFamily: FONT, fontStyle: 'bold', fontSize: 14, color: '#ffe066', stroke: '#2a1724', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(4003).setVisible(false);

        this.setupInput();

        this.scene.launch('UI');
        this.events.on('resume', () => this.input.keyboard.resetKeys());
        this.events.once('shutdown', () => {
            this.scene.stop('UI');
        });

        if (data?.fromSave && S().world) this.restoreWorld(S().world);
        // start once the scene is fully running
        this.events.once('create', () => this.startChapter(S().chapter, { fromSave: !!data?.fromSave }));
    }

    // ================================================================ world
    // Lays the 32 px ground tiles out once (fixed seed, so the world looks the
    // same every time) and bakes them into one world-sized texture:
    //   dark forest_B border with a ragged edge, a dirt clearing around the camp,
    //   two ponds, and grass that mixes the three forest_* shades in patches,
    //   sprinkled with stones and clusters of white / yellow flowers.
    buildGround ()
    {
        const cols = Math.ceil(WORLD_W / TILE), rows = Math.ceil(WORLD_H / TILE);
        const rng = makeRng(11);
        // smooth value noise, one random value every `cell` tiles
        const noise = (cell) => {
            const gw = Math.ceil(cols / cell) + 2, gh = Math.ceil(rows / cell) + 2;
            const g = Array.from({ length: gw * gh }, rng);
            return (tx, ty) => {
                const fx = tx / cell, fy = ty / cell, x0 = Math.floor(fx), y0 = Math.floor(fy);
                let u = fx - x0, v = fy - y0;
                u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
                const at = (x, y) => g[y * gw + x];
                return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
            };
        };
        const shade = noise(9), bloom = noise(6), hue = noise(5), ragged = noise(3);

        this.groundCols = cols;
        this.groundKinds = new Array(cols * rows);
        const canvas = document.createElement('canvas');
        canvas.width = cols * TILE; canvas.height = rows * TILE;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        const src = {};
        const tile = (name) => (src[name] ||= this.textures.get('tile_' + name).getSourceImage());

        for (let ty = 0; ty < rows; ty++)
        {
            for (let tx = 0; tx < cols; tx++)
            {
                const px = (tx + 0.5) * TILE, py = (ty + 0.5) * TILE;
                const jag = ragged(tx, ty) - 0.5;
                let kind;
                const edge = Math.min(px, py, WORLD_W - px, WORLD_H - py);
                const inPond = PONDS.some(p => ((px - p.x) / p.rx) ** 2 + ((py - p.y) / p.ry) ** 2 + jag * 0.4 < 1);
                const campD = ((px - CAMP_X) / 260) ** 2 + ((py - CAMP_Y - 40) / 180) ** 2 + jag * 0.5;
                if (edge < 96 + jag * 70) kind = 'forest_B';
                else if (inPond) kind = 'water';
                else if (campD < 1) kind = 'dirt';
                else
                {
                    // jitter near the thresholds so shade patches blend instead of meeting in straight lines
                    const s = shade(tx, ty) + (rng() - 0.5) * 0.18;
                    kind = s < 0.33 ? 'forest_B' : s > 0.66 ? 'forest_C' : 'forest_A';
                    const r = rng();
                    if (bloom(tx, ty) > 0.6 && r < 0.22) kind = hue(tx, ty) > 0.5 ? 'yellow_flower' : 'white_flower';
                    else if (r < 0.018) kind = 'ground_with_stone';
                }
                this.groundKinds[ty * cols + tx] = kind;
                ctx.drawImage(tile(kind), tx * TILE, ty * TILE);
            }
        }
        if (this.textures.exists('ground_world')) this.textures.remove('ground_world');
        this.textures.addCanvas('ground_world', canvas).setFilter(Textures.FilterMode.NEAREST);
        this.add.image(0, 0, 'ground_world').setOrigin(0).setDepth(-10);

        // water blocks Zhizhi: one static zone per horizontal run of water tiles
        this.water = this.physics.add.staticGroup();
        for (let ty = 0; ty < rows; ty++)
        {
            for (let tx = 0; tx < cols; tx++)
            {
                if (this.groundKinds[ty * cols + tx] !== 'water') continue;
                let end = tx;
                while (end + 1 < cols && this.groundKinds[ty * cols + end + 1] === 'water') end++;
                const zone = this.add.zone((tx + end + 1) / 2 * TILE, (ty + 0.5) * TILE, (end - tx + 1) * TILE, TILE);
                this.physics.add.existing(zone, true);
                this.water.add(zone);
                tx = end;
            }
        }
    }

    // is any water tile within `margin` px of (x, y)?
    nearWater (x, y, margin = 0)
    {
        if (!this.groundKinds) return false;
        const t0x = Math.floor((x - margin) / TILE), t1x = Math.floor((x + margin) / TILE);
        const t0y = Math.floor((y - margin) / TILE), t1y = Math.floor((y + margin) / TILE);
        for (let ty = t0y; ty <= t1y; ty++)
        {
            for (let tx = t0x; tx <= t1x; tx++)
            {
                if (tx < 0 || ty < 0 || tx >= this.groundCols) continue;
                if (this.groundKinds[ty * this.groundCols + tx] === 'water') return true;
            }
        }
        return false;
    }

    buildWorld ()
    {
        this.blockers = this.physics.add.staticGroup();
        this.buildGround();

        const houseZone = this.add.zone(CAMP_X, CAMP_Y - 30, 190, 120);
        this.physics.add.existing(houseZone, true);
        this.blockers.add(houseZone);

        // 96 px frames at 0.75x: about the size of the old 64 px placeholder
        this.campfire = this.add.sprite(CAMP_X + 40, CAMP_Y + 100, 'campfire').setScale(0.75).setDepth(CAMP_Y + 100);
        this.campfire.play('campfire');
        this.camp = new Camp(this, CAMP_X, CAMP_Y);

        this.bench = this.add.image(CAMP_X - 150, CAMP_Y + 110, 'bench').setDepth(CAMP_Y + 120);
        this.add.text(this.bench.x, this.bench.y - 46, '工作臺', { fontFamily: FONT, fontStyle: 'bold', fontSize: 13, color: '#f6e3b4', stroke: '#2a1724', strokeThickness: 3 }).setOrigin(0.5).setDepth(CAMP_Y + 121);

        // trees (deterministic layout)
        const rng = makeRng(7);
        const types = Object.keys(TREES);
        let tries = 0;
        while (this.trees.length < 36 && tries++ < 3000)
        {
            const x = 160 + rng() * (WORLD_W - 320), y = 200 + rng() * (WORLD_H - 360);
            if (Math.hypot(x - CAMP_X, y - CAMP_Y) < 330) continue;
            if (this.trees.some(t => Math.hypot(t.x - x, t.y - y) < 120)) continue;
            if (this.nearWater(x, y, 70)) continue;
            const type = types[this.trees.length % types.length];
            const img = this.add.image(x, y, 'tree_' + type).setOrigin(0.5, 0.92).setDepth(y);
            this.trees.push({ x, y, type, img, left: TREE_BRANCHES_PER_DAY });
        }
    }

    setupInput ()
    {
        const K = Input.Keyboard.KeyCodes;
        this.keys = this.input.keyboard.addKeys({
            W: K.W, A: K.A, S: K.S, D: K.D, UP: K.UP, DOWN: K.DOWN, LEFT: K.LEFT, RIGHT: K.RIGHT,
            E: K.E, B: K.B, N: K.N, R: K.R, ONE: K.ONE, TWO: K.TWO, SHIFT: K.SHIFT
        });
        this.input.keyboard.on('keydown', (ev) => {
            const n = parseInt(ev.key, 10);
            if (!this.build && n >= 1 && n <= 9)
            {
                const w = S().weapons[n - 1];
                if (w) equip(w.uid);
            }
        });
        this.input.on('wheel', (p, objs, dx, dy) => {
            const list = S().weapons;
            if (!list.length || this.build) return;
            const i = Math.max(0, list.findIndex(w => w.uid === S().equipped));
            equip(list[(i + (dy > 0 ? 1 : -1) + list.length) % list.length].uid);
        });
        this.leftWasDown = false;
    }

    readInput ()
    {
        const k = this.keys;
        const p = this.input.activePointer;
        const wp = this.cameras.main.getWorldPoint(p.x, p.y);
        const down = p.leftButtonDown();
        const input = {
            mu: k.W.isDown || k.UP.isDown,
            md: k.S.isDown || k.DOWN.isDown,
            ml: k.A.isDown || k.LEFT.isDown,
            mr: k.D.isDown || k.RIGHT.isDown,
            sprint: k.SHIFT.isDown,
            aim: Math.atan2(wp.y - this.player.y, wp.x - this.player.x),
            world: wp,
            fire: down,
            alt: p.rightButtonDown(),
            pressed: down && !this.leftWasDown
        };
        this.leftWasDown = down;
        return input;
    }

    // ============================================================= chapters
    get chapter () { return this.infinite ? INFINITY : CHAPTERS[S().chapter]; }

    get state () { return S(); }

    startChapter (idx, opts = {})
    {
        const ch = this.infinite ? INFINITY : CHAPTERS[idx];
        const s = S();
        s.chapter = idx;
        this.phase = 'day';
        this.nightLeft = null;
        this.camp.maxHp = Math.round(ch.campHp * diff().campHp);
        this.camp.hp = this.camp.maxHp;
        this.camp.minHp = ch.script === 'chapter1' ? 1 : 0;
        if (ch.unlockGuns) s.flags.gunManual = true;
        if (ch.unlockTurrets || idx >= 2) s.flags.turrets = true;
        if (ch.startGem && !GEM_IDS.some(id => s.gems[id] > 0))
        {
            const gem = GEM_IDS[Math.floor(Math.random() * GEM_IDS.length)];
            s.gems[gem]++;
            changed('gems');
            this.time.delayedCall(1200, () => this.toast(`你帶著一顆${GEMS[gem].name}，把它鑲到近戰武器上吧！`, GEMS[gem].css, 22));
        }
        this.quests = ch.quests.map(q => ({ ...q, done: false }));
        this.resetDay();
        this.night.setAlpha(0);

        const isCh1 = ch.script === 'chapter1';
        if (isCh1)
        {
            // Chapter 1 happens in the dark, the night the carpenter dies
            this.night.setAlpha(0.42);
            s.flags = { ...s.flags, repaired: false, firstFightWon: false };
            this.player.sprite.setPosition(CAMP_X - 70, CAMP_Y + 75);
            this.player.hp = 25;
            // the opening line, then he drops off the windowsill
            this.perchOnWindow();
            this.pendingStory = { lines: INTRO_STORY, onDone: () => this.fallFromWindow() };
            // no branches lying around: the quest guide teaches shaking trees for them
        }
        else
        {
            this.player.hp = this.player.maxHp;
            this.player.sprite.setPosition(CAMP_X - 70, CAMP_Y + 120);
        }
        changed();
        if (this.infinite)
        {
            // no quests: get ready, then the endless night begins (never saved)
            this.startNightCountdown(PREP_TIME);
            const best = this.bestAtStart = bestWave();
            this.time.delayedCall(800, () => this.toast(`無限模式：撐過越多波越好！${best ? `最佳紀錄：第 ${best} 波。` : ''}${PREP_TIME / 1000} 秒準備時間（按 N 立刻開始）。`, '#f3c35f', 22, 6000));
            return;
        }
        save({ world: this.serializeWorld() });
    }

    resetDay ()
    {
        for (const t of this.trees)
        {
            t.left = TREE_BRANCHES_PER_DAY;
            t.img.clearTint();
        }
        for (const p of this.pebbleNodes) p.destroy();
        this.pebbleNodes = [];
        const rng = Math.random;
        for (let i = 0; i < 34; i++)
        {
            const x = 150 + rng() * (WORLD_W - 300), y = 150 + rng() * (WORLD_H - 300);
            if (Math.hypot(x - CAMP_X, y - CAMP_Y) < 160) continue;
            if (this.nearWater(x, y, 20)) continue;
            this.pebbleNodes.push(this.add.image(x, y, 'pebble').setDepth(y - 20));
        }
    }

    allQuestsDone () { return this.quests.every(q => q.done); }

    updateQuests ()
    {
        const seq = this.chapter.script === 'chapter1';
        for (const q of this.quests)
        {
            if (q.done) continue;
            if (q.check(this))
            {
                q.done = true;
                this.toast('任務完成：' + q.text.replace(/[{}]/g, ''), '#9de07a');
                this.onQuestComplete(q.id);
                if (!seq && this.allQuestsDone()) this.startNightCountdown();
                return;
            }
            if (seq) return;  // chapter 1 quests unlock one at a time
        }
    }

    onQuestComplete (id)
    {
        if (this.chapter.script !== 'chapter1') return;
        if (id === 'craft_sword') this.time.delayedCall(1200, () => this.spawnFirstMonster());
        else if (id === 'go_home') this.startNight();
    }

    // Chapter 1 opening: Zhizhi drops off the windowsill, falls apart on
    // impact (CRACK) and pulls himself back together
    // sits on the windowsill, 70 px above where he lands, until the intro is read
    perchOnWindow ()
    {
        const p = this.player;
        p.sprite.y -= 70;
        p.freeze();   // no control until he has pulled himself together
        p.sprite.play('zhizhi_idle_down');
    }

    fallFromWindow ()
    {
        const p = this.player;
        const s = p.sprite;
        const y = s.y + 70;
        this.tweens.add({ targets: s, y, duration: 500, ease: 'Bounce.out', onComplete: () => {
            p.fallApart(900);
            this.combat.woodChips(s.x, s.y + 10);
            this.cameras.main.shake(200, 0.006);
        } });
    }

    spawnFirstMonster ()
    {
        const a = Math.atan2(this.player.y - CAMP_Y, this.player.x - CAMP_X) + PMath.FloatBetween(-0.6, 0.6);
        const e = this.spawnEnemy('termite', this.player.x + Math.cos(a) * 380, this.player.y + Math.sin(a) * 380, 0.8);
        e.forceTarget = this.player;
        e.firstFight = true;
    }

    // ================================================================ night
    // all of the day's quests done: the night comes by itself in 10 s. Counted
    // down in update(), so it waits while the bench or a menu pauses the world
    // (scene.time.now keeps running through a pause).
    startNightCountdown (ms = NIGHT_COUNTDOWN)
    {
        if (this.phase !== 'day' || this.nightLeft !== null) return;
        this.nightLeft = ms;
        if (this.infinite) return;
        this.toast(`今天的任務都完成了！${NIGHT_COUNTDOWN / 1000} 秒後夜晚來臨（按 N 立刻開始）。`, '#f3c35f');
    }

    tryStartNight ()
    {
        if (this.phase !== 'day' || this.chapter.script === 'chapter1') return;
        // counting down already: N skips the wait, wherever Zhizhi is
        if (this.nightLeft !== null) { this.startNight(); return; }
        if (Math.hypot(this.player.x - this.campfire.x, this.player.y - this.campfire.y) > 200)
        {
            this.toast('到營火旁才能開始夜晚。');
            return;
        }
        if (!this.allQuestsDone())
        {
            this.toast('先完成今天的任務（看右上角的任務清單）。');
            return;
        }
        this.startNight();
    }

    startNight ()
    {
        this.nightLeft = null;
        this.phase = 'night';
        this.tweens.add({ targets: this.night, alpha: 0.5, duration: 2500 });
        this.waveIdx = -1;
        this.waveToken++;
        this.nextWave();
    }

    nextWave ()
    {
        const token = this.waveToken;
        const waves = this.chapter.waves;
        this.waveIdx++;
        this.waveBreak = false;
        const wave = this.infinite ? makeWave(this.waveIdx + 1) : waves[this.waveIdx];
        this.pendingSpawns = wave.reduce((a, g) => a + waveCount(g.type, g.count), 0);
        // infinity mode scales every monster in spawnEnemy instead
        const waveHp = this.infinite ? 1 : 1 + WAVE_HP_STEP * this.waveIdx;
        this.toast(this.infinite ? `第 ${this.waveIdx + 1} 波` : `第 ${this.waveIdx + 1} / ${waves.length} 波`, '#ff9a7a', 28);
        for (const g of wave)
        {
            // hard mode adds monsters to a group: squeeze them into the same time span
            const n = waveCount(g.type, g.count);
            const every = g.every * g.count / n;
            for (let i = 0; i < n; i++)
            {
                this.time.delayedCall((g.delay || 0) + i * every, () => {
                    if (token !== this.waveToken || this.phase !== 'night') return;
                    // basic mobs get a little tougher each wave; bosses only use the chapter scale
                    this.spawnEnemy(g.type, undefined, undefined, MONSTERS[g.type].boss ? 1 : waveHp);
                    this.pendingSpawns--;
                    if (MONSTERS[g.type].boss) this.toast(MONSTERS[g.type].name + '出現了！', '#ff6a50', 26);
                });
            }
        }
    }

    checkWaves ()
    {
        if (this.phase !== 'night' || this.waveBreak) return;
        if (this.pendingSpawns > 0 || this.eggs.length || this.enemies.some(e => e.alive)) return;
        if (this.infinite) return this.infiniteBreak();
        const waves = this.chapter.waves;
        if (this.waveIdx < waves.length - 1)
        {
            this.waveBreak = true;
            this.toast(`第 ${this.waveIdx + 1} 波擊退！6 秒後下一波…`, '#9de07a');
            const token = this.waveToken;
            this.time.delayedCall(6000, () => token === this.waveToken && this.nextWave());
        }
        else this.dawn();
    }

    // Infinity mode: a wave was cleared. Record it, regrow the forest now and
    // then, and send the next (harder) wave after a short break.
    infiniteBreak ()
    {
        const cleared = this.waveIdx + 1;
        this.waveBreak = true;
        const best = recordWaves(cleared);
        let msg = `第 ${cleared} 波擊退！${best ? '新紀錄！' : ''}${WAVE_BREAK / 1000} 秒後下一波…`;
        if (cleared % REFILL_EVERY === 0)
        {
            this.resetDay();
            msg += '樹林重新長出了樹枝和石頭。';
        }
        this.toast(msg, '#9de07a');
        changed();
        const token = this.waveToken;
        this.time.delayedCall(WAVE_BREAK, () => token === this.waveToken && this.nextWave());
    }

    dawn ()
    {
        if (this.phase !== 'night') return;
        this.phase = 'dawn';
        this.waveToken++;
        this.pendingSpawns = 0;
        for (const e of this.enemies) e.retreat();
        for (const egg of this.eggs) egg.destroy();
        this.eggs = [];
        this.bossFx.clear();
        this.tweens.add({ targets: this.night, alpha: 0, duration: 2500 });
        this.toast('太陽升起來了…', '#f3c35f', 28);
        this.time.delayedCall(3000, () => {
            const next = S().chapter + 1;
            const last = next >= CHAPTERS.length;
            // the last chapter cleared: unlock infinity mode with everything won so far
            if (last) saveInfinityStart({ world: this.serializeWorld() });
            // the next chapter starts from here: save it (this also unlocks it)
            if (!last)
            {
                S().chapter = next;
                save({ world: this.serializeWorld() }, { progress: true });
            }
            this.scene.stop('UI');
            this.scene.start('Result', { kind: last ? 'end' : 'win' });
        });
    }

    // ============================================================== enemies
    spawnEnemy (type, x, y, hpMult = 1)
    {
        if (x === undefined)
        {
            const a = Math.random() * Math.PI * 2;
            // most monsters come from the forest edge; some bosses (the cocoon) land closer
            const [r0, r1] = MONSTERS[type].spawnR || [760, 880];
            const r = r0 + Math.random() * (r1 - r0);
            x = PMath.Clamp(CAMP_X + Math.cos(a) * r * 1.3, 60, WORLD_W - 60);
            y = PMath.Clamp(CAMP_Y + Math.sin(a) * r, 60, WORLD_H - 60);
        }
        // infinity mode: every monster gets stronger with each wave
        const boost = this.infinite ? waveBoost(Math.max(1, this.waveIdx + 1)) : null;
        const e = new Enemy(this, type, x, y, this.chapter.hpScale * hpMult * (boost?.hp ?? 1), boost);
        this.enemies.push(e);
        this.enemyGroup.add(e.sprite);
        return e;
    }

    layEgg (x, y, hatchMs)
    {
        // same size as the egg in the hatch animation and the ant that comes out
        const egg = this.add.image(x, y, 'ant_egg').setDepth(y).setScale(EGG_SCALE);
        this.eggs.push(egg);
        this.time.delayedCall(hatchMs, () => {
            const i = this.eggs.indexOf(egg);
            if (i < 0) return;
            this.eggs.splice(i, 1);
            egg.destroy();
            if (this.phase !== 'night') return;
            const h = this.add.sprite(x, y, 'ant_hatch').setDepth(y).setScale(EGG_SCALE);
            h.play('ant_hatch');
            this.pendingSpawns++;
            h.once('animationcomplete', () => {
                h.destroy();
                this.pendingSpawns--;
                if (this.phase === 'night') this.spawnEnemy('ant', x, y);
            });
        });
    }

    onEnemyKilled (e)
    {
        if (e.firstFight) S().flags.firstFightWon = true;
        const r = Math.random();
        if (r < 0.28)
        {
            this.dropPickup('branch', randomBranchId(), e.x, e.y);
        }
        else if (r < 0.42) this.dropPickup('pebble', null, e.x, e.y);

        const def = e.def;
        if (def.boss)
        {
            if (def.dropsManual && !S().flags.gunManual)
            {
                S().flags.gunManual = true;
                this.toast('頭目掉落了一本「槍械製造書」！', '#d0b0ff', 24);
                this.rewardIcon(e.x, e.y, 'item_gun_manual_drop');
                // after the reward floats up, show what the book teaches
                this.time.delayedCall(1600, () => bus.emit('gunManual'));
            }
            if (Math.random() < def.gemChance)
            {
                const gem = GEM_IDS[Math.floor(Math.random() * GEM_IDS.length)];
                S().gems[gem]++;
                this.toast(`頭目掉落了${GEMS[gem].name}！`, GEMS[gem].css, 24);
                this.rewardIcon(e.x + 30, e.y, 'gem_' + gem + '_drop');
            }
            changed('gems');
        }
    }

    rewardIcon (x, y, key)
    {
        const img = this.add.image(x, y, key).setDepth(3500).setScale(1.5);
        this.tweens.add({ targets: img, y: y - 80, alpha: 0, scale: 2.2, duration: 1800, onComplete: () => img.destroy() });
    }

    // lizard fire breath hits everything in a cone
    fireCone (src, angle, reach, dmg, burn)
    {
        const inCone = (t, r = 14) => {
            const d = Math.hypot(t.x - src.x, t.y - src.y) - r;
            if (d > reach) return false;
            return Math.abs(PMath.Angle.Wrap(Math.atan2(t.y - src.y, t.x - src.x) - angle)) < 0.55 || d < src.radius;
        };
        if (this.player.alive && inCone(this.player)) this.player.damage(dmg, src);
        for (const st of this.structures())
        {
            if (inCone(st, st.r))
            {
                st.damage(dmg * src.def.structMult, src);
                if (burn) st.setBurning(4000);
            }
        }
        if (inCone(this.camp, this.camp.r)) this.camp.damage(dmg * src.def.structMult);
    }

    // =========================================================== structures
    structures () { return [...this.barricades, ...this.pedestals].filter(s => !s.destroyed); }

    removeStructure (st)
    {
        this.barricades = this.barricades.filter(b => b !== st);
        this.pedestals = this.pedestals.filter(p => p !== st);
    }

    returnWeapon (item)
    {
        S().weapons.push(item);
        if (!S().equipped) S().equipped = item.uid;
        changed('weapons');
    }

    placeBarricade (x, y, vertical, item)
    {
        const b = new Barricade(this, x, y, vertical, item);
        this.blockers.add(b.zone);
        this.barricades.push(b);
        return b;
    }

    // animate: freshly built by the player (not restored from a save)
    placePedestal (x, y, hp, animate = false)
    {
        const p = new Pedestal(this, x, y, hp, animate);
        this.blockers.add(p.zone);
        this.pedestals.push(p);
        return p;
    }

    serializeWorld ()
    {
        return {
            barricades: this.barricades.filter(b => !b.destroyed).map(b => b.serialize()),
            pedestals: this.pedestals.filter(p => !p.destroyed).map(p => p.serialize())
        };
    }

    restoreWorld (w)
    {
        for (const b of w.barricades || []) this.placeBarricade(b.x, b.y, b.vertical, b.item);
        for (const p of w.pedestals || [])
        {
            const ped = this.placePedestal(p.x, p.y, p.hp);
            if (p.weapon) ped.mount(p.weapon);
        }
    }

    // ---------------------------------------------------------- build mode
    toggleBuild ()
    {
        if (this.build) return this.exitBuild();
        if (!S().structures.length && !S().flags.turrets)
        {
            this.toast('還沒有東西可以蓋。先到工作臺做一個拒馬。');
            return;
        }
        const type = S().structures.length ? 'cheval' : 'pedestal';
        this.build = { type, vertical: false, ghost: this.add.image(0, 0, this.buildGhostKey(type)).setDepth(3900) };
        this.styleGhost();
        this.toast('建造模式：[1] 拒馬　[2] 塔台・R 旋轉・點擊放置・B / 右鍵 / Esc 離開');
    }

    exitBuild ()
    {
        this.build?.ghost.destroy();
        this.build = null;
        this.buildBlockUntil = this.time.now + 200;
    }

    setBuildType (type)
    {
        if (!this.build) return;
        if (type === 'pedestal' && !S().flags.turrets)
        {
            this.toast('塔台在第三章解鎖。');
            return;
        }
        this.build.type = type;
        this.build.ghost.setTexture(this.buildGhostKey(type));
        this.styleGhost();
    }

    // the cheval ghost is its own art, tinted; the tower has ready-made
    // green / red preview images, drawn like the tower itself
    styleGhost ()
    {
        const g = this.build.ghost;
        if (this.build.type === 'pedestal') g.setAlpha(0.9).clearTint().setAngle(0);
        else g.setOrigin(0.5).setScale(1).setAlpha(0.6);
    }

    // the ghost previews the next cheval-de-frise exactly as it was built
    buildGhostKey (type)
    {
        return type === 'cheval' ? chevalTexture(this, S().structures[0]) : 'pedestal_ghost_ok';
    }

    updateBuild (input)
    {
        const b = this.build;
        const x = Math.round(input.world.x / 8) * 8, y = Math.round(input.world.y / 8) * 8;
        if (b.type === 'pedestal') placeTowerArt(b.ghost, x, y);
        else b.ghost.setPosition(x, y).setAngle(b.vertical ? 90 : 0);
        let ok = Math.hypot(x - this.player.x, y - this.player.y) < 280;
        ok &&= x > 80 && y > 80 && x < WORLD_W - 80 && y < WORLD_H - 80;
        ok &&= !(Math.abs(x - CAMP_X) < 140 && Math.abs(y - (CAMP_Y - 30)) < 100);
        ok &&= this.structures().every(s => Math.hypot(s.x - x, s.y - y) > 56);
        ok &&= !this.nearWater(x, y, 30);
        ok &&= Math.hypot(x - this.player.x, y - this.player.y) > 40;
        let reason = ok ? '' : '這裡不能放';
        if (b.type === 'cheval' && !S().structures.length) { ok = false; reason = '還沒有做好的拒馬'; }
        if (b.type === 'pedestal' && branchTotal() < PEDESTAL_COST) { ok = false; reason = `塔台需要 ${PEDESTAL_COST} 根樹枝`; }
        if (b.type === 'pedestal') b.ghost.setTexture(ok ? 'pedestal_ghost_ok' : 'pedestal_ghost_bad');
        else b.ghost.setTint(ok ? 0x80ff80 : 0xff6060);
        this.prompt = b.type === 'cheval'
            ? `放置拒馬（剩 ${S().structures.length} 個）` + (reason ? '：' + reason : '')
            : `放置塔台（${PEDESTAL_COST} 根樹枝）` + (reason ? '：' + reason : '');

        if (Input.Keyboard.JustDown(this.keys.R)) b.vertical = !b.vertical;
        if (Input.Keyboard.JustDown(this.keys.ONE)) this.setBuildType('cheval');
        if (Input.Keyboard.JustDown(this.keys.TWO)) this.setBuildType('pedestal');
        if (input.alt) return this.exitBuild();   // Esc is handled by the UI scene
        if (input.pressed && ok)
        {
            if (b.type === 'cheval')
            {
                const item = S().structures.shift();
                this.placeBarricade(x, y, b.vertical, item);
                this.player.act('build');
                S().flags.placedCheval = true;
                changed('structures');
                if (!S().structures.length) this.setBuildType('pedestal');
                else this.build.ghost.setTexture(this.buildGhostKey('cheval'));
            }
            else
            {
                spendAnyBranches(PEDESTAL_COST);
                this.placePedestal(x, y, undefined, true);
                this.player.act('build');
                this.toast('塔台蓋好了！站在旁邊按 E 裝上手上的武器。');
            }
            if (!S().structures.length && (!S().flags.turrets || branchTotal() < PEDESTAL_COST)) this.exitBuild();
        }
    }

    // ========================================================= interaction
    nearestInteractable ()
    {
        const px = this.player.x, py = this.player.y;
        let best = null, bd = 80;
        const consider = (obj, d, kind) => { if (d < bd) { bd = d; best = { obj, kind }; } };
        consider(this.bench, Math.hypot(this.bench.x - px, this.bench.y - py), 'bench');
        for (const p of this.pedestals) consider(p, Math.hypot(p.x - px, p.y - py), 'pedestal');
        for (const t of this.trees) if (t.left > 0) consider(t, Math.hypot(t.x - px, t.y - 20 - py), 'tree');
        // the house itself: repair it when it's damaged (distance to its footprint)
        if (this.camp.hp < this.camp.maxHp && this.camp.hp > 0)
        {
            const dx = Math.max(0, Math.abs(px - CAMP_X) - 100);
            const dy = Math.max(0, CAMP_Y - 150 - py, py - (CAMP_Y + 50));
            consider(this.camp, Math.hypot(dx, dy) + 30, 'house');
        }
        if (this.phase === 'day' && this.chapter.script !== 'chapter1')
        {
            const d = Math.hypot(this.campfire.x - px, this.campfire.y - py);
            if (d < 120 && !best) best = { obj: this.campfire, kind: 'campfire' };
        }
        return best;
    }

    promptFor (it)
    {
        if (!it) return '';
        switch (it.kind)
        {
            case 'bench': return '[E] 使用工作臺';
            case 'house': {
                const c = it.obj;
                const hp = `（耐久 ${Math.ceil(c.hp)}/${c.maxHp}）`;
                return branchTotal() >= CAMP_REPAIR_COST
                    ? `[E] 修補老木匠的家：${CAMP_REPAIR_COST} 根樹枝 +50${hp}`
                    : `修補房子需要 ${CAMP_REPAIR_COST} 根樹枝${hp}`;
            }
            case 'tree': return `[E] 搖${TREES[it.obj.type].name}（還有 ${it.obj.left} 根）`;
            case 'campfire': return this.nightLeft !== null ? '[N] 立刻開始夜晚' : this.allQuestsDone() ? '[N] 開始夜晚' : '完成今天的任務後，夜晚就會來臨';
            case 'pedestal': {
                const p = it.obj;
                if (p.weapon) return `[E] 從塔台取回${WEAPONS[p.weapon.id].name}`;
                const w = equipped();
                return w && WEAPONS[w.id].kind !== 'structure' ? `[E] 把${WEAPONS[w.id].name}裝到塔台上` : '裝備一把武器才能裝到塔台上';
            }
        }
        return '';
    }

    interact (it)
    {
        if (!it) return;
        if (it.kind === 'bench') return this.openBench();
        if (it.kind === 'tree') return this.shakeTree(it.obj);
        if (it.kind === 'house') return this.repairHouse();
        if (it.kind === 'pedestal')
        {
            const p = it.obj;
            if (p.weapon)
            {
                this.returnWeapon(p.unmount());
                this.player.act('build');
                return;
            }
            const w = equipped();
            if (!w || WEAPONS[w.id].kind === 'structure') return;
            removeWeapon(w.uid);
            p.mount(w);
            this.player.act('build');
            this.toast(`${WEAPONS[w.id].name}裝好了。${WEAPONS[w.id].kind === 'melee' ? '近戰塔台會砍向周圍所有怪物！' : '遠程塔台一次打一隻怪物。'}`);
        }
    }

    repairHouse ()
    {
        const r = repairCamp(this);
        if (!r.ok) return this.toast(r.msg, '#ff7f62');
        this.player.act('build');
        const img = this.camp.image;
        img.setTint(0xb8ffb0);
        this.time.delayedCall(220, () => img.clearTint());
        this.tweens.add({ targets: img, scaleY: { from: img.scaleY * 0.97, to: img.scaleY }, duration: 220, ease: 'Back.easeOut' });
        this.floatText(CAMP_X, CAMP_Y - 120, r.msg);
    }

    shakeTree (t)
    {
        if (t.shaking) return;
        t.shaking = true;
        this.player.act('build');
        this.tweens.add({ targets: t.img, angle: { from: -4, to: 4 }, duration: 70, yoyo: true, repeat: 2, onComplete: () => { t.img.setAngle(0); t.shaking = false; } });
        let n = 1 + (Math.random() < 0.5 ? 1 : 0);
        if (WEAPONS[equipped()?.id]?.lumber) n++;
        for (let i = 0; i < n && t.left > 0; i++)
        {
            t.left--;
            const id = randomBranchId();   // every tree drops the same stick, in any shape
            const a = Math.random() * Math.PI * 2;
            this.dropPickup('branch', id, t.x + Math.cos(a) * 50, t.y + 10 + Math.sin(a) * 30, t.x, t.y - 80);
        }
        if (t.left <= 0) t.img.setTint(0x888888);
    }

    dropPickup (kind, id, x, y, fromX = x, fromY = y - 30)
    {
        // dropped sticks use the small icon (the big art is only for the bench);
        // 1.68 x 32 px keeps the same on-screen size as before (0.42 x 128 px).
        // Pebbles use the 32 px stone drop sprite.
        const key = kind === 'branch' ? 'branch_icon_' + id : 'item_pebbles_drop';
        const spr = this.add.image(fromX, fromY, key).setScale(kind === 'branch' ? 1.68 : 0.8).setDepth(y);
        this.tweens.add({ targets: spr, x, y, duration: 380, ease: 'Quad.out' });
        this.pickups.push({ kind, id, spr, readyAt: this.time.now + 400 });
    }

    updatePickups ()
    {
        const px = this.player.x, py = this.player.y;
        for (let i = this.pickups.length - 1; i >= 0; i--)
        {
            const p = this.pickups[i];
            if (this.time.now < p.readyAt) continue;
            const d = Math.hypot(p.spr.x - px, p.spr.y - py);
            if (d < 18)
            {
                if (p.kind === 'branch')
                {
                    S().branches[p.id]++;
                    this.floatText(px, py - 40, '+1 ' + BRANCHES[p.id].name);
                }
                else
                {
                    S().pebbles += 2;
                    this.floatText(px, py - 40, '+2 石頭');
                }
                changed('branches');
                p.spr.destroy();
                this.pickups.splice(i, 1);
            }
            else if (d < 48)
            {
                // gentle pull: Zhizhi has to walk right up to a stick to grab it
                p.spr.x += (px - p.spr.x) * 0.05;
                p.spr.y += (py - p.spr.y) * 0.05;
            }
        }
        for (let i = this.pebbleNodes.length - 1; i >= 0; i--)
        {
            const n = this.pebbleNodes[i];
            if (Math.hypot(n.x - px, n.y - py) < 28)
            {
                const k = 1 + Math.floor(Math.random() * 2);
                S().pebbles += k;
                changed('ammo');
                this.floatText(px, py - 40, `+${k} 石頭`);
                n.destroy();
                this.pebbleNodes.splice(i, 1);
            }
        }
    }

    openBench ()
    {
        if (this.build) this.exitBuild();
        this.scene.pause();
        this.scene.launch('Crafting');
    }

    toast (msg, color = '#fff3d6', size = 20, ms)
    {
        bus.emit('toast', msg, color, size, ms);
    }

    floatText (x, y, msg)
    {
        const t = this.add.text(x, y, msg, { fontFamily: FONT, fontStyle: 'bold', fontSize: 14, color: '#f6e3b4', stroke: '#2a1724', strokeThickness: 3 }).setOrigin(0.5).setDepth(3600);
        this.tweens.add({ targets: t, y: y - 30, alpha: 0, duration: 900, onComplete: () => t.destroy() });
    }

    onCampDamaged ()
    {
        changed('camp');
        // one-time tutorial: the first time the house is badly hurt, teach how to fix it
        const f = S().flags;
        if (!f.campRepairTip && this.camp.hp > 0 && this.camp.hp < this.camp.maxHp * 0.75)
        {
            f.campRepairTip = true;
            this.toast(`老木匠的家受損了！打開背包（Tab）→ 點樹枝 →「修補營地」，用 ${CAMP_REPAIR_COST} 根樹枝修補。也可以站在房子旁邊按 E。`, '#9de07a', 18, 7000);
        }
        if (this.camp.minHp > 0 && this.camp.hp <= this.camp.minHp && this.phase === 'night')
        {
            // Chapter 1 scripted event: the sun rises just in time
            this.dawn();
        }
        else if (this.camp.hp <= 0 && !this.lost)
        {
            this.lost = true;
            this.scene.stop('UI');
            if (this.infinite)
            {
                // the wave in progress doesn't count: only the ones fully cleared
                const waves = Math.max(0, this.waveBreak ? this.waveIdx + 1 : this.waveIdx);
                this.scene.start('Result', { kind: 'infinity', waves, best: bestWave(), newRecord: waves > this.bestAtStart });
            }
            else this.scene.start('Result', { kind: 'fail_camp' });
        }
    }

    onPlayerDeath ()
    {
        const p = this.player;
        if (!p.alive) return;
        p.alive = false;
        p.charging = false;
        p.fallApart();
        this.combat.woodChips(p.sprite.x, p.sprite.y + 10);
        this.toast('小木偶散架了！正在營火旁重新組裝…', '#ff7f62', 22);
        this.time.delayedCall(4000, () => {
            p.hp = Math.round(p.maxHp * 0.6);
            // the pieces gather at the campfire and snap back together
            p.sprite.setPosition(this.campfire.x - 50, this.campfire.y + 30);
            p.alive = true;
            p.reassemble();
            changed('hp');
        });
    }

    distToCamp () { return Math.hypot(this.player.x - this.campfire.x, this.player.y - this.campfire.y); }

    // ======================================================== quest guide
    // Pulsing rings + bobbing arrows on every target, an arrow around Zhizhi
    // pointing at the main one, and a marker on the screen edge when it is
    // off-screen.
    renderGuide (time)
    {
        const gfx = this.guideGfx;
        gfx.clear();
        this.guideLabel.setVisible(false);
        const guide = this.guide;
        if (!guide || guide.pending || !guide.targets.length) return;

        const pulse = (Math.sin(time / 170) + 1) / 2;
        const bob = Math.sin(time / 200) * 6;
        const GOLD = 0xffe066;
        guide.targets.forEach((t, i) => {
            const main = i === 0;
            const k = 1 + 0.18 * pulse;
            gfx.fillStyle(GOLD, (main ? 0.16 : 0.08) * (1 - pulse * 0.5));
            gfx.fillEllipse(t.x, t.y, t.r * 2 * k, t.r * 1.1 * k);
            gfx.lineStyle(main ? 3 : 2, GOLD, (main ? 0.55 : 0.35) + 0.45 * pulse);
            gfx.strokeEllipse(t.x, t.y, t.r * 2 * k, t.r * 1.1 * k);
            const ay = t.y - t.r - (main ? 40 : 22) + bob;
            const s = main ? 12 : 7;
            gfx.fillStyle(GOLD, main ? 1 : 0.7);
            gfx.lineStyle(2, 0x000000, 0.8);
            gfx.fillTriangle(t.x - s, ay - s * 1.3, t.x + s, ay - s * 1.3, t.x, ay);
            gfx.strokeTriangle(t.x - s, ay - s * 1.3, t.x + s, ay - s * 1.3, t.x, ay);
            if (main && t.label) this.guideLabel.setText(t.label).setPosition(t.x, ay - s * 1.3 - 4).setVisible(true);
        });

        // direction from Zhizhi to the main target
        const t = guide.targets[0];
        const px = this.player.x, py = this.player.y;
        const d = Math.hypot(t.x - px, t.y - py);
        const ang = Math.atan2(t.y - py, t.x - px);
        const arrow = (cx, cy, size, alpha) => {
            const c = Math.cos(ang), s = Math.sin(ang);
            const tip = [cx + c * size, cy + s * size];
            const l = [cx - c * size * 0.6 - s * size * 0.75, cy - s * size * 0.6 + c * size * 0.75];
            const r = [cx - c * size * 0.6 + s * size * 0.75, cy - s * size * 0.6 - c * size * 0.75];
            gfx.fillStyle(GOLD, alpha);
            gfx.lineStyle(2, 0x000000, 0.8 * alpha);
            gfx.fillTriangle(tip[0], tip[1], l[0], l[1], r[0], r[1]);
            gfx.strokeTriangle(tip[0], tip[1], l[0], l[1], r[0], r[1]);
        };
        if (d > 130)
        {
            const rr = 62 + pulse * 6;
            arrow(px + Math.cos(ang) * rr, py - 20 + Math.sin(ang) * rr, 12, 0.85);
        }
        const v = this.cameras.main.worldView;
        if (!v.contains(t.x, t.y))
        {
            const m = 34;
            const ex = PMath.Clamp(t.x, v.x + m, v.right - m);
            const ey = PMath.Clamp(t.y, v.y + m + 70, v.bottom - m - 70);   // stay clear of the HUD
            arrow(ex, ey, 18 + pulse * 4, 1);
        }
    }

    // HUD snapshot read by the UI scene
    hud ()
    {
        const boss = this.enemies.find(e => e.alive && e.def.boss);
        const ch = this.chapter;
        const seq = ch.script === 'chapter1';
        let shown = this.quests;
        if (this.infinite)
        {
            const now = this.phase !== 'night' ? '準備中' : this.waveBreak ? `第 ${this.waveIdx + 1} 波已擊退，休息中` : `第 ${this.waveIdx + 1} 波`;
            shown = [{ text: `無限模式：${now}（最佳：第 ${bestWave()} 波）`, done: false }];
        }
        else if (seq)
        {
            const idx = this.quests.findIndex(q => !q.done);
            shown = this.quests.slice(0, idx < 0 ? this.quests.length : idx + 1);
        }
        return {
            hp: this.player.hp, maxHp: this.player.maxHp,
            campHp: this.camp.hp, campMax: this.camp.maxHp,
            quests: shown.map(q => ({ text: q.text, done: q.done, active: !!this.guide && q.id === this.guide.questId })),
            guide: this.guide && !this.guide.pending ? this.guide.step : '',
            guideShape: this.guide && !this.guide.pending ? this.guide.shape : null,
            guideKeys: this.guide && !this.guide.pending ? this.guide.keys : [],
            prompt: this.prompt,
            boss: boss ? { name: boss.def.name, hp: boss.hp, max: boss.maxHp } : null,
            nightIn: this.phase === 'day' && this.nightLeft !== null ? Math.max(0, this.nightLeft) : null,
            build: !!this.build
        };
    }

    // ============================================================== update
    update (time, dt)
    {
        const input = this.readInput();
        this.prompt = '';

        // while Zhizhi is in pieces (or pulling himself together) he can't use anything
        // (keys are read every frame so a press made while busy doesn't fire later)
        const busy = this.player.scripted || !this.player.alive;
        const pressE = Input.Keyboard.JustDown(this.keys.E);
        const pressB = Input.Keyboard.JustDown(this.keys.B);
        const pressN = Input.Keyboard.JustDown(this.keys.N);
        const pressR = !this.build && Input.Keyboard.JustDown(this.keys.R);
        if (busy && this.build) this.exitBuild();
        if (this.build) this.updateBuild(input);
        else if (!busy)
        {
            const it = this.nearestInteractable();
            this.prompt = this.promptFor(it);
            if (pressE) this.interact(it);
        }
        if (!busy && pressB) this.toggleBuild();
        // R repairs Zhizhi (in build mode R rotates instead)
        if (!busy && !this.build && pressR)
        {
            const r = repairSelf(this);
            this.toast(r.msg, r.ok ? '#9de07a' : '#ff7f62');
        }
        if (!busy && pressN) this.tryStartNight();

        // no attacking while building (or on the click that closed build mode)
        const blocked = this.build || this.time.now < (this.buildBlockUntil || 0);
        this.player.update(time, dt, blocked ? { ...input, fire: false, pressed: false, alt: false } : input);
        this.updatePickups();

        for (const e of this.enemies) e.update(time, dt);
        this.enemies = this.enemies.filter(e => !e.gone);
        this.camp.updateArt();
        this.camp.updateFade([this.player, ...this.enemies.filter(e => e.alive)]);
        for (const b of this.barricades) b.tick(time);
        for (const p of this.pedestals) p.update(time);
        this.combat.update(dt);
        this.bossFx.update(time, dt);

        if (this.phase === 'day') this.updateQuests();
        if (this.phase === 'day' && this.nightLeft !== null && (this.nightLeft -= dt) <= 0) this.startNight();
        this.checkWaves();

        this.guide = questGuide(this);
        this.renderGuide(time);
    }
}
