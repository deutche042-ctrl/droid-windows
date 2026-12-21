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

`python scripts/generate-brand-icons.py --check` validates (without Pillow) that
the committed SVGs still carry every path, gradient color and viewport from the
Android XML sources; CI runs this check.
