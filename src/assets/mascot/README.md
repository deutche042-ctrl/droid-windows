# Droid mascot assets

This directory holds the untouched Android originals used by the Windows
mascot and icon pipeline.

- `android/` — verbatim files from
  `deutche042-ctrl/droid-android11` commit
  `345d42c63c0235076f3a9ce1a7a80200e0c750f2`.
- `SOURCE.md` — provenance, upstream paths, extraction method and generated
  output map.
- `SHA256SUMS.txt` — SHA-256 of every untouched original file.

Windows runtime code lives in `src/lib/dash/rig.ts`, `src/lib/dash/draw.ts` and
`src/components/Dash.tsx`. Generated brand outputs live in `public/` and
`src-tauri/icons/`. Regenerate or validate them with
`scripts/generate-brand-icons.py` (`--check` validates without Pillow, Edge or
network access).
