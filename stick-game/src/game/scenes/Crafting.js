// The crafting bench (工作臺): freely arrange branches on the board; every
// time the arrangement changes the CNN tells the player what the creation
// most resembles (never the percentage); 「確認使用」 crafts it. A melee weapon can get a
// gem socketed while it is crafted. Repairs, arrows and the weapon list live
// in the backpack (Tab).
import { Scene } from 'phaser';
import { BRANCHES, BRANCH_IDS, FAMILIES } from '../data/branches.js';
import { WEAPONS } from '../data/weapons.js';
import { GEMS, GEM_IDS } from '../data/gems.js';
import { pieceBounds, pieceHit } from '../ai/geometry.js';
import { recognize } from '../ai/recognizer.js';
import { S, addWeapon, equip, changed } from '../state.js';
import { socketGem } from '../systems/Workshop.js';
import { C, style, panel, button, iconButton, slot, nine, blocker, setMarkedText } from '../ui/widgets.js';
import { orientBuild, weaponTexture, chevalTexture, shapeTexture } from '../ui/buildArt.js';
import { TEMPLATES } from '../data/templates.js';
import { questGuide, SHAPE_HINTS } from '../systems/QuestGuide.js';

// board: the 440x300 board art, its 12 px rim excluded; branch art is drawn 1:1
const UNIT = 16;                       // px per board unit (= px per unit in the branch art)
const BX = 452, BY = 226;              // board centre (screen)
const HALF_X = 416 / 2 / UNIT, HALF_Y = 276 / 2 / UNIT;
const SNAP = 0.25;                     // position snap, board units
const ROT_SPEED = 150;                 // degrees per second while R / Q is held
const WHEEL_STEP = 15, FINE_STEP = 5;  // degrees per wheel notch / button (Shift = fine)
const RECOG_DELAY = 150;               // ms of no changes before the board is re-recognised

// materials panel: 2 x 4 slots per page
const PAL_X = [78, 158], PAL_Y = [160, 232, 304, 376], PAL_PAGE = 8;
// result panel
const RX = 818;

export class Crafting extends Scene
{
    constructor ()
    {
        super('Crafting');
    }

