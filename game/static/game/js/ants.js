import { TAU, ball, clamp, limb, outlineLimb, softShadow } from './util.js';

// Proportions come from photographs.
// Tones are [lit, base, shaded].
const BROWN = { body: ['#8d6b4e', '#594333', '#2c1f16'], limb: '#3f2d20' };
const CASTES = {
  worker: { scale: 1, head: 5.6, gaster: [10, 7], gasterX: -17, ...BROWN },
  major: {
    scale: 1.25, head: 13, stance: 1.25,   // her legs touch both walls of a gallery
    gaster: [9.5, 7], gasterX: -17, limb: '#2a1c12',
    body: ['#6d4c33', '#3c2b1e', '#1a110a'], face: ['#925a38', '#59351f', '#29170c'],
  },
  queen: {
    scale: 1.5, head: 7, gaster: [23, 12.5], gasterX: -27, limb: '#150d07',
    body: ['#5b4030', '#291b12', '#0d0704'], bands: 'rgba(196,146,86,.55)',
  },
  // What the zombie fungus leaves of a worker: a charred, shrivelled husk with empty eyes.
  zombie_worker: {
    scale: 1, head: 5.2, gaster: [9, 5.4], gasterX: -16, limb: '#0e0c0b', eye: .01,
    body: ['#5a5552', '#1f1c1b', '#050404'], bands: 'rgba(150,144,136,.35)',
  },
  honeypot: { scale: 1, head: 5.6, gaster: [30, 28], gasterX: -34, ...BROWN },
  // Slave-making amazons: larger, long-legged, armed with sickles.
  amazon_worker: {
    scale: 1.4, head: 7.2, gaster: [11.5, 7], gasterX: -19, limb: '#7b2a18', hooks: true,
    body: ['#e27a54', '#ab3d26', '#4e140b'], bands: 'rgba(70,14,6,.55)',
  },
  amazon_queen: {
    scale: 1.85, head: 8, gaster: [23, 12.5], gasterX: -28, limb: '#3d0f0b', hooks: true,
    body: ['#a03a30', '#5c1411', '#210505'], bands: 'rgba(206,96,62,.5)',
  },
  // Thief ants, three times smaller than dark ants: a waist of two knots, clubbed antennae. Workers are nearly blind.
  thief_worker: {
    scale: 1 / 3, head: 5.6, gaster: [10, 6.6], gasterX: -23.5, limb: '#bd7c20', thief: true, eye: .5,
    body: ['#ffe08a', '#e3a530', '#8f5811'], bands: 'rgba(140,82,16,.5)',
  },
  thief_queen: {
    scale: .5, head: 5.4, gaster: [18, 7.2], gasterX: -31.5, limb: '#2b1a0e', thief: true,
    body: ['#5a4a3e', '#1f1714', '#070403'], bands: 'rgba(226,152,58,.8)',
  },
};

// Winged castes: a princess is the image of the queen, a prince a worker in the colours of the queen, under the same wings.
for (const race of ['', 'amazon_']) {
  const queen = CASTES[`${race}queen`];
  CASTES[`${race}princess`] = queen;
  CASTES[`${race}prince`] = { ...CASTES[`${race}worker`], limb: queen.limb, body: queen.body, bands: queen.bands, scale: race ? 1.4 : 1.1, wing: .74 };
}

// Honeydew stretches the abdomen backward, up to 1.5 times its size with 10 drops.
function casteOf(ant) {
  const caste = CASTES[ant.type];
  // To spray, the abdomen folds under the body, its tip forward between the legs.
  if (ant.strikes === 'acid') return { ...caste, gasterX: 3, tucked: true };
  if (!ant.honeydew) return caste;
  const [rx, ry] = caste.gaster;
  const swell = 1 + ant.honeydew * .05;
  return { ...caste, gaster: [rx * swell, ry * swell], gasterX: caste.gasterX - rx * (swell - 1), load: ant.honeydew / 10 };
}

/** Distance from the centre of an ant to what it holds in its mandibles: sickles hold by their tips. */
export const muzzle = ({ type }) => (7 + CASTES[type].head * (CASTES[type].hooks ? 2.8 : 2.3)) * CASTES[type].scale;

/** Body of an ant seen from above, without its legs: discs along it, as [distance ahead of its centre, radius]. */
export function bodyOf(ant) {
  const { scale, head, gaster: [long, wide], gasterX } = casteOf(ant);
  const belly = long - wide > 4 ? [[gasterX - long + wide, wide], [gasterX + long - wide, wide]] : [[gasterX, Math.max(long, wide)]];
  return [...belly, [0, 5], [5 + head * .95, head]].map(([x, r]) => [x * scale, r * scale]);
}

/** Angle of a piece of leaf in the mandibles: held by its corner, it leans forward and leaves the ant in sight. */
export function leafAngle({ angle, up }) {
  if (!up) return angle + Math.PI / 2 - .2;
  const upright = Math.atan2(up[1], up[0]) + Math.PI / 2;
  return upright + (Math.cos(angle - upright) < 0 ? -.7 : .7);
}

