// Boot, fixed-step loop, chapter loading and event wiring. Input, picking and camera are in play/.
import * as THREE from 'three';
import * as G from './core/game.js';
import { CHAPEL_HAZE, MINE_HAZE } from './core/haze.js';
import { mulberry32 } from './core/rng.js';
import { threats } from './core/threats.js';
import { grabCues } from './core/grabshow.js';
import { createGrabShow } from './gfx/grabshow.js';
import { createRunawayShow } from './gfx/runawayshow.js';
import { createCongregation } from './gfx/congregation.js';
import { createPursuerView } from './gfx/pursuerview.js';
import { makeMoments, feedMoments, finisher, FINISH, PRAISE, BEAT_SOUND } from './core/moments.js';
import { compileChapter } from './core/levelgen.js';
import { snapshot, restore, checkpointAt } from './core/checkpoint.js';
import { BASE_FOV } from './core/framing.js';
import { lightTells } from './core/lighttells.js';
import { voiceCues } from './audio/voices.js';
import { createGamepad, nearTarget } from './play/gamepad.js';
import { install as installTouch } from './play/touch.js';
import { qualityFor } from './gfx/quality.js';
import { musicInput } from './audio/music.js';
import { frameStats, pickQuality } from './core/lagstats.js';
import { sampleRail } from './core/rail.js';
import { createCart } from './gfx/cart.js';
import { PLAYER, isGuttering } from './core/player.js';
import { createFeedback } from './ui/feedback.js';
import { tallyLines } from './core/tally.js';
import { preloadModels } from './gfx/props.js';
import { preloadBossMesh } from './gfx/bossmesh.js';
import { preloadTextures } from './gfx/grimetex.js';
import { CHAPTERS, migrateSave } from './data/chapters.js';
import { NOTICES } from './data/notices.js';
import { makeEndless } from './data/endless.js';
import { createHints } from './ui/hints.js';
import { flame, setFlame } from './ui/flame.js';
import { keepLamp, loadLamps } from './core/lamps.js';
import { aimLabel, dropMarks, showDropWords, countDropShot } from './core/aimlabel.js';
import { createDropMarks } from './ui/dropmarks.js';
import { createBoards } from './gfx/boards.js';
import { createBigLine } from './ui/bigline.js';
import { createGoal } from './ui/goal.js';
import { goalFor, goalMark } from './core/goals.js';
import { showsBigLine } from './core/boards.js';
import { POINTS } from './core/score.js';
import { createStage } from './gfx/stage.js';
import { buildWorld } from './gfx/world.js';
import { createProps } from './gfx/props.js';
import { createZoneOverlay } from './play/zones.js';
import { placeCamera as placeCam } from './play/camera.js';
import { createShooter } from './play/shoot.js';
import { createFlow } from './play/flow.js';
import { parseSettings, uiFactor } from './ui/settings.js';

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
const rankFor = await opt('./ui/screens.js', 'rankFor');
const createBossView = await opt('./gfx/boss.js', 'createBossView');
const createSetPieces = await opt('./gfx/setpieces.js', 'createSetPieces');
const createRing = await opt('./gfx/ring.js', 'createRing');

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
const phoneTier = qualityFor({ coarse: matchMedia('(pointer: coarse)').matches, dpr: devicePixelRatio, width: innerWidth });
const cart = createCart(vmCam);
const vmGlow = new THREE.PointLight(0xff8a2a, 0.5, 1.6, 2);
vmGlow.position.set(-0.2, -0.12, -0.42);
vmCam.add(vmGlow);
const lanternLight = vm.lanternLight;
if (lanternLight) {
  camera.add(lanternLight); lanternLight.position.set(-0.3, -0.15, -0.5);
  // Lantern shadows: Hollows throw long shadows up the walls (only actors cast; the world receives).
  stage.renderer.shadowMap.enabled = phoneTier.shadows;
  stage.renderer.shadowMap.type = THREE.PCFShadowMap;
  lanternLight.castShadow = phoneTier.shadows;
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
const hud = createHud(uiRoot, () => audio.play('flamesOut'));
const hints = createHints(uiRoot);
const fb = createFeedback(uiRoot);
const drops = createDropMarks(uiRoot);
const goal = createGoal(uiRoot); // B7
const dark = document.createElement('div'); // B8: the cart goes into the mine and the picture with it
dark.className = 'lf-dark';
uiRoot.prepend(dark);
const bigLine = createBigLine(uiRoot); // B10

const SAVE_KEY = 'lanternfall.save';
const save = migrateSave((() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } })());
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));

let hard = false; // the Hardened descent, unlocked after finishing
let run = null; // { chapterIndex, level, game, world, actors, fx, look, totalScore }
const mouse = { x: innerWidth / 2, y: innerHeight / 2, ndc: new THREE.Vector2() };
const input = { duck: false, duckKey: false, duckMouse: false, flare: false, shut: false };

const SETTINGS_KEY = 'lanternfall.settings';
const settings = parseSettings(localStorage.getItem(SETTINGS_KEY));
// Menus and HUD are drawn for a 720p window; grow them on bigger screens, times the player's text size.
function fitUi() { document.documentElement.style.setProperty('--lf-ui', uiFactor(innerWidth, innerHeight, settings.uiScale).toFixed(2)); }
addEventListener('resize', fitUi);
// Low / Medium / High. Every point light costs every pixel, so it is the biggest lever on weak GPUs.
const QUALITY = [
  { lights: 6, maxRatio: 0.55, minRatio: 0.45, bloom: 0 },
  { lights: 8, maxRatio: 1, minRatio: 0.7, bloom: 0.5 },
  { lights: 12, maxRatio: 1.5, minRatio: 0.7, bloom: 1 },
];
let quality = QUALITY[2];
const GRAPHICS_SET = 'lanternfall.graphicsSet'; // the player or the first-visit timing has chosen
function applySettings() {
  const q = phoneTier.tier === 'phone' ? phoneTier : QUALITY[settings.quality] || QUALITY[2];
  if (q !== quality) { quality = q; stage.setQuality(q); }
  audio.setVolume?.(settings.volume, settings.sfx);
  stage.setPost({ grain: settings.grain });
  vm.setHand?.(settings.hand);
  vm.setCalm?.(settings.calmFlash, settings.calmMotion);
  fb.options(settings);
  fitUi();
}
applySettings();

