// Full-screen overlays shared by the scenes: the tabbed help screen (main
// menu + in game), the pause menu and the backpack (in game, UI scene).
// Each returns { container, close() } and calls opts.onClose when closed.
import { BRANCHES, BRANCH_IDS, FAMILIES } from '../data/branches.js';
import { WEAPONS, GUN_IDS } from '../data/weapons.js';
import { GEMS, GEM_IDS } from '../data/gems.js';
import { S, equip } from '../state.js';
import { weaponTexture, chevalTexture, shapeTexture } from './buildArt.js';
import { REPAIR_COST, CAMP_REPAIR_COST, ARROW_COST, repairSelf, repairCamp, makeArrows, socketGem, canTakeGem } from '../systems/Workshop.js';
import { C, style, panel, button, iconButton, tab, slot, keycap, blocker } from './widgets.js';

const W = 960, H = 540;
const DEPTH = 200;

// Large panel with a heading, a close button and optional tabs.
function frame (scene, title, opts)
{
    const c = scene.add.container(0, 0).setDepth(DEPTH);
    const body = scene.add.container(0, 0);
    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        c.destroy();
        opts.onClose?.();
    };
    c.add([blocker(scene, 0.6), panel(scene, 24, 14, 912, 512)]);
    c.add(scene.add.text(W / 2, 52, title, style(30, C.gold, { strokeThickness: 6 })).setOrigin(0.5));
    c.add(iconButton(scene, 890, 54, 'close', close));
    c.add(body);
    return { c, body, close };
}

function tabs (scene, parent, labels, xs, y, onSelect)
{
    const list = labels.map((l, i) => tab(scene, xs[i], y, 140, 44, l, () => select(i)));
    parent.add(list);
    const select = (i) => {
        list.forEach((t, j) => t.setSelected(i === j));
        onSelect(i);
    };
    return select;
}

// --------------------------------------------------------------------- help
// Zhizhi poses for the controls list: [sheet, frame] (side-facing rows)
const POSE = { walk: ['zhizhi_walk', 8], slash: ['zhizhi_slash', 8], build: ['zhizhi_build', 8], repair: ['zhizhi_repair', 0], shoot: ['zhizhi_shoot', 8], campfire: ['campfire', 0] };

