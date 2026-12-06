// Monster AI: pick a target (camp / Zhizhi / structures), walk to it, attack.
// Handles status effects from gems, knockback, fire breath and egg laying,
// plus the chapter bosses: caterpillar farts, the cocoon that hatches into the
// butterfly (poison darts / dust) and the scorpion's tail sting.
import { Math as PMath, TintModes } from 'phaser';
import { ART_SCALE } from '../data/monsters.js';
import { monsterDef, diff } from '../difficulty.js';

const TURN_RATE = 9;          // radians per second the sprite turns towards its heading
const FLAME_LENGTH = 108;     // px from the narrow tip to the far end of the flame art
const BUSY = new Set(['breath', 'charge', 'lay', 'fart', 'cast', 'sting']);   // standing still
const STATUS_TINT = { paralyze: 0xfff27a, poison: 0xc08aff, burn: 0xff8a6a, freeze: 0xbfeaff, slow: 0x9fd8ff };

export class Enemy
{
    constructor (scene, type, x, y, hpScale = 1, boost = null)
    {
        const def = monsterDef(type, boost);   // stats with the difficulty applied
        this.scene = scene;
        this.type = type;
        this.def = def;
        this.maxHp = Math.round(def.hp * hpScale);
        this.hp = this.maxHp;
        this.radius = def.radius;
        this.alive = true;
        this.spawned = scene.time.now;
        this.nextAttack = 0;
        this.state = 'move';
        this.status = {};
        this.knockUntil = 0;
        this.retargetAt = 0;
        this.target = null;
        this.nextEggs = scene.time.now + (def.eggs?.every || 0);
        this.nextFart = scene.time.now + (def.fart?.every || 0) * 0.5;
        this.nextSting = scene.time.now + (def.sting?.every || 0) * 0.6;
        this.attackCount = 0;
        this.strafeDir = Math.random() < 0.5 ? 1 : -1;
        if (def.cocoon) this.hatchAt = scene.time.now + def.cocoon.hatch;

        const s = scene.physics.add.sprite(x, y, texFor(def.anim));
        const k = def.scale * (ART_SCALE[def.anim] || 1);   // frame px -> world px
        this.k = k;
        s.setScale(k);
        s.body.setCircle(def.radius / k, s.width / 2 - def.radius / k, s.height / 2 - def.radius / k);
        s.enemy = this;
        if (def.tint) s.setTint(def.tint);
        if (!def.cocoon) s.play(def.anim + '_move');   // the cocoon shows one frame per damage stage
        else s.body.setImmovable(true);
        this.sprite = s;
        // top-down art faces down the screen; start out facing the camp
        if (!def.upright) this.face(Math.atan2(scene.camp.y - y, scene.camp.x - x), true);

        this.hpBar = scene.add.graphics().setDepth(2900);
    }

    get x () { return this.sprite.x; }
    get y () { return this.sprite.y; }

    // Turn towards world angle a (radians, 0 = right). The art faces down
    // (+y = angle PI/2), so the sprite's rotation is a - PI/2. Turning is
    // smoothed in update() unless instant.
    face (a, instant = false)
    {
        this.heading = a;
        if (instant) this.sprite.setRotation(a - Math.PI / 2);
    }

    turn (dt)
    {
        if (this.def.upright) return;
        const s = this.sprite;
        const want = this.heading - Math.PI / 2;
        const diff = PMath.Angle.Wrap(want - s.rotation);
        const step = TURN_RATE * dt / 1000;
        s.setRotation(Math.abs(diff) <= step ? want : s.rotation + Math.sign(diff) * step);
    }

    // ------------------------------------------------------------- damage
    takeDamage (dmg, color = 0xffffff)
    {
        if (!this.alive) return;
        this.hp -= dmg;
        this.scene.combat.damageNumber(this.x, this.y - this.radius, dmg, color);
        this.flashUntil = this.scene.time.now + 90;
        if (this.hp <= 0) this.die();
    }

