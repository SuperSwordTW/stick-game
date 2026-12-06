// Attack execution shared by Zhizhi and pedestal turrets: hit detection,
// status effects, projectiles and the motion-trail VFX (white by default,
// coloured by the socketed gem).
import { Math as PMath } from 'phaser';
import { WEAPONS } from '../data/weapons.js';
import { GEMS } from '../data/gems.js';

const FX_DEPTH = 3000;
const TURRET_MELEE_MULT = 1.15;
const COOL_DELAY = 350;   // ms without firing before an overheating gun starts to cool

export class Combat
{
    constructor (scene)
    {
        this.scene = scene;
        this.projectiles = [];
        this.heat = new Map();   // weapon uid -> { v: 0..1, lock: ms left overheated }
    }

    // ---------------------------------------------------------------- overheat
    // Guns with `overheat` (the gatling gun) heat up as they fire, whoever holds
    // them: the heat belongs to the weapon, so it follows it from Zhizhi's hands
    // onto a turret and back. Cooled in update(), so a paused world stays as is.
    heatOf (item)
    {
        let h = this.heat.get(item.uid);
        if (!h) this.heat.set(item.uid, h = { v: 0, lock: 0, idle: 0, oh: WEAPONS[item.id].overheat });
        return h;
    }

    overheated (item) { return this.heatOf(item).lock > 0; }

    // a shot was fired: returns true if this shot overheated the gun
    // turret: fired from a pedestal, which keeps it locked longer (oh.turretLock)
    addHeat (item, x, y, turret = false)
    {
        const oh = WEAPONS[item.id].overheat;
        if (!oh) return false;
        const h = this.heatOf(item);
        h.v = Math.min(1, h.v + 1 / oh.shots);
        h.idle = 0;
        if (h.v < 1) return false;
        h.lock = h.lockMax = turret ? (oh.turretLock ?? oh.lock) : oh.lock;
        this.scene.floatText(x, y - 30, '過熱！');
        this.ring(x, y, 22, 0xd8d8d8, 3, 400, false);
        return true;
    }

    coolGuns (dt)
    {
        for (const [uid, h] of this.heat)
        {
            if (!h.oh) { this.heat.delete(uid); continue; }
            if (h.lock > 0)
            {
                h.lock = Math.max(0, h.lock - dt);
                h.v = h.lock / (h.lockMax || h.oh.lock);   // the bar drains while it's locked
            }
            else
            {
                // cools only once it has stopped firing for a moment
                h.idle += dt;
                if (h.idle > COOL_DELAY) h.v = Math.max(0, h.v - h.oh.cool * dt / 1000);
            }
            if (!h.v && !h.lock) this.heat.delete(uid);
        }
    }

    // tint for a weapon sprite: hotter = redder, flashing while overheated
    heatTint (item)
    {
        const h = item && this.heat.get(item.uid);
        if (!h) return null;
        if (h.lock > 0) return Math.floor(this.scene.time.now / 120) % 2 ? 0xff4a30 : 0xffa080;
        if (h.v < 0.35) return null;
        const k = (h.v - 0.35) / 0.65;   // white -> orange-red
        const g = Math.round(255 - 150 * k), b = Math.round(255 - 200 * k);
        return (255 << 16) | (g << 8) | b;
    }

    get enemies () { return this.scene.enemies; }

    fxColor (item)
    {
        return item.gem ? GEMS[item.gem].color : 0xffffff;
    }

    // ------------------------------------------------------------------ hits
    applyHit (enemy, dmg, item, fromX, fromY, knock = 0)
    {
        if (!enemy.alive) return;
        const gem = item.gem ? GEMS[item.gem] : null;
        let k = knock;
        if (gem?.effect === 'knockback') k = k * 2.2 + 140;
        enemy.takeDamage(dmg, gem ? gem.color : 0xffffff);
        if (k > 0 && enemy.alive)
        {
            const a = Math.atan2(enemy.y - fromY, enemy.x - fromX);
            enemy.knockback(Math.cos(a) * k, Math.sin(a) * k);
        }
        if (gem && enemy.alive) enemy.applyStatus(gem.effect, dmg);
        if (Math.random() < 0.35) this.woodChips(enemy.x, enemy.y);
    }

