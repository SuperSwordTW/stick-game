// UI kit built from the hand-drawn pixel-art pieces in public/assets/ui/
// (see assets.js). Panels and buttons are nine-slices so one image serves
// every size; bars crop their fill image.

export const FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", "Heiti TC", "Microsoft YaHei", sans-serif';

// palette taken from the UI mock-ups
export const C = {
    cream: '#f6e3b4',      // button labels, plank titles
    gold: '#f3c35f',       // panel headings, highlights
    text: '#ece0f0',       // body text on the dark purple panels
    dim: '#b9a7c6',        // secondary text
    accent: '#f2a25a',     // stats (damage ...)
    red: '#ff7f62',        // failure titles, warnings
    green: '#9de07a',
    ink: '#2a1724'         // text outline
};

// Chinese has no spaces between words, so Phaser's word wrap (which breaks
// at spaces) can't wrap it: break between any two characters instead, keeping
// runs of Latin letters / digits together and never starting a line with
// closing punctuation.
const NO_LINE_START = '，。、；：！？）」』》〉,.;:!?)%';
function cjkWrap (width)
{
    return (text, obj) => {
        const ctx = obj.context;   // already set to the text's font
        const out = [];
        for (const para of String(text).split('\n'))
        {
            let line = '';
            for (const tok of para.match(/[A-Za-z0-9+\-/.%]+|\s+|./gu) || [''])
            {
                if (line.trim() && ctx.measureText(line + tok).width > width && !NO_LINE_START.includes(tok))
                {
                    out.push(line.trimEnd());
                    line = tok.trimStart();
                }
                else line += tok;
            }
            out.push(line);
        }
        return out;
    };
}

export const style = (size = 18, color = C.text, extra = {}) => {
    const s = { fontFamily: FONT, fontSize: size, fontStyle: 'bold', color, stroke: C.ink, strokeThickness: Math.max(3, Math.round(size / 5)), ...extra };
    if (extra.wordWrap?.width) s.wordWrap = { width: extra.wordWrap.width, callback: cjkWrap(extra.wordWrap.width) };
    return s;
};

// Text with highlighted words. Write them in {braces}: '做一把{劍}'. The Text
// shows the plain string (so wrapping and size are unchanged) and each
// highlighted word is redrawn on top in `color` by an overlay Text placed over
// the same glyphs. Call again whenever the string, colour, position, alpha or
// visibility changes; color = null shows the string unhighlighted.
export const MARK = '#7fe3ff';
export function setMarkedText (txt, str, color = MARK)
{
    const scene = txt.scene;
    const plain = String(str ?? '').replace(/[{}]/g, '');
    if (txt.text !== plain) txt.setText(plain);
    txt.marks ??= [];
    const key = [str, color, txt.x, txt.y, txt.alpha, txt.visible, txt.depth].join('|');
    if (key === txt.markKey) return txt;
    txt.markKey = key;

    // highlighted character ranges in the plain string
    const ranges = [];
    if (color && txt.visible)
    {
        let i = 0;
        for (const m of String(str ?? '').matchAll(/\{([^}]*)\}|[^{]+/g))
        {
            if (m[1] !== undefined) ranges.push([i, i + m[1].length]);
            i += (m[1] ?? m[0]).length;
        }
    }

    // split ranges at line breaks of the wrapped text and measure them
    const st = txt.style;
    const lines = ranges.length ? txt.getWrappedText(plain) : [];
    const ctx = txt.context;
    ctx.font = st._font;
    const widths = lines.map(l => ctx.measureText(l).width);
    const maxW = Math.max(0, ...widths);
    const lineStep = (txt.height + txt.lineSpacing) / Math.max(1, lines.length);
    const left = txt.x - txt.displayWidth * txt.originX;
    const top = txt.y - txt.displayHeight * txt.originY;
    const pieces = [];
    let start = 0;
    lines.forEach((line, li) => {
        // the wrap may drop spaces: locate the line in the plain string
        const at = plain.indexOf(line, start);
        const s0 = at < 0 ? start : at;
        start = s0 + line.length;
        const dx = st.align === 'center' ? (maxW - widths[li]) / 2 : st.align === 'right' ? maxW - widths[li] : 0;
        for (const [a, b] of ranges)
        {
            const from = Math.max(a, s0), to = Math.min(b, start);
            if (from >= to) continue;
            pieces.push({
                word: plain.slice(from, to),
                x: left + dx + ctx.measureText(plain.slice(s0, from)).width,
                y: top + li * lineStep
            });
        }
    });

    while (txt.marks.length < pieces.length)
    {
        const cfg = { fontFamily: st.fontFamily, fontSize: st.fontSize, fontStyle: st.fontStyle, stroke: st.stroke, strokeThickness: st.strokeThickness, resolution: st.resolution };
        const o = scene.add.text(0, 0, '', cfg).setOrigin(0, 0);
        txt.marks.push(o);
        txt.once('destroy', () => o.destroy());
    }
    txt.marks.forEach((o, i) => {
        const p = pieces[i];
        if (!p) { o.setVisible(false); return; }
        o.setText(p.word).setColor(color).setPosition(p.x, p.y).setScale(txt.scaleX, txt.scaleY)
            .setDepth(txt.depth).setScrollFactor(txt.scrollFactorX, txt.scrollFactorY)
            .setAlpha(txt.alpha).setVisible(true);
    });
    return txt;
}

