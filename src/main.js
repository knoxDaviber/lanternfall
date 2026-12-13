// Boot, input, fixed-step loop, picking, camera, event wiring.
import * as THREE from 'three';
import * as G from './core/game.js';
import { compileChapter } from './core/levelgen.js';
import { cameraLook, sampleRail } from './core/rail.js';
import { PLAYER, canFlare, isGuttering } from './core/player.js';
import { createFeedback, classifyShot } from './ui/feedback.js';
import { preloadModels } from './gfx/props.js';
import { preloadTextures } from './gfx/grimetex.js';
import { CHAPTERS } from './data/chapters.js';
import { NOTICES } from './data/notices.js';
import { makeEndless } from './data/endless.js';
import { createHints } from './ui/hints.js';
import { POINTS } from './core/score.js';
import { createStage } from './gfx/stage.js';
import { buildWorld } from './gfx/world.js';
import { createProps } from './gfx/props.js';

// Optional modules: missing ones fall back to no-ops so the game still boots mid-development.
const noop = () => {};
const stubMod = { sync: noop, onEvent: noop, pickables: () => [], dispose: noop, update: noop, impact: noop, play: noop, loop: noop, resume: noop, show: noop };
async function opt(path, fn) {
  try { return (await import(path))[fn]; } catch (e) { console.warn('module missing:', path, e.message); return () => stubMod; }
}
const createActors = await opt('./gfx/actors.js', 'createActors');
try { await (await import('./gfx/actors.js')).preloadParts?.(); } catch (e) { console.warn('hollow parts not loaded', e); }
const createViewmodel = await opt('./gfx/viewmodel.js', 'createViewmodel');
const createFx = await opt('./gfx/fx.js', 'createFx');
const createAudio = await opt('./audio/sfx.js', 'createAudio');
const createHud = await opt('./ui/hud.js', 'createHud');
const createScreens = await opt('./ui/screens.js', 'createScreens');
const createBossView = await opt('./gfx/boss.js', 'createBossView');

const canvas = document.getElementById('view');
const uiRoot = document.getElementById('ui');
const stage = createStage(canvas);
const { scene, camera } = stage;
const audio = createAudio();
// Hands render in their own scene/pass so the lantern's light (inches away) can't blow them out.
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(70, 1, 0.02, 10);
vmScene.add(vmCam);
vmScene.add(new THREE.HemisphereLight(0x3a4660, 0x000000, 0.25));
const vmKey = new THREE.DirectionalLight(0xffc08a, 1.4); // lantern-side key so the revolver reads
vmKey.position.set(-1, 0.4, 0.3);
vmScene.add(vmKey);
{ // metals render black without an environment map; give the hands a dim room to reflect
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const pmrem = new THREE.PMREMGenerator(stage.renderer);
  vmScene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  vmScene.environmentIntensity = 0.45;
}
const vm = createViewmodel(vmCam);
// The ore cart's front wall: rises into view as you duck, so cover reads as cover.
const cartWall = new THREE.Group();
{
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 0.8, metalness: 0.5, flatShading: true });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 0.04), iron);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.1), iron);
  lip.position.y = 0.29;
  cartWall.add(plate, lip);
  const rivet = new THREE.SphereGeometry(0.012, 6, 4);
  for (let k = -7; k <= 7; k++) for (const y of [-0.22, 0.22]) {
    const r = new THREE.Mesh(rivet, iron); r.position.set(k * 0.11, y, 0.025); cartWall.add(r);
  }
  cartWall.position.set(0, -1.1, -0.62);
  vmCam.add(cartWall);
}
const vmGlow = new THREE.PointLight(0xff8a2a, 0.5, 1.6, 2);
vmGlow.position.set(-0.2, -0.12, -0.42);
vmCam.add(vmGlow);
const lanternLight = vm.lanternLight;
if (lanternLight) {
  camera.add(lanternLight); lanternLight.position.set(-0.3, -0.15, -0.5);
  // Lantern shadows: Hollows throw long shadows up the walls (only actors cast; the world receives).
  stage.renderer.shadowMap.enabled = true;
  stage.renderer.shadowMap.type = THREE.PCFShadowMap;
  lanternLight.castShadow = true;
  lanternLight.shadow.mapSize.set(512, 512);
  lanternLight.shadow.camera.near = 0.3;
  lanternLight.shadow.camera.far = 30;
  lanternLight.shadow.bias = -0.003;
}
if (stage.composer) {
  const { RenderPass } = await import('three/addons/postprocessing/RenderPass.js');
  const vmPass = new RenderPass(vmScene, vmCam);
  vmPass.clear = false; vmPass.clearDepth = true;
  stage.composer.insertPass(vmPass, 1);
}
// Menus and HUD are drawn for a 720p window; grow them on bigger screens.
function fitUi() { document.documentElement.style.setProperty('--lf-ui', Math.max(1, Math.min(2.4, innerHeight / 650, innerWidth / 1150)).toFixed(2)); }
addEventListener('resize', fitUi);
fitUi();
const hud = createHud(uiRoot);
const hints = createHints(uiRoot);
const fb = createFeedback(uiRoot);
const buckEl = document.createElement('div'); // buckshot counter beside the rounds
buckEl.className = 'lf-buck';
uiRoot.appendChild(buckEl);