const screens = createScreens(uiRoot, {
  getSettings: () => settings,
  // notices of every chapter reached so far, plus the ending once the Lamp is lit
  getDocuments: () => [
    ...CHAPTERS.slice(0, save.unlocked).map((c) => ({ title: c.name, notice: NOTICES[c.id] })),
    ...(save.cleared ? [{ title: 'The Great Lamp burns', notice: NOTICES.ending }] : []),
  ].filter((d) => d.notice),
  onSliderSet: (key) => { if (key !== 'music') audio.play('shot'); }, // a sample of the loudest sound at the level just picked (music is already audible)
  setSetting: (k, v) => { if (k === 'quality') localStorage.setItem(GRAPHICS_SET, '1'); settings[k] = v; localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); applySettings(); },
  chapters: CHAPTERS.map(c => ({ id: c.id, name: c.name, subtitle: c.subtitle })),
  getSave: () => save,
  onStart: (i) => { hard = false; descend(i); },
  onStartHard: (i) => { hard = true; descend(i); }, onStartEndless: () => startEndless(),
  onResume: () => { grabMouse(); setPaused(false); },
  onRestart: () => (run.chapterIndex === -1 ? startEndless() : loadRun(run.chapterIndex)),
  onContinue: () => continueRun(),
  onQueue: () => grabMouse(), // B2: the click that will start the chapter
  onQuit: () => quitToTitle(),
  onNext: () => descend(Math.min(run.chapterIndex + 1, CHAPTERS.length - 1)),
});

const shooter = createShooter({
  get run() { return run; }, mouse, input, camera, audio, fb,
  dispatch: (events) => dispatch(events),
  refuse: (text, sound) => flow.refuse(text, sound),
  assist: () => touch?.assist(),
});
const { pick, pickTargets } = shooter;
let touch = null; // set below on phones and tablets
const pollPad = createGamepad({ input, confirm: () => screens.confirm(), near: padNear, paused: () => flow.paused, pause: () => flow.togglePause(), moveAim: (dx, dy) => flow.setAim(mouse.x + dx, mouse.y + dy), fire: () => shooter.shoot(), flare: () => flow.wantFlare() });
const flow = createFlow({ canvas, mouse, settings, input, audio, fb, hud, shooter, screens, get run() { return run; }, get loading() { return loading; } });
const { setPaused, grabMouse, setAim, startAim } = flow;
const playing = () => !!run && !loading && !flow.paused && run.game.phase !== 'dead' && run.game.phase !== 'complete' && !uiRoot.querySelector('.lf-scr-layer--on');
touch = installTouch({ camera, THREE, input, mouse, settings, flow, shooter, audio, near: padNear, playing, hasRun: () => !!run });
const placeCamera = (dt) => placeCam(run, dt, { camera, mouse, settings, turn: touch?.turn() });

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

// the countdown ring plus an invisible shootable ball at its centre (hit kind 'countdown')
// P2: a post by the rail whose flame is lit when the cart arrives (basic material: no new light, no recompile)
const POST = { g: null };
function lightLampPost(rd) {
  POST.g ||= { pole: new THREE.CylinderGeometry(0.04, 0.06, 1.7, 6), flame: new THREE.SphereGeometry(0.13, 8, 6), m1: new THREE.MeshBasicMaterial({ color: 0x3a2a1c }), m2: new THREE.MeshBasicMaterial({ color: 0xffb865 }) };
  const { pos, tangent } = sampleRail(run.game.rail, rd.u), side = 1.5;
  const grp = new THREE.Group();
  const fl = new THREE.Mesh(POST.g.flame, POST.g.m2); fl.position.set(0, 0.95, 0);
  grp.add(new THREE.Mesh(POST.g.pole, POST.g.m1), fl);
  grp.position.set(pos[0] - tangent[2] * side, pos[1] + 0.85, pos[2] + tangent[0] * side);
  scene.add(grp); (run.posts ||= []).push(grp);
}
function killRing(r) { if (!r) return; scene.remove(r.group); r.ball?.geometry.dispose(); r.ball?.material.dispose(); r.dispose(); }
function makeRing() {
  const r = createRing ? createRing() : null;
  if (!r) return null;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  ball.userData.hit = { kind: 'countdown', id: null };
  r.group.add(ball); r.ball = ball; scene.add(r.group);
  return r;
}

function teardown() {
  stopAttract(); audio.reset(); drops.update([], false); goal.clear(); dark.style.opacity = 0;
  if (!run) return;
  if (run.flashFigs) run.flashFigs.acts.dispose();
  for (const m of run.posts || []) scene.remove(m);
  run.world.dispose(); run.props.dispose(); run.actors.dispose(); run.fx.dispose(); run.bossView.dispose(); run.setPieces.dispose(); killRing(run.ring); run.grabShow?.dispose(); run.runawayShow?.dispose(); run.cong?.dispose(); run.pursuerView?.dispose(); run.boards.dispose(); bigLine.stop(); hud.life?.(false);
  if (run.dawnLight) scene.remove(run.dawnLight);
  if (run.warm) run.warm.dispose();
  run = null;
}