// Nine-slice frames: border size of each piece (rivets included)
const SLICE = {
    ui_panel_large: 16, ui_panel_pause: 16, ui_panel_result: 16, ui_panel_recog: 16, ui_panel_detail: 16,
    ui_panel_dialog: 16, ui_title_plank: 16, ui_mat_panel: 16, ui_board: 16,
    ui_btn: 16, ui_btn_hover: 16, ui_btn_down: 16, ui_tab: 14, ui_tab_sel: 14,
    ui_slot: 14, ui_slot_sel: 14, ui_card: 16, ui_card_sel: 16, ui_key: 12, ui_key_wide: 12
};

export function nine (scene, x, y, key, w, h)
{
    const b = SLICE[key] ?? 16;
    return scene.add.nineslice(x, y, key, undefined, w, h, b, b, b, b);
}

// Dark wooden panel, top-left anchored (x, y = top-left corner).
export function panel (scene, x, y, w, h, key = 'ui_panel_large')
{
    return nine(scene, x, y, key, w, h).setOrigin(0);
}

function swapTexture (ns, key)
{
    if (ns.texture.key === key) return;
    ns.setTexture(key);
    ns.updateUVs();
}

// Wooden button (centre-anchored). States: normal / hover (gold rim) / pressed.
// opts: size, primary (always gold rim), color, enabled
export function button (scene, x, y, w, h, label, onClick, opts = {})
{
    const c = scene.add.container(x, y);
    const base = () => (opts.primary ? 'ui_btn_hover' : 'ui_btn');
    const bg = nine(scene, 0, 0, base(), w, h);
    const t = scene.add.text(0, -1, label, style(opts.size ?? 20, opts.color ?? C.cream)).setOrigin(0.5);
    c.add([bg, t]);
    c.setSize(w, h);
    bg.setInteractive({ useHandCursor: true });
    let enabled = true, over = false, down = false;
    const paint = () => {
        swapTexture(bg, !enabled ? 'ui_btn' : down ? 'ui_btn_down' : over ? 'ui_btn_hover' : base());
        t.setY(down && enabled ? 1 : -1);
        bg.setAlpha(enabled ? 1 : 0.55);
        t.setAlpha(enabled ? 1 : 0.45);
    };
    bg.on('pointerover', () => { over = true; paint(); });
    bg.on('pointerout', () => { over = false; down = false; paint(); });
    bg.on('pointerup', () => { down = false; paint(); });
    bg.on('pointerdown', (p, lx, ly, ev) => {
        ev?.stopPropagation?.();
        if (!enabled || (p.button !== undefined && p.button !== 0)) return;
        down = true;
        paint();
        onClick?.();
    });
    c.label = t;
    c.bg = bg;
    c.width = w;
    c.height = h;
    c.setEnabled = (v) => { enabled = v; paint(); return c; };
    c.setLabel = (s) => { t.setText(s); return c; };
    c.setPrimary = (v) => { opts.primary = v; paint(); return c; };
    return c;
}