    create ()
    {
        const W = this.scale.width, H = this.scale.height;
        this.game$ = this.scene.get('Game');
        this.pieces = [];      // { id, x, y, rot, flip, img }
        this.drag = null;      // { piece, from, dx, dy } while a branch is being dragged
        this.selected = null;  // last branch touched: the tool buttons and R / Q act on it
        this.current = null;   // the last recognition result (null = nothing recognised)
        this.dirtyAt = null;   // time of the last change not yet recognised
        this.gem = null;       // gem chosen for the weapon being crafted
        this.useOk = undefined; // last state of 確認使用 (see syncUseBtn)
        this.palPage = 0;
        this.input.mouse?.disableContextMenu();

        this.add.image(W / 2, H / 2, 'bg_bench');
        this.add.text(W / 2, 36, '工作臺', style(32, C.gold, { strokeThickness: 6 })).setOrigin(0.5);
        this.closeBtn = iconButton(this, 40, 38, 'back', () => this.close());
        this.guideBanner = this.add.text(W / 2, 65, '', style(14, '#ffe066', { align: 'center', wordWrap: { width: 600, useAdvancedWrap: true } })).setOrigin(0.5).setDepth(40);
        this.guideShape = this.add.image(0, 65, '__DEFAULT').setDepth(40).setVisible(false);   // picture for shape hints

        // ---------------------------------------------------- materials
        panel(this, 18, 78, 200, 430, 'ui_mat_panel');
        this.add.text(118, 106, '材料', style(20, C.gold)).setOrigin(0.5);
        this.palette = [];
        for (let i = 0; i < PAL_PAGE; i++)
        {
            const sl = slot(this, PAL_X[i % 2], PAL_Y[Math.floor(i / 2)], 62);
            sl.bg.setInteractive({ useHandCursor: true });
            sl.bg.on('pointerdown', (p) => { if (p.leftButtonDown() && sl.id) this.startDragFromPalette(sl.id, p); });
            sl.bg.on('pointerover', () => sl.id && this.paletteTip.setText(`${BRANCHES[sl.id].name}\n${FAMILIES[BRANCHES[sl.id].family].name}`));
            sl.bg.on('pointerout', () => this.paletteTip.setText(''));
            this.palette.push(sl);
        }
        this.pager = this.add.text(118, 448, '', style(18, C.cream)).setOrigin(0.5);
        this.pagePrev = this.add.text(76, 448, '‹', style(26, C.cream)).setOrigin(0.5).setInteractive({ useHandCursor: true });
        this.pageNext = this.add.text(160, 448, '›', style(26, C.cream)).setOrigin(0.5).setInteractive({ useHandCursor: true });
        this.pagePrev.on('pointerdown', () => { this.palPage--; this.refreshPalette(); });
        this.pageNext.on('pointerdown', () => { this.palPage++; this.refreshPalette(); });
        this.paletteTip = this.add.text(118, 482, '', style(12, C.dim, { align: 'center' })).setOrigin(0.5);

        // ------------------------------------------------------------ board
        nine(this, BX, BY, 'ui_board', 440, 300);
        this.pieceLayer = this.add.container(0, 0);
        this.boardZone = this.add.zone(BX, BY, HALF_X * 2 * UNIT, HALF_Y * 2 * UNIT).setInteractive();
        this.boardZone.on('pointerdown', (p) => this.onBoardDown(p));

        // tools under the board
        const tools = [
            ['rot_l', '左轉', () => this.rotatePiece(this.selected, -this.step())],
            ['rot_r', '右轉', () => this.rotatePiece(this.selected, this.step())],
            ['flip', '翻轉', () => this.flipPiece(this.drag?.piece || this.selected)],
            ['remove', '移除', () => this.removePiece(this.selected)],
            ['clear', '清空', () => this.clearBoard()]
        ];
        this.toolBtns = tools.map(([icon, caption, fn], i) => iconButton(this, BX - 144 + i * 72, 412, icon, fn, { caption, scale: 0.92 }));
        this.add.text(BX, 476, '放上、移動或旋轉樹枝，右邊會即時顯示它像什麼', style(14, C.dim)).setOrigin(0.5);

        // ----------------------------------------------------- result
        panel(this, 686, 78, 264, 300, 'ui_panel_recog');
        this.add.text(RX, 108, '辨識結果', style(20, C.gold)).setOrigin(0.5);
        this.resultLayer = this.add.container(0, 0);
        this.useBtn = button(this, RX, 422, 188, 56, '確認使用', () => this.craft(), { size: 21 });
        this.notIdentified = this.add.text(RX, 494, '尚未辨識', style(15, C.dim)).setOrigin(0.5);

        // ----------------------------------------------------- input
        this.keys = this.input.keyboard.addKeys('R,Q,SHIFT');
        this.input.keyboard.on('keydown-F', () => this.flipPiece(this.drag?.piece || this.selected));
        this.input.keyboard.on('keydown-DELETE', () => this.removePiece(this.selected));
        this.input.keyboard.on('keydown-BACKSPACE', () => this.removePiece(this.selected));
        this.input.keyboard.on('keydown-ENTER', () => this.craft());
        this.input.keyboard.on('keydown-ESC', () => (this.drag ? this.cancelDrag() : this.close()));
        this.input.keyboard.on('keydown-E', () => { if (!this.drag) this.close(); });
        this.input.on('wheel', (p, o, dx, dy) => {
            const step = (this.keys.SHIFT.isDown ? FINE_STEP : WHEEL_STEP) * (dy > 0 ? 1 : -1);
            this.rotatePiece(this.drag?.piece || this.pieceAt(p), step);
        });
        this.input.on('pointerdown', (p) => { if (p.rightButtonDown()) this.onRightClick(p); });
        this.input.on('pointerup', (p) => { if (p.button === 0) this.endDrag(p); });
        this.input.on('pointerupoutside', (p) => { if (p.button === 0) this.endDrag(null); });

        // ----------------------------------------------------- quest guide
        this.hlGfx = this.add.graphics().setDepth(40);
        this.hlArrow = this.add.text(0, 0, '', style(26, '#ffe066')).setOrigin(0.5).setDepth(41);

        this.refreshAll();
        this.updateGuide(0);
    }

    step () { return this.keys.SHIFT.isDown ? FINE_STEP : WHEEL_STEP; }

