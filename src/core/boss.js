// FILE: src/core/boss.js
// The Wick-Mother — boss simulation for LANTERNFALL.
// Pure logic: no three.js, no DOM, no Math.random (all randomness via the rng passed in).
// Every exported function returns NEW objects and never mutates its inputs.

import { add, sub, norm, len } from './vec.js';

/** Tunables (seconds, metres, oil). Indices are phase-1: `BOSS.idle[phase - 1]`. */
export const BOSS = {
  heartHp: 8,
  idle: [2.2, 1.6, 1.2],
  sweepWindup: [1.4, 1.25, 1.1],
  sweepDmg: 15,
  summonCount: [0, 2, 3],
  spitCount: [0, 2, 3],
  drainRate: 0.7,
  dyingTime: 4.0,
  /** Length of the intro 'rising' state (contract: 3.0 s, bossRise on its first update). */
  riseTime: 3.0,
};

/** Durations not listed in the contract, kept here so they are tunable in one place. */
const SUMMON_WINDUP = 1.0;
const SPIT_WINDUP = 0.8;
export const RECOVER_TIME = 2.2;
/** A closed chest (wax shut) takes this share of a hit; open takes all of it. */
export const CLOSED_DAMAGE = 0.25;
const SPIT_MOUTH_OFFSET = [0, 3.5, 0];
const UP = [0, 1, 0];
const EPS = 1e-9;

/** Attack cycle per phase. `cycle % seq.length` picks the next attack. */
const PHASE_SEQ = {
  1: ['sweep'],
  2: ['sweep', 'summon', 'spit'],
  3: ['sweep', 'summon', 'sweep', 'spit'],
};

/**
 * @param {[number,number,number]} pos feet position of the Wick-Mother.
 * @param {(a:number)=>number} rng deterministic generator (mulberry32). Unused today;
 *        accepted so future variation stays reproducible. Never Math.random.
 */
export function makeBoss(pos, rng) {
  void rng; // reserved for future procedural variation (kept out of the simulation for now)
  return {
    pos: [pos[0], pos[1], pos[2]],
    phase: 1,
    state: 'rising',
    t: 0,
    windup: 0,
    attack: null,
    alive: true,
    dying: false,
    cycle: 0,
    hearts: [
      { id: 'h0', hp: BOSS.heartHp, offset: [0, 4.7, 0.75] },
      { id: 'h1', hp: BOSS.heartHp, offset: [-0.55, 5.3, 0.75] },
      { id: 'h2', hp: BOSS.heartHp, offset: [0.55, 5.3, 0.75] },
    ],
  };
}

/**
 * World position of a heart.
 * Frame convention (documented, used consistently):
 *   forward = normalised horizontal (playerPos - b.pos); if degenerate, forward = [0,0,1].
 *   right   = forward x up = [-forward[2], 0, forward[0]]   (right-handed, y up)
 *             → for forward = [0,0,-1] (three.js default look) right = [+1,0,0], i.e. the
 *               boss's own right; for forward = [0,0,1] right = [-1,0,0].
 *   world   = b.pos + right*offset[0] + up*offset[1] + forward*offset[2]
 * So offset x > 0 is on the boss's own right-hand side, +y is up, +z is toward the player.
 */
export function heartWorldPos(b, heart, playerPos) {
  const flat = sub(playerPos, b.pos);
  let forward = [flat[0], 0, flat[2]];
  if (len(forward) < EPS) forward = [0, 0, 1];
  forward = norm(forward);
  const right = [-forward[2], 0, forward[0]];
  const o = heart.offset;
  return add(
    add(add(b.pos, scale(right, o[0])), scale(UP, o[1])),
    scale(forward, o[2])
  );
}

/** Deep-ish copy: new boss object, new heart objects, new offset arrays. */
function cloneBoss(b) {
  return {
    pos: [b.pos[0], b.pos[1], b.pos[2]],
    phase: b.phase,
    state: b.state,
    t: b.t,
    windup: b.windup,
    attack: b.attack,
    alive: b.alive,
    dying: b.dying,
    cycle: b.cycle,
    hearts: b.hearts.map((h) => ({ id: h.id, hp: h.hp, offset: [h.offset[0], h.offset[1], h.offset[2]] })),
  };
}

function scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function brokenCount(b) {
  return b.hearts.reduce((n, h) => (h.hp <= 0 ? n + 1 : n), 0);
}

function phaseFor(b) {
  return Math.min(3, 1 + brokenCount(b));
}

function windupTime(b) {
  if (b.attack === 'summon') return SUMMON_WINDUP;
  if (b.attack === 'spit') return SPIT_WINDUP;
  return BOSS.sweepWindup[Math.min(2, Math.max(0, b.phase - 1))];
}

function enter(boss, state) {
  boss.state = state;
  boss.t = 0;
  boss.windup = 0;
}

/**
 * @param {object} b boss from makeBoss (never mutated)
 * @param {number} dt seconds (assumed >= 0; with dt === 0 nothing advances)
 * @param {{playerPos:[number,number,number], exposed:boolean, rng:(a:number)=>number}} world
 * @returns {{boss: object, events: object[]}}
 */