export function openHelp (scene, opts = {})
{
    const { c, body, close } = frame(scene, '操作說明', opts);
    const icon = (x, y, kind) => {
        if (POSE[kind]) return scene.add.sprite(x, y, POSE[kind][0], POSE[kind][1]).setScale(0.62);
        const img = scene.add.image(x, y, kind);
        const f = img.frame;
        return img.setScale(Math.min(52 / f.width, 52 / f.height));
    };

    const controls = () => {
        // [icon, label, sub, keys]: keys are keycap labels, or 'LMB' / 'RMB'
        const rows = [
            ['walk', '移動', '按住 Shift 衝刺', ['WASD']],
            ['slash', '攻擊', '朝滑鼠方向，部分武器要按住', ['LMB']],
            ['build', '互動', '搖樹・工作臺・塔台', ['E']],
            ['weapon_shield', '格擋', '拿著盾牌時', ['RMB']],
            ['repair', '修補回血', `消耗 ${REPAIR_COST} 根樹枝`, ['R']],
            ['pedestal_intact', '建造', '拒馬・塔台', ['B']],
            ['weapon_sword', '切換武器', '數字鍵或滑鼠滾輪', ['1-9']],
            ['ui_icon_bag', '背包', '', ['Tab']],
            ['campfire', '開始夜晚', '在營火旁', ['N']],
            ['ui_icon_pause', '暫停', 'H 開關這個說明', ['Esc']]
        ];
        rows.forEach(([ic, label, sub, keys], i) => {
            const col = i % 2, row = Math.floor(i / 2);
            const x = col ? 500 : 70, y = 178 + row * 70;
            body.add(icon(x + 28, y, ic));
            body.add(scene.add.text(x + 74, sub ? y - 11 : y, label, style(21, C.cream)).setOrigin(0, 0.5));
            if (sub) body.add(scene.add.text(x + 74, y + 15, sub, style(13, C.dim)).setOrigin(0, 0.5));
            const kx = x + 330;
            for (const k of keys)
            {
                if (k === 'WASD')
                {
                    body.add(keycap(scene, kx, y - 20, 'W'));
                    ['A', 'S', 'D'].forEach((l, j) => body.add(keycap(scene, kx - 42 + j * 42, y + 20, l)));
                }
                else if (k === 'LMB' || k === 'RMB') body.add(scene.add.image(kx, y, k === 'LMB' ? 'ui_mouse_l' : 'ui_mouse_r').setScale(0.8));
                else body.add(keycap(scene, kx, y, k));
            }
        });
    };

    const tips = () => {
        const rows = [
            ['branch_icon_fork_1', '收集材料', '按 E 搖樹，樹枝會掉下來；走過去就能撿起樹枝和石頭'],
            ['house_intact', '守住營地', '夜裡怪物會攻擊老木匠的家，營地耐久歸零就失敗。房子受損時，打開背包點樹枝選「修補營地」，或站在房子旁邊按 E，用 3 根樹枝修補'],
            ['bench', '拼出武器', '在工作臺自由拼樹枝，AI 會即時告訴你它像什麼'],
            ['weapon_sword', '武器品質', '拼得越像，品質越好：普通・稀有・史詩・傳說・神話'],
            ['item_pebbles', '遠程彈藥', '彈弓用石頭當子彈；弓要用箭，可以在背包用樹枝做'],
            ['gem_fire', '寶石', '頭目會掉落寶石，只能鑲在近戰武器上']
        ];
        rows.forEach(([ic, head, text], i) => {
            const y = 176 + i * 58;
            body.add(icon(118, y, ic));
            body.add(scene.add.text(180, y, head, style(21, C.gold)).setOrigin(0, 0.5));
            body.add(scene.add.text(330, y, text, style(16, C.text, { wordWrap: { width: 560, useAdvancedWrap: true } })).setOrigin(0, 0.5));
        });
    };

    const select = tabs(scene, c, ['按鍵操作', '玩法提示'], [404, 556], 106, (i) => {
        body.removeAll(true);
        (i ? tips : controls)();
    });
    select(0);
    return { container: c, close };
}

// -------------------------------------------------------------------- pause
// actions: { resume, restart, menu }
export function openPause (scene, actions)
{
    const c = scene.add.container(0, 0).setDepth(DEPTH);
    let closed = false;
    const close = () => { if (!closed) { closed = true; c.destroy(); } };
    const run = (fn) => () => { close(); fn?.(); };
    c.add([blocker(scene, 0.45), panel(scene, W / 2 - 180, 105, 360, 330, 'ui_panel_pause')]);
    c.add(scene.add.text(W / 2, 152, '暫停', style(32, C.gold, { strokeThickness: 6 })).setOrigin(0.5));
    c.add(button(scene, W / 2, 224, 196, 58, '繼續', run(actions.resume), { size: 22, primary: true }));
    c.add(button(scene, W / 2, 298, 196, 58, '重新開始本章', run(actions.restart), { size: 22 }));
    c.add(button(scene, W / 2, 372, 196, 58, '回主選單', run(actions.menu), { size: 22 }));
    return { container: c, close };
}