    // ========================================================== quest guide
    // Highlights the control the current tutorial step needs (branch slots,
    // board, 確認使用, gem slot, or the back button). Crafting
    // quests show no blueprint: the player works the shape out.
    updateGuide (time)
    {
        const guide = questGuide(this.game$);
        const b = guide?.bench;
        const rects = [];   // { x, y, w, h } centred
        let side = 'top';
        let text = guide ? guide.step : '';
        const rectOf = (o, w = o.width, h = o.height) => ({ x: o.x, y: o.y, w, h });

        if (b?.focus === 'close')
        {
            rects.push(rectOf(this.closeBtn, 48, 48));
            side = 'right';
            text = guide.step.replace('工作臺', '工作臺（左上角 ⬅）');
        }
        else if (b?.focus === 'gem')
        {
            if (this.gemSlot) rects.push(rectOf(this.gemSlot, 48, 48));
            text = this.gemSlot ? '點寶石格選一顆寶石，再按「確認使用」。' : b.hint;
        }
        else if (b?.focus === 'craft')
        {
            // any weapon of the quest's family counts (e.g. 劍 / 大劍 / 雙劍)
            const accept = b.accept || [b.weapon];
            const name = b.name || WEAPONS[b.weapon].name;
            const goal = accept.length > 1 && accept.length <= 4
                ? `{${name}}（${accept.map(id => `{${WEAPONS[id].name}}`).join('、')}都可以）`
                : accept.length > 1 ? `{${name}}（任何一種都可以）` : `{${name}}`;
            if (this.current && accept.includes(this.current.id) && !this.drag)
            {
                rects.push(rectOf(this.useBtn));
                side = 'left';
                text = `看起來像{${WEAPONS[this.current.id].name}}！按「確認使用」。`;
            }
            else if (this.current)
            {
                // 確認使用 stays shaded until the board looks like what the quest needs
                rects.push({ x: BX, y: BY, w: HALF_X * 2 * UNIT, h: HALF_Y * 2 * UNIT });
                text = `現在比較像${WEAPONS[this.current.id].name}。調整樹枝（或按「清空」重來），目標是${goal}。`;
            }
            else if (!this.pieces.length && !this.drag)
            {
                for (const sl of this.neededSlots(b.weapon)) rects.push(rectOf(sl, 62, 62));
                text = `把樹枝拖到組裝台上，拼成${goal}的樣子。`;
            }
            else
            {
                rects.push({ x: BX, y: BY, w: HALF_X * 2 * UNIT, h: HALF_Y * 2 * UNIT });
                text = `拼成${goal}的樣子（R / Q 旋轉、F 翻轉），右邊會即時顯示它像什麼。`;
            }
        }
        const arrowAt = rects.length === 1 || (rects.length && b?.focus !== 'craft') ? rects[0] : null;
        // shape hint (e.g. the cheval's "＊") until the board looks right
        const shape = b?.focus === 'craft' && b.shape && !(this.current && (b.accept || [b.weapon]).includes(this.current.id)) ? b.shape : null;
        if (shape) text += '\n' + SHAPE_HINTS[shape];
        setMarkedText(this.guideBanner, text || '');
        if (shape)
        {
            this.guideShape.setTexture(shapeTexture(this, shape)).setDisplaySize(52, 52)
                .setPosition(this.guideBanner.x + this.guideBanner.width / 2 + 36, this.guideBanner.y).setVisible(true);
        }
        else this.guideShape.setVisible(false);

        const pulse = (Math.sin(time / 150) + 1) / 2;
        const g = this.hlGfx;
        g.clear();
        for (const r of rects)
        {
            const pad = 4 + pulse * 3;
            g.fillStyle(0xffe066, 0.08 + 0.1 * pulse);
            g.fillRect(r.x - r.w / 2 - pad, r.y - r.h / 2 - pad, r.w + pad * 2, r.h + pad * 2);
            g.lineStyle(3, 0xffe066, 0.45 + 0.55 * pulse);
            g.strokeRect(r.x - r.w / 2 - pad, r.y - r.h / 2 - pad, r.w + pad * 2, r.h + pad * 2);
        }
        if (arrowAt)
        {
            const bob = Math.sin(time / 180) * 6;
            const r = arrowAt;
            if (side === 'right') this.hlArrow.setText('◄').setPosition(r.x + r.w / 2 + 22 + bob, r.y);
            else if (side === 'left') this.hlArrow.setText('►').setPosition(r.x - r.w / 2 - 22 - bob, r.y);
            else this.hlArrow.setText('▼').setPosition(r.x, r.y - r.h / 2 - 20 + bob);
            this.hlArrow.setVisible(true);
        }
        else this.hlArrow.setVisible(false);
    }

