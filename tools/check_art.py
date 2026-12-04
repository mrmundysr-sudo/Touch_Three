#!/usr/bin/env python3
"""Validate www/theme/theme.json and every file it references.

Errors (exit 1): broken JSON, a file that is listed but unreadable/corrupt.
Warnings: missing optional files (the game falls back gracefully) or unexpected aspect ratios.

    python3 tools/check_art.py            # check the default theme
    python3 tools/check_art.py path/to/theme
"""
import json, os, sys, struct

root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "www", "theme")
errors, warns = [], []

try:
    from PIL import Image
except ImportError:
    Image = None

try:
    theme = json.load(open(os.path.join(root, "theme.json")))
except Exception as e:
    print("ERROR: theme.json is not valid JSON:", e); sys.exit(1)

def img_check(rel, want=None, label="", required=False, ratio=None):
    p = os.path.join(root, rel)
    if not os.path.exists(p):
        (errors if required else warns).append(f"{label}: '{rel}' not found - game will use its built-in fallback")
        return
    if Image:
        try:
            with Image.open(p) as im:
                im.load(); w, h = im.size
        except Exception as e:
            errors.append(f"{label}: '{rel}' is not a readable image ({e})"); return
        r = ratio or (want[0] / want[1] if want else None)
        if r and abs(w / h - r) / r > 0.08:
            warns.append(f"{label}: '{rel}' is {w}x{h} (ratio {w/h:.2f}); expected about {r:.2f}. It will be {'cropped' if 'bg' in label else 'letterboxed'} to fit.")

for key, spec in theme.get("images", {}).items():
    img_check(spec["src"], spec.get("size"), "image:" + key)
for a in theme.get("avatars", []):
    if "src" in a: img_check(a["src"], None, "avatar:" + a.get("id", "?"))
for n, rel in theme.get("cards", {}).get("faces", {}).items():
    img_check(rel, None, "card face " + n, ratio=2 / 3)
if not set(map(str, range(1, 13))) <= set(theme.get("cards", {}).get("palette", {})):
    errors.append("cards.palette must define a colour for every number 1-12")

def snd_check(rel, label):
    if not os.path.exists(os.path.join(root, rel)):
        warns.append(f"{label}: '{rel}' not found - that sound will simply be silent")
a = theme.get("audio", {})
for k, rel in a.get("sfx", {}).items(): snd_check(rel, "sfx:" + k)
for n in range(1, 13):
    if a.get("note"): snd_check(a["note"].replace("{n}", str(n)), f"note {n}")
if a.get("music"): snd_check(a["music"], "music")
for who, v in a.get("voices", {}).items():
    for k, rel in v.items(): snd_check(rel, f"voice:{who}.{k}")

for w in warns: print("warning:", w)
for e in errors: print("ERROR:", e)
print(f"theme '{theme.get('name','?')}': {len(errors)} error(s), {len(warns)} warning(s)")
sys.exit(1 if errors else 0)
