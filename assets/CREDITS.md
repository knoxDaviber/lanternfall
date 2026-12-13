# Credits

All art and sound in Lanternfall is generated:
- 3D props: Blender Python scripts in `assets/src/` (written by a local Qwen4-35B model, reviewed and built by Claude with headless Blender 5.3), exported to `assets/models/*.glb`. Rebuild: `tools/build_assets.sh [name]`.
- Characters, environments, effects: procedural three.js geometry in `src/gfx/`.
- Sound: samples in `assets/sfx/` (Stable Audio 3 small SFX and MOSS-SoundEffect v2, generated locally), with a WebAudio synth fallback (`src/audio/sfx.js`).
- Surface textures (`assets/tex/`) and title painting: FLUX 3 Klein, generated locally.
- Fonts: IM Fell English / IM Fell English SC (Igino Marini) and UnifrakturMaguntia, SIL Open Font License, texts in `assets/fonts/`.
- three.js: MIT licence, (c) three.js authors.