    knockback (vx, vy)
    {
        if (!diff().knockback) return;   // hard mode: monsters can't be pushed back
        if (this.def.boss) { vx *= 0.25; vy *= 0.25; }
        this.sprite.body.setVelocity(vx * 2.2, vy * 2.2);
        this.knockUntil = this.scene.time.now + 150;
    }

    applyStatus (effect, dmg)
    {
        const now = this.scene.time.now;
        const boss = !!this.def.boss;
        switch (effect)
        {
            case 'paralyze':
                if (!this.status.paralyzeCd || now > this.status.paralyzeCd)
                {
                    this.status.paralyze = now + (boss ? 350 : 900);
                    this.status.paralyzeCd = now + 1800;
                }
                break;
            case 'poison':
                this.status.poison = { until: now + 4000, dps: Math.max(2, dmg * 0.25), next: now + 500 };
                break;
            case 'burn':
                this.status.burn = { until: now + 2500, dps: Math.max(3, dmg * 0.45), next: now + 400 };
                break;
            case 'freeze':
                this.status.freezeStacks = (this.status.freezeStacks || 0) + 1;
                this.status.slow = now + 2200;
                if (this.status.freezeStacks >= 3)
                {
                    this.status.frozen = now + (boss ? 400 : 1200);
                    this.status.freezeStacks = 0;
                }
                break;
        }
    }

    tickStatus (now)
    {
        for (const k of ['poison', 'burn'])
        {
            const st = this.status[k];
            if (!st) continue;
            if (now > st.until) { this.status[k] = null; continue; }
            if (now >= st.next)
            {
                st.next = now + 500;
                this.takeDamage(st.dps / 2, k === 'poison' ? 0xb06cff : 0xff5b4a);
            }
        }
    }

    die ()
    {
        if (!this.alive) return;
        if (this.def.cocoon) return this.breakOut(true);
        this.alive = false;
        this.hpBar.clear();
        const s = this.sprite;
        s.body.setVelocity(0, 0);
        s.body.enable = false;
        s.clearTint();
        if (this.def.tint) s.setTint(this.def.tint);
        this.clearFx();
        s.anims.resume();
        s.play(this.def.anim + '_death');
        s.once('animationcomplete', () => {
            const smoke = this.scene.add.sprite(s.x, s.y, 'fx_death_smoke').setDepth(s.depth + 1).setScale(Math.max(0.6, s.displayWidth / 64));
            smoke.play('fx_death_smoke');
            smoke.once('animationcomplete', () => smoke.destroy());
            this.scene.tweens.add({ targets: s, alpha: 0, duration: 300, onComplete: () => this.destroy() });
        });
        this.scene.onEnemyKilled(this);
    }

    destroy ()
    {
        this.sprite.destroy();
        this.hpBar.destroy();
        this.clearFx();
        this.gone = true;
    }

    retreat ()
    {
        // used at sunrise: the monsters flee back into the forest
        if (!this.alive) return;
        this.alive = false;
        this.hpBar.clear();
        this.clearFx();
        const s = this.sprite;
        if (this.def.cocoon)
        {
            this.scene.tweens.add({ targets: s, alpha: 0, duration: 1600, onComplete: () => this.destroy() });
            return;
        }
        const a = Math.atan2(s.y - this.scene.camp.y, s.x - this.scene.camp.x);
        s.body.setVelocity(Math.cos(a) * 220, Math.sin(a) * 220);
        this.face(a, true);
        this.scene.tweens.add({ targets: s, alpha: 0, duration: 1600, onComplete: () => this.destroy() });
    }

