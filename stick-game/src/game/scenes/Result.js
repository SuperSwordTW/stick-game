// End-of-night screens: chapter cleared (dawn), all chapters cleared, and
// defeat (the camp fell). data.kind: 'win' | 'end' | 'fail_camp'
import { Scene } from 'phaser';
import { load, clearSave } from '../state.js';
import { C, style, panel, button } from '../ui/widgets.js';

const KINDS = {
    win:       { bg: 'bg_win', title: '天亮了', color: C.gold, sub: '你守住了老木匠的家' },
    end:       { bg: 'bg_win', title: '天亮了', color: C.gold, sub: '森林終於安靜下來。\n小木偶不再害怕了。' },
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
        panel(this, W / 2 - 180, 105, 360, 330, 'ui_panel_pause');
        this.add.text(W / 2, 168, k.title, style(36, k.color, { strokeThickness: 7 })).setOrigin(0.5);
        this.add.text(W / 2, 222, k.sub, style(17, C.text, { align: 'center', lineSpacing: 6 })).setOrigin(0.5);

        // continuing (next chapter / retry) resumes the run saved at the chapter's start
        const resume = () => { if (load()) this.scene.start('Game', { fromSave: true }); else this.scene.start('ChapterSelect'); };
        const menu = () => this.scene.start('MainMenu');
        if (data?.kind === 'win') button(this, W / 2, 296, 196, 58, '繼續下一章', resume, { size: 22, primary: true });
        else if (data?.kind === 'end')
        {
            clearSave();
            button(this, W / 2, 296, 196, 58, '選擇章節', () => this.scene.start('ChapterSelect'), { size: 22, primary: true });
        }
        else button(this, W / 2, 296, 196, 58, '重新挑戰', resume, { size: 22, primary: true });
        button(this, W / 2, 374, 196, 58, '回主選單', menu, { size: 22 });
    }
}