    // While a tutorial quest asks for a weapon (bench focus 'craft'), only
    // weapons it accepts can be made: 確認使用 is shaded for anything else.
    questAccepts ()
    {
        const b = questGuide(this.game$)?.bench;
        return b?.focus === 'craft' ? (b.accept || [b.weapon]) : null;
    }

    canUse ()
    {
        const r = this.current;
        if (!r || !this.pieces.length) return false;
        const accept = this.questAccepts();
        return !accept || accept.includes(r.id);
    }

    syncUseBtn ()
    {
        const ok = this.canUse();
        if (ok === this.useOk) return;
        this.useOk = ok;
        this.useBtn.setPrimary(ok).setEnabled(ok);
    }

    // visible material slots holding the branches of the quest weapon's
    // reference shape: the exact shape if the player has it, otherwise one of
    // the same family
    neededSlots (weapon)
    {
        const out = new Set();
        const shown = this.palette.filter(s => s.id && this.available(s.id) > 0);
        for (const part of TEMPLATES[weapon]?.[0] || [])
        {
            const fam = BRANCHES[part.id].family;
            const sl = shown.find(s => s.id === part.id && !out.has(s)) || shown.find(s => BRANCHES[s.id].family === fam && !out.has(s));
            if (sl) out.add(sl);
        }
        return [...out];
    }

    // ============================================================ palette
    // branch types the player owns (or has on the board), 8 per page
    paletteIds ()
    {
        return BRANCH_IDS.filter(id => S().branches[id] > 0);
    }

    refreshPalette ()
    {
        const ids = this.paletteIds();
        const pages = Math.max(1, Math.ceil(ids.length / PAL_PAGE));
        this.palPage = Math.max(0, Math.min(this.palPage, pages - 1));
        this.palette.forEach((sl, i) => {
            const id = ids[this.palPage * PAL_PAGE + i] || null;
            sl.id = id;
            if (!id) { sl.setItem(null).setSelected(false); return; }
            const n = this.available(id);
            sl.setItem('branch_icon_' + id, n, 0.82).setSelected(this.drag?.piece.id === id || this.selected?.id === id);
            sl.icon.setAlpha(n > 0 ? 1 : 0.3);
        });
        this.pager.setText(`${this.palPage + 1} / ${pages}`);
        this.pagePrev.setVisible(this.palPage > 0);
        this.pageNext.setVisible(this.palPage < pages - 1);
        if (!ids.length) this.paletteTip.setText('還沒有樹枝：\n到外面搖樹（E）吧');
    }

    // ================================================================ board
    available (id)
    {
        const used = this.pieces.filter(p => p.id === id).length + (this.drag?.piece.id === id ? 1 : 0);
        return S().branches[id] - used;
    }

    makePieceImage (id)
    {
        const img = this.add.image(0, 0, 'branch_' + id);
        this.pieceLayer.add(img);
        return img;
    }

    boardPoint (p) { return { x: (p.x - BX) / UNIT, y: (p.y - BY) / UNIT }; }

    onBoard (p) { return !!p && Math.abs(p.x - BX) < HALF_X * UNIT && Math.abs(p.y - BY) < HALF_Y * UNIT; }

    fitsBoard (piece)
    {
        const b = pieceBounds(piece);
        return b[0] >= -HALF_X - 0.05 && b[1] >= -HALF_Y - 0.05 && b[2] <= HALF_X + 0.05 && b[3] <= HALF_Y + 0.05;
    }

    // top-most placed branch under the pointer
    pieceAt (p)
    {
        if (!this.onBoard(p)) return null;
        const { x, y } = this.boardPoint(p);
        for (let i = this.pieces.length - 1; i >= 0; i--) if (pieceHit(this.pieces[i], x, y, 0.35)) return this.pieces[i];
        return null;
    }

    layoutPiece (pc)
    {
        pc.img.setPosition(BX + pc.x * UNIT, BY + pc.y * UNIT).setAngle(pc.rot).setFlipY(!!pc.flip);
    }

