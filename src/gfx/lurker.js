import { Group, Mesh, SphereGeometry, ConeGeometry, Vector3 } from 'three';

// Lurker: starved ceiling/floor crawler. Faces +Z, feet at y=0.
// deps: { THREE, part, eyePair, eyeMat, bodyMat, skull, limb }
export function buildLurker(deps, id) {
  const { part, eyePair, eyeMat, bodyMat, skull, limb } = deps;

  // One body material for every non-eye part (caller recolours via userData.base).
  const body = bodyMat(0x3c4146); // claude: cooler grey so it does not read as timber under the lantern
  const eyeMaterial = eyeMat();

  const group = new Group();
  group.name = `lurker:${id}`;

  const hits = [];
  const eyes = [];
  const eyeMats = [eyeMaterial];
  const mats = [body]; // claude: the actor kit expects an array of body materials

  // Torso pivot: bobs/sways/pitches as a unit. Legs are siblings so feet stay planted.
  const torso = new Group();
  torso.name = 'torso';
  group.add(torso);

  // --- Emaciated torso: pelvis + ribcage + 3 spine knobs, nose-down pitch ---
  // Body centreline ~0.5 m up; pitched nose-down via positive rotation.x.
  torso.rotation.x = 0.18; // ~10deg nose-down
  torso.position.y = 0.5;

  // Pelvis (rear, -Z): stretched sphere.
  const pelvisGeo = new SphereGeometry(0.12, 12, 10);
  pelvisGeo.scale(0.9, 0.7, 1.3);
  const pelvis = part(pelvisGeo, body, 'body', id); // claude: hit id must be the enemy id
  pelvis.position.set(0, 0, -0.30);
  torso.add(pelvis);
  hits.push(pelvis);

  // Ribcage (front, +Z): 0.5 m long stretched sphere.
  const ribGeo = new SphereGeometry(0.16, 14, 12);
  ribGeo.scale(0.85, 0.75, 1.55); // ~0.5 m along Z
  const ribcage = part(ribGeo, body, 'body', id); // claude: hit id must be the enemy id
  ribcage.position.set(0, 0.02, 0.18);
  torso.add(ribcage);
  hits.push(ribcage);

  // 3 spine vertebra knobs along the top, pelvis -> ribcage.
  const knobGeo = new SphereGeometry(0.045, 8, 6);
  for (let i = 0; i < 3; i++) {
    const t = i / 2; // 0..1
    const knob = part(knobGeo, body, 'body', id); // claude: hit id must be the enemy id
    knob.position.set(0, 0.12 - t * 0.02, -0.22 + t * 0.42);
    torso.add(knob);
    hits.push(knob);
  }

  // --- Head: long thin neck (2 limb segments) + skull, pushed forward & low ---
  // Neck lives in torso space so it tracks body pitch; head tilts up toward player.
  const neck = new Group();
  neck.name = 'neck';
  neck.position.set(0, 0.0, 0.42); // forward of ribcage
  torso.add(neck);

  // Limb geometry is a 0.30 m vertical cylinder centred at origin.
  // y-scale = desired length / 0.30. Two segments, each ~0.22 m, angled forward.
  const segLen = 0.22;
  const segScale = segLen / 0.30;

  const neckA = new Group();
  neckA.position.set(0, 0, 0);
  neckA.rotation.x = -0.55; // lean forward (+Z)
  neck.add(neckA);
  const neckMeshA = part(limb, body, 'body', id); // claude: hit id must be the enemy id
  neckMeshA.scale.set(0.7, segScale, 0.7);
  neckMeshA.position.y = segLen * 0.5; // cylinder centred at origin -> shift up
  neckA.add(neckMeshA);
  hits.push(neckMeshA);

  const neckB = new Group();
  neckB.position.set(0, segLen, 0);
  neckB.rotation.x = 0.35; // straighten toward horizontal
  neckA.add(neckB);
  const neckMeshB = part(limb, body, 'body', id); // claude: hit id must be the enemy id
  neckMeshB.scale.set(0.6, segScale, 0.6);
  neckMeshB.position.y = segLen * 0.5;
  neckB.add(neckMeshB);
  hits.push(neckMeshB);

  // Head group at end of neck; skull scaled 0.8, tilted up toward player.
  const head = new Group();
  head.name = 'head';
  head.position.set(0, segLen, 0);
  neckB.add(head);

  const skullMesh = part(skull, body, 'head', id); // claude: hit id must be the enemy id
  skullMesh.scale.setScalar(0.8);
  skullMesh.rotation.x = -0.45; // tilt up toward the player
  head.add(skullMesh);
  hits.push(skullMesh);

  // Eyes in the sockets (spread 0.035), facing +Z.
  const eyeMeshes = eyePair(head, eyeMaterial, 0.02, 0.10, 0.035);
  if (Array.isArray(eyeMeshes)) {
    eyes.push(eyeMeshes[0], eyeMeshes[1]);
  } else {
    eyes.push(eyeMeshes);
  }

  // --- Six spindly legs: coxa -> femur (up/out to high knee) -> tibia (down to foot) ---
  // Front two (indices 0,1) are longest reaching arms. Tripod: {0,3,4} vs {1,2,5}.
  // Each leg root sits on the ground plane (child of group, not torso) so feet stay at y=0.
  const legs = [];
  // [xSign, zOffset, femurLen, tibiaLen, splayX]
  const legSpec = [
    [+1,  0.42, 0.50, 0.60, 0.55], // front-right (long arm)
    [-1,  0.42, 0.50, 0.60, 0.55], // front-left  (long arm)
    [+1,  0.02, 0.45, 0.55, 0.45], // mid-right
    [-1,  0.02, 0.45, 0.55, 0.45], // mid-left
    [+1, -0.34, 0.42, 0.52, 0.40], // rear-right
    [-1, -0.34, 0.42, 0.52, 0.40], // rear-left
  ];

  const footGeo = new ConeGeometry(0.02, 0.10, 6); // needle-thin tapered tip
  footGeo.translate(0, -0.05, 0); // tip points down from joint

  for (let i = 0; i < 6; i++) {
    const [sx, zOff, femurLen, tibiaLen, splay] = legSpec[i];

    // Leg root at ground level under the body side.
    const legRoot = new Group();
    legRoot.name = `leg${i}`;
    legRoot.position.set(sx * 0.18, 0, zOff);
    group.add(legRoot);

    // Coxa: short stub angled outward from body.
    const coxa = new Group();
    coxa.rotation.z = -sx * 0.5; // splay outward
    coxa.rotation.x = 0.2;
    legRoot.add(coxa);

    const coxaMesh = part(limb, body, 'body', id); // claude: hit id must be the enemy id
    coxaMesh.scale.set(0.8, 0.12 / 0.30, 0.8);
    coxaMesh.position.y = 0.06;
    coxa.add(coxaMesh);
    hits.push(coxaMesh);

    // Femur joint: goes UP and OUT to the high knee.
    const femurJoint = new Group();
    femurJoint.position.set(0, 0.12, 0);
    femurJoint.rotation.z = -sx * 0.9;  // reach outward
    femurJoint.rotation.x = -0.35;     // tilt forward a touch
    coxa.add(femurJoint);

    const femurMesh = part(limb, body, 'body', id); // claude: hit id must be the enemy id
    femurMesh.scale.set(0.7, femurLen / 0.30, 0.7);
    femurMesh.position.y = femurLen * 0.5;
    femurJoint.add(femurMesh);
    hits.push(femurMesh);

    // Knee joint: tibia comes back DOWN to the foot.
    const knee = new Group();
    knee.position.set(0, femurLen, 0);
    knee.rotation.z = sx * 1.5;  // fold back inward/down
    knee.rotation.x = 0.25;
    femurJoint.add(knee);

    const tibiaMesh = part(limb, body, 'body', id); // claude: hit id must be the enemy id
    tibiaMesh.scale.set(0.55, tibiaLen / 0.30, 0.55);
    tibiaMesh.position.y = tibiaLen * 0.5;
    knee.add(tibiaMesh);
    hits.push(tibiaMesh);

    // Needle foot at the bottom of the tibia.
    const foot = part(footGeo, body, 'body', id); // claude: hit id must be the enemy id
    foot.position.set(0, tibiaLen, 0);
    knee.add(foot);
    hits.push(foot);

    legs.push({
      root: legRoot,
      coxa,
      femurJoint,
      knee,
      // rest angles captured for blend math
      rest: {
        coxaZ: coxa.rotation.z,
        femurZ: femurJoint.rotation.z,
        femurX: femurJoint.rotation.x,
        kneeZ: knee.rotation.z,
        kneeX: knee.rotation.x,
      },
      side: sx,
      front: i < 2,
    });
  }

  // Animation state (allocation-free; mutated in place).
  const anim = {
    kind: 'lurker',
    legs,
    torso,
    head,
    neck,
    // smoothed scalars
    gaitPhase: 0,      // accumulated gait angle (rad)
    twitchTimer: 0,    // countdown to next idle twitch
    twitchLeg: -1,     // which leg is twitching (-1 = none)
    twitchAmt: 0,      // 0..1 envelope for the active twitch
    headJerk: 0,       // extra head pitch from twitch
    flinch: 0,         // 0..1 lit-flinch blend (0.2 s ramp)
    // runtime fields the caller may also set:
    animT: 0,
    phase: Math.random() * Math.PI * 2,
    speed: 0,
  };

  return { group, mats, eyes, eyeMats, hits, anim };
}

