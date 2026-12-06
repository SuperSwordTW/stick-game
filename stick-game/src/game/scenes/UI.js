// HUD overlay: health bars, resources, quests, weapon hotbar, prompts and
// toasts, plus the in-game overlays: pause (Esc), backpack (Tab), help (H).
import { Scene } from 'phaser';
import { S, bus, branchTotal, equip, load } from '../state.js';
import { startInfinity } from '../infinity.js';
import { WEAPONS } from '../data/weapons.js';
import { GEMS, GEM_IDS } from '../data/gems.js';
import { weaponTexture, shapeTexture } from '../ui/buildArt.js';
import { C, style, panel, bar, slot, iconButton, keycap, setMarkedText } from '../ui/widgets.js';
import { openHelp, openPause, openBackpack, openGunManual, openStory } from '../ui/overlays.js';

const QX = 726, QW = 226;   // right-hand column (resources + quests)

export class UI extends Scene
{
    constructor ()
    {
        super('UI');
    }

    create ()
    {
        const W = this.scale.width, H = this.scale.height;
        this.gameScene = this.scene.get('Game');
        this.overlay = null;

        // ------------------------------------------------ top-left: bars + menu buttons
        this.hpBar = bar(this, 8, 8, 'hp');
        this.campBar = bar(this, 8, 36, 'camp');
        iconButton(this, 236, 24, 'pause', () => this.openPause(), { scale: 0.75 });
        this.bagBtn = iconButton(this, 276, 24, 'bag', () => this.openBackpack(), { scale: 0.75 });
        this.add.text(12, 66, 'Tab 背包　H 說明　Esc 暫停', style(11, C.dim, { strokeThickness: 3 }));

        // ------------------------------------------------ top-centre: boss
        this.bossName = this.add.text(W / 2, 56, '', style(15, C.red)).setOrigin(0.5, 0);
        this.bossBar = bar(this, W / 2 - 240, 76, 'boss');
        // countdown to nightfall once the day's quests are done (same spot: no boss by day)
        this.nightCount = this.add.text(W / 2, 54, '', style(22, '#ffb070', { strokeThickness: 5 })).setOrigin(0.5, 0).setVisible(false);

        // ------------------------------------------------ top-right: resources
        panel(this, QX, 8, QW, 62);
        const res = (x, y, key, size = 20) => {
            const img = this.add.image(x, y, key);
            img.setScale(size / Math.max(img.frame.width, img.frame.height));
            return this.add.text(x + 13, y, '', style(13, C.cream)).setOrigin(0, 0.5);
        };
        this.resBranch = res(QX + 24, 28, 'branch_icon_straight_1', 22);
        this.resPebble = res(QX + 80, 28, 'item_pebbles');
        this.resArrow = res(QX + 136, 28, 'item_arrows');
        this.resCheval = res(QX + 190, 28, 'weapon_cheval', 24);
        this.gemIcons = GEM_IDS.map((id, i) => {
            const img = this.add.image(QX + 22 + i * 38, 51, 'gem_' + id).setDisplaySize(18, 18);
            return { img, txt: this.add.text(QX + 33 + i * 38, 51, '', style(11, C.cream)).setOrigin(0, 0.5) };
        });
        this.manualIcon = this.add.image(QX + QW - 18, 51, 'item_gun_manual').setDisplaySize(20, 20).setVisible(false);

        // ------------------------------------------------ quests
        this.questPanel = panel(this, QX, 76, QW, 40);
        this.questHl = this.add.graphics();      // bar behind the current quest
        this.questGlow = this.add.graphics();
        this.questHead = this.add.text(QX + QW / 2, 86, '任務', style(15, C.gold)).setOrigin(0.5, 0);
        this.questLines = [];                     // one text per quest, grown on demand
        this.questHint = this.add.text(QX + 12, 108, '', style(13, C.gold, { wordWrap: { width: QW - 24, useAdvancedWrap: true }, lineSpacing: 3 }));
        this.questHintSig = '';
        this.questShape = this.add.image(0, 0, '__DEFAULT').setVisible(false);   // picture for shape hints
        this.questFlashUntil = 0;

        // ------------------------------------------------ bottom: prompt + hotbar
        this.prompt = this.add.text(W / 2, H - 100, '', style(16, '#fff3b0')).setOrigin(0.5);
        // tutorial: the buttons the current step needs, as pulsing keycaps
        this.keyHintGlow = this.add.graphics();   // drawn under the keycaps
        this.keyHint = this.add.container(W / 2, H - 140).setVisible(false);
        this.keyHintSig = '';
        this.keyHintRects = [];
        this.bagGlow = this.add.graphics().setDepth(-1);   // behind the backpack icon
        this.hotbar = this.add.container(0, 0);
        this.hotbarSig = '';
        this.toasts = [];

        // ------------------------------------------------ keys
        this.input.keyboard.addCapture('TAB');
        this.input.keyboard.on('keydown-ESC', () => this.onEsc());
        this.input.keyboard.on('keydown-TAB', () => this.toggle('backpack'));
        this.input.keyboard.on('keydown-H', () => this.toggle('help'));

        const onToast = (m, c, s, ms) => this.toast(m, c, s, ms);
        const onState = () => this.overlay?.refresh?.();
        const onManual = () => { this.pendingManual = true; };
        bus.on('toast', onToast);
        bus.on('state', onState);
        bus.on('gunManual', onManual);
        this.events.once('shutdown', () => {
            bus.off('toast', onToast);
            bus.off('state', onState);
            bus.off('gunManual', onManual);
        });
    }

