// Zhizhi: movement, weapon handling (all 20 weapon behaviours), health and
// his animations (hand-drawn sheets: one row per facing, see assets.js).
import { Math as PMath, TintModes } from 'phaser';
import { WEAPONS } from '../data/weapons.js';
import { ZHIZHI_ACTIONS, ZHIZHI_TRAILS } from '../assets.js';
import { weaponTexture } from '../ui/buildArt.js';
import { S, equipped, changed } from '../state.js';

const SPEED = 175;
const SPRINT = 1.6;   // speed multiplier while Shift is held
const CHARGE_MS = 800;
const POISON_PER_TICK = 1.5;   // boss poison damage every 0.5 s
const ART_SCALE = 0.75;   // 96 px frames (character ~84 px tall) -> ~63 px on screen
const TRAIL_DEPTH = 3000; // with the other attack VFX (Combat), under the night overlay

// which body animation an attack plays
const THRUSTS = new Set(['thrust', 'trident', 'shield']);
const attackAction = (def) => def.kind === 'ranged' ? 'shoot' : THRUSTS.has(def.pattern) ? 'thrust' : 'slash';
const actionMs = (act) => { const [, frames, fps] = ZHIZHI_ACTIONS[act]; return frames / fps * 1000; };

export class Player
{
    constructor (scene, x, y)
    {
        this.scene = scene;
        this.maxHp = 100;
        this.hp = 100;
        this.alive = true;
        this.r = 14;
        this.aim = 0;
        this.nextAttack = 0;
        this.step = 0;
        this.swing = null;
        this.charging = false;
        this.rev = 0;
        this.blocking = false;

        const s = scene.physics.add.sprite(x, y, 'zhizhi_idle').setScale(ART_SCALE);
        // feet circle, 12 px in the world (body offsets / radius are in frame px)
        const r = 12 / ART_SCALE;
        s.body.setCircle(r, 48 - r, 72 - r);
        s.body.setCollideWorldBounds(true);
        this.sprite = s;
        this.dir = 'down';
        this.action = null;        // one-shot action animation: { name, until }
        this.scripted = false;     // a story animation owns Zhizhi: no moving / attacking (see freeze())
        this.playBody('idle');

        this.trails = [];          // blade trail sprites following him (see trail())
        this.weaponSprite = scene.add.image(x, y, 'weapon_sword').setVisible(false);
        this.chargeBar = scene.add.graphics();
        this.aimPath = scene.add.graphics().setDepth(4001);   // above the night overlay
        this.currentWeaponUid = undefined;
    }

    get x () { return this.sprite.x; }
    get y () { return this.sprite.y + 8; }

    syncWeapon ()
    {
        const item = equipped();
        if ((item?.uid ?? null) === this.currentWeaponUid) return;
        this.currentWeaponUid = item?.uid ?? null;
        this.charging = false;
        this.rev = 0;
        if (!item || WEAPONS[item.id].kind === 'structure')
        {
            this.weaponSprite.setVisible(false);
            return;
        }
        const def = WEAPONS[item.id];
        const len = { greatsword: 0.62, spear: 0.6, trident: 0.6, staff: 0.6, meteor_hammer: 0.55, sniper_rifle: 0.55, shield: 0.38, pistol: 0.32 }[item.id] ?? 0.45;
        this.weaponSprite.setTexture(weaponTexture(this.scene, item)).setScale(len).setOrigin(def.kind === 'ranged' ? 0.3 : 0.2, 0.5).setVisible(true);
    }

    damage (amount, src)
    {
        if (!this.alive) return;
        if (this.blocking && src)
        {
            const a = Math.atan2(src.y - this.y, src.x - this.x);
            if (Math.abs(PMath.Angle.Wrap(a - this.aim)) < Math.PI / 2.4)
            {
                amount *= 0.2;
                this.scene.combat.ring(this.x + Math.cos(this.aim) * 20, this.y + Math.sin(this.aim) * 20, 20, 0xffffff, 3, 150, false);
                // a blocked melee hit shoves the attacker back (not shooters far away:
                // blocking a dart doesn't push the butterfly across the map)
                const dist = Math.hypot(src.x - this.x, src.y - this.y);
                if (src.alive && src.knockback && dist <= (src.radius ?? 20) + (src.def?.range ?? 0) + 60)
                {
                    const k = WEAPONS[equipped()?.id]?.knock ?? 150;
                    src.knockback(Math.cos(a) * k, Math.sin(a) * k);
                }
            }
        }
        this.hp = Math.max(0, this.hp - amount);
        this.hurtUntil = this.scene.time.now + 120;
        this.scene.combat.damageNumber(this.x, this.y - 30, amount, 0xff6060);
        if (this.hp <= 0) this.scene.onPlayerDeath();
        changed('hp');
    }