let fogLook = null, sky = null;
// F3: town sky dome, horizon colour to a darker top; one mesh, no light, follows the camera
function makeSky(scene) {
  const g = new THREE.SphereGeometry(300, 16, 8);
  const lo = new THREE.Color(0x24364c), hi = new THREE.Color(0x0b1420), c = new THREE.Color(), col = [];
  for (let i = 0; i < g.attributes.position.count; i++) { c.copy(lo).lerp(hi, Math.min(1, Math.max(0, g.attributes.position.getY(i) / 200))); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10; m.frustumCulled = false; scene.add(m);
  return m;
}
let runVariant = { i: null, v: 0 }; // A1: the set-up of this run's stops; a continue keeps it
function pickVariant(i, def, atStop, seed) {
  if (atStop > 0 && runVariant.i === i) return runVariant.v;
  const key = (hard ? 'hard:' : '') + def.id;
  return save.best[key] === undefined ? 0 : (mulberry32(seed ^ 0x5bd1e995)() * 4294967296) >>> 0;
}
function startChapter(i, oil = 100, atStop = 0, override = null, seed = (Date.now() & 0xffff) + i, keepScreens = false) {
  teardown();
  const def = override || CHAPTERS[i];
  const variant = i >= 0 ? pickVariant(i, def, atStop, seed) : 0;
  runVariant = { i, v: variant };
  const level = compileChapter(def, { variant });
  let game = G.makeGame(level, seed, oil, { hard, easy: !!settings.easy, lamps: loadLamps(save), lesson: def.id === 'gate' && !save.dropLesson && !hints.seen('drop') });
  const [s0, s1] = level.fork?.side || [1, 0]; // A3: a start at a side stop is on the side way
  if (atStop > 0) game = { ...game, route: atStop >= s0 && atStop <= s1 ? 'side' : 'main', rider: { u: Math.max(0, level.stops[atStop].u - 10 / game.rail.length), stopIndex: atStop, state: 'moving' } };
  const set = def.set;
  // F3: ambient colour, ambient, fog colour, fog density, the old near-black fog (a gutting lantern and a blackout pull back to it)
  const FLOODED = def.flooded ? [0x2a4a5a, 0.3, 0x16222a, 0.05, 0x05080a] : null;
  const LOOK = FLOODED || { town: [0x4a6a9a, 0.6, 0x24364c, 0.028, 0x0b1420], mine: [0x6a4a28, 0.35, MINE_HAZE.color, 0.04, MINE_HAZE.dark], chapel: [0x7a6238, 0.5, CHAPEL_HAZE.color, 0.035, CHAPEL_HAZE.dark], cavern: [0x3a6068, 0.5, 0x22404a, 0.03, 0x05090a] }[set] || [0x3a4660, 0.06, 0x05070a, 0.045, 0x05070a];
  fogLook = { d: LOOK[3], c: new THREE.Color(LOOK[2]), old: new THREE.Color(LOOK[4]), k: -1, tmp: new THREE.Color() };
  stage.setFog(LOOK[3], LOOK[2]);
  if (sky) { scene.remove(sky); sky.geometry.dispose(); sky = null; }
  if (set === 'town') sky = makeSky(scene);
  stage.setAmbient(LOOK[0], LOOK[1]);
  const houseSlots = [];
  const world = buildWorld(scene, level, set, { houseSlots });
  const props = createProps(scene, level, set, world.occluders, houseSlots);
  scene.traverse((o) => { if (o.isMesh && !o.castShadow) o.receiveShadow = true; });
  moments = makeMoments(); slowLeft = 0;
  moments = makeMoments(); // streaks of praise start over with each chapter and each retry
  run = { chapterIndex: i, def, level, game, world, props, actors: createActors(scene), fx: createFx(scene, camera), bossView: createBossView(scene), setPieces: createSetPieces(scene), ring: makeRing(), grabShow: createGrabShow(scene, camera), runawayShow: createRunawayShow(scene), cong: createCongregation(scene, props, def.set), boards: createBoards(scene, level.boards, level.litter), pursuerView: createPursuerView(scene), grabIds: new Set(), tells: {}, smoulderT: 0, look: null };
  if (!keepScreens) screens.hideAll?.();
  setPaused(false);
  if (atStop === 0 && !loading) showCard(def, i);
  if (level.outdoor) setupFlashFigures(level);
  // the finale's warm light exists from the start: adding a light mid-game recompiles every material
  run.dawnLight = new THREE.HemisphereLight(0xffc27a, 0x3a2410, 0);
  scene.add(run.dawnLight);
  run.warming = prewarm();
  // props arrive async: compile their materials (and shadow depth variants) as soon as they land
  props.ready?.then(() => { if (run && run.props === props) { balanceLights(); (stage.renderer.compileAsync || stage.renderer.compile).call(stage.renderer, scene, camera); } });
}

// ---- loading screen ----
const loadEl = document.getElementById('lf-load');
document.getElementById('lf-load-flame').appendChild(flame());
let loading = false;
const painted = () => new Promise((res) => { requestAnimationFrame(() => setTimeout(res, 0)); setTimeout(res, 100); });
async function progress(done) {
  setFlame(done);
  await painted();
}
// Build a chapter behind the loading screen, so nothing stalls once it is visible.
let contCount = 0, pendingCont = 0; // continues used this chapter; each lowers the best possible rank by a letter
async function loadRun(i, oil, atStop = 0, override, notice) {
  if (loading) return;
  loading = true;
  const fresh = showsBigLine({ id: CHAPTERS[i]?.id, atStop, retry: pendingCont > 0 }) && !override; // B10
  contCount = pendingCont; pendingCont = 0;
  if (!notice) grabMouse(); // still inside the click that asked for the chapter
  // With a notice up, the chapter builds behind it; "Go down" leaves it, to the bar if the build is not done.
  let ready = false, read = Promise.resolve(), gateBtn = null;
  try {
    loadEl.hidden = !!notice;
    if (notice) read = new Promise((done) => { gateBtn = screens.showNotice(notice, () => { grabMouse(); screens.hideAll(); loadEl.hidden = true; done(); }, 'Go down', true); });
    await progress(0.1); // the notice is painted before the heavy work starts
    startChapter(i, oil, atStop, override, undefined, !!notice);
    setPaused(true);
    await progress(0.4);
    await run.props.ready;
    balanceLights();
    await progress(0.6);
    await run.warming;
    placeCamera(0);
    await progress(0.8);
    await autoQuality();
    await stage.renderer.compileAsync(scene, camera);
    vm.warm?.(true);
    vmScene.visible = true;
    drawOnce(run.warmed);
    vm.warm?.(false);
    if (run.level.stops.some((s) => s.boss)) run.bossView.warm?.(drawOnce);
    await progress(1);
  } catch (e) { console.warn('loading', e); }
  ready = true; gateBtn?.enable?.();
  resAcc = resN = 0; // loading stalls say nothing about play
  await read;
  loadEl.hidden = true;
  loading = false;
  if (!run) return;
  setPaused(false);
  startAim(); // B1: straight ahead, not where the menu link was
  if (atStop === 0) showCard(run.def, run.chapterIndex);
  if (fresh) bigLine.start();
  if (picked) { fb.say(`Graphics: ${picked}. Change it in Settings (Esc)`, '#ffd08a', 5000); picked = null; }
}

// The chapter's period document is read while it loads.
function descend(i) {
  loadRun(i, undefined, 0, undefined, screens.showNotice && NOTICES[CHAPTERS[i].id]);
}

// The Endless descent: a generated mine run (chapter index -1), score attack, no continues.
function startEndless() {
  hard = false;
  loadRun(-1, 100, 0, makeEndless((Date.now() & 0xffff) ^ 0x5eed));
}

// P2: retry from the last lit lamp without rebuilding the world (the boss keeps the slow path: its view needs warming)
function retryHere() {
  const r = run, snap = r.checkpoint;
  for (const m of [r.actors, r.bossView, r.setPieces]) m.dispose(); // fx stays: re-creating it leaked 5 geometries a retry
  killRing(r.ring);
  Object.assign(r, { actors: createActors(scene), bossView: createBossView(scene), setPieces: createSetPieces(scene), ring: makeRing(), tells: {}, smoulderT: 0, look: null, voices: null, dawn: 0, lampOutSaid: false, flash: 0, shake: 0 });
  audio.reset();
  let g = restore(r.level, snap, (Date.now() & 0xffff) + r.chapterIndex, { hard, easy: !!settings.easy, lamps: loadLamps(save) });
  for (let i = 0; i < 120 && g.rider.state !== 'stopped'; i++) { const u = G.updateGame(g, STEP, { duck: false, view: viewCone() }); g = u.game; }
  r.game = g; contCount++; moments = makeMoments(); slowLeft = 0; acc = 0;
  const st = g.rail.stops?.[g.rider.stopIndex];
  camera.fov = g.phase === 'riding' || !st?.fov ? BASE_FOV : st.fov; camera.updateProjectionMatrix(); // the stop's own view from the first frame
  Object.assign(r, { punch: 0, ride: 0 });
  screens.hideAll?.(); setPaused(false);
  startAim(input); // B1: still inside the click, so the lock is granted
  placeCamera(0);
}

function continueRun() {
  if (run && run.chapterIndex === -1) return startEndless();
  if (run?.checkpoint && !run.level.stops[run.checkpoint.stopIndex]?.boss) return retryHere();
  const stopIdx = Math.max(0, run.game.rider.stopIndex);
  const atBoss = !!(run.level.stops[stopIdx] && run.level.stops[stopIdx].boss);
  pendingCont = contCount + 1;
  loadRun(run.chapterIndex, atBoss ? 100 : 60, stopIdx); // a full lamp for another try at the Wick-Mother
}

function quitToTitle() {
  teardown();
  setPaused(true);
  screens.showTitle?.();
  startAttract();
}

// ---- events ----
// every creature has a voice, heard from its side (audio/voices.js)
const ear = new THREE.Vector3(), earRight = new THREE.Vector3();
function creatureVoices(events, dt) {
  camera.getWorldPosition(ear);
  earRight.setFromMatrixColumn(camera.matrixWorld, 0);
  const r = voiceCues(run.voices || {}, run.game.enemies, events, { dt, view: { pos: ear.toArray(), right: earRight.toArray() } });
  run.voices = r.mem;
  for (const c of r.cues) audio.voice?.(c);
}
let moments = makeMoments(), slowLeft = 0, slowRate = 0.35; // moments.js beats: a stamp each, rare slow motion of the sim step only
function dispatch(events, dt = 0) {
  { const m = feedMoments(moments, events, run.game.t); moments = m.state; for (const b of m.moments) { fb.moment(b.stamp, PRAISE.has(b.kind) ? '#ffd08a' : undefined); audio.play(BEAT_SOUND[b.kind] || 'm_' + b.kind); if (b.slow) { slowLeft = Math.max(slowLeft, b.slow); slowRate = 0.35; } } }
  const last = finisher(events, run.game, settings.calmMotion); // J4
  safe('voices', () => creatureVoices(events, dt));
  for (const ev of events) {
    run.actors.onEvent(ev, run.game);
    run.bossView.onEvent(ev, run.game);
    run.fx.onEvent(ev, run.game);
    vm.onEvent(ev, run.game);
    hud.onEvent(ev, run.game);
    hints.onEvent(ev);
    if (ev.type === 'playerHit') { if (!bigLine.hit(!settings.hand)) bigLine.spill(!settings.hand); hud.bump?.(); } // B6: every blow is felt: oil off the lantern, the gauge jolts
    if (ev.type === 'oil' && showDropWords(save.oilShots)) { save.oilShots = countDropShot(save.oilShots); persist(); }
    audio.play(ev.type, ev);
    if (ev.type === 'find') fb.lore(ev.text, String(ev.id).startsWith('pickup-') ? '' : String(ev.id).startsWith('secret-') ? `Secret ${(run.game.secretsDone || []).length} of ${G.routeSecrets(run.game.level, run.game.routeSet ? run.game.route : null).length}` : `Finds ${run.game.finds}/${run.game.findsTotal}`);
    if (ev.type === 'bellRung') { // J3: the number, at the bell
      popV.set(ev.pos[0], ev.pos[1], ev.pos[2]).project(camera);
      if (popV.z < 1) fb.pop((popV.x + 1) / 2 * innerWidth, (1 - popV.y) / 2 * innerHeight, `+${ev.pts}`, '#ffd08a');
    }
    if (ev.type === 'stopGrade') { fb.stamp(ev.grade); fb.tally(tallyLines(ev)); }
    if (ev.type === 'untouched') { fb.moment('UNTOUCHED'); audio.play('untouched'); }
    if (ev.type === 'streakBroken') { audio.play('streakBroken'); fb.say(ev.lost > 1 ? ev.lost + ' wicks out' : 'The wick is out', '#ff9a7a', 1400); }
    if (ev.type === 'comboStep') uiRoot.querySelector('.lf-combo')?.animate([{ transform: 'scale(1.9) rotate(-6deg)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
    if (ev.type === 'comboBroken') fb.say('The count is broken', '#c9b49a', 800);
    if (ev.type === 'cue') fb.say({ rope: 'A load hangs on a fraying rope', barrel: 'Lamp oil. Burst it among them', lamp: 'A lamp on a chain. Shoot it down for light' }[ev.kind] ?? 'Above you! Shoot it', '#ffd08a', 1600);
    if (ev.type === 'spawn' && ev.id.startsWith?.('chase-') && !run.chaseSaid) { run.chaseSaid = true; fb.say('They are running alongside!', '#ffd08a', 1600); }
    if (ev.type === 'weakOpen') audio.play('cue');
    if (ev.type === 'weakDone') fb.say('She reels', '#ffd08a', 1200);
    if (ev.type === 'blast' && ev.count > 0) { fb.moment('BLAST x' + ev.count); run.shake = 0.5; }
    if (ev.type === 'barrelHint') fb.say('SHOOT THE BARREL', '#ffd08a', 2600);
    if (ev.type === 'barrelBurst') { audio.play('buckBoom'); run.shake = 0.3; }
    if (ev.type === 'duelStill') fb.say('One of them waits. Hold your fire until the bell', '#ffd08a', 2200);
    if (ev.type === 'duelBell') fb.say('Now!', '#ffd08a', 800);
    if (ev.type === 'duelFoul') fb.say('Too soon', '#ff9a7a', 1200);
    if (ev.type === 'escortStart') fb.say('They are after the Lamplighter. Keep them off him', '#ffd08a', 2400);
    if (ev.type === 'lampGift') { fb.say('\u201cTake it, lampbearer. Keep your light.\u201d', '#ffd08a', 3200); audio.play('countSave'); }
    if (ev.type === 'lampOut') { fb.say(ev.by === 'you' ? 'YOU PUT OUT HIS LIGHT' : 'THEY PUT OUT HIS LIGHT', '#ff9a7a', 2600); if (ev.by !== 'you') audio.play('innocentHit'); }
    if (ev.type === 'pursuerStart') fb.say('Something is coming up behind the cart. Shoot its eyes', '#ffd08a', 2600);
    if (ev.type === 'pursuerDull') fb.say('Only an open eye hurts it', '#c9b49a', 900);
    if (ev.type === 'pursuerBite') fb.say('It has the cart', '#ff9a7a', 1200);
    if (ev.type === 'grab') fb.say('It has hold of the cart! Shoot it, or flare (Q)', '#ffd08a', 2000);
    for (const c of grabCues([ev], run.grabIds)) { audio.play(c.type); run.shake = Math.max(run.shake || 0, c.type === 'grabGulp' ? 0.25 : 0.35); if (c.type === 'grabGulp') fb.say('It drank your oil', '#ff9a7a', 1400); }
    if (ev.type === 'setFail' || ev.type === 'crush') run.shake = Math.max(run.shake || 0, 0.2);
    if (ev.type === 'beamHit') { fb.blind('dark', 1000); fb.say('The beam took the lantern', '#ff9a7a', 1200); }
    if (ev.type === 'rubble') { fb.blind(ev.side, ev.secs * 1000); fb.say('Rubble in your eyes', '#ff9a7a', 1200); }
    if (ev.type === 'beamWarn') fb.say('DUCK!', '#ffd08a', 1100, 96); // the one order that cannot be missed
    if (ev.type === 'stopStart') { const words = goalFor(run.level.stops[ev.index]); if (words) { goal.say(words); audio.play('goalBell'); } }
    if (ev.type === 'stopClear' || ev.type === 'timeout') goal.clear();
    if (ev.type === 'behind') { goal.say('BEHIND YOU'); audio.play('pursuerStart'); }
    if (ev.type === 'brazierLit') run.world.setBrazierLit(ev.id);
    if (ev.type === 'ripple') run.world.ripple?.(ev.pos);
    if (ev.type === 'killed' && ev.pos) scorePop(ev, run.game);
    if (ev.type === 'shot' && ev.lever) { audio.play('buckBoom'); setTimeout(() => audio.play('leverCock'), 350); run.shake = Math.max(run.shake || 0, 0.1); }
    if (ev.type === 'shot' && ev.buck) { setTimeout(() => audio.play('shot'), 25); audio.play('buckBoom'); run.shake = Math.max(run.shake || 0, 0.12); }
    if (ev.type === 'lampBroken') { run.fx.impact(new THREE.Vector3(...ev.pos), new THREE.Vector3(0, 1, 0), 'wall'); audio.play('spitShot'); audio.play('wail'); run.shake = 0.15; }
    if (ev.type === 'lightning') run.flash = 1;
    if (ev.type === 'bossDying') run.dawn = 0.0001; // the Great Lamp relights: warm light floods the cavern
    if (ev.type === 'playerHit') { run.shake = 0.35; damageFeedback(ev); }
    if (ev.type === 'gunTaken') { audio.play('gunTaken'); fb.say(ev.gun === 'lever' ? `RIFLE. ${ev.total} ROUNDS` : `SHOTGUN. ${ev.total} SHELLS`, '#ffd08a', 2400, true); }
    if (ev.type === 'gunEmpty') { audio.play('gunEmpty'); fb.say(ev.gun === 'lever' ? 'RIFLE EMPTY' : 'SHOTGUN EMPTY', '#ff8a6a', 1800, true); }
    if (ev.type === 'cleanWork') { audio.play('cleanWork'); fb.say(`CLEAN WORK: +${ev.n} ${ev.gun === 'lever' ? 'ROUNDS' : 'SHELLS'}`, '#ffd08a', 2000, true); }
    if (ev.type === 'looseRounds') { audio.play('reload'); fb.say(`+${ev.n} ${ev.gun === 'lever' ? 'ROUNDS' : 'SHELLS'}`, '#ffd08a', 1500); }
    if (ev.type === 'brazierLit') fb.say('Brazier lit', '#ffd08a');
    if (ev.type === 'switch') fb.say('Low street. The cart turns off.', '#ffd08a', 2600, true);
    if (ev.type === 'playerDead') {
      if (run.chapterIndex === -1) { save.best.endless = Math.max(save.best.endless || 0, run.game.score.score); persist(); }
      setTimeout(() => { setPaused(true); screens.showDeath?.(run.game); }, 600);
    }
    if (ev.type === 'levelComplete') onChapterComplete();
  }
  if (last) { slowLeft = Math.max(slowLeft, last); slowRate = FINISH.rate; audio.play('finisher'); }
}

// Where the blow came from, in the camera's frame.
const hitFrom = new THREE.Vector3();
function damageFeedback(ev) {
  const g = run.game;
  const src = g.enemies.find((e) => e.id === ev.by) || g.projectiles.find((p) => p.id === ev.by) || (ev.by === 'boss' ? g.boss : ev);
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
  save.lamps = keepLamp(loadLamps(save), run.def.id, run.game.lampKept); // E4
  // C1: the saved rank is capped by the continues used in this run (each costs a letter)
  const ro = 'SABCD', rk = (save.ranks ||= {}), letter = rankFor ? rankFor(score, contCount) : null;
  if (letter && (!rk[key] || ro.indexOf(letter) < ro.indexOf(rk[key]))) rk[key] = letter;
  if (i + 1 >= CHAPTERS.length) save.cleared = true;
  // save v2: best grade of every stop and longest run of kills, per chapter (v1 saves only lack the fields)
  save.v = 3;
  { const sk = (save.skill ||= {})[key] || {}, st = run.game.streak || {}; // P7b: fewest hits, longest untouched run, the black seal
    sk.hits = sk.hits === undefined ? (st.hits || 0) : Math.min(sk.hits, st.hits || 0); sk.streak = Math.max(sk.streak || 0, st.best || 0); save.skill[key] = sk;
    if (!(st.hits > 0) && !contCount) (save.seals ||= {})[key] = true; }
  const order = 'SABCD', old = (save.grades ||= {})[key] || [];
  save.grades[key] = (run.game.grades || []).map((g, n) => (old[n] && order.indexOf(old[n]) < order.indexOf(g) ? old[n] : g));
  (save.combo ||= {})[key] = Math.max(save.combo[key] || 0, run.game.score.bestStreak || 0);
  persist();
  const last = i + 1 >= CHAPTERS.length;
  setTimeout(() => {
    setPaused(true);
    const results = () => screens.showResults?.({ ...run.game, continues: contCount, savedSkill: save.skill?.[key], savedBest: save.best[key], savedCombo: save.combo?.[key], shaft: i + 1, shafts: CHAPTERS.length }, run.def, !last);
    if (last && NOTICES.ending && screens.showNotice) screens.showNotice(NOTICES.ending, results, 'Read the ledger');
    else results();
  }, last ? 3500 : 1200);
}

// ---- what light is doing to each enemy, shown and heard (core/lighttells.js) ----
const tellAt = new THREE.Vector3();
const smokeAt = (type) => (type === 'lurker' ? 0.45 : 1.25);
function lightTell(g, dt) {
  const res = lightTells(run.tells, g.enemies, { dt, guttering: isGuttering(g.player) });
  run.tells = res.mem;
  let heard = false; // a crowd stepping into the light is one sizzle, not twelve
  for (const ev of res.events) {
    const state = res.mem[ev.id].state;
    tellAt.fromArray(ev.pos).applyMatrix4(camera.matrixWorldInverse);
    const pan = tellAt.x / (tellAt.length() || 1);
    if (ev.kind === 'caught') {
      run.fx.smoulder?.(ev.pos, state, true, smokeAt(ev.type));
      hints.onEvent({ type: 'caught', kind: state });
      if (!heard) audio.play(state === 'frozen' ? 'freezeHiss' : 'sear', { pan });
      heard = true;
    } else audio.play(ev.kind === 'rush' ? 'rush' : 'unsear', { pan });
  }
  run.smoulderT += dt;
  if (run.smoulderT < 0.08) return;
  run.smoulderT = 0;
  for (const e of g.enemies) {
    const state = run.tells[e.id]?.state;
    if (state === 'slowed' || state === 'frozen') run.fx.smoulder?.(e.pos, state, false, smokeAt(e.type));
  }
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
    const before = new Set(scene.children);
    const acts = createActors(scene);
    acts.sync({ ...run.game, enemies: figs }, 0.016);
    const added = scene.children.filter((c) => !before.has(c)); // only the figures: a tail slice once hid whatever else stood last (B10's boards)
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

// First visit: time this chapter's scene and pick the graphics level, behind the loading screen.
async function autoQuality() {
  // a saved Low or Medium from before this existed was the player's own choice
  if (phoneTier.tier === 'phone' || localStorage.getItem(GRAPHICS_SET) || document.hidden || settings.quality < 2) return;
  const gl = stage.renderer.getContext(), px = new Uint8Array(4), costs = [];
  for (let q = 2; q > 0; q--) {
    settings.quality = q; applySettings(); stage.resize(); balanceLights();
    await stage.renderer.compileAsync(scene, camera);
    const ms = [];
    for (let i = 0; i < 28; i++) { const a = performance.now(); stage.render(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - a); }
    costs[q] = frameStats(ms.slice(8)).median; // the first draws still finish shaders
    if (pickQuality(costs) === q) break;
  }
  settings.quality = pickQuality(costs); applySettings(); stage.resize();
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  localStorage.setItem(GRAPHICS_SET, '1');
  picked = ['Low', 'Medium', 'High'][settings.quality];
}
let picked = null; // level chosen by the timing, told to the player once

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
    if (o.isPointLight && !o.userData.pad) found.push([o.castShadow ? -1 : o.intensity > 0 ? camPos.distanceTo(lightPos.setFromMatrixPosition(o.matrixWorld)) : 1e9, o]);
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
  const { spawnEnemy, ENEMY_TYPES } = await import('./core/enemies.js');
  const tmp = createActors(scene);
  const types = Object.keys(ENEMY_TYPES);
  const g = { ...run.game, enemies: types.map((t, i) => ({ ...spawnEnemy('warm-' + i, t, { pos: [0, -200, 0], delay: 0 }), state: 'approach', lit: true })) };
  const before = new Set(scene.children);
  try { tmp.sync(g, 0.016); balanceLights(); stage.renderer.compile(scene, camera); } catch (e) { console.warn('prewarm', e); }
  // Keep them (hidden): disposing would release the freshly compiled programs.
  const added = scene.children.filter((c) => !before.has(c) && !c.userData.pad);
  for (const c of added) c.visible = false;
  if (run) { run.warm = tmp; run.warmed = added.concat(run.setPieces.warm ?? []); } else tmp.dispose();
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

function musicIn() { return musicInput(run?.game, run?.def.set); } // what the score should be doing right now (audio/music.js)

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
  if (++aimTick % 8 === 0) {
    const h = pick(mouse.ndc, true).hit, friend = h?.kind === 'enemy' && run.game.enemies.some((e) => e.id === h.id && e.type === 'lamplighter' && e.state !== 'snuffed');
    fb.target(down || friend ? null : aimLabel(h, run.game)); fb.friend(friend);
  }
}

// B4: the ring and words at each oil drop, where it is on screen
const dropV = new THREE.Vector3();
function markDrops() {
  const L = run.level, len = run.game.rail.length;
  dark.style.opacity = L.mouth ? Math.min(1, Math.max(0, (run.game.rider.u * len - (len - L.tail - 5)) / 4.5)) : 0;
  const marks = [];
  for (const m of flow.paused || run.game.phase === 'dead' ? [] : dropMarks(run.game.projectiles)) {
    dropV.fromArray(m.pos).project(camera);
    if (dropV.z < 1) marks.push({ ...m, x: (dropV.x + 1) / 2 * innerWidth, y: (1 - dropV.y) / 2 * innerHeight });
  }
  drops.update(marks, showDropWords(save.oilShots));
  const thing = flow.paused ? null : goalMark(run.game);
  if (thing) dropV.fromArray(thing).project(camera);
  goal.mark(thing && dropV.z < 1 ? { x: (dropV.x + 1) / 2 * innerWidth, y: (1 - dropV.y) / 2 * innerHeight } : null);
}

// What the player can see: the camera's heading and half its horizontal field of view.
const viewDir = new THREE.Vector3();
function viewCone() {
  camera.getWorldDirection(viewDir);
  return { fwd: viewDir.toArray(), half: Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) };
}
// edge marks for enemies about to strike from outside the view, and a sound when a new wind-up starts there
let heard = new Set();
function warnThreats() {
  const list = threats(run.game.enemies, viewCone(), G.playerPos(run.game));
  fb.edges(list);
  if (run.game.enemies.some((e) => e.alive && e.state === 'windup')) fb.tallyOff(); // J2: the grade never hides an attack
  for (const t of list) if (t.reason === 'windup' && !heard.has(t.id)) audio.play('threat', { pan: Math.sin(t.angle) });
  heard = new Set(list.filter((t) => t.reason === 'windup').map((t) => t.id));
}
const STEP = 1 / 60;
let acc = 0, last = performance.now();
let manual = false; // tools/lagtest.js drives tick() itself
function frame(now) {
  requestAnimationFrame(frame);
  if (!manual) tick(now);
}
const padRay = new THREE.Raycaster();
function padNear() { // the aim is within 4 degrees of a live enemy: the stick slows down
  if (!run) return false;
  padRay.setFromCamera(mouse.ndc, camera);
  const o = padRay.ray.origin, d = padRay.ray.direction;
  return nearTarget([o.x, o.y, o.z], [d.x, d.y, d.z], (run.game.enemies || []).filter((e) => e.alive && e.state !== 'waiting').map((e) => [e.pos[0], e.pos[1] + 1, e.pos[2]]));
}
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  try { pollPad(dt); } catch (e) { /* a bad pad must never stop the frame */ }
  if (run && !flow.paused) {
    if (slowLeft > 0) slowLeft -= dt;
    acc += slowLeft > 0 ? dt * slowRate : dt;
    let steps = 0;
    while (acc >= STEP && steps < 5) {
      input.duck = input.duckKey || input.duckMouse || !!input.duckPad || !!input.duckTouch;
      input.shut = !!(input.shutKey || input.shutTouch);
      input.view = viewCone();
      const r = G.updateGame(run.game, STEP, input);
      run.game = r.game;
      input.flare = false;
      dispatch(r.events, STEP);
      blockedFeedback(r.events);
      const rd = run.game.rider;
      const passed = r.events.some((e) => e.type === 'passLamp');
      if ((rd.state === 'stopped' || passed) && run.cpIndex !== rd.stopIndex && checkpointAt(run.level, rd.stopIndex) && run.game.phase !== 'dead') { // P2: the cart arrives at a lit lamp
        run.cpIndex = rd.stopIndex; run.checkpoint = snapshot(run.game); lightLampPost(rd);
        if (rd.stopIndex > 0) { fb.say('Lamp lit. You will wake here.', '#ffd08a', 2200); if (passed) audio.play('goalBell'); }
      }
      if (run.game.lesson && run.game.dropped && !save.dropLesson) { save.dropLesson = true; persist(); } // the first drop holds the game still once per save
      acc -= STEP; steps++;
    }
    if (steps === 5) acc = 0;
    if (shooter.queued && run.game.player.cooldown <= 0) { shooter.queued = false; shooter.shoot(); }
    actionFeedback();
    warnThreats();
  }
  touch?.update();
  vmScene.visible = !!run; // no hands over the title backdrop
  safe('music', () => audio.music?.(musicIn(), dt, settings.music));
  if (!run && attract) safe('attract', () => updateAttract(dt));
  if (run) {
    const g = run.game;
    placeCamera(dt);
    safe('world', () => { if (run.world.update(dt, g, settings.calmFlash)) audio.play('doorBang'); });
    safe('props', () => { if (run.props.update?.(dt, g) === 'slam') { audio.play('doorBang'); audio.play('crash'); run.shake = Math.max(run.shake || 0, 0.4); } });
    safe('actors', () => run.actors.sync(g, dt));
    safe('fx', () => run.fx.sync(g, dt));
    safe('boss', () => run.bossView.sync(g, dt));
    safe('pieces', () => run.setPieces.sync(g, dt));
    safe('cong', () => run.cong?.update(g, dt, camera));
    safe('runawayshow', () => run.runawayShow?.update(g, dt, run.fx));
    safe('grabshow', () => run.grabShow?.update(g, dt, run.actors));
    safe('pursuer', () => run.pursuerView?.sync(g, dt));
    safe('ring', () => { // real countdowns first; else the ring shows the grabber / duel / falling-sign windups (display only)
      if (!run.ring) return;
      let c = (g.counts || []).find((x) => x.state === 'active') || null;
      const ra = g.runaway && g.runaway.state === 'run' ? g.runaway : null;
      if (!c && ra) { // the brake lever rides with the cart, 0.9 right, 0.7 up, 2 ahead of the eye
        const p = new THREE.Vector3(0.9, 0.7 - 0.6 - 1.6, -2).applyQuaternion(camera.quaternion).add(camera.position);
        c = { state: 'active', kind: 'brake', id: 'brake', need: ra.need - ra.hits, hits: 1, jam: 0, time: ra.time, left: ra.time - ra.t, pos: [p.x, p.y, p.z] };
      }
      if (c) { run.ring.ball.userData.hit.id = c.id; run.ring.ball.userData.hit.kind = c.kind === 'brake' ? 'brake' : 'countdown'; }
      else {
        const e = g.enemies.find((x) => x.alive && x.state === 'windup' && (x.type === 'grabber' || x.type === 'duelist'));
        const f = (g.pieces || []).find((x) => x.kind === 'falling' && x.state === 'tell');
        const base = { state: 'active', need: 1, hits: 1, jam: 0 };
        if (e) { const time = e.type === 'grabber' ? 3.5 : 1.6; c = { ...base, kind: e.type, time, left: time * (1 - e.windup), pos: e.pos }; }
        else if (f) c = { ...base, kind: 'sign', time: f.tell, left: f.tell - f.t, pos: f.pos };
      }
      run.ring.ball.scale.setScalar(c && c.id ? 1 : 0);
      run.ring.update(c, camera, g.t);
    });
    safe('vm', () => vm.update(dt, g, mouse.ndc));
    if (lanternLight && run.def.set !== 'town') lanternLight.intensity *= 0.6; // claude: interiors are close; dimmer lamp
    const shout = bigLine.update(flow.paused ? 0 : dt, settings.calmFlash); // B10: the lamp flares and the gauge swells with the line
    hud.life?.(shout > 0, settings.calmFlash);
    if (lanternLight && shout > 0) lanternLight.intensity *= 1 + 1.6 * Math.max(0, shout - 0.6);
    if (lanternLight) { lanternLight.position.set(settings.hand ? 0.45 : -0.45, 0.2 - 0.15 * g.player.duck, 0.55); vmGlow.intensity = lanternLight.intensity * 0.02; vmKey.intensity = g.player.oil > 0 && !g.player.shut ? 3 * Math.min(1, lanternLight.intensity / 50) : 0; } // claude: light from just behind the shoulder, no blow-out at arm's length
    safe('cart', () => cart.update(run.aim, touch?.turn() ?? settings.turn, g.player.duck, run.sway?.roll));
    if (vmCam.aspect !== camera.aspect) { vmCam.aspect = camera.aspect; vmCam.updateProjectionMatrix(); }
    hud.update(g, run.def);
    safe('drops', markDrops);
    if (!flow.paused) hints.update(g);
    if (!flow.paused) lightTell(g, dt);
    if (!!g.player.shut !== !!run.wasShut) { run.wasShut = !!g.player.shut; audio.play('shutter'); }
    if (run.wasShut && g.player.breath === 0 && !run.outOfBreath) fb.say('You gasp. They hear you.', '#ff6a50', 1400);
    run.outOfBreath = run.wasShut && g.player.breath === 0;
    if (fogLook) { // F3: haze base; low oil and dark pull it back to near-black so a gutting lantern still closes the world
      const [d0, d1] = g.level.dark || [0, 0], base = d0 + (d1 - d0) * g.rider.u;
      const k = Math.max(Math.min(1, Math.max(0, (35 - g.player.oil) / 35)), Math.min(1, Math.max(0, (g.player.dark || 0) - base) * 2)); // only darkness above the level's own
      if (Math.abs(k - fogLook.k) > 0.01) { fogLook.k = k; fogLook.tmp.copy(fogLook.c).lerp(fogLook.old, k); stage.setFog(fogLook.d * (1 + 0.6 * k), fogLook.tmp); if (sky) sky.visible = k < 0.5; }
    }
    if (sky) sky.position.copy(camera.position);
    if (g.player.darkT > 0 && !run.lampOutSaid) { run.lampOutSaid = true; fb.say('The lamp is out. Shoot a drop of oil', '#ff9a7a', 2200); audio.loop('heartbeat', true, 1); }
    if (!(g.player.darkT > 0)) run.lampOutSaid = false;
    audio.update(dt, g);
    run.flash = Math.max(0, (run.flash || 0) - dt * 4);
    if (run.flashFigs) { const on = run.flash > 0.35; for (const gr of run.flashFigs.groups) gr.visible = on; }
    if (run.dawn) {
      run.dawn = Math.min(1, run.dawn + dt / 5);
      run.dawnLight.intensity = 2.2 * run.dawn * run.dawn;
      scene.fog.density = (fogLook ? fogLook.d : 0.045) * (1 - 0.7 * run.dawn);
    }
    stage.setPost({
      oil01: g.player.snuffed ? Math.min(g.player.oil / 100, 0.08) : g.player.oil / 100, // snuffed: the vignette closes
      hurt01: Math.min(1, g.player.hurt / 0.6),
      flash01: run.flash * (settings.calmFlash ? 0.2 : 1),
      gutter01: isGuttering(g.player) ? 1 - g.player.oil / 25 : 0,
    });
  }
  if (zones && run) { scene.updateMatrixWorld(); zones.update(pickTargets()); }
  balanceLights();
  adaptResolution(dt);
  stage.render(dt);
}

let zones = null;
function showZones(on) {
  if (on) zones ||= createZoneOverlay(scene);
  else { zones?.dispose(); zones = null; }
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
  else if (avg > 0.028 && run && !flow.paused && settings.quality > 0 && !warnedSlow) {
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
    ['wick-mother', preloadBossMesh().catch(() => {})], // missing model: the procedural body stays
    ['sounds', audio.preload?.()],
  ];
  await progress(0.05);
  await Promise.all(jobs.map(([name, job]) => Promise.resolve(job).catch((e) => console.warn('preload', name, e)).then(() => progress(++done / jobs.length))));
}
requestAnimationFrame(frame);
screens.showTitle?.();
startAttract();
loadEl.hidden = true;
window.__lf = { screens, get touch() { return touch; }, get run() { return run; }, mods: { createActors, createFx, createBossView, createSetPieces, makeRing }, scene, startChapter, loadRun, continueRun, step(ms) { manual = true; tick(last + ms); }, resume() { manual = false; last = performance.now(); }, stage, vm, THREE, G, dispatch, hints, audio, pick, pickTargets, shoot: () => shooter.shoot(), placeCamera, mouse, setPaused, zones: showZones }; // debug handle