    // ---------------------------------------------------------------- overlays
    // The world pauses while an overlay is open. Keys are ignored while the
    // crafting bench is open (it has its own).
    get busy () { return this.scene.isActive('Crafting') || !this.gameScene?.player || this.gameScene.lost; }

    onEsc ()
    {
        if (this.scene.isActive('Crafting')) return;
        if (this.overlay) return this.closeOverlay();
        if (this.gameScene.build) return this.gameScene.exitBuild();
        this.openPause();
    }

    toggle (kind)
    {
        if (this.overlay?.kind === kind) return this.closeOverlay();
        if (this.overlay || this.busy) return;
        if (kind === 'backpack') this.openBackpack();
        else this.openHelp();
    }

    show (kind, make)
    {
        if (this.overlay || this.busy) return;
        if (this.gameScene.build) this.gameScene.exitBuild();
        this.scene.pause('Game');
        this.overlay = make();
        this.overlay.kind = kind;
    }

    closeOverlay ()
    {
        const o = this.overlay;
        if (!o) return;
        this.overlay = null;
        o.close();
        this.scene.resume('Game');
    }

    // an overlay closed by its own ✕ / buttons
    overlayClosed (o)
    {
        if (this.overlay !== o) return;
        this.overlay = null;
        this.scene.resume('Game');
    }

    // the gun recipes, once, when the manual drops (waits for a free moment)
    openGunManual ()
    {
        this.show('manual', () => {
            const o = openGunManual(this, { onClose: () => this.overlayClosed(o) });
            return o;
        });
        if (this.overlay?.kind === 'manual') this.pendingManual = false;
    }

    // story dialog the Game scene asks for (g.pendingStory = { lines, onDone })
    openStory ()
    {
        const story = this.gameScene.pendingStory;
        this.gameScene.pendingStory = null;
        this.show('story', () => {
            const o = openStory(this, story.lines, { onClose: () => { this.overlayClosed(o); story.onDone?.(); } });
            return o;
        });
    }

    openHelp ()
    {
        this.show('help', () => {
            const o = openHelp(this, { onClose: () => this.overlayClosed(o) });
            return o;
        });
    }

    openBackpack ()
    {
        this.show('backpack', () => {
            const o = openBackpack(this, {
                game: this.gameScene,
                notify: (msg, ok) => this.toast(msg, ok ? C.green : C.red, 18),
                onClose: () => this.overlayClosed(o)
            });
            return o;
        });
    }

    openPause ()
    {
        this.show('pause', () => {
            const o = openPause(this, {
                resume: () => this.overlayClosed(o),
                restart: () => {
                    this.overlay = null;
                    if (this.scene.get('Game').infinite) startInfinity(this);
                    else if (load()) this.scene.start('Game', { fromSave: true });
                    else this.scene.resume('Game');
                },
                menu: () => {
                    this.overlay = null;
                    this.scene.stop('Game');
                    this.scene.start('MainMenu');
                }
            });
            return o;
        });
    }