export function updateBoss(b, dt, world) {
  if (!b.alive) return { boss: cloneBoss(b), events: [] };

  const boss = cloneBoss(b);
  const events = [];
  // Assumption: dt > 0, so `t === 0` on entry identifies the first update of a state.
  const firstFrame = boss.t === 0;
  boss.t += dt;

  // Phase follows the hearts; bossSnuff fires only on the transition into phase 3.
  const p = phaseFor(boss);
  if (p !== boss.phase) {
    if (p === 3) events.push({ type: 'bossSnuff' });
    boss.phase = p;
  }

  // All three hearts gone → start dying (once).
  if (brokenCount(boss) >= 3 && boss.state !== 'dying') {
    boss.dying = true;
    enter(boss, 'dying');
    events.push({ type: 'bossDying' });
  }

  // One state transition per update at most (timers are compared, not looped).
  switch (boss.state) {
    case 'rising': {
      if (firstFrame) events.push({ type: 'bossRise' });
      if (boss.t >= BOSS.riseTime) {
        boss.attack = null;
        enter(boss, 'idle');
      }
      break;
    }
    case 'idle': {
      if (boss.t >= BOSS.idle[boss.phase - 1]) {
        const seq = PHASE_SEQ[boss.phase] || PHASE_SEQ[1];
        boss.attack = seq[boss.cycle % seq.length];
        boss.cycle += 1; // incremented at selection time (an interrupted sweep still counts)
        enter(boss, 'windup');
        events.push({ type: 'bossTelegraph', attack: boss.attack });
      }
      break;
    }
    case 'windup': {
      const dur = windupTime(boss);
      boss.windup = Math.min(1, boss.t / dur);
      if (boss.t >= dur) {
        if (boss.attack === 'summon') {
          events.push({ type: 'bossSummon', count: BOSS.summonCount[boss.phase - 1] });
        } else if (boss.attack === 'spit') {
          events.push({
            type: 'bossSpit',
            count: BOSS.spitCount[boss.phase - 1],
            from: add(boss.pos, SPIT_MOUTH_OFFSET),
          });
        } else {
          events.push({ type: 'bossSweep', hit: !!world.exposed, dmg: BOSS.sweepDmg });
        }
        boss.attack = null;
        enter(boss, 'recover');
      }
      break;
    }
    case 'recover': {
      if (boss.t >= RECOVER_TIME) {
        boss.attack = null;
        enter(boss, 'idle');
      }
      break;
    }
    case 'dying': {
      if (boss.t >= BOSS.dyingTime) {
        boss.alive = false;
        events.push({ type: 'bossDead' });
      }
      break;
    }
    default:
      break;
  }

  // Phase 3 hunger: oil drain every frame while she is alive and not dying.
  if (boss.phase === 3 && boss.alive && !boss.dying) {
    events.push({ type: 'bossDrain', amount: BOSS.drainRate * dt });
  }

  return { boss, events };
}

/**
 * Shoot one of the three wax hearts. Only lit hearts take damage.
 * A damaging hit during a sweep windup interrupts it (once per windup).
 * @returns {{boss: object, events: object[]}}
 */
export function hitHeart(b, heartId, lit, open = false) {
  const events = [];
  if (!b.alive || b.dying) return { boss: cloneBoss(b), events };

  const idx = b.hearts.findIndex((h) => h.id === heartId);
  if (idx < 0) return { boss: cloneBoss(b), events };
  if (b.hearts[idx].hp <= 0) return { boss: cloneBoss(b), events }; // already broken

  if (!lit) {
    events.push({ type: 'heartShielded', id: heartId });
    return { boss: cloneBoss(b), events };
  }

  // The wax is open for RECOVER_TIME after each attack (or on a weak-chain hit).
  const isOpen = open || b.state === 'recover';
  const hp = b.hearts[idx].hp - (isOpen ? 1 : CLOSED_DAMAGE);
  const boss = cloneBoss(b);
  boss.hearts[idx].hp = hp;

  if (hp > 0) {
    events.push({ type: 'heartHurt', id: heartId, hp, open: isOpen });
    if (!isOpen) events.push({ type: 'heartChip', id: heartId });
  } else {
    events.push({ type: 'heartBroken', id: heartId });
    const p = phaseFor(boss);
    if (p !== boss.phase) {
      if (p === 3) events.push({ type: 'bossSnuff' });
      boss.phase = p;
    }
    if (brokenCount(boss) >= 3) {
      boss.dying = true;
      enter(boss, 'dying');
      events.push({ type: 'bossDying' });
    }
  }

  // Interrupt a telegraphed sweep (only a damaging hit does; shielded hits do not).
  if (boss.state === 'windup' && boss.attack === 'sweep') {
    boss.attack = null;
    enter(boss, 'recover');
    events.push({ type: 'bossStagger' });
  }

  return { boss, events };
}
