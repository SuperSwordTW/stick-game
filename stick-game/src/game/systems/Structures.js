// Wooden structures: the camp (carpenter's house), cheval-de-frise
// barricades and weapon pedestals (turrets).
import { weaponTexture, chevalTexture } from '../ui/buildArt.js';
import { WEAPONS } from '../data/weapons.js';

class Structure
{
    constructor (scene, x, y, hp)
    {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.hp = hp;
        this.maxHp = hp;
        this.isStructure = true;
        this.destroyed = false;
        this.burnUntil = 0;
        this.hpBar = scene.add.graphics().setDepth(2900);
    }

    setBurning (ms)
    {
        this.burnUntil = Math.max(this.burnUntil, this.scene.time.now + ms);
        if (!this.burnFx && !this.destroyed)
        {
            // burnSpots: [dx, dy, scale] flames laid over the structure's art
            this.burnFx = (this.burnSpots || [[0, -10, 1]]).map(([dx, dy, k], i) =>
                this.scene.add.sprite(this.x + dx, this.y + dy, 'fx_burning').setScale(k).setDepth(this.y + 5 + i).play('fx_burning'));
        }
    }

    tick (time)
    {
        if (this.destroyed) return;
        if (this.burnFx)
        {
            if (time > this.burnUntil)
            {
                this.burnFx.forEach(f => f.destroy());
                this.burnFx = null;
            }
            else if (!this.nextBurn || time > this.nextBurn)
            {
                this.nextBurn = time + 500;
                this.damage(2.5, null);
            }
        }
        this.drawHp();
    }

    drawHp ()
    {
        const g = this.hpBar;
        g.clear();
        if (this.hp >= this.maxHp || this.destroyed) return;
        const w = 50, x = this.x - 25, y = this.y - this.barOffset;
        g.fillStyle(0x000000, 0.7).fillRect(x - 1, y - 1, w + 2, 6);
        g.fillStyle(0x6ad04a, 1).fillRect(x, y, w * Math.max(0, this.hp / this.maxHp), 4);
    }

    damage (amount, attacker)
    {
        if (this.destroyed) return;
        this.hp -= amount;
        this.onHit?.(attacker);
        if (this.hp <= 0) this.destroy();
    }

    destroy ()
    {
        if (this.destroyed) return;
        this.destroyed = true;
        this.hpBar.destroy();
        this.burnFx?.forEach(f => f.destroy());
        this.burnFx = null;
        for (let i = 0; i < 3; i++) this.scene.combat.woodChips(this.x + (i - 1) * 20, this.y);
        this.onDestroy?.();
        this.scene.removeStructure(this);
    }
}

export class Barricade extends Structure
{
    // item: { hp, damage, grade }
    constructor (scene, x, y, vertical, item)
    {
        super(scene, x, y, item.hp);
        this.kind = 'barricade';
        this.vertical = vertical;
        this.thorns = item.damage;
        this.item = item;
        this.r = 34;
        this.barOffset = vertical ? 70 : 40;
        this.image = scene.add.image(x, y, chevalTexture(scene, item)).setAngle(vertical ? 90 : 0).setDepth(y);
        const w = vertical ? 30 : 116, h = vertical ? 116 : 30;
        this.zone = scene.add.zone(x, y, w, h);
        scene.physics.add.existing(this.zone, true);
        this.zone.owner = this;
    }

    onHit (attacker)
    {
        // spikes hurt whatever is chewing on them
        if (attacker?.alive && attacker.takeDamage) attacker.takeDamage(this.thorns, 0xd8b47a);
        this.scene.tweens.add({ targets: this.image, x: this.x + 2, duration: 40, yoyo: true });
    }

    onDestroy ()
    {
        this.image.destroy();
        this.zone.destroy();
    }

    serialize () { return { x: this.x, y: this.y, vertical: this.vertical, item: { ...this.item, hp: Math.max(1, Math.round(this.hp)) } }; }
}

// Tower art (assets.js PEDESTAL_ART): 128x160, drawn at TOWER_SCALE with the
// bottom edge at y + TOWER_BASE. The mounted weapon rests in the Y-shaped
// cradle on the deck (art y ~50), which is also where turret attacks start.
const TOWER_SCALE = 0.7;
const TOWER_BASE = 30;
export const TOWER_CRADLE = TOWER_BASE - (160 - 50) * TOWER_SCALE;   // ~ -47
const TOWER_STAGES = ['intact', 'damaged', 'crumbling'];
const CRADLE_SAG = { intact: 0, damaged: 0, crumbling: 8 };   // the collapsing deck sits lower