// -------------------------------------------------------------- gun manual
// Shown once when the boss drops the gun manual: one general shape per gun
// (its first blueprint), so the player knows what to build at the bench.
// Closes on its button / ✕, or by itself after a while.
const MANUAL_MS = 15000;
export function openGunManual (scene, opts = {})
{
    const { c, body, close } = frame(scene, '槍械製造書', opts);
    c.add(scene.add.image(W / 2 - 150, 52, 'item_gun_manual').setDisplaySize(44, 44));
    body.add(scene.add.text(W / 2, 96, '書裡畫著槍的做法：照這些形狀拼樹枝，工作臺就能認出槍！', style(16, C.text)).setOrigin(0.5));

    // 3 x 2 cards: shape, name, how it fires
    const COLS = 3, CW = 260, RH = 150, X0 = W / 2 - CW, Y0 = 186, CARD = 100;
    GUN_IDS.forEach((id, i) => {
        const x = X0 + (i % COLS) * CW, y = Y0 + Math.floor(i / COLS) * RH;
        const card = slot(scene, x, y, CARD);
        card.setItem(shapeTexture(scene, id), null, 0.95);
        body.add(card);
        body.add(scene.add.text(x, y + CARD / 2 + 10, WEAPONS[id].name, style(17, C.gold)).setOrigin(0.5));
        body.add(scene.add.text(x, y + CARD / 2 + 30, WEAPONS[id].action, style(12, C.dim)).setOrigin(0.5));
    });

    const left = scene.add.text(W / 2, 498, '', style(12, C.dim)).setOrigin(0.5);
    body.add(button(scene, W / 2, 468, 180, 46, '知道了', close, { size: 20, primary: true }));
    body.add(left);
    const t0 = scene.time.now;
    const timer = scene.time.addEvent({
        delay: 250, loop: true,
        callback: () => {
            const s = Math.ceil((MANUAL_MS - (scene.time.now - t0)) / 1000);
            if (s <= 0) close(); else left.setText(`${s} 秒後自動關閉`);
        }
    });
    c.once('destroy', () => timer.remove());
    return { container: c, close };
}

// ----------------------------------------------------------------- backpack
const COLS = 6, ROWS = 4, PER_PAGE = COLS * ROWS;

// The items listed on each tab: { key (texture), count, kind, id, item }
function itemsFor (tabIdx)
{
    const s = S();
    if (tabIdx === 0)
    {
        const out = BRANCH_IDS.filter(id => s.branches[id] > 0).map(id => ({ kind: 'branch', id, key: 'branch_icon_' + id, count: s.branches[id] }));
        if (s.pebbles) out.push({ kind: 'pebbles', key: 'item_pebbles', count: s.pebbles });
        if (s.arrows || s.everCrafted.includes('bow')) out.push({ kind: 'arrows', key: 'item_arrows', count: s.arrows });
        if (s.flags.gunManual) out.push({ kind: 'manual', key: 'item_gun_manual', count: 1 });
        return out;
    }
    if (tabIdx === 1)
    {
        return s.weapons.map(w => ({ kind: 'weapon', item: w }))
            .concat(s.structures.map(st => ({ kind: 'cheval', item: st })));
    }
    return GEM_IDS.filter(id => s.gems[id] > 0).map(id => ({ kind: 'gem', id, key: 'gem_' + id, count: s.gems[id] }));
}