const SAVE_KEY = 'lanternfall.save';
const save = JSON.parse(localStorage.getItem(SAVE_KEY) || '{"unlocked":1,"best":{}}');
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));

let hard = false; // the Hardened descent, unlocked after finishing
let run = null; // { chapterIndex, level, game, world, actors, fx, look, totalScore }
let paused = true;
const mouse = { x: innerWidth / 2, y: innerHeight / 2, ndc: new THREE.Vector2() };
const input = { duck: false, duckKey: false, duckMouse: false, flare: false };
const raycaster = new THREE.Raycaster();
raycaster.far = 80;

const SETTINGS_KEY = 'lanternfall.settings';
const settings = { volume: 0.7, shake: 1, grain: 1, easy: 0, quality: 2, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
// Low / Medium / High. Every point light costs every pixel, so it is the biggest lever on weak GPUs.
const QUALITY = [
  { lights: 6, maxRatio: 0.55, minRatio: 0.45, bloom: 0 },
  { lights: 8, maxRatio: 1, minRatio: 0.7, bloom: 0.5 },
  { lights: 12, maxRatio: 1.5, minRatio: 0.7, bloom: 1 },
];
let quality = QUALITY[2];
function applySettings() {
  const q = QUALITY[settings.quality] || QUALITY[2];
  if (q !== quality) { quality = q; stage.setQuality(q); }
  audio.setVolume?.(settings.volume);
  stage.setPost({ grain: settings.grain });
}
applySettings();

const screens = createScreens(uiRoot, {
  getSettings: () => settings,
  // notices of every chapter reached so far, plus the ending once the Lamp is lit
  getDocuments: () => [
    ...CHAPTERS.slice(0, save.unlocked).map((c) => ({ title: c.name, notice: NOTICES[c.id] })),
    ...(save.cleared ? [{ title: 'The Great Lamp burns', notice: NOTICES.ending }] : []),
  ].filter((d) => d.notice),
  setSetting: (k, v) => { settings[k] = v; localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); applySettings(); },
  chapters: CHAPTERS.map(c => ({ id: c.id, name: c.name, subtitle: c.subtitle })),
  getSave: () => save,
  onStart: (i) => { hard = false; descend(i); },
  onStartHard: (i) => { hard = true; descend(i); },
  onStartEndless: () => startEndless(),
  onResume: () => setPaused(false),
  onContinue: () => continueRun(),
  onQuit: () => quitToTitle(),
  onNext: () => descend(Math.min(run.chapterIndex + 1, CHAPTERS.length - 1)),
});

function setPaused(p) {
  paused = p;
  hud.show(!p && !!run);
  if (p) { fb.reset(); queued = false; }
  if (!p) audio.resume();
}

// Title backdrop: the dead town drifting past in the rain, a few eyes in the dark, no lantern.
let attract = null;
function startAttract() {
  if (attract || run) return;
  const level = compileChapter(CHAPTERS[0]);
  const game = G.makeGame(level, 7);
  attract = { level, game, world: buildWorld(scene, level, 'town'), fx: createFx(scene, camera), actors: createActors(scene), t: 0 };
  // a few Hollows stand in the dark along the street, watching the camera pass
  import('./core/enemies.js').then(({ spawnEnemy }) => {
    if (!attract) return;
    const pts = level.points;
    attract.watchers = [0.12, 0.2, 0.31, 0.43, 0.55].map((f, i) => {
      const a = pts[Math.floor(f * (pts.length - 1))], b = pts[Math.floor(f * (pts.length - 1)) + 1];
      const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz) || 1;
      const side = i % 2 ? 1 : -1;
      return { ...spawnEnemy('w' + i, 'hollow', { pos: [a[0] - dz / len * 3.2 * side, a[1], a[2] + dx / len * 3.2 * side], delay: 0 }), state: 'waiting', lit: false };
    });
  });
  stage.setFog(0.035, 0x05070a);
}
function stopAttract() {
  if (!attract) return;
  attract.world.dispose(); attract.fx.dispose(); attract.actors.dispose();
  attract = null;
}
function updateAttract(dt) {
  const a = attract;
  a.t += dt;
  const u = (0.02 + a.t * 0.0012) % 0.9;
  const p = sampleRail(a.game.rail, u), q = sampleRail(a.game.rail, Math.min(1, u + 0.03));
  camera.position.set(p.pos[0], p.pos[1] + 2.2, p.pos[2]);
  camera.lookAt(q.pos[0], q.pos[1] + 1.6, q.pos[2]);
  const g = { ...a.game, t: a.t, rider: { ...a.game.rider, u }, player: { ...a.game.player, oil: 100 } };
  a.world.update(dt, g);
  a.fx.sync(g, dt);
  if (a.watchers) a.actors.sync({ ...g, enemies: a.watchers }, dt);
  if (lanternLight) { lanternLight.intensity = 24; lanternLight.distance = 30; lanternLight.decay = 0.8; } // a dim glow so the street and its watchers read behind the title
}