// Legs from back to front: hip, knee, ankle, foot (right side).
const LEGS = [
  [[-4, 3], [-10, 11.5], [-18, 17], [-22, 20.5]],
  [[0, 3.4], [-2, 13], [-6, 20], [-6.5, 23.5]],
  [[4, 3], [10, 11.5], [16, 17.5], [19.5, 19.5]],
];
const SIDE_LEGS = [
  [[-4, 1], [-10, -3.5], [-15, 7], [-18, 11]],
  [[0, 1], [-2, -2.5], [-5, 7], [-7, 11]],
  [[4, 1], [10, -3.5], [13, 7], [16.5, 11]],
];

// Tripod gait: three feet stay planted while the body moves over them, the other
// three are lifted and thrown forward. Returns [reach, lift] of a foot.
const STEP = 8.2;
function gait(ant, leg, side, t) {
  const half = (leg + (side > 0 ? 1 : 0)) % 2 / 2;
  if (!ant.moving) return [Math.sin(t * .003 + half * TAU + ant.phase) * .5, 0];
  // This cadence cancels the slip of the planted feet.
  const cycle = (ant.stride * .6 / CASTES[ant.type].scale / TAU + half) % 1;
  if (cycle < .5) return [STEP * (1 - 4 * cycle), 0];
  const k = (cycle - .5) * TAU;
  return [-STEP * Math.cos(k), Math.sin(k)];
}

/**
 * How an ant digs, bite after bite: it leans on the earth with its mandibles open, shuts them, and tugs backward by jerks.
 * `push`: shift of its body, `turn`: where it bites this time, `open`: its mandibles.
 */
export function toil(ant, t) {
  const beat = t / 1400 + ant.phase * .37;
  const bite = Math.floor(beat);
  const ease = (from, to) => {
    const k = clamp((beat - bite - from) / (to - from), 0, 1);
    return k * k * (3 - 2 * k);
  };
  const aim = (i) => .3 * Math.sin(i * 2.4 + ant.phase);
  const tug = ease(.42, .85);
  const strain = Math.sin(beat * TAU * 8) * tug * (1 - tug) * 4;
  return {
    push: (9 * (ease(0, .34) - tug) - 3 + strain * .8) * CASTES[ant.type].scale,
    turn: aim(bite - 1) + (aim(bite) - aim(bite - 1)) * ease(0, .3) + strain * .05,
    open: .1 + .8 * ease(0, .25) * (1 - ease(.34, .42)),
  };
}

/** Foot of an ant that digs, from where it stands at rest: the front legs rake the earth under the body, the others stay planted while it moves. */
function brace(ant, leg, side, t, [x, y]) {
  const { push, turn } = ant.toil;
  if (leg === 2) {
    const k = (t / 420 + ant.phase * .37 + (side > 0 ? .5 : 0)) % 1;
    const back = k < .6 ? k / .6 : (1 - k) / .4;
    return [x + 7 - 17 * back, y * (k < .6 ? 1 - .45 * back : .8 - .25 * back)];
  }
  const ahead = x - push / CASTES[ant.type].scale;
  return [ahead * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - ahead * Math.sin(turn)];
}

function legs(ctx, ant, t, lateral, sides, draw = limb) {
  LEGS.forEach((_, i) => {
    for (const side of sides) {
      const [reach, lift] = gait(ant, i, side, t);
      const joints = (lateral ? SIDE_LEGS : LEGS)[i].map(([x, y], k) => (
        lateral ? [x + reach * k / 3, y - lift * k * 1.5] : [x + reach * k / 3, y * side * (CASTES[ant.type].stance || 1) * (1 - lift * k * .05)]));
      if (ant.toil) {
        const foot = joints[3];
        const [x, y] = brace(ant, i, side, t, foot);
        joints.forEach((joint, k) => { joints[k] = [joint[0] + (x - foot[0]) * k / 3, joint[1] + (y - foot[1]) * k / 3]; });
      }
      draw(ctx, joints, [2.7, 1.9, 1.2]);
    }
  });
}

function wiggle(ant, t) {
  if (ant.partner) return Math.sin(t * .022 + ant.phase) * 4;   // antennae stroke the other's head
  if (ant.toil) return Math.sin(t * .016 + ant.phase) * 2.5;   // they feel the earth
  return ant.moving ? Math.sin(ant.stride * 1.5) * 1.1 : Math.sin(t * .004 + ant.phase) * 1.2;
}

// Mouth to mouth, both bodies rock gently.
const nudge = (ant, t) => (ant.partner ? 1.5 + Math.sin(t * .011) * 1.5 : 0);

