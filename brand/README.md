# Droid brand assets

Authoritative Android vector sources, copied verbatim from the Droid Android
reference repository (`deutche042-ctrl/droid-android11`, commit `345d42c`,
`app/src/main/res/drawable/`):

- `android/ic_logo.xml` — one-color Dash mark with eyes cut out (used for the
  monochrome/tinted logo).
- `android/ic_launcher_background.xml` — launcher background periwinkle gradient.
- `android/ic_launcher_foreground.xml` — launcher foreground: Dash peeking up.

`scripts/generate-brand-icons.py` reads these XML files directly. It converts the
literal `pathData`, gradients and alphas into `public/droid-icon.svg` and
`public/droid-logo.svg`, and rasterizes them into `src-tauri/icons/` and
`public/droid-icon.png`. Run it with Python 3 + Pillow when icons change.

`python scripts/generate-brand-icons.py --check` validates (with the Python
standard library only, no Pillow) that:

- the committed SVGs still carry every path, gradient color and viewport from
  the Android XML sources;
- `src-tauri/icons/icon.png` and `public/droid-icon.png` are valid 1024x1024
  PNGs with identical bytes;
- `src-tauri/icons/128x128.png` and `32x32.png` are valid 128x128 and 32x32
  PNGs;
- `src-tauri/icons/icon.ico` is a valid multi-size Windows ICO containing
  exactly 16, 24, 32, 48, 64, 128 and 256 px entries whose embedded PNG/DIB
  payloads match their directory dimensions and stay within the file.

CI runs this check on `windows-2025`, alongside the repository check that every
icon referenced by `src-tauri/tauri.conf.json` exists and is non-empty. Output is
deterministic: the script never draws faces, hand-edits pixels or fetches remote
artwork; it only rasterizes the committed Android vector paths.
