// FILE: src/core/player.js
// Pure logic. No three.js, no DOM, no Math.random. Every function is pure:
// it returns a new object and never mutates its inputs.

export const PLAYER = {
  maxAmmo: 6,
  fireCooldown: 0.15,
  duckTime: 0.18,
  reloadDelay: 0.5,
  maxOil: 100,
  burnRate: 0.45,
  gutterAt: 25,
  darkDeathTime: 2.5,
  flareCost: 20,
  flareTime: 0.4,
  hurtTime: 0.6,
  breath: 3, // seconds you can stay shuttered before they hear you
  breathBack: 0.35, // seconds of breath regained per second
};

/**
 * makePlayer(oil = 100)
 * → { ammo, oil, duck, wantDuck, duckHeld, cooldown, hurt, flare, darkT, dead }
 * `duck` is 0 (up) .. 1 (fully crouched). `flare` is the remaining flare time.
 */
export function makePlayer(oil = PLAYER.maxOil) {
  return {
    ammo: PLAYER.maxAmmo,
    oil,
    duck: 0,
    wantDuck: false,
    duckHeld: 0,
    cooldown: 0,
    hurt: 0,
    flare: 0,
    darkT: 0,
    dead: false,
  };
}

/**
 * updatePlayer(p, dt, input /* {duck: bool} *\/) → p
 * Order: duck easing → duckHeld/reload → oil burn → timers → dark death.
 */
export function updatePlayer(p, dt, input) {
  const wantDuck = !!(input && input.duck);

  // Duck eases toward the target at 1/duckTime per second.
  const step = PLAYER.duckTime > 0 ? dt / PLAYER.duckTime : 1;
  let duck = p.duck;
  if (duck < wantDuck) duck = Math.min(wantDuck, duck + step);
  else if (duck > wantDuck) duck = Math.max(wantDuck, duck - step);

  // duckHeld counts time with duck === 1 and refills the cylinder; resets below 1.
  let duckHeld;
  if (duck === 1) duckHeld = p.duckHeld + dt;
  else duckHeld = 0;
  const ammo = duckHeld >= PLAYER.reloadDelay ? PLAYER.maxAmmo : p.ammo;

  // Shutter: the lantern is hooded. No burn, no light, and you hold your breath.
  const shut = !!(input && input.shut) && p.oil > 0;
  const held = p.breath ?? PLAYER.breath;
  const breath = shut ? Math.max(0, held - dt) : Math.min(PLAYER.breath, held + PLAYER.breathBack * dt);

  // Oil burns all the time (even while ducked or dead), faster the deeper you are (p.dark 0..1).
  const oil = shut ? p.oil : Math.max(0, p.oil - PLAYER.burnRate * (1 + 0.25 * (p.dark || 0)) * dt);

  // Timers count down to 0.
  const cooldown = Math.max(0, p.cooldown - dt);
  const hurt = Math.max(0, p.hurt - dt);
  const flare = Math.max(0, p.flare - dt);

  // Darkness: while the flame is out, a death clock runs.
  let darkT = p.darkT;
  let dead = p.dead;
  if (oil === 0) {
    darkT += dt;
    dead = darkT >= PLAYER.darkDeathTime;
  } else {
    darkT = 0;
  }

  return { ...p, // claude: keep fields this function does not own (e.g. buck)
    ammo,
    oil,
    duck,
    wantDuck,
    duckHeld,
    cooldown,
    hurt,
    flare,
    shut,
    breath,
    darkT,
    dead,
  };
}

/** canShoot(p) → bool */
export function canShoot(p) {
  return p.duck === 0 && p.ammo > 0 && p.cooldown <= 0 && !p.dead;
}

/** shoot(p) → p (ammo-1, cooldown=fireCooldown) */
export function shoot(p) {
  return { ...p, ammo: p.ammo - 1, cooldown: PLAYER.fireCooldown };
}

/** isExposed(p) → bool (true while not fully ducked) */
export function isExposed(p) {
  return p.duck < 0.5;
}

/** damage(p, amount) → p (ignored when ducked or dead) */
export function damage(p, amount) {
  if (!isExposed(p) || p.dead) return { ...p };
  return { ...p, oil: Math.max(0, p.oil - amount), hurt: PLAYER.hurtTime };
}

/** addOil(p, amount) → p (clamped to maxOil, ignored if dead) */
export function addOil(p, amount) {
  if (p.dead) return { ...p };
  return { ...p, oil: Math.min(PLAYER.maxOil, p.oil + amount), darkT: 0 };
}

/** canFlare(p) → bool */
export function canFlare(p) {
  return p.oil > PLAYER.flareCost && p.flare === 0 && !p.dead && !p.shut;
}

/** flare(p) → p (oil -= flareCost, flare = flareTime). Callers should gate on canFlare. */
export function flare(p) {
  // Math.max(0, ...) only matters if a caller ignores canFlare; it never changes
  // a legal flare (oil > flareCost).
  return { ...p, oil: Math.max(0, p.oil - PLAYER.flareCost), flare: PLAYER.flareTime };
}

/** isGuttering(p) → bool (below gutterAt oil) */
export function isGuttering(p) {
  return p.oil < PLAYER.gutterAt;
}

/** lightRadius(p) → number, in metres. 0 when the flame is out. */
export function lightRadius(p) {
  if (p.oil === 0 || p.shut || p.snuffed) return 0;
  const base = (2 + 16 * Math.pow(p.oil / 100, 0.7)) * (1 - 0.3 * (p.dark || 0));
  return base * (1 - (1 - 0.45) * (p.blackout || 0)) * (p.flare > 0 ? 2 : 1); // blackout: reach x0.45 (core/blackout.js)
}