function teardown() {
  stopAttract();
  if (!run) return;
  if (run.flashFigs) run.flashFigs.acts.dispose();
  run.world.dispose(); run.props.dispose(); run.actors.dispose(); run.fx.dispose(); run.bossView.dispose();
  if (run.dawnLight) scene.remove(run.dawnLight);
  if (run.warm) run.warm.dispose();
  run = null;
}

function startChapter(i, oil = 100, atStop = 0, override = null) {
  teardown();
  const def = override || CHAPTERS[i];
  const level = compileChapter(def);
  let game = G.makeGame(level, (Date.now() & 0xffff) + i, oil, { hard, easy: !!settings.easy });
  if (atStop > 0) game = { ...game, rider: { u: Math.max(0, level.stops[atStop].u - 10 / game.rail.length), stopIndex: atStop, state: 'moving' } };
  const set = def.set;
  stage.setFog(set === 'town' ? 0.03 : 0.045, 0x05070a);
  const houseSlots = [];
  const world = buildWorld(scene, level, set, { houseSlots });
  const props = createProps(scene, level, set, world.occluders, houseSlots);
  scene.traverse((o) => { if (o.isMesh && !o.castShadow) o.receiveShadow = true; });
  run = { chapterIndex: i, def, level, game, world, props, actors: createActors(scene), fx: createFx(scene, camera), bossView: createBossView(scene), look: null };
  screens.hideAll?.();
  setPaused(false);
  if (atStop === 0 && !loading) showCard(def, i);
  if (level.outdoor) setupFlashFigures(level);
  run.warming = prewarm();
  // props arrive async: compile their materials (and shadow depth variants) as soon as they land
  props.ready?.then(() => { if (run && run.props === props) { balanceLights(); (stage.renderer.compileAsync || stage.renderer.compile).call(stage.renderer, scene, camera); } });
}

// ---- loading screen ----
const loadEl = document.getElementById('lf-load');
const loadBar = document.getElementById('lf-load-bar');
const loadText = document.getElementById('lf-load-text');
let loading = false;
const painted = () => new Promise((res) => { requestAnimationFrame(() => setTimeout(res, 0)); setTimeout(res, 100); });
async function progress(done, text) {
  loadBar.style.width = `${Math.round(done * 100)}%`;
  loadText.textContent = text;
  await painted();
}
// Build a chapter behind the loading screen, so nothing stalls once it is visible.
async function loadRun(i, oil, atStop, override) {
  if (loading) return;
  loading = true;
  grabMouse(); // still inside the click that asked for the chapter
  try {
    loadEl.hidden = false;
    await progress(0.1, 'Trimming the wick');
    startChapter(i, oil, atStop, override);
    setPaused(true);
    await progress(0.4, 'Building the road down');
    await run.props.ready;
    balanceLights();
    await progress(0.6, 'Waking what is below');
    await run.warming;
    placeCamera(0);
    await progress(0.8, 'Lighting the lamp');
    await stage.renderer.compileAsync(scene, camera);
    drawOnce(run.warmed);
    await progress(1, 'Ready');
  } catch (e) { console.warn('loading', e); }
  loadEl.hidden = true;
  loading = false;
  if (!run) return;
  setPaused(false);
  setAim(mouse.x, mouse.y); // crosshair where the aim really is
  if (atStop === 0) showCard(run.def, run.chapterIndex);
}

// Show the chapter's period document first, then ride.
function descend(i) {
  const n = NOTICES[CHAPTERS[i].id];
  if (n && screens.showNotice) screens.showNotice(n, () => loadRun(i));
  else loadRun(i);
}

// The Endless descent: a generated mine run (chapter index -1), score attack, no continues.
function startEndless() {
  hard = false;
  loadRun(-1, 100, 0, makeEndless((Date.now() & 0xffff) ^ 0x5eed));
}

function continueRun() {
  if (run && run.chapterIndex === -1) return startEndless();
  const stopIdx = Math.max(0, run.game.rider.stopIndex);
  const atBoss = !!(run.level.stops[stopIdx] && run.level.stops[stopIdx].boss);
  loadRun(run.chapterIndex, atBoss ? 100 : 60, stopIdx); // a full lamp for another try at the Wick-Mother
}

