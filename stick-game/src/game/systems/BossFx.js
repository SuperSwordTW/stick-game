// Things bosses leave in the world: lingering ground hazards (the caterpillar's
// fart cloud, the butterfly's poison dust) and enemy projectiles (poison darts).
// Hazards only hurt Zhizhi; darts hit Zhizhi, then structures, then the camp.
const TICK = 500;   // ms between hazard damage ticks

export class BossFx
{
    constructor (scene)
    {
        this.scene = scene;
        this.hazards = [];
        this.darts = [];
    }

    // A circle of radius r on the ground at (x, y) for `lasts` ms.
    // o: { dps, slow (speed multiplier while inside), poison (ms of poison on Zhizhi) }
    hazard (x, y, r, lasts, sprite, o = {})
    {
        const now = this.scene.time.now;
        const h = { x, y, r, until: now + lasts, next: now + 200, spr: sprite, ...o };
        this.hazards.push(h);
        return h;
    }

    // White fart cloud: puffs up, hangs around, fades out.
    fartCloud (x, y, r, lasts, o)
    {
        const spr = this.scene.add.image(x, y, 'fx_fart_cloud').setDepth(2960).setAlpha(0).setScale(0.3);
        const full = (r * 2.3) / 192;   // the cloud art is ~ 160 px across in its 192 px frame
        this.scene.tweens.add({ targets: spr, alpha: 0.85, scale: full, duration: 450, ease: 'Quad.out' });
        this.scene.tweens.add({ targets: spr, angle: 12, duration: lasts, yoyo: true });
        return this.hazard(x, y, r, lasts, spr, o);
    }

    // Green poison dust: plays its spreading animation, holds the last frame.
    poisonDust (x, y, r, lasts, o)
    {
        const spr = this.scene.add.sprite(x, y, 'fx_poison_dust').setDepth(2960).setScale((r * 2.2) / 64);
        spr.play('fx_poison_dust');
        return this.hazard(x, y, r, lasts, spr, o);
    }

    // Poison dart from (x, y) along angle a. o: { dmg, speed, poison, structMult, life }
    dart (x, y, a, o)
    {
        const spr = this.scene.add.image(x, y, 'proj_poison_dart').setDepth(2970).setScale(0.6).setRotation(a - Math.PI / 2);
        this.darts.push({ spr, vx: Math.cos(a) * o.speed, vy: Math.sin(a) * o.speed, until: this.scene.time.now + (o.life ?? 1600), src: o.src, ...o });
    }

    update (time, dt)
    {
        const g = this.scene;
        const p = g.player;

        for (let i = this.hazards.length - 1; i >= 0; i--)
        {
            const h = this.hazards[i];
            if (time > h.until)
            {
                this.hazards.splice(i, 1);
                this.fadeOut(h.spr);
                continue;
            }
            if (!p.alive || Math.hypot(p.x - h.x, p.y - h.y) > h.r + p.r) continue;
            if (h.slow)
            {
                p.slowUntil = time + 150;
                p.slowMult = h.slow;
            }
            if (time >= h.next)
            {
                h.next = time + TICK;
                if (h.dps) p.damage(h.dps * TICK / 1000);
                if (h.poison) p.poison(h.poison);
            }
        }

        for (let i = this.darts.length - 1; i >= 0; i--)
        {
            const d = this.darts[i];
            d.spr.x += d.vx * dt / 1000;
            d.spr.y += d.vy * dt / 1000;
            let hit = false;
            if (p.alive && Math.hypot(p.x - d.spr.x, p.y - d.spr.y) <= p.r + 8)
            {
                p.damage(d.dmg, d.src);
                if (d.poison) p.poison(d.poison);
                hit = true;
            }
            else
            {
                for (const st of g.structures())
                {
                    if (Math.hypot(st.x - d.spr.x, st.y - d.spr.y) > (st.r ?? 20)) continue;
                    st.damage(d.dmg * (d.structMult ?? 1), d.src);
                    hit = true;
                    break;
                }
                if (!hit && Math.hypot(g.camp.x - d.spr.x, g.camp.y - d.spr.y) <= g.camp.r)
                {
                    g.camp.damage(d.dmg * (d.structMult ?? 1));
                    hit = true;
                }
            }
            if (hit || time > d.until)
            {
                if (hit) g.combat.ring(d.spr.x, d.spr.y, 14, 0x9cff5a, 3, 200, false);
                d.spr.destroy();
                this.darts.splice(i, 1);
            }
        }
    }

    fadeOut (spr)
    {
        this.scene.tweens.add({ targets: spr, alpha: 0, duration: 500, onComplete: () => spr.destroy() });
    }

    // dawn: everything goes away
    clear ()
    {
        for (const h of this.hazards) this.fadeOut(h.spr);
        for (const d of this.darts) d.spr.destroy();
        this.hazards = [];
        this.darts = [];
    }
}
