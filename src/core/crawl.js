// src/core/crawl.js  --  P8, pure: no three.js, no Math.random, never mutate inputs.

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const draw = (c, k) => mulberry32(c.seed + k * 7919)();

export const CRAWL = {
  speed: 4, runMin: 2, runMax: 4, stopMin: 0.3, stopMax: 0.6,
  dropFrom: 6, dropTo: 4, maxAge: 1.15, // B5: in the game it is on the floor within 2.5 s of appearing
  tell: 0.5, wallSpeed: 5, fall: 9, stun: 1, side: 0.8,
};

export function makeCrawl(def) {
  const p = def.pos;
  return {
    state: 'stop', surface: 'ceiling', up: [0, -1, 0],
    pos: [p[0], 0, p[2]], t: 0, seed: def.seed | 0, n: 0,
    runLeft: 0, stopLeft: CRAWL.stopMin, age: 0, dustT: 0,
    mode: draw({ seed: def.seed | 0, n: 0 }, 0) < 0.5 ? 'drop' : 'wall',
    dir: 1, stun: 0,
  };
}

export function updateCrawl(c, dt, { target, ceilingY, maxAge = Infinity }) {
  if (c.state === 'dead' || c.state === 'leap') return { crawl: c, events: [] };
  const ev = [];
  const pos = [c.pos[0], c.pos[1], c.pos[2]];
  let { state, surface, up, t, n, runLeft, stopLeft, dir, stun } = c;
  t += dt;
  const age = (c.age || 0) + dt;
  let dustT = (c.dustT || 0) - dt;
  if (maxAge < Infinity && dustT <= 0 && surface === 'ceiling' && state !== 'fall') { dustT = 0.35; ev.push({ type: 'crawlDust' }); } // grit and a scrape under it

  if (surface === 'ceiling' && state !== 'fall') pos[1] = ceilingY;

  const dx = target[0] - pos[0], dz = target[2] - pos[2];
  const hd = Math.hypot(dx, dz) || 1e-9;
  const ux = dx / hd, uz = dz / hd;   // toward the cart, horizontally

  if (state === 'stop') {
    stopLeft -= dt;
    if (stopLeft <= 0) {
      state = 'run';
      runLeft = CRAWL.runMin + draw(c, n) * (CRAWL.runMax - CRAWL.runMin); n += 1;
      dir = draw(c, n) < 0.5 ? -1 : 1; n += 1;
    }
  } else if (state === 'run') {
    const step = CRAWL.speed * dt;
    pos[0] += ux * step + -uz * dir * CRAWL.side * step;
    pos[2] += uz * step + ux * dir * CRAWL.side * step;
    runLeft -= step;
    if (runLeft <= 0) {
      state = 'stop';
      stopLeft = CRAWL.stopMin + draw(c, n) * (CRAWL.stopMax - CRAWL.stopMin); n += 1;
      ev.push({ type: 'crawlStep' });
    }
    const hdx = target[0] - pos[0], hdz = target[2] - pos[2];
    if (Math.hypot(hdx, hdz) <= CRAWL.dropFrom) {
      if (c.mode === 'drop') { state = 'tell'; t = 0; ev.push({ type: 'crawlTell' }); }
      else { state = 'down'; surface = 'wall'; up = [-hdx / (Math.hypot(hdx, hdz) || 1), 0, -hdz / (Math.hypot(hdx, hdz) || 1)]; }
    }
  }

  if (surface === 'ceiling' && (state === 'stop' || state === 'run') && age >= maxAge) { state = 'tell'; t = 0; ev.push({ type: 'crawlTell' }); } // lingered long enough: it comes down

  if (state === 'tell' && t >= CRAWL.tell) { state = 'fall'; ev.push({ type: 'crawlDrop' }); }

  if (state === 'fall') {
    pos[1] -= CRAWL.fall * dt;
    if (pos[1] <= 0) {
      pos[1] = 0; state = 'leap'; surface = 'floor'; up = [0, 1, 0];
      ev.push({ type: 'crawlLand' });
    }
  } else if (state === 'down') {
    const step = CRAWL.speed * dt;
    pos[0] += ux * step; pos[2] += uz * step;
    pos[1] -= CRAWL.wallSpeed * dt;
    const hdx = target[0] - pos[0], hdz = target[2] - pos[2];
    if (Math.hypot(hdx, hdz) <= CRAWL.dropTo || pos[1] <= 0) {
      pos[1] = 0; state = 'leap'; surface = 'floor'; up = [0, 1, 0];
      ev.push({ type: 'crawlLand' });
    }
  }

  return { crawl: { state, surface, up, pos, t, seed: c.seed, n, runLeft, stopLeft, mode: c.mode, dir, stun, age, dustT }, events: ev };
}

export function shootCrawl(c) {
  if (c.surface !== 'ceiling') return { crawl: c, events: [] };
  if (!(c.state === 'stop' || c.state === 'run' || c.state === 'tell')) return { crawl: c, events: [] };
  return { crawl: { ...c, state: 'dead', up: [0, 1, 0] }, events: [{ type: 'crawlKill', bonus: 50 }] };
}

export function flareCrawl(c) {
  if (c.surface !== 'ceiling' && c.surface !== 'wall') return { crawl: c, events: [] };
  if (c.state === 'dead' || c.state === 'leap') return { crawl: c, events: [] };
  return { crawl: { ...c, state: 'fall', stun: CRAWL.stun }, events: [{ type: 'crawlFlare' }] };
}