function quitToTitle() {
  teardown();
  setPaused(true);
  screens.showTitle?.();
  startAttract();
}

// ---- input ----
const grabMouse = () => canvas.requestPointerLock?.()?.catch?.(() => {});
// Menu and notice clicks are actions too.
addEventListener('click', (e) => { if (e.target.closest?.('.lf-scr-link')) { audio.resume(); audio.play('uiClick'); } }, true);

function refuse(text, sound = 'denied') {
  audio.play(sound);
  fb.kick(true);
  if (text) fb.say(text, '#ff8a6a');
}
function wantFlare() {
  if (!run || paused) return;
  const p = run.game.player;
  if (!canFlare(p)) return refuse(p.flare > 0 ? '' : 'Not enough oil to flare');
  input.flare = true;
  fb.say(`Flare  \u2212${PLAYER.flareCost} oz`, '#ffd08a');
}
// Pointer lock while playing: the OS cursor can't leave the window; a virtual cursor is clamped to the screen.
const locked = () => document.pointerLockElement === canvas;
function setAim(x, y) {
  mouse.x = Math.max(0, Math.min(innerWidth, x)); mouse.y = Math.max(0, Math.min(innerHeight, y));
  mouse.ndc.set((mouse.x / innerWidth) * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
  hud.aim?.(mouse.x, mouse.y);
}
addEventListener('mousemove', (e) => {
  if (locked()) setAim(mouse.x + e.movementX, mouse.y + e.movementY);
  else setAim(e.clientX, e.clientY);
});
document.addEventListener('pointerlockchange', () => {
  if (!locked() && run && !paused && run.game.phase !== 'dead' && run.game.phase !== 'complete') { setPaused(true); screens.showPause?.(); }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  audio.resume();
  if (!run || paused) return;
  if (!locked()) { grabMouse(); setAim(e.clientX, e.clientY); }
  if (e.button === 0) shoot();
  if (e.button === 2) input.duckMouse = true;
  if (e.button === 1) { wantFlare(); e.preventDefault(); }
});
addEventListener('mouseup', (e) => { if (e.button === 2) input.duckMouse = false; });
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { input.duckKey = true; e.preventDefault(); }
  if ((e.code === 'KeyQ' || e.code === 'KeyF') && !e.repeat) wantFlare();
  if ((e.code === 'Escape' || e.code === 'KeyP') && run && !loading && run.game.phase !== 'dead' && run.game.phase !== 'complete') {
    setPaused(!paused);
    paused ? screens.showPause?.() : screens.hideAll?.();
  }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') input.duckKey = false; });
addEventListener('blur', () => { input.duckKey = input.duckMouse = false; if (run && !paused) { setPaused(true); screens.showPause?.(); } });

function pick() {
  raycaster.setFromCamera(mouse.ndc, camera);
  const targets = [...run.world.occluders, ...run.actors.pickables(), ...run.fx.pickables(), ...run.bossView.pickables()];
  const hits = raycaster.intersectObjects(targets, false);
  if (!hits.length) return { hit: null, point: null, normal: null };
  const h = hits[0];
  let o = h.object, data = null;
  while (o && !data) { data = o.userData?.hit ?? null; o = o.parent; }
  const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  return { hit: data, point: h.point, normal };
}

// Buckshot: a 9-ray spread around the crosshair, resolved as one trigger pull.
const SPREAD = [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.05], [0, -0.05], [0.03, 0.035], [-0.03, 0.035], [0.03, -0.035], [-0.03, -0.035]];
function shootSpread() {
  const base = mouse.ndc.clone();
  const hits = [], marks = [];
  for (const [dx, dy] of SPREAD) {
    mouse.ndc.set(base.x + dx, base.y + dy);
    const r = pick();
    hits.push(r.hit);
    if (r.point) marks.push(r);
  }
  mouse.ndc.copy(base);
  const res = G.fireSpread(run.game, hits);
  run.game = res.game;
  if (res.events.some((e) => e.type === 'shot')) for (const r of marks) run.fx.impact(r.point, r.normal, r.hit ? r.hit.kind : 'wall');
  dispatch(res.events);
  shotFeedback(res.events, marks.length > 0);
}

function shotFeedback(events, struckSomething) {
  const r = classifyShot(events);
  if (!r) return;
  fb.kick();
  fb.marker(r.kind);
  run.punch = 1; // camera recoil
  if (r.text) fb.say(r.text, '#e8dfce', r.kind === 'bad' || r.kind === 'blocked' ? 1700 : 800);
  const sound = { hit: 'hit', kill: 'killConfirm', head: 'headshotDing', blocked: 'blocked', miss: struckSomething ? 'wallHit' : null }[r.kind];
  if (sound) audio.play(sound);
}