    // ---------------------------------------------------------------- toasts
    toast (msg, color = C.cream, size = 18, ms = 3400)
    {
        const W = this.scale.width;
        const t = this.add.text(W / 2, 0, msg, style(size, color, { align: 'center', wordWrap: { width: 520, useAdvancedWrap: true } })).setOrigin(0.5, 0).setAlpha(0).setDepth(150);
        this.toasts.unshift(t);
        if (this.toasts.length > 4) this.toasts.pop().destroy();
        this.layoutToasts();
        this.tweens.add({ targets: t, alpha: 1, duration: 150 });
        this.time.delayedCall(ms, () => {
            this.tweens.add({
                targets: t, alpha: 0, duration: 500, onComplete: () => {
                    this.toasts = this.toasts.filter(x => x !== t);
                    t.destroy();
                    this.layoutToasts();
                }
            });
        });
    }

    layoutToasts ()
    {
        let y = this.bossBar.objects[0].visible ? 106 : 60;
        for (const t of this.toasts)
        {
            t.y = y;
            y += t.height + 2;
        }
    }

    // ---------------------------------------------------------------- hotbar
    buildHotbar ()
    {
        const s = S();
        const W = this.scale.width, H = this.scale.height;
        this.hotbar.removeAll(true);
        const list = s.weapons.slice(0, 9);
        const size = 54, gap = 4;
        const total = Math.max(1, list.length) * (size + gap) - gap;
        let x = W / 2 - total / 2 + size / 2;
        const y = H - 34;
        list.forEach((w, i) => {
            const def = WEAPONS[w.id];
            const sl = slot(this, x, y, size).setItem(weaponTexture(this, w), null, 0.78).setSelected(w.uid === s.equipped);
            sl.icon.y = -3;
            sl.add(this.add.text(-size / 2 + 6, -size / 2 + 4, String(i + 1), style(11, C.cream)));
            if (w.gem) sl.add(this.add.image(size / 2 - 11, -size / 2 + 11, 'gem_' + w.gem).setDisplaySize(14, 14));
            let sub = w.grade.name;
            if (def.ammo) sub = `${def.ammo === 'pebbles' ? '石' : '箭'} ${s[def.ammo]}`;
            sl.add(this.add.text(0, size / 2 - 11, sub, style(10, def.ammo && !s[def.ammo] ? C.red : w.grade.css, { strokeThickness: 3 })).setOrigin(0.5));
            sl.bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => equip(w.uid));
            this.hotbar.add(sl);
            x += size + gap;
        });
        const eq = s.weapons.find(w => w.uid === s.equipped);
        if (eq)
        {
            const def = WEAPONS[eq.id];
            const text = `${eq.grade.name}${def.name}・傷害 ${eq.damage}・${def.action}` + (eq.gem ? `・${GEMS[eq.gem].label}` : '');
            this.hotbar.add(this.add.text(W / 2, H - 73, text, style(13, eq.grade.css)).setOrigin(0.5));
        }
    }

    // keys: ['E'], ['LMB', 'R'], ['Tab'] ... (see QuestGuide)
    updateKeyHint (keys = [])
    {
        const show = keys.length > 0 && !this.overlay && !this.busy;
        const sig = keys.join('|');
        if (sig !== this.keyHintSig)
        {
            this.keyHintSig = sig;
            this.keyHint.removeAll(true);
            this.keyHintRects = [];
            const caps = keys.map(k => k === 'LMB' || k === 'RMB'
                ? this.add.image(0, 0, k === 'LMB' ? 'ui_mouse_l' : 'ui_mouse_r').setScale(0.8)
                : keycap(this, 0, 0, k));
            const w = (o) => o.displayWidth || (o.list ? o.list[0].displayWidth : 40);
            const gap = 14;
            const total = caps.reduce((a, o) => a + w(o), 0) + gap * (caps.length - 1);
            let x = -total / 2;
            caps.forEach(o => {
                const cw = w(o);
                o.setPosition(x + cw / 2, 0);
                this.keyHintRects.push({ x: x + cw / 2, w: cw, h: o.displayHeight || (o.list ? o.list[0].displayHeight : 40) });
                x += cw + gap;
            });
            this.keyHint.add(caps);
        }
        const pulse = (Math.sin(this.time.now / 220) + 1) / 2;
        const gl = this.keyHintGlow.clear();
        this.keyHint.setVisible(show).setScale(1 + 0.08 * pulse);
        if (show)
        {
            const s = this.keyHint.scale;
            for (const r of this.keyHintRects)
            {
                const cx = this.keyHint.x + r.x * s, cy = this.keyHint.y;
                const hw = r.w * s / 2 + 6, hh = r.h * s / 2 + 6;
                gl.fillStyle(0xffe066, 0.18 + 0.22 * pulse);
                gl.fillRoundedRect(cx - hw, cy - hh, hw * 2, hh * 2, 10);
                gl.lineStyle(3, 0xffe066, 0.5 + 0.5 * pulse);
                gl.strokeRoundedRect(cx - hw, cy - hh, hw * 2, hh * 2, 10);
            }
        }
        // Tab also has an on-screen button: the backpack icon glows with it
        const bg = this.bagGlow.clear();
        if (show && keys.includes('Tab'))
        {
            const b = this.bagBtn, r = b.icon.displayWidth / 2 + 6;
            bg.lineStyle(3, 0xffe066, 0.5 + 0.5 * pulse);
            bg.strokeCircle(b.x, b.y, r + 2 * pulse);
            bg.fillStyle(0xffe066, 0.12 + 0.18 * pulse);
            bg.fillCircle(b.x, b.y, r + 2 * pulse);
        }
    }

    update ()
    {
        if (this.gameScene?.pendingStory && !this.overlay && !this.busy) this.openStory();
        if (this.pendingManual && !this.overlay && !this.busy) this.openGunManual();
        const g = this.gameScene;
        if (!g?.hud || !g.player) return;
        const h = g.hud();
        const s = S();
        this.hpBar.set(h.hp, h.maxHp);
        this.campBar.set(h.campHp, h.campMax);
        this.prompt.setText(h.prompt).setY(s.weapons.some(w => w.uid === s.equipped) ? this.scale.height - 96 : this.scale.height - 72);
        this.keyHint.setY(this.prompt.y - (h.prompt ? 46 : 30));
        this.updateKeyHint(h.guideKeys);

        const bossOn = !!h.boss;
        this.bossName.setText(bossOn ? h.boss.name : '').setVisible(bossOn);
        this.bossBar.setVisible(bossOn);
        if (bossOn) this.bossBar.set(h.boss.hp, h.boss.max, '');
        const nightOn = h.nightIn !== null && h.nightIn !== undefined && !bossOn;
        this.nightCount.setVisible(nightOn);
        if (nightOn)
        {
            const sec = Math.ceil(h.nightIn / 1000);
            this.nightCount.setText(`夜晚將在 ${sec} 秒後來臨　[N] 立刻開始`);
            // pulse harder over the last 3 seconds
            this.nightCount.setScale(sec <= 3 ? 1 + 0.08 * Math.abs(Math.sin(this.time.now / 120)) : 1);
        }

        this.resBranch.setText(String(branchTotal()));
        this.resPebble.setText(String(s.pebbles));
        this.resArrow.setText(String(s.arrows));
        this.resCheval.setText(String(s.structures.length));
        this.manualIcon.setVisible(!!s.flags.gunManual);
        GEM_IDS.forEach((id, i) => {
            const n = s.gems[id];
            this.gemIcons[i].img.setAlpha(n ? 1 : 0.25);
            this.gemIcons[i].txt.setText(n ? 'x' + n : '');
        });

        this.updateQuests(h);

        const sig = JSON.stringify([s.equipped, s.weapons.map(w => [w.uid, w.gem]), s.pebbles, s.arrows]);
        if (sig !== this.hotbarSig)
        {
            this.hotbarSig = sig;
            this.buildHotbar();
        }
    }

    // one text line per quest, so each can be styled on its own
    questLine (i)
    {
        while (this.questLines.length <= i)
        {
            const t = this.add.text(QX + 12, 108, '', style(13, C.text, { wordWrap: { width: QW - 24, useAdvancedWrap: true }, lineSpacing: 3 }));
            t.questKey = null;
            t.questDone = false;
            this.questLines.push(t);
        }
        return this.questLines[i];
    }

    updateQuests (h)
    {
        // the current quest: the one the guide is on, else the first unfinished one
        let cur = h.quests.findIndex(q => q.active);
        if (cur < 0) cur = h.quests.findIndex(q => !q.done);

        const hl = this.questHl;
        hl.clear();
        let y = 108;
        h.quests.forEach((q, i) => {
            const t = this.questLine(i);
            const isCur = i === cur;
            const line = (q.done ? '✔ ' : isCur ? '► ' : '・') + q.text;
            t.setText(line.replace(/[{}]/g, '')).setY(y).setVisible(true);
            t.setColor(q.done ? C.dim : isCur ? C.gold : C.text);
            // a quest that was just finished fades out; finished ones stay faded
            if (t.questKey !== q.text) { t.questKey = q.text; t.questDone = q.done; this.tweens.killTweensOf(t); t.setAlpha(q.done ? 0.4 : 1); }
            else if (q.done && !t.questDone) { t.questDone = true; this.tweens.add({ targets: t, alpha: 0.4, duration: 900, ease: 'Sine.easeOut' }); }
            else if (!q.done && t.questDone) { t.questDone = false; this.tweens.killTweensOf(t); t.setAlpha(1); }
            setMarkedText(t, line, q.done ? null : undefined);   // weapon names in {braces} stand out
            if (isCur)
            {
                const pulse = (Math.sin(this.time.now / 300) + 1) / 2;
                hl.fillStyle(0xf3c35f, 0.12 + 0.08 * pulse);
                hl.fillRoundedRect(QX + 6, y - 3, QW - 12, t.height + 6, 5);
                hl.fillStyle(0xf3c35f, 0.9);
                hl.fillRect(QX + 6, y - 3, 3, t.height + 6);
            }
            y += t.height + 4;
        });
        for (let i = h.quests.length; i < this.questLines.length; i++)
        {
            const t = this.questLines[i].setVisible(false);
            t.questKey = null;
            setMarkedText(t, '', null);
        }

        const listEnd = h.quests.length ? y - 4 : 108;
        const hint = h.guide ? '→ ' + h.guide : '';
        const show = h.quests.length > 0 || !!hint;
        this.questHint.setY(h.quests.length ? listEnd + 6 : 108).setVisible(!!hint);
        setMarkedText(this.questHint, hint);
        let bottom = hint ? this.questHint.y + this.questHint.height : listEnd;
        // shape hint (e.g. the cheval's "＊"): the blueprint, drawn under the text
        const SHAPE = 64;
        if (hint && h.guideShape)
        {
            this.questShape.setTexture(shapeTexture(this, h.guideShape)).setDisplaySize(SHAPE, SHAPE)
                .setPosition(QX + QW / 2, bottom + 4 + SHAPE / 2).setVisible(true);
            bottom += SHAPE + 6;
        }
        else this.questShape.setVisible(false);
        const ph = Math.max(48, bottom - 76 + 12);
        this.questPanel.setVisible(show).setSize(QW, ph);
        this.questHead.setVisible(show);
        hl.setVisible(show);

        // flash the panel whenever the next step changes
        const hintSig = hint.replace(/[{}]/g, '').replace(/[（(]\d+\/\d+[)）]/g, '');   // progress counters don't count as a new step
        if (hintSig !== this.questHintSig)
        {
            if (hint) this.questFlashUntil = this.time.now + 1800;
            this.questHintSig = hintSig;
        }
        const gl = this.questGlow;
        gl.clear();
        if (show && this.time.now < this.questFlashUntil)
        {
            const pulse = (Math.sin(this.time.now / 120) + 1) / 2;
            gl.lineStyle(3, 0xffd86a, 0.35 + 0.65 * pulse);
            gl.strokeRect(QX - 2, 74, QW + 4, ph + 4);
        }
    }
}