    // -------------------------------------------------------------- targeting
    pickTarget ()
    {
        const g = this.scene;
        const p = g.player;
        const def = this.def;
        if (this.forceTarget && this.forceTarget.alive !== false) return this.forceTarget;

        const pd = p.alive ? Math.hypot(p.x - this.x, p.y - this.y) : Infinity;
        if (this.blockedBy && !this.blockedBy.destroyed && g.time.now - this.blockedAt < 400) return this.blockedBy;
        if (pd < def.aggro) return p;
        if (def.prefers === 'player' && pd < def.aggro * 1.6) return p;
        if (def.prefers === 'structure')
        {
            let best = null, bd = 900;
            for (const st of g.structures())
            {
                const d = Math.hypot(st.x - this.x, st.y - this.y);
                if (d < bd) { bd = d; best = st; }
            }
            if (best) return best;
        }
        return g.camp;
    }

    update (time, dt)
    {
        if (!this.alive) return;
        const s = this.sprite;
        s.setDepth(this.def.flying ? 2500 + s.y * 0.01 : s.y);
        this.tickStatus(time);
        if (!this.alive) return;

        // tint feedback
        if (this.flashUntil > time) s.setTint(0xffffff).setTintMode(TintModes.FILL);
        else
        {
            s.setTintMode(TintModes.MULTIPLY);
            const st = this.status;
            const tint = st.frozen > time ? STATUS_TINT.freeze : st.paralyze > time ? STATUS_TINT.paralyze
                : st.burn ? STATUS_TINT.burn : st.poison ? STATUS_TINT.poison : st.slow > time ? STATUS_TINT.slow : this.def.tint;
            if (tint) s.setTint(tint); else s.clearTint();
        }

        this.drawHp();
        if (this.def.cocoon) return this.updateCocoon(time);
        this.turn(dt);

        if (time < this.knockUntil) return;
        if (this.status.frozen > time || this.status.paralyze > time)
        {
            s.body.setVelocity(0, 0);
            s.anims.pause();
            return;
        }
        if (s.anims.isPaused) s.anims.resume();

        if (BUSY.has(this.state)) { s.body.setVelocity(0, 0); return; }

        if (time > this.retargetAt || !this.target || this.target.destroyed || this.target.alive === false)
        {
            this.target = this.pickTarget();
            this.retargetAt = time + 400;
        }
        const t = this.target;
        if (!t) return;

        // queen ant lays eggs on a timer
        if (this.def.eggs && time > this.nextEggs)
        {
            this.layEggs(time);
            return;
        }
        // caterpillar: fart when Zhizhi comes close (not in the middle of a bite)
        const p = this.scene.player;
        if (this.def.fart && this.state === 'move' && time > this.nextFart && p.alive && Math.hypot(p.x - this.x, p.y - this.y) < this.def.fart.near)
        {
            this.doFart();
            return;
        }
        // scorpion: tail sting whenever its target is within reach and the sting is ready
        if (this.def.sting && this.state === 'move' && time > this.nextSting && Math.hypot(t.x - this.x, t.y - this.y) - (t.r ?? 14) < this.def.sting.near)
        {
            this.doSting(t);
            return;
        }

        const slow = this.status.slow > time ? 0.45 : 1;
        const tr = t.r ?? 14;
        const dx = t.x - this.x, dy = t.y - this.y;
        const dist = Math.hypot(dx, dy) - tr - this.radius;
        if (dist > this.def.range)
        {
            const a = Math.atan2(dy, dx);
            s.body.setVelocity(Math.cos(a) * this.def.speed * slow, Math.sin(a) * this.def.speed * slow);
            this.face(a);
            if (s.anims.currentAnim?.key !== this.def.anim + '_move' && !s.anims.isPlaying) s.play(this.def.anim + '_move');
            else if (s.anims.currentAnim?.key !== this.def.anim + '_move' && this.state === 'move') s.play(this.def.anim + '_move');
        }
        else
        {
            const a = Math.atan2(dy, dx);
            this.face(a);
            if (this.def.darts)
            {
                // the butterfly keeps circling its target while it reloads
                if (time > (this.strafeFlip || 0)) { this.strafeDir *= -1; this.strafeFlip = time + PMath.Between(1400, 2600); }
                const sa = a + Math.PI / 2 * this.strafeDir;
                s.body.setVelocity(Math.cos(sa) * this.def.speed * 0.6 * slow, Math.sin(sa) * this.def.speed * 0.6 * slow);
            }
            else s.body.setVelocity(0, 0);
            if (time >= this.nextAttack) this.attack(t, time);
        }
    }