export function animateLurker(a, enemy, dt) {
  const anim = a.anim;
  if (!anim) return;

  // Advance shared clock.
  a.animT = (a.animT || 0) + dt;
  const speed = a.speed || 0;
  const state = enemy && enemy.state;
  const lit = !!(enemy && enemy.lit);
  const windup = Math.max(0, Math.min(1, (enemy && enemy.windup) || 0));

  const scuttling = speed > 0.2 && (state === 'chase' || state === 'attack' || state === 'lunge');
  const idle = !scuttling; // 'waiting' or slow

  // --- Lit flinch: blend over 0.2 s, body lowers 5 cm, legs draw in 10% ---
  const flinchTarget = lit ? 1 : 0;
  const flinchRate = dt / 0.2;
  if (anim.flinch < flinchTarget) anim.flinch = Math.min(flinchTarget, anim.flinch + flinchRate);
  else if (anim.flinch > flinchTarget) anim.flinch = Math.max(flinchTarget, anim.flinch - flinchRate);
  const fl = anim.flinch;

  // --- Gait phase: 9 Hz * min(2, speed/1.5) ---
  const hz = 9 * Math.min(2, speed / 1.5);
  anim.gaitPhase += dt * hz * Math.PI * 2; // radians
  if (anim.gaitPhase > Math.PI * 2) anim.gaitPhase -= Math.PI * 2;

  // --- Torso: bob (2 cm) + sway when scuttling; front lift on windup; lower on flinch ---
  const torso = anim.torso;
  const bob = scuttling ? Math.sin(anim.gaitPhase * 2) * 0.02 : 0;
  const sway = scuttling ? Math.sin(anim.gaitPhase) * 0.03 : 0;
  const frontLift = windup * 0.08;            // body lifts at the front
  const lower = fl * 0.05;                     // flinch drops 5 cm
  torso.position.y = 0.5 + bob + frontLift - lower;
  torso.rotation.z = sway;
  // nose-down base pitch + extra front lift on windup
  torso.rotation.x = 0.18 - windup * 0.12 + fl * 0.05;

  // --- Head: steady/tracks forward when scuttling; jerks on idle twitch; lowers on windup ---
  const head = anim.head;
  // decay head jerk
  anim.headJerk *= Math.max(0, 1 - dt * 8);
  head.rotation.x = -0.45 + windup * 0.55 + anim.headJerk; // windup lowers head (push forward)
  head.position.z = windup * 0.06;                          // pushes forward

  // --- Legs ---
  const legs = anim.legs;
  // Tripod groups: A = {0,3,4}, B = {1,2,5}
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const tripodA = (i === 0 || i === 3 || i === 4);
    const ph = anim.gaitPhase + (tripodA ? 0 : Math.PI);

    // Base scuttle swing: ~0.4 rad forward/back, knee lift.
    let swing = 0;
    let kneeLift = 0;
    if (scuttling) {
      swing = Math.sin(ph) * 0.4;
      kneeLift = Math.max(0, Math.sin(ph)) * 0.35; // lift knee on the swing phase
    }

    // Idle twitch: rare sudden jerk of one random leg.
    let twitch = 0;
    if (idle) {
      anim.twitchTimer -= dt;
      if (anim.twitchLeg < 0 && anim.twitchTimer <= 0) {
        anim.twitchLeg = (Math.random() * 6) | 0;
        anim.twitchAmt = 1;
        anim.headJerk = (Math.random() - 0.5) * 0.6;
        anim.twitchTimer = 2 + Math.random() * 3; // next one in 2-5 s
      }
      if (i === anim.twitchLeg && anim.twitchAmt > 0) {
        twitch = anim.twitchAmt * Math.sin(a.animT * 60) * 0.5;
        anim.twitchAmt *= Math.max(0, 1 - dt * 6);
        if (anim.twitchAmt < 0.01) { anim.twitchAmt = 0; anim.twitchLeg = -1; }
      }
    } else {
      anim.twitchLeg = -1;
      anim.twitchAmt = 0;
    }

    // Windup: front two legs rear up (+Y) and spread wide (outward).
    let rear = 0;
    let spread = 0;
    if (leg.front && windup > 0) {
      rear = windup * 0.7;   // raise toward +Y
      spread = windup * 0.5; // splay outward
    }

    // Flinch draws legs in 10%.
    const drawIn = 1 - fl * 0.10;

    // Apply to joints (blend rest + deltas). Allocation-free.
    const r = leg.rest;
    const sx = leg.side;

    // Coxa: outward splay + windup spread + twitch.
    leg.coxa.rotation.z = r.coxaZ - sx * (spread * 0.6) + twitch * 0.5;
    leg.coxa.rotation.x = 0.2 + rear * 0.3;

    // Femur: reach out/up. Windup rears it up; scuttle swings it fore/aft.
    leg.femurJoint.rotation.z = r.femurZ * drawIn - sx * spread + swing * 0.3;
    leg.femurJoint.rotation.x = r.femurX - rear - kneeLift * 0.4;

    // Knee: folds; lifts on swing, rears on windup, draws in on flinch.
    leg.knee.rotation.z = r.kneeZ * drawIn + sx * spread * 0.5 - swing * 0.2;
    leg.knee.rotation.x = r.kneeX + kneeLift + rear * 0.5 - twitch * 0.4;
  }
}