    select (pc)
    {
        if (this.selected?.img?.active && this.selected !== this.drag?.piece) this.selected.img.clearTint();
        this.selected = pc;
        if (pc && pc !== this.drag?.piece) pc.img.setTint(0xffe2a8);
        this.refreshPalette();
    }

    // the arrangement changed: recognise it again once it settles (see update)
    invalidate ()
    {
        this.dirtyAt = this.time.now;
    }

    // ------------------------------------------------------- drag & drop
    startDragFromPalette (id, p)
    {
        if (this.drag || this.available(id) <= 0) return;
        const piece = { id, x: 0, y: 0, rot: 0, flip: false, img: this.makePieceImage(id) };
        this.select(null);
        this.drag = { piece, from: null, dx: 0, dy: 0 };
        this.followPointer(p);
        this.refreshAll();
    }

    onBoardDown (p)
    {
        if (!p.leftButtonDown() || this.drag) return;
        const pc = this.pieceAt(p);
        if (!pc) return this.select(null);
        this.select(null);
        this.pieces.splice(this.pieces.indexOf(pc), 1);
        const u = this.boardPoint(p);
        // keep the grab point under the cursor, so the branch doesn't jump
        this.drag = { piece: pc, from: { x: pc.x, y: pc.y, rot: pc.rot, flip: pc.flip }, dx: pc.x - u.x, dy: pc.y - u.y };
        this.pieceLayer.bringToTop(pc.img);
        this.refreshAll();
    }

    followPointer (p)
    {
        const { piece: pc, dx, dy } = this.drag;
        if (this.onBoard(p))
        {
            const u = this.boardPoint(p);
            pc.x = Math.round((u.x + dx) / SNAP) * SNAP;
            pc.y = Math.round((u.y + dy) / SNAP) * SNAP;
            this.layoutPiece(pc);
            pc.img.setAlpha(0.8);
            if (this.fitsBoard(pc)) pc.img.clearTint(); else pc.img.setTint(0xff6060);
        }
        else
        {
            pc.img.setPosition(p.x, p.y).setAngle(pc.rot).setFlipY(!!pc.flip).setAlpha(0.6).clearTint();
        }
    }

    // Release: on the board -> placed (or back where it was if it doesn't fit);
    // off the board -> back into the inventory.
    endDrag (p)
    {
        const d = this.drag;
        if (!d) return;
        const pc = d.piece;
        if (this.onBoard(p)) this.followPointer(p);
        this.drag = null;
        const moved = !d.from || pc.x !== d.from.x || pc.y !== d.from.y || pc.rot !== d.from.rot || pc.flip !== d.from.flip;
        if (this.onBoard(p) && this.fitsBoard(pc)) this.place(pc);
        else if (this.onBoard(p) && d.from) this.place(Object.assign(pc, d.from));
        else pc.img.destroy();
        if (moved || !this.onBoard(p)) this.invalidate();
        this.refreshAll();
    }

    // Esc: a dragged board piece goes back where it was, a new one is discarded
    cancelDrag ()
    {
        const d = this.drag;
        if (!d) return;
        this.drag = null;
        if (d.from) this.place(Object.assign(d.piece, d.from));
        else d.piece.img.destroy();
        this.refreshAll();
    }

    place (pc)
    {
        pc.img.setAlpha(1).clearTint();
        this.layoutPiece(pc);
        this.pieces.push(pc);
        this.select(pc);
    }

    removePiece (pc)
    {
        if (!pc || !this.pieces.includes(pc)) return;
        if (this.selected === pc) this.selected = null;
        pc.img.destroy();
        this.pieces.splice(this.pieces.indexOf(pc), 1);
        this.invalidate();
        this.refreshAll();
    }

    onRightClick (p)
    {
        if (this.drag)
        {
            // remove the branch being dragged (back to the inventory)
            if (this.drag.from) this.invalidate();
            this.drag.piece.img.destroy();
            this.drag = null;
            return this.refreshAll();
        }
        this.removePiece(this.pieceAt(p));
    }

    // ------------------------------------------------------- rotate / flip
    // Any angle. A placed branch only turns if it still fits on the board.
    rotatePiece (pc, deg)
    {
        if (!pc) return;
        const old = pc.rot;
        pc.rot = (((pc.rot + deg) % 360) + 360) % 360;
        if (pc === this.drag?.piece) return;          // follows the pointer in update()
        if (!this.fitsBoard(pc)) { pc.rot = old; return; }
        this.layoutPiece(pc);
        this.invalidate();
    }

