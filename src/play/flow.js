// Screen and pointer-lock flow: pause state, the virtual cursor, and the input listeners.
import * as G from '../core/game.js';
import { PLAYER, canFlare } from '../core/player.js';
import { moveAim } from '../ui/settings.js';
import { noteDevice } from './gamepad.js';

export function createFlow(ctx) {
  const { canvas, mouse, input, audio, fb, hud, shooter } = ctx;
  let paused = true;

  function setPaused(p) {
    paused = p;
    hud.show(!p && !!ctx.run);
    if (p) { fb.reset(); shooter.queued = false; }
    if (!p) audio.resume();
  }

  const grabMouse = () => canvas.requestPointerLock?.()?.catch?.(() => {});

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
  function swapWeapon(name) { // name null: next weapon
    if (!ctx.run || paused) return;
    const g = ctx.run.game, r = name ? G.setWeapon(g, name) : G.cycleWeapon(g);
    if (r !== g) { ctx.run.game = r; audio.play('reload'); } else if (g.player.duck < 0.5) refuse('Duck to change weapon');
  }
  function togglePause() {
    if (!(ctx.run && !ctx.loading && ctx.run.game.phase !== 'dead' && ctx.run.game.phase !== 'complete')) return;
    setPaused(!paused);
    paused ? ctx.screens.showPause?.() : ctx.screens.hideAll?.();
  }
  // Pointer lock while playing: the OS cursor can't leave the window; a virtual cursor is clamped to the screen.
  const locked = () => document.pointerLockElement === canvas;
  function setAim(x, y) {
    mouse.x = Math.max(0, Math.min(innerWidth, x)); mouse.y = Math.max(0, Math.min(innerHeight, y));
    mouse.ndc.set((mouse.x / innerWidth) * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
    hud.aim?.(mouse.x, mouse.y);
  }
  addEventListener('mousemove', (e) => {
    noteDevice('kbm');
    if (locked()) { const p = moveAim(mouse, e.movementX, e.movementY, ctx.settings, innerWidth, innerHeight); setAim(p.x, p.y); }
    else setAim(e.clientX, e.clientY);
  });
  document.addEventListener('pointerlockchange', () => {
    if (!locked() && ctx.run && !paused && ctx.run.game.phase !== 'dead' && ctx.run.game.phase !== 'complete') { setPaused(true); ctx.screens.showPause?.(); }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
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
    if (e.code === 'KeyE') input.shut = true;
    if (ctx.run && !paused && !e.repeat && (e.code === 'Tab' || e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3')) {
      e.preventDefault();
      swapWeapon(e.code === 'Tab' ? null : ['revolver', 'scattergun', 'lever'][+e.code.slice(-1) - 1]);
    }
    if ((e.code === 'KeyQ' || e.code === 'KeyF') && !e.repeat) wantFlare();
    if ((e.code === 'Escape' || e.code === 'KeyP') && ctx.run && !ctx.loading && ctx.run.game.phase !== 'dead' && ctx.run.game.phase !== 'complete') {
      setPaused(!paused);
      paused ? ctx.screens.showPause?.() : ctx.screens.hideAll?.();
    }
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space') input.duckKey = false; if (e.code === 'KeyE') input.shut = false; });
  addEventListener('blur', () => { input.duckKey = input.duckMouse = input.shut = false; if (ctx.run && !paused) { setPaused(true); ctx.screens.showPause?.(); } });

  return { get paused() { return paused; }, setPaused, grabMouse, setAim, refuse, wantFlare, swapWeapon, togglePause };
}