// place the tower art (or its placement ghost) for a footprint at (x, y)
export function placeTowerArt (image, x, y)
{
    return image.setOrigin(0.5, 1).setScale(TOWER_SCALE).setPosition(x, y + TOWER_BASE);
}

export class Pedestal extends Structure
{
    // animate: freshly built (plays the construction frames)
    constructor (scene, x, y, hp = 160, animate = false)
    {
        super(scene, x, y, hp);
        this.kind = 'pedestal';
        this.r = 30;
        this.barOffset = 66;
        this.weapon = null;
        this.nextAttack = 0;
        this.step = 0;
        this.top = y + TOWER_CRADLE + CRADLE_SAG[this.stageFor()];
        // flames: one over the deck, two at the legs
        this.burnSpots = [[0, -40, 1.1], [-22, 4, 0.9], [22, 8, 0.9]];
        this.stage = this.stageFor();
        this.image = placeTowerArt(scene.add.image(0, 0, 'pedestal_' + this.stage), x, y).setDepth(y);
        if (animate) this.construct();
        this.zone = scene.add.zone(x, y + 12, 64, 32);
        scene.physics.add.existing(this.zone, true);
        this.zone.owner = this;
        this.weaponSprite = scene.add.image(x, this.top, 'weapon_sword').setVisible(false).setScale(0.42).setDepth(y + 1);
        this.aim = 0;
    }

    // scaffolding -> frame -> finished tower
    construct ()
    {
        this.building = true;
        this.image.setTexture('pedestal_build1');
        const next = (key, delay, done) => this.scene.time.delayedCall(delay, () => {
            if (this.destroyed) return;
            this.image.setTexture(done ? 'pedestal_' + this.stage : key);
            this.scene.combat.woodChips(this.x + (Math.random() - 0.5) * 40, this.y);
            if (done) this.building = false;
        });
        next('pedestal_build2', 260);
        next(null, 520, true);
    }

    // intact > 2/3 HP, damaged > 1/3 HP, about to collapse below that
    stageFor ()
    {
        const f = this.maxHp ? this.hp / this.maxHp : 1;
        return f > 2 / 3 ? 'intact' : f > 1 / 3 ? 'damaged' : 'crumbling';
    }

    updateArt ()
    {
        const stage = this.stageFor();
        if (stage === this.stage) return;
        const worse = TOWER_STAGES.indexOf(stage) > TOWER_STAGES.indexOf(this.stage);
        this.stage = stage;
        if (!this.building) this.image.setTexture('pedestal_' + stage);
        this.top = this.y + TOWER_CRADLE + CRADLE_SAG[stage];
        this.weaponSprite.setY(this.top);
        if (worse) for (let i = 0; i < 2; i++) this.scene.combat.woodChips(this.x + (Math.random() - 0.5) * 50, this.y - Math.random() * 40);
    }

    mount (item)
    {
        this.weapon = item;
        this.weaponSprite.setTexture(weaponTexture(this.scene, item)).setVisible(true).setOrigin(0.3, 0.5);
    }

    unmount ()
    {
        const w = this.weapon;
        this.weapon = null;
        this.weaponSprite.setVisible(false);
        return w;
    }

    range ()
    {
        if (!this.weapon) return 0;
        const def = WEAPONS[this.weapon.id];
        return def.kind === 'melee' ? def.range + 40 : Math.min(def.range, 480);
    }

