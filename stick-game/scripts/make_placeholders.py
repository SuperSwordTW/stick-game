"""Generates every placeholder JPG listed in src/game/assets.js.

Run with `npm run placeholders` (exports scripts/art-spec.json first).
Sprites are drawn on pure magenta (#FF00FF), which the game keys out to
transparency at load time. Replace any file with final art of the same size
(see ART_GUIDE.md); existing files are overwritten only with --force.
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'assets')
MAGENTA = (255, 0, 255)
FORCE = '--force' in sys.argv


def font(size):
    for name in ('arialbd.ttf', 'arial.ttf', 'DejaVuSans-Bold.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def hexc(s):
    s = s.lstrip('#')
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c)


def text_c(d, xy, txt, size, fill=(255, 255, 255)):
    if not txt:
        return
    f = font(size)
    box = d.textbbox((0, 0), txt, font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text((xy[0] - w / 2, xy[1] - h / 2), txt, font=f, fill=fill, stroke_width=max(1, size // 10), stroke_fill=(0, 0, 0))


def capsule(d, a, b, r, fill):
    d.line([tuple(a), tuple(b)], fill=fill, width=max(1, int(r * 2)))
    for p in (a, b):
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=fill)


def draw_prims(d, prims, tf, scale, fill, outline):
    for p in prims:
        if p['k'] == 'cap':
            capsule(d, tf(p['a']), tf(p['b']), p['r'] * scale + 1.5, outline)
    for p in prims:
        if p['k'] == 'cap':
            capsule(d, tf(p['a']), tf(p['b']), p['r'] * scale, fill)
        elif p['k'] == 'disc':
            c = tf(p['c'])
            r = p['r'] * scale
            d.ellipse([c[0] - r - 1.5, c[1] - r - 1.5, c[0] + r + 1.5, c[1] + r + 1.5], fill=outline)
            d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=fill)
        else:
            pts = [tuple(tf(q)) for q in p['pts']]
            d.polygon(pts, fill=fill, outline=outline)


# ---------------------------------------------------------------- bodies ----
def draw_body(d, kind, anim, f, n, w, h, col):
    cx, cy = w / 2, h / 2 + 4
    dark = shade(col, 0.55)
    dead = anim == 'death'
    t = f / max(1, n - 1)
    if dead:
        col = shade(col, 1 - 0.4 * t)
    if kind == 'bug':
        bw, bh = w * 0.34, h * 0.2
        flip = -1 if dead else 1
        for i in range(3):
            lx = cx - bw * 0.6 + i * bw * 0.6
            off = (4 if (i + f) % 2 else -4) if not dead else (6 if (i + f) % 2 else -2)
            d.line([(lx, cy), (lx + off, cy + flip * (bh + 6))], fill=dark, width=2)
            d.line([(lx, cy), (lx - off, cy - flip * (bh + 6))], fill=dark, width=2)
        d.ellipse([cx - bw, cy - bh, cx + bw * 0.4, cy + bh], fill=col, outline=dark)
        d.ellipse([cx + bw * 0.3, cy - bh * 0.8, cx + bw * 1.0, cy + bh * 0.8], fill=shade(col, 0.85), outline=dark)
        hx = cx + bw * 1.0
        if anim == 'attack':
            o = 2 + 5 * (f % 2 if f < n - 1 else 0)
            d.line([(hx - 2, cy - 2), (hx + 7, cy - o)], fill=dark, width=3)
            d.line([(hx - 2, cy + 2), (hx + 7, cy + o)], fill=dark, width=3)
        else:
            d.line([(hx - 2, cy - 2), (hx + 5, cy - 3)], fill=dark, width=2)
            d.line([(hx - 2, cy + 2), (hx + 5, cy + 3)], fill=dark, width=2)
        if not dead:
            d.ellipse([hx - 7, cy - 5, hx - 3, cy - 1], fill=(0, 0, 0))
    elif kind == 'bird':
        y = cy + (t * 10 if dead else (-2 if f % 2 else 2))
        d.ellipse([cx - 13, y - 8, cx + 9, y + 9], fill=col, outline=dark)
        lean = (-4 if anim == 'attack' and f % 2 == 0 else 4) if anim == 'attack' else 0
        d.ellipse([cx + 3 + lean, y - 15, cx + 17 + lean, y - 1], fill=(30, 30, 30))
        d.polygon([(cx + 16 + lean, y - 9), (cx + 24 + lean, y - 7), (cx + 16 + lean, y - 5)], fill=(240, 200, 60))
        wy = -14 if f % 2 == 0 else 6
        if dead:
            wy = 8
            for i in range(f + 1):
                d.ellipse([cx - 18 + i * 9, y - 18 + i * 3, cx - 14 + i * 9, y - 14 + i * 3], fill=(255, 255, 255))
        d.polygon([(cx - 8, y - 2), (cx + 4, y - 2), (cx - 4, y + wy)], fill=dark)
    elif kind == 'beast':
        sw = (f % 3 - 1) * 5
        d.ellipse([cx - 27, cy - 2 + sw, cx - 11, cy + 8 + sw], fill=shade(col, 0.6))
        d.ellipse([cx - 16, cy - 11, cx + 12, cy + 12], fill=col, outline=dark)
        d.ellipse([cx + 6, cy - 12, cx + 22, cy + 3], fill=shade(col, 1.1), outline=dark)
        if anim == 'attack':
            d.rectangle([cx + 17, cy - 3, cx + 21, cy + 3 + (f % 2) * 3], fill=(255, 255, 255))
        if dead:
            for i in range(3):
                a = f * 0.9 + i * 2.1
                sx, sy = cx + 12 + math.cos(a) * 9, cy - 18 + math.sin(a) * 3
                d.regular_polygon((sx, sy, 3), 5, fill=(255, 240, 80))
        else:
            d.ellipse([cx + 14, cy - 8, cx + 17, cy - 5], fill=(0, 0, 0))
    elif kind == 'lizard':
        wig = (f % 2) * 2 - 1
        pts = [(cx - 30, cy + wig * 3), (cx - 15, cy - wig * 3), (cx, cy + wig * 2), (cx + 14, cy)]
        d.line(pts, fill=shade(col, 0.7), width=6)
        belly = col
        if anim == 'charge':
            belly = (255, max(40, 200 - f * 50), 40)
        d.ellipse([cx - 16, cy - 8 - (f if anim == 'charge' else 0), cx + 14, cy + 8 + (f if anim == 'charge' else 0)], fill=belly, outline=dark)
        mo = 4 if anim == 'attack' else 0
        d.polygon([(cx + 10, cy - 6), (cx + 28 + mo, cy - 3 - mo), (cx + 28 + mo, cy + 3 + mo), (cx + 10, cy + 6)], fill=col, outline=dark)
        if dead:
            for i in range(f + 1):
                d.ellipse([cx - 6 + i * 4, cy - 18 - i * 3, cx + 2 + i * 4, cy - 10 - i * 3], fill=(150, 150, 150))
        else:
            d.ellipse([cx + 18, cy - 5, cx + 21, cy - 2], fill=(0, 0, 0))
    elif kind == 'queen':
        pulse = (f % 2) * 4
        if dead:
            pulse = -int(t * 14)
        d.ellipse([cx - 60, cy - 26 - pulse, cx - 4, cy + 26 + pulse], fill=col, outline=dark, width=2)
        d.ellipse([cx - 8, cy - 14, cx + 22, cy + 14], fill=shade(col, 0.8), outline=dark)
        d.ellipse([cx + 18, cy - 16, cx + 46, cy + 12], fill=shade(col, 0.9), outline=dark)
        d.polygon([(cx + 20, cy - 30), (cx + 2, cy - 44), (cx + 30, cy - 34)], fill=(220, 220, 255))
        for i in range(3):
            lx = cx - 2 + i * 10
            d.line([(lx, cy + 10), (lx + (4 if (i + f) % 2 else -4), cy + 34)], fill=dark, width=3)
        if anim == 'attack':
            for i in range(min(f, 3)):
                d.ellipse([cx - 70 - i * 10, cy + 8, cx - 60 - i * 10, cy + 20], fill=(244, 236, 208), outline=(120, 100, 60))
        if not dead:
            d.ellipse([cx + 34, cy - 8, cx + 40, cy - 2], fill=(255, 220, 0))
    elif kind == 'egg':
        crack = f
        if crack < 3:
            d.ellipse([cx - 9, cy - 13, cx + 9, cy + 13], fill=(244, 236, 208), outline=(120, 100, 60))
            for i in range(crack):
                d.line([(cx - 6 + i * 4, cy - 4), (cx - 3 + i * 4, cy + 2)], fill=(80, 60, 30), width=2)
        else:
            d.ellipse([cx - 16, cy - 8, cx + 8, cy + 8], fill=col)
            d.ellipse([cx + 4, cy - 6, cx + 16, cy + 6], fill=shade(col, 1.2))
            d.arc([cx - 14, cy + 2, cx + 6, cy + 18], 180, 360, fill=(244, 236, 208), width=3)
    else:
        d.ellipse([cx - w * 0.3, cy - h * 0.3, cx + w * 0.3, cy + h * 0.3], fill=col)


def draw_zhizhi(d, anim, f, w, h, col):
    dark = shade(col, 0.5)
    cx = w / 2
    bob = (f % 2) * 2 if anim == 'idle' else 0
    top = 10 + bob
    d.ellipse([cx - 9, top, cx + 9, top + 18], fill=col, outline=dark, width=2)
    d.ellipse([cx - 4, top + 6, cx - 1, top + 9], fill=(0, 0, 0))
    d.ellipse([cx + 3, top + 6, cx + 6, top + 9], fill=(0, 0, 0))
    d.line([(cx, top + 18), (cx, top + 38)], fill=dark, width=5)
    sw = 0
    if anim == 'walk':
        sw = [-7, 0, 7, 0][f % 4]
    if anim == 'hurt':
        d.line([(cx, top + 22), (cx - 12, top + 14)], fill=dark, width=3)
        d.line([(cx, top + 22), (cx + 12, top + 14)], fill=dark, width=3)
    else:
        d.line([(cx, top + 22), (cx - 10 - sw / 2, top + 32)], fill=dark, width=3)
        d.line([(cx, top + 22), (cx + 10 + sw / 2, top + 32)], fill=dark, width=3)
    d.line([(cx, top + 38), (cx - 6 + sw, top + 52)], fill=dark, width=4)
    d.line([(cx, top + 38), (cx + 6 - sw, top + 52)], fill=dark, width=4)
    for y in (top + 22, top + 38):
        d.ellipse([cx - 2, y - 2, cx + 2, y + 2], fill=(90, 60, 30))


def draw_fx(d, anim, f, n, w, h, col):
    cx, cy = w / 2, h / 2
    if anim == 'flame':
        for i in range(6):
            a = i * 1.1 + f * 0.7
            r = min(w, h) * (0.18 + 0.06 * ((i + f) % 3))
            x = cx + math.cos(a) * w * 0.18
            y = cy + math.sin(a) * h * 0.15
            d.ellipse([x - r, y - r * 1.3, x + r, y + r], fill=shade(col, 0.8 + 0.1 * ((i + f) % 3)))
        d.ellipse([cx - w * 0.12, cy - h * 0.12, cx + w * 0.12, cy + h * 0.12], fill=(255, 230, 120))
    elif anim == 'smoke':
        r = 8 + f * 6
        for i in range(4):
            a = i * 1.57 + f * 0.3
            d.ellipse([cx + math.cos(a) * f * 4 - r / 2, cy + math.sin(a) * f * 4 - r / 2, cx + math.cos(a) * f * 4 + r / 2, cy + math.sin(a) * f * 4 + r / 2],
                      fill=shade(col, 1.2 - f * 0.12))
    elif anim == 'chips':
        for i in range(5):
            a = i * 1.25
            dist = 4 + f * 5
            x, y = cx + math.cos(a) * dist, cy + math.sin(a) * dist
            d.polygon([(x - 3, y - 1), (x + 3, y - 2), (x + 2, y + 2)], fill=col)


def make_sprite(a, spec):
    w, h = a['w'], a['h']
    n = a.get('frames', 1)
    col = hexc(a.get('color', '#888888'))
    bg = MAGENTA if a.get('key', True) else col
    im = Image.new('RGB', (w * n, h), bg)
    d = ImageDraw.Draw(im)
    gen = a.get('gen')
    k = a['k']

    for f in range(n):
        ox = f * w
        sub = Image.new('RGB', (w, h), bg)
        sd = ImageDraw.Draw(sub)
        if not a.get('key', True):
            # backgrounds / tiles
            if k.startswith('tile_'):
                for i in range(18):
                    x, y = (i * 37) % w, (i * 23 + i * i) % h
                    sd.line([(x, y), (x + 2, y - 5)], fill=shade(col, 1.25), width=1)
                sd.rectangle([0, 0, w - 1, h - 1], outline=shade(col, 0.9))
            else:
                for y in range(0, h, 4):
                    sd.line([(0, y), (w, y)], fill=shade(col, 1 + 0.25 * y / h))
                text_c(sd, (w / 2, h / 2 - 20), a['label'], 64)
                text_c(sd, (w / 2, h / 2 + 40), 'placeholder ' + a['file'], 20, (220, 220, 220))
        elif gen == 'weapon':
            # silhouette of blueprint variant 0, rasterised by export-art-spec.mjs
            rows = spec['weapons'][a['id']]
            oy, ox2 = (h - len(rows)) // 2, (w - len(rows[0])) // 2
            for y, row in enumerate(rows):
                for x, v in enumerate(row):
                    if v == '1':
                        sub.putpixel((ox2 + x, oy + y), (176, 128, 72))
        elif gen == 'gem':
            sd.polygon([(w / 2, 3), (w - 4, h / 2 - 3), (w / 2, h - 3), (4, h / 2 - 3)], fill=col, outline=(255, 255, 255))
            sd.polygon([(w / 2, 6), (w / 2 + 6, h / 2 - 3), (w / 2, h / 2)], fill=shade(col, 1.4))
        elif gen == 'pebbles':
            for x, y in ((10, 18), (20, 14), (16, 24)):
                sd.ellipse([x - 6, y - 5, x + 6, y + 5], fill=col, outline=(60, 60, 60))
        elif gen == 'arrows':
            for i in range(3):
                sd.line([(5, 26 - i * 6), (27, 10 - i * 6 + 6)], fill=col, width=2)
                sd.polygon([(27, 10 - i * 6 + 6), (22, 9 - i * 6 + 6), (24, 14 - i * 6 + 6)], fill=(180, 180, 180))
        elif gen == 'book':
            sd.rectangle([6, 4, w - 6, h - 4], fill=col, outline=(20, 10, 40), width=2)
            text_c(sd, (w / 2, h / 2), a['label'], 12)
        elif k.startswith('zhizhi'):
            draw_zhizhi(sd, a.get('anim'), f, w, h, col)
        elif a.get('body'):
            draw_body(sd, a['body'], a.get('anim'), f, n, w, h, col)
        elif a.get('anim') in ('flame', 'smoke', 'chips'):
            draw_fx(sd, a['anim'], f, n, w, h, col)
        elif k.startswith('tree_'):
            trunk = hexc(a['trunk'])
            sd.rectangle([w / 2 - 9, h * 0.5, w / 2 + 9, h - 6], fill=trunk, outline=(40, 25, 10))
            if k == 'tree_pine':
                for i in range(3):
                    y = 10 + i * 30
                    sd.polygon([(w / 2, y), (w / 2 + 30 + i * 12, y + 50), (w / 2 - 30 - i * 12, y + 50)], fill=shade(col, 1 - i * 0.1), outline=(10, 30, 10))
            elif k == 'tree_willow':
                sd.ellipse([10, 8, w - 10, h * 0.6], fill=col, outline=(30, 60, 20))
                for i in range(9):
                    x = 18 + i * 11
                    sd.line([(x, h * 0.35), (x + 3, h * 0.75)], fill=shade(col, 0.8), width=3)
            else:
                sd.ellipse([8, 6, w - 8, h * 0.62], fill=col, outline=(20, 40, 15), width=2)
                sd.ellipse([24, 20, w - 30, h * 0.4], fill=shade(col, 1.15))
            text_c(sd, (w / 2, h - 16), a['label'], 14)
        elif k == 'house':
            sd.rectangle([20, 70, w - 20, h - 8], fill=col, outline=(40, 25, 10), width=3)
            sd.polygon([(8, 74), (w / 2, 8), (w - 8, 74)], fill=(120, 50, 40), outline=(40, 15, 10))
            sd.rectangle([w / 2 - 18, h - 60, w / 2 + 18, h - 8], fill=(60, 35, 20))
            sd.rectangle([40, 92, 76, 124], fill=(255, 220, 120), outline=(40, 25, 10), width=3)
            text_c(sd, (w / 2, 50), a['label'], 18)
        elif k == 'campfire':
            for i in range(4):
                sd.line([(10 + i * 12, h - 8), (54 - i * 12, h - 16)], fill=(90, 55, 25), width=5)
            draw_fx(sd, 'flame', f, n, w, h - 14, col)
        elif k == 'bench':
            sd.rectangle([4, 12, w - 4, 30], fill=col, outline=(50, 30, 10), width=2)
            sd.rectangle([10, 30, 18, h - 4], fill=shade(col, 0.7))
            sd.rectangle([w - 18, 30, w - 10, h - 4], fill=shade(col, 0.7))
            sd.line([(30, 8), (60, 14)], fill=(150, 150, 160), width=4)
            text_c(sd, (w / 2, h - 18), a['label'], 12)
        elif k == 'pedestal':
            sd.polygon([(10, h - 6), (w - 10, h - 6), (w - 18, 22), (18, 22)], fill=col, outline=(40, 30, 20), width=2)
            sd.ellipse([12, 12, w - 12, 32], fill=shade(col, 1.2), outline=(40, 30, 20), width=2)
            text_c(sd, (w / 2, h - 18), 'PED', 11)
        elif k == 'barricade':
            sd.line([(6, h / 2), (w - 6, h / 2)], fill=col, width=8)
            for i in range(4):
                x = 18 + i * 30
                sd.line([(x - 14, 4), (x + 14, h - 4)], fill=shade(col, 1.2), width=4)
                sd.line([(x - 14, h - 4), (x + 14, 4)], fill=shade(col, 1.2), width=4)
        elif k == 'eyes':
            sd.ellipse([3, 4, 13, 12], fill=col)
            sd.ellipse([19, 4, 29, 12], fill=col)
            sd.ellipse([7, 6, 10, 10], fill=(0, 0, 0))
            sd.ellipse([23, 6, 26, 10], fill=(0, 0, 0))
        elif k == 'ant_egg':
            sd.ellipse([3, 2, w - 3, h - 2], fill=col, outline=(120, 100, 60))
        elif k == 'pebble' or k == 'proj_pebble':
            sd.ellipse([1, 2, w - 2, h - 2], fill=col, outline=(60, 60, 60))
        elif k == 'proj_arrow':
            sd.line([(2, h / 2), (w - 6, h / 2)], fill=col, width=2)
            sd.polygon([(w - 1, h / 2), (w - 8, 0), (w - 8, h - 1)], fill=(200, 200, 200))
            sd.line([(2, 1), (6, h / 2)], fill=(240, 240, 240), width=2)
            sd.line([(2, h - 2), (6, h / 2)], fill=(240, 240, 240), width=2)
        elif k == 'proj_bullet':
            sd.ellipse([0, 0, w - 1, h - 1], fill=col)
        elif k == 'proj_orb':
            sd.ellipse([1, 1, w - 2, h - 2], fill=(255, 255, 255))
            sd.ellipse([5, 5, w - 6, h - 6], fill=(230, 230, 230))
        else:
            sd.rectangle([2, 2, w - 3, h - 3], fill=col)
            text_c(sd, (w / 2, h / 2), a.get('label', ''), 12)
        if n > 1 and a.get('key', True):
            sd.text((2, 1), str(f + 1), fill=(255, 255, 255), font=font(9))
        im.paste(sub, (ox, 0))
    return im


def main():
    spec = json.load(open(os.path.join(HERE, 'art-spec.json'), encoding='utf-8'))
    made = skipped = 0
    for a in spec['assets']:
        path = os.path.join(OUT, a['file'])
        # hand-drawn art (branches, trees, ...) is never generated or overwritten
        if a.get('art') or not a['file'].lower().endswith(('.jpg', '.jpeg')):
            skipped += 1
            continue
        if os.path.exists(path) and not FORCE:
            skipped += 1
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        make_sprite(a, spec).save(path, 'JPEG', quality=95, subsampling=0)
        made += 1
    print(f'placeholders: {made} written, {skipped} kept (use --force to overwrite)')


if __name__ == '__main__':
    main()