    attack (t, time)
    {
        const s = this.sprite;
        this.nextAttack = time + this.def.cd;
        if (this.def.breath) return this.breathe(t, time);
        if (this.def.darts) return this.cast(t);
        this.state = 'attack';
        s.play(this.def.anim + '_attack');
        this.scene.time.delayedCall(220, () => {
            if (!this.alive) return;
            const dist = Math.hypot(t.x - this.x, t.y - this.y) - (t.r ?? 14) - this.radius;
            if (dist <= this.def.range + 12)
            {
                const mult = t.isStructure || t.isCamp ? this.def.structMult : 1;
                t.damage(this.def.dmg * mult, this);
                if (t.isStructure || t.isCamp) this.scene.combat.woodChips(t.x + PMath.Between(-15, 15), t.y + PMath.Between(-15, 15));
            }
        });
        s.once('animationcomplete', () => {
            if (!this.alive) return;
            this.state = 'move';
            s.play(this.def.anim + '_move');
        });
    }

    breathe (t, time)
    {
        const s = this.sprite;
        const br = this.def.breath;
        this.state = 'charge';
        s.play(this.def.anim + '_charge');
        this.scene.time.delayedCall(br.charge, () => {
            if (!this.alive) return;
            this.state = 'breath';
            s.play(this.def.anim + '_attack');
            const a = Math.atan2(t.y - this.y, t.x - this.x);
            this.face(a, true);
            const reach = this.def.range + (t.r ?? 14) + this.radius;
            // the flame art points down with its narrow end at the top: put that
            // end at the lizard's mouth and stretch it out to the full reach
            const mouth = 0.45 * s.height * this.k;
            const fire = this.scene.add.sprite(this.x + Math.cos(a) * mouth, this.y + Math.sin(a) * mouth, 'fx_fire_breath')
                .setOrigin(0.5, 0.02).setRotation(a - Math.PI / 2).setDepth(2950)
                .setScale(Math.max(0.3, (reach - mouth) / FLAME_LENGTH));
            fire.play('fx_fire_breath');
            this.fire = fire;
            for (let i = 0; i < br.ticks; i++)
            {
                this.scene.time.delayedCall(i * br.duration / br.ticks, () => {
                    if (!this.alive) return;
                    this.scene.fireCone(this, a, reach, this.def.dmg, br.burn);
                });
            }
            this.scene.time.delayedCall(br.duration, () => {
                fire.destroy();
                if (this.fire === fire) this.fire = null;
                if (!this.alive) return;
                this.state = 'move';
                s.play(this.def.anim + '_move');
            });
        });
    }

    layEggs (time)
    {
        const s = this.sprite;
        const eg = this.def.eggs;
        this.nextEggs = time + eg.every;
        this.state = 'lay';
        s.body.setVelocity(0, 0);
        s.play(this.def.anim + '_attack');
        s.once('animationcomplete', () => {
            if (!this.alive) return;
            for (let i = 0; i < eg.count; i++)
            {
                // eggs come out of the abdomen, behind the queen
                const back = this.heading + Math.PI;
                this.scene.layEgg(this.x + Math.cos(back) * 70 + PMath.Between(-30, 30), this.y + Math.sin(back) * 70 + PMath.Between(-30, 30), eg.hatch);
            }
            this.state = 'move';
            s.play(this.def.anim + '_move');
        });
    }

    // ------------------------------------------------------------- bosses
    destroyTelegraph ()
    {
        this.telegraph?.destroy();
        this.telegraph = null;
    }

    clearFx ()
    {
        this.fire?.destroy();
        this.fire = null;
        this.destroyTelegraph();
    }