// 48 px square icon button (back, close, rotate ...), with an optional caption under it.
export function iconButton (scene, x, y, icon, onClick, opts = {})
{
    const c = scene.add.container(x, y);
    const img = scene.add.image(0, 0, 'ui_icon_' + icon).setScale(opts.scale ?? 1);
    c.add(img);
    if (opts.caption) c.add(scene.add.text(0, img.displayHeight / 2 + 4, opts.caption, style(13, C.cream)).setOrigin(0.5, 0));
    c.setSize(img.displayWidth, img.displayHeight);
    img.setInteractive({ useHandCursor: true });
    let enabled = true;
    img.on('pointerover', () => enabled && img.setTint(0xfff0c0));
    img.on('pointerout', () => { img.clearTint(); img.setScale(opts.scale ?? 1); });
    img.on('pointerdown', (p, lx, ly, ev) => {
        ev?.stopPropagation?.();
        if (!enabled || p.button !== 0) return;
        img.setScale((opts.scale ?? 1) * 0.92);
        scene.time.delayedCall(90, () => img.active && img.setScale(opts.scale ?? 1));
        onClick?.();
    });
    c.icon = img;
    c.setEnabled = (v) => { enabled = v; c.setAlpha(v ? 1 : 0.45); return c; };
    return c;
}

// Tab (centre-anchored); call setSelected to switch art.
export function tab (scene, x, y, w, h, label, onClick)
{
    const c = scene.add.container(x, y);
    const bg = nine(scene, 0, 0, 'ui_tab', w, h);
    const t = scene.add.text(0, -1, label, style(18, C.cream)).setOrigin(0.5);
    c.add([bg, t]);
    c.setSize(w, h);
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerdown', (p, lx, ly, ev) => { ev?.stopPropagation?.(); onClick?.(); });
    c.setSelected = (v) => { swapTexture(bg, v ? 'ui_tab_sel' : 'ui_tab'); return c; };
    return c;
}

// Inventory slot (centre-anchored) with an optional icon and count.
export function slot (scene, x, y, size = 64)
{
    const c = scene.add.container(x, y);
    const bg = nine(scene, 0, 0, 'ui_slot', size, size);
    const icon = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    const count = scene.add.text(size / 2 - 5, size / 2 - 3, '', style(13, C.cream)).setOrigin(1, 1);
    c.add([bg, icon, count]);
    c.setSize(size, size);
    c.bg = bg;
    c.icon = icon;
    c.count = count;
    c.setSelected = (v) => { swapTexture(bg, v ? 'ui_slot_sel' : 'ui_slot'); return c; };
    // fit any texture into the slot
    c.setItem = (key, n, fill = 0.72) => {
        if (!key) { icon.setVisible(false); count.setText(''); return c; }
        icon.setTexture(key).setVisible(true);
        const f = icon.frame;
        icon.setScale(size * fill / Math.max(f.width, f.height));
        count.setText(n === undefined || n === null ? '' : String(n));
        return c;
    };
    return c;
}

// Health bar from a frame + fill image pair. kind: hp | camp | boss
// (x, y = top-left). The frame's portrait sits left of the fill.
export function bar (scene, x, y, kind, opts = {})
{
    const frame = scene.add.image(x, y, `ui_bar_${kind}_frame`).setOrigin(0);
    const fill = scene.add.image(x + 28, y + 6, `ui_bar_${kind}_fill`).setOrigin(0);
    const fw = fill.width, fh = fill.height;
    const label = scene.add.text(x + 28 + fw / 2, y + 12, '', style(opts.textSize ?? 11, '#fff8e8', { strokeThickness: 3 })).setOrigin(0.5);
    return {
        set (v, max, text)
        {
            const k = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0;
            fill.setCrop(0, 0, Math.round(fw * k), fh);
            label.setText(text ?? `${Math.ceil(v)} / ${max}`);
        },
        setVisible (v) { frame.setVisible(v); fill.setVisible(v); label.setVisible(v); },
        objects: [frame, fill, label]
    };
}

// Keycap (centre-anchored) for the controls screen.
export function keycap (scene, x, y, label)
{
    const wide = label.length > 1;
    const c = scene.add.container(x, y);
    c.add(scene.add.image(0, 0, wide ? 'ui_key_wide' : 'ui_key').setScale(wide ? 0.75 : 0.8));
    c.add(scene.add.text(0, -2, label, style(wide ? 15 : 17, '#4a2e22', { strokeThickness: 0 })).setOrigin(0.5));
    return c;
}

// Wooden title plank (centre-anchored).
export function titlePlank (scene, x, y, w, h, text, size = 34)
{
    return [
        nine(scene, x, y, 'ui_title_plank', w, h),
        scene.add.text(x, y - 2, text, style(size, C.cream, { strokeThickness: 6 })).setOrigin(0.5)
    ];
}

// Swallow pointer events under an overlay (dims the screen behind it).
export function blocker (scene, alpha = 0.55)
{
    const { width: W, height: H } = scene.scale;
    return scene.add.rectangle(0, 0, W, H, 0x0c0610, alpha).setOrigin(0).setInteractive();
}