// opts: { game, notify(msg, ok), onClose }
export function openBackpack (scene, opts)
{
    const { c, body, close } = frame(scene, '背包', opts);
    const game = opts.game;
    const notify = (r) => opts.notify?.(r.msg, r.ok);
    let tabIdx = 0, page = 0, sel = 0;

    const slots = [];
    for (let i = 0; i < PER_PAGE; i++)
    {
        const sl = slot(scene, 114 + (i % COLS) * 92, 190 + Math.floor(i / COLS) * 80, 70);
        sl.bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => { sel = page * PER_PAGE + i; refresh(); });
        slots.push(sl);
    }
    c.add(slots);
    const pager = scene.add.text(344, 498, '', style(18, C.cream)).setOrigin(0.5);
    const prev = scene.add.text(300, 498, '‹', style(26, C.cream)).setOrigin(0.5).setInteractive({ useHandCursor: true });
    const next = scene.add.text(388, 498, '›', style(26, C.cream)).setOrigin(0.5).setInteractive({ useHandCursor: true });
    prev.on('pointerdown', () => { page--; sel = page * PER_PAGE; refresh(); });
    next.on('pointerdown', () => { page++; sel = page * PER_PAGE; refresh(); });
    c.add([pager, prev, next, panel(scene, 640, 122, 272, 368, 'ui_panel_detail')]);
    c.bringToTop(body);   // detail contents above the detail panel

    const DX = 776;
    const detailIcon = (key, size = 88) => {
        const img = scene.add.image(DX, 186, key);
        img.setScale(Math.min(size, 88) / Math.max(img.frame.width, img.frame.height));
        body.add(img);
    };
    const detailText = (name, color, lines) => {
        body.add(scene.add.text(DX, 250, name, style(22, color)).setOrigin(0.5));
        body.add(scene.add.text(DX, 272, lines.join('\n'), style(15, C.text, { align: 'center', lineSpacing: 4, wordWrap: { width: 236 } })).setOrigin(0.5, 0));
    };
    // up to three action buttons stacked at the bottom of the detail panel
    const actions = (list) => {
        list.forEach(([label, fn, enabled = true, primary = false], i) => {
            const y = 456 - (list.length - 1 - i) * 44;
            const b = button(scene, DX, y, 210, 40, label, () => { fn(); refresh(); }, { size: 17, primary });
            b.setEnabled(enabled);
            body.add(b);
        });
    };

    const showDetail = (it) => {
        const s = S();
        if (!it)
        {
            const hint = ['搖樹（E）讓樹枝掉下來，\n走過去就能撿起來。', '到工作臺拼出武器吧！', '打倒頭目有機會拿到寶石。'][tabIdx];
            body.add(scene.add.text(DX, 300, '這裡還沒有東西。\n\n' + hint, style(16, C.dim, { align: 'center', lineSpacing: 6 })).setOrigin(0.5));
            return;
        }
        if (it.kind === 'branch')
        {
            const b = BRANCHES[it.id];
            detailIcon('branch_' + it.id, 110);
            detailText(b.name, C.gold, [`${FAMILIES[b.family].name}・${it.count} 根`, '拼武器、建造、修補都用得到']);
            const total = Object.values(s.branches).reduce((a, n) => a + n, 0);
            // highlight a repair only when it's needed (and affordable)
            const p = game.player, camp = game.camp;
            const hurt = !!p && (!s.flags.repaired || p.hp < p.maxHp);
            const campHurt = !!camp && camp.hp < camp.maxHp;
            actions([
                [`修補回血（${REPAIR_COST} 根）`, () => notify(repairSelf(game)), total >= REPAIR_COST, hurt && total >= REPAIR_COST],
                [`修補營地（${CAMP_REPAIR_COST} 根）`, () => notify(repairCamp(game)), total >= CAMP_REPAIR_COST, campHurt && total >= CAMP_REPAIR_COST],
                // arrows only matter once the player has made a bow
                ...(s.everCrafted.includes('bow') ? [[`做 5 支箭（${ARROW_COST} 根）`, () => notify(makeArrows()), total >= ARROW_COST]] : [])
            ]);
        }
        else if (it.kind === 'pebbles')
        {
            detailIcon('item_pebbles');
            detailText('石頭', C.gold, [`${it.count} 顆`, '彈弓的子彈。', '走過地上的石頭就能撿起來。']);
        }
        else if (it.kind === 'arrows')
        {
            detailIcon('item_arrows', 64);
            detailText('箭', C.gold, [`${it.count} 支`, '弓的彈藥，用樹枝就能做。']);
            const total = Object.values(s.branches).reduce((a, n) => a + n, 0);
            actions([[`做 5 支箭（${ARROW_COST} 根）`, () => notify(makeArrows()), total >= ARROW_COST, true]]);
        }
        else if (it.kind === 'manual')
        {
            detailIcon('item_gun_manual');
            detailText('槍械製造書', C.gold, ['書頁破破爛爛，', '但工作臺從此能辨識出槍了。']);
        }
        else if (it.kind === 'weapon')
        {
            const w = it.item, def = WEAPONS[w.id];
            const eq = w.uid === s.equipped;
            detailIcon(weaponTexture(scene, w), 110);
            const lines = [`傷害 ${w.damage}`, def.action];
            if (w.gem) lines.push(`${GEMS[w.gem].name}（${GEMS[w.gem].label}）`);
            detailText(`${w.grade.name}${def.name}`, w.grade.css, lines);
            actions([[eq ? '已裝備' : '裝備', () => equip(w.uid), !eq, !eq]]);
        }
        else if (it.kind === 'cheval')
        {
            const st = it.item;
            detailIcon(chevalTexture(scene, st), 120);
            detailText(`${st.grade.name}拒馬`, st.grade.css, [`尖刺傷害 ${st.damage}・耐久 ${st.hp}`, '按 B 進入建造模式放置。']);
        }
        else if (it.kind === 'gem')
        {
            const g = GEMS[it.id];
            const w = s.weapons.find(x => x.uid === s.equipped);
            detailIcon('gem_' + it.id, 96);
            detailText(g.name, g.css, [`${it.count} 顆`, `只能鑲在近戰武器上`, `${g.desc}（${g.label}）`]);
            const label = w ? `鑲到${WEAPONS[w.id].name}` : '先裝備一把武器';
            actions([[label, () => notify(socketGem(w, it.id)), canTakeGem(w), true]]);
        }
    };

    function refresh ()
    {
        if (!c.active) return;
        const list = itemsFor(tabIdx);
        const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
        sel = Math.max(0, Math.min(sel, list.length - 1));
        page = Math.max(0, Math.min(page, pages - 1));
        slots.forEach((sl, i) => {
            const it = list[page * PER_PAGE + i];
            sl.setSelected(!!it && page * PER_PAGE + i === sel);
            if (!it) sl.setItem(null);
            else if (it.kind === 'weapon') sl.setItem(weaponTexture(scene, it.item), it.item.uid === S().equipped ? 'E' : null, 0.8);
            else if (it.kind === 'cheval') sl.setItem(chevalTexture(scene, it.item), null, 0.85);
            else sl.setItem(it.key, it.count, it.kind === 'branch' ? 0.8 : 0.66);
        });
        pager.setText(`${page + 1} / ${pages}`);
        prev.setVisible(page > 0);
        next.setVisible(page < pages - 1);
        body.removeAll(true);
        showDetail(list[sel]);
    }

    const select = tabs(scene, c, ['材料', '武器', '寶石'], [146, 298, 450], 112, (i) => { tabIdx = i; page = 0; sel = 0; refresh(); });
    select(opts.tab ?? 0);
    return { container: c, close, refresh };
}

