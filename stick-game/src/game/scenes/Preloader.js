import { Scene, Textures } from 'phaser';
import { ASSETS, ANIMS } from '../assets.js';
import { initRecognizer } from '../ai/recognizer.js';
import { style, C } from '../ui/widgets.js';

// Pixels close to pure magenta become transparent (JPG has no alpha channel).
// Soft edge so JPG compression fringes fade out instead of leaving pink halos.
function chromaKey (img)
{
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4)
    {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const m = Math.min(r, b) - g;   // "magenta-ness"
        if (m > 150) d[i + 3] = 0;
        else if (m > 60)
        {
            const k = (m - 60) / 90;
            d[i + 3] = Math.round(255 * (1 - k));
            // de-pink the fringe
            d[i] = Math.round(r - (r - g) * k);
            d[i + 2] = Math.round(b - (b - g) * k);
        }
    }
    ctx.putImageData(data, 0, 0);
    return c;
}

export class Preloader extends Scene
{
    constructor ()
    {
        super('Preloader');
    }

    init ()
    {
        const { width: W, height: H } = this.scale;
        this.add.text(W / 2, H / 2 - 44, '小木偶醒來中…', style(26, C.cream)).setOrigin(0.5);
        this.add.rectangle(W / 2, H / 2, 408, 28, 0x2a1724).setStrokeStyle(3, 0x6b4530);
        const bar = this.add.rectangle(W / 2 - 200, H / 2, 4, 20, 0xe0a040).setOrigin(0, 0.5);
        this.load.on('progress', (p) => { bar.width = 4 + 396 * p; });
    }

    preload ()
    {
        for (const a of ASSETS)
        {
            const url = encodeURI('assets/' + a.file);   // branch files have Chinese names
            if (a.type === 'sheet') this.load.spritesheet(a.k, url, { frameWidth: a.w, frameHeight: a.h });
            else this.load.image(a.k, url);
        }
        this.load.json('weapon_cnn', 'models/weapon-cnn.json');
    }

    create ()
    {
        for (const a of ASSETS)
        {
            if (!a.key || !/\.jpe?g$/i.test(a.file) || !this.textures.exists(a.k)) continue;
            const src = this.textures.get(a.k).getSourceImage();
            if (!src || !src.width) continue;
            const canvas = chromaKey(src);
            this.textures.remove(a.k);
            if (a.type === 'sheet') this.textures.addSpriteSheet(a.k, canvas, { frameWidth: a.w, frameHeight: a.h });
            else this.textures.addCanvas(a.k, canvas);
        }

        // the UI kit is pixel art: keep its edges sharp
        for (const a of ASSETS) if (a.ui && this.textures.exists(a.k)) this.textures.get(a.k).setFilter(Textures.FilterMode.NEAREST);

        for (const [key, def] of Object.entries(ANIMS))
        {
            if (!this.textures.exists(def.tex)) continue;
            this.anims.create({
                key,
                frames: this.anims.generateFrameNumbers(def.tex, def.start !== undefined ? { start: def.start, end: def.end } : undefined),
                frameRate: def.fps,
                repeat: def.repeat
            });
        }

        initRecognizer(this.cache.json.get('weapon_cnn'));
        this.scene.start('MainMenu');
    }
}