let queued = false; // a click that lands during the hammer's recovery fires as soon as it can
function shoot() {
  const p = run.game.player;
  if (p.duck > 0 || input.duckKey || input.duckMouse) return refuse(p.duck > 0.5 ? 'Stand up to fire' : '');
  if (p.cooldown > 0 && p.ammo > 0) { queued = true; return; }
  if (p.ammo === 0 && !(p.buck > 0)) return refuse('Empty. Hold Space to reload', 'dryFire');
  if ((run.game.player.buck || 0) > 0) return shootSpread();
  const { hit, point, normal } = pick();
  const r = G.fire(run.game, hit);
  run.game = r.game;
  if (r.events.some(e => e.type === 'shot') && point) {
    run.fx.impact(point, normal, hit ? hit.kind : 'wall');
  }
  dispatch(r.events);
  shotFeedback(r.events, !!point);
}

// ---- events ----
function dispatch(events) {
  for (const ev of events) {
    run.actors.onEvent(ev, run.game);
    run.bossView.onEvent(ev, run.game);
    run.fx.onEvent(ev, run.game);
    vm.onEvent(ev, run.game);
    hud.onEvent(ev, run.game);
    hints.onEvent(ev);
    audio.play(ev.type, ev);
    if (ev.type === 'brazierLit') run.world.setBrazierLit(ev.id);
    if (ev.type === 'killed' && ev.pos) scorePop(ev, run.game);
    if (ev.type === 'shot' && ev.buck) { setTimeout(() => audio.play('shot'), 25); run.shake = Math.max(run.shake || 0, 0.12); }
    if (ev.type === 'shells') audio.play('reload');
    if (ev.type === 'lampBroken') { run.fx.impact(new THREE.Vector3(...ev.pos), new THREE.Vector3(0, 1, 0), 'wall'); audio.play('spitShot'); audio.play('spawn', { enemyType: 'wailer' }); run.shake = 0.15; }
    if (ev.type === 'lightning') run.flash = 1;
    if (ev.type === 'bossDying') run.dawn = 0.0001; // the Great Lamp relights: warm light floods the cavern
    if (ev.type === 'playerHit') { run.shake = 0.35; damageFeedback(ev); }
    if (ev.type === 'shells') fb.say('Buckshot +8', '#ffd08a');
    if (ev.type === 'brazierLit') fb.say('Brazier lit', '#ffd08a');
    if (ev.type === 'playerDead') {
      if (run.chapterIndex === -1) { save.best.endless = Math.max(save.best.endless || 0, run.game.score.score); persist(); }
      setTimeout(() => { setPaused(true); screens.showDeath?.(run.game); }, 600);
    }
    if (ev.type === 'levelComplete') onChapterComplete();
  }
}

// Where the blow came from, in the camera's frame.
const hitFrom = new THREE.Vector3();
function damageFeedback(ev) {
  const g = run.game;
  const src = g.enemies.find((e) => e.id === ev.by) || g.projectiles.find((p) => p.id === ev.by) || (ev.by === 'boss' ? g.boss : null);
  let angle = null;
  if (src?.pos) {
    hitFrom.set(src.pos[0], src.pos[1], src.pos[2]).applyMatrix4(camera.matrixWorldInverse);
    angle = Math.atan2(hitFrom.x, -hitFrom.z);
  }
  fb.damage(ev.dmg || 0, angle);
  if (ev.dmg >= 1) fb.say(`\u2212${Math.round(ev.dmg)} oz`, '#ff6a50', 700);
}

// An attack that landed on the cart while you were down is worth hearing about.
function blockedFeedback(events) {
  const attack = events.some((e) => e.type === 'claw' || (e.type === 'bossSweep' && !e.hit) || e.type === 'spitSplash');
  if (attack && run.game.player.duck >= 0.5) { audio.play('blocked'); fb.say('Blocked', '#8fb4d8', 600); run.shake = 0.1; }
}

function onChapterComplete() {
  const i = run.chapterIndex;
  if (i === -1) { save.best.endless = Math.max(save.best.endless || 0, run.game.score.score); persist(); setTimeout(() => { setPaused(true); screens.showResults?.(run.game, run.def, false); }, 1200); return; }
  const score = run.game.score.score;
  save.unlocked = Math.max(save.unlocked, Math.min(CHAPTERS.length, i + 2));
  const key = (hard ? 'hard:' : '') + run.def.id;
  save.best[key] = Math.max(save.best[key] || 0, score);
  if (i + 1 >= CHAPTERS.length) save.cleared = true;
  persist();
  const last = i + 1 >= CHAPTERS.length;
  setTimeout(() => {
    setPaused(true);
    const results = () => screens.showResults?.(run.game, run.def, !last);
    if (last && NOTICES.ending && screens.showNotice) screens.showNotice(NOTICES.ending, results, 'Read the ledger');
    else results();
  }, last ? 3500 : 1200);
}