    update (time)
    {
        this.tick(time);
        if (this.destroyed) return;
        this.updateArt();
        if (!this.weapon) return;
        const def = WEAPONS[this.weapon.id];
        const range = this.range();
        let best = null, bd = Infinity;
        for (const e of this.scene.enemies)
        {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - this.x, e.y - this.y) - e.radius;
            if (d < range && d < bd) { bd = d; best = e; }
        }
        const combat = this.scene.combat;
        const tint = combat.heatTint(this.weapon);   // a mounted gatling glows / flashes as it heats up
        if (tint) this.weaponSprite.setTint(tint); else this.weaponSprite.clearTint();
        if (!best) return;
        this.aim = Math.atan2(best.y - this.top, best.x - this.x);
        this.weaponSprite.setRotation(this.aim).setFlipY(Math.cos(this.aim) < 0);
        if (time < this.nextAttack) return;
        // an overheated gun waits until it has cooled down, on a turret too
        if (combat.overheated(this.weapon)) return;
        let cd = def.cd;
        if (def.pattern === 'charge') cd *= 1.8;
        if (def.pattern === 'gatling') cd *= 1.3;
        this.nextAttack = time + cd * 1.15;
        combat.perform({ x: this.x, y: this.top }, this.weapon, this.aim, { turret: true, step: this.step++, charge: 1 });
        combat.addHeat(this.weapon, this.x, this.top, true);
        this.scene.tweens.add({ targets: this.weaponSprite, scale: 0.5, duration: 70, yoyo: true });
    }

    onHit ()
    {
        this.scene.tweens.add({ targets: this.image, x: this.x + 2, duration: 40, yoyo: true });
    }

    onDestroy ()
    {
        // the mounted weapon is recovered
        if (this.weapon) this.scene.returnWeapon(this.weapon);
        // the wreck lies there for a while, then fades away
        const wreck = this.image.setTexture('pedestal_wreck');
        this.scene.tweens.add({ targets: wreck, alpha: 0, delay: 8000, duration: 1200, onComplete: () => wreck.destroy() });
        this.zone.destroy();
        this.weaponSprite.destroy();
    }

    serialize () { return { x: this.x, y: this.y, hp: Math.max(1, Math.round(this.hp)), weapon: this.weapon }; }
}

// The camp is the carpenter's house + campfire. Its HP is the lose condition.
export class Camp
{
    constructor (scene, x, y)
    {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.r = 80;
        this.isCamp = true;
        this.hp = 100;
        this.maxHp = 100;
        this.minHp = 0;   // chapter 1 script keeps the camp at >= 1 HP
        this.burnUntil = 0;
        // house art: 256 px, the foundation's bottom edge (art y 242) sits at y + 50
        this.stage = 'intact';
        this.image = scene.add.image(x, y + 50, 'house_intact').setOrigin(0.5, 242 / 256).setDepth(y + 40);
    }

    // intact > 2/3 HP, damaged > 1/3 HP, crumbling below that
    stageFor ()
    {
        const f = this.maxHp ? this.hp / this.maxHp : 1;
        return f > 2 / 3 ? 'intact' : f > 1 / 3 ? 'damaged' : 'crumbling';
    }

    // called every frame (HP also changes outside damage(): new chapter, bench repairs)
    updateArt ()
    {
        const stage = this.stageFor();
        if (stage === this.stage) return;
        const worse = ['intact', 'damaged', 'crumbling'].indexOf(stage) > ['intact', 'damaged', 'crumbling'].indexOf(this.stage);
        this.stage = stage;
        this.image.setTexture('house_' + stage);
        if (worse)
        {
            // something gives way: chips fly off the walls
            for (let i = 0; i < 4; i++) this.scene.combat.woodChips(this.x + (Math.random() - 0.5) * 180, this.y - 20 - Math.random() * 80);
            this.scene.cameras.main.shake(180, 0.005);
        }
    }

    // Fade the house while anyone (Zhizhi or a monster) is behind it, so the
    // walls never hide them. Called every frame with the units to check.
    updateFade (units)
    {
        const b = this.image.getBounds();
        const behind = units.some(u => {
            const s = u.sprite;
            if (!s?.active || s.depth >= this.image.depth) return false;
            const r = s.getBounds();
            return r.right > b.x + 20 && r.x < b.right - 20 && r.bottom > b.y + 20 && r.y < b.bottom;
        });
        const target = behind ? 0.4 : 1;
        if (Math.abs(this.image.alpha - target) > 0.01) this.image.setAlpha(this.image.alpha + (target - this.image.alpha) * 0.2);
        else this.image.setAlpha(target);
    }

    damage (amount)
    {
        this.hp = Math.max(this.minHp, this.hp - amount);
        this.scene.cameras.main.shake(60, 0.002);
        this.scene.onCampDamaged();
    }

    setBurning (ms)
    {
        this.burnUntil = Math.max(this.burnUntil, this.scene.time.now + ms);
    }
}