    // Caterpillar: stop, fart, leave a white cloud over its back half.
    doFart ()
    {
        const s = this.sprite;
        const f = this.def.fart;
        this.state = 'fart';
        this.nextFart = this.scene.time.now + f.every;
        s.body.setVelocity(0, 0);
        s.play(this.def.anim + '_fart');
        // the cloud starts to show in the art's 3rd frame
        this.scene.time.delayedCall(2 * 1000 / s.anims.currentAnim.frameRate, () => {
            if (!this.alive) return;
            const back = this.heading + Math.PI;
            this.scene.bossFx.fartCloud(this.x + Math.cos(back) * 24, this.y + Math.sin(back) * 24, f.cloudR, f.lasts, { dps: f.dps, slow: f.slow });
        });
        s.once('animationcomplete', () => {
            if (!this.alive) return;
            this.state = 'move';
            s.play(this.def.anim + '_move');
        });
    }

    // Cocoon: one art frame per damage stage; shakes when about to hatch.
    updateCocoon (time)
    {
        const s = this.sprite;
        s.body.setVelocity(0, 0);
        const f = this.hp / this.maxHp;
        s.setFrame(f > 2 / 3 ? 0 : f > 1 / 3 ? 1 : 2);
        const left = this.hatchAt - time;
        s.setRotation(left < 4000 ? Math.sin(time / (left < 1500 ? 30 : 70)) * 0.07 : 0);
        if (left <= 0) this.breakOut(false);
    }

    // Cocoon -> butterfly. Broken by Zhizhi (weakened) the butterfly comes out
    // hurt; left alone it hatches at full strength.
    breakOut (weakened)
    {
        if (!this.alive) return;
        const g = this.scene;
        const c = this.def.cocoon;
        const s = this.sprite;
        this.alive = false;
        this.hpBar.clear();
        s.body.setVelocity(0, 0);
        s.body.enable = false;
        s.setRotation(0).clearTint();
        s.anims.resume();
        s.play(this.def.anim + '_break');
        g.toast(weakened ? '繭被打破了！蝴蝶虛弱地爬了出來…' : '蝴蝶破繭而出了！', '#ff6a50', 26);
        // keep the wave open until the butterfly is out
        const token = g.waveToken;
        g.pendingSpawns++;
        s.once('animationcomplete', () => {
            if (token !== g.waveToken) { this.destroy(); return; }
            g.pendingSpawns--;
            if (g.phase === 'night')
            {
                const b = g.spawnEnemy(c.into, s.x, s.y);
                if (weakened) b.hp = Math.round(b.maxHp * c.weakened);
                b.flashUntil = g.time.now + 200;
            }
            g.tweens.add({ targets: s, alpha: 0, duration: 250, onComplete: () => this.destroy() });
        });
    }

    // Butterfly: shake out poison. Alternates a spread of darts at the target
    // with poison dust patches dropped on and around it.
    cast (t)
    {
        const s = this.sprite;
        const def = this.def;
        this.state = 'cast';
        this.attackCount++;
        const dust = def.dust && this.attackCount % 2 === 0;
        s.play(def.anim + '_attack');
        // darts / dust leave in the art's 3rd frame
        this.scene.time.delayedCall(2 * 1000 / s.anims.currentAnim.frameRate, () => {
            if (!this.alive) return;
            const a = Math.atan2(t.y - this.y, t.x - this.x);
            this.face(a, true);
            if (dust)
            {
                const d = def.dust;
                for (let i = 0; i < d.count; i++)
                {
                    const o = i === 0 ? 0 : PMath.Between(55, 95);
                    const oa = Math.random() * Math.PI * 2;
                    this.scene.bossFx.poisonDust(t.x + Math.cos(oa) * o, t.y + Math.sin(oa) * o, d.r, d.lasts, { dps: d.dps, poison: d.poison });
                }
            }
            else
            {
                const d = def.darts;
                const mouth = 0.3 * s.height * this.k;
                for (let i = 0; i < d.count; i++)
                {
                    const da = a + (i - (d.count - 1) / 2) * d.spread;
                    this.scene.bossFx.dart(this.x + Math.cos(a) * mouth, this.y + Math.sin(a) * mouth, da,
                        { dmg: def.dmg, speed: d.speed, poison: d.poison, structMult: def.structMult, src: this });
                }
            }
        });
        s.once('animationcomplete', () => {
            if (!this.alive) return;
            this.state = 'move';
            s.play(def.anim + '_move');
        });
    }

