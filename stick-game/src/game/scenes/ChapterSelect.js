// Chapter select: one card per chapter, locked until the player reaches it.
// A chapter starts from the state saved when the player first reached it.
import { Scene } from 'phaser';
import { CHAPTERS } from '../data/chapters.js';
import { state, newState, unlockedChapter, loadChapter, currentChapter } from '../state.js';
import { C, style, nine, button, iconButton, titlePlank } from '../ui/widgets.js';
import { DEV_MODE } from '../dev.js';
import { DIFFICULTIES, difficulty, setDifficulty } from '../difficulty.js';
import { infinityUnlocked } from '../state.js';
import { startInfinity, bestWave } from '../infinity.js';

export class ChapterSelect extends Scene
{
    constructor ()
    {
        super('ChapterSelect');
    }

    create ()
    {
        const { width: W, height: H } = this.scale;
        this.add.image(W / 2, H / 2, 'bg_menu');
        this.add.rectangle(0, 0, W, H, 0x0c0814, 0.45).setOrigin(0);
        titlePlank(this, W / 2, 78, 470, 118, '選擇章節', 34);
        iconButton(this, 40, 40, 'back', () => this.scene.start('MainMenu'));

        const unlocked = DEV_MODE ? CHAPTERS.length - 1 : unlockedChapter();   // dev mode: everything open
        // start on the chapter the current run is on (not the furthest ever reached,
        // whose saved start may be from an older run)
        const cur = currentChapter();
        this.selected = cur !== null && cur <= unlocked ? cur : Math.min(unlocked, unlockedChapter());
        this.cards = CHAPTERS.map((ch, i) => {
            const x = 138 + i * 228, y = 259;
            const open = i <= unlocked;
            const bg = nine(this, x, y, 'ui_card', 212, 184);
            const thumb = this.add.image(x, y - 32, 'ui_chapter_' + (i + 1));
            if (!open)
            {
                thumb.setTint(0x4a4452);
                this.add.image(x, y - 32, 'ui_lock').setScale(0.8);
            }
            this.add.text(x, y + 44, ch.num, style(16, open ? C.gold : C.dim)).setOrigin(0.5);
            this.add.text(x, y + 68, ch.name, style(20, open ? C.cream : C.dim)).setOrigin(0.5);
            bg.setInteractive({ useHandCursor: open });
            bg.on('pointerdown', () => {
                if (!open) return this.say('先通過前一章才能解鎖');
                this.select(i);
            });
            return { bg, open };
        });
        this.select(this.selected);

        // difficulty: easy is the original tuning, hard makes the monsters tougher
        this.add.text(W / 2 - 130, 384, '難度', style(18, C.gold)).setOrigin(1, 0.5);
        this.diffBtns = {};
        Object.keys(DIFFICULTIES).forEach((id, i) => this.diffButton(id, W / 2 - 60 + i * 120, 384));
        this.diffDesc = this.add.text(W / 2 + 190, 384, '', style(13, C.dim, { wordWrap: { width: 230 } })).setOrigin(0, 0.5);
        this.showDifficulty();

        this.startBtn = button(this, W / 2, 452, 190, 58, '開始本章', () => this.startChapter(), { size: 22, primary: true });
        this.hint = this.add.text(W / 2, 508, '通過一章就能解鎖下一章', style(15, C.dim)).setOrigin(0.5);

        // infinity mode: unlocked by clearing the last chapter; uses the difficulty above
        const inf = infinityUnlocked();
        const infBtn = button(this, W - 130, 452, 190, 58, '無限模式', () => {
            if (!infinityUnlocked()) return this.say('通過最終章就能解鎖無限模式');
            startInfinity(this);
        }, { size: 20 });
        if (!inf) infBtn.bg.setAlpha(0.6);
        this.infBest = this.add.text(W - 130, 490, '', style(13, C.dim)).setOrigin(0.5, 0);
        this.showBest = () => this.infBest.setText(!inf ? '通過最終章解鎖' : bestWave() ? `最佳：第 ${bestWave()} 波` : '');
        this.showBest();

        if (DEV_MODE) this.add.text(W - 12, H - 10, 'DEV MODE：全部章節已解鎖', style(13, C.red)).setOrigin(1, 1);

        this.input.keyboard.on('keydown-ESC', () => this.scene.start('MainMenu'));
        this.input.keyboard.on('keydown-ENTER', () => this.startChapter());
    }

    diffButton (id, x, y)
    {
        this.diffBtns[id]?.destroy();
        const on = difficulty() === id;
        this.diffBtns[id] = button(this, x, y, 108, 42, DIFFICULTIES[id].label, () => {
            if (difficulty() === id) return;
            setDifficulty(id);
            this.showDifficulty();
            this.showBest?.();
            // redraw both so the chosen one is highlighted (next tick: not while this button handles its own click)
            this.time.delayedCall(0, () => Object.keys(DIFFICULTIES).forEach(k => this.diffButton(k, this.diffBtns[k].x, this.diffBtns[k].y)));
        }, { size: 18, primary: on, color: on ? C.gold : C.cream });
    }

    showDifficulty ()
    {
        const id = difficulty();
        this.diffDesc.setText(DIFFICULTIES[id].desc).setColor(id === 'hard' ? C.red : C.dim);
    }

    select (i)
    {
        this.selected = i;
        this.cards.forEach((c, j) => {
            c.bg.setTexture(j === i ? 'ui_card_sel' : 'ui_card');
            c.bg.updateUVs();
        });
    }

    say (msg)
    {
        this.hint.setText(msg).setColor(C.red);
        this.time.delayedCall(1800, () => this.hint.active && this.hint.setText('通過一章就能解鎖下一章').setColor(C.dim));
    }

    startChapter ()
    {
        const i = this.selected;
        // chapter 1 always starts fresh; later chapters from their saved start
        // (in dev mode an unreached chapter has no save: start it fresh)
        if (i === 0 || !loadChapter(i))
        {
            state.current = newState(i);
            this.scene.start('Game', { fromSave: false });
            return;
        }
        this.scene.start('Game', { fromSave: true });
    }
}