    // boss poison (butterfly darts / dust, scorpion sting): a few HP every
    // half second for ms; a fresh dose only extends the timer
    poison (ms)
    {
        const now = this.scene.time.now;
        if (!this.poisoned || now > this.poisoned.until) this.poisoned = { until: now + ms, next: now + 500 };
        else this.poisoned.until = Math.max(this.poisoned.until, now + ms);
    }

    tickPoison (time)
    {
        const p = this.poisoned;
        if (!p) return;
        if (time > p.until || !this.alive) { this.poisoned = null; return; }
        if (time >= p.next)
        {
            p.next = time + 500;
            this.damage(POISON_PER_TICK);
        }
    }

    heal (n)
    {
        this.hp = Math.min(this.maxHp, this.hp + n);
        // healing happens at the bench while the world is paused: play it once the world runs
        this.pendingAction = 'repair';
        changed('hp');
    }

    // ----------------------------------------------------------- animation
    // facing from the aim: down / up (front / back rows) or side (mirrored for left)
    faceFromAim ()
    {
        const s = Math.sin(this.aim);
        this.dir = s > 0.72 ? 'down' : s < -0.72 ? 'up' : 'side';
        this.sprite.setFlipX(Math.cos(this.aim) < 0);
    }

    // play zhizhi_<name>_<dir>; switching facing mid-animation keeps its progress
    playBody (name)
    {
        const s = this.sprite;
        const key = `zhizhi_${name}_${this.dir}`;
        const cur = s.anims.currentAnim?.key;
        if (cur === key) return;
        const sameAction = cur && cur.startsWith(`zhizhi_${name}_`) && s.anims.isPlaying;
        const frame = sameAction ? s.anims.currentFrame.index - 1 : 0;
        s.play({ key, startFrame: frame });
    }

    // a one-shot action (slash, thrust, shoot, repair, build) over walk / idle
    act (name)
    {
        const now = this.scene.time.now;
        // rapid fire: keep the current shot going instead of restarting every bullet
        if (this.action?.name === name && name === 'shoot' && this.action.until > now) { this.action.until = now + actionMs(name); return; }
        this.action = { name, until: now + actionMs(name) };
        if (!this.scripted) this.sprite.play({ key: `zhizhi_${name}_${this.dir}`, startFrame: 0 });
    }

    // Hand-drawn blade trail (attack_animation/ sheets) centred on Zhizhi, in the
    // row of his facing and mirrored with him. It has the frame count and speed
    // of his slash / thrust body animation, so the two play in step. Tinted with
    // the socketed gem's colour like the procedural trails.
    trail (kind, color = 0xffffff)
    {
        const key = `zhizhi_trail_${kind}_${this.dir}`;
        if (!ZHIZHI_TRAILS[kind] || !this.scene.anims.exists(key)) return;
        const s = this.scene.add.sprite(this.sprite.x, this.sprite.y, 'zhizhi_trail_' + kind)
            .setScale(ART_SCALE).setFlipX(this.sprite.flipX).setDepth(TRAIL_DEPTH);
        if (color !== 0xffffff) s.setTint(color);
        s.play(key);
        this.trails.push(s);
        s.once('animationcomplete', () => {
            this.trails = this.trails.filter((t) => t !== s);
            s.destroy();
        });
    }

    // trails stay on him while he moves
    followTrails ()
    {
        for (const t of this.trails) t.setPosition(this.sprite.x, this.sprite.y);
    }