    sectorHit (x, y, angle, range, arcDeg, dmg, item, knock)
    {
        let n = 0;
        const half = PMath.DegToRad(arcDeg) / 2;
        for (const e of this.enemies)
        {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - x, e.y - y);
            if (d > range + e.radius) continue;
            const a = Math.atan2(e.y - y, e.x - x);
            if (arcDeg < 360 && Math.abs(PMath.Angle.Wrap(a - angle)) > half + Math.atan2(e.radius, Math.max(d, 1))) continue;
            this.applyHit(e, dmg, item, x, y, knock);
            n++;
        }
        return n;
    }

    lineHit (x, y, angle, length, width, dmg, item, knock)
    {
        let n = 0;
        const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length;
        for (const e of this.enemies)
        {
            if (!e.alive) continue;
            const d = distToSegment(e.x, e.y, x, y, ex, ey);
            if (d <= width / 2 + e.radius)
            {
                this.applyHit(e, dmg, item, x, y, knock);
                n++;
            }
        }
        return n;
    }

    // -------------------------------------------------------------- attacks
    // src: {x, y}; ctx: { turret, charge (0..1), step, trail }
    // ctx.trail(kind, color): the holder draws its own blade trail ('slash' /
    // 'thrust', hand-drawn art for Zhizhi) instead of the procedural sweep / thrust.
    // Returns the visual swing description used by the holder to animate the weapon sprite.
    perform (src, item, angle, ctx = {})
    {
        const def = WEAPONS[item.id];
        const mult = ctx.turret && def.kind === 'melee' ? TURRET_MELEE_MULT : 1;
        const dmg = item.damage * mult;
        const color = this.fxColor(item);
        const x = src.x, y = src.y;
        const time = this.scene.time;
        const step = ctx.step || 0;
        const arc = ctx.turret && def.kind === 'melee' ? Math.max(def.arc, 200) : def.arc;
        const sweep = (sx, sy, r, a, deg, dir, width, ms) => ctx.trail ? ctx.trail('slash', color) : this.sweep(sx, sy, r, a, deg, dir, color, width, ms);
        const thrust = (sx, sy, a, len, width) => ctx.trail ? ctx.trail('thrust', color) : this.thrust(sx, sy, a, len, color, width);

        switch (def.pattern)
        {
            case 'swing': {
                const dir = step % 2 ? -1 : 1;
                this.sectorHit(x, y, angle, def.range, arc, dmg, item, def.knock);
                sweep(x, y, def.range, angle, arc, dir, def.heavy ? 16 : 10, def.heavy ? 260 : 150);
                if (def.orb && item.gem)
                {
                    this.fire(x, y, angle, item, { dmg: dmg * 0.8, proj: 'proj_orb_' + item.gem, hit: 'fx_orb_hit_' + item.gem, scale: 0.6, speed: 520, range: 380, knock: 60 });
                }
                return { kind: 'swing', arc, dir, ms: def.heavy ? 260 : 150 };
            }
            case 'twin': {
                this.sectorHit(x, y, angle, def.range, arc, dmg, item, def.knock);
                sweep(x, y, def.range, angle, arc, 1, 8, 110);
                time.delayedCall(140, () => {
                    this.sectorHit(src.x, src.y, angle, def.range, arc, dmg, item, def.knock);
                    sweep(src.x, src.y, def.range, angle, arc, -1, 8, 110);
                });
                return { kind: 'twin', arc, ms: 260 };
            }
            case 'spin': {
                this.sectorHit(x, y, angle, def.range, 360, dmg, item, def.knock);
                this.ring(x, y, def.range * 0.8, color, 8, 140, false);
                return { kind: 'spin', ms: def.cd };
            }
            case 'meteor': {
                const dir = step % 2 ? -1 : 1;
                this.sectorHit(x, y, angle, def.range, arc, dmg, item, def.knock);
                this.sweep(x, y, def.range, angle, arc, dir, color, 12, 220, true);
                return { kind: 'swing', arc, dir, ms: 220 };
            }
            case 'thrust': {
                this.lineHit(x, y, angle, def.range, 26, dmg, item, def.knock);
                thrust(x, y, angle, def.range, 8);
                return { kind: 'thrust', ms: 160 };
            }
            case 'trident': {
                this.lineHit(x, y, angle, def.range, 34, dmg, item, def.knock);
                thrust(x, y, angle, def.range, 10);
                time.delayedCall(170, () => {
                    this.sectorHit(src.x, src.y, angle, def.range * 0.8, 100, dmg * 0.5, item, def.knock * 0.5);
                    sweep(src.x, src.y, def.range * 0.8, angle, 100, 1, 8, 120);
                });
                return { kind: 'trident', ms: 300 };
            }
            case 'chop': {
                time.delayedCall(110, () => {
                    this.sectorHit(src.x, src.y, angle, def.range, arc, dmg, item, def.knock);
                    this.chop(src.x, src.y, angle, def.range, color);
                });
                return { kind: 'chop', ms: 220 };
            }
            case 'smash': {
                time.delayedCall(340, () => {
                    const cx = src.x + Math.cos(angle) * 40, cy = src.y + Math.sin(angle) * 40;
                    this.sectorHit(cx, cy, angle, def.range, 360, dmg, item, def.knock);
                    this.ring(cx, cy, def.range, color, 10, 320, true);
                    this.scene.cameras.main.shake(120, 0.004);
                    this.woodChips(cx, cy);
                });
                return { kind: 'smash', ms: 460 };
            }
            case 'shield': {
                this.lineHit(x, y, angle, def.range, 50, dmg, item, def.knock);
                thrust(x, y, angle, def.range, 18);
                return { kind: 'bash', ms: 180 };
            }
            case 'charge': {
                const c = ctx.charge ?? 1;
                this.fire(x, y, angle, item, { dmg: dmg * (0.45 + 0.55 * c), speedMult: 0.6 + 0.4 * c });
                return { kind: 'recoil', ms: 120 };
            }
            case 'single':
                this.fire(x, y, angle, item, {});
                this.muzzle(x, y, angle);
                return { kind: 'recoil', ms: 120 };
            case 'shotgun':
                for (let i = 0; i < def.pellets; i++)
                {
                    const a = angle + PMath.DegToRad((i / (def.pellets - 1) - 0.5) * def.spread);
                    this.fire(x, y, a, item, { speedMult: 0.9 + Math.random() * 0.2 });
                }
                this.muzzle(x, y, angle);
                return { kind: 'recoil', ms: 200 };
            case 'auto':
            case 'gatling':
                this.fire(x, y, angle + PMath.DegToRad((Math.random() - 0.5) * def.spread), item, {});
                this.muzzle(x, y, angle);
                return { kind: 'recoil', ms: 60 };
            case 'burst':
                for (let i = 0; i < def.burst; i++)
                {
                    time.delayedCall(i * 90, () => {
                        this.fire(src.x, src.y, angle + PMath.DegToRad((Math.random() - 0.5) * 4), item, {});
                        this.muzzle(src.x, src.y, angle);
                    });
                }
                return { kind: 'recoil', ms: 270 };
        }
        return { kind: 'none', ms: 0 };
    }

    // ------------------------------------------------------------ projectiles
    fire (x, y, angle, item, o)
    {
        const def = WEAPONS[item.id];
        const key = o.proj || def.proj || 'proj_bullet';
        const sx = x + Math.cos(angle) * 22, sy = y + Math.sin(angle) * 22;
        // animated projectiles (staff orbs) play their sheet's loop of the same key
        const anim = this.scene.anims.exists(key);
        const spr = (anim ? this.scene.add.sprite(sx, sy, key) : this.scene.add.image(sx, sy, key)).setRotation(angle).setDepth(FX_DEPTH);
        if (anim) spr.play(key);
        if (o.scale) spr.setScale(o.scale);
        if (o.tint !== undefined) spr.setTint(o.tint);
        const speed = (o.speed || def.speed || 600) * (o.speedMult || 1);
        this.projectiles.push({
            spr,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            dmg: o.dmg ?? item.damage,
            range: o.range || def.range || 500,
            dist: 0,
            item,
            hit: o.hit,   // burst animation where it hits or runs out of range
            knock: o.knock ?? (def.gun ? 0 : 30)   // bullets don't push monsters back; arrows / pebbles a little
        });
    }

    update (dt)
    {
        this.coolGuns(dt);
        const s = dt / 1000;
        for (let i = this.projectiles.length - 1; i >= 0; i--)
        {
            const p = this.projectiles[i];
            const dx = p.vx * s, dy = p.vy * s;
            p.spr.x += dx; p.spr.y += dy;
            p.dist += Math.hypot(dx, dy);
            let dead = p.dist > p.range;
            if (!dead)
            {
                // ranged attacks only ever hit ONE monster
                for (const e of this.enemies)
                {
                    if (!e.alive) continue;
                    if (Math.hypot(e.x - p.spr.x, e.y - p.spr.y) <= e.radius + 6)
                    {
                        this.applyHit(e, p.dmg, p.item, p.spr.x - p.vx * 0.05, p.spr.y - p.vy * 0.05, p.knock);
                        dead = true;
                        break;
                    }
                }
            }
            if (dead)
            {
                if (p.hit) this.burst(p.hit, p.spr.x, p.spr.y, p.spr.scale);
                p.spr.destroy();
                this.projectiles.splice(i, 1);
            }
        }
    }

    // ------------------------------------------------------------------ VFX
    sweep (x, y, r, angle, arcDeg, dir, color, width, ms, ball = false)
    {
        const g = this.scene.add.graphics({ x, y }).setDepth(FX_DEPTH);
        const half = PMath.DegToRad(arcDeg) / 2;
        const a0 = dir > 0 ? angle - half : angle + half;
        const a1 = dir > 0 ? angle + half : angle - half;
        const st = { t: 0 };
        const draw = () => {
            g.clear();
            const cur = a0 + (a1 - a0) * st.t;
            const tail = a0 + (a1 - a0) * Math.max(0, st.t - 0.55);
            for (let i = 0; i < 4; i++)
            {
                g.lineStyle(width * (1 - i * 0.22), color, 0.85 - i * 0.18);
                g.beginPath();
                g.arc(0, 0, r * (0.62 + i * 0.12), Math.min(tail, cur), Math.max(tail, cur), false);
                g.strokePath();
            }
            if (ball)
            {
                g.fillStyle(color, 0.95);
                g.fillCircle(Math.cos(cur) * r, Math.sin(cur) * r, 9);
            }
        };
        this.scene.tweens.add({
            targets: st, t: 1, duration: ms, onUpdate: draw,
            onComplete: () => this.scene.tweens.add({ targets: g, alpha: 0, duration: 140, onComplete: () => g.destroy() })
        });
    }

    thrust (x, y, angle, len, color, width)
    {
        const g = this.scene.add.graphics({ x, y }).setDepth(FX_DEPTH).setRotation(angle);
        const st = { t: 0 };
        this.scene.tweens.add({
            targets: st, t: 1, duration: 120,
            onUpdate: () => {
                g.clear();
                const L = len * st.t;
                g.fillStyle(color, 0.35);
                g.fillTriangle(10, -width, 10, width, L + 12, 0);
                g.lineStyle(3, color, 0.95);
                g.lineBetween(12, 0, L + 10, 0);
                g.lineStyle(2, color, 0.6);
                g.lineBetween(14, -width / 2, L - 6, -width / 2);
                g.lineBetween(14, width / 2, L - 6, width / 2);
            },
            onComplete: () => this.scene.tweens.add({ targets: g, alpha: 0, duration: 140, onComplete: () => g.destroy() })
        });
    }

    chop (x, y, angle, r, color)
    {
        // a narrow, fast arc that reads as top-down
        this.sweep(x, y, r, angle, 70, 1, color, 14, 90);
        const g = this.scene.add.graphics({ x: x + Math.cos(angle) * r * 0.8, y: y + Math.sin(angle) * r * 0.8 }).setDepth(FX_DEPTH);
        g.lineStyle(4, color, 0.9);
        g.lineBetween(-12, 0, 12, 0);
        g.lineBetween(0, -12, 0, 12);
        this.scene.tweens.add({ targets: g, alpha: 0, scale: 2, duration: 220, onComplete: () => g.destroy() });
    }

    ring (x, y, r, color, width, ms, fill)
    {
        const g = this.scene.add.graphics({ x, y }).setDepth(FX_DEPTH);
        if (fill)
        {
            g.fillStyle(color, 0.25);
            g.fillCircle(0, 0, r);
        }
        g.lineStyle(width, color, 0.9);
        g.strokeCircle(0, 0, r);
        g.setScale(0.3);
        this.scene.tweens.add({ targets: g, scale: 1, alpha: 0, duration: ms, ease: 'Cubic.out', onComplete: () => g.destroy() });
    }

    muzzle (x, y, angle)
    {
        const g = this.scene.add.graphics({ x: x + Math.cos(angle) * 26, y: y + Math.sin(angle) * 26 }).setDepth(FX_DEPTH);
        g.fillStyle(0xfff2a0, 0.9);
        g.fillCircle(0, 0, 6);
        this.scene.tweens.add({ targets: g, alpha: 0, scale: 1.8, duration: 80, onComplete: () => g.destroy() });
    }

    // one-shot effect animation that removes itself when done
    burst (key, x, y, scale = 1)
    {
        if (!this.scene.anims.exists(key)) return;
        const s = this.scene.add.sprite(x, y, key).setDepth(FX_DEPTH).setScale(scale).setRotation(Math.random() * Math.PI * 2);
        s.play(key);
        s.once('animationcomplete', () => s.destroy());
    }

    woodChips (x, y)
    {
        if (!this.scene.anims.exists('fx_wood_chips')) return;
        const s = this.scene.add.sprite(x, y, 'fx_wood_chips').setDepth(FX_DEPTH).setScale(0.75);
        s.play('fx_wood_chips');
        s.once('animationcomplete', () => s.destroy());
    }

    damageNumber (x, y, v, color = 0xffffff)
    {
        const t = this.scene.add.text(x, y - 20, String(Math.round(v)), {
            fontFamily: 'Arial Black', fontSize: 14, color: '#' + color.toString(16).padStart(6, '0'), stroke: '#000', strokeThickness: 3
        }).setOrigin(0.5).setDepth(FX_DEPTH + 1);
        this.scene.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 650, onComplete: () => t.destroy() });
    }
}

export function distToSegment (px, py, ax, ay, bx, by)
{
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}
