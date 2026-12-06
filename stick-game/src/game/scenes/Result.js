// End-of-night screens: chapter cleared (dawn), all chapters cleared, and
// defeat (the camp fell), and the end of an infinity run.
// data.kind: 'win' | 'end' | 'fail_camp' | 'infinity' (+ data.waves, data.best)
import { Scene } from 'phaser';
import { load, clearSave } from '../state.js';
import { C, style, panel, button } from '../ui/widgets.js';
import { startInfinity } from '../infinity.js';

const KINDS = {
    win:       { bg: 'bg_win', title: '天亮了', color: C.gold, sub: '你守住了老木匠的家' },
    end:       { bg: 'bg_win', title: '天亮了', color: C.gold, sub: '森林終於安靜下來。\n小木偶不再害怕了。', note: '無限模式已解鎖！' },
    infinity:  { bg: 'bg_fail_camp', title: '無限模式結束', color: C.gold, sub: '' },
    fail_camp: { bg: 'bg_fail_camp', title: '營地失守了', color: C.red, sub: '怪物攻破了老木匠的家' }
};

export class Result extends Scene
{
    constructor ()
    {
        super('Result');
    }

    create (data)
    {
        const { width: W, height: H } = this.scale;
        const k = KINDS[data?.kind] || KINDS.fail_camp;
        this.add.image(W / 2, H / 2, k.bg);
        let sub = k.sub;
        if (data?.kind === 'infinity')
        {
            const best = data.best || 0;
            sub = `你撐過了 ${data.waves} 波` + (data.newRecord ? '\n新紀錄！' : `\n最佳紀錄：${best} 波`);
        }

        // Stack title / text / note / buttons and size the panel to fit, so a
        // longer text never runs into the title or the buttons.
        const PAD = 40, GAP = 16, BTN = 58, BTN_GAP = 20;
        const title = this.add.text(W / 2, 0, k.title, style(36, k.color, { strokeThickness: 7 })).setOrigin(0.5, 0);
        const subTxt = this.add.text(W / 2, 0, sub, style(17, C.text, { align: 'center', lineSpacing: 6 })).setOrigin(0.5, 0);
        const note = k.note ? this.add.text(W / 2, 0, k.note, style(19, C.gold)).setOrigin(0.5, 0) : null;
        const textH = title.height + GAP + subTxt.height + (note ? GAP + note.height : 0);
        const panelH = PAD + textH + GAP + 10 + BTN * 2 + BTN_GAP + PAD;
        const top = Math.round((H - panelH) / 2);
        panel(this, W / 2 - 180, top, 360, panelH, 'ui_panel_pause');
        [title, subTxt, note].forEach(t => t?.setDepth(1));
        let y = top + PAD;
        title.setY(y); y += title.height + GAP;
        subTxt.setY(y); y += subTxt.height;
        if (note) { y += GAP; note.setY(y); y += note.height; }
        const by1 = y + GAP + 10 + BTN / 2, by2 = by1 + BTN + BTN_GAP;

        // continuing (next chapter / retry) resumes the run saved at the chapter's start
        const resume = () => { if (load()) this.scene.start('Game', { fromSave: true }); else this.scene.start('ChapterSelect'); };
        const menu = () => this.scene.start('MainMenu');
        if (data?.kind === 'win') button(this, W / 2, by1, 196, 58, '繼續下一章', resume, { size: 22, primary: true });
        else if (data?.kind === 'end')
        {
            clearSave();
            button(this, W / 2, by1, 196, 58, '選擇章節', () => this.scene.start('ChapterSelect'), { size: 22, primary: true });
        }
        else if (data?.kind === 'infinity') button(this, W / 2, by1, 196, 58, '再挑戰一次', () => startInfinity(this), { size: 22, primary: true });
        else button(this, W / 2, by1, 196, 58, '重新挑戰', resume, { size: 22, primary: true });
        button(this, W / 2, by2, 196, 58, '回主選單', menu, { size: 22 });
    }
}