// ---- lightning figures: silent Hollows on rooftops and at the street's edge, seen only in a flash ----
function setupFlashFigures(level) {
  import('./core/enemies.js').then(({ spawnEnemy }) => {
    if (!run || run.level !== level) return;
    const pts = level.points;
    const figs = [];
    for (let k = 0; k < 14; k++) {
      const idx = Math.floor((k + 0.5) / 14 * (pts.length - 2));
      const a = pts[idx], b = pts[idx + 1];
      const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz) || 1;
      const side = k % 2 ? 1 : -1;
      const lat = 3 + (k % 3) * 0.7; // in the street, in front of the houses
      figs.push({ ...spawnEnemy('flash' + k, 'hollow', { pos: [a[0] - dz / len * lat * side, a[1], a[2] + dx / len * lat * side], delay: 0 }), state: 'waiting', lit: true });
    }
    const acts = createActors(scene);
    acts.sync({ ...run.game, enemies: figs }, 0.016);
    const added = scene.children.slice(-figs.length);
    for (const c of added) c.visible = false;
    run.flashFigs = { acts, groups: added };
  });
}

// ---- chapter title card ----
const card = document.createElement('div');
card.className = 'lf-card';
uiRoot.appendChild(card);
function showCard(def, i) {
  card.innerHTML = '';
  const no = document.createElement('div'); no.className = 'lf-card-no'; no.textContent = i < 0 ? 'Score attack' : `Chapter ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][i] || i + 1}`;
  const name = document.createElement('div'); name.className = 'lf-card-name'; name.textContent = def.name;
  const sub = document.createElement('div'); sub.className = 'lf-card-sub'; sub.textContent = def.subtitle || '';
  card.append(no, name, sub);
  card.classList.remove('on'); void card.offsetWidth; card.classList.add('on');
  clearTimeout(showCard.t); showCard.t = setTimeout(() => card.classList.remove('on'), 3600);
}