    // ------------------------------------------------- scripted animations
    // While `scripted` is set a story animation owns the sprite (dropping off the
    // windowsill, falling apart, reassembling): Zhizhi cannot move, attack or
    // interact. It ends when the animation itself finishes, not after a fixed
    // time, so it is safe across dialogs (they pause the scene's timers and
    // animations).
    freeze ()
    {
        this.scripted = true;
        this.action = null;
        this.pendingAction = null;
        this.charging = false;
        this.swing = null;
        this.sprite.body.setVelocity(0, 0);
    }

    // Falls apart (散架 death sheet). With `reassembleAfter` (ms) the pieces snap
    // back together after that pause; without it he stays in pieces until
    // reassemble() is called (death -> respawn at the campfire).
    fallApart (reassembleAfter = 0, onDone = null)
    {
        const s = this.sprite;
        this.freeze();
        for (const t of this.trails) t.destroy();
        this.trails = [];
        s.setFlipX(Math.cos(this.aim) < 0);
        s.play('zhizhi_death');
        if (!reassembleAfter) return;
        s.once('animationcomplete-zhizhi_death', () => {
            this.scene.time.delayedCall(reassembleAfter, () => this.reassemble(onDone));
        });
    }

    // the death sheet played backwards; control returns when it has finished
    reassemble (onDone = null)
    {
        const s = this.sprite;
        this.freeze();
        s.playReverse('zhizhi_death');
        s.once('animationcomplete-zhizhi_death', () => {
            this.scripted = false;
            onDone?.();
        });
    }

    updateAnim (time, moving)
    {
        if (this.action && time >= this.action.until) this.action = null;
        if (this.action) this.playBody(this.action.name);
        else this.playBody(moving ? 'walk' : 'idle');
    }

    update (time, dt, input)
    {
        const s = this.sprite;
        this.syncWeapon();
        this.tickPoison(time);
        if (this.hurtUntil > time) s.setTint(0xff5050).setTintMode(TintModes.FILL);
        else if (this.poisoned) s.setTintMode(TintModes.MULTIPLY).setTint(0xb8ff8a);
        else s.setTintMode(TintModes.MULTIPLY).clearTint();
        // dead or in a story animation: no moving, no attacking, no weapon in hand
        const frozen = !this.alive || this.scripted;
        this.weaponSprite.setAlpha(frozen ? 0 : 1);
        if (frozen)
        {
            s.body.setVelocity(0, 0);
            s.setDepth(s.y);
            this.chargeBar.clear();
            this.aimPath.clear();
            return;
        }

        // ---- movement
        const vx = (input.mr ? 1 : 0) - (input.ml ? 1 : 0);
        const vy = (input.md ? 1 : 0) - (input.mu ? 1 : 0);
        const len = Math.hypot(vx, vy) || 1;
        let speed = SPEED;
        // sprint (Shift); blocking or drawing a bow / slingshot still slows him down
        const sprinting = !!input.sprint && !this.blocking && !this.charging && !!(vx || vy);
        if (sprinting) speed *= SPRINT;
        if (this.blocking || this.charging) speed *= 0.55;
        if (this.slowUntil > time) speed *= this.slowMult ?? 0.5;   // standing in a fart cloud
        s.body.setVelocity(vx / len * speed, vy / len * speed);
        s.anims.timeScale = sprinting && !this.action ? SPRINT : 1;   // faster legs, normal attacks
        const moving = vx || vy;

        this.aim = input.aim;
        this.faceFromAim();
        if (this.pendingAction) { this.act(this.pendingAction); this.pendingAction = null; }
        this.updateAnim(time, moving);
        s.setDepth(s.y);
        this.followTrails();

        // ---- weapon
        const item = equipped();
        const def = item ? WEAPONS[item.id] : null;
        this.blocking = false;
        if (def && def.kind !== 'structure') this.handleWeapon(time, dt, item, def, input);
        else if (input.pressed && def?.kind === 'structure') this.scene.toast('拒馬要用 B（建造模式）放置，不能拿在手上。');

        this.drawWeapon(time);
        this.drawCharge(def);
        this.drawAimPath(def);
    }

