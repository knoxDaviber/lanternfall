// Picking and shooting: the crosshair ray, buckshot spread, and what each trigger pull shows.
import * as THREE from 'three';
import * as G from '../core/game.js';
import { classifyShot } from '../ui/feedback.js';

export function createShooter(ctx) {
  const { mouse, input, camera, audio, fb, dispatch, refuse } = ctx;
  const raycaster = new THREE.Raycaster();
  raycaster.far = 80;

  const pickTargets = () => [...ctx.run.world.occluders, ...ctx.run.actors.pickables(), ...ctx.run.fx.pickables(), ...ctx.run.bossView.pickables(), ...ctx.run.setPieces.pickables()];
  function pick(ndc = mouse.ndc) {
    raycaster.setFromCamera(ndc, camera);
    const targets = pickTargets();
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length) return { hit: null, point: null, normal: null };
    const h = hits[0];
    let o = h.object, data = null;
    while (o && !data) { data = o.userData?.hit ?? null; o = o.parent; }
    const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const aim = { point: h.point.toArray(), dir: raycaster.ray.direction.toArray() };
    return { hit: data, point: h.point, normal, wall: !data, aim };
  }

  // Buckshot: a 9-ray spread around the crosshair, resolved as one trigger pull.
  const SPREAD = [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.05], [0, -0.05], [0.03, 0.035], [-0.03, 0.035], [0.03, -0.035], [-0.03, -0.035]];
  function shootSpread() {
    const base = mouse.ndc.clone();
    const hits = [], marks = [], aims = [];
    for (const [dx, dy] of SPREAD) {
      mouse.ndc.set(base.x + dx, base.y + dy);
      const r = pick();
      hits.push(r.hit); aims.push(r.aim);
      if (r.point) marks.push(r);
    }
    mouse.ndc.copy(base);
    const res = G.fireSpread(ctx.run.game, hits, aims);
    ctx.run.game = res.game;
    if (res.events.some((e) => e.type === 'shot')) for (const r of marks) ctx.run.fx.impact(r.point, r.normal, r.hit ? r.hit.kind : 'wall');
    dispatch(res.events);
    shotFeedback(res.events, marks.length > 0);
  }

  function shotFeedback(events, struckSomething) {
    const r = classifyShot(events);
    if (!r) return;
    fb.kick();
    fb.marker(r.kind);
    ctx.run.punch = events.some((e) => e.buck) ? 1.6 : 1; // camera recoil, harder for buckshot
    if (r.text) fb.say(r.text, '#e8dfce', r.kind === 'bad' || r.kind === 'blocked' ? 1700 : 800);
    const sound = { hit: 'hit', kill: 'killConfirm', head: 'headshotDing', blocked: 'blocked', miss: struckSomething ? 'wallHit' : 'whizz' }[r.kind];
    if (sound) audio.play(events.some((e) => e.type === 'passThrough') ? 'noEffect' : sound);
    // the bullet landing: wet on a head, a thud through cloth on a body
    if (r.zone) audio.play(r.zone === 'head' ? 'hitFlesh' : 'hitCloth');
  }

  function shoot() {
    const p = ctx.run.game.player;
    if (p.duck > 0 || input.duckKey || input.duckMouse) return refuse(p.duck > 0.5 ? 'Stand up to fire' : '');
    if (p.cooldown > 0 && p.ammo > 0) { api.queued = true; return; }
    if (p.ammo === 0 && !(p.buck > 0)) return refuse('Empty. Hold Space to reload', 'dryFire');
    if ((ctx.run.game.player.buck || 0) > 0) return shootSpread();
    const { hit, point, normal, aim } = pick();
    const r = G.fire(ctx.run.game, hit, aim);
    const before = ctx.run.game.score.score;
    ctx.run.game = r.game;
    if (r.events.some(e => e.type === 'shot') && point) {
      ctx.run.fx.impact(point, normal, hit ? hit.kind : 'wall');
    }
    dispatch(r.events);
    shotFeedback(r.events, !!point);
    if (r.events.some((e) => e.type === 'killed' && e.headshot)) {
      const v = point.clone().project(camera);
      fb.pop((v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight, '+' + (r.game.score.score - before));
    }
  }

  // queued: a click that lands during the hammer's recovery fires as soon as it can
  const api = { pick, pickTargets, shoot, queued: false };
  return api;
}