// ---- floating kill scores (arcade feedback) ----
const popLayer = document.createElement('div');
popLayer.className = 'lf-pops';
uiRoot.appendChild(popLayer);
const popV = new THREE.Vector3();
function scorePop(ev, g) {
  const combo = g.score.combo || 1;
  const base = ev.headshot ? POINTS.headshot : POINTS.kill;
  popV.set(ev.pos[0], ev.pos[1] + 1.6, ev.pos[2]).project(camera);
  if (popV.z > 1) return;
  const el = document.createElement('div');
  el.className = 'lf-pop' + (ev.headshot ? ' lf-pop--head' : '');
  el.textContent = `+${base * combo}` + (combo > 1 ? `  \u00d7${combo}` : '');
  el.style.left = ((popV.x + 1) / 2 * innerWidth) + 'px';
  el.style.top = ((1 - popV.y) / 2 * innerHeight) + 'px';
  popLayer.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

// ---- camera ----
const tmpLook = new THREE.Vector3();
function placeCamera(dt) {
  const g = run.game;
  const p = G.playerPos(g);
  const bob = g.phase === 'riding' ? Math.sin(g.t * 9) * 0.025 : 0;
  camera.position.set(p[0], p[1] - 0.75 * g.player.duck + bob, p[2]);
  const target = cameraLook(g.rider, g.rail);
  tmpLook.set(target[0], target[1], target[2]);
  if (!run.look) run.look = tmpLook.clone();
  run.look.lerp(tmpLook, 1 - Math.exp(-dt * 4));
  camera.lookAt(run.look);
  // the view turns with the aim (about 24 degrees each way, 13 up and down), plus a recoil nudge
  const k = 1 - Math.exp(-dt * 14);
  run.aim ||= { x: 0, y: 0 };
  run.aim.x += (mouse.ndc.x - run.aim.x) * k;
  run.aim.y += (mouse.ndc.y - run.aim.y) * k;
  run.punch = Math.max(0, (run.punch || 0) - dt * 7);
  camera.rotateY(-run.aim.x * 0.42);
  camera.rotateX(run.aim.y * 0.23 + run.punch * run.punch * 0.018);
  if (run.shake > 0 && !settings.shake) run.shake = 0;
  if (run.shake > 0) {
    run.shake = Math.max(0, run.shake - dt);
    const s = run.shake * 0.08;
    camera.rotateZ((Math.random() - 0.5) * s);
    camera.rotateX((Math.random() - 0.5) * s);
  }
}

// ---- light-count padding ----
// three.js recompiles every material when the number of point lights changes (drops, braziers,
// lamps and hearts come and go), which froze the game for seconds. Keep the count constant with
// intensity-0 placeholders.
// The count comes from the quality setting; past it the nearest lit lights win and the rest are hidden.
const lightPads = [];
const culled = [];
const lightPos = new THREE.Vector3(), camPos = new THREE.Vector3();
function balanceLights() {
  for (const l of culled.splice(0)) l.visible = true;
  const found = [];
  camera.getWorldPosition(camPos);
  scene.traverseVisible((o) => {
    if (o.isPointLight && !o.userData.pad) found.push([o.intensity > 0 ? camPos.distanceTo(lightPos.setFromMatrixPosition(o.matrixWorld)) : 1e9, o]);
  });
  found.sort((x, y) => x[0] - y[0]);
  for (const [, l] of found.slice(quality.lights)) { l.visible = false; culled.push(l); }
  const need = Math.max(0, quality.lights - found.length);
  while (lightPads.length < need) {
    const l = new THREE.PointLight(0x000000, 0, 0.01);
    l.userData.pad = true;
    l.position.set(0, -500, 0);
    scene.add(l);
    lightPads.push(l);
  }
  while (lightPads.length > need) scene.remove(lightPads.pop());
}

// Compile every enemy type's shaders up front, so a first moth or Foreman doesn't stall the frame.
async function prewarm() {
  const { spawnEnemy } = await import('./core/enemies.js');
  const tmp = createActors(scene);
  const types = ['hollow', 'lurker', 'wailer', 'moth', 'lamplighter', 'foreman', 'shade'];
  const g = { ...run.game, enemies: types.map((t, i) => ({ ...spawnEnemy('warm-' + i, t, { pos: [0, -200, 0], delay: 0 }), state: 'approach', lit: true })) };
  const before = new Set(scene.children);
  try { tmp.sync(g, 0.016); balanceLights(); stage.renderer.compile(scene, camera); } catch (e) { console.warn('prewarm', e); }
  // Keep them (hidden): disposing would release the freshly compiled programs.
  const added = scene.children.filter((c) => !before.has(c) && !c.userData.pad);
  for (const c of added) c.visible = false;
  if (run) { run.warm = tmp; run.warmed = added; } else tmp.dispose();
}

// Compiling is not enough: GPU drivers finish a shader the first time it draws something, which
// froze the fight where a type first appeared. Draw one of each in front of the camera, unseen.
function drawOnce(objects = []) {
  const ahead = camera.getWorldDirection(new THREE.Vector3());
  const home = objects.map((o) => o.position.clone());
  const culled = [];
  objects.forEach((o, i) => {
    o.visible = true;
    o.position.copy(camera.position).addScaledVector(ahead, 4 + i * 0.5);
    o.traverse((m) => { if (m.isMesh && m.frustumCulled) { m.frustumCulled = false; culled.push(m); } });
  });
  balanceLights();
  stage.render(0);
  objects.forEach((o, i) => { o.visible = false; o.position.copy(home[i]); });
  for (const m of culled) m.frustumCulled = true;
}

// ---- loop ----
// One module throwing must not freeze the rest of the frame; log each failing module once.
const failed = new Set();
function safe(name, fn) {
  try { fn(); } catch (e) { if (!failed.has(name)) { failed.add(name); console.error(`[${name}]`, e); } }
}
let wasDucking = false, lastAmmo = PLAYER.maxAmmo, aimTick = 0;
function actionFeedback() {
  const p = run.game.player;
  if (input.duck !== wasDucking) { wasDucking = input.duck; audio.play(input.duck ? 'duckDown' : 'duckUp'); }
  const down = p.duck === 1;
  fb.reload(down && p.ammo < PLAYER.maxAmmo ? Math.min(1, p.duckHeld / PLAYER.reloadDelay) : null);
  if (p.ammo === PLAYER.maxAmmo && lastAmmo < PLAYER.maxAmmo && down) { audio.play('reload'); fb.say('Loaded', '#ffd08a', 700); }
  lastAmmo = p.ammo;
  fb.cover(down ? (p.ammo < PLAYER.maxAmmo ? 'In cover. Reloading' : 'In cover') : '');
  // the crosshair lights up when a shot would hit something
  if (++aimTick % 4 === 0) { const h = pick().hit; fb.target(!!h && !down); }
}

const STEP = 1 / 60;
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (run && !paused) {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 5) {
      input.duck = input.duckKey || input.duckMouse;
      const r = G.updateGame(run.game, STEP, input);
      run.game = r.game;
      input.flare = false;
      dispatch(r.events);
      blockedFeedback(r.events);
      acc -= STEP; steps++;
    }
    if (steps === 5) acc = 0;
    if (queued && run.game.player.cooldown <= 0) { queued = false; shoot(); }
    actionFeedback();
  }
  vmScene.visible = !!run; // no hands over the title backdrop
  if (!run && attract) safe('attract', () => updateAttract(dt));
  if (run) {
    const g = run.game;
    placeCamera(dt);
    safe('world', () => run.world.update(dt, g));
    safe('actors', () => run.actors.sync(g, dt));
    safe('fx', () => run.fx.sync(g, dt));
    safe('boss', () => run.bossView.sync(g, dt));
    safe('vm', () => vm.update(dt, g, mouse.ndc));
    if (lanternLight && run.def.set !== 'town') lanternLight.intensity *= 0.6; // claude: interiors are close; dimmer lamp
    if (lanternLight) { lanternLight.position.set(-0.45, 0.2 - 0.15 * g.player.duck, 0.55); vmGlow.intensity = lanternLight.intensity * 0.02; vmKey.intensity = g.player.oil > 0 ? 3 * Math.min(1, lanternLight.intensity / 50) : 0; } // claude: light from just behind the shoulder, no blow-out at arm's length
    cartWall.position.y = -1.1 + 0.62 * g.player.duck; cartWall.rotation.x = -0.15 + 0.1 * g.player.duck;
    if (vmCam.aspect !== camera.aspect) { vmCam.aspect = camera.aspect; vmCam.updateProjectionMatrix(); }
    hud.update(g, run.def);
    if (!paused) hints.update(g);
    const buck = g.player.buck || 0;
    if (buckEl.dataset.n !== String(buck)) { buckEl.dataset.n = String(buck); buckEl.textContent = buck ? `Buckshot · ${buck}` : ''; }
    audio.update(dt, g);
    run.flash = Math.max(0, (run.flash || 0) - dt * 4);
    if (run.flashFigs) { const on = run.flash > 0.35; for (const gr of run.flashFigs.groups) gr.visible = on; }
    if (run.dawn) {
      run.dawn = Math.min(1, run.dawn + dt / 5);
      if (!run.dawnLight) { run.dawnLight = new THREE.HemisphereLight(0xffc27a, 0x3a2410, 0); scene.add(run.dawnLight); }
      run.dawnLight.intensity = 2.2 * run.dawn * run.dawn;
      scene.fog.density = 0.045 * (1 - 0.7 * run.dawn);
    }
    stage.setPost({
      oil01: g.player.oil / 100,
      hurt01: Math.min(1, g.player.hurt / 0.6),
      flash01: run.flash,
      gutter01: isGuttering(g.player) ? 1 - g.player.oil / 25 : 0,
    });
  }
  balanceLights();
  adaptResolution(dt);
  stage.render(dt);
}