    flipPiece (pc)
    {
        if (!pc) return;
        pc.flip = !pc.flip;
        if (pc === this.drag?.piece) return;
        if (!this.fitsBoard(pc)) { pc.flip = !pc.flip; return; }
        this.layoutPiece(pc);
        this.invalidate();
    }

    clearBoard ()
    {
        if (this.drag) this.cancelDrag();
        for (const p of this.pieces) p.img.destroy();
        this.pieces = [];
        this.selected = null;
        this.current = null;
        this.dirtyAt = null;
        this.gem = null;
        this.refreshAll();
    }

    // ============================================================ identify
    // runs by itself whenever the board has changed (see update)
    identify ()
    {
        this.dirtyAt = null;
        const prev = this.current;
        this.current = this.pieces.length ? recognize(this.pieces, { guns: !!S().flags.gunManual }) : null;
        const changedId = prev?.id !== this.current?.id;
        if (changedId) this.gem = null;
        // grade / damage shift a little with every tweak; only fade in a new weapon
        if (this.current && changedId) this.tweens.add({ targets: this.resultLayer, alpha: { from: 0, to: 1 }, duration: 200 });
        this.refreshResult();
    }

    // gems the player can put in the weapon being crafted
    gemChoices ()
    {
        const r = this.current;
        if (!r || WEAPONS[r.id].kind !== 'melee') return [];
        return GEM_IDS.filter(id => S().gems[id] > 0);
    }

    refreshResult ()
    {
        const L = this.resultLayer;
        L.removeAll(true);
        this.gemSlot = null;
        const r = this.current;
        const t = (y, text, size, color, extra) => L.add(this.add.text(RX, y, text, style(size, color, { align: 'center', ...extra })).setOrigin(0.5));
        this.syncUseBtn();
        this.notIdentified.setVisible(!r);
        if (!r)
        {
            t(218, this.pieces.length ? '辨識中…' : '把樹枝拖到組裝台，\n這裡會顯示它像什麼', 17, C.text, { lineSpacing: 8 });
            if (S().flags.gunManual) t(300, '有了槍械製造書，\n也能辨識出槍。', 13, C.dim, { lineSpacing: 4 });
            return;
        }
        const def = WEAPONS[r.id];
        t(154, def.name, 32, r.grade.css, { strokeThickness: 6 });
        t(194, def.kind === 'structure' ? `${r.grade.name}・尖刺傷害 ${r.damage}` : `${r.grade.name}・傷害 ${r.damage}`, 17, C.accent);
        t(222, def.action, 13, C.dim, { wordWrap: { width: 236, useAdvancedWrap: true } });

        const gems = this.gemChoices();
        if (gems.length)
        {
            const gs = this.add.image(RX, 268, 'ui_gem_slot').setInteractive({ useHandCursor: true });
            L.add(gs);
            this.gemSlot = gs;
            gs.on('pointerdown', () => {
                // cycle: none -> each gem the player has -> none
                const i = this.gem ? gems.indexOf(this.gem) + 1 : 0;
                this.gem = gems[i] || null;
                this.refreshResult();
            });
            if (this.gem)
            {
                L.add(this.add.image(RX, 268, 'gem_' + this.gem).setDisplaySize(34, 34));
                t(304, `${GEMS[this.gem].name}（${GEMS[this.gem].label}）`, 15, C.text);
                L.add(button(this, RX, 342, 150, 36, '取下寶石', () => { this.gem = null; this.refreshResult(); }, { size: 16 }));
            }
            else
            {
                t(268, '+', 22, C.dim);
                t(304, '點寶石格鑲嵌寶石', 14, C.dim);
            }
        }
        else
        {
            const notes = [];
            if (def.kind === 'structure') notes.push('會變成可放置的路障（B）');
            if (def.gun && !S().everCrafted.includes(r.id)) notes.push('一種新的槍！');
            if (def.kind === 'melee' && !GEM_IDS.some(id => S().gems[id])) notes.push('近戰武器可以鑲寶石');
            t(290, notes.join('\n'), 14, C.dim, { lineSpacing: 4 });
        }
    }