    // Scorpion: raise the tail, mark the spot in front of it, then sting it.
    doSting (t)
    {
        const s = this.sprite;
        const st = this.def.sting;
        const g = this.scene;
        this.state = 'sting';
        this.nextSting = g.time.now + st.every;
        this.nextAttack = Math.max(this.nextAttack, g.time.now + this.def.cd);
        s.body.setVelocity(0, 0);
        const a = Math.atan2(t.y - this.y, t.x - this.x);
        this.face(a, true);
        const d = PMath.Clamp(Math.hypot(t.x - this.x, t.y - this.y) - (t.r ?? 14) * 0.5, this.radius, st.reach);
        const x = this.x + Math.cos(a) * d, y = this.y + Math.sin(a) * d;
        s.play(this.def.anim + '_sting');
        // the tail comes down in the art's 4th frame: that is when it hits
        const windup = 3 * 1000 / s.anims.currentAnim.frameRate;

        const mark = g.add.graphics().setDepth(2940);
        this.telegraph = mark;
        const k = { v: 0 };
        g.tweens.add({
            targets: k, v: 1, duration: windup,
            onUpdate: () => {
                mark.clear();
                mark.fillStyle(0xff3020, 0.12 + 0.22 * k.v).fillCircle(x, y, st.r);
                mark.lineStyle(2, 0xff5040, 0.5 + 0.5 * k.v).strokeCircle(x, y, st.r * (1.15 - 0.15 * k.v));
            }
        });
        g.time.delayedCall(windup, () => {
            if (this.telegraph === mark) this.destroyTelegraph(); else mark.destroy();
            if (!this.alive) return;
            g.combat.ring(x, y, st.r, 0xff6040, 4, 260, true);
            g.cameras.main.shake(140, 0.004);
            const inside = (o, r = 14) => Math.hypot(o.x - x, o.y - y) <= st.r + r;
            const p = g.player;
            if (p.alive && inside(p, p.r))
            {
                p.damage(st.dmg, this);
                p.poison(st.poison);
            }
            for (const b of g.structures()) if (inside(b, b.r)) b.damage(st.dmg * this.def.structMult, this);
            if (inside(g.camp, g.camp.r)) g.camp.damage(st.dmg * this.def.structMult);
        });
        s.once('animationcomplete', () => {
            if (!this.alive) return;
            this.state = 'move';
            s.play(this.def.anim + '_move');
        });
    }

    drawHp ()
    {
        const g = this.hpBar;
        g.clear();
        if (this.def.boss === 'boss' || this.hp >= this.maxHp) return;
        const w = Math.max(28, this.radius * 2);
        const x = this.x - w / 2, y = this.y - this.radius * 1.4 - 10;
        g.fillStyle(0x000000, 0.7).fillRect(x - 1, y - 1, w + 2, 6);
        g.fillStyle(0xe04040, 1).fillRect(x, y, w * Math.max(0, this.hp / this.maxHp), 4);
    }
}

function texFor (anim)
{
    return {
        termite: 'termite_move', ant: 'ant_move', woodpecker: 'woodpecker_fly', beaver: 'beaver_run', lizard: 'lizard_crawl', queen: 'queen_idle',
        caterpillar: 'caterpillar_crawl', cocoon: 'cocoon_damage', butterfly: 'butterfly_fly', scorpion: 'scorpion_crawl'
    }[anim];
}