    handleWeapon (time, dt, item, def, input)
    {
        const ready = time >= this.nextAttack;
        const doAttack = (ctx = {}) => {
            const trail = (kind, color) => this.trail(kind, color);
            const vis = this.scene.combat.perform(this, item, this.aim, { step: this.step, trail, ...ctx });
            this.step++;
            this.swing = { ...vis, start: time };
            this.act(attackAction(def));
            this.nextAttack = time + def.cd;
        };

        switch (def.pattern)
        {
            case 'charge': {
                const ammoKey = def.ammo;
                if (input.pressed && ready)
                {
                    if (S()[ammoKey] <= 0)
                    {
                        this.scene.toast(ammoKey === 'pebbles' ? '石頭用完了！去撿石頭，彈弓才能發射。' : '箭用完了！打開背包（Tab）用樹枝做箭。');
                        return;
                    }
                    this.charging = true;
                    this.chargeStart = time;
                }
                if (this.charging && !input.fire)
                {
                    this.charging = false;
                    if (S()[ammoKey] <= 0) return;
                    S()[ammoKey]--;
                    changed('ammo');
                    doAttack({ charge: Math.min(1, (time - this.chargeStart) / CHARGE_MS) });
                }
                return;
            }
            case 'gatling': {
                const combat = this.scene.combat;
                // overheated: no spinning, no shooting until it has cooled
                if (combat.overheated(item)) { this.rev = 0; return; }
                if (input.fire) this.rev = Math.min(def.revMs, this.rev + dt);
                else this.rev = Math.max(0, this.rev - dt * 2);
                if (input.fire && this.rev >= def.revMs && ready)
                {
                    doAttack();
                    if (combat.addHeat(item, this.x, this.y)) this.rev = 0;
                }
                return;
            }
            case 'shield':
                this.blocking = input.alt;
                if (input.fire && ready && !input.alt) doAttack();
                return;
            default:
                // melee & guns: click (or hold) to attack whenever the cooldown allows
                if (input.fire && ready) doAttack();
        }
    }

    drawWeapon (time)
    {
        const w = this.weaponSprite;
        if (!w.visible) return;
        const sw = this.swing;
        let rot = 0, push = 0, scale = 1;
        if (sw)
        {
            const t = Math.min(1, (time - sw.start) / Math.max(1, sw.ms));
            const arc = PMath.DegToRad(sw.arc || 120) / 2;
            switch (sw.kind)
            {
                case 'swing': rot = PMath.Linear(-arc * sw.dir, arc * sw.dir, PMath.Easing.Cubic.Out(t)); break;
                case 'twin': rot = t < 0.5 ? PMath.Linear(-arc, arc, t * 2) : PMath.Linear(arc, -arc, (t - 0.5) * 2); break;
                case 'spin': rot = t * Math.PI * 2; break;
                case 'thrust': push = Math.sin(t * Math.PI) * 26; break;
                case 'trident': if (t < 0.5) push = Math.sin(t * 2 * Math.PI) * 26; else rot = PMath.Linear(-0.8, 0.8, (t - 0.5) * 2); break;
                case 'chop': rot = PMath.Linear(-1.9, 0.3, PMath.Easing.Quadratic.In(t)); break;
                case 'smash':
                    if (t < 0.72) { rot = PMath.Linear(0, -2.1, t / 0.72); scale = 1 + 0.25 * t; }
                    else rot = PMath.Linear(-2.1, 0.15, (t - 0.72) / 0.28);
                    break;
                case 'bash': push = Math.sin(t * Math.PI) * 20; break;
                case 'recoil': push = -Math.sin(t * Math.PI) * 6; break;
            }
            if (t >= 1 && sw.kind !== 'spin') this.swing = null;
            if (sw.kind === 'spin' && t >= 1) this.swing = null;
        }
        if (this.blocking) rot = 0, push = 8;
        const a = this.aim;
        const hx = this.sprite.x + Math.cos(a) * (8 + push);
        const hy = this.sprite.y + 4 + Math.sin(a) * (8 + push);
        w.setPosition(hx, hy);
        w.setRotation(a + rot);
        w.setFlipY(Math.cos(a) < 0);
        w.setScale(this.weaponBaseScale() * scale);
        w.setDepth(this.sprite.depth + (Math.sin(a) > 0 ? 1 : -1));
        const tint = this.scene.combat.heatTint(equipped());   // gatling glows as it heats up
        if (tint) w.setTint(tint); else w.clearTint();
    }