function gaster(ctx, caste, y, light, gloss) {
  const [rx, ry] = caste.gaster;
  ball(ctx, caste.gasterX, y, rx, ry, caste.body, { light, gloss });
  if (caste.load) {
    // The liquid shows through the stretched skin.
    ctx.globalAlpha = caste.load * .6;
    ball(ctx, caste.gasterX, y, rx * .93, ry * .93, ['#ffd98a', '#c98a35', '#5a3514'], { light, gloss });
    ctx.globalAlpha = 1;
  }
  // Overlapping plates: a shaded groove with a pale edge.
  for (const k of [-.5, -.08, .34]) {
    const x = caste.gasterX + k * rx;
    const half = ry * Math.sqrt(1 - k * k) * .97;
    for (const [dx, color, width] of [[0, 'rgba(0,0,0,.35)', 1.1], [.9, caste.bands || 'rgba(235,196,150,.2)', .7]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x + dx, y - half);
      ctx.quadraticCurveTo(x + dx - rx * .16, y, x + dx, y + half);
      ctx.stroke();
    }
  }
}

// Translucent honey sphere: the light gathers opposite to where it enters.
function honey(ctx, x, y, r, light, sun) {
  const lx = Math.cos(light);
  const ly = Math.sin(light);
  const glow = ctx.createRadialGradient(x - lx * r * .45, y - ly * r * .45, r * .05, x, y, r * 1.02);
  glow.addColorStop(0, '#ffe08a');
  glow.addColorStop(.42, '#e9a93a');
  glow.addColorStop(.8, '#b36d1b');
  glow.addColorStop(1, '#6b3a0d');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * .95, 0, 0, TAU);
  ctx.fill();
  const film = ctx.createRadialGradient(x + lx * r * .5, y + ly * r * .5, 0, x + lx * r * .5, y + ly * r * .5, r * .55);
  film.addColorStop(0, `rgba(255,244,222,${sun ? .75 : .34})`);
  film.addColorStop(1, 'rgba(255,240,214,0)');
  ctx.fillStyle = film;
  ctx.fill();
}

// The three chitin plates are fixed on the skin, in a row along the back: angle from
// the waist, half length, half width. Every view projects these same plates.
const PLATES = [[.85, .11, .22], [1.6, .14, .3], [2.35, .11, .22]];

// `front` points to the waist, `back` to the dorsal side, which leans by `tilt` toward the viewer.
function plates(ctx, x, y, r, front, back, tilt) {
  const lean = Math.cos(tilt);
  for (const [angle, length, width] of PLATES) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const mix = (a, b, k) => [0, 1].map((i) => (front[i] * a + back[i] * b) * k * r);
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(...mix(-s, c * lean, length), ...mix(0, Math.sin(tilt), width), ...mix(c, s * lean, .92));
    ball(ctx, 0, 0, 1, 1, ['#4b3a30', '#1d130d', '#0a0604']);
    ctx.restore();
  }
}

// Long smooth sickles, wide open, crossing at the tips when they snap. Still on what they hold.
function sickles(ctx, headX, head, t, { phase, strikes, laden }) {
  const snap = laden ? .5 : strikes === 'melee' ? .5 + .5 * Math.sin(t * .012 + phase) : Math.max(0, Math.sin(t * .0021 + phase * 1.7)) ** 6;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(headX + head * .55, side * head * .5);
    ctx.scale(head, head * side);
    ctx.rotate(.2 - snap * .55);
    ctx.beginPath();
    ctx.moveTo(-.2, -.28);
    ctx.bezierCurveTo(.35, .1, .7, .42, 1.1, .3);
    ctx.quadraticCurveTo(1.62, .1, 1.72, -.52);        // needle tip, turned inward
    ctx.bezierCurveTo(1.86, .2, 1.5, .72, .98, .72);
    ctx.bezierCurveTo(.5, .72, .1, .5, -.2, .32);
    const steel = ctx.createLinearGradient(0, 0, 1.7, 0);
    steel.addColorStop(0, '#6b1d10');
    steel.addColorStop(.5, '#2a0b07');
    steel.addColorStop(1, '#0c0403');
    ctx.fillStyle = steel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,160,.45)';
    ctx.lineWidth = .06;
    ctx.beginPath();
    ctx.moveTo(.3, .58);
    ctx.bezierCurveTo(.8, .74, 1.4, .6, 1.62, .1);
    ctx.stroke();
    ctx.restore();
  }
}

// Spines on the thorax.
function spines(ctx, caste) {
  ctx.fillStyle = caste.body[2];
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-3, 2 * side);
    ctx.lineTo(-10.5, 6.8 * side);
    ctx.lineTo(-5.6, 1.6 * side);
    ctx.fill();
  }
}

