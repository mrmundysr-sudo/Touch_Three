#!/usr/bin/env python3
"""Builds the shipped theme art + audio for Touch Three.

Everything the game shows or plays lives in www/theme (see ART_GUIDE.md).
This script is how the *bundled default* theme was produced:
  * re-uses the Touch One artwork (backgrounds + characters),
  * generates the Touch Three icon / card back / UI bits,
  * synthesizes all new sound effects and the music loop.

You never need to run it to change art - just drop a replacement file into
www/theme/img (same file name) or edit www/theme/theme.json.

usage: python3 tools/make_assets.py [--src PATH_TO_TOUCH_ONE_drawable-nodpi] [--raw PATH_TO_TOUCH_ONE_res_raw]
"""
import argparse, colorsys, math, os, shutil, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THEME = os.path.join(ROOT, "www", "theme")
IMG = os.path.join(THEME, "img")
SND = os.path.join(THEME, "audio")
FONTS = os.path.join(THEME, "fonts")

RING = [(46, 170, 70), (132, 62, 196), (232, 48, 150), (242, 122, 28)]  # green purple pink orange


def ensure(*ds):
    for d in ds:
        os.makedirs(d, exist_ok=True)


# --------------------------------------------------------------------------- art
def trim(im):
    bbox = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    return im.crop(bbox) if bbox else im


def hue_shift_region(im, y0_frac, lo, hi, shift_deg, sat_min=0.25):
    """Shift hue of pixels whose hue is in [lo,hi] degrees below y0_frac of height."""
    a = np.asarray(im.convert("RGBA")).astype(np.float32) / 255.0
    h, w, _ = a.shape
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    mx = a[..., :3].max(-1)
    mn = a[..., :3].min(-1)
    d = mx - mn + 1e-9
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    sat = d / (mx + 1e-9)
    ys = (np.arange(h)[:, None] / h) * np.ones((1, w))
    m = (hue >= lo) & (hue <= hi) & (sat > sat_min) & (ys > y0_frac)
    nh = (hue + shift_deg) % 360 / 60.0
    c = mx * sat
    x = c * (1 - np.abs(nh % 2 - 1))
    mm = mx - c
    z = np.zeros_like(c)
    conds = [nh < 1, nh < 2, nh < 3, nh < 4, nh < 5, nh >= 5]
    R = np.select(conds, [c, x, z, z, x, c])
    G = np.select(conds, [x, c, c, x, z, z])
    B = np.select(conds, [z, z, x, c, c, x])
    out = a.copy()
    for k, ch in enumerate((R, G, B)):
        out[..., k] = np.where(m, ch + mm, a[..., k])
    return Image.fromarray((out * 255).astype(np.uint8), "RGBA")


