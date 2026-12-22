// Camera placement: on the rail, turning with the aim, plus recoil and shake.
import * as THREE from 'three';
import * as G from '../core/game.js';
import { runawayFeel } from '../core/runawayshow.js';
import { cameraLook } from '../core/rail.js';
import { BASE_FOV } from '../core/framing.js';
import { TURN_YAW, TURN_PITCH, cartSway } from './cart_motion.js';

const tmpLook = new THREE.Vector3();
const TURN_RATE = 3.5; // rad/s: a half turn takes about a second
export function placeCamera(run, dt, { camera, mouse, settings, turn: aimTurn = { x: settings.turn, y: settings.turn } }) {
  const g = run.game;
  const p = G.playerPos(g);
  // the cart's motion, eased in and out so it does not snap at a stop
  run.ride = run.ride || 0;
  run.ride += ((g.phase === 'riding' ? 1 : 0) - run.ride) * (1 - Math.exp(-dt * 4));
  const sway = cartSway(g.t, settings.calmMotion);
  run.sway = { x: sway.x * run.ride, y: sway.y * run.ride, roll: sway.roll * run.ride };
  camera.position.set(p[0], p[1] - 0.75 * g.player.duck + run.sway.y, p[2]);
  const st = g.rail.stops?.[g.rider.stopIndex];
  const wantFov = g.phase === 'riding' || !st?.fov ? BASE_FOV : st.fov;
  if (Math.abs(camera.fov - wantFov) > 0.01) {
    camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-dt * 3));
    camera.updateProjectionMatrix();
  }
  const target = cameraLook(g.rider, g.rail, !!g.pursuer);
  // Only the game turns you round (the looks back down the line). Ease the angles, not the look point:
  // a point easing from ahead to behind goes through your own head and flips the view in one frame.
  const tx = target[0] - p[0], ty = target[1] - p[1], tz = target[2] - p[2];
  const yaw = Math.atan2(tx, tz), pitch = Math.atan2(ty, Math.hypot(tx, tz));
  run.look ||= { yaw, pitch };
  const ease = 1 - Math.exp(-dt * 4), turn = Math.atan2(Math.sin(yaw - run.look.yaw), Math.cos(yaw - run.look.yaw));
  run.look.yaw += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, turn * ease));
  run.look.pitch += (pitch - run.look.pitch) * ease;
  const flat = Math.cos(run.look.pitch);
  camera.lookAt(tmpLook.set(Math.sin(run.look.yaw) * flat, Math.sin(run.look.pitch), Math.cos(run.look.yaw) * flat).add(camera.position));
  // the view turns with the aim (about 24 degrees each way, 13 up and down), plus a recoil nudge
  const k = 1 - Math.exp(-dt * 14);
  run.aim ||= { x: 0, y: 0 };
  run.aim.x += (mouse.ndc.x - run.aim.x) * k;
  run.aim.y += (mouse.ndc.y - run.aim.y) * k;
  run.punch = Math.max(0, (run.punch || 0) - dt * 7);
  camera.rotateY(-run.aim.x * TURN_YAW * aimTurn.x);
  camera.rotateX(run.aim.y * TURN_PITCH * aimTurn.y + (settings.calmMotion ? 0 : run.punch * run.punch * 0.018));
  camera.translateX(run.sway.x);
  // P4 (4): a grabber on the cart front edge tilts the cart 4 degrees toward its side, with a shake, until it is gone
  const gr = g.enemies.find((e) => e.alive && e.type === 'grabber' && e.state === 'windup');
  let want = 0;
  if (gr) { const r = (gr.pos[0] - p[0]) * Math.cos(run.look.yaw) - (gr.pos[2] - p[2]) * Math.sin(run.look.yaw); want = -Math.sign(r) * 0.07 * Math.min(1, gr.windup * 4.4); }
  run.grabTilt = (run.grabTilt || 0) + (want - (run.grabTilt || 0)) * (1 - Math.exp(-dt * 12));
  const shake = settings.calmMotion || !gr ? 0 : Math.sin(g.t * 38) * 0.004;
  camera.rotateZ(run.sway.roll + run.grabTilt + shake);
  if (g.runaway && !settings.calmMotion) { // F7: the cart shakes harder as it speeds up
    const f = runawayFeel(g.runaway).shake;
    camera.rotateZ(Math.sin(g.t * 47) * 0.006 * f + (Math.random() - 0.5) * 0.012 * f);
    camera.rotateX(Math.sin(g.t * 31) * 0.004 * f);
  }
  if (run.shake > 0 && (!settings.shake || settings.calmMotion)) run.shake = 0;
  if (run.shake > 0) {
    run.shake = Math.max(0, run.shake - dt);
    const s = run.shake * 0.08;
    camera.rotateZ((Math.random() - 0.5) * s);
    camera.rotateX((Math.random() - 0.5) * s);
  }
}