// Dynamic resolution: drop the pixel ratio when frames run long, raise it again when there is headroom.
// Ignores frames over 250 ms (tab switches, hidden pane).
let resAcc = 0, resN = 0;
function adaptResolution(dt) {
  if (dt > 0.25) return;
  resAcc += dt; resN++;
  if (resAcc < 2) return;
  const avg = resAcc / resN;
  resAcc = 0; resN = 0;
  const r = stage.renderer, pr = r.getPixelRatio();
  const max = Math.min(devicePixelRatio, quality.maxRatio), min = quality.minRatio;
  let next = pr;
  if (avg > 0.024 && pr > min) next = Math.max(min, pr - 0.15);
  else if (avg < 0.0145 && pr < max) next = Math.min(max, pr + 0.1);
  if (next !== pr) stage.resize(next);
  // Already at the lowest resolution and still slow: say why it feels heavy and what to do (once).
  else if (avg > 0.028 && run && !paused && settings.quality > 0 && !warnedSlow) {
    warnedSlow = true;
    fb.say('This machine is running slowly. Choose Graphics: Low in Settings (Esc)', '#ffd08a', 6000);
  }
}
let warnedSlow = false;
// Fetch and decode everything before the title, so no chapter waits on the network.
{
  let done = 0;
  const jobs = [
    ['lettering', Promise.all(["20px 'IM Fell English'", "italic 20px 'IM Fell English'", "20px 'IM Fell English SC'", "20px UnifrakturMaguntia"].map((f) => document.fonts.load(f)))],
    ['pictures', preloadTextures()],
    ['title', new Promise((res) => { const im = new Image(); im.onload = im.onerror = res; im.src = 'assets/ui/title_bg.jpg'; })],
    ['props', preloadModels()],
    ['sounds', audio.preload?.()],
  ];
  await progress(0.05, 'Filling the lamp');
  await Promise.all(jobs.map(([name, job]) => Promise.resolve(job).catch((e) => console.warn('preload', name, e)).then(() => progress(++done / jobs.length, 'Filling the lamp'))));
}
requestAnimationFrame(frame);
screens.showTitle?.();
startAttract();
loadEl.hidden = true;
window.__lf = { get run() { return run; }, startChapter, stage, vm, THREE, G, dispatch, hints, audio }; // debug handle // debug handle
