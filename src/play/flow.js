// Screen and pointer-lock flow: pause state, the virtual cursor, and the input listeners.
import { PLAYER, canFlare } from '../core/player.js';
import { moveAim } from '../ui/settings.js';
import { noteDevice, device } from './gamepad.js';
import { startAim as aimStart } from './startaim.js';

export function createFlow(ctx) {
  const { canvas, mouse, input, audio, fb, hud, shooter } = ctx;
  let paused = true;

  function setPaused(p) {
    paused = p;
    hud.show(!p && !!ctx.run);
    if (p) { fb.reset(); shooter.queued = false; }
    if (!p) audio.resume();
  }

  const grabMouse = () => device.last !== 'touch' && canvas.requestPointerLock?.()?.catch?.(() => {});

  // Menu and notice clicks are actions too.
  addEventListener('click', (e) => { if (e.target.closest?.('.lf-scr-link')) { audio.resume(); audio.play('uiClick'); } }, true);

  function refuse(text, sound = 'denied') {
    audio.play(sound);
    fb.kick(true);
    if (text) fb.say(text, '#ff8a6a');
  }
  function wantFlare() {
    if (!ctx.run || paused) return;
    const p = ctx.run.game.player;
    if (!canFlare(p)) return refuse(p.flare > 0 ? '' : 'Not enough oil to flare');
    input.flare = true;
    fb.say(`Flare  \u2212${PLAYER.flareCost} oz`, '#ffd08a');
  }
  function togglePause() {
    if (!(ctx.run && !ctx.loading && ctx.run.game.phase !== 'dead' && ctx.run.game.phase !== 'complete')) return;
    setPaused(!paused);
    if (!paused) grabMouse();
    paused ? ctx.screens.showPause?.() : ctx.screens.hideAll?.();
  }
  // Pointer lock while playing: the OS cursor can't leave the window; a virtual cursor is clamped to the screen.
  const locked = () => document.pointerLockElement === canvas;
  function setAim(x, y) {
    mouse.x = Math.max(0, Math.min(innerWidth, x)); mouse.y = Math.max(0, Math.min(innerHeight, y));
    mouse.ndc.set((mouse.x / innerWidth) * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
    hud.aim?.(mouse.x, mouse.y);
  }
  const startInPlay = (input) => aimStart({ lock: grabMouse, setAim, width: innerWidth, height: innerHeight, run: ctx.run, input });
  // Browsers follow a tap with made-up mouse events; those must not aim, fire or change the prompts.
  let touchedAt = -Infinity;
  addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') touchedAt = performance.now(); }, true);
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') touchedAt = performance.now(); }, true);
  const madeUp = () => performance.now() - touchedAt < 1000;
  addEventListener('mousemove', (e) => {
    if (madeUp()) return;
    noteDevice('kbm');
    if (paused && ctx.run) return; // the menu's cursor must not turn the view under it
    if (locked()) { const p = moveAim(mouse, e.movementX, e.movementY, ctx.settings, innerWidth, innerHeight); setAim(p.x, p.y); }
    else setAim(e.clientX, e.clientY);
  });
  document.addEventListener('pointerlockchange', () => {
    if (!locked() && ctx.run && !paused && ctx.run.game.phase !== 'dead' && ctx.run.game.phase !== 'complete') { setPaused(true); ctx.screens.showPause?.(); }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    if (madeUp()) return;
    noteDevice('kbm'); audio.resume();
    if (!ctx.run || paused) return;
    if (!locked()) { grabMouse(); setAim(e.clientX, e.clientY); }
    if (e.button === 0) shooter.shoot();
    if (e.button === 2) input.duckMouse = true;
    if (e.button === 1) { wantFlare(); e.preventDefault(); }
  });
  addEventListener('mouseup', (e) => { if (e.button === 2) input.duckMouse = false; });
  addEventListener('keydown', (e) => {
    noteDevice('kbm');
    if (e.code === 'Space') { input.duckKey = true; e.preventDefault(); }
    if (e.code === 'KeyE') input.shutKey = true;
    if ((e.code === 'KeyQ' || e.code === 'KeyF') && !e.repeat) wantFlare();
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space') input.duckKey = false; if (e.code === 'KeyE') input.shutKey = false; });
  addEventListener('blur', () => { input.duckKey = input.duckMouse = input.shutKey = false; if (ctx.run && !paused) { setPaused(true); ctx.screens.showPause?.(); } });

  return { get paused() { return paused; }, setPaused, grabMouse, setAim, startAim: startInPlay, refuse, wantFlare, togglePause };
}