    craft ()
    {
        if (this.drag) return;
        if (this.dirtyAt !== null) this.identify();   // never craft a stale result
        if (!this.canUse()) return;   // nothing recognised, or not what the quest needs
        const r = this.current;
        const s = S();
        for (const p of this.pieces) s.branches[p.id]--;
        const def = WEAPONS[r.id];
        // the item keeps the player's own arrangement: it is its picture
        const pieces = orientBuild(this.pieces, r.pose, r.id);
        let crafted;
        if (def.kind === 'structure')
        {
            crafted = { uid: 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), hp: Math.round(def.hp * (0.6 + r.similarity * 0.8)), damage: r.damage, grade: r.grade, pieces };
            s.structures.push(crafted);
            if (!s.everCrafted.includes(r.id)) s.everCrafted.push(r.id);
            changed('structures');
        }
        else
        {
            crafted = addWeapon({ id: r.id, similarity: r.similarity, grade: r.grade, damage: r.damage, pieces });
            if (this.gem) socketGem(crafted, this.gem);
            equip(crafted.uid);
        }
        for (const p of this.pieces) p.img.destroy();
        this.pieces = [];
        this.selected = null;
        this.current = null;
        this.gem = null;
        this.showResult(r, crafted);
        this.refreshAll();
    }

    showResult (r, item)
    {
        const W = this.scale.width, H = this.scale.height;
        const def = WEAPONS[r.id];
        const c = this.add.container(0, 0).setDepth(50);
        const dim = blocker(this, 0.6);
        const box = panel(this, W / 2 - 240, H / 2 - 160, 480, 320, 'ui_panel_result');
        const head = this.add.text(W / 2, H / 2 - 122, '製作完成', style(20, C.gold)).setOrigin(0.5);
        const name = this.add.text(W / 2, H / 2 - 84, `${r.grade.name}${def.name}`, style(32, r.grade.css, { strokeThickness: 6 })).setOrigin(0.5);
        const tex = def.kind === 'structure' ? chevalTexture(this, item) : weaponTexture(this, item);
        const icon = this.add.image(W / 2, H / 2 + 4, tex);
        icon.setScale(110 / Math.max(icon.frame.width, icon.frame.height));
        const stat = def.kind === 'structure' ? `尖刺傷害 ${r.damage}` : `傷害 ${r.damage}` + (item.gem ? `・${GEMS[item.gem].label}` : '');
        const info = this.add.text(W / 2, H / 2 + 86, stat + '\n' + (def.kind === 'structure' ? '回到外面按 B 放置。' : '已裝備！'), style(17, C.text, { align: 'center', lineSpacing: 4 })).setOrigin(0.5);
        const hint = this.add.text(W / 2, H / 2 + 136, '點擊繼續', style(13, C.dim)).setOrigin(0.5);
        c.add([dim, box, head, name, icon, info, hint]);
        c.setAlpha(0);
        this.tweens.add({ targets: c, alpha: 1, duration: 150 });
        const glow = r.grade.id === 'mythical' || r.grade.id === 'legendary';
        if (glow) this.tweens.add({ targets: icon, scale: icon.scale * 1.14, yoyo: true, repeat: -1, duration: 500 });
        dim.on('pointerdown', () => c.destroy());
    }

    // ============================================================ misc
    refreshAll ()
    {
        this.refreshPalette();
        this.refreshResult();
        const has = !!this.selected && this.pieces.includes(this.selected);
        this.toolBtns.slice(0, 4).forEach(b => b.setEnabled(has || (b === this.toolBtns[2] && !!this.drag)));
        this.toolBtns[4].setEnabled(this.pieces.length > 0);
    }

    close ()
    {
        // unplaced branches simply stay in the inventory
        this.scene.stop();
        this.scene.resume('Game');
    }

    update (time, delta)
    {
        // hold R (clockwise) / Q (counter-clockwise) to rotate smoothly
        const dir = (this.keys.R.isDown ? 1 : 0) - (this.keys.Q.isDown ? 1 : 0);
        if (dir) this.rotatePiece(this.drag?.piece || this.selected, dir * ROT_SPEED * delta / 1000);
        if (this.drag) this.followPointer(this.input.activePointer);
        if (this.dirtyAt !== null && !this.drag && !dir && time - this.dirtyAt >= RECOG_DELAY) this.identify();
        this.updateGuide(time);
        this.syncUseBtn();
    }
}
