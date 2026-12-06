import { Scene } from 'phaser';
import { button, titlePlank } from '../ui/widgets.js';
import { openHelp } from '../ui/overlays.js';

export const GAME_TITLE = '獨樹一枝';

export class MainMenu extends Scene
{
    constructor ()
    {
        super('MainMenu');
    }

    create ()
    {
        const { width: W, height: H } = this.scale;
        this.add.image(W / 2, H / 2, 'bg_menu');
        titlePlank(this, W / 2, 100, 476, 124, GAME_TITLE, 36);

        button(this, W / 2, 240, 186, 58, '開始遊戲', () => this.scene.start('ChapterSelect'), { size: 22, primary: true });
        button(this, W / 2, 320, 186, 58, '操作說明', () => {
            if (!this.help) this.help = openHelp(this, { onClose: () => { this.help = null; } });
        }, { size: 22 });

        this.input.keyboard.on('keydown-ESC', () => this.help?.close());
    }
}