// Two pairs of membranes hinged on the thorax and folded back over the whole abdomen: hind wings below, longer fore wings above.
function wings(ctx, sides, y, size = 1) {
  for (const [x, length, width, spread] of [[-4, 43 * size, 11 * size, .42], [.5, 56 * size, 13.5 * size, .16]]) {
    for (const side of sides) {
      ctx.save();
      ctx.translate(x, y + side * 2.6);
      ctx.scale(-1, -side);   // the leading edge is outside
      ctx.rotate(-spread);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(length * .3, -width * .35, length * .8, -width * .5, length, width * .3);
      ctx.bezierCurveTo(length * 1.02, width * 1.1, length * .55, width * 1.5, length * .3, width * .9);
      ctx.quadraticCurveTo(length * .1, width * .5, 0, 0);
      const film = ctx.createLinearGradient(0, 0, length, width);
      film.addColorStop(0, 'rgba(214,170,104,.62)');
      film.addColorStop(.35, 'rgba(236,226,204,.42)');
      film.addColorStop(1, 'rgba(226,234,244,.5)');
      ctx.fillStyle = film;
      ctx.fill();
      ctx.strokeStyle = 'rgba(92,58,26,.75)';
      ctx.lineWidth = .45;
      ctx.stroke();
      ctx.clip();
      ctx.beginPath();
      for (const [bend, end] of [[-.12, .05], [.25, .55], [.6, 1.05]]) {
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(length * .45, width * bend, length, width * end);
      }
      for (const k of [.42, .66]) {
        ctx.moveTo(length * k, -width * .3);
        ctx.lineTo(length * (k + .05), width * 1.2);
      }
      ctx.lineWidth = .35;
      ctx.stroke();
      // Leading edge, thicker.
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(length * .3, -width * .35, length * .8, -width * .5, length, width * .3);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function shadowOf(ctx, caste, draw) {
  ctx.save();
  ctx.globalAlpha = .2;
  ctx.fillStyle = '#1d1a0c';
  ctx.beginPath();
  draw();
  for (const [x, rx, ry] of [[caste.gasterX, ...caste.gaster], [6 + caste.head * .85, caste.head, caste.head * .9], [0, 8, 5]]) {
    ctx.moveTo(x + rx, 0);
    ctx.ellipse(x, 0, rx, ry, 0, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

/** Seen from above. `sun`: direct light, cast shadow and reflections; else a blurred shadow only. */
export function drawAntTop(ctx, ant, t, sun) {
  const caste = casteOf(ant);
  const { head, body, limb: dark } = caste;
  const headX = 5 + head * .95;
  const angle = ant.angle + (ant.toil?.turn ?? 0);
  const light = -2.2 - angle;
  const gloss = sun ? .75 : 0;

  ctx.save();
  const nod = nudge(ant, t);
  ctx.translate(ant.sx + Math.cos(ant.angle) * nod, ant.sy + Math.sin(ant.angle) * nod);
  ctx.save();
  ctx.translate((sun ? 5 : 2) * caste.scale, (sun ? 7 : 5) * caste.scale);
  ctx.rotate(angle);
  ctx.scale(caste.scale, caste.scale);
  if (!sun) {
    const tail = caste.gasterX - caste.gaster[0];
    const front = headX + head;
    softShadow(ctx, (tail + front) / 2, 0, (front - tail) * .72, Math.max(caste.gaster[1], head) * 2.1, .6);
  }
  if (sun) shadowOf(ctx, caste, () => ant.dead || legs(ctx, ant, t, false, [-1, 1], outlineLimb));
  ctx.restore();
  ctx.rotate(angle);
  ctx.scale(caste.scale, caste.scale);

  ctx.strokeStyle = dark;
  if (!ant.dead) legs(ctx, ant, t, false, [-1, 1]);
  const w = wiggle(ant, t);
  for (const side of [-1, 1]) {
    // Lyre antennae: sideways scape, sharp elbow, funiculus opening forward.
    const elbow = [headX + head * .5 + 3 + w * .3, side * (head * .6 + 6)];
    limb(ctx, [[headX + head * .5, side * head * .5], elbow], [1.6]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(...elbow);
    ctx.quadraticCurveTo(elbow[0] + 7, elbow[1] + side, elbow[0] + 12 + w, elbow[1] + side * 3.5);
    ctx.stroke();
    if (caste.thief) limb(ctx, [[elbow[0] + 7.5 + w * .6, elbow[1] + side * 1.5], [elbow[0] + 12 + w, elbow[1] + side * 3.5]], [2.7]);
  }

  if (ant.type === 'honeypot') {
    const [r] = caste.gaster;
    honey(ctx, caste.gasterX, 0, r, light, sun);
    plates(ctx, caste.gasterX, 0, r, [1, 0], [0, 1], Math.PI / 2);
  } else {
    if (caste.thief) for (const [x, r] of [[-12, 2.5], [-8, 2.1]]) ball(ctx, x, 0, r * .9, r, body, { light });
    else if (!/queen|princess/.test(ant.type) && !caste.tucked) ball(ctx, -7.4, 0, 2.3, 2.1, body, { light });
    gaster(ctx, caste, 0, light, gloss);
  }
  ball(ctx, -3.6, 0, 4.4, 3.6, body, { light });
  ball(ctx, 1.8, 0, 5.4, 4.7, body, { light, gloss: gloss * .7 });

  if (ant.winged) wings(ctx, [-1, 1], 0, caste.wing);
  if (caste.hooks) spines(ctx, caste);
  // Mandibles are drawn first so that the head swallows their base.
  const open = ant.toil ? ant.laden ? .26 : ant.toil.open : ant.grinding || ant.strikes === 'melee' ? .45 + .4 * Math.sin(t * .012 + ant.phase)
    : ant.laden ? .26 : ant.selected || ant.partner ? .5 : .26 + .08 * Math.sin(t * .0016 + ant.phase);
  ctx.fillStyle = dark;
  if (caste.hooks) sickles(ctx, headX, head, t, ant);
  else for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(headX + head * .5, side * head * .72);
    ctx.quadraticCurveTo(headX + head * 1.45, side * head * .72, headX + head * 1.55, side * head * open * .6);
    ctx.quadraticCurveTo(headX + head * 1.2, side * head * .3, headX + head * .5, side * head * .15);
    ctx.fill();
  }
  const face = caste.face || body;
  if (ant.type === 'major') {
    // Heart-shaped head in one piece: notched behind, narrower in front.
    ctx.save();
    ctx.translate(headX, 0);
    ctx.scale(head, head);
    ctx.beginPath();
    ctx.moveTo(-.72, 0);
    ctx.bezierCurveTo(-1.12, -.2, -1.15, -.98, -.3, -.98);
    ctx.bezierCurveTo(.4, -.98, .92, -.8, .98, -.3);
    ctx.quadraticCurveTo(1.04, 0, .98, .3);
    ctx.bezierCurveTo(.92, .8, .4, .98, -.3, .98);
    ctx.bezierCurveTo(-1.15, .98, -1.12, .2, -.72, 0);
    ctx.clip();
    ball(ctx, 0, 0, 1.25, 1.15, face, { light, gloss: gloss * .7 });
    const groove = ctx.createLinearGradient(-.75, 0, -.1, 0);
    groove.addColorStop(0, 'rgba(15,7,2,.55)');
    groove.addColorStop(1, 'rgba(15,7,2,0)');
    ctx.strokeStyle = groove;
    ctx.lineWidth = .08;
    ctx.beginPath();
    ctx.moveTo(-.75, 0);
    ctx.lineTo(-.1, 0);
    ctx.stroke();
    ctx.restore();
  } else {
    ball(ctx, headX, 0, head * 1.08, head * .95, face, { light, gloss: gloss * .8 });
  }
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#120a06';
    ctx.beginPath();
    ctx.ellipse(headX + head * .3, side * head * .66, 1.6 * (caste.eye || 1), 1.1 * (caste.eye || 1), side * .3, 0, TAU);
    ctx.fill();
    if (sun) {
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.fillRect(headX + head * .3, side * head * .66 - .6, .7, .7);
    }
  }
  ctx.restore();
}

/** On its back, legs curled up. It shrinks from the tail to the head as it is carved. */
export function drawDeadAnt(ctx, { type, sx, sy, angle, left, phase }, sun) {
  const ant = { type: type.slice('dead_'.length), sx, sy, angle, phase, dead: true, stride: 0, honeydew: 0, winged: type.includes('prince') };
  const { scale, head, gaster: [rx], gasterX, limb: dark } = CASTES[ant.type];
  const [tail, front] = [gasterX - rx, 5 + head * 2];
  const cut = left === 1 ? -999 : tail + (front - tail) * .85 * (1 - left);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.beginPath();
  for (let i = -20; i <= 20; i++) ctx.lineTo(cut + (i % 2 ? 2 : 0), i * 4);
  ctx.lineTo(999, 80);
  ctx.lineTo(999, -80);
  ctx.clip();
  ctx.save();
  ctx.scale(1 / scale, 1 / scale);
  ctx.rotate(-angle);
  ctx.translate(-sx, -sy);
  drawAntTop(ctx, ant, 0, sun);
  ctx.restore();
  ctx.strokeStyle = dark;
  for (const side of [-1, 1]) {
    for (const [x, lean] of [[-4, -5], [0, -1], [4, 4]]) limb(ctx, [[x, side * 1.5], [x + lean, side * 8.5], [x + lean * .4, side * 4.5], [x - lean * .3, side * 1]], [2.4, 1.7, 1.1]);
  }
  ctx.restore();
}

/** Profile, feet on a surface. `up` is the direction leaving that surface. */
export function drawAntSide(ctx, ant, t, sun, up) {
  const caste = casteOf(ant);
  const { head, body, limb: dark } = caste;
  const mirror = Math.sin(ant.angle) * up[0] - Math.cos(ant.angle) * up[1] < 0 ? -1 : 1;
  const light = mirror * (-Math.PI / 2 - ant.angle);
  const gloss = sun ? .6 : 0;
  // A sphere wider than the legs lifts the body.
  const lift = ant.type === 'honeypot' ? 17 : ['queen', 'princess'].includes(ant.type) ? 3 : 0;
  const headX = 5 + head * .9;

  ctx.save();
  const nod = nudge(ant, t);
  ctx.translate(ant.sx + Math.cos(ant.angle) * nod, ant.sy + Math.sin(ant.angle) * nod);
  ctx.rotate(ant.angle);
  ctx.scale(caste.scale, caste.scale * mirror);
  if (sun && !ant.dead) {
    ctx.fillStyle = 'rgba(12,22,6,.32)';
    ctx.beginPath();
    ctx.ellipse(-4, 11.5, 22, 2.6, 0, 0, TAU);
    ctx.fill();
  } else if (!ant.dead) {
    softShadow(ctx, -4 + (lift > 10 ? caste.gasterX * .5 : 0), 11.5, lift > 10 ? 50 : 32, 6, .7);
  }
  ctx.strokeStyle = '#1b120b';
  legs(ctx, ant, t, true, [-1]);
  const w = wiggle(ant, t);
  if (lift > 10) {
    honey(ctx, caste.gasterX, 11 - caste.gaster[1], caste.gaster[0], light, sun);
    plates(ctx, caste.gasterX, 11 - caste.gaster[1], caste.gaster[0], [1, 0], [0, -1], .7);
  } else {
    if (caste.thief) for (const [x, r] of [[-12, 2.6], [-8, 3]]) ball(ctx, x, -2, r * .75, r, body, { light });
    else if (!caste.tucked) ball(ctx, -7.2, -2, 2.2, 3, body, { light });
    gaster(ctx, caste, caste.tucked ? 5 : -1 - lift, light, gloss);
  }
  // The front of the body rears up to let the abdomen through.
  const rear = () => {
    ctx.save();
    if (!caste.tucked) return;
    ctx.translate(-5, -1);
    ctx.rotate(-.5);
    ctx.translate(5, -3);
  };
  rear();
  ball(ctx, -3.4, -1, 4.6, 3.6, body, { light });
  ball(ctx, 2, -2.2, 5.4, 4.4, body, { light, gloss: gloss * .6 });
  if (ant.winged) wings(ctx, [-1], -4, caste.wing);
  ctx.restore();
  ctx.strokeStyle = dark;
  legs(ctx, ant, t, true, [1]);
  rear();

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(headX + head * .5, -2);
  ctx.quadraticCurveTo(headX + head * 1.4, -2 + head * .3, headX + head * 1.25, -2 + head * .85);
  ctx.quadraticCurveTo(headX + head * .8, -2 + head * .75, headX + head * .3, -2 + head * .7);
  ctx.fill();
  ball(ctx, headX, -2.6, head * 1.05, head * .95, caste.face || body, { light, gloss: gloss * .7 });
  for (const back of [0, 2.4]) {
    const elbow = [headX + head * .6 + 3 + back + w * .3, -3 - head * .5 - 7];
    limb(ctx, [[headX + head * .6, -3 - head * .4], elbow], [1.5]);
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(...elbow);
    ctx.quadraticCurveTo(elbow[0] + 7, elbow[1] - 2, elbow[0] + 12 + w, elbow[1] + 4);
    ctx.stroke();
    if (caste.thief) limb(ctx, [[elbow[0] + 8 + w * .6, elbow[1] + .8], [elbow[0] + 12 + w, elbow[1] + 4]], [2.5]);
  }
  ctx.fillStyle = '#120a06';
  ctx.beginPath();
  ctx.arc(headX + head * .4, -4, 1.3 * (caste.eye || 1), 0, TAU);
  ctx.fill();
  ctx.fillStyle = sun ? 'rgba(255,255,255,.85)' : 'rgba(255,235,200,.35)';
  ctx.beginPath();
  ctx.arc(headX + head * .45, -4.5, .5 * (caste.eye || 1), 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

/** Greenish swarm of spores around an ant sick with the zombie fungus. */
export function drawSpores(ctx, ant, t) {
  const [c, s] = [Math.cos(ant.angle), Math.sin(ant.angle)];
  const mote = (x, y, r, alpha) => {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `rgba(226,255,150,${alpha})`);
    glow.addColorStop(.35, `rgba(146,204,62,${alpha * .8})`);
    glow.addColorStop(1, 'rgba(88,150,30,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  mote(ant.sx - c * 6, ant.sy - s * 6, 26, .25);
  for (let i = 0; i < 30; i++) {
    const own = i * 2.4 + ant.phase;
    // No further than her body.
    const along = -5 + Math.cos(own) * 20 * Math.sqrt(i / 30) + Math.sin(t * .0019 + own) * 4;
    const across = Math.sin(own) * 11 * Math.sqrt(i / 30) + Math.sin(t * .0026 + own * 1.7) * 4;
    const [x, y] = [ant.sx + c * along - s * across, ant.sy + s * along + c * across];
    const alpha = .75 + .25 * Math.sin(t * .005 + own);
    mote(x, y, 2.5 + i % 3 * .7, alpha * .8);
    ctx.fillStyle = `rgba(${i % 3 ? '62,112,20' : '214,246,120'},${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, .8 + i % 3 * .25, 0, TAU);
    ctx.fill();
  }
}

/** Charred husk of a worker, in profile, held by her mandibles deep in a plant: the zombie fungus grows out of her nape, and its spores rain down. */
export function drawZombie(ctx, ant, t) {
  const mirror = Math.sin(ant.angle) * ant.up[0] - Math.cos(ant.angle) * ant.up[1] < 0 ? -1 : 1;
  ctx.save();
  ctx.translate(ant.sx, ant.sy);
  ctx.rotate(ant.angle);
  ctx.scale(1, mirror);
  ctx.save();
  // Head down, abdomen in the air.
  ctx.translate(6, 11);
  ctx.rotate(.45);
  ctx.translate(-6, -9);
  drawAntSide(ctx, { ...ant, moving: false, stride: 0, honeydew: 0, phase: 0, dead: true, sx: 0, sy: 0, angle: 0 }, 0, true, [0, -1]);
  // Cracks and ash.
  ctx.lineWidth = .6;
  for (let i = 0; i < 16; i++) {
    const [x, y, r] = [[-16, -1, 7], [0, -2, 5], [9.7, -2.6, 4]][i % 3];
    const a = i * 2.4;
    const [px, py] = [x + Math.cos(a) * r * .55, y + Math.sin(a) * r * .45];
    ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,.8)' : 'rgba(168,160,150,.45)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a * 3) * 2, py + Math.sin(a * 3) * 1.6);
    ctx.lineTo(px + Math.cos(a * 3 + .9) * 3.6, py + Math.sin(a * 3 + .9) * 2.6);
    ctx.stroke();
  }
  // Pale down at every joint of the body.
  ctx.lineCap = 'round';
  ctx.lineWidth = .5;
  for (let i = 0; i < 70; i++) {
    const [x, y, r] = [[-16, -1, 7], [-7, -2, 3.5], [0, -2, 6], [6, -3, 5]][i % 4];
    const a = i * 2.4;
    const [px, py] = [x + Math.cos(a) * r * .85, y + Math.sin(a) * r * .7];
    ctx.strokeStyle = `rgba(240,236,218,${.35 + i % 5 * .1})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a) * 3 + Math.sin(i * 7), py + Math.sin(a) * 2.6);
    ctx.stroke();
  }
  for (const [x, y, r] of [[5, -6.5, 3], [2, -5.8, 2.2], [-7, -3.5, 2], [-12, -6, 2.4]]) ball(ctx, x, y, r * 1.2, r * .8, ['#fffdf2', '#e2dcc6', '#a79f86'], { light: -1.8 });
  ctx.restore();
  // Mandibles sunk into the bark, that swells and darkens around them.
  ctx.fillStyle = 'rgba(52,34,14,.55)';
  ctx.beginPath();
  ctx.ellipse(16, 12.6, 5.5, 2.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0e0c0b';
  for (const [from, to] of [[12.2, 13.2], [15.4, 18]]) {
    ctx.beginPath();
    ctx.moveTo(from - 1.5, 5.5);
    ctx.quadraticCurveTo(from - .5, 10, to, 14);
    ctx.quadraticCurveTo(from + 2.4, 10, from + 1.8, 5.5);
    ctx.fill();
  }
  // The stalk, that hardly sways.
  const sway = Math.sin(t * .0011 + ant.phase) * 1.5;
  const stalk = Array.from({ length: 25 }, (_, i) => {
    const k = i / 24;
    return [11 - 15 * k + 22 * k * k + sway * k * k, -2 - 62 * k];
  });
  for (const [dx, color, thick] of [[.7, '#4c2d1c', 1], [0, '#9a6a48', .8], [-.5, '#cfa67c', .35]]) {
    ctx.strokeStyle = color;
    limb(ctx, stalk.map(([x, y]) => [x + dx, y]), stalk.map((_, i) => (3.4 - 2.4 * i / 24) * thick));
  }
  // The fruit, on its side, covered with pores.
  const [fx, fy] = stalk[15];
  ball(ctx, fx + 1.5, fy, 6.6, 6, ['#e79a5c', '#a5502a', '#4a1d10'], { light: -2, gloss: .25 });
  for (let i = 0; i < 26; i++) {
    const [a, d] = [i * 2.4, Math.sqrt((i + .5) / 26) * 5.6];
    ball(ctx, fx + 1.5 + Math.cos(a) * d, fy + Math.sin(a) * d * .9, 1, .9, ['#ffcf98', '#8b3f20', '#3a140a'], { light: -2 });
  }
  ctx.restore();
  // Spores fall straight down, however the ant hangs.
  const [c, s] = [Math.cos(ant.angle), Math.sin(ant.angle)];
  const [x, y] = [ant.sx + c * (fx + 1.5) - s * fy * mirror, ant.sy + s * (fx + 1.5) + c * fy * mirror];
  for (let i = 0; i < 30; i++) {
    const k = (t / 5200 + i * .618) % 1;
    const drift = Math.sin(i * 5.1) * (5 + 30 * k) + Math.sin(t * .0012 + i) * 3;
    ctx.fillStyle = `rgba(${i % 2 ? '206,240,120' : '150,200,70'},${.95 * Math.min(1, k * 8, (1 - k) * 3)})`;
    ctx.beginPath();
    ctx.arc(x + drift, y + 3 + 95 * k, .8 + i % 3 * .3, 0, TAU);
    ctx.fill();
  }
}

/** Spores that drift down all over a plant in bloom. `rect`: what the view shows. */
export function drawSporeRain(ctx, { x0, y0, x1, y1 }, t) {
  const [column, period] = [32, 900];
  for (let i = Math.ceil(x0 / column); i * column < x1; i++) {
    for (let k = 0; k < 5; k++) {
      const own = i * 7.3 + k * 2.4;
      const x = i * column + Math.sin(own * 5.1) * 40 + Math.sin(t * .0006 + own) * 14;
      const fall = (own * 377 + k * 181 + t * (.014 + .005 * Math.sin(own * 3))) % period;
      ctx.globalAlpha = .7 + .3 * Math.sin(t * .002 + own);
      for (let y = y0 - ((y0 - fall) % period + period) % period; y < y1; y += period) {
        for (const [r, color] of [[3.4, '196,240,90,.13'], [2.2, '196,240,90,.22'], [1, k % 3 ? '226,255,150' : '72,122,24']]) {
          ctx.fillStyle = `rgba(${color})`;
          ctx.beginPath();
          ctx.arc(x, y, r * (1.1 + k % 3 * .4), 0, TAU);
          ctx.fill();
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** Crumbs of earth thrown behind an ant that digs. */
export function drawCrumbs(ctx, ant, t) {
  for (let i = 0; i < 7; i++) {
    const k = (t / 900 + i / 7 + ant.phase * .13) % 1;
    const side = Math.sin(i * 5.3 + ant.phase);
    const far = 22 - k * 62;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = i % 2 ? '#a97b54' : '#6f4c31';
    ctx.beginPath();
    ctx.arc(ant.sx + Math.cos(ant.angle) * far - Math.sin(ant.angle) * side * (10 + 22 * k),
      ant.sy + Math.sin(ant.angle) * far + Math.cos(ant.angle) * side * (10 + 22 * k) - Math.sin(k * Math.PI) * 14, 2.2 + i % 3, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Formic acid: a thin straight jet from the tip of the abdomen, once per second. */
export function drawAcid(ctx, ant, foe, t) {
  const k = (t / 1000 + ant.phase * .37) % 1;
  if (k > .62) return;
  const along = [Math.cos(ant.angle), Math.sin(ant.angle)];
  const low = ant.up ? 5 : 0;   // in profile, the tip is close to the ground
  const x0 = ant.sx + along[0] * 14 - (ant.up ? ant.up[0] * low : 0);
  const y0 = ant.sy + along[1] * 14 - (ant.up ? ant.up[1] * low : 0);
  const reach = Math.min(1, k / .16);
  const x1 = x0 + (foe.sx - x0) * reach;
  const y1 = y0 + (foe.sy - y0) * reach;
  const fade = k < .4 ? 1 : 1 - (k - .4) / .22;
  const jet = ctx.createLinearGradient(x0, y0, x1, y1);
  jet.addColorStop(0, `rgba(255,255,255,${.95 * fade})`);
  jet.addColorStop(1, `rgba(236,246,255,${.45 * fade})`);
  ctx.strokeStyle = jet;
  ctx.lineCap = 'round';
  for (const [width, alpha] of [[5, .35], [1.7, 1]]) {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (reach < 1) return;
  // It breaks into a mist on the enemy.
  const mist = ctx.createRadialGradient(x1, y1, 0, x1, y1, 15);
  mist.addColorStop(0, `rgba(255,255,255,${.55 * fade})`);
  mist.addColorStop(1, 'rgba(236,246,255,0)');
  ctx.fillStyle = mist;
  ctx.beginPath();
  ctx.arc(x1, y1, 15, 0, TAU);
  ctx.fill();
}

/** Honeypot clinging to a stalactite, sphere down. */
/** A honeypot, or a worker that waits to be fed. */
export function drawHoneypotHanging(ctx, ant, t) {
  const { body, limb: dark } = CASTES.honeypot;
  const flip = ant.phase % 2 ? 1 : -1;
  ctx.save();
  ctx.translate(ant.sx, ant.sy);
  ctx.rotate(Math.sin(t * .0009 + ant.phase) * .035);
  ctx.scale(flip, 1);
  ctx.strokeStyle = dark;
  for (const [knee, foot] of [[[-9, 4], [-3, -7]], [[-11, 11], [-4, -3]], [[8, 3], [3, -8]], [[10, 9], [4, -4]], [[-7, 0], [-1, -10]], [[7, 0], [1, -9]]]) {
    limb(ctx, [[0, 9], knee, foot], [2.4, 1.4]);
  }
  if (ant.type === 'worker') {
    ball(ctx, 0, 27, 7.5, 11, CASTES.worker.body, { light: -1.6 });
  } else {
    honey(ctx, 0, 45, 29, -Math.PI / 2, false);
    plates(ctx, 0, 45, 29, [0, -1], [1, 0], .7);
  }
  ball(ctx, 0, 13, 3.8, 5, body, { light: -1.6 });
  ball(ctx, 1, 7, 4.4, 4.6, body, { light: -1.6 });
  limb(ctx, [[8, 0], [15, -3], [20, 4]], [1.5, 1.1]);
  limb(ctx, [[8, 0], [13, -6], [20, -4]], [1.5, 1.1]);
  ball(ctx, 7, 3, 5.8, 5.2, body, { light: -1.6 });
  ctx.fillStyle = '#120a06';
  ctx.beginPath();
  ctx.arc(9.5, 2, 1.2, 0, TAU);
  ctx.fill();
  ctx.restore();
}
