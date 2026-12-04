# Touch Three – replacing the artwork & sounds

Everything the player sees or hears is described by **one file**: [`www/theme/theme.json`](www/theme/theme.json).
The code never hard-codes a picture path. If a file is missing, mis-sized or fails to load, the game
falls back to built-in vector art (or silence) – **swapping art can never break the app.**

## The 30-second version
1. Make your new picture (same slot, any size – see table for the ideal).
2. Drop it into `www/theme/img/` **using the same file name** (e.g. overwrite `title_bg.jpg`) – or add a new file and change its `src` in `theme.json`.
3. Run `python3 tools/check_art.py` (optional – tells you about missing files / odd aspect ratios).
4. `npx cap sync` and rebuild (or just refresh the browser when testing with `npm run serve`).

PNG, JPG and WebP all work – file extension doesn't matter, only the `src` string in `theme.json`.

## Image slots (`theme.json → images`)
| Key | Used for | Ideal size | Notes |
|---|---|---|---|
| `title_bg` | Title, menus, how-to, settings | 1080×1920 (9:16) | Cropped to cover. Keep the lower third calm – buttons sit there. |
| `table_bg` | The play table | 1080×1920 | Cropped to cover. Keep it fairly dark so cards pop; UI sits on top. |
| `win_bg` | Victory screen | 1080×1920 | Bottom ~30% is covered by the result sheet. |
| `loss_bg` | Defeat screen | 1080×1920 | Same. |
| `logo` | Title logo | ~1100×590, transparent PNG | If absent a styled text logo is drawn. |
| `card_back` | Back of every card + the card-count chips | 360×540 (2:3), transparent corners | If absent a drawn card back is used. |
| `bubble` | Speech bubble art (reserved) | 420×276 PNG | |
| `sparkle` | Particle (reserved) | 96×96 PNG | |

Each image entry can also set `position` (CSS `background-position`, e.g. `"50% 20%"` to shift the crop), `fit`, and `fallback` (a CSS gradient shown if the file is missing).

## Characters / opponents (`theme.json → avatars`)
A list – the game needs at least 5 entries (it deals up to 5 opponents; extra entries are ignored, fewer entries repeat).
```json
{ "id": "max", "name": "Max", "src": "img/avatar_1.png", "voice": "boy", "color": "#2f6fe4",
  "crop": { "zoom": "215%", "x": "50%", "y": "3%" } }
```
* `src` – full-body or portrait PNG with transparent background (about 420×560).
* `crop` – how the round avatar frames it: `zoom` (width of the image as a % of the circle), `x`/`y` (where to anchor). Tweak until the face is centred.
* `name` – shown on the table. `color` – ring colour / monogram background (used if the picture is missing).
* `voice` – which set under `audio.voices` to use for reactions (`boy`, `girl`, `dog`, or any key you add).

## Card faces (`theme.json → cards`)
* `palette` – colour for each number 1-12 (the default cards are drawn in code with these colours).
* `darkText` – numbers that use dark digits (light card colours).
* `faces` – **optional** full-art faces: `"faces": { "1": "img/card_1.png", … }` (2:3 ratio). When present the picture replaces the drawn face.
  Set `"faceHasNumber": true` if your art already contains the numbers/corner links; otherwise they're overlaid.
  You can supply art for only some numbers – the rest stay drawn.

## Sounds (`theme.json → audio`)
* `sfx` – `click, select, flip, match, mismatch, trio, seven, turn, swap, victory, defeat`.
* `note` – `"audio/note_{n}.wav"`: the pitch played when a card with number *n* is revealed (1-12).
* `music` – looping background track (mp3/m4a/wav). Remove the key to disable.
* `voices` – `{ "boy": { "yes": "...", "ohno": "..." } }` character reactions.
Short WAV/MP3/M4A all work on both platforms (avoid OGG – iOS support is patchy).

## App icon, splash and store art
* Master icon: `www/theme/img/icon_full.png` (1024×1024, no transparency) plus `icon_foreground.png` / `icon_background.png` for Android adaptive icons.
* `python3 tools/make_assets.py --skip-art --skip-audio --native` rewrites every Android mipmap, the iOS AppIcon and both splash images from those masters.
  (Or use `npx @capacitor/assets generate`.)

## Regenerating the bundled default theme
`tools/make_assets.py` rebuilds the shipped default theme from the original Touch One artwork and synthesises all new sound effects and the music loop. You don't need it to *replace* art – it documents how the defaults were made.

## Colours & fonts
`theme.json → colors` re-colours the UI chrome (panels, accent, text). Fonts are bundled in `www/theme/fonts/` (Lilita One for headings, Nunito for text) and referenced from `www/css/app.css`.