// -------------------------------------------------------------------- story
// Story lines in the dialog box at the bottom of the screen, one at a time.
// Click, Space, Enter or E shows the next line; after the last, it closes.
export function openStory (scene, lines, opts = {})
{
    const c = scene.add.container(0, 0).setDepth(DEPTH);
    let closed = false, i = 0;
    const keys = ['SPACE', 'ENTER', 'E'].map(k => `keydown-${k}`);
    const close = () => {
        if (closed) return;
        closed = true;
        keys.forEach(k => scene.input.keyboard.off(k, next));
        c.destroy();
        opts.onClose?.();
    };
    const bg = blocker(scene, 0.35);
    const text = scene.add.text(W / 2, H - 112, '', style(24, C.cream, { align: 'center', wordWrap: { width: 560, useAdvancedWrap: true } })).setOrigin(0.5);
    const hint = scene.add.text(W / 2 + 290, H - 52, '點擊繼續 ▸', style(14, C.dim)).setOrigin(1, 0.5);
    c.add([bg, panel(scene, W / 2 - 320, H - 190, 640, 160, 'ui_panel_dialog'), text, hint]);
    function next ()
    {
        if (i >= lines.length) return close();
        text.setText(lines[i++]);
    }
    bg.on('pointerdown', next);
    keys.forEach(k => scene.input.keyboard.on(k, next));
    next();
    return { container: c, close };
}