    weaponBaseScale ()
    {
        const item = equipped();
        if (!item) return 0.45;
        return { greatsword: 0.62, spear: 0.6, trident: 0.6, staff: 0.6, meteor_hammer: 0.55, sniper_rifle: 0.55, shield: 0.38, pistol: 0.32 }[item.id] ?? 0.45;
    }

    // While a bow / slingshot is drawn, and always with the sniper rifle: the
    // shot's straight path up to its range, stopping at the first monster it
    // would hit (shots only hit one).
    drawAimPath (def)
    {
        const g = this.aimPath;
        g.clear();
        // bow / slingshot: while drawn, brightening as it charges.
        // sniper rifle (the only gun with a path): always, bright once reloaded.
        const now = this.scene.time.now;
        let v;
        if (this.charging && def?.pattern === 'charge') v = Math.min(1, (now - this.chargeStart) / CHARGE_MS);
        else if (equipped()?.id === 'sniper_rifle') v = PMath.Clamp(1 - (this.nextAttack - now) / def.cd, 0, 1);
        else return;
        const cos = Math.cos(this.aim), sin = Math.sin(this.aim);
        const x0 = this.x + cos * 22, y0 = this.y + sin * 22;   // where Combat.fire launches it
        const range = def.range || 500;

        // first monster along the line (same hit test as the projectile)
        let len = range, target = null;
        for (const e of this.scene.enemies)
        {
            if (!e.alive) continue;
            const t = (e.x - x0) * cos + (e.y - y0) * sin;          // distance along the path
            if (t < 0 || t > len + e.radius) continue;
            const off = Math.abs((e.x - x0) * sin - (e.y - y0) * cos); // distance from the path
            const r = e.radius + 6;
            if (off > r) continue;
            const hitAt = Math.max(0, t - Math.sqrt(r * r - off * off));
            if (hitAt < len) { len = hitAt; target = e; }
        }

        const color = v >= 1 ? 0xffe060 : 0xffffff;
        const alpha = 0.35 + 0.55 * v;
        for (let d = 6; d < len; d += 14)
        {
            g.fillStyle(color, alpha * (1 - 0.5 * d / range));
            g.fillCircle(x0 + cos * d, y0 + sin * d, d % 28 < 14 ? 2.2 : 1.6);
        }
        const ex = x0 + cos * len, ey = y0 + sin * len;
        if (target)
        {
            g.lineStyle(2, 0xff7f62, 0.5 + 0.5 * v);
            g.strokeCircle(target.x, target.y, target.radius + 8);
        }
        else
        {
            g.lineStyle(2, color, alpha * 0.6);
            g.lineBetween(ex - 5, ey - 5, ex + 5, ey + 5);
            g.lineBetween(ex - 5, ey + 5, ex + 5, ey - 5);
        }
    }

    drawCharge (def)
    {
        const g = this.chargeBar;
        g.clear();
        let v = 0;
        if (this.charging) v = Math.min(1, (this.scene.time.now - this.chargeStart) / CHARGE_MS);
        else if (def?.pattern === 'gatling' && this.rev > 0) v = this.rev / def.revMs;
        const x = this.sprite.x - 20, y = this.sprite.y - 44;
        g.setDepth(2990);
        if (v > 0)
        {
            g.fillStyle(0x000000, 0.7).fillRect(x - 1, y - 1, 42, 7);
            g.fillStyle(v >= 1 ? 0xffe060 : 0xffffff, 1).fillRect(x, y, 40 * v, 5);
        }
        // gatling heat, under the spin-up bar: orange, flashing red when overheated
        const item = equipped();
        const h = def?.overheat && item ? this.scene.combat.heat.get(item.uid) : null;
        if (h && h.v > 0)
        {
            const hy = y + 8;
            const hot = h.lock > 0 ? (Math.floor(this.scene.time.now / 120) % 2 ? 0xff3020 : 0xffa080) : 0xff8a30;
            g.fillStyle(0x000000, 0.7).fillRect(x - 1, hy - 1, 42, 6);
            g.fillStyle(hot, 1).fillRect(x, hy, 40 * h.v, 4);
        }
    }
}