def build_art(src):
    ensure(IMG)
    ld = lambda n: Image.open(os.path.join(src, n))
    # backgrounds ---------------------------------------------------------
    t3 = ld("bg_table_3.png").convert("RGB")
    t3.resize((1080, 1920), Image.LANCZOS).save(os.path.join(IMG, "title_bg.jpg"), quality=84, optimize=True)
    ld("bg_win.png").convert("RGB").save(os.path.join(IMG, "win_bg.jpg"), quality=84, optimize=True)
    ld("bg_loss.png").convert("RGB").save(os.path.join(IMG, "loss_bg.jpg"), quality=84, optimize=True)

    # character-free play table: blurred garden bokeh + sharp wood, darkened for UI contrast
    W, H = t3.size
    small = t3.resize((W // 6, H // 6), Image.LANCZOS).filter(ImageFilter.GaussianBlur(9))
    blur = small.resize((W, H), Image.BICUBIC)
    mask = Image.linear_gradient("L").resize((W, H))  # 0 top -> 255 bottom
    arr = np.asarray(mask).astype(np.float32) / 255.0
    cut = 0.585  # wood starts ~ here
    ramp = np.clip((arr - (cut - 0.03)) / 0.07, 0, 1)
    m = Image.fromarray((ramp * 255).astype(np.uint8))
    comp = Image.composite(t3, blur, m)
    dark = Image.new("RGB", (W, H), (20, 8, 14))
    shade = np.asarray(Image.linear_gradient("L").resize((W, H)).transpose(Image.FLIP_TOP_BOTTOM)).astype(np.float32) / 255.0
    a_top = (0.30 + 0.30 * shade)  # darker at top
    a_img = Image.fromarray((np.clip(a_top, 0, 0.62) * 255).astype(np.uint8))
    comp = Image.composite(dark, comp, a_img)
    # soft table-felt oval so cards read clearly on the wood
    comp.resize((1080, 1920), Image.LANCZOS).save(os.path.join(IMG, "table_bg.jpg"), quality=82, optimize=True)

    # avatars -------------------------------------------------------------
    boy = trim(ld("char_boy.png").convert("RGBA"))
    girl = trim(ld("char_girl.png").convert("RGBA"))
    dog = trim(ld("char_dog.png").convert("RGBA"))
    boy2 = hue_shift_region(boy, 0.34, 190, 265, 150)   # blue hoodie -> red
    girl2 = hue_shift_region(girl, 0.64, 235, 330, 255)  # purple shorts -> teal
    for i, im in enumerate([boy, girl, dog, boy2, girl2], 1):
        im = im.copy()
        im.thumbnail((420, 560), Image.LANCZOS)
        im.save(os.path.join(IMG, f"avatar_{i}.png"), optimize=True)
    # speech bubble
    bub = trim(ld("bubble_count.png").convert("RGBA"))
    bub.thumbnail((420, 300), Image.LANCZOS)
    bub.save(os.path.join(IMG, "bubble.png"), optimize=True)

    # generated pieces --------------------------------------------------------
    make_icon()
    make_card_back()
    make_logo()
    make_confetti_sprite()


def font(sz, name="Inter-Black.otf"):
    for p in ("/usr/share/fonts/opentype/inter/" + name, "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, sz)
    return ImageFont.load_default()


def ring_image(size, inner_ratio=0.62, outer_ratio=0.86, glyph="3", gl=0.52):
    """Four-colour ring + dark disc + glyph, supersampled."""
    S = size * 3
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S / 2
    ro, ri = S * outer_ratio / 2, S * inner_ratio / 2
    # quadrant pie slices (TL green, TR purple, BR pink, BL orange)
    starts = [180, 270, 0, 90]
    for col, s in zip(RING, starts):
        d.pieslice([c - ro, c - ro, c + ro, c + ro], s, s + 90, fill=col)
    # white separators
    for ang in (0, 90, 180, 270):
        x = c + ro * math.cos(math.radians(ang))
        y = c + ro * math.sin(math.radians(ang))
        d.line([(c, c), (x, y)], fill=(18, 14, 24), width=int(S * 0.012))
    d.ellipse([c - ri, c - ri, c + ri, c + ri], fill=(16, 12, 22))
    f = font(int(S * gl), "Inter-Black.otf")
    bb = d.textbbox((0, 0), glyph, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    d.text((c - tw / 2 - bb[0], c - th / 2 - bb[1] - S * 0.004), glyph, font=f, fill=(255, 255, 255))
    return im.resize((size, size), Image.LANCZOS)


def make_icon():
    S = 1024
    bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # background: deep dusk gradient, like the garden scene
    g = np.zeros((S, S, 3), np.float32)
    top, bot = np.array([46, 22, 70]), np.array([14, 10, 26])
    for y in range(S):
        t = y / (S - 1)
        g[y, :, :] = top * (1 - t) + bot * t
    base = Image.fromarray(g.astype(np.uint8), "RGB").convert("RGBA")
    # warm glow
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([S * 0.1, S * 0.55, S * 0.9, S * 1.35], fill=(255, 150, 60, 110))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    base.alpha_composite(glow)
    ring = ring_image(int(S * 0.9), 0.60, 0.92)
    base.alpha_composite(ring, (int(S * 0.05), int(S * 0.05)))
    base.convert("RGB").save(os.path.join(IMG, "icon_full.png"), optimize=True)  # square, no alpha (iOS)
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.225), fill=255)
    rounded = base.copy()
    rounded.putalpha(mask)
    rounded.save(os.path.join(IMG, "icon.png"), optimize=True)
    # adaptive foreground (safe zone = middle 66%)
    fg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    fg.alpha_composite(ring_image(int(S * 0.62), 0.60, 0.94), (int(S * 0.19), int(S * 0.19)))
    fg.save(os.path.join(IMG, "icon_foreground.png"), optimize=True)
    bgonly = Image.fromarray(g.astype(np.uint8), "RGB").convert("RGBA")
    bgonly.alpha_composite(glow)
    bgonly.convert("RGB").save(os.path.join(IMG, "icon_background.png"), optimize=True)


def make_card_back():
    W, H = 360, 540
    S = 3
    im = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, W * S - 1, H * S - 1], radius=34 * S, fill=(244, 238, 226))
    d.rounded_rectangle([14 * S, 14 * S, (W - 14) * S, (H - 14) * S], radius=24 * S, fill=(24, 18, 34))
    # papel-picado style border: rows of small diamonds
    for k in range(3):
        inset = (26 + k * 12) * S
        col = RING[k % 4]
        d.rounded_rectangle([inset, inset, W * S - inset, H * S - inset], radius=(16 - k * 2) * S, outline=col + (255,), width=2 * S)
    r = ring_image(W * S * 7 // 10, 0.60, 0.94, gl=0.50)
    im.alpha_composite(r, ((W * S - r.width) // 2, (H * S - r.height) // 2))
    f = font(30 * S, "Inter-ExtraBold.otf")
    for txt, y in (("TOUCH", 56), ("THREE", 454)):
        bb = d.textbbox((0, 0), txt, font=f)
        d.text(((W * S - (bb[2] - bb[0])) / 2 - bb[0], y * S), txt, font=f, fill=(255, 255, 255, 235))
    im.resize((W, H), Image.LANCZOS).save(os.path.join(IMG, "card_back.png"), optimize=True)


def make_logo():
    """Title logo: chunky gold lettering with a dark outline (transparent PNG)."""
    W, H = 1100, 560
    S = 2
    im = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = font(250 * S, "Inter-Black.otf")
    f2 = font(250 * S, "Inter-Black.otf")

    def line(txt, y, f, fill, outline, sw):
        bb = d.textbbox((0, 0), txt, font=f)
        x = (W * S - (bb[2] - bb[0])) / 2 - bb[0]
        for dx in range(-sw, sw + 1, 2):
            for dy in range(-sw, sw + 1, 2):
                if dx * dx + dy * dy <= sw * sw:
                    d.text((x + dx, y + dy), txt, font=f, fill=outline)
        d.text((x, y), txt, font=f, fill=fill)

    sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    # drop shadow pass
    for txt, y in (("TOUCH", 20 * S), ("THREE", 270 * S)):
        bb = sd.textbbox((0, 0), txt, font=f1)
        x = (W * S - (bb[2] - bb[0])) / 2 - bb[0]
        sd.text((x + 8 * S, y + 16 * S), txt, font=f1, fill=(0, 0, 0, 150))
    sh = sh.filter(ImageFilter.GaussianBlur(10 * S))
    im.alpha_composite(sh)
    line("TOUCH", 20 * S, f1, (255, 214, 64), (74, 28, 20), 12 * S)
    line("THREE", 270 * S, f2, (255, 255, 255), (74, 28, 20), 12 * S)
    # gradient on TOUCH
    arr = np.asarray(im).astype(np.float32)
    ys = np.arange(arr.shape[0])[:, None] / arr.shape[0]
    top = (ys < 0.5)
    grad = 1.0 - 0.22 * np.clip((ys - 0.05) / 0.4, 0, 1)
    gold = (arr[..., 0] > 240) & (arr[..., 1] > 190) & (arr[..., 1] < 235) & (arr[..., 2] < 120)
    for k in range(3):
        arr[..., k] = np.where(gold & top, arr[..., k] * grad[..., 0:1].reshape(-1, 1) if False else arr[..., k] * grad, arr[..., k])
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    im = trim(im).resize((W * 2 // 2, int(H * 2 // 2 * 0.98)), Image.LANCZOS) if False else trim(im)
    pad = Image.new("RGBA", (im.width + 80, im.height + 80), (0, 0, 0, 0))
    pad.alpha_composite(im, (40, 40))
    im = pad
    im.thumbnail((1100, 700), Image.LANCZOS)
    im.save(os.path.join(IMG, "logo.png"), optimize=True)


def make_confetti_sprite():
    # tiny star used for sparkle particles
    S = 96
    im = Image.new("RGBA", (S * 3, S * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S * 1.5
    pts = []
    for i in range(8):
        r = c * (0.95 if i % 2 == 0 else 0.28)
        a = math.radians(i * 45 - 90)
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    d.polygon(pts, fill=(255, 238, 150, 255))
    im.resize((S, S), Image.LANCZOS).save(os.path.join(IMG, "sparkle.png"))


def native_icons():
    """Write Android mipmaps + iOS AppIcon from the generated icon."""
    full = Image.open(os.path.join(IMG, "icon_full.png"))
    rounded = Image.open(os.path.join(IMG, "icon.png"))
    fg = Image.open(os.path.join(IMG, "icon_foreground.png"))
    res = os.path.join(ROOT, "android", "app", "src", "main", "res")
    if os.path.isdir(res):
        for dens, px, fgpx in (("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)):
            d = os.path.join(res, "mipmap-" + dens)
            ensure(d)
            rounded.resize((px, px), Image.LANCZOS).save(os.path.join(d, "ic_launcher.png"))
            circ = Image.new("L", (px * 4, px * 4), 0)
            ImageDraw.Draw(circ).ellipse([0, 0, px * 4 - 1, px * 4 - 1], fill=255)
            circ = circ.resize((px, px), Image.LANCZOS)
            r = full.resize((px, px), Image.LANCZOS).convert("RGBA")
            r.putalpha(circ)
            r.save(os.path.join(d, "ic_launcher_round.png"))
            fg.resize((fgpx, fgpx), Image.LANCZOS).save(os.path.join(d, "ic_launcher_foreground.png"))
        # splash (centered art on dark)
        bgcol = (26, 15, 18)
        for d in os.listdir(res):
            if d.startswith("drawable") and os.path.exists(os.path.join(res, d, "splash.png")):
                p = os.path.join(res, d, "splash.png")
                w, h = Image.open(p).size
                sp = Image.new("RGB", (w, h), bgcol)
                s = int(min(w, h) * 0.34)
                ic = rounded.resize((s, s), Image.LANCZOS)
                sp.paste(ic, ((w - s) // 2, (h - s) // 2), ic)
                sp.save(p)
        vals = os.path.join(res, "values", "ic_launcher_background.xml")
        open(vals, "w").write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#2E1646</color>\n</resources>\n')
    ios = os.path.join(ROOT, "ios", "App", "App", "Assets.xcassets")
    if os.path.isdir(ios):
        full.resize((1024, 1024), Image.LANCZOS).convert("RGB").save(os.path.join(ios, "AppIcon.appiconset", "AppIcon-512@2x.png"))
        for sp in os.listdir(os.path.join(ios, "Splash.imageset")):
            if sp.endswith(".png"):
                p = os.path.join(ios, "Splash.imageset", sp)
                w, h = Image.open(p).size
                im = Image.new("RGB", (w, h), (26, 15, 18))
                s = int(min(w, h) * 0.30)
                ic = rounded.resize((s, s), Image.LANCZOS)
                im.paste(ic, ((w - s) // 2, (h - s) // 2), ic)
                im.save(p)


def copy_fonts():
    ensure(FONTS)
    nm = os.path.join(ROOT, "node_modules")
    pairs = [
        ("@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2", "LilitaOne.woff2"),
        ("@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2", "Nunito.woff2"),
    ]
    for src, dst in pairs:
        p = os.path.join(nm, src)
        if os.path.exists(p):
            shutil.copy(p, os.path.join(FONTS, dst))


# --------------------------------------------------------------------------- audio
SR = 22050


def env_ad(n, a=0.004, d=None, curve=4.0):
    t = np.arange(n) / SR
    d = d if d is not None else n / SR
    e = np.minimum(t / max(a, 1e-4), 1.0) * np.exp(-curve * t / d)
    return e


def marimba(freq, dur, vel=0.6):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-14 * t) + 0.12 * np.sin(2 * np.pi * freq * 9.2 * t) * np.exp(-30 * t)
    return s * env_ad(n, 0.002, dur, 6.5) * vel


def bell(freq, dur, vel=0.5):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.5 * np.sin(2 * np.pi * freq * 2.76 * t) * np.exp(-3 * t) + 0.3 * np.sin(2 * np.pi * freq * 5.4 * t) * np.exp(-6 * t)
    return s * env_ad(n, 0.003, dur, 5.0) * vel


def pluck(freq, dur, vel=0.4):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.5 * np.sin(2 * np.pi * freq * 2 * t) * np.exp(-6 * t)
    return s * env_ad(n, 0.004, dur, 5) * vel


def bass(freq, dur, vel=0.5):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * freq * 2 * t)
    return s * env_ad(n, 0.01, dur, 3.2) * vel


def noise_burst(dur, lo=0.0, hi=1.0, vel=0.5, curve=6):
    n = int(SR * dur)
    x = np.random.RandomState(7).randn(n)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR) / (SR / 2)
    X[(f < lo) | (f > hi)] = 0
    y = np.fft.irfft(X, n)
    y /= np.abs(y).max() + 1e-9
    return y * env_ad(n, 0.003, dur, curve) * vel


def place(buf, snd, at):
    i = int(at * SR)
    end = min(len(buf), i + len(snd))
    if i < len(buf):
        buf[i:end] += snd[: end - i]


def save_wav(path, x):
    x = np.clip(x, -1, 1)
    pk = np.abs(x).max()
    if pk > 0.95:
        x = x / pk * 0.95
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12)


PENT = [0, 2, 4, 7, 9]  # major pentatonic degrees


def note_for_number(n):  # 1..12 -> ascending pentatonic over ~2.4 octaves from C5
    i = n - 1
    return 72 + PENT[i % 5] + 12 * (i // 5)


def build_audio(raw):
    ensure(SND)
    # reveal notes (one per number) ---------------------------------------
    for n in range(1, 13):
        b = np.zeros(int(SR * 0.55))
        place(b, marimba(mtof(note_for_number(n)), 0.5, 0.8), 0)
        save_wav(os.path.join(SND, f"note_{n}.wav"), b)
    # flip / tap ------------------------------------------------------------
    b = np.zeros(int(SR * 0.16))
    place(b, noise_burst(0.07, 0.15, 0.85, 0.6, 20), 0)
    place(b, marimba(mtof(55), 0.12, 0.5), 0.0)
    save_wav(os.path.join(SND, "flip.wav"), b)
    # click / ui -------------------------------------------------------------
    b = np.zeros(int(SR * 0.1))
    place(b, pluck(mtof(84), 0.08, 0.6), 0)
    save_wav(os.path.join(SND, "click.wav"), b)
    b = np.zeros(int(SR * 0.12))
    place(b, pluck(mtof(79), 0.1, 0.5), 0)
    save_wav(os.path.join(SND, "select.wav"), b)
    # match: two rising bells ---------------------------------------------------
    b = np.zeros(int(SR * 0.7))
    place(b, bell(mtof(79), 0.5, 0.5), 0)
    place(b, bell(mtof(86), 0.55, 0.55), 0.1)
    save_wav(os.path.join(SND, "match.wav"), b)
    # mismatch: soft descending ------------------------------------------------
    b = np.zeros(int(SR * 0.6))
    place(b, marimba(mtof(62), 0.35, 0.8), 0)
    place(b, marimba(mtof(57), 0.45, 0.8), 0.14)
    place(b, noise_burst(0.1, 0.0, 0.2, 0.25, 12), 0.0)
    save_wav(os.path.join(SND, "mismatch.wav"), b)
    # trio fanfare ------------------------------------------------------------
    b = np.zeros(int(SR * 1.6))
    for i, m in enumerate([72, 76, 79, 84, 88]):
        place(b, bell(mtof(m), 0.7, 0.45), 0.07 * i)
    for m in (72, 76, 79, 84):
        place(b, bell(mtof(m), 1.0, 0.25), 0.42)
    save_wav(os.path.join(SND, "trio.wav"), b)
    # seven trio: golden shimmer ---------------------------------------------------
    b = np.zeros(int(SR * 2.4))
    for i, m in enumerate([72, 76, 79, 84, 88, 91, 96]):
        place(b, bell(mtof(m), 1.0, 0.4), 0.09 * i)
    for k in range(10):
        place(b, bell(mtof(96 + (k % 3) * 4), 0.5, 0.18), 0.8 + 0.11 * k)
    for m in (60, 64, 67, 72, 76):
        place(b, bell(mtof(m), 1.5, 0.22), 0.7)
    save_wav(os.path.join(SND, "seven.wav"), b)
    # your turn ----------------------------------------------------------------------
    b = np.zeros(int(SR * 0.6))
    place(b, marimba(mtof(76), 0.3, 0.6), 0)
    place(b, marimba(mtof(83), 0.4, 0.6), 0.11)
    save_wav(os.path.join(SND, "turn.wav"), b)
    # swap whoosh -------------------------------------------------------------------
    n = int(SR * 0.45)
    t = np.arange(n) / SR
    x = np.random.RandomState(3).randn(n)
    sweep = np.sin(2 * np.pi * (300 + 1800 * t / 0.45) * t) * 0.25
    b = (x * 0.25 * np.sin(np.pi * t / 0.45) ** 2 + sweep * np.sin(np.pi * t / 0.45))
    save_wav(os.path.join(SND, "swap.wav"), b)
    # victory / defeat ------------------------------------------------------------------
    b = np.zeros(int(SR * 3.0))
    mel = [(72, 0), (76, 0.15), (79, 0.3), (84, 0.45), (79, 0.75), (84, 0.9), (88, 1.05), (91, 1.4), (96, 1.6)]
    for m, t0 in mel:
        place(b, bell(mtof(m), 0.9, 0.42), t0)
    for m in (60, 67, 72, 76, 79):
        place(b, bell(mtof(m), 1.4, 0.2), 1.6)
    save_wav(os.path.join(SND, "victory.wav"), b)
    b = np.zeros(int(SR * 2.2))
    for m, t0 in [(67, 0), (64, 0.25), (62, 0.5), (55, 0.8)]:
        place(b, marimba(mtof(m), 0.9, 0.7), t0)
    save_wav(os.path.join(SND, "defeat.wav"), b)
    # character voices from Touch One -------------------------------------------------------
    for v in ("boy_yes", "boy_ohno", "girl_yes", "girl_ohno", "dog_yes", "dog_ohno"):
        s = os.path.join(raw, f"sfx_{v}.wav")
        if os.path.exists(s):
            shutil.copy(s, os.path.join(SND, f"voice_{v}.wav"))
    build_music()


def build_music():
    bpm = 98
    beat = 60 / bpm
    bars = 16
    L = bars * 4 * beat
    tail = 2.0
    buf = np.zeros(int((L + tail) * SR))
    # chord progression (C major, laid-back bossa-ish): C Am F G | C Am Dm G | F G Em Am | F G C C
    prog = [
        (48, [60, 64, 67]), (45, [57, 60, 64]), (41, [57, 60, 65]), (43, [59, 62, 67]),
        (48, [60, 64, 67]), (45, [57, 60, 64]), (50, [57, 62, 65]), (43, [59, 62, 67]),
        (41, [57, 60, 65]), (43, [59, 62, 67]), (40, [59, 64, 67]), (45, [57, 60, 64]),
        (41, [57, 60, 65]), (43, [59, 62, 67]), (48, [60, 64, 67]), (48, [64, 67, 72]),
    ]
    rs = np.random.RandomState(11)
    scale = [60, 62, 64, 67, 69, 72, 74, 76, 79]
    for bar, (root, chord) in enumerate(prog):
        t0 = bar * 4 * beat
        # bass: root on 1, fifth on 3 (swung)
        place(buf, bass(mtof(root), beat * 1.6, 0.55), t0)
        place(buf, bass(mtof(root + 7), beat * 1.2, 0.4), t0 + 2 * beat)
        place(buf, bass(mtof(root), beat * 0.8, 0.3), t0 + 3.5 * beat)
        # off-beat marimba chord stabs
        for k, off in enumerate((0.5, 1.5, 2.5, 3.0)):
            for m in chord:
                place(buf, marimba(mtof(m), beat * 0.9, 0.16 if k != 3 else 0.12), t0 + off * beat)
        # light shaker
        for k in range(8):
            place(buf, noise_burst(0.04, 0.6, 1.0, 0.12 if k % 2 else 0.07, 18), t0 + k * 0.5 * beat)
        # melody (pluck) - sparse, pentatonic around chord tones
        if bar % 2 == 0 or bar >= 8:
            pos = 0.0
            while pos < 4:
                if rs.rand() < 0.62:
                    cand = [x for x in scale if (x % 12) in {(c % 12) for c in chord} or rs.rand() < 0.35]
                    m = int(rs.choice(cand if cand else scale))
                    place(buf, pluck(mtof(m + (12 if rs.rand() < 0.15 else 0)), beat * 1.0, 0.26), t0 + pos * beat)
                pos += rs.choice([0.5, 1.0, 1.0, 1.5])
    # loop wrap: fold tail onto start for a seamless loop
    nL = int(L * SR)
    out = buf[:nL].copy()
    out[: len(buf) - nL] += buf[nL:]
    pk = np.abs(out).max()
    out = out / pk * 0.8
    # gentle 1-pole lowpass for warmth
    a = 0.55
    y = np.zeros_like(out)
    acc = 0.0
    for i, v in enumerate(out):
        acc = acc + a * (v - acc)
        y[i] = acc
    tmp = os.path.join(SND, "_music.wav")
    save_wav(tmp, y * 0.85)
    mp3 = os.path.join(SND, "music.mp3")
    try:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-ac", "1", "-b:a", "80k", mp3], check=True)
        os.remove(tmp)
    except Exception as e:  # keep the wav if ffmpeg missing
        print("ffmpeg unavailable, keeping wav music:", e)
        os.replace(tmp, os.path.join(SND, "music.wav"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    base = "/home/user/touch-one/source/app/src/main/res"
    ap.add_argument("--src", default=base + "/drawable-nodpi")
    ap.add_argument("--raw", default=base + "/raw")
    ap.add_argument("--skip-art", action="store_true")
    ap.add_argument("--skip-audio", action="store_true")
    ap.add_argument("--native", action="store_true", help="also (re)write android/ios launcher icons + splash")
    a = ap.parse_args()
    ensure(THEME, IMG, SND, FONTS)
    copy_fonts()
    if not a.skip_art:
        build_art(a.src)
    if not a.skip_audio:
        build_audio(a.raw)
    if a.native:
        native_icons()
    print("done")
