// Picking and shooting: the crosshair ray, buckshot spread, and what each trigger pull shows.
import * as THREE from 'three';
import * as G from '../core/game.js';
import { classifyShot } from '../ui/feedback.js';
import { shotNote } from '../ui/shotnote.js';
import { bakeSkinned } from './skinbake.js';

export function createShooter(ctx) {
  const { mouse, input, camera, audio, fb, dispatch, refuse } = ctx;
  const raycaster = new THREE.Raycaster();
  raycaster.far = 80;

  const pickTargets = () => [...ctx.run.world.occluders, ...ctx.run.actors.pickables(), ...ctx.run.fx.pickables(), ...ctx.run.bossView.pickables(), ...ctx.run.setPieces.pickables(), ...(ctx.run.pursuerView?.pickables() ?? []), ...(ctx.run.ring ? [ctx.run.ring.ball] : [])];

  // What the player sees counts, not only the hit proxies: an enemy's visible meshes are shootable too
  // (playtest: whole Hollows shot without a hit). Proxies still decide the zone, so a ray through the
  // head proxy anywhere along the creature is a headshot. Skinned meshes are posed into a world-space
  // copy once per trigger pull (raycasting the skinned mesh itself costs ~20 ms a ray), and only those
  // the ray passes close to.
  const HEAD_R = 0.17; // unskinned enemies: the whole visible head counts, not only the mesh inside it
  // skinned: the struck skin itself says whether it is skull (weighted to the head bone)
  function onSkull(h) {
    const m = h.object.userData.src, g = m.geometry, bone = m.skeleton.bones.findIndex((b) => b.name === 'head');
    let w = 0;
    for (let k = 0; k < 4; k++) if (g.attributes.skinIndex.getComponent(h.face.a, k) === bone) w += g.attributes.skinWeight.getComponent(h.face.a, k);
    return w > 0.5;
  }
  let baked = new Map(), bakedAt = 0;
  const _v = new THREE.Vector3(), _sph = new THREE.Sphere(), _low = new THREE.Vector3(), _high = new THREE.Vector3(), BAKE_MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  function bake(m) {
    let b = baked.get(m);
    if (b) return b;
    const arr = bakeSkinned(m);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    if (m.geometry.index) g.setIndex(m.geometry.index);
    b = new THREE.Mesh(g, BAKE_MAT);
    b.userData.src = m;
    baked.set(m, b);
    return b;
  }
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  // glows and faded parts are light, not body (tools/shottest.js uses the same rule)
  const solid = (o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; return !m || !((m.transparent && m.opacity < 0.2) || (m.isMeshBasicMaterial && m.blending === THREE.AdditiveBlending)); };
  function skins(proxies) {
    // poses are good for one trigger pull; the baked copies are never rendered, so nothing to dispose
    if (performance.now() - bakedAt > 30) baked = new Map();
    const roots = new Map();
    const listed = new Set(proxies);
    for (const p of proxies) {
      const d = p.userData.hit;
      if (!d || d.kind !== 'enemy') continue;
      let r = p; while (r.parent && r.parent.type !== 'Scene') r = r.parent;
      if (!roots.has(r)) roots.set(r, d.id);
    }
    const out = [];
    for (const [root, id] of roots) {
      _sph.center.setFromMatrixPosition(root.matrixWorld); _sph.radius = 3.3 * root.scale.y; // from the feet: the lamplighter's lantern reaches ~2.9 m
      if (!raycaster.ray.intersectsSphere(_sph)) continue;
      // posing a skin is the costly part, so it also needs the ray near the body: an upright capsule
      const s = root.scale.y;
      _low.copy(_sph.center); _high.copy(_low).y += 2.9 * s;
      const near = raycaster.ray.distanceSqToSegment(_low, _high) < (1.5 * s) ** 2;
      root.traverse((o) => {
        if (!o.isMesh || listed.has(o) || !shown(o) || !solid(o) || (o.isSkinnedMesh && !near)) return;
        const mesh = o.isSkinnedMesh ? bake(o) : o;
        mesh.userData.skinHit = { kind: 'enemy', id, zone: o.userData.hit?.zone };
        out.push(mesh);
      });
    }
    bakedAt = performance.now(); // counted from the last use, so nine buckshot rays share one pose
    return out;
  }
  const dataOf = (o) => { if (o.userData.skinHit) return o.userData.skinHit; while (o) { if (o.userData?.hit) return o.userData.hit; o = o.parent; } return null; };

  // proxiesOnly: the crosshair highlight runs every few frames, so it never poses a skin
  function pick(ndc = mouse.ndc, proxiesOnly = false) {
    raycaster.setFromCamera(ndc, camera);
    const targets = pickTargets();
    const hits = raycaster.intersectObjects(proxiesOnly ? targets : [...targets, ...skins(targets)], false).sort((a, b) => a.distance - b.distance);
    // an unseen enemy proxy only names the zone: it can't take a shot from the body you see (ghost hits)
    const h = hits.find((x) => x.object.userData.skinHit || x.object.userData.hit?.kind !== 'enemy' || (proxiesOnly ? shown(x.object.parent) : shown(x.object) && solid(x.object)));
    if (!h) return { hit: null, point: null, normal: null };
    let data = dataOf(h.object);
    if (data && data.kind === 'enemy') {
      // zone from the proxies this ray passes through on the same enemy; head wins
      const zones = hits.map((x) => dataOf(x.object)).filter((d) => d && d.kind === 'enemy' && d.id === data.id && d.zone);
      const nearHead = h.object.userData.src ? onSkull(h) : targets.some((m) => m.userData.hit?.id === data.id && m.userData.hit.zone === 'head' && h.point.distanceTo(_v.setFromMatrixPosition(m.matrixWorld)) < HEAD_R);
      const zone = nearHead || zones.some((d) => d.zone === 'head') ? 'head' : zones[0]?.zone ?? 'body';
      data = { kind: 'enemy', id: data.id, zone };
    }
    const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const aim = { point: h.point.toArray(), dir: raycaster.ray.direction.toArray() };
    // behind: the first shootable thing past a wall on this ray, so a blocked shot can say what stopped it
    const behind = !data ? hits.filter((x) => x.distance > h.distance).map((x) => dataOf(x.object)).find(Boolean) ?? null : null;
    // B3: what else stands in this line, for the rifle (never a Lamplighter: only the one aimed at can be shot)
    const line = data?.kind === 'enemy' ? [data, ...hits.map((x) => dataOf(x.object)).filter((d) => d?.kind === 'enemy' && d.id !== data.id && !ctx.run.game.enemies.some((e) => e.id === d.id && e.type === 'lamplighter'))] : [data];
    return { hit: data, point: h.point, normal, wall: !data, aim, behind, line };
  }

  // the 30 ms pose cache is real time; tools that step the game faster than that must drop it before picking
  pick.forget = () => { bakedAt = -Infinity; };

  // Buckshot: a 9-ray spread around the crosshair, resolved as one trigger pull.
  const SPREAD = [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.05], [0, -0.05], [0.03, 0.035], [-0.03, 0.035], [0.03, -0.035], [-0.03, -0.035]];
  function shootSpread() {
    const base = mouse.ndc.clone();
    const hits = [], marks = [], aims = [];
    let behind = null; // of the middle pellet: what the player was aiming at
    for (const [dx, dy] of SPREAD) {
      mouse.ndc.set(base.x + dx, base.y + dy);
      const r = pick();
      hits.push(r.hit); aims.push(r.aim);
      if (!dx && !dy) behind = r.behind;
      if (r.point) marks.push(r);
    }
    mouse.ndc.copy(base);
    const res = G.fireSpread(ctx.run.game, hits, aims);
    ctx.run.game = res.game;
    if (res.events.some((e) => e.type === 'shot')) for (const r of marks) ctx.run.fx.impact(r.point, r.normal, r.hit ? r.hit.kind : 'wall', r.hit?.zone);
    dispatch(res.events);
    shotFeedback(res.events, marks.length > 0, behind);
  }

  const screenAt = (p) => {
    const v = _v.fromArray(p).project(camera);
    return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight];
  };

  function shotFeedback(events, struckSomething, behind) {
    const r = classifyShot(events);
    if (!r) return;
    fb.kick();
    const { note, numbers } = shotNote(events, { behind });
    const kind = note?.kind === 'blocked' ? 'blocked' : r.kind; // stopped by cover, or nothing happened
    fb.marker(kind);
    if (note) fb.note(note.text, note.kind);
    for (const n of numbers) if (n.point) fb.damageNumber(...screenAt(n.point), n.dmg, n.head);
    ctx.run.punch = events.some((e) => e.buck) ? 1.6 : events.some((e) => e.lever) ? 1.3 : 1; // camera recoil, harder for buckshot
    if (r.text) fb.say(r.text, '#e8dfce', r.kind === 'bad' || r.kind === 'blocked' ? 1700 : 800);
    const sound = { hit: 'hit', kill: 'killConfirm', head: 'headshotDing', blocked: 'blocked', miss: struckSomething ? 'wallHit' : 'whizz' }[kind];
    if (sound) audio.play(events.some((e) => e.type === 'passThrough') ? 'noEffect' : sound);
    // the bullet landing: wet on a head, a thud through cloth on a body
    if (r.zone) audio.play(r.zone === 'head' ? 'hitFlesh' : 'hitCloth');
  }

  function shoot() {
    const base = mouse.ndc.clone(), to = ctx.assist?.(); // touch: a near miss by thumb goes to the body beside it
    if (to) mouse.ndc.set(to[0], to[1]);
    try { pull(); } finally { mouse.ndc.copy(base); }
  }
  function pull() {
    bakedAt = 0; // the click reads this frame's pose
    const p = ctx.run.game.player;
    if (p.duck > 0 || input.duckKey || input.duckMouse) return refuse(p.duck > 0.5 ? 'Stand up to fire' : '');
    if (p.cooldown > 0 && p.ammo > 0) { api.queued = true; return; }
    if (p.ammo === 0 && !(p.buck > 0) && !(p.lever > 0)) return refuse('Empty. Hold Space to reload', 'dryFire');
    const w = p.weapon || 'revolver';
    if (w === 'scattergun' && p.buck > 0) return shootSpread();
    const { hit, point, normal, aim, behind, line } = pick();
    const r = w === 'lever' && p.lever > 0 ? G.fireLever(ctx.run.game, line || [hit], aim) : G.fire(ctx.run.game, hit, aim);
    ctx.run.game = r.game;
    if (r.events.some(e => e.type === 'shot') && point) {
      ctx.run.fx.impact(point, normal, hit ? hit.kind : 'wall', hit?.zone);
    }
    dispatch(r.events);
    shotFeedback(r.events, !!point, behind);
    if (r.events.some((e) => e.type === 'killed' && e.headshot)) {
      fb.pop(...screenAt(point.toArray()), 'Headshot', fb.tone('head')); // main.js pops the points
    }
  }

  // queued: a click that lands during the hammer's recovery fires as soon as it can
  const api = { pick, pickTargets, shoot, queued: false };
  return api;
}
