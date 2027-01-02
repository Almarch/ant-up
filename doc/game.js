// Written by `python manage.py build_wiki`: do not edit.
const Game = {};
Game.util = (() => {
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, k) => a + (b - a) * k;

// Seeded generator (mulberry32): decor must be identical on every client.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return [canvas, canvas.getContext('2d')];
}

// Closed smooth curve through the middles of the outline's edges.
function smooth(ctx, points) {
  const last = points[points.length - 1];
  ctx.moveTo((last[0] + points[0][0]) / 2, (last[1] + points[0][1]) / 2);
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  });
  ctx.closePath();
}

function polyline(ctx, points) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

// Shaded ellipsoid. `light` is the direction of the light in the current frame,
// `gloss` the strength of the specular reflection.
function ball(ctx, x, y, rx, ry, [bright, base, dark], { turn = 0, light = -2.2, gloss = 0 } = {}) {
  const lx = Math.cos(light - turn);
  const ly = Math.sin(light - turn);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(rx, ry);
  const shade = ctx.createRadialGradient(lx * .45, ly * .45, .05, lx * .15, ly * .15, 1.15);
  shade.addColorStop(0, bright);
  shade.addColorStop(.45, base);
  shade.addColorStop(1, dark);
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  if (gloss) {
    const shine = ctx.createRadialGradient(lx * .5, ly * .5, 0, lx * .5, ly * .5, .42);
    shine.addColorStop(0, `rgba(255,250,235,${gloss})`);
    shine.addColorStop(.35, `rgba(255,246,225,${gloss * .45})`);
    shine.addColorStop(1, 'rgba(255,246,225,0)');
    ctx.fillStyle = shine;
    ctx.fill();
  }
  ctx.restore();
}

// Blurred shadow without a direction, for places the sun does not reach.
function softShadow(ctx, x, y, rx, ry, alpha = .5) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const shade = ctx.createRadialGradient(0, 0, .45, 0, 0, 1);
  shade.addColorStop(0, `rgba(16,7,2,${alpha})`);
  shade.addColorStop(1, 'rgba(16,7,2,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/** Adds a limb to the current path. Filled all at once, a whole body casts a single even shadow. */
function outlineLimb(ctx, joints, widths) {
  for (let i = 1; i < joints.length; i++) {
    const [[ax, ay], [bx, by]] = [joints[i - 1], joints[i]];
    const r = widths[i - 1] / 2;
    const a = Math.atan2(by - ay, bx - ax);
    ctx.moveTo(ax + Math.sin(a) * -r, ay + Math.cos(a) * r);
    ctx.arc(ax, ay, r, a + Math.PI / 2, a + Math.PI * 1.5);
    ctx.arc(bx, by, r, a - Math.PI / 2, a + Math.PI / 2);
    ctx.closePath();
  }
}

// Limb with a thickness that decreases along its joints.
function limb(ctx, joints, widths) {
  ctx.lineCap = 'round';
  for (let i = 1; i < joints.length; i++) {
    ctx.lineWidth = widths[i - 1];
    ctx.beginPath();
    ctx.moveTo(...joints[i - 1]);
    ctx.lineTo(...joints[i]);
    ctx.stroke();
  }
}

return { TAU, clamp, lerp, rng, canvasOf, smooth, polyline, ball, softShadow, outlineLimb, limb };
})();
Game.ants = (() => {
const { TAU, ball, clamp, limb, outlineLimb, softShadow } = Game.util;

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
const muzzle = ({ type }) => (7 + CASTES[type].head * (CASTES[type].hooks ? 2.8 : 2.3)) * CASTES[type].scale;

/** Body of an ant seen from above, without its legs: discs along it, as [distance ahead of its centre, radius]. */
function bodyOf(ant) {
  const { scale, head, gaster: [long, wide], gasterX } = casteOf(ant);
  const belly = long - wide > 4 ? [[gasterX - long + wide, wide], [gasterX + long - wide, wide]] : [[gasterX, Math.max(long, wide)]];
  return [...belly, [0, 5], [5 + head * .95, head]].map(([x, r]) => [x * scale, r * scale]);
}

/** Angle of a piece of leaf in the mandibles: held by its corner, it leans forward and leaves the ant in sight. */
function leafAngle({ angle, up }) {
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
function toil(ant, t) {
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
function drawAntTop(ctx, ant, t, sun) {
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
function drawDeadAnt(ctx, { type, sx, sy, angle, left, phase }, sun) {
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
function drawAntSide(ctx, ant, t, sun, up) {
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
function drawSpores(ctx, ant, t) {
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
function drawZombie(ctx, ant, t) {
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
function drawSporeRain(ctx, { x0, y0, x1, y1 }, t) {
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
function drawCrumbs(ctx, ant, t) {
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
function drawAcid(ctx, ant, foe, t) {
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
function drawHoneypotHanging(ctx, ant, t) {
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

return { muzzle, bodyOf, leafAngle, toil, drawAntTop, drawDeadAnt, drawAntSide, drawSpores, drawZombie, drawSporeRain, drawCrumbs, drawAcid, drawHoneypotHanging };
})();
Game.critters = (() => {
const { TAU, ball, limb, softShadow } = Game.util;

// ---------------------------------------------------------------- brood

// The light never turns: the shading stays put while the marks of the skin roll with the body, hence the volume.
const LIGHT = -2.2;

// Light that the ground sends back under a round body, and the edge that it leaves in the dark.
function underside(ctx, rx, ry, angle, glow) {
  const [lx, ly] = [Math.cos(LIGHT - angle), Math.sin(LIGHT - angle)];
  ctx.save();
  ctx.scale(rx, ry);
  const rim = ctx.createRadialGradient(lx * .32, ly * .32, .72, lx * .1, ly * .1, 1.06);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(.6, 'rgba(40,18,8,.3)');
  rim.addColorStop(1, glow);
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// The brood of the amazons is larger, with an orange tinge. That of the thief ants is as small as they are, with a yellow one.
const isAmazon = (unit) => unit.type.startsWith('amazon');
const isThief = (unit) => unit.type.startsWith('thief');
const broodScale = (unit) => (isAmazon(unit) ? 1.4 : isThief(unit) ? 1 / 3 : 1);
/** Half the length of a brood. */
const broodHalf = (unit) => ({ egg: 6, larva: 14, cocoon: 19, pupa: 18 })[unit.type.split('_').pop()] * broodScale(unit);

/** Pearly and slightly translucent: the germ shows through the shell. */
function drawEgg(ctx, egg) {
  const tones = isAmazon(egg) ? ['#ffe9d2', '#f0b184', '#a85a38'] : isThief(egg) ? ['#fffdf1', '#efe2bf', '#ab9574'] : ['#ffffff', '#ece7e6', '#aaa0a6'];
  const { angle, roll = 0 } = egg;
  ctx.save();
  ctx.translate(egg.sx, egg.sy);
  ctx.scale(broodScale(egg), broodScale(egg));
  ctx.rotate(angle);
  ball(ctx, 0, 0, 6.2, 4.3, tones, { light: LIGHT - angle });
  const facing = Math.cos(roll + .5);
  if (facing > 0) {
    ctx.fillStyle = isAmazon(egg) ? 'rgba(178,84,44,.3)' : 'rgba(150,128,140,.3)';
    ctx.beginPath();
    ctx.ellipse(1.4, Math.sin(roll + .5) * 3.2, 2.5, 1.5 * facing, 0, 0, TAU);
    ctx.fill();
  }
  underside(ctx, 6.2, 4.3, angle, 'rgba(255,236,220,.3)');
  const [lx, ly] = [Math.cos(LIGHT - angle), Math.sin(LIGHT - angle)];
  ball(ctx, lx * 2.8, ly * 1.9, 1.5, 1, ['rgba(255,255,255,.95)', 'rgba(255,255,255,.5)', 'rgba(255,255,255,0)']);
  ctx.restore();
}

/** Plump C-shaped grub, softly wriggling. */
function drawLarva(ctx, larva, t) {
  const wave = Math.sin(t * .0005 + larva.phase);
  ctx.save();
  ctx.translate(larva.sx, larva.sy + 2 * broodScale(larva));
  const tones = isAmazon(larva) ? ['#fff0dc', '#f2bd90', '#b06a42'] : isThief(larva) ? ['#fffcea', '#f0deaf', '#b39664'] : ['#fffdf4', '#eee2cb', '#b39d80'];
  ctx.scale(broodScale(larva), broodScale(larva));
  ctx.rotate(larva.angle);
  ctx.transform(1, 0, Math.sin(larva.roll || 0) * .3, Math.cos(larva.roll || 0), 0, 0);   // it rocks on its back
  ctx.translate(0, -3);
  for (let i = 0; i < 11; i++) {
    const k = i / 10;
    const a = Math.PI * (1.08 + k * (.95 + wave * .06));
    const r = 3.1 + Math.sin((1 - k) * 2.4 + .35) * 3.1;
    ball(ctx, Math.cos(a) * 11, Math.sin(a) * 10 + 6, r * .82, r, tones, { turn: a, light: LIGHT - larva.angle });
  }
  // Amber mouthparts on the thin end.
  const a = Math.PI * (2.09 + wave * .06);
  ball(ctx, Math.cos(a) * 11, Math.sin(a) * 10 + 7.5, 1.9, 1.5, ['#d9b27e', '#a97b48', '#6d4a28']);
  ctx.restore();
}

/** Matte silk cocoon, larger than a worker. */
function drawCocoon(ctx, cocoon) {
  ctx.save();
  ctx.translate(cocoon.sx, cocoon.sy);
  ctx.rotate(cocoon.angle);
  const tones = isAmazon(cocoon) ? ['#f8cfa0', '#d98f58', '#7c3f22'] : ['#efe2c4', '#d5c09a', '#8d7550'];
  ctx.scale(broodScale(cocoon), broodScale(cocoon));
  ball(ctx, 0, 0, 19, 11.5, tones, { light: LIGHT - cocoon.angle });
  // Silk threads from end to end, all around it.
  for (let i = 0; i < 16; i++) {
    const around = i / 16 * TAU + (cocoon.roll || 0);
    const facing = Math.cos(around);
    if (facing < .05) continue;
    const y = Math.sin(around) * 11.2;
    ctx.strokeStyle = i % 2 ? `rgba(255,248,226,${.4 * facing})` : `rgba(96,66,34,${.3 * facing})`;
    ctx.lineWidth = i % 3 ? .6 : 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18.3, Math.abs(y), (i % 4 - 1.5) * .02, y < 0 ? Math.PI : 0, y < 0 ? TAU : Math.PI);
    ctx.stroke();
  }
  underside(ctx, 19, 11.5, cocoon.angle, isAmazon(cocoon) ? 'rgba(255,196,150,.28)' : 'rgba(255,232,196,.28)');
  ball(ctx, -15.5, 0, 2.6, 4, ['#8a6d49', '#6b5032', '#4a351f']);
  ctx.restore();
}

/** Naked pupa, for those who spin no cocoon: a wax ant asleep on its side, head bent, legs and antennae folded against the belly. */
function drawPupa(ctx, pupa) {
  const light = LIGHT - pupa.angle;
  const wax = ['#fffce9', '#f4e0a9', '#b7924f'];
  ctx.save();
  ctx.translate(pupa.sx, pupa.sy);
  ctx.scale(broodScale(pupa), broodScale(pupa));
  ctx.rotate(pupa.angle);
  ctx.transform(1, 0, Math.sin(pupa.roll || 0) * .2, .85 + .15 * Math.cos(pupa.roll || 0), 0, 0);   // it rocks on its side
  ball(ctx, -11, -1, 9.5, 7.2, wax, { light, turn: -.12 });
  ctx.lineWidth = .7;
  ctx.strokeStyle = 'rgba(150,112,58,.4)';
  for (const x of [-15, -11, -7]) {
    ctx.beginPath();
    ctx.moveTo(x, -7);
    ctx.quadraticCurveTo(x - 2.5, -1, x, 5);
    ctx.stroke();
  }
  ball(ctx, -.8, -1.6, 2.2, 3, wax, { light });
  ball(ctx, 3, -2.6, 4.6, 4.4, wax, { light });
  ball(ctx, 8, -2.8, 5.6, 5, wax, { light });
  ball(ctx, 14, 1.8, 5.2, 6, wax, { light, turn: .5 });
  // Each limb twice: its edge, then its wax.
  for (const joints of [[[1.5, 0], [1, 5.4], [-10, 6.6]], [[5, .5], [5.4, 6.6], [-5.5, 8.4]], [[8.5, 1], [9.6, 7.4], [0, 10]], [[14, 4.5], [10.5, 2.6], [4.5, 3.4]]]) {
    ctx.strokeStyle = '#b08d52';
    limb(ctx, joints, [2.5, 2]);
    ctx.strokeStyle = '#f8e8ba';
    limb(ctx, joints, [1.6, 1.1]);
  }
  // The eye is the first to darken.
  ctx.fillStyle = '#5b3a22';
  ctx.beginPath();
  ctx.arc(15.4, 1, .9, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- aphids

const APHID_SCALE = { aphid: .75, baby_aphid: .52, small_baby_aphid: .34, mealybug: .36, baby_mealybug: .28, small_baby_mealybug: .2 };
// How far their feet are from their centre, like those of the ants that raise them: thief ants for the mealybugs.
const feetOf = ({ type }) => (type.endsWith('mealybug') ? 11 / 3 : 11);
const SKIN = {
  aphid: { skin: ['#e6f2ac', '#9fc765', '#4c7a34'], pale: ['#eef4bd', '#bcd078', '#718b42'] },
  baby_aphid: { skin: ['#fbf6b8', '#e2d468', '#a08f38'], pale: ['#fcf8cc', '#e9de86', '#b0a04a'], legs: '#c9ba5c' },
  small_baby_aphid: { skin: ['#ffe9e2', '#f3b0a6', '#b0655f'], pale: ['#fff0ea', '#f7c6bb', '#bd7a70'], legs: '#d99c8e' },
};
const mirrored = ({ angle, up }) => (Math.sin(angle) * up[0] - Math.cos(angle) * up[1] < 0 ? -1 : 1);

/** World position of the honeydew drop, at the tip of the abdomen. */
function honeydewSpot(aphid) {
  const scale = APHID_SCALE[aphid.type];
  const x = -24 * scale;
  const y = aphid.up ? (feetOf(aphid) / scale - (aphid.type.endsWith('mealybug') ? 9.5 : 17)) * scale * mirrored(aphid) : 0;
  const c = Math.cos(aphid.angle);
  const s = Math.sin(aphid.angle);
  return [aphid.sx + x * c - y * s, aphid.sy + x * s + y * c];
}

function drawHoneydew(ctx, aphid) {
  const r = feetOf(aphid) * .33 * Math.cbrt(aphid.ripeness);
  ball(ctx, ...honeydewSpot(aphid), r, r, ['rgba(255,253,240,.95)', 'rgba(255,232,170,.75)', 'rgba(196,140,50,.9)'], { gloss: 1 });
}

/** Aphid seen from above: on the ground, on a stem, or carried. */
function drawAphidTop(ctx, aphid, t, sun) {
  const baby = aphid.type !== 'aphid';
  const scale = APHID_SCALE[aphid.type];
  const { skin, pale, legs } = SKIN[aphid.type];
  const light = -2.2 - aphid.angle;
  ctx.save();
  ctx.translate(aphid.sx, aphid.sy);
  if (sun) {
    ctx.fillStyle = 'rgba(12,28,8,.25)';
    ctx.beginPath();
    ctx.ellipse(3 * scale, 5 * scale, 20 * scale, 10 * scale, aphid.angle, 0, TAU);
    ctx.fill();
  }
  ctx.rotate(aphid.angle);
  if (!sun && !aphid.carrier) softShadow(ctx, 0, 0, 30 * scale, 20 * scale, .6);
  ctx.scale(scale, scale);
  for (const side of [-1, 1]) {
    ctx.strokeStyle = legs || '#a9ad5c';
    [[7, 12, 19], [3, 1, 0], [-1, -9, -18]].forEach(([hip, knee, foot], i) => {
      const step = aphid.moving ? Math.sin(aphid.stride * 2 + i * 2.1 + side) * 2 : 0;
      limb(ctx, [[hip, 3 * side], [knee + step * .4, 11 * side], [foot + step, 17 * side]], [2, 1.4]);
    });
    ctx.lineWidth = .9;
    ctx.beginPath();
    ctx.moveTo(15, 2 * side);
    ctx.quadraticCurveTo(22, 13 * side, -8, (17 + Math.sin(t * .0015 + aphid.phase)) * side);
    ctx.stroke();
  }
  ball(ctx, -18, 0, 3.4, 1.8, pale, { light });
  ball(ctx, -6, 0, 13.5, 9, skin, { light, gloss: sun ? .5 : 0 });
  ball(ctx, 6.5, 0, 5.4, 6, pale, { light });
  ball(ctx, 12, 0, 4, 4.4, pale, { light });
  for (const side of [-1, 1]) {
    if (!baby) {
      ctx.strokeStyle = '#9fae55';
      limb(ctx, [[-11, 5 * side], [-17, 9 * side]], [1.8]);
      ctx.strokeStyle = '#3c351b';
      limb(ctx, [[-17, 9 * side], [-18, 9.7 * side]], [1.9]);
    }
    ball(ctx, 13, 3.6 * side, 1.4, 1.4, ['#c8453a', '#7a1512', '#3a0605']);
  }
  ctx.restore();
}

/** Pea aphid in profile, feet on the branch. Babies are plain: the small one pinkish, the big one yellow. */
function drawAphid(ctx, aphid, t) {
  const baby = aphid.type !== 'aphid';
  const scale = APHID_SCALE[aphid.type];
  const mirror = mirrored(aphid);
  const { skin, pale, legs } = SKIN[aphid.type];
  const breath = 1 + .02 * Math.sin(t * .002 + aphid.phase);

  ctx.save();
  ctx.translate(aphid.sx, aphid.sy);
  ctx.rotate(aphid.angle);
  ctx.scale(scale, scale * mirror);
  // The ant's feet are 11 below its origin: keep the same ground whatever the size.
  ctx.translate(0, 11 / scale - 11);
  ctx.fillStyle = 'rgba(12,28,8,.3)';
  ctx.beginPath();
  ctx.ellipse(-2, 11.5, 19, 2.4, 0, 0, TAU);
  ctx.fill();

  const step = (i) => (aphid.moving ? Math.sin(aphid.stride * 2 + i * 2.1) * 2 : 0);
  const leg = (hip, knee, foot, i, far) => {
    ctx.strokeStyle = legs || (far ? '#7d8a45' : '#a9ad5c');
    limb(ctx, [[hip, 1], [knee + step(i) * .4, -4]], [2]);
    limb(ctx, [[knee + step(i) * .4, -4], [foot + step(i), 11]], [1.4]);
  };
  leg(5, 10, 17, 0, true); leg(1, -5, -8, 1, true); leg(-3, -12, -21, 2, true);

  ball(ctx, -17.5, -4.5, 3.4, 1.8, pale, { turn: .35, light: -1.6 });            // cauda
  ball(ctx, -6, -5, 13.5 * breath, 9 * breath, skin, { turn: -.1, light: -1.8, gloss: .5 });
  if (!baby) {
    ctx.strokeStyle = 'rgba(28,62,26,.24)';
    ctx.lineWidth = .8;
    for (const x of [-14, -10, -6, -2, 2]) {
      ctx.beginPath();
      ctx.arc(x + 9, -5, 11, Math.PI - .62, Math.PI + .62);
      ctx.stroke();
    }
  }
  ball(ctx, 6.5, -3.5, 5.4, 5.6, pale, { light: -1.8 });
  ball(ctx, 12, -3, 4, 3.9, pale, { light: -1.8, gloss: .4 });
  if (!baby) {
    // Cornicles: thin tubes with a dark tip, leaning backwards.
    for (const x of [-10, -13]) {
      ctx.strokeStyle = '#9fae55';
      limb(ctx, [[x, -11], [x - 5.5, -17]], [1.8]);
      ctx.strokeStyle = '#3c351b';
      limb(ctx, [[x - 5.5, -17], [x - 6.5, -18]], [1.9]);
    }
  }
  leg(7, 12, 21, 3, false); leg(3, -1, 3, 4, false); leg(-1, -9, -16, 5, false);
  // Antennae longer than the body, swept back over it.
  const w = Math.sin(t * .0015 + aphid.phase) * 2;
  ctx.strokeStyle = '#b0ac5c';
  ctx.lineWidth = .9;
  for (const lift of [0, 6]) {
    ctx.beginPath();
    ctx.moveTo(14, -6);
    ctx.quadraticCurveTo(12 - lift, -20 - lift * .4, -13 + lift, -25 - lift + w);
    ctx.stroke();
  }
  if (!baby) {
    ctx.strokeStyle = '#a5a75a';
    limb(ctx, [[14, -.5], [12.5, 6]], [1.3]);                                       // rostrum
  }
  ball(ctx, 13.6, -4.4, 1.5, 1.6, ['#c8453a', '#7a1512', '#3a0605'], { gloss: .9 });
  ctx.restore();
}

// ---------------------------------------------------------------- root mealybugs

/** Flat oval powdered with white wax, its edge fringed with it. From above, or in profile on a root. The baby is pink and bare, the young one only has a few tufts. */
function drawMealybug(ctx, bug, t) {
  const baby = bug.type === 'small_baby_mealybug';
  const young = bug.type === 'baby_mealybug';
  const scale = APHID_SCALE[bug.type];
  const skin = baby ? ['#ffe3e0', '#f58f92', '#a8434c'] : young ? ['#fff1ea', '#f0c3b4', '#a8705f'] : ['#ffffff', '#ece3e0', '#a08a88'];
  const light = bug.up ? -1.8 : -2.2 - bug.angle;
  const step = (i) => (bug.moving ? Math.sin(bug.stride * 2 + i * 2.1) * 2 : 0);
  ctx.save();
  ctx.translate(bug.sx, bug.sy);
  ctx.rotate(bug.angle);
  if (!bug.up && !bug.carrier) softShadow(ctx, 0, 0, 30 * scale, 20 * scale, .6);
  ctx.scale(scale, scale * (bug.up ? mirrored(bug) : 1));
  if (bug.up) ctx.translate(0, feetOf(bug) / scale - 11);
  const wax = (joints) => {
    ctx.strokeStyle = 'rgba(255,253,248,.9)';
    limb(ctx, joints, [1.5, .8]);
  };
  const plates = [-13, -9, -5, -1, 3, 7, 11];
  if (bug.up) {
    ctx.fillStyle = 'rgba(20,10,4,.35)';
    ctx.beginPath();
    ctx.ellipse(-1, 11.3, 19, 2, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#b98a6c';
    [10, 4, -3].forEach((hip, i) => limb(ctx, [[hip, 5], [hip + 2.5 + step(i) * .4, 8], [hip + 3.5 + step(i), 11]], [1.7, 1.2]));
    limb(ctx, [[13, 5], [12, 11.5]], [1.1]);   // rostrum, deep in the root
    limb(ctx, [[15, 3], [20, 4.5 + Math.sin(t * .002 + bug.phase)]], [1.2]);
    ball(ctx, -1, 1.5, 17, 7.6, skin, { light });
    ctx.lineWidth = 1;
    for (const x of plates) {
      const half = 7.4 * Math.sqrt(1 - ((x + 1) / 17) ** 2);
      ctx.strokeStyle = 'rgba(150,104,98,.38)';
      ctx.beginPath();
      ctx.moveTo(x, 1.5 - half);
      ctx.quadraticCurveTo(x - 2.6, 1.5, x, 1.5 + half);
      ctx.stroke();
      if (!baby && !(young && x % 8 === 3)) wax([[x, 4.5], [x - 1, 7.5], [x - 2, 9.6]]);
    }
    if (!baby) for (const y of young ? [1.5] : [0, 3]) wax([[-16, y], [-20, y + 1], [-23, y + 2.5]]);
    ctx.fillStyle = '#4a2b26';
    ctx.beginPath();
    ctx.arc(13, 1, .9, 0, TAU);
    ctx.fill();
  } else {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#b98a6c';
      [9, 3, -4].forEach((hip, i) => limb(ctx, [[hip, 7 * side], [hip + 2 + step(i + side), 13 * side]], [1.6]));
      limb(ctx, [[14, 3 * side], [20, (6 + Math.sin(t * .002 + bug.phase)) * side]], [1.2]);
      if (!baby) for (const x of plates) {
        const edge = 10 * Math.sqrt(1 - ((x + 1) / 17) ** 2);
        wax([[x, (edge - 1) * side], [x - .8, (edge + 2) * side], [x - 1.8, (edge + 4) * side]]);
      }
      if (!baby) wax([[-16, 2.5 * side], [-20, 3.5 * side], [-24, 4 * side]]);
    }
    ball(ctx, -1, 0, 17, 10, skin, { light });
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(150,104,98,.38)';
    for (const x of plates) {
      const half = 9.7 * Math.sqrt(1 - ((x + 1) / 17) ** 2);
      ctx.beginPath();
      ctx.moveTo(x, -half);
      ctx.quadraticCurveTo(x - 2.6, 0, x, half);
      ctx.stroke();
    }
    ctx.fillStyle = '#4a2b26';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(13, 3.2 * side, .8, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- spider

// Mediterranean black widow, seen from above, heading +x.
// Pairs 1 and 4 are the longest, pair 3 the shortest.
const SPIDER_LEGS = [
  [[13, 7], [52, 38], [98, 50], [142, 34]],
  [[9, 10], [30, 56], [58, 84], [80, 118]],
  [[4, 11], [-2, 46], [-6, 66], [2, 90]],
  [[-1, 9], [-36, 52], [-88, 72], [-132, 92]],
];
// The same in a gallery, folded along the body: the first two pairs ahead, the others behind.
const FOLDED_LEGS = [
  [[13, 6], [44, 21], [86, 27], [128, 13]],
  [[9, 9], [28, 27], [56, 31], [84, 22]],
  [[4, 10], [-14, 30], [-46, 33], [-80, 30]],
  [[-1, 9], [-36, 33], [-88, 31], [-130, 14]],
];
const SPOTS = [
  [-20, 0, 6, 8.5], [-36, -17, 6.5, 5], [-36, 17, 6.5, 5], [-46, 0, 9, 6.5],
  [-60, -20, 6, 5], [-60, 20, 6, 5], [-70, 0, 6, 5],
];

/** `narrow`: from 0 in the open to 1 in a gallery, where it folds its legs and its belly stretches. */
function drawSpider(ctx, spider, t) {
  const { narrow = 0 } = spider;
  const light = -2.2 - spider.angle;
  const joints = (i, side) => {
    const s = spider.moving
      ? Math.sin(spider.stride * .45 + (i + (side > 0)) * Math.PI) * 11
      : Math.sin(t * .0011 + i * 2 + side) * 1.2;
    return SPIDER_LEGS[i].map(([x, y], k) => {
      const [fx, fy] = FOLDED_LEGS[i][k];
      return [x + (fx - x) * narrow + s * k * .33, (y + (fy - y) * narrow) * side];
    });
  };
  const allLegs = (widths, dy = 0) => {
    if (spider.dead) return;
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) limb(ctx, joints(i, side).map(([x, y]) => [x, y + dy]), widths);
  };

  ctx.save();
  ctx.translate(spider.sx, spider.sy);
  ctx.save();
  ctx.translate(9, 16);
  ctx.rotate(spider.angle);
  softShadow(ctx, -26, 0, 88, 62 - 26 * narrow, .6);
  ctx.restore();

  ctx.rotate(spider.angle);
  ctx.strokeStyle = '#0c0a0b';
  allLegs([8, 5.5, 3.2]);
  // Lit edge that rounds the legs, and their thick joints.
  ctx.strokeStyle = 'rgba(158,150,160,.34)';
  allLegs([1.6, 1.2, .8], -1.4);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      if (!spider.dead) for (const [x, y] of joints(i, side).slice(1, 3)) ball(ctx, x, y, 4.2, 4.2, ['#4d464c', '#141013', '#050304'], { light });
    }
  }
  const black = ['#5a5258', '#171315', '#030202'];
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#0c0a0b';
    limb(ctx, [[19, 5 * side], [30, 11 * side], [37, 7 * side]], [4, 3]);
    ball(ctx, 24, 4 * side, 6, 3.4, black, { light });
  }
  ball(ctx, 6, 0, 18, 14, black, { light, gloss: .3 });
  ctx.strokeStyle = 'rgba(0,0,0,.6)';
  ctx.lineWidth = 1.4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(10, 3 * side, 15, 10 * side);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(-4, 0);
  ctx.scale(1 + .1 * narrow, 1 - .22 * narrow);
  ctx.translate(4, 0);
  ball(ctx, -46, 0, 42, 38, black, { light });
  for (const [x, y, rx, ry] of SPOTS) {
    ball(ctx, x, y, rx + 1.3, ry + 1.3, ['#f3c9a0', '#d9a070', '#7c3b22'], { light });
    ball(ctx, x, y, rx, ry, ['#ff7a45', '#e23a16', '#8d1a08'], { light });
  }
  // Soft sheen over spots and cuticle alike.
  ball(ctx, -46, 0, 42, 38, ['rgba(255,240,235,.2)', 'rgba(255,240,235,0)', 'rgba(0,0,0,.45)'], { light, gloss: .34 });
  ctx.restore();
  for (const [x, y] of [[20, -3], [20, 3], [17, -7], [17, 7]]) ball(ctx, x, y, 1.7, 1.7, ['#cfc4bd', '#3a3032', '#000'], { light, gloss: .8 });
  ctx.restore();
}

return { broodScale, broodHalf, drawEgg, drawLarva, drawCocoon, drawPupa, honeydewSpot, drawHoneydew, drawAphidTop, drawAphid, drawMealybug, drawSpider };
})();
Game.seeds = (() => {
const { TAU, ball, limb, smooth } = Game.util;

// Teardrop pointing to +x.
function drop(ctx, length, width) {
  ctx.beginPath();
  ctx.moveTo(length, 0);
  ctx.bezierCurveTo(length * .4, -width * 1.1, -length, -width * 1.25, -length, 0);
  ctx.bezierCurveTo(-length, width * 1.25, length * .4, width * 1.1, length, 0);
}

// Rounded, lit from the top left of the screen however the seed is turned.
function fillDrop(ctx, length, width, tones, light) {
  ctx.save();
  drop(ctx, length, width);
  ctx.clip();
  ball(ctx, 0, 0, length * 1.12, width * 1.12, tones, { light });
  ctx.restore();
}

// What is marked on the coat of a round seed rolls with it. Calls `mark` with the height of each mark, from -1 to 1, and how much it faces us.
function around(count, roll, mark) {
  for (let i = 0; i < count; i++) {
    const a = i / count * TAU + roll;
    if (Math.cos(a) > .05) mark(Math.sin(a), Math.cos(a), i);
  }
}

// Flat seeds rock from side to side, round ones roll.
const FLAT = new Set(['clover', 'birch', 'spruce']);

// Crumbs of a clod: place along it, distance to its axis, angle around it, radius.
const CLOD = [[-5, 4.6, 0, 3.6], [3.5, 5.2, .9, 3.3], [-1, 5.6, 2, 3], [5.5, 3.8, 2.9, 3.2], [-5.5, 4.4, 3.6, 3.1], [1, 5.6, 4.4, 3.5], [-2, 5.4, 5.4, 2.8], [6.5, 2.2, 5.2, 2.6]];

const DRAW = {
  // Ribbed achene, thin beak and white parachute.
  dandelion(ctx, light, roll) {
    ctx.strokeStyle = '#d8cfb4';
    limb(ctx, [[6, 0], [27, 0]], [1]);
    for (let i = 0; i < 26; i++) {
      const a = (i / 25 - .5) * 2.7;
      const r = 19 + (i % 3) * 2.5;
      ctx.strokeStyle = `rgba(255,255,250,${.55 + (i % 2) * .3})`;
      ctx.lineWidth = .7;
      ctx.beginPath();
      ctx.moveTo(27, 0);
      ctx.quadraticCurveTo(27 + Math.cos(a) * r * .6, Math.sin(a) * r * .75, 27 + Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
    ball(ctx, 27, 0, 1.8, 1.8, ['#fff', '#ece4c8', '#a89c78']);
    ctx.translate(-3, 0);
    fillDrop(ctx, 10, 3.6, ['#b08e5e', '#7a5a34', '#3f2a15'], light);
    ctx.lineWidth = .6;
    around(8, roll, (y, facing) => {
      ctx.strokeStyle = `rgba(40,24,10,${.6 * facing})`;
      ctx.beginPath();
      ctx.moveTo(-9, y * 2.4);
      ctx.lineTo(6, y * 1.4);
      ctx.stroke();
    });
  },
  // Black and white stripes converging to the tip.
  daisy(ctx, light, roll) {
    fillDrop(ctx, 17, 9, ['#55514e', '#26221f', '#0c0a09'], light);
    ctx.save();
    drop(ctx, 17, 9);
    ctx.clip();
    around(10, roll, (y, facing) => {
      ctx.strokeStyle = `rgba(240,234,220,${.25 + .65 * facing})`;
      ctx.lineWidth = .5 + 1.6 * facing;
      ctx.beginPath();
      ctx.moveTo(-18, y * 5);
      ctx.quadraticCurveTo(-4, y * 11, 17, 0);
      ctx.stroke();
    });
    ctx.restore();
    ball(ctx, -4 + Math.cos(light) * 3, Math.sin(light) * 4, 5, 2, ['rgba(255,255,255,.5)', 'rgba(255,255,255,.12)', 'rgba(255,255,255,0)']);
  },
  // Slender grain in its glumes, with a long awn.
  grass(ctx, light, roll) {
    ctx.strokeStyle = '#c3a552';
    ctx.lineWidth = .9;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.quadraticCurveTo(26, -2, 36, -9);
    ctx.stroke();
    fillDrop(ctx, 14, 4.8, ['#f2de94', '#cdae55', '#83652a'], light);
    ctx.lineWidth = .8;
    around(8, roll, (y, facing) => {
      ctx.strokeStyle = `rgba(112,84,30,${.75 * facing})`;
      ctx.beginPath();
      ctx.moveTo(-13, y * 2);
      ctx.quadraticCurveTo(0, y * 5.4, 13, 0);
      ctx.stroke();
    });
  },
  // Smooth little heart, from straw yellow to purple.
  clover(ctx, light) {
    ctx.beginPath();
    ctx.moveTo(-7, 1.5);
    ctx.bezierCurveTo(-10, -8, 4, -11, 9, -4);
    ctx.bezierCurveTo(13, 2, 6, 9, 0, 7.5);
    ctx.bezierCurveTo(-3, 7, -2.5, 4, -4, 3.5);
    ctx.bezierCurveTo(-5.5, 3.2, -6.5, 3.5, -7, 1.5);
    const coat = ctx.createRadialGradient(Math.cos(light) * 4.5, Math.sin(light) * 4, 1, 0, 0, 12);
    coat.addColorStop(0, '#f6e08a');
    coat.addColorStop(.45, '#cf9f45');
    coat.addColorStop(1, '#5f2f4e');
    ctx.fillStyle = coat;
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,34,40,.55)';
    ctx.lineWidth = .8;
    ctx.stroke();
    ball(ctx, Math.cos(light) * 4.5, Math.sin(light) * 4, 3.4, 1.8, ['rgba(255,255,255,.75)', 'rgba(255,255,255,.2)', 'rgba(255,255,255,0)'], { turn: light + Math.PI / 2 });
  },
  // Flat nutlet between two papery wings, with its two dry styles.
  birch(ctx, light) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-7, side * 2);
      ctx.bezierCurveTo(-15, side * 10, -7, side * 19, 2, side * 17);
      ctx.bezierCurveTo(12, side * 15, 12, side * 6, 7, side * 2);
      const wing = ctx.createLinearGradient(0, side * 2, 0, side * 17);
      wing.addColorStop(0, 'rgba(190,140,74,.95)');
      wing.addColorStop(1, 'rgba(244,222,172,.75)');
      ctx.fillStyle = wing;
      ctx.fill();
      ctx.strokeStyle = 'rgba(128,88,40,.6)';
      ctx.lineWidth = .7;
      ctx.stroke();
      ctx.lineWidth = .4;
      for (const x of [-8, -3, 2, 7]) {
        ctx.beginPath();
        ctx.moveTo(x * .4, side * 3);
        ctx.quadraticCurveTo(x * .8, side * 9, x, side * 14);
        ctx.stroke();
      }
      ctx.strokeStyle = '#5b3a1c';
      limb(ctx, [[8, side], [14, side * 3.5]], [.9]);
    }
    fillDrop(ctx, 9, 4.4, ['#c08f52', '#84562a', '#40260f'], light);
  },
  // Dark grain at the foot of a single long wing.
  spruce(ctx, light) {
    ctx.beginPath();
    ctx.moveTo(-10, -4);
    ctx.bezierCurveTo(2, -12, 24, -13, 29, -4);
    ctx.bezierCurveTo(31, 3, 14, 6, -8, 4);
    const wing = ctx.createLinearGradient(-8, 0, 30, 0);
    wing.addColorStop(0, 'rgba(176,112,48,.95)');
    wing.addColorStop(1, 'rgba(240,206,146,.8)');
    ctx.fillStyle = wing;
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,74,30,.6)';
    ctx.lineWidth = .7;
    ctx.stroke();
    ctx.lineWidth = .5;
    for (const y of [-8, -4.5, -1, 2]) {
      ctx.beginPath();
      ctx.moveTo(-2, y * .4);
      ctx.quadraticCurveTo(12, y * 1.1, 26, y * .6 - 1);
      ctx.stroke();
    }
    ctx.translate(-9, 0);
    ctx.rotate(Math.PI);
    fillDrop(ctx, 9, 5, ['#8d6238', '#54351b', '#24140a'], light - Math.PI);
    ball(ctx, -3, 2, 3.5, 1.2, ['rgba(255,240,210,.5)', 'rgba(255,240,210,.1)', 'rgba(255,240,210,0)']);
  },
  // Cut from a leaf in a clean arc, held upright by its corner.
  // Chewed leaf: a wet green paste.
  mash(ctx) {
    for (const [x, y, r] of [[-6, 2, 6], [5, 4, 5.5], [1, -4, 7], [-2, 5, 4.5], [8, -2, 4], [-9, -3, 3.5]]) {
      ball(ctx, x, y, r * 1.15, r * .85, ['#c4dc93', '#7da04c', '#47632a'], { turn: x });
    }
  },
  leaf_piece(ctx) {
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.bezierCurveTo(-16, -8, -24, -26, -10, -38);
    ctx.bezierCurveTo(4, -48, 24, -42, 31, -27);
    ctx.quadraticCurveTo(12, -22, 7, -3);
    ctx.quadraticCurveTo(2, 3, -3, 0);
    const blade = ctx.createLinearGradient(-20, -40, 26, -4);
    blade.addColorStop(0, '#cfe88f');
    blade.addColorStop(.5, '#8fbf52');
    blade.addColorStop(1, '#578b37');
    ctx.fillStyle = blade;
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,250,190,.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(2, -24, 16, -41);
    ctx.stroke();
    ctx.lineWidth = .5;
    for (const [x, y, dx, dy] of [[1, -12, -15, -6], [4, -22, -16, -8], [8, -30, -12, -9], [3, -18, 11, -7], [7, -27, 15, -4]]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
  },
  bread(ctx) {
    ball(ctx, 0, 1, 9.5, 7.5, ['#f3cd8c', '#c98a43', '#7d4519']);
    ball(ctx, -1, -1, 8, 6, ['#fff8e2', '#fbe2ae', '#d9a05a']);
    for (const [x, y, r] of [[-3, -2, 1.5], [2, -3, 1], [3, 1, 1.4], [-1, 1.5, .9], [-5, 1, .8]]) ball(ctx, x, y, r * 1.3, r, ['#c07c39', '#d9a05a', '#f3cf90']);
  },
  // Grey and riddled with alveoli.
  fungus(ctx) {
    ctx.beginPath();
    smooth(ctx, [[10, -2], [7, 6], [0, 8], [-8, 6], [-10, -1], [-5, -7], [4, -8]]);
    ctx.save();
    ctx.clip();
    ball(ctx, 0, 0, 12, 10, ['#d3d5cc', '#959890', '#43474a']);
    for (const [x, y, r] of [[-5, -2, 2], [0, -4.5, 1.6], [5, -2, 2], [1, 1, 2], [-4, 4, 1.7], [5, 4, 1.5]]) ball(ctx, x, y, r * 1.1, r, ['#1d2020', '#272b2b', '#6f736e']);
    ctx.restore();
  },
  // Two rings of an insect, with their flesh.
  insect_piece(ctx) {
    ball(ctx, -3, 0, 5, 6.5, ['#f0dfc0', '#c9a679', '#7a5a3a']);
    for (const x of [-1, 3]) ball(ctx, x, 0, 4, 7.5 - x * .5, ['#e6eaef', '#a3abb6', '#525a66'], { gloss: .3 });
  },
  // Torn off a fly, veined and see-through.
  wing(ctx) {
    ctx.beginPath();
    smooth(ctx, [[-14, 0], [-6, -5], [6, -8], [14, -4], [12, 4], [2, 6], [-8, 3]]);
    ctx.fillStyle = 'rgba(222,232,236,.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(92,78,62,.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    for (const [x, y] of [[13, -3], [11, 3], [2, 5]]) {
      ctx.moveTo(-13, 0);
      ctx.quadraticCurveTo(0, y * .3, x, y);
    }
    ctx.stroke();
  },
  // Broken wing case of a beetle.
  shell(ctx, light) {
    ball(ctx, 0, 0, 12, 7.5, ['#e8735a', '#a3261c', '#420b0a'], { light, gloss: .5 });
    for (const [x, y, r] of [[-5, -2, 2], [4, 2, 2.4]]) ball(ctx, x, y, r * 1.2, r, ['#3a2a28', '#1b1211', '#0b0706']);
  },
  // Bent at the joint, with its spines.
  leg(ctx) {
    ctx.translate(9, 0);
    ctx.lineCap = 'round';
    for (const [colour, more] of [['#2a170d', 1.4], ['#8a5630', 0]]) {
      ctx.strokeStyle = colour;
      for (const [width, ...line] of [[5, -14, 5, 0, -5], [3, 0, -5, 14, 4], [1, 5, -1, 6, -6], [1, 9, 1, 11, -4]]) {
        ctx.lineWidth = width + more;
        ctx.beginPath();
        ctx.moveTo(line[0], line[1]);
        ctx.lineTo(line[2], line[3]);
        ctx.stroke();
      }
    }
  },
  husk(ctx, light) {
    drawHusk(ctx, 0, 0, 0, false, light);
  },
  // Crumbs packed together, that turn with the clod: those of the far side are hidden.
  soil(ctx, light, roll) {
    const lumps = CLOD.map(([x, across, a, r]) => [x, Math.sin(a + roll) * across, Math.cos(a + roll) * across, r]).sort((a, b) => a[2] - b[2]);
    const lump = ([x, y, z, r]) => ball(ctx, x, y, r, r * .92, z < 0 ? ['#7d5738', '#553722', '#2a190e'] : ['#c0925f', '#7f5635', '#3a2414'], { light });
    lumps.filter((l) => l[2] < 0).forEach(lump);
    ball(ctx, 0, 0, 8.6, 7.4, ['#b3855a', '#714b2e', '#2c1a0f'], { light });
    lumps.filter((l) => l[2] >= 0).forEach(lump);
  },
};

/** Seeds, pieces of leaf, and bits carried around by the ants. */
function drawItem(ctx, type, x, y, rotation, scale = 1, shadow = true, roll = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (shadow) {
    ctx.fillStyle = 'rgba(30,26,10,.28)';
    ctx.beginPath();
    ctx.ellipse(3, 5, 14, 8, rotation, 0, TAU);
    ctx.fill();
  }
  ctx.rotate(rotation);
  if (FLAT.has(type)) ctx.scale(1, Math.cos(roll));
  DRAW[type](ctx, -2.2 - rotation, roll);
  ctx.restore();
}

/** Empty half shell, waste of the mill. */
function drawHusk(ctx, x, y, rotation, striped, light = -2.2 - rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  fillDrop(ctx, 11, 6, striped ? ['#6d665f', '#38322e', '#171311'] : ['#efdcae', '#c7a970', '#7d6236'], light);
  ctx.fillStyle = striped ? '#a99b85' : '#7c603a';
  ctx.beginPath();
  ctx.ellipse(-1.5, .8, 6.5, 2.8, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

return { FLAT, drawItem, drawHusk };
})();
Game.insects = (() => {
const { drawSpider } = Game.critters;
const { TAU, ball, limb, polyline } = Game.util;

// Garden insects, facing +x. Seen in profile when `up` is set, that is on a branch.
const GROUND = 11;   // feet of a unit, below its centre

// Giants next to the ants, on the scale of the spider, except the last two.
const SCALE = {
  ladybird: 4.2, ladybird_egg: 1.5, ladybird_larva: 4.2, ladybird_pupa: 4.2, small_woodlouse: 1.35, woodlouse: 2.2, big_woodlouse: 3.2,
  caterpillar: 4.2, caterpillar_egg: 1.4, caterpillar_pupa: 3.2, butterfly: 3, mantis: 4.4, grasshopper: 3, springtail: 1, silverfish: 2, firebug: 1.5, young_firebug: 1.05, baby_firebug: .65,
};
const scaleOf = ({ type, size = 1 }) => (SCALE[type] || 1) * size;   // some grow

function shadow(ctx, x, y, rx, ry, alpha = .28) {
  ctx.fillStyle = `rgba(28,34,10,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

const step = (unit, i, reach) => (unit.moving ? Math.sin(unit.stride / scaleOf(unit) * 1.5 + i * 2.1) * reach : 0);

// ---------------------------------------------------------------- ladybird

const RED = ['#ff7b45', '#dc3517', '#7c1207'];
const CREAM = ['#fffdf4', '#f1e8d2', '#a89c80'];
const BLACK = ['#5a5552', '#1b1716', '#050303'];

/** Toothed mandibles in front of a head, that snap at the aphid being eaten. From the side, one hides most of the other. */
function jaws(ctx, unit, x, y, size, side = false) {
  const open = unit.strikes ? .4 + .35 * Math.sin(performance.now() / 70 + unit.phase) : .25;
  for (const k of [-1, 1]) {
    ctx.save();
    if (side) {
      // Both on the flanks of the head, seen edge on: straight blades. They open sideways, so they only look shorter.
      ctx.translate(x + (k < 0 ? .9 : 0) * size, y - (k < 0 ? .9 : 0) * size);
      ctx.scale(size * (1.1 - open * .45), size);
    } else {
      ctx.translate(x, y + k * 1.7 * size);
      ctx.scale(size, size * k);
      ctx.rotate(open * .8);
    }
    ctx.beginPath();
    if (side) {
      polyline(ctx, [[-1.5, -1.7], [3, -1.4], [7.6, 0], [5.4, .5], [4.8, 1.1], [3.8, .8], [3, 1.5], [-1.5, 1.7]]);
    } else {
      ctx.moveTo(-1.5, -1.1);
      ctx.bezierCurveTo(1, 2.6, 5.6, 2.8, 7.4, -1.8);
      ctx.lineTo(5.2, .1);
      ctx.lineTo(4.4, -.8);
      ctx.lineTo(3.4, .3);
      ctx.lineTo(1.8, -.4);
    }
    ctx.closePath();
    const horn = ctx.createLinearGradient(-1, 0, 7.4, 0);
    horn.addColorStop(0, side && k < 0 ? '#3c1a0c' : '#5e2c14');
    horn.addColorStop(1, '#1a0a06');
    ctx.fillStyle = horn;
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,170,116,.35)';
    ctx.lineWidth = .3;
    ctx.stroke();
    ctx.restore();
  }
}

// Outline of the right wing case, from the shoulders to the tip, along the seam.
function wingCase(ctx) {
  ctx.beginPath();
  ctx.moveTo(10.6, 0);
  ctx.bezierCurveTo(11.4, 4, 10.6, 9.4, 6.6, 12.2);
  ctx.bezierCurveTo(1, 16.2, -9, 15.8, -15, 10.4);
  ctx.bezierCurveTo(-18.6, 7, -20.4, 3, -20.6, 0);
  ctx.closePath();
}

// Seven spots: three on each wing case, and one over the seam, between two pale marks. Those of the edge are seen aslant.
const SPOTS = [[4, 10.4, 2.9, 2], [-3.4, 5.2, 3.2, 3], [-11.4, 8.2, 2.7, 2.3], [8.6, 0, 3.1, 2.5]];

function wingCases(ctx, side, light) {
  ctx.save();
  ctx.scale(1, side);
  wingCase(ctx);
  ctx.clip();
  const sun = side * light;
  ball(ctx, -4.5, 0, 17.6, 16.4, RED, { light: sun });
  ball(ctx, 9.8, 3.6, 1.7, 1.5, CREAM);
  ctx.fillStyle = '#150d0b';
  for (const [x, y, rx, ry] of SPOTS) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -y * .03, 0, TAU);
    ctx.fill();
  }
  // Darker toward the edge, with a rim that catches the light of the leaf.
  ball(ctx, -4.5, 0, 17.6, 16.4, ['rgba(255,255,255,.1)', 'rgba(255,255,255,0)', 'rgba(44,2,0,.5)'], { light: sun });
  wingCase(ctx);
  ctx.strokeStyle = 'rgba(255,140,84,.28)';
  ctx.lineWidth = .7;
  ctx.stroke();
  ctx.restore();
}

/** Small head under the shield, its eyes on the sides, two pale dots on the brow. */
function ladybirdFront(ctx, unit, light, gloss) {
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#6b4325';
    limb(ctx, [[20, 3 * side], [22.6, 5.6 * side], [25, 6.2 * side]], [.8, .7]);
    ball(ctx, 25.4, 6.3 * side, 1.1, .8, ['#8a5a34', '#4b2c17', '#1f110a']);
  }
  jaws(ctx, unit, 21.6, 0, .45);
  ball(ctx, 18, 0, 4.6, 5, BLACK, { light, gloss: gloss * .5 });
  for (const side of [-1, 1]) {
    ball(ctx, 18.2, 4.5 * side, 1.5, 1.2, ['#6d6a72', '#1d1a1e', '#000'], { light });
    ball(ctx, 20, 2.1 * side, .9, .75, CREAM);
  }
  // Shield, as wide as the shoulders, with a pale patch at each front corner.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.bezierCurveTo(17.2, 3, 18.6, 5.6, 17.2, 7.4);
  ctx.bezierCurveTo(15, 10.4, 11, 11.6, 7.6, 11.4);
  ctx.lineTo(7.6, -11.4);
  ctx.bezierCurveTo(11, -11.6, 15, -10.4, 17.2, -7.4);
  ctx.bezierCurveTo(18.6, -5.6, 17.2, -3, 17, 0);
  ctx.clip();
  ball(ctx, 10, 0, 9, 12.4, BLACK, { light, gloss: gloss * .7 });
  for (const side of [-1, 1]) ball(ctx, 15.4, 8 * side, 3.4, 2.5, CREAM, { turn: -.75 * side });
  ctx.restore();
}

function ladybirdTop(ctx, unit, light, gloss) {
  ctx.strokeStyle = '#17110f';
  // Short legs: little more than the feet shows.
  for (const side of [-1, 1]) {
    if (!unit.dead) [[9, 14, 17.5], [0, 1.5, .5], [-9, -12.5, -16.5]].forEach(([hip, knee, foot], i) => {
      const s = step(unit, i + side, 2.4);
      limb(ctx, [[hip, 9 * side], [knee + s * .5, 16 * side], [foot + s, 19.6 * side]], [2.1, 1.3]);
      limb(ctx, [[foot + s, 19.6 * side], [foot + s + (i < 2 ? 1.6 : -1.6), 21.2 * side]], [.8]);
    });
  }
  ladybirdFront(ctx, unit, light, gloss);
  ball(ctx, -4.6, .2, 16.2, 14.9, ['#3a0a05', '#2a0603', '#1a0402']);   // what the cases hide
  for (const side of [-1, 1]) wingCases(ctx, side, light);
  ctx.strokeStyle = 'rgba(38,6,3,.85)';
  ctx.lineWidth = .55;
  ctx.beginPath();
  ctx.moveTo(10.6, 0);
  ctx.lineTo(-20.4, 0);
  ctx.stroke();
  ctx.fillStyle = '#150d0b';
  ctx.beginPath();
  polyline(ctx, [[11, -1.5], [11, 1.5], [8.6, 0]]);
  ctx.fill();
  ball(ctx, -4.5, 0, 17, 15.6, ['rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0)'], { light, gloss });
}

function ladybirdSide(ctx, unit) {
  const light = -1.9;
  ctx.strokeStyle = '#17110f';
  [[9, 2.6], [1, 1.6], [-8, -2.4]].forEach(([x, reach], i) => {
    const s = step(unit, i, 2.6);
    limb(ctx, [[x, 5], [x + reach + s * .5, 7.6], [x + reach * .7 + s, GROUND - .4]], [2, 1.2]);
    limb(ctx, [[x + reach * .7 + s, GROUND - .4], [x + reach * .7 + s + 1.9, GROUND]], [.9]);
  });
  ball(ctx, -3, 5.4, 15.5, 3.2, BLACK, { light });   // belly
  // The head looks down.
  ctx.strokeStyle = '#6b4325';
  limb(ctx, [[19.6, 2], [22.4, .2], [24.6, 1]], [.8, .7]);
  ball(ctx, 25, 1.2, 1.1, .8, ['#8a5a34', '#4b2c17', '#1f110a']);
  jaws(ctx, unit, 19.6, 7, .45, true);
  ball(ctx, 17.4, 3.9, 3.8, 4.2, BLACK, { light, gloss: .4 });
  ball(ctx, 18.2, 3.2, 1.2, 1.5, ['#6d6a72', '#1d1a1e', '#000'], { light });
  ball(ctx, 20, 1.7, .6, .9, CREAM);
  // Shield.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(8, -7.5);
  ctx.bezierCurveTo(12.5, -6.6, 17.2, -2.6, 18.2, 1);
  ctx.bezierCurveTo(17.6, 4, 15, 6.4, 11, 6.6);
  ctx.lineTo(7, 6.6);
  ctx.closePath();
  ctx.clip();
  ball(ctx, 10, 2, 9.4, 10, BLACK, { light, gloss: .6 });
  ball(ctx, 15.4, 2, 2.3, 3.1, CREAM, { turn: -.35 });
  ctx.restore();
  // High dome, its edge flat over the legs.
  const dome = () => {
    ctx.beginPath();
    ctx.moveTo(10.6, 5.2);
    ctx.bezierCurveTo(12.4, -3, 6.4, -12.6, -4, -12.8);
    ctx.bezierCurveTo(-13.4, -12.8, -20, -4.4, -21, 5.4);
    ctx.bezierCurveTo(-15, 8, 2, 8.4, 8.6, 6.4);
    ctx.quadraticCurveTo(10.4, 6, 10.6, 5.2);
  };
  ctx.save();
  dome();
  ctx.clip();
  ball(ctx, -4.5, 3, 17.6, 17.4, RED, { light });
  ball(ctx, 9.4, -5.2, 1.4, 1.9, CREAM);
  ctx.fillStyle = '#150d0b';
  for (const [x, y, rx, ry, turn] of [[5.6, -9.6, 3, 1.5, .75], [4.6, 1, 2.6, 2.8, 0], [-3.6, -5.6, 3.3, 2.7, 0], [-12.4, -.6, 2.6, 2.9, .25]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
    ctx.fill();
  }
  ball(ctx, -4.5, 3, 17.6, 17.4, ['rgba(255,255,255,.1)', 'rgba(255,255,255,0)', 'rgba(44,2,0,.5)'], { light, gloss: .8 });
  dome();
  ctx.strokeStyle = 'rgba(255,140,84,.3)';
  ctx.lineWidth = .7;
  ctx.stroke();
  ctx.restore();
}

// Slate blue, in rows of black warts that bear a bristle, with orange marks on two rings: longer and leaner than the adult.
const SLATE = ['#98a7bd', '#4d5a71', '#1b202c'];
const ORANGE = ['#ffc27a', '#f08a26', '#9c4310'];

function larva(ctx, unit, side, light) {
  const crawl = (i) => (unit.moving ? Math.sin(unit.stride / scaleOf(unit) * 1.6 - i * .8) * .6 : 0);
  ctx.strokeStyle = '#15171f';
  // Long legs, all at the front.
  [[10.4, 3.4], [7.8, .8], [5.2, -2.2]].forEach(([x, reach], i) => {
    if (unit.dead) return;
    const s = step(unit, i, 1.8);
    if (side) limb(ctx, [[x, 7], [x + reach * .7 + 1.6 + s * .5, 5.4], [x + reach * 1.2 + 1.4 + s, GROUND - .3], [x + reach * 1.2 + 2.4 + s, GROUND]], [1.2, .9, .6]);
    else for (const k of [-1, 1]) limb(ctx, [[x, 2.6 * k], [x + reach * .6 + s * k * .5, 7.4 * k], [x + reach + s * k, 11 * k]], [1.2, .8]);
  });
  // Nine rings of abdomen from the thin tail, then three of thorax.
  const rings = [1.7, 2.5, 3.3, 4, 4.5, 4.9, 5.1, 5.1, 4.8, 4.3, 3.9, 3.2];
  rings.forEach((half, i) => {
    const x = -15 + i * 2.28;
    const y = side ? 9.6 - half * .9 - Math.max(0, crawl(i)) : crawl(i);
    const tall = side ? half * .95 : half;
    ctx.strokeStyle = '#12141b';
    for (const k of side ? [-1] : [-1, 1]) limb(ctx, [[x, y + tall * k * .8], [x - .7, y + (tall + 1.2) * k]], [.45]);
    ball(ctx, x, y, 1.9, tall, SLATE, { light });
    ctx.strokeStyle = 'rgba(12,15,24,.55)';   // fold between two rings
    ctx.lineWidth = .4;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.5, tall * .94, 0, Math.PI * .5, Math.PI * 1.5);
    ctx.stroke();
    const marked = i === 5 || i === 8;
    for (const k of side ? [-.62, -.1, .42] : [-.84, -.5, -.17, .17, .5, .84]) {
      const orange = marked && Math.abs(k) > .3;
      ball(ctx, x + .1, y + tall * k, orange ? 1.15 : .72, orange ? .95 : .66, orange ? ORANGE : ['#4a5161', '#171a22', '#07080b'], { light });
    }
    if (i === 11) for (const k of side ? [-.2] : [-.72, .72]) ball(ctx, x + .5, y + tall * k, .9, .7, ORANGE, { light });
  });
  const y = side ? 6.9 : 0;
  jaws(ctx, unit, 13.6, y + (side ? 1 : 0), .32, side);
  ball(ctx, 12.2, y, 2.1, 2.3, BLACK, { light, gloss: .4 });
  ctx.strokeStyle = '#15171f';
  for (const k of side ? [-1] : [-1, 1]) limb(ctx, [[13.4, y + k], [14.8, y + 1.7 * k]], [.45]);
}

/** Still, humped, stuck by the tail in the bristly skin of the larva: the adult takes shape in there, its wings folded on the flanks. */
function pupa(ctx, unit, side, light) {
  const y = side ? 4.4 : 0;
  ctx.strokeStyle = '#1a1519';
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (i - 4) * .3;
    limb(ctx, [[-8.5, (side ? 8 : 0) + Math.sin(a) * 2], [-8.5 + Math.cos(a) * 4.8, (side ? 8 : 0) + Math.sin(a) * (side ? 2.6 : 4.8)]], [.6]);
  }
  ball(ctx, -8.8, side ? 8 : 0, 3, side ? 2.4 : 3.8, ['#5d5862', '#272329', '#0d0b0f'], { light });
  ctx.save();
  const tall = side ? 6.8 : 7.8;
  ctx.beginPath();
  ctx.moveTo(11, y + (side ? 2.4 : 0));
  ctx.bezierCurveTo(11.4, y - tall * .7, 6, y - tall * 1.05, 1, y - tall);
  ctx.bezierCurveTo(-5, y - tall * .95, -10, y - tall * .6, -10.4, y + (side ? 3 : 0));
  ctx.bezierCurveTo(-10, y + tall * (side ? .95 : .6), -5, y + tall * .95, 1, y + tall * (side ? .95 : 1));
  ctx.bezierCurveTo(6, y + tall * (side ? .95 : 1.05), 11.4, y + tall * .8, 11, y + (side ? 2.4 : 0));
  ctx.clip();
  ball(ctx, 0, y, 11.6, tall * 1.12, ['#ffcf86', '#ec8b2b', '#83350c'], { light });
  // Rings of the abdomen.
  ctx.strokeStyle = 'rgba(98,38,8,.5)';
  ctx.lineWidth = .55;
  for (const x of [-8, -5.9, -3.8, -1.7, .4]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 1.4, tall, 0, Math.PI * .5, Math.PI * 1.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#1a100d';
  const spot = (x, k, rx, ry) => {
    ctx.beginPath();
    ctx.ellipse(x, y + tall * k, rx, ry, 0, 0, TAU);
    ctx.fill();
  };
  for (const side2 of side ? [-1] : [-1, 1]) {
    for (const [x, k, rx, ry] of [[-7.6, .2, .6, .7], [-5.5, .25, .8, 1.1], [-3.4, .27, .9, 1.3], [-1.2, .28, .9, 1.4], [-3.4, .62, .7, .7], [-5.5, .58, .6, .6], [3.4, .2, 1.3, 1], [6.8, .34, 1.4, 1], [9.2, .12, .8, .7]]) spot(x, k * side2, rx, ry);
    // Folded wing.
    const flank = side ? 1 : side2;
    ctx.beginPath();
    ctx.moveTo(5.4, y + tall * .5 * flank);
    ctx.bezierCurveTo(1, y + tall * .42 * flank, -4, y + tall * .7 * flank, -5.6, y + tall * 1.1 * flank);
    ctx.lineTo(5, y + tall * 1.2 * flank);
    ctx.closePath();
    ctx.fillStyle = 'rgba(70,26,8,.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,22,6,.6)';
    ctx.stroke();
    ctx.fillStyle = '#1a100d';
    spot(1.4, .78 * flank, 1.7, .9);
  }
  ctx.strokeStyle = 'rgba(98,38,8,.55)';   // edge of the shield
  ctx.beginPath();
  ctx.ellipse(4.6, y, 1.6, tall * 1.02, 0, -Math.PI * .5, Math.PI * .5);
  ctx.stroke();
  ball(ctx, 0, y, 11.6, tall * 1.1, ['rgba(255,255,255,0)', 'rgba(255,255,255,0)', 'rgba(60,16,0,.35)'], { light, gloss: .45 });
  ctx.restore();
}

const EGGS = { ladybird_egg: ['#fff3a8', '#f4b92f', '#a8650e'], caterpillar_egg: ['#f6ffe6', '#c9dea4', '#7c9455'] };

function wildEgg(ctx, unit, side, light) {
  const round = unit.type === 'caterpillar_egg';
  const [rx, ry] = side ? [round ? 5.4 : 4, round ? 5.4 : 7] : [6, 5];
  const y = side ? GROUND - ry : 0;
  ball(ctx, 0, y, rx, ry, EGGS[unit.type], { light, gloss: .8 });
  if (!round) return;
  ctx.strokeStyle = 'rgba(104,128,66,.5)';   // ribs
  ctx.lineWidth = .6;
  for (const k of [-.7, -.25, .25, .7]) {
    ctx.beginPath();
    ctx.ellipse(0, y, Math.abs(rx * k), ry, 0, k < 0 ? Math.PI * .5 : -Math.PI * .5, k < 0 ? Math.PI * 1.5 : Math.PI * .5);
    ctx.stroke();
  }
}

/** Seen from above in the air: wing cases raised and spread, long thin wings beating behind them. */
function ladybirdFlying(ctx, unit, light) {
  const beat = Math.sin(performance.now() / 22 + unit.phase);
  ball(ctx, -3.5, 0, 14.5, 9.4, ['#57504e', '#231c1b', '#080505'], { light });
  ctx.strokeStyle = 'rgba(150,130,120,.3)';
  ctx.lineWidth = .5;
  for (const x of [-13, -9.5, -6, -2.5]) {
    ctx.beginPath();
    ctx.ellipse(x, 0, 1.6, 9 * Math.sqrt(1 - ((x + 3.5) / 14.5) ** 2), 0, Math.PI * .5, Math.PI * 1.5);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(5, 5 * side);
    ctx.scale(1, side);
    ctx.rotate(-1.02 + beat * .26);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-8, -3.4, -26, -5.4, -35, .6);
    ctx.bezierCurveTo(-37, 5.4, -27, 9.8, -17, 8.4);
    ctx.bezierCurveTo(-9, 7.4, -3, 4, 0, 0);
    const film = ctx.createLinearGradient(0, 0, -35, 0);
    film.addColorStop(0, 'rgba(120,92,66,.55)');
    film.addColorStop(1, 'rgba(214,204,186,.36)');
    ctx.fillStyle = film;
    ctx.fill();
    ctx.strokeStyle = 'rgba(66,46,30,.55)';
    ctx.lineWidth = .5;
    ctx.stroke();
    ctx.beginPath();
    for (const [bend, x, y] of [[-2.6, -23, -1.6], [0, -27, 2], [4, -19, 6.4]]) {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-11, bend, x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(9.5, 3.6 * side);
    ctx.rotate(-side * 1.12);
    ctx.scale(.96, .8);
    ctx.translate(-9.5, -3.6 * side);
    wingCases(ctx, side, light + side * 1.12);
    ctx.restore();
  }
  ladybirdFront(ctx, unit, light, .6);
}

/** Jade case with a golden belt, from the stalk it hangs by to the blunt end where the wings are folded. */
function chrysalis(ctx, unit, light) {
  ctx.fillStyle = '#2c2018';
  ctx.beginPath();
  ctx.ellipse(-16, 0, 4, 1.1, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.bezierCurveTo(-13, -4, -9, -8, -4, -8);
  ctx.bezierCurveTo(4, -8, 13, -6, 18, -1.6);
  ctx.quadraticCurveTo(19, 0, 18, 1.6);
  ctx.bezierCurveTo(13, 6, 4, 8, -4, 8);
  ctx.bezierCurveTo(-9, 8, -13, 4, -14, 0);
  const jade = ctx.createRadialGradient(Math.cos(light) * 4, Math.sin(light) * 5, 1, 0, 0, 18);
  jade.addColorStop(0, '#eefad0');
  jade.addColorStop(.45, '#a5d47e');
  jade.addColorStop(1, '#3f7a45');
  ctx.fillStyle = jade;
  ctx.fill();
  ctx.clip();
  // Rings of the abdomen, then the wings seen through the case.
  ctx.strokeStyle = 'rgba(40,92,48,.4)';
  ctx.lineWidth = .6;
  for (const x of [-12, -9.5, -7]) {
    ctx.beginPath();
    ctx.ellipse(x, 0, 1.6, 10, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    for (const reach of [2, 4.4, 6.8]) {
      ctx.beginPath();
      ctx.moveTo(-1, side * reach * .5);
      ctx.quadraticCurveTo(8, side * reach * 1.1, 16, side * reach * .35);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#2f3a1c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(-4.6, 0, 1.6, 10, 0, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.restore();
  for (const y of [-6.6, -4, -1.4, 1.4, 4, 6.6]) ball(ctx, -3 + (1 - (y / 10) ** 2) * 1.4 - 1.4, y, .95, .95, ['#fff6c0', '#e8b93a', '#8a5a10']);
  for (const [x, y] of [[13, -2.6], [13, 2.6], [8, 0]]) ball(ctx, x, y, .8, .8, ['#fff6c0', '#e8b93a', '#8a5a10']);
}

// ---------------------------------------------------------------- butterfly

// Lit, base, edge and eyespot of the wings.
const WINGS = [
  ['#ffc27a', '#e2611f', '#2a1410', '#7fb4ff'],   // peacock
  ['#fffbd0', '#f2d64a', '#2b2418', '#4f8fd8'],   // swallowtail
  ['#c4e4ff', '#4c8fe0', '#1b2440', '#fff2b8'],   // blue
];

function butterfly(ctx, unit, light) {
  const [bright, base, edge, eye] = WINGS[unit.phase % WINGS.length];
  // At rest, it opens and closes its wings slowly.
  const open = unit.moving ? .58 + .42 * Math.sin(performance.now() / 85 + unit.phase) : .72 + .28 * Math.sin(performance.now() / 900 + unit.phase);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side * Math.max(.12, open));
    // Hind wing, then the larger front wing over it.
    for (const [front, path] of [
      [false, [[0, 1], [-6, 4, -26, 8, -25, 19], [-24, 27, -12, 28, -6, 21], [-1, 15, 1, 6, 0, 1]]],
      [true, [[4, 1], [8, 8, 17, 26, 24, 30], [27, 34, 14, 34, 4, 27], [-4, 21, -4, 8, 0, 1]]],
    ]) {
      const [start, ...curves] = path;
      ctx.beginPath();
      ctx.moveTo(...start);
      for (const c of curves) ctx.bezierCurveTo(...c);
      ctx.closePath();
      const shade = ctx.createRadialGradient(0, 0, 2, 0, 0, front ? 40 : 32);
      shade.addColorStop(0, base);
      shade.addColorStop(.45, bright);
      shade.addColorStop(.78, base);
      shade.addColorStop(.8, edge);
      shade.addColorStop(1, edge);
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = .9;
      ctx.stroke();
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = .5;
      ctx.lineWidth = .5;
      for (let i = 0; i < 7; i++) {
        const a = front ? .75 + i * .16 : 1.7 + i * .2;
        ctx.beginPath();
        ctx.moveTo(1, 2);
        ctx.lineTo(Math.cos(a) * 42, Math.sin(a) * 42);
        ctx.stroke();
      }
      ctx.restore();
      const [ex, ey] = front ? [15, 24] : [-15, 18];
      for (const [r, color] of [[3.6, edge], [2.6, eye], [1.1, '#0d0a12']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (const [x, y] of front ? [[21, 29.5], [15, 31], [8.5, 28.5]] : [[-22, 21], [-18, 25], [-12, 25.5]]) {
        ctx.beginPath();
        ctx.arc(x, y, .9, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ball(ctx, -9, 0, 11, 2.4, ['#8a7058', '#46342a', '#1a100c'], { light });
  ball(ctx, 3, 0, 5, 3.2, ['#a08468', '#54402f', '#1e140e'], { light });
  ball(ctx, 9.5, 0, 2.7, 2.6, BLACK, { light, gloss: .5 });
  ctx.strokeStyle = '#2a1d16';
  for (const side of [-1, 1]) {
    limb(ctx, [[11, side], [18, 5 * side], [23, 8 * side]], [.8, .6]);
    ball(ctx, 23.5, 8.2 * side, 1.2, 1, BLACK);
  }
}

// ---------------------------------------------------------------- woodlouse

function woodlouse(ctx, unit, light, gloss) {
  ctx.strokeStyle = '#6d675e';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7 && !unit.dead; i++) {
      const x = 17 - i * 6;
      const s = step(unit, i * .5 + side, 2.4);
      limb(ctx, [[x, 11 * side], [x + s - (i - 3), 20 * side]], [1.7]);
    }
    limb(ctx, [[27, 4 * side], [33, 10 * side], [41, 9 * side + step(unit, 1, 1)]], [1.9, 1.3]);
    limb(ctx, [[-30, 3 * side], [-36, 5 * side]], [2.2]);
  }
  // Overlapping plates, from the tail to the head.
  for (let i = 0; i < 12; i++) {
    const k = i / 11;
    const x = -28 + k * 52;
    const half = 17 * Math.sqrt(Math.max(.08, 1 - ((x - 1) / 33) ** 2));
    const wide = i < 4 ? 4.5 : 6.5;
    ball(ctx, x, 0, wide, half, ['#b3b2b4', '#6b6c74', '#2c2d35'], { light, gloss: gloss * .35 });
    ctx.strokeStyle = 'rgba(222,220,214,.5)';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.ellipse(x, 0, wide, half * .97, 0, Math.PI * .56, Math.PI * 1.44);
    ctx.stroke();
    for (const side of [-1, 1]) ball(ctx, x - 1, half * .5 * side, 1.5, 1.8, ['rgba(236,226,196,.7)', 'rgba(214,202,170,.4)', 'rgba(200,190,160,0)']);
  }
  ball(ctx, 27, 0, 5, 7.5, ['#9a9a9e', '#565860', '#22232a'], { light });
  for (const side of [-1, 1]) ball(ctx, 28, 5 * side, 1.3, 1.3, BLACK);
}

// ---------------------------------------------------------------- caterpillar

const GREEN = ['#e3f08a', '#94bd3f', '#446a1c'];
const PALE = ['#f6f2a4', '#d5d060', '#7e8130'];

function caterpillar(ctx, unit, side, light) {
  const way = Math.cos(unit.angle) < 0 ? -1 : 1;
  const crawl = unit.moving ? unit.stride / scaleOf(unit) * 1.8 : 0;
  const joints = Array.from({ length: 13 }, (_, i) => {
    // A wave runs from the tail to the head: a hump in profile, a wiggle from above.
    const wave = Math.sin(crawl - i * .75);
    const x = -46 + i * 7.3 + wave * 1.3;
    const r = 7.6 - Math.abs(i - 6) ** 2 * .055;
    // In profile, the body follows the curve of the branch.
    return side ? [x, unit.ride(x * scaleOf(unit) * way) / scaleOf(unit) - r - 1.5 - Math.max(0, wave) * (unit.moving ? 4.5 : 0), r] : [x, wave * (unit.moving ? 2 : .8), r];
  });
  const feet = [2, 3, 4, 5, 9, 10, 11];
  ctx.strokeStyle = '#7d8f34';
  for (const i of feet) {
    const [x, y, r] = joints[i];
    if (side) limb(ctx, [[x, y + r * .6], [x + (i > 8 ? 1.5 : 0), y + r + 2.5]], [i > 8 ? 2 : 4]);
    else for (const s of [-1, 1]) limb(ctx, [[x, y + r * .7 * s], [x, y + (r + 2.4) * s]], [i > 8 ? 1.8 : 3.4]);
  }
  joints.forEach(([x, y, r], i) => {
    ball(ctx, x, y, r * .92, r, i % 3 === 1 ? PALE : GREEN, { light });
    ctx.fillStyle = '#3a2a1a';
    for (const s of side ? [-.25] : [-.55, .55]) {
      ctx.beginPath();
      ctx.arc(x, y + r * s, 1.25, 0, TAU);
      ctx.fill();
    }
    // Sparse hairs.
    ctx.strokeStyle = 'rgba(70,60,30,.65)';
    ctx.lineWidth = .6;
    for (const s of side ? [-1] : [-1, 1]) {
      for (const lean of [-2.5, 2]) {
        ctx.beginPath();
        ctx.moveTo(x, y + r * .8 * s);
        ctx.lineTo(x + lean, y + (r + 5) * s);
        ctx.stroke();
      }
    }
  });
  const [x, y] = [joints[12][0], joints[12][1] + (unit.eating ? Math.sin(performance.now() / 160) * 1.6 : 0)];   // chewing
  ball(ctx, x + 7, y, 6.6, 6.8, ['#d58a4c', '#8f4a22', '#3c1a0b'], { light, gloss: .5 });
  for (const s of side ? [0] : [-1, 1]) {
    ball(ctx, x + 10, y + 3.4 * s - (side ? 1 : 0), 1.4, 1.4, BLACK, { gloss: .8 });
    ctx.strokeStyle = '#5e2f14';
    limb(ctx, [[x + 12, y + 2 * s + 1], [x + 15.5, y + 3 * s + 2]], [1.2]);
  }
}

// ---------------------------------------------------------------- grasshopper

const HOP = 200;     // usual length of a leap, in pixels
const LEAF = ['#dbe88a', '#8ba83c', '#3f541a'];

function grasshopper(ctx, unit, light, gloss, flight) {
  const reach = flight * 13;
  ctx.strokeStyle = '#75892f';
  for (const side of [-1, 1]) {
    limb(ctx, [[20, 6 * side], [30, 17 * side], [38 + reach * .5, 24 * side]], [2.8, 1.9]);
    limb(ctx, [[8, 7 * side], [7, 21 * side], [1 - reach * .5, 30 * side]], [2.8, 1.9]);
    // Hind leg: folded on the ground, stretched backward during the leap.
    const knee = [-30 - reach, (25 - reach * .6) * side];
    limb(ctx, [knee, [-2 - reach * 5.2, (28 - reach * .8) * side], [6 - reach * 5.8, (30 - reach * .8) * side]], [2.6, 2]);
    ctx.strokeStyle = '#4e5d1d';
    limb(ctx, [[37, 3 * side], [48, 8 * side], [62, 13 * side]], [1.7, 1.1]);
    ctx.strokeStyle = '#75892f';
  }
  ball(ctx, -18, 0, 34, 8.5, ['#e6dc92', '#a9a04c', '#5b5520'], { light });
  ctx.strokeStyle = 'rgba(70,66,24,.4)';
  ctx.lineWidth = .9;
  for (let x = -44; x < 6; x += 6) {
    ctx.beginPath();
    ctx.ellipse(x, 0, 2.4, 7.5 * Math.sqrt(1 - ((x + 18) / 35) ** 2), 0, Math.PI * .5, Math.PI * 1.5);
    ctx.stroke();
  }
  // Long straight wings, slightly open in flight.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(12, 3 * side);
    ctx.rotate(-side * (flight * .3 + .02));
    ball(ctx, -36, 1.5 * side, 38, 5.4, ['#cfe07c', '#7c9a38', '#405618'], { light, gloss: gloss * .3 });
    ctx.strokeStyle = 'rgba(48,66,18,.45)';
    ctx.lineWidth = .7;
    for (const k of [-1.5, 1.5]) {
      ctx.beginPath();
      ctx.moveTo(-2, k + 1.5 * side);
      ctx.lineTo(-68, k * .6 + 1.5 * side);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const side of [-1, 1]) {
    // Swollen thigh with its herringbone.
    const [kx, ky] = [-30 - reach, (25 - reach * .6) * side];
    const [hx, hy] = [6, 8 * side];
    const turn = Math.atan2(ky - hy, kx - hx);
    const half = Math.hypot(kx - hx, ky - hy) / 2;
    ctx.save();
    ctx.translate((hx + kx) / 2, (hy + ky) / 2);
    ctx.rotate(turn);
    ball(ctx, 0, 0, half + 2, 5.6, LEAF, { light: light - turn, gloss: gloss * .4 });
    ctx.strokeStyle = 'rgba(54,68,20,.55)';
    ctx.lineWidth = .9;
    for (let x = -half * .7; x < half * .7; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x, -3.2);
      ctx.lineTo(x + 3, 0);
      ctx.lineTo(x, 3.2);
      ctx.stroke();
    }
    ctx.restore();
    ball(ctx, kx, ky, 3.2, 3.2, ['#c98a4a', '#8d4f22', '#43210c'], { light });
  }
  ball(ctx, 17, 0, 14, 9.5, LEAF, { light, gloss: gloss * .5 });
  ctx.strokeStyle = 'rgba(238,240,170,.75)';
  ctx.lineWidth = 1.3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(5, 6 * side);
    ctx.quadraticCurveTo(17, 4 * side, 29, 5.5 * side);
    ctx.stroke();
  }
  ball(ctx, 34, 0, 8, 7.8, LEAF, { light, gloss: gloss * .6 });
  for (const side of [-1, 1]) ball(ctx, 36, 6 * side, 3.6, 2.8, ['#c58a5c', '#5c3018', '#1c0c06'], { light, gloss: .8 });
}

// ---------------------------------------------------------------- praying mantis

const JADE = ['#dcee98', '#83b040', '#36591c'];

/** Spiny foreleg, folded as in prayer; `out` from 0 to 1 when it shoots forward. */
function claw(ctx, [x, y], out, light) {
  const mix = ([ax, ay], [bx, by]) => [ax + (bx - ax) * out, ay + (by - ay) * out];
  const elbow = mix([x + 13, y + 11], [x + 19, y + 5]);
  const wrist = mix([x + 23, y - 7], [x + 42, y + 13]);
  const tip = mix([x + 14, y + 7], [x + 60, y + 20]);
  ctx.strokeStyle = '#6b9434';
  limb(ctx, [[x, y], elbow], [4]);
  const turn = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]);
  const long = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
  ctx.save();
  ctx.translate(...elbow);
  ctx.rotate(turn);
  ctx.strokeStyle = '#4a2a14';
  for (let i = 1; i < 7; i++) limb(ctx, [[long * i / 7, -2], [long * i / 7 + 1.5, -5.4]], [.8]);
  ball(ctx, long / 2, 0, long / 2 + 2, 3.6, JADE, { light: light - turn, gloss: .3 });
  ctx.restore();
  ctx.strokeStyle = '#4f7426';
  limb(ctx, [wrist, tip], [2.3]);
  ctx.strokeStyle = '#4a2a14';
  limb(ctx, [tip, [tip[0] + (out - .5) * 5, tip[1] + 3]], [1.3]);
}

// `snap`: set by the wiki, that shows it catching an ant.
const strike = (unit) => unit.snap ?? (unit.strikes ? Math.max(0, Math.sin(performance.now() / 1000 * TAU + unit.phase)) : 0);

function mantisSide(ctx, unit) {
  const light = -1.8;
  const sway = Math.sin(performance.now() / 900 + unit.phase) * 1.2;   // like a leaf in the wind
  const legs = (color, k) => {
    ctx.strokeStyle = color;
    [[2, 13, 21], [-6, -21, -31]].forEach(([hip, knee, foot], i) => {
      const s = step(unit, i + k, 4);
      limb(ctx, [[hip, -7], [knee + k * 4 + s * .5, -19], [foot + k * 5 + s, GROUND]], [2.2, 1.4]);
    });
  };
  legs('#4c6b26', 1.4);
  ctx.save();
  ctx.translate(sway, 0);
  const claws = (x, y, out) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((unit.snap || 0) * .6);
    claw(ctx, [0, 0], out, light);
    ctx.restore();
  };
  claws(28, -27, strike(unit) * .9);
  // Abdomen, under wings folded like a leaf.
  ctx.save();
  ctx.translate(-26, -6);
  ctx.rotate(-.13);
  ball(ctx, -2, 3, 31, 6.5, ['#eff0b0', '#b4bf5e', '#65702c'], { light });
  ctx.strokeStyle = 'rgba(84,96,34,.5)';
  ctx.lineWidth = .7;
  for (let x = -26; x < 24; x += 7) {
    ctx.beginPath();
    ctx.ellipse(x, 3, 1.6, 6.2 * Math.sqrt(1 - ((x + 2) / 31) ** 2), 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(30, -1);
  ctx.bezierCurveTo(14, -11, -22, -10, -42, 1);
  ctx.bezierCurveTo(-20, 5, 14, 4, 30, -1);
  const wing = ctx.createLinearGradient(0, -9, 0, 4);
  wing.addColorStop(0, '#cfe884');
  wing.addColorStop(.5, '#7fae3e');
  wing.addColorStop(1, '#40681f');
  ctx.fillStyle = wing;
  ctx.fill();
  ctx.strokeStyle = 'rgba(236,250,186,.6)';
  ctx.beginPath();
  ctx.moveTo(29, -1.5);
  ctx.quadraticCurveTo(-6, -5, -40, .8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(48,78,22,.4)';
  for (let x = -26; x < 22; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x + 5, -3.5);
    ctx.lineTo(x - 2, -6.5);
    ctx.moveTo(x + 5, -3);
    ctx.lineTo(x - 2, 1.6);
    ctx.stroke();
  }
  ctx.restore();
  // Long neck, raised.
  ctx.save();
  ctx.translate(17, -19);
  ctx.rotate(-.78);
  ball(ctx, 0, 0, 21, 4.4, JADE, { light: light + .78, gloss: .35 });
  ball(ctx, 11, 0, 7, 5.6, JADE, { light: light + .78, gloss: .3 });
  ctx.restore();
  // Triangular head, that looks down at its prey.
  ctx.strokeStyle = '#6f8f3a';
  for (const [x, y] of [[60, -58], [66, -50]]) {
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(35, -41);
    ctx.quadraticCurveTo(46, -56, x, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(27, -39);
  ctx.quadraticCurveTo(33, -47, 40, -42);
  ctx.quadraticCurveTo(43, -34, 42, -27);
  ctx.quadraticCurveTo(38, -26, 27, -39);
  const face = ctx.createLinearGradient(30, -44, 40, -26);
  face.addColorStop(0, '#d3e98a');
  face.addColorStop(1, '#5d8a2e');
  ctx.fillStyle = face;
  ctx.fill();
  ball(ctx, 36.5, -39.5, 4, 5, ['#f4f7c8', '#b9c868', '#5f7a2c'], { light, gloss: .9, turn: -.4 });
  ball(ctx, 38, -38.6, .9, 1.1, ['#2b2410', '#14100a', '#000']);
  ctx.strokeStyle = '#6b3d1c';
  limb(ctx, [[41, -28], [43, -24.5]], [1.3]);
  claws(25, -23, strike(unit));
  ctx.restore();
  legs('#7ba03c', 0);
}

function mantisTop(ctx, unit, light, gloss) {
  ctx.strokeStyle = '#6f9336';
  for (const side of [-1, 1]) {
    if (!unit.dead) [[0, 12, 22], [-7, -20, -36]].forEach(([hip, knee, foot], i) => {
      const s = step(unit, i + side, 4);
      limb(ctx, [[hip, 4 * side], [knee + s * .5, 20 * side], [foot + s, 31 * side]], [2.2, 1.4]);
    });
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(47, 2 * side);
    ctx.quadraticCurveTo(58, 5 * side, 72, 13 * side);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    claw(ctx, [30, 3], strike(unit), light * side);
    ctx.restore();
  }
  ball(ctx, -28, 0, 33, 9.5, ['#e6eea2', '#a3b653', '#566a26'], { light });
  for (const side of [1, -1]) {
    // One wing over the other.
    ctx.beginPath();
    ctx.moveTo(4, 2 * side);
    ctx.bezierCurveTo(-8, 13 * side, -44, 11 * side, -66, -1 * side);
    ctx.bezierCurveTo(-44, -5 * side, -14, -4 * side, 4, 2 * side);
    const wing = ctx.createLinearGradient(0, -10, 0, 10);
    wing.addColorStop(0, '#c3e07a');
    wing.addColorStop(.5, '#80ae40');
    wing.addColorStop(1, '#456d22');
    ctx.fillStyle = wing;
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,66,18,.5)';
    ctx.lineWidth = .8;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(236,250,186,.5)';
    ctx.beginPath();
    ctx.moveTo(2, 3 * side);
    ctx.quadraticCurveTo(-28, 6 * side, -62, 0);
    ctx.stroke();
  }
  ball(ctx, 20, 0, 21, 4.6, JADE, { light, gloss: gloss * .4 });
  ball(ctx, 31, 0, 7, 6.2, JADE, { light, gloss: gloss * .4 });
  ball(ctx, 44, 0, 5.4, 8, JADE, { light, gloss: gloss * .4 });
  for (const side of [-1, 1]) ball(ctx, 45, 7.4 * side, 3.6, 3.2, ['#f4f7c8', '#b9c868', '#5f7a2c'], { light, gloss: .8 });
}

// ---------------------------------------------------------------- springtail

const GREY = ['#d4d7dc', '#8b9099', '#43474f'];

function springtail(ctx, unit, light, gloss) {
  ctx.strokeStyle = '#5f646c';
  for (const side of [-1, 1]) {
    if (!unit.dead) [[5, 8], [2, 1.5], [-1, -5]].forEach(([hip, foot], i) => {
      limb(ctx, [[hip, 2.5 * side], [foot + step(unit, i + side, 1.5), 7 * side]], [1.1]);
    });
    limb(ctx, [[9, 1.5 * side], [12, 4 * side], [15.5, 4.5 * side]], [1.2, .9]);
  }
  // The fork it leaps with, folded under the tail.
  for (const side of [-1, 1]) limb(ctx, [[-9, 0], [-13, 1.6 * side]], [.9]);
  [[-8, 3], [-5, 4.1], [-1.5, 4.5], [2, 4], [5, 3.4]].forEach(([x, half]) => ball(ctx, x, 0, 3, half, GREY, { light, gloss: gloss * .3 }));
  ball(ctx, 8.5, 0, 3.2, 3.2, GREY, { light, gloss: gloss * .5 });
  for (const side of [-1, 1]) ball(ctx, 9.3, 1.9 * side, .8, .8, BLACK);
}

// ---------------------------------------------------------------- silverfish

const SILVER = ['#ffffff', '#b4bcc6', '#59616d'];

function silverfish(ctx, unit, light, gloss) {
  const sway = (k) => step(unit, k * 2.2, 1.6 * k);   // it swims along, the tail more than the head
  ctx.strokeStyle = '#8f8878';
  for (const side of [-1, 1]) {
    if (!unit.dead) [[12, 17], [8, 7], [4, -2]].forEach(([hip, foot], i) => {
      limb(ctx, [[hip, 5 * side], [foot + step(unit, i + side, 2), 11 * side]], [1.4]);
    });
    limb(ctx, [[19, 2 * side], [26, 6 * side], [34, 7 * side + step(unit, 1, 1)]], [.9, .6]);
    limb(ctx, [[-20, sway(1)], [-27, 5 * side + sway(1.2)], [-33, 10 * side + sway(1.4)]], [.9, .6]);
  }
  limb(ctx, [[-20, sway(1)], [-29, sway(1.2)], [-37, sway(1.4)]], [1, .6]);
  // Overlapping rings of scales, tapering from the thorax to the tail.
  for (let i = 0; i < 13; i++) {
    const k = i / 12;
    const x = -20 + k * 34;
    const half = 1.8 + 5.6 * Math.sin(Math.min(1, k * 1.25) * Math.PI / 2);
    ball(ctx, x, sway(1 - k), 3.6, half, SILVER, { light, gloss: gloss * .5 });
    ctx.strokeStyle = 'rgba(66,74,88,.45)';
    ctx.lineWidth = .5;
    ctx.beginPath();
    ctx.ellipse(x, sway(1 - k), 3.6, half * .97, 0, Math.PI * .56, Math.PI * 1.44);
    ctx.stroke();
  }
  ball(ctx, 17, 0, 4.6, 5.4, SILVER, { light, gloss });
  for (const side of [-1, 1]) ball(ctx, 18.5, 3.9 * side, 1, 1, BLACK);
}

// ---------------------------------------------------------------- firebug

const FIRE = ['#ff8450', '#dc3218', '#76100a'];

/** Flat red shield with its black mask: two large round spots, two dots, a triangle between the shoulders. A young one only has the stumps of its wings, a baby is all red. */
function firebug(ctx, unit, light, gloss) {
  const baby = unit.type === 'baby_firebug';
  const young = unit.type === 'young_firebug';
  ctx.strokeStyle = '#17100e';
  for (const side of [-1, 1]) {
    if (!unit.dead) [[7, 13], [2, 1], [-3, -10]].forEach(([hip, foot], i) => {
      const s = step(unit, i + side, 2.2);
      limb(ctx, [[hip, 4 * side], [(hip + foot) / 2 + s * .5, 9.5 * side], [foot + s, 13 * side]], [1.5, 1]);
    });
    limb(ctx, [[13, 1.6 * side], [17, 5 * side], [22, 6.5 * side + step(unit, 1, 1)]], [1.2, .9]);
  }
  ball(ctx, -4, 0, 12, 7.4, FIRE, { light, gloss: gloss * .5 });
  if (young) {
    ctx.fillStyle = '#1a1210';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(1.6, 3.9 * side, 3.6, 2, .25 * side, 0, TAU);
      ctx.fill();
    }
    for (const x of [-5, -8.5, -12]) {
      ctx.beginPath();
      ctx.ellipse(x, 0, .8, 1.5, 0, 0, TAU);
      ctx.fill();
    }
  } else if (!baby) {
    ctx.fillStyle = '#1a1210';
    // Tip of the wings.
    ctx.beginPath();
    ctx.ellipse(-11, 0, 4.4, 4.2, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    polyline(ctx, [[4.6, -4.4], [4.6, 4.4], [-2.4, 0]]);
    ctx.fill();
    for (const side of [-1, 1]) {
      for (const [x, y, r] of [[-4.4, 3.9, 2], [1.2, 5, .8]]) {
        ctx.beginPath();
        ctx.arc(x, y * side, r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(70,8,4,.7)';
    ctx.lineWidth = .5;
    ctx.beginPath();
    polyline(ctx, [[-2.4, 0], [-8, 0]]);
    ctx.stroke();
  }
  ball(ctx, 7, 0, 3.6, 6, FIRE, { light, gloss: gloss * .5 });
  if (!baby) {
    ctx.fillStyle = '#1a1210';
    ctx.beginPath();
    ctx.ellipse(7, 0, 2.3, 3.9, 0, 0, TAU);
    ctx.fill();
  }
  ball(ctx, 11.8, 0, 2.9, 2.9, baby ? FIRE : BLACK, { light, gloss });
  for (const side of [-1, 1]) ball(ctx, 12, 2.6 * side, .9, .9, ['#a8503c', '#5a1a10', '#200806']);
}

// ---------------------------------------------------------------- entry point

const above = (draw) => (ctx, unit, light) => draw(ctx, unit, false, light);
const TOP = {
  ladybird: (ctx, unit, light, gloss) => (unit.flies ? ladybirdFlying(ctx, unit, light) : ladybirdTop(ctx, unit, light, gloss)),
  ladybird_egg: above(wildEgg), ladybird_larva: above(larva), ladybird_pupa: above(pupa), caterpillar_egg: above(wildEgg), caterpillar: above(caterpillar),
  caterpillar_pupa: chrysalis,
  small_woodlouse: woodlouse, woodlouse, big_woodlouse: woodlouse, butterfly, mantis: mantisTop, grasshopper, springtail, silverfish, firebug, young_firebug: firebug, baby_firebug: firebug,
};
const SIDE = { ladybird: ladybirdSide, mantis: mantisSide, ...Object.fromEntries(Object.entries({ ladybird_egg: wildEgg, ladybird_larva: larva, ladybird_pupa: pupa, caterpillar_egg: wildEgg })
  .map(([type, draw]) => [type, (ctx, unit) => draw(ctx, unit, true, -1.8)])) };
const SHADOW = {
  ladybird: [17, 15], ladybird_egg: [6, 5], ladybird_larva: [15, 5], ladybird_pupa: [11, 8], small_woodlouse: [31, 16], woodlouse: [31, 16], big_woodlouse: [31, 16],
  caterpillar: [50, 8], caterpillar_egg: [6, 5], caterpillar_pupa: [16, 7], butterfly: [24, 22], mantis: [40, 10], grasshopper: [48, 13], springtail: [12, 5], silverfish: [21, 8], firebug: [14, 7.5], young_firebug: [14, 7.5], baby_firebug: [14, 7.5],
};

/** Part of a dead insect, seen from above, torn off between x0 and x1, y0 and y1 of its body. */
function drawRemains(ctx, type, [x0, x1, y0, y1], x, y, turn, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(scale, scale);
  ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) ctx.lineTo(x0 + (i % 2) * 2.5, y0 + (y1 - y0) * i / 8);
  for (let i = 8; i >= 0; i--) ctx.lineTo(x1 - (i % 2) * 2.5, y0 + (y1 - y0) * i / 8);
  ctx.clip();
  TOP[type](ctx, { type, id: 0, angle: 0, stride: 0, moving: false }, -2.2 - turn, .15, 0);
  ctx.restore();
}

// Dead on its back: where the model ends, the part to carve from tail to head, legs, their size, and belly.
const DEAD = {
  springtail: { span: [-14, 17], body: [-10, 11], legs: [5, 2, -1], size: 1 },
  firebug: { span: [-18, 23], body: [-15, 11], legs: [7, 2, -3], size: 1 },
  silverfish: { span: [-38, 36], body: [-22, 16], legs: [12, 8, 4], size: 1.6 },
  ladybird: { span: [-21, 30], body: [-20, 18], legs: [8, 1, -6], size: 2, belly: [-3, 13.5, 12.5, BLACK] },
  woodlouse: { span: [-38, 42], body: [-32, 26], legs: [18, 12, 6, 0, -6, -12], size: 2, belly: [-2, 26, 11, ['#d8d2c4', '#a39c8d', '#5d574c']] },
  ladybird_larva: { span: [-17, 20], body: [-15, 14], legs: [8, 5, 2], size: 1.1 },
  ladybird_pupa: { span: [-13, 12], body: [-12, 10], legs: [], size: 1 },
  caterpillar: { span: [-56, 60], body: [-50, 42], legs: [40, 34, 28, -10, -18, -26], size: 1.7 },
  caterpillar_pupa: { span: [-20, 19], body: [-15, 15], legs: [], size: 1 },
  grasshopper: { span: [-60, 64], body: [-52, 38], legs: [20, 12, 2], size: 3.2, belly: [-8, 40, 7.5, ['#f0eab0', '#c0b868', '#6d672a']] },
  mantis: { span: [-68, 76], body: [-64, 36], legs: [4, -2], size: 2, belly: [-28, 32, 8.5, ['#f2f2b8', '#c2c86c', '#6d7430']] },
  spider: { span: [-92, 60], body: [-88, 24], legs: [16, 9, 2, -5], size: 8, belly: [-46, 38, 34, ['#4a4348', '#1d181b', '#050304']] },
};

DEAD.young_firebug = DEAD.baby_firebug = DEAD.firebug;
DEAD.small_woodlouse = DEAD.big_woodlouse = DEAD.woodlouse;

/** Shrinks from the tail to the head as it is carved. */
function drawDeadInsect(ctx, { type, sx, sy, angle, left, size: grown }, sun) {
  const insect = type.slice('dead_'.length);
  const { span: [tail, head], body: [from, to], legs, size, belly } = DEAD[insect];
  const cut = left === 1 ? tail : from + (to - from) * (1 - left);
  const scale = scaleOf({ type: insect, size: grown });
  const light = -2.2 - angle;
  const wide = 100;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  if (sun && SHADOW[insect]) shadow(ctx, (Math.max(cut, from) + to) / 2, 1.5, (to - Math.max(cut, from)) / 2, SHADOW[insect][1]);
  ctx.beginPath();
  for (let i = -20; i <= 20; i++) ctx.lineTo(cut + (i % 2 ? 2.5 : 0), i * wide / 20);
  ctx.lineTo(head, wide);
  ctx.lineTo(head, -wide);
  ctx.clip();
  const still = { type: insect, dead: true, moving: false, angle: 0, stride: 0, phase: 0, sx: 0, sy: 0 };
  if (insect === 'spider') drawSpider(ctx, still, 0);
  else TOP[insect](ctx, still, light, 0, 0);
  if (belly) {
    const [x, rx, ry, tones] = belly;
    ball(ctx, x, 0, rx, ry, tones, { light });
  }
  ctx.strokeStyle = { spider: '#0c0a0b', ladybird: '#1d1613', mantis: '#6f9336' }[insect] || '#5d564b';
  for (const side of [-1, 1]) {
    for (const x of legs) limb(ctx, [[x, 1.2 * side * size], [x + 2 * size, 3.2 * side * size], [x - size, 1.6 * side * size]], [size, size * .7]);
  }
  ctx.restore();
}

function drawInsect(ctx, unit, sun) {
  const scale = scaleOf(unit);
  ctx.save();
  ctx.translate(unit.sx, unit.sy);
  if (unit.up && unit.type === 'caterpillar') {
    // Each segment rests on the branch: no rotation of the whole body.
    ctx.translate(unit.x0 - unit.sx, unit.ride.y - unit.sy);
    ctx.scale(Math.cos(unit.angle) < 0 ? -scale : scale, scale);
    caterpillar(ctx, unit, true, -1.8);
  } else if (unit.up && unit.type === 'caterpillar_pupa') {
    // Hangs from the lower side of the branch, and sways.
    ctx.translate(unit.x0 - unit.sx, unit.y0 - unit.sy + Math.hypot(unit.sx - unit.x0, unit.sy - unit.y0) - GROUND);
    ctx.rotate(Math.PI / 2 + Math.sin(performance.now() / 1100 + unit.phase) * .04);
    ctx.scale(scale, scale);
    ctx.translate(18, 0);
    chrysalis(ctx, unit, -2.6);
  } else if (unit.up && SIDE[unit.type]) {
    const mirror = Math.sin(unit.angle) * unit.up[0] - Math.cos(unit.angle) * unit.up[1] < 0 ? -1 : 1;
    ctx.rotate(unit.angle);
    ctx.scale(scale, scale * mirror);
    ctx.translate(0, GROUND / scale - GROUND);
    shadow(ctx, -2, GROUND + .5, SHADOW[unit.type][0], 1);
    SIDE[unit.type](ctx, unit);
  } else if (unit.flies) {
    // It bobs high over its shadow.
    const high = 60 + Math.sin(performance.now() / 260 + unit.phase) * (unit.type === 'butterfly' ? 16 : 5);
    for (const airborne of [false, true]) {
      ctx.save();
      ctx.translate(airborne ? 0 : high * .5, airborne ? -high : high * .3);
      ctx.rotate(unit.angle);
      ctx.scale(scale, scale);
      if (airborne) TOP[unit.type](ctx, unit, -2.2 - unit.angle, .7);
      else shadow(ctx, 0, 0, ...SHADOW[unit.type], .16);
      ctx.restore();
    }
  } else {
    // Only the grasshopper leaves the ground; its shadow does not.
    // A whole number of leaps per path, so that it always lands; short leaps stay low.
    const leaps = Math.max(1, Math.round(unit.journey / HOP));
    const flight = unit.type === 'grasshopper' && unit.moving ? Math.abs(Math.sin(unit.progress * leaps * Math.PI)) * Math.min(1, unit.journey / leaps / HOP) : 0;
    if (sun) {
      ctx.save();
      const low = unit.type === 'springtail' ? .4 : 1;   // close to the ground
      ctx.translate(4 * scale * low + flight * 40, 6 * scale * low + flight * 55);
      ctx.rotate(unit.angle);
      ctx.scale(scale, scale);
      shadow(ctx, -4 * low, 0, ...SHADOW[unit.type], .28 - flight * .12);
      ctx.restore();
    }
    ctx.translate(0, -flight * 85);
    ctx.rotate(unit.angle);
    ctx.scale(scale * (1 + flight * .16), scale * (1 + flight * .16));
    TOP[unit.type](ctx, unit, -2.2 - unit.angle, sun ? .75 : 0, flight);
  }
  ctx.restore();
}

return { drawRemains, drawDeadInsect, drawInsect };
})();
Game.units = (() => {
const { TAU, softShadow } = Game.util;
const { drawAntSide, drawAntTop, drawDeadAnt, drawHoneypotHanging, drawSpores, drawZombie } = Game.ants;
const { broodHalf, drawAphid, drawAphidTop, drawCocoon, drawEgg, drawHoneydew, drawLarva, drawMealybug, drawPupa, drawSpider } = Game.critters;
const { drawDeadInsect, drawInsect } = Game.insects;
const { drawItem } = Game.seeds;

// What a crumb stolen from a granary looks like: bread, fungus or a bit of insect, one time out of three each.
const LOOT = ['bread', 'fungus', 'insect_piece', 'bread', 'fungus', 'wing', 'bread', 'fungus', 'shell', 'bread', 'fungus', 'leg'];

/** Any unit or item, by its category. `sun`: outside or in a plant, else underground. */
function drawUnit(ctx, unit, category, t, sun) {
  switch (category) {
    case 'ant':
      if (unit.hanging) drawHoneypotHanging(ctx, unit, t);
      else if (unit.up) drawAntSide(ctx, unit, t, sun, unit.up);
      else drawAntTop(ctx, unit, t, sun);
      if (unit.infected) drawSpores(ctx, unit, t);
      break;
    case 'fungus': drawZombie(ctx, unit, t); break;
    case 'aphid':
      if (unit.type.endsWith('mealybug')) drawMealybug(ctx, unit, t);
      else if (unit.up) drawAphid(ctx, unit, t);
      else drawAphidTop(ctx, unit, t, sun);
      if (unit.ripeness) drawHoneydew(ctx, unit);
      break;
    case 'item':
      if (unit.left) {
        if (/worker|major|queen|honeypot|prince/.test(unit.type)) drawDeadAnt(ctx, unit, sun);
        else drawDeadInsect(ctx, unit, sun);
        break;
      }
      if (unit.ground) unit.angle += Math.sin(t * .012) * .05;   // turned over by the mandibles
      if (unit.chewed && unit.type !== 'leaf_piece') {
        // A seed shrinks in its own paste.
        softShadow(ctx, unit.sx + 1, unit.sy + 4, 25, 17, .6);
        drawItem(ctx, 'bread', unit.sx, unit.sy + 3, unit.phase, .5 + .5 * unit.chewed, false);
        drawItem(ctx, unit.type, unit.sx, unit.sy, unit.angle, 1 - .75 * unit.chewed, false);
        break;
      }
      if (unit.chewed) {
        if (unit.chewed > .45) drawItem(ctx, 'mash', unit.sx, unit.sy, unit.angle, .6 + .3 * unit.chewed, false);
        if (unit.chewed < .75) drawItem(ctx, 'leaf_piece', unit.sx, unit.sy, unit.angle + Math.sin(t * .012) * .08, 1 - unit.chewed, false);
        break;
      }
      if (unit.type === 'leaf_piece' && !unit.carrier) {
        // Lying flat, centred on its spot instead of held by its corner.
        ctx.save();
        ctx.translate(-Math.sin(unit.angle) * 21, Math.cos(unit.angle) * 21);
        drawItem(ctx, unit.type, unit.sx, unit.sy, unit.angle, 1, false);
        ctx.restore();
        break;
      }
      if (unit.type === 'crumb') {
        drawItem(ctx, LOOT[(Math.imul(unit.itemId ?? unit.phase, 0x9e3779b1) >>> 8) % LOOT.length], unit.sx, unit.sy, unit.angle, .3, false);
        break;
      }
      if (!sun && !unit.carrier && !unit.up) softShadow(ctx, unit.sx + 1, unit.sy + 4, ...(unit.type === 'soil' ? [15, 11] : [25, 17]), .6);
      drawItem(ctx, unit.type, unit.sx, unit.sy, unit.angle, 1, sun && !unit.carrier && !unit.up, unit.roll);
      break;
    case 'spider': drawSpider(ctx, unit, t); break;
    case 'insect': drawInsect(ctx, unit, sun); break;
    default:
      if (!unit.carrier && !unit.up) {
        const size = broodHalf(unit);
        if (sun) {
          ctx.fillStyle = 'rgba(30,26,10,.28)';
          ctx.beginPath();
          ctx.ellipse(unit.sx + 3, unit.sy + 5, size, size * .6, 0, 0, TAU);
          ctx.fill();
        } else {
          softShadow(ctx, unit.sx + 1, unit.sy + size * .35, size * 1.65, size * 1.2, .6);
        }
      }
      if (unit.type.endsWith('egg')) drawEgg(ctx, unit);
      else if (unit.type.endsWith('larva')) drawLarva(ctx, unit, t);
      else if (unit.type.endsWith('pupa')) drawPupa(ctx, unit);
      else drawCocoon(ctx, unit);
  }
}

return { drawUnit };
})();
Game.garden = (() => {
const { TAU, ball, canvasOf, lerp, polyline, rng } = Game.util;
const { drawUnit } = Game.units;

function drawRock(ctx, { x, y, radius, seed }) {
  const random = rng(seed * 977);
  const outline = Array.from({ length: 13 }, (_, i) => {
    const a = i / 13 * TAU;
    const r = radius * (.88 + random() * .17);
    return [Math.cos(a) * r, Math.sin(a) * r * .9];
  });
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(38,46,20,.35)';
  ctx.filter = 'blur(9px)';
  ctx.beginPath();
  ctx.ellipse(radius * .16, radius * .24, radius * 1.02, radius * .9, 0, 0, TAU);
  ctx.fill();
  ctx.filter = 'none';

  ctx.beginPath();
  polyline(ctx, outline);
  ctx.closePath();
  ctx.lineJoin = 'round';
  const stone = ctx.createRadialGradient(-radius * .4, -radius * .45, radius * .1, 0, 0, radius * 1.15);
  stone.addColorStop(0, '#e6e2d3');
  stone.addColorStop(.5, '#aaa797');
  stone.addColorStop(1, '#5f6055');
  ctx.fillStyle = stone;
  ctx.fill();
  ctx.clip();
  // Facets: planes from a high point to the edge, lit according to their side.
  const summit = [-radius * .15, -radius * .18];
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const facing = -((p[0] + q[0]) + (p[1] + q[1])) / radius / 4;
    ctx.fillStyle = facing > 0 ? `rgba(255,252,238,${facing * .55 * random()})` : `rgba(35,38,34,${-facing * .6 * (.5 + random() * .5)})`;
    ctx.beginPath();
    polyline(ctx, [summit, p, q]);
    ctx.fill();
  });
  for (let i = 0; i < radius * 3; i++) {
    const a = random() * TAU;
    const d = Math.sqrt(random()) * radius;
    ctx.fillStyle = random() > .5 ? 'rgba(255,255,245,.2)' : 'rgba(40,40,32,.22)';
    ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d * .9, 1 + random() * 2.5, 1 + random() * 2);
  }
  // Moss creeping up from the shaded side.
  for (let i = 0; i < 90; i++) {
    const a = .8 + (random() - .5) * 1.9;
    const d = radius * (.72 + random() * .28);
    ctx.fillStyle = `rgba(${90 + random() * 50},${125 + random() * 40},58,.45)`;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d * .9, 2 + random() * 5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawBurrow(ctx, x, y, r, random, silk) {
  // Crumbs of dug earth, denser near the opening.
  for (let i = 0; i < 520; i++) {
    const a = random() * TAU;
    const d = r * (.75 + random() ** 1.7 * 2.5);
    const size = 1.5 + random() * 4.5;
    const earth = 95 + random() * 60;
    ctx.fillStyle = 'rgba(50,34,18,.35)';
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d + 1.5, y + Math.sin(a) * d * .85 + 2, size, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgb(${earth + 45},${earth + 12},${earth - 25})`;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * .85, size, 0, TAU);
    ctx.fill();
  }
  const hole = ctx.createRadialGradient(x + r * .08, y + r * .14, r * .15, x, y, r);
  hole.addColorStop(0, '#080403');
  hole.addColorStop(.62, '#1f130b');
  hole.addColorStop(.86, '#6a4b2f');
  hole.addColorStop(1, 'rgba(150,115,75,0)');
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * .86, 0, 0, TAU);
  ctx.fill();
  if (silk) {
    ctx.strokeStyle = 'rgba(244,246,240,.6)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const a = random() * TAU;
      const b = a + (random() - .5) * 1.3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * .72, y + Math.sin(a) * r * .6);
      ctx.quadraticCurveTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.2,
        x + Math.cos(b) * r * (1.6 + random()), y + Math.sin(b) * r * (1.4 + random() * .9));
      ctx.stroke();
    }
  }
}

// The tips of two toothed sickles, that barely come out of the sand: the head stays under. `open` from 0 to 1.
function drawJaws(ctx, { x, y, radius }, open) {
  const size = radius * .24;
  ctx.save();
  ctx.translate(x, y + size * .8);
  ctx.beginPath();
  ctx.rect(-size * 2, -size * 2, size * 4, size * 1.3);
  ctx.clip();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(open * .5);
    ctx.fillStyle = '#4a2412';
    ctx.beginPath();
    ctx.moveTo(size * .08, 0);
    ctx.bezierCurveTo(size * .75, -size * .3, size * .7, -size * 1.05, size * .06, -size * 1.3);
    ctx.bezierCurveTo(size * .42, -size * .95, size * .46, -size * .5, size * .3, -size * .1);
    ctx.fill();
    for (const [tx, ty] of [[.44, -.45], [.44, -.72], [.34, -.96]]) {
      ctx.beginPath();
      ctx.moveTo(size * (tx + .06), size * (ty - .08));
      ctx.lineTo(size * (tx - .2), size * (ty - .06));
      ctx.lineTo(size * (tx + .06), size * (ty + .07));
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(224,150,90,.6)';
    ctx.lineWidth = size * .05;
    ctx.beginPath();
    ctx.moveTo(size * .42, -size * .2);
    ctx.bezierCurveTo(size * .66, -size * .5, size * .56, -size * .95, size * .16, -size * 1.22);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Funnel of loose sand, its owner at the bottom. */
function drawPit(ctx, pit) {
  const { x, y, radius, seed } = pit;
  const random = rng(seed * 613);
  const disc = (r, stops, dx = 0, dy = 0) => {
    const shade = ctx.createRadialGradient(x + dx, y + dy, 0, x, y, r);
    for (const [k, color] of stops) shade.addColorStop(k, color);
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  };
  disc(radius * 1.55, [[0, '#e2c88f'], [.7, 'rgba(226,200,143,.95)'], [1, 'rgba(226,200,143,0)']]);
  // The slope that faces the sun is the one across the pit.
  disc(radius, [[0, '#4a3019'], [.16, '#7d5a34'], [.6, '#c09a62'], [.93, '#d9ba80'], [1, '#f3dfae']]);
  const sun = ctx.createLinearGradient(x - radius * .7, y - radius * .7, x + radius * .7, y + radius * .7);
  sun.addColorStop(0, 'rgba(70,42,16,.6)');
  sun.addColorStop(.5, 'rgba(120,80,40,.08)');
  sun.addColorStop(1, 'rgba(255,240,196,.6)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(x, y, radius * .97, 0, TAU);
  ctx.fill();
  // Trickles of sand, then grains.
  for (let i = 0; i < 90; i++) {
    const a = random() * TAU;
    const [from, to] = [.3 + random() * .3, .65 + random() * .3];
    ctx.strokeStyle = random() > .5 ? 'rgba(255,238,196,.22)' : 'rgba(88,56,24,.18)';
    ctx.lineWidth = 1 + random() * 3;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * radius * from, y + Math.sin(a) * radius * from);
    ctx.lineTo(x + Math.cos(a + .05) * radius * to, y + Math.sin(a + .05) * radius * to);
    ctx.stroke();
  }
  for (let i = 0; i < radius * 22; i++) {
    const a = random() * TAU;
    const d = Math.sqrt(random()) * radius * 1.5;
    if (d > radius && random() < (d / radius - 1) * 1.7) continue;
    ctx.fillStyle = ['rgba(255,246,216,.6)', 'rgba(110,74,38,.4)', 'rgba(188,144,86,.6)'][Math.floor(random() * 3)];
    ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1 + random() * 2, 1 + random() * 1.6);
  }
  drawJaws(ctx, pit, .5);
}

/** An ant caught in a pit: it turns back and scrambles up at full speed, but the sand carries it down to the jaws. `k` goes from 0 to 1. */
function drawMeal(ctx, pit, ant, k, t) {
  const [slide, sink] = [Math.min(1, k / .85), Math.max(0, k - .85) / .15];
  const out = Math.atan2(ant.sy - pit.y, ant.sx - pit.x);
  const turn = Math.atan2(Math.sin(out - ant.angle), Math.cos(out - ant.angle));
  const angle = ant.angle + turn * Math.min(1, k / .1) + Math.sin(t / 55) * .22;
  // It wins a little ground, then slips again.
  const far = Math.hypot(ant.sx - pit.x, ant.sy - pit.y) * (1 - slide ** 1.4) + Math.sin(slide * TAU * 5) * 9 * (1 - slide);
  const [x, y] = [pit.x + Math.cos(out) * far, pit.y + Math.sin(out) * far];
  const hole = ctx.createRadialGradient(pit.x, pit.y, 0, pit.x, pit.y, pit.radius * .4);
  hole.addColorStop(0, '#4a3019');
  hole.addColorStop(.6, '#63452a');
  hole.addColorStop(1, 'rgba(125,90,52,0)');
  ctx.fillStyle = hole;
  ctx.fillRect(pit.x - pit.radius, pit.y - pit.radius, pit.radius * 2, pit.radius * 2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 - sink, 1 - sink);
  ctx.translate(-x, -y);
  drawUnit(ctx, { ...ant, sx: x, sy: y, x0: x, y0: y, angle, moving: true, stride: t * .1 }, 'ant', t, true);
  ctx.restore();
  drawJaws(ctx, pit, .5 + Math.sin(t / 45) * .5 * slide ** 3);
  // The antlion throws sand at it.
  for (let i = 0; i < 26; i++) {
    const p = (t / 520 + i / 26) % 1;
    const a = i * 2.39996;
    const d = pit.radius * p * (.35 + i % 5 * .12);
    ctx.fillStyle = `rgba(${i % 2 ? '240,216,160' : '160,118,68'},${(1 - p) * (1 - k ** 4)})`;
    ctx.beginPath();
    ctx.arc(pit.x + Math.cos(a) * d, pit.y + Math.sin(a) * d - Math.sin(p * Math.PI) * 26, 2 + i % 3, 0, TAU);
    ctx.fill();
  }
}

const TILE = 1000;
const PLENTY = TILE * TILE / 15.6e6;   // counts below suit a 5200 x 3000 garden

// What lies on a tile, always the same for the same tile. Things may stick out over its neighbours.
const LAYERS = [
  // Large soft patches of moss, dry grass and bare earth.
  (ctx, random, x0, y0) => {
    for (let i = 0; i < 190 * PLENTY; i++) {
      const x = x0 + random() * TILE;
      const y = y0 + random() * TILE;
      const r = 90 + random() * 270;
      const tint = ['226,226,164', '132,166,88', '168,190,112', '186,160,108'][Math.floor(random() * 4)];
      const patch = ctx.createRadialGradient(x, y, 0, x, y, r);
      patch.addColorStop(0, `rgba(${tint},.34)`);
      patch.addColorStop(1, `rgba(${tint},0)`);
      ctx.fillStyle = patch;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  },
  (ctx, random, x0, y0, own) => {
    for (let i = 0; own && i < 26000 * PLENTY; i++) {
      ctx.fillStyle = random() > .5 ? 'rgba(250,248,205,.3)' : 'rgba(78,92,38,.2)';
      ctx.fillRect(x0 + random() * TILE, y0 + random() * TILE, 1 + random() * 2.4, 1 + random() * 1.8);
    }
  },
  (ctx, random, x0, y0) => {
    for (let i = 0; i < 420 * PLENTY; i++) {
      const r = 2 + random() * 6;
      const x = x0 + random() * TILE;
      const y = y0 + random() * TILE;
      ctx.fillStyle = 'rgba(48,52,22,.24)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 3, r * 1.2, r, 0, 0, TAU);
      ctx.fill();
      ball(ctx, x, y, r * 1.15, r * .9, random() > .5 ? ['#f0eada', '#bdb49b', '#7d7560'] : ['#d6bd98', '#a08562', '#604c33'], { turn: random() * 3 });
    }
  },
  // Tufts: each blade is a tapered curve with a lit edge.
  (ctx, random, x0, y0) => {
    for (let i = 0; i < 1150 * PLENTY; i++) {
      const x = x0 + random() * TILE;
      const y = y0 + random() * TILE;
      ctx.fillStyle = 'rgba(48,70,24,.17)';
      ctx.beginPath();
      ctx.ellipse(x + 4, y + 3, 15, 6, 0, 0, TAU);
      ctx.fill();
      for (let j = 0; j < 5 + random() * 5; j++) {
        const lean = (random() - .5) * 34;
        const tall = 12 + random() * 25;
        ctx.fillStyle = `hsl(${78 + random() * 24},${36 + random() * 16}%,${36 + random() * 24}%)`;
        ctx.beginPath();
        ctx.moveTo(x - 1.6 + j, y);
        ctx.quadraticCurveTo(x + lean * .3 + j, y - tall * .7, x + lean + j, y - tall);
        ctx.quadraticCurveTo(x + lean * .3 + 3 + j, y - tall * .6, x + 1.6 + j, y);
        ctx.fill();
      }
    }
  },
  (ctx, random, x0, y0) => {
    for (let i = 0; i < 130 * PLENTY; i++) {
      const x = x0 + random() * TILE;
      const y = y0 + random() * TILE;
      const white = random() > .4;
      const size = 5 + random() * 3;
      ctx.fillStyle = 'rgba(48,60,22,.2)';
      ctx.beginPath();
      ctx.arc(x + 3, y + 5, size * 1.5, 0, TAU);
      ctx.fill();
      for (let j = 0; j < 9; j++) {
        const a = j / 9 * TAU;
        ball(ctx, x + Math.cos(a) * size, y + Math.sin(a) * size, size * .72, size * .34, white ? ['#fff', '#f6f2e4', '#cfc9b2'] : ['#fff0b8', '#f0cf6c', '#c39a3c'], { turn: a });
      }
      ball(ctx, x, y, size * .5, size * .46, ['#ffe27c', '#dca72c', '#96691a']);
    }
  },
];

function paintTile({ rocks, antlions, portals }, column, row, scale) {
  const [canvas, ctx] = canvasOf(TILE * scale, TILE * scale);
  const [x0, y0] = [column * TILE, row * TILE];
  ctx.scale(scale, scale);
  ctx.translate(-x0, -y0);
  ctx.fillStyle = '#c3d295';
  ctx.fillRect(x0, y0, TILE, TILE);
  LAYERS.forEach((layer, depth) => {
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        layer(ctx, rng((column + dx + 50) * 7919 + (row + dy + 50) * 104729 + depth), x0 + dx * TILE, y0 + dy * TILE, !dx && !dy);
      }
    }
  });
  const near = ({ x, y, radius }, reach) => x + radius * reach > x0 && x - radius * reach < x0 + TILE && y + radius * reach > y0 && y - radius * reach < y0 + TILE;
  antlions.filter((pit) => near(pit, 1.6)).forEach((pit) => drawPit(ctx, pit));
  rocks.filter((rock) => near(rock, 1.4)).forEach((rock) => drawRock(ctx, rock));
  portals.filter((p) => p.target.kind === 'interior' && near(p, 3.6))
    .forEach((p) => drawBurrow(ctx, p.x, p.y, p.radius, rng(p.x * 31 + p.y), p.label.includes('spider')));
  return canvas;
}

const FAR = .4;      // zoom under which small tiles are enough
const KEPT = { 1: 48, [FAR]: 200 };   // tiles held in memory, by scale

/** Paints the garden, tile by tile: returns a function that tells whether some tiles are still missing. */
function gardenGround(layout) {
  const tiles = new Map();
  const paint = (ctx, rect, zoom) => {
    const scale = zoom < FAR ? FAR : 1;
    const deadline = performance.now() + 25;
    let missing = false;
    for (let row = Math.max(0, Math.floor(rect.y0 / TILE)); row * TILE < Math.min(rect.y1, layout.height); row++) {
      for (let column = Math.max(0, Math.floor(rect.x0 / TILE)); column * TILE < Math.min(rect.x1, layout.width); column++) {
        const key = `${scale}/${column}/${row}`;
        let tile = tiles.get(key);
        if (!tile && performance.now() < deadline) tile = paintTile(layout, column, row, scale);
        if (tile) {
          // The last ones used stay at the end.
          tiles.delete(key);
          tiles.set(key, tile);
          ctx.drawImage(tile, column * TILE, row * TILE, TILE, TILE);
        } else {
          missing = true;
          ctx.fillStyle = '#c3d295';
          ctx.fillRect(column * TILE, row * TILE, TILE, TILE);
        }
      }
    }
    const alike = [...tiles.keys()].filter((key) => key.startsWith(`${scale}/`));
    alike.slice(0, Math.max(0, alike.length - KEPT[scale])).forEach((key) => tiles.delete(key));
    return missing;
  };
  /** Has the tiles painted again around what has changed. */
  paint.forget = (things) => {
    for (const key of tiles.keys()) {
      const [, column, row] = key.split('/').map(Number);
      const close = ({ x, y, radius }) => Math.abs(x - (column + .5) * TILE) < TILE / 2 + radius * 3.6 && Math.abs(y - (row + .5) * TILE) < TILE / 2 + radius * 3.6;
      if (things.some(close)) tiles.delete(key);
    }
  };
  return paint;
}

return { drawMeal, gardenGround };
})();
Game.plants = (() => {
const { TAU, ball, canvasOf, clamp, lerp, polyline, rng } = Game.util;

// ---------------------------------------------------------------- leaves

// Smooth pointed ovals folded along a pale midrib: one half in
// the light, the other in the shade. Pre-rendered from deep shade to full light.
const TONES = [
  ['#2f5a2a', '#214320', '#5b8a4d'],
  ['#477a3a', '#33602c', '#7fae67'],
  ['#639a4d', '#48793a', '#a3cc82'],
  ['#82b765', '#61964b', '#c5e3a0'],
  ['#a2cf80', '#7db062', '#dcf0bd'],
];
const LEAF = { width: 220, height: 140 };

// What the cutters take from the tip, in clean arcs: [x, y, radius] for each piece gone.
const BITES = [[], [[206, 64, 66]], [[206, 64, 66], [150, 22, 58], [132, 112, 46]]];

function bite(ctx, gone, edge) {
  for (const [x, y, r] of BITES[gone]) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    if (!edge) continue;
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = edge;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function leafSprite([light, dark, rib], gone) {
  const [canvas, ctx] = canvasOf(LEAF.width, LEAF.height);
  const base = [8, 70];
  const tip = [212, 70];
  const blade = (side) => {
    ctx.beginPath();
    ctx.moveTo(...base);
    ctx.bezierCurveTo(45, 70 + side * 70, 158, 70 + side * 82, ...tip);
    ctx.quadraticCurveTo(110, 70 + side * 4, ...base);
  };
  for (const side of [-1, 1]) {
    const shade = ctx.createLinearGradient(0, 70, 0, 70 + side * 60);
    shade.addColorStop(0, side < 0 ? light : dark);
    shade.addColorStop(1, side < 0 ? rib : light);
    ctx.fillStyle = shade;
    blade(side);
    ctx.fill();
    ctx.save();
    ctx.clip();
    const length = ctx.createLinearGradient(8, 0, 212, 0);
    length.addColorStop(0, 'rgba(10,30,8,.45)');
    length.addColorStop(.35, 'rgba(10,30,8,0)');
    ctx.fillStyle = length;
    ctx.fillRect(0, 0, 220, 140);
    ctx.strokeStyle = 'rgba(235,255,215,.13)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 8; i++) {
      const x = 32 + i * 20;
      ctx.beginPath();
      ctx.moveTo(x, 70);
      ctx.quadraticCurveTo(x + 14, 70 + side * 26, x + 36, 70 + side * 54);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.strokeStyle = rib;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(...base);
  ctx.quadraticCurveTo(110, 68, ...tip);
  ctx.stroke();
  bite(ctx, gone, rib);
  return canvas;
}

function shadowSprite(gone) {
  const [shape, c] = canvasOf(LEAF.width, LEAF.height);
  c.fillStyle = 'rgba(6,20,4,.55)';
  c.beginPath();
  c.ellipse(110, 70, 88, 38, 0, 0, TAU);
  c.fill();
  bite(c, gone);
  const [canvas, ctx] = canvasOf(LEAF.width, LEAF.height);
  ctx.filter = 'blur(7px)';
  ctx.drawImage(shape, 0, 0);
  return canvas;
}

// Whole, then gnawed once and twice.
const LEAVES = BITES.map((_, gone) => TONES.map((tone) => leafSprite(tone, gone)));
const LEAF_SHADOWS = BITES.map((_, gone) => shadowSprite(gone));

// `fold` narrows the leaf, as when it is seen at an angle.
function leaf(ctx, x, y, angle, length, tone, fold = 1, gone = 0) {
  const size = length / 204;
  const place = (sprite, dx, dy) => {
    ctx.save();
    ctx.translate(x + dx, y + dy);
    ctx.rotate(angle);
    ctx.scale(size, size * fold);
    ctx.drawImage(sprite, -8, -70);
    ctx.restore();
  };
  place(LEAF_SHADOWS[gone], length * .06, length * .1);
  place(LEAVES[gone][clamp(Math.round(tone), 0, 4)], 0, 0);
}

// Whorl of leaves around a shoot, darker outside, small and bright in the middle.
function whorl(ctx, x, y, size, tone, random, lean = 0, leanAngle = 0) {
  const turn = random() * TAU;
  for (const [count, length, brighter] of [[6, 1, 0], [4, .62, 1]]) {
    for (let i = 0; i < count; i++) {
      const a = turn + (i + brighter * .5) / count * TAU + (random() - .5) * .35;
      const stretch = 1 + lean * Math.cos(a - leanAngle);
      leaf(ctx, x, y, a, size * length * stretch * (.85 + random() * .3), tone + brighter + (random() - .5) * 1.1,
        .68 + random() * .4);
    }
  }
}

// ---------------------------------------------------------------- bush, from above

function bushSprite({ radius, seed }) {
  const random = rng(seed);
  const scale = 1.2;
  const half = radius * 1.4;
  const [canvas, ctx] = canvasOf(half * 2 * scale, half * 2 * scale);
  ctx.scale(scale, scale);
  ctx.translate(half, half);

  const ground = ctx.createRadialGradient(18, 28, radius * .4, 18, 28, radius * 1.12);
  ground.addColorStop(0, 'rgba(14,30,8,.85)');
  ground.addColorStop(.75, 'rgba(20,38,10,.5)');
  ground.addColorStop(1, 'rgba(24,40,12,0)');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.arc(18, 28, radius * 1.12, 0, TAU);
  ctx.fill();

  // Shoots from the bottom ring to the top of the dome.
  const shoots = Array.from({ length: 140 }, (_, i) => {
    const d = Math.sqrt((i + .5) / 140);
    const a = i * 2.39996 + random() * .5;
    return { a, d: d * (.86 + random() * .16) };
  }).sort((p, q) => q.d - p.d);
  for (const { a, d } of shoots) {
    // Upper-left of the dome faces the sun.
    const sun = -Math.cos(a - Math.PI / 4) * d;
    whorl(ctx, Math.cos(a) * d * radius * .92, Math.sin(a) * d * radius * .92,
      radius * (.19 + random() * .06), 2.5 - d * 1.5 + sun * .9 + (random() - .5) * .7, random, d * .4, a);
  }
  return { canvas, half };
}

// ---------------------------------------------------------------- rosettes

const LYING = 3;   // a leaf of more pieces than that is a large one, lying at the foot of a rosette

/** Half width of a large leaf along it, for a length of 1. A daisy has spoons, a dandelion lion's teeth pointing back. */
function halfWidth(kind, u) {
  if (kind === 'daisy') return u < .3 ? .03 : .03 + .115 * Math.sin(Math.min(1, (u - .3) / .45) * Math.PI / 2) * Math.sqrt(Math.max(0, 1 - Math.max(0, (u - .72) / .28) ** 2)) * (1 + .05 * Math.sin(u * 60));
  const lobe = u * 7 % 1;
  const wide = .03 + .13 * Math.sin(Math.min(1, u * 1.15) * Math.PI / 2);
  return u > .86 ? .15 * (1 - u) / .14 + .003 : wide * (1 - .74 * lobe ** .7) * Math.min(1, u * 6 + .15);
}

function traceBlade(ctx, kind, length) {
  const steps = 120;
  ctx.moveTo(0, 0);
  for (let i = 0; i <= steps; i++) ctx.lineTo(i / steps * length, -halfWidth(kind, i / steps) * length);
  for (let i = steps; i >= 0; i--) ctx.lineTo(i / steps * length, halfWidth(kind, i / steps) * length);
  ctx.closePath();
}

const GREENS = { daisy: ['#9ccb6c', '#5f9742', '#2f5a28', '#d9efb4'], dandelion: ['#8fc45a', '#4f8a38', '#26501f', '#f0d9c8'] };
const share = ({ pieces, whole }) => (pieces === whole ? 1 : .2 + .75 * pieces / whole);   // what is left of its length

/** Large leaf seen flat, pointing right from the middle of the left side. */
function bladeSprite(kind, length, random, left = 1) {
  const half = length * .18;
  const [canvas, ctx] = canvasOf(length, half * 2);
  const [light, base, dark, rib] = GREENS[kind];
  ctx.translate(0, half);
  ctx.beginPath();
  traceBlade(ctx, kind, length);
  const shade = ctx.createLinearGradient(0, -half * .8, 0, half * .8);
  shade.addColorStop(0, light);
  shade.addColorStop(.48, base);
  shade.addColorStop(.52, dark);
  shade.addColorStop(1, base);
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const foot = ctx.createLinearGradient(0, 0, length, 0);
  foot.addColorStop(0, 'rgba(12,30,8,.6)');
  foot.addColorStop(.35, 'rgba(12,30,8,0)');
  ctx.fillStyle = foot;
  ctx.fillRect(0, -half, length, half * 2);
  ctx.lineWidth = length * .003;
  for (let i = 0; i < 16; i++) {
    const x = length * (.12 + i * .053);
    for (const side of [-1, 1]) {
      ctx.strokeStyle = 'rgba(232,250,206,.28)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + length * .02, side * half * .4, x + length * (.05 + random() * .02), side * half * .9);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = rib;
  ctx.lineCap = 'round';
  ctx.lineWidth = length * .009;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(length * .93, 0);
  ctx.stroke();
  if (left < 1) {
    // Cut in clean arcs, like the small ones.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillRect(length * left, -half, length, half * 2);
    for (const [dx, dy, r] of [[.03, -.1, .06], [.03, 0, .055], [.02, .1, .07]]) {
      ctx.beginPath();
      ctx.arc(length * (left + dx), length * dy, length * r, 0, TAU);
      ctx.fill();
    }
  }
  return canvas;
}

/** The flower, or the clock of an old dandelion. `flat` squeezes it, when it is seen from the side. */
function flower(ctx, kind, x, y, r, random, flat = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, flat);
  if (kind === 'daisy') {
    for (const [count, long, tones] of [[22, 1, ['#ffffff', '#ece6ea', '#b9a9bb']], [20, .9, ['#ffffff', '#fbf6f4', '#d9c9d2']]]) {
      const turn = random() * TAU;
      for (let i = 0; i < count; i++) {
        const a = turn + i / count * TAU;
        const d = r * (.58 + random() * .05) * long;
        ball(ctx, Math.cos(a) * d, Math.sin(a) * d, r * .42 * long, r * .1, tones, { turn: a });
      }
    }
    ball(ctx, 0, 0, r * .31, r * .3, ['#ffe678', '#eeb422', '#96610e']);
    for (let i = 0; i < 150; i++) {
      const [a, d] = [i * 2.39996, Math.sqrt(i / 150) * r * .28];
      ball(ctx, Math.cos(a) * d, Math.sin(a) * d, r * .022, r * .022, ['#fff3ae', '#f0bd36', '#a8720f']);
    }
  } else if (random() > .35) {
    for (const [count, far, long] of [[34, .62, .4], [30, .46, .36], [26, .3, .3], [20, .15, .24], [10, .04, .16]]) {
      const turn = random() * TAU;
      for (let i = 0; i < count; i++) {
        const a = turn + (i + random() * .4) / count * TAU;
        ball(ctx, Math.cos(a) * r * far, Math.sin(a) * r * far, r * long, r * .055, ['#fff27a', '#f8c81c', '#b97a08'], { turn: a });
      }
    }
  } else {
    const glow = ctx.createRadialGradient(0, 0, r * .1, 0, 0, r);
    glow.addColorStop(0, 'rgba(255,255,255,.75)');
    glow.addColorStop(.8, 'rgba(250,250,246,.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = Math.max(.6, r * .006);
    for (let i = 0; i < 110; i++) {
      const [a, d] = [i * 2.39996, Math.sqrt((i + 1) / 110) * r * .74];
      const [sx, sy] = [Math.cos(a) * d, Math.sin(a) * d];
      ctx.beginPath();
      ctx.moveTo(sx * .25, sy * .25);
      ctx.lineTo(sx, sy);
      for (let j = 0; j < 9; j++) {
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a + j * TAU / 9) * r * .17, sy + Math.sin(a + j * TAU / 9) * r * .17);
      }
      ctx.stroke();
    }
    ball(ctx, 0, 0, r * .17, r * .17, ['#c9a878', '#8b6a42', '#4a3520']);
  }
  ctx.restore();
}

/** Two round leaves on a thread of a stem. */
function seedling(ctx, random) {
  ctx.rotate(random() * TAU);
  ctx.shadowColor = 'rgba(18,34,8,.5)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = ctx.shadowOffsetY = 6;
  for (const side of [-1, 1]) {
    ball(ctx, side * 46, 0, 40, 23, ['#c9e88f', '#84b552', '#47732f'], { light: -2.2 });
    ctx.strokeStyle = 'rgba(232,250,206,.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 8, 0);
    ctx.lineTo(side * 70, 0);
    ctx.stroke();
  }
  ball(ctx, 0, 0, 9, 9, ['#e2f2b4', '#9cc46a', '#58803a']);
}

/** From above: the leaves flat on the ground, the flower over them. `stage`: 0 for the seed leaves, 1 small, 2 large, 3 in flower. */
function rosetteSprite({ radius, seed, kind, leaves, stage = 3 }) {
  const random = rng(seed);
  const scale = 1.2;
  const half = radius * 1.4;
  const [canvas, ctx] = canvasOf(half * 2 * scale, half * 2 * scale);
  ctx.scale(scale, scale);
  ctx.translate(half, half);
  if (!stage) {
    seedling(ctx, random);
    return { canvas, half };
  }
  const turn = random() * TAU;
  for (let i = 0; i < leaves; i++) {
    const length = radius * (1.1 + random() * .2) * [0, .35, .75, 1][stage];
    const blade = bladeSprite(kind, length * scale, random);
    ctx.save();
    ctx.rotate(turn + (i + (random() - .5) * .3) / leaves * TAU);
    ctx.scale(1, 1.5);
    ctx.shadowColor = 'rgba(18,34,8,.6)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 9;
    ctx.shadowOffsetY = 13;
    ctx.drawImage(blade, 0, -blade.height / 2 / scale, blade.width / scale, blade.height / scale);
    ctx.restore();
  }
  if (stage < 3) {   // its bud
    ball(ctx, 0, 0, radius * .07 * stage, radius * .065 * stage, ['#b9dc86', '#6d9c45', '#355f28']);
    return { canvas, half };
  }
  const [bloom, c] = canvasOf(radius * 1.4 * scale, radius * 1.4 * scale);
  c.scale(scale, scale);
  flower(c, kind, radius * .7, radius * .7, radius * .48, random);
  ctx.shadowColor = 'rgba(18,30,8,.5)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetX = 22;
  ctx.shadowOffsetY = 32;
  ctx.drawImage(bloom, -radius * .7, -radius * .7, radius * 1.4, radius * 1.4);
  return { canvas, half };
}

const plantSprite = (plant) => (plant.kind === 'bush' ? bushSprite(plant) : rosetteSprite(plant));

// ---------------------------------------------------------------- inside a plant

const STEM = 15;   // half thickness of the stem of a rosette

/** Half thickness of a branch: thinner away from the stem. */
function branchHalf(x, stemX) {
  if (Math.abs(x - stemX) <= STEM) return STEM;
  return lerp(12, 4, clamp(Math.abs(x - stemX) / 1100, 0, 1));
}

/** Outline of a leaf, to point at it. */
function traceLeaf(ctx, { x, y, angle, length, fold, pieces, whole }, kind) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (whole > LYING) {
    ctx.scale(share({ pieces, whole }), fold * TILT);
    ctx.beginPath();
    traceBlade(ctx, kind, length);
    ctx.restore();
    return;
  }
  ctx.scale(length / 204, length / 204 * fold);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(37, -70, 150, -82, 204, 0);
  ctx.bezierCurveTo(150, 82, 37, 70, 0, 0);
  ctx.restore();
}

const TILT = .5;   // large leaves are seen almost from the side

/** Whether a point is on what is left of a leaf. */
function onLeaf({ x, y, angle, length, fold, pieces, whole }, [px, py], kind) {
  const [dx, dy] = [px - x, py - y];
  const along = (dx * Math.cos(angle) + dy * Math.sin(angle)) / length;
  const across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle)) / length / fold;
  if (whole > LYING) return pieces && along > .04 && along < share({ pieces, whole }) && across < Math.max(.03, halfWidth(kind, along) * TILT);
  // Half an oval, shorter once gnawed.
  return along > .05 && along < [0, .45, .7, 1][pieces] && across < .52 * Math.sqrt(along * (1 - along));
}

/** Inside of a rosette: a bare stem under its flower, and the large leaves at its foot. */
function rosetteScene(layout) {
  const { kind, seed, stemX, stemTop, stemFoot, leaves } = layout.plant;
  const { width, height } = layout;
  const backdrop = meadowSprite(width, height, rng(seed));
  const blades = new Map();
  const blade = (leaf) => {
    if (blades.get(leaf.id)?.pieces !== leaf.pieces) blades.set(leaf.id, { pieces: leaf.pieces, canvas: bladeSprite(kind, leaf.length, rng(leaf.id), share(leaf)) });
    return blades.get(leaf.id).canvas;
  };
  const [head, c] = canvasOf(1000, 620);
  flower(c, kind, 500, 310, 400, rng(seed), .62);
  return (ctx) => {
    ctx.drawImage(backdrop, 0, 0, width, height);
    drawSoil(ctx, layout, rng(seed + 1));
    const bark = ctx.createLinearGradient(stemX - STEM, 0, stemX + STEM, 0);
    for (const [k, color] of kind === 'daisy' ? [[0, '#4f7a38'], [.3, '#b4d58a'], [.6, '#7fae58'], [1, '#345a26']] : [[0, '#7a6a48'], [.3, '#d3d9a0'], [.6, '#a3b070'], [1, '#5c5a34']]) bark.addColorStop(k, color);
    ctx.fillStyle = bark;
    ctx.fillRect(stemX - STEM, stemTop - 200, STEM * 2, stemFoot + 240 - stemTop);
    ctx.strokeStyle = 'rgba(240,250,220,.5)';   // down
    ctx.lineWidth = 1;
    const random = rng(seed + 2);
    for (let y = stemTop; y < stemFoot; y += 13) {
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(stemX + side * STEM, y + random() * 12);
        ctx.lineTo(stemX + side * (STEM + 5 + random() * 5), y - 3 + random() * 12);
        ctx.stroke();
      }
    }
    // Sepals under the flower.
    for (const k of [-1, -.5, 0, .5, 1]) leaf(ctx, stemX, stemTop - 30, -Math.PI / 2 + k * 1.1, 130, 2, .5);
    ctx.drawImage(head, stemX - 500, stemTop - 310 - 250);
    for (const l of [...leaves].sort((p, q) => Math.sin(p.angle) - Math.sin(q.angle))) {
      if (!l.pieces) continue;
      const sprite = blade(l);
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      if (Math.cos(l.angle) < 0) ctx.scale(1, -1);   // lit from above on both sides
      ctx.scale(1, l.fold * TILT);
      ctx.shadowColor = 'rgba(14,26,8,.5)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 26;
      ctx.drawImage(sprite, 0, -sprite.height / 2);
      ctx.restore();
    }
  };
}

// Tall grass out of focus, in the light.
function meadowSprite(width, height, random) {
  const scale = .5;
  const [canvas, ctx] = canvasOf(width * scale, height * scale);
  ctx.scale(scale, scale);
  const sky = ctx.createLinearGradient(0, 0, width * .2, height);
  sky.addColorStop(0, '#e9f2c8');
  sky.addColorStop(.45, '#b4d08a');
  sky.addColorStop(1, '#46703a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  for (const [count, blur, tall, alpha] of [[90, 14, .95, .45], [70, 6, .7, .5]]) {
    const [layer, c] = canvasOf(width * scale, height * scale);
    c.scale(scale, scale);
    for (let i = 0; i < count; i++) {
      const x = random() * width;
      const top = height * (1 - tall * (.45 + random() * .55));
      const lean = (random() - .5) * 700;
      const w = 16 + random() * 34;
      c.fillStyle = `hsl(${80 + random() * 26},${34 + random() * 18}%,${34 + random() * 26}%)`;
      c.beginPath();
      c.moveTo(x - w, height);
      c.quadraticCurveTo(x + lean * .2, (height + top) / 2, x + lean, top);
      c.quadraticCurveTo(x + lean * .2 + w, (height + top) / 2, x + w, height);
      c.fill();
    }
    ctx.filter = `blur(${blur}px)`;
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, 0, 0, width, height);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  }
  return canvas;
}

function drawSoil(ctx, { width, height, plant: { stemX, stemFoot } }, random) {
  const soil = ctx.createLinearGradient(0, stemFoot, 0, height);
  soil.addColorStop(0, '#6d5136');
  soil.addColorStop(1, '#2d1f14');
  ctx.fillStyle = soil;
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, stemFoot + 60);
  ctx.quadraticCurveTo(stemX * .6, stemFoot + 45, stemX, stemFoot + 8);
  ctx.quadraticCurveTo(stemX * 1.4, stemFoot + 45, width, stemFoot + 60);
  ctx.lineTo(width, height);
  ctx.fill();
  for (let i = 0; i < 110; i++) {
    const [x, y, r] = [random() * width, stemFoot + 48 + random() * 130, 3 + random() * 9];
    ctx.fillStyle = random() > .5 ? 'rgba(190,160,120,.35)' : 'rgba(20,12,6,.35)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r, 0, 0, TAU);
    ctx.fill();
  }
}

function plantScene(layout) {
  if (layout.plant.kind !== 'bush') return rosetteScene(layout);
  const { seed, stemX, stemTop, stemFoot, branches, leaves } = layout.plant;
  const { width, height } = layout;
  const random = rng(seed);
  const backdrop = backdropSprite(width, height, random);

  const crown = [];
  for (let i = 0; i < 26; i++) {
    crown.push({ x: stemX + (random() - .5) * 60, y: stemTop + 40 - i * 3, angle: -Math.PI / 2 + (random() - .5) * 3.4, length: 130 + random() * 90, tone: 1 + i / 9 + random() * .6, fold: .7 + random() * .4 });
  }

  const drawLeaves = (ctx, view, list) => {
    for (const l of list) {
      if (l.pieces !== 0 && l.x + 190 > view.x0 && l.x - 190 < view.x1 && l.y + 190 > view.y0 && l.y - 190 < view.y1) leaf(ctx, l.x, l.y, l.angle, l.length, l.tone, l.fold, l.pieces ? BITES.length - l.pieces : 0);
    }
  };

  return (ctx, view) => {
    ctx.drawImage(backdrop, 0, 0, width, height);
    drawLeaves(ctx, view, leaves);
    for (const line of branches) drawBranch(ctx, line, stemX);

    drawSoil(ctx, layout, rng(seed + 1));

    // Stem, round and slightly fluted, widening into roots.
    const bark = ctx.createLinearGradient(stemX - 24, 0, stemX + 24, 0);
    bark.addColorStop(0, '#4d6b33');
    bark.addColorStop(.3, '#a4c277');
    bark.addColorStop(.55, '#77994f');
    bark.addColorStop(1, '#2b4420');
    ctx.fillStyle = bark;
    ctx.beginPath();
    ctx.moveTo(stemX - 9, stemTop);
    ctx.lineTo(stemX - 21, stemFoot - 170);
    ctx.quadraticCurveTo(stemX - 24, stemFoot - 10, stemX - 105, stemFoot + 62);
    ctx.quadraticCurveTo(stemX, stemFoot + 34, stemX + 105, stemFoot + 62);
    ctx.quadraticCurveTo(stemX + 24, stemFoot - 10, stemX + 21, stemFoot - 170);
    ctx.lineTo(stemX + 9, stemTop);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,52,18,.35)';
    ctx.lineWidth = 1.4;
    for (const k of [-.5, 0, .5]) {
      ctx.beginPath();
      ctx.moveTo(stemX + k * 14, stemTop);
      ctx.lineTo(stemX + k * 36, stemFoot - 40);
      ctx.stroke();
    }

    drawLeaves(ctx, view, crown);
  };
}

function drawBranch(ctx, line, stemX) {
  const edge = (side, inset = 0) => line.map(([x, y], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)];
    const [bx, by] = line[Math.min(line.length - 1, i + 1)];
    const n = Math.hypot(bx - ax, by - ay);
    const flip = bx > ax ? 1 : -1;
    const h = branchHalf(x, stemX) - inset;
    return [x + (by - ay) / n * h * side * flip, y - (bx - ax) / n * h * side * flip];
  });
  const top = edge(1);
  ctx.fillStyle = '#35542a';
  ctx.beginPath();
  polyline(ctx, [...top, ...edge(-1).reverse()]);
  ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Lit from above: three bands round the wood.
  for (const [inset, color, width] of [[7, '#5d8443', 7], [4, '#86ad5e', 4.5], [1.4, '#c4dd97', 1.8]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    polyline(ctx, edge(1, inset));
    ctx.stroke();
  }
}

// Blurred depths of the bush, light pouring from the top left.
function backdropSprite(width, height, random) {
  const scale = .5;
  const [canvas, ctx] = canvasOf(width * scale, height * scale);
  ctx.scale(scale, scale);
  const depth = ctx.createLinearGradient(0, 0, width * .3, height);
  depth.addColorStop(0, '#8fb96a');
  depth.addColorStop(.35, '#4d7d42');
  depth.addColorStop(1, '#152c18');
  ctx.fillStyle = depth;
  ctx.fillRect(0, 0, width, height);
  for (const [count, blur, alpha, size] of [[170, 7, .7, 330], [240, 2.5, .6, 230]]) {
    // Blur each depth in one go: filtering leaf by leaf takes seconds.
    const [layer, c] = canvasOf(width * scale, height * scale);
    c.scale(scale, scale);
    for (let i = 0; i < count; i++) {
      const y = random() * height;
      leaf(c, random() * width, y, random() * TAU, size * (.6 + random() * .7), 2.4 - y / height * 2.6 + random() * .9, .6 + random() * .5);
    }
    ctx.filter = `blur(${blur}px)`;
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, 0, 0, width, height);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  }
  const veil = ctx.createRadialGradient(width * .2, 0, 100, width * .2, 0, height);
  veil.addColorStop(0, 'rgba(255,255,205,.4)');
  veil.addColorStop(.4, 'rgba(190,225,150,.1)');
  veil.addColorStop(1, 'rgba(8,24,14,.5)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

return { leaf, bushSprite, LYING, rosetteSprite, plantSprite, branchHalf, traceLeaf, onLeaf, plantScene };
})();
Game.anthill = (() => {
const { TAU, ball, canvasOf, limb, polyline, rng, smooth, softShadow } = Game.util;
const { drawHusk, drawItem } = Game.seeds;
const { drawRemains } = Game.insects;

const SCALE = 1.6;
const SOFT = 5;    // blur of the thresholds
const DEEP = 48;   // how far the floor of a room goes into a gallery, about as far as the earth goes into the room
const WALL = 30;   // height of the carved wall visible at the back of a room

// Floor tint of each room, blended into the galleries.
const FLOORS = {
  entrance: '208,172,118', royal_chamber: '226,206,210', nursery: '242,186,176', granary: '158,122,84',
  honeypot_hall: '150,98,52', fungus_garden: '110,130,130', mill: '218,180,118', spider_lair: '204,196,178',
  spider_entrance: '204,196,178', stairs_up: '208,172,118', stairs_down: '96,68,46', hatchery: '236,176,104', princely_chamber: '238,212,132', crossing: '141,103,69', mealybug_room: '150,118,84',
};

/** Area of a room, in medium ones. */
const area = (room) => room.rx * room.ry / (320 * 220);

const spot = (random, room, reach) => {
  const a = random() * TAU;
  const d = Math.sqrt(random()) * reach;
  return [room.x + Math.cos(a) * room.rx * d, room.y + Math.sin(a) * room.ry * d];
};

/** Where a gallery enters a room, as { x, y, turn }: the last two of its points, on either side of the wall. */
function mouths(line, room) {
  const radius = ([px, py]) => Math.hypot((px - room.x) / room.rx, (py - room.y) / room.ry);
  const inside = (p) => {
    const a = Math.atan2((p[1] - room.y) / room.ry, (p[0] - room.x) / room.rx);
    return radius(p) < radius(room.outline[Math.round((a / TAU + 1) * room.outline.length) % room.outline.length]);
  };
  const found = [];
  let last = line[0];
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 4);
    for (let j = 1; j <= steps; j++) {
      const next = [ax + (bx - ax) * j / steps, ay + (by - ay) * j / steps];
      if (inside(next) !== inside(last)) found.push({ x: next[0], y: next[1], turn: Math.atan2(by - ay, bx - ax) + (inside(next) ? 0 : Math.PI) });
      last = next;
    }
  }
  return found;
}

/** Bare earth: the galleries, whose floor bites into that of the rooms with long uneven teeth. */
function traceTeeth(ctx, rooms, tunnels, random) {
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 90;
  for (const line of tunnels) {
    ctx.beginPath();
    polyline(ctx, line);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (const room of rooms) {
    ctx.beginPath();
    smooth(ctx, room.outline);
    ctx.fill();
  }
  const thresholds = rooms.filter((r) => !r.passage).flatMap((room) => tunnels.flatMap((line) => mouths(line, room)).map((mouth) => ({ ...mouth, deep: room.sideView ? 0 : DEEP })));
  const at = ({ x, y, turn, deep }, trace) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.translate(-deep, 0);
    trace();
    ctx.restore();
  };
  for (const threshold of thresholds) at(threshold, () => ctx.fillRect(0, -60, threshold.deep + 20, 120));
  ctx.globalCompositeOperation = 'source-over';
  for (const threshold of thresholds) {
    at(threshold, () => {
      ctx.beginPath();
      ctx.moveTo(-40, -38);
      for (let i = 0; i < 5; i++) {
        const middle = 1 - Math.abs(i - 2) / 2;
        ctx.lineTo(-6 + random() * 14, -38 + i * 15.2);
        ctx.lineTo(62 + middle * 40 + random() * 34, -30.4 + i * 15.2 + (random() - .5) * 8);
      }
      ctx.lineTo(0, 38);
      ctx.lineTo(-40, 38);
      ctx.fill();
    });
  }
  // What stands in a room is never cut.
  ctx.globalCompositeOperation = 'destination-out';
  for (const p of rooms.flatMap((room) => room.props)) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx * 1.15, p.ry * 1.2, 0, 0, TAU);
    ctx.fill();
  }
}

// The floor of a room goes on into its galleries: its own picture, mirrored at the threshold. `paste` draws a layer in place.
function spill(ctx, decor, floor, rooms, tunnels, paste) {
  const probe = canvasOf(1, 1)[1];
  for (const room of rooms.filter((r) => !r.passage && !r.sideView)) {
    const [wall, foot] = [0, WALL].map((dy) => {
      const path = new Path2D();
      smooth(path, room.outline.map(([px, py]) => [px, py + dy]));
      return path;
    });
    for (const { x, y, turn } of tunnels.flatMap((line) => mouths(line, room))) {
      // Where the floor really starts: below the back wall.
      let [ex, ey] = [x, y];
      const on = (path) => probe.isPointInPath(path, ex, ey);
      for (let i = 0; i < 150 && !(on(wall) && on(foot)); i++) [ex, ey] = [ex + Math.cos(turn), ey + Math.sin(turn)];
      const low = on(foot) && probe.isPointInPath(foot, ex - Math.cos(turn) * 3, ey - Math.sin(turn) * 3) ? 0 : WALL;
      const [gx, gy] = [(ex - room.x) / room.rx ** 2, (ey - room.y - low) / room.ry ** 2];
      const [nx, ny] = [gx / Math.hypot(gx, gy), gy / Math.hypot(gx, gy)];
      const edge = ex * nx + ey * ny - 12;   // well within, for the curve of the wall
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.beginPath();
      ctx.rect(-DEEP * 2, -160, DEEP * 2 + 200, 320);
      ctx.rotate(-turn);
      ctx.translate(-x, -y);
      ctx.clip();
      ctx.transform(1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, 2 * edge * nx, 2 * edge * ny);
      paste(ctx, decor);
      // Its heaps stay where they are.
      ctx.globalCompositeOperation = 'destination-out';
      for (const heap of room.props) {
        ctx.beginPath();
        ctx.ellipse(heap.x, heap.y, heap.rx * 1.2, heap.ry * 1.3, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.clip(wall);
    ctx.fill(foot);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'destination-in';
  paste(ctx, floor);
}

/** A nest as { canvas, front, heaps, x, y, width, height }: rooms and galleries that were seen at least once. `front` is the earth that hides what goes behind the front walls,
    `heaps` what stands against the walls, each hiding what is behind its `foot`. */
function carve(rooms, tunnels, portals) {
  const spots = [...rooms.flatMap((r) => [[r.x - r.rx, r.y - r.ry], [r.x + r.rx, r.y + r.ry]]), ...tunnels.flat()];
  const x = Math.min(...spots.map((p) => p[0])) - 90;
  const y = Math.min(...spots.map((p) => p[1])) - 90;
  const width = Math.max(...spots.map((p) => p[0])) + 90 - x;
  const height = Math.max(...spots.map((p) => p[1])) + 90 - y;
  const random = rng(4242);
  const layer = () => {
    const [canvas, ctx] = canvasOf(width * SCALE, height * SCALE);
    ctx.scale(SCALE, SCALE);
    ctx.translate(-x, -y);
    return [canvas, ctx];
  };
  const paste = (ctx, canvas, dy = 0) => ctx.drawImage(canvas, x, y + dy, width, height);

  // Rooms and galleries form a single hollow: no partition between them.
  const [hollow, h] = layer();
  h.lineCap = h.lineJoin = 'round';
  h.fillStyle = h.strokeStyle = '#000';
  h.lineWidth = 74;
  for (const line of tunnels) {
    h.beginPath();
    polyline(h, line);
    h.stroke();
  }
  for (const room of rooms) {
    h.beginPath();
    smooth(h, room.outline);
    h.fill();
  }

  const [teeth, bite] = layer();
  traceTeeth(bite, rooms, tunnels, rng(77));
  const spare = (c) => {
    c.globalCompositeOperation = 'destination-out';
    c.filter = `blur(${SOFT * SCALE}px)`;   // one floor fades into the other
    paste(c, teeth);
    c.filter = 'none';
    c.globalCompositeOperation = 'source-over';
  };

  // Floor = hollow, minus what the back walls hide.
  const [floor, f] = layer();
  const [tints, t] = layer();
  tint(t, rooms);
  spare(t);
  f.fillStyle = '#8d6745';
  f.fillRect(x, y, width, height);
  paste(f, tints);
  paintFloor(f, x, y, width, height, random);
  f.globalCompositeOperation = 'destination-in';
  for (let dy = 0; dy <= WALL; dy += 2) paste(f, hollow, dy);   // the wall hides it over its whole height
  f.globalCompositeOperation = 'source-over';

  const [canvas, ctx] = layer();
  // Packed earth around the hollow, fading into the ground.
  ctx.filter = `blur(${14 * SCALE}px)`;
  ctx.globalAlpha = .8;
  paste(ctx, tinted(hollow, '#7a5638'));
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  // Back wall with its strata.
  const [wall, w] = layer();
  paste(w, hollow);
  w.globalCompositeOperation = 'source-in';
  w.fillStyle = '#4e3523';
  w.fillRect(x, y, width, height);
  w.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < width * height / 700; i++) {
    w.fillStyle = random() > .5 ? 'rgba(214,166,112,.2)' : 'rgba(14,7,3,.3)';
    w.fillRect(x + random() * width, y + random() * height, 3 + random() * 9, 1 + random() * 2.5);
  }
  paste(ctx, wall);
  // Shadow the wall throws on the floor.
  const [shade, s] = layer();
  paste(s, floor);
  s.globalCompositeOperation = 'source-atop';
  s.filter = `blur(${11 * SCALE}px)`;
  const outside = inverted(floor);
  for (const dy of [0, 7, 14]) {
    s.globalAlpha = .55;
    paste(s, outside, dy);
  }
  paste(ctx, shade);
  // Lit lip along the front edge.
  const [lip, l] = layer();
  paste(l, tinted(hollow, 'rgba(244,204,150,.75)'));
  l.globalCompositeOperation = 'destination-out';
  paste(l, hollow, -2.5);
  paste(ctx, lip);

  const [decor, c] = layer();
  for (const room of rooms) {
    c.save();
    c.beginPath();
    smooth(c, room.outline);
    c.clip();
    if (!room.sideView) {
      // Props lie on the floor, never on the back wall.
      c.beginPath();
      smooth(c, room.outline.map(([px, py]) => [px, py + WALL]));
      c.clip();
    }
    DECOR[room.type](c, room, rng(room.seed * 77), { portals, tunnels });
    c.restore();
  }
  const [beyond, b] = layer();
  spill(b, decor, floor, rooms, tunnels, paste);
  // In the shadow of the walls, like the rest of the gallery.
  b.globalCompositeOperation = 'source-atop';
  b.filter = `blur(${9 * SCALE}px)`;
  b.globalAlpha = .6;
  for (const dy of [0, 10]) paste(b, outside, dy);
  paste(c, beyond);
  spare(c);
  paste(ctx, decor);
  const heaps = [];
  for (const room of rooms) {
    if (!HEAPS[room.type]) continue;
    ctx.save();
    ctx.beginPath();
    smooth(ctx, room.outline);
    ctx.clip();
    const scatter = rng(room.seed * 77);
    for (const prop of [...room.props].sort((p, q) => p.y - q.y)) {
      const heap = mound(prop, HEAPS[room.type][prop.kind], scatter);
      softShadow(ctx, prop.x + 3, prop.y + 7, prop.rx * 1.25, prop.ry * 1.35, .6);
      ctx.drawImage(heap.canvas, heap.x, heap.y, heap.width, heap.height);
      heaps.push(heap);
    }
    ctx.restore();
  }

  // Dimness: deeper is darker, the middle of each room stays clearer.
  const [dim, d] = layer();
  const depth = d.createLinearGradient(0, y, 0, y + height);
  depth.addColorStop(0, 'rgba(20,10,14,.3)');
  depth.addColorStop(1, 'rgba(20,10,14,.52)');
  d.fillStyle = depth;
  d.fillRect(x, y, width, height);
  d.globalCompositeOperation = 'destination-out';
  for (const room of rooms) {
    const lit = ['stairs_up', 'royal_chamber', 'princely_chamber', 'nursery', 'hatchery', 'spider_lair', 'mealybug_room'].includes(room.type) ? 1 : .7;
    d.save();
    d.translate(room.x, room.y);
    // The royal chamber and the brood rooms stay bright up to their walls.
    const reach = { royal_chamber: 1.9, princely_chamber: 1.7, nursery: 1.6, hatchery: 1.5 }[room.type] || 1.15;
    d.scale(room.rx * reach, room.ry * reach);
    const pool = d.createRadialGradient(0, 0, 0, 0, 0, 1);
    pool.addColorStop(0, `rgba(0,0,0,${lit})`);
    pool.addColorStop(.45, `rgba(0,0,0,${lit * .7})`);
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = pool;
    d.fillRect(-1, -1, 2, 2);
    d.restore();
  }
  ctx.globalCompositeOperation = 'source-atop';
  paste(ctx, dim);

  const [front, e] = canvasOf(width, height);
  e.translate(-x, -y);
  for (let dy = 0; dy <= 60; dy += 6) paste(e, hollow, dy);
  e.globalCompositeOperation = 'destination-out';
  paste(e, hollow, -2.5);   // the lip stays in sight
  return { canvas, front, heaps, x, y, width, height };
}

const FADED = 'grayscale(.8) brightness(.42)';

/** Where nobody is now. */
function faded(source) {
  const [canvas, ctx] = canvasOf(source.width, source.height);
  ctx.filter = FADED;
  ctx.drawImage(source, 0, 0);
  return canvas;
}

/** The same nest, dark except for the rooms and galleries in sight. */
function shroud(nest, rooms, tunnels, dark) {
  const [light, l] = canvasOf(nest.width * .25, nest.height * .25);
  l.scale(.25, .25);
  l.translate(-nest.x, -nest.y);
  l.filter = 'blur(6px)';
  l.lineCap = l.lineJoin = 'round';
  l.lineWidth = 118;
  for (const line of tunnels) {
    l.beginPath();
    polyline(l, line);
    l.stroke();
  }
  // A gallery runs to the middle of its rooms.
  l.globalCompositeOperation = 'destination-out';
  for (const room of dark) {
    l.beginPath();
    smooth(l, room.outline);
    l.fill();
  }
  l.globalCompositeOperation = 'source-over';
  l.lineWidth = 60;
  for (const room of rooms) {
    l.beginPath();
    smooth(l, room.outline);
    l.fill();
    l.stroke();
  }
  const [canvas, ctx] = canvasOf(nest.canvas.width, nest.canvas.height);
  ctx.drawImage(light, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.drawImage(nest.canvas, 0, 0);
  return { ...nest, canvas };
}

function tinted(source, color) {
  const [canvas, ctx] = canvasOf(source.width, source.height);
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

function inverted(source) {
  const [canvas, ctx] = canvasOf(source.width, source.height);
  ctx.fillStyle = '#120904';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(source, 0, 0);
  return canvas;
}

function tint(ctx, rooms) {
  for (const room of rooms) {
    ctx.save();
    ctx.translate(room.x, room.y);
    ctx.scale(room.rx * 1.25, room.ry * 1.25);
    const tint = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    tint.addColorStop(0, `rgba(${FLOORS[room.type]},1)`);
    tint.addColorStop(.55, `rgba(${FLOORS[room.type]},.75)`);
    tint.addColorStop(1, `rgba(${FLOORS[room.type]},0)`);
    ctx.fillStyle = tint;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}

function paintFloor(ctx, x, y, width, height, random) {
  // Trodden earth: broad stains, crumbs, then a few round grains.
  for (let i = 0; i < width * height / 9000; i++) {
    ctx.save();
    ctx.translate(x + random() * width, y + random() * height);
    ctx.scale(30 + random() * 70, 18 + random() * 38);
    const stain = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const tint = random() > .5 ? '255,226,176' : '40,20,8';
    stain.addColorStop(0, `rgba(${tint},.13)`);
    stain.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = stain;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  for (const color of ['rgba(255,230,186,.2)', 'rgba(36,18,6,.22)']) {
    ctx.fillStyle = color;
    for (let i = 0; i < width * height / 180; i++) {
      ctx.beginPath();
      ctx.arc(x + random() * width, y + random() * height, .4 + random() ** 2 * 1.5, 0, TAU);
      ctx.fill();
    }
  }
  for (let i = 0; i < width * height / 2600; i++) {
    const r = 1.6 + random() * 3.4;
    const px = x + random() * width;
    const py = y + random() * height;
    ctx.fillStyle = 'rgba(28,14,5,.32)';
    ctx.beginPath();
    ctx.ellipse(px + 1.2, py + 1.8, r * 1.2, r, 0, 0, TAU);
    ctx.fill();
    ball(ctx, px, py, r * 1.15, r * .9, ['#e5c49a', '#a57d55', '#573c25'], { turn: random() * 3 });
  }
}

// ---------------------------------------------------------------- decor

const DECOR = {
  // Daylight falls through the opening.
  stairs_up(ctx, room, random, { portals }) {
    const { x, y, radius } = portals.find((p) => p.x === room.x && p.y === room.y);
    const beam = ctx.createRadialGradient(x, y, 0, x, y, room.rx);
    beam.addColorStop(0, 'rgba(255,250,208,.95)');
    beam.addColorStop(.3, 'rgba(250,234,164,.55)');
    beam.addColorStop(1, 'rgba(240,215,140,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(x - room.rx, y - room.ry, room.rx * 2, room.ry * 2);
    ctx.strokeStyle = 'rgba(255,255,232,.75)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * .8, 0, 0, TAU);
    ctx.stroke();
  },

  // A hole in the floor, down to the dark.
  stairs_down(ctx, { x, y, rx, ry }) {
    const pit = ctx.createRadialGradient(x, y + ry * .2, rx * .1, x, y, rx * .8);
    pit.addColorStop(0, '#000');
    pit.addColorStop(.75, '#0b0604');
    pit.addColorStop(.9, 'rgba(24,13,7,.9)');
    pit.addColorStop(1, 'rgba(60,38,22,0)');
    ctx.fillStyle = pit;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * .8, ry * .7, 0, 0, TAU);
    ctx.fill();
    // Steps worn into the far edge.
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(196,146,98,${.6 - i * .18})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + i * 5, rx * (.74 - i * .13), ry * (.64 - i * .13), 0, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  },

  // Pearly, dreamlike light.
  royal_chamber(ctx, room, random) {
    const { x, y, rx, ry } = room;
    const glow = ctx.createRadialGradient(x, y, 10, x, y, rx);
    glow.addColorStop(0, 'rgba(255,251,240,.7)');
    glow.addColorStop(.5, 'rgba(255,238,240,.42)');
    glow.addColorStop(1, 'rgba(226,214,246,.3)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - rx * 1.1, y - ry * 1.1, rx * 2.2, ry * 2.2);
    // A little mist, then a few motes of light.
    for (let i = 0; i < 10; i++) {
      const [mx, my] = spot(random, room, .95);
      ctx.save();
      ctx.translate(mx, my);
      ctx.scale(50 + random() * 70, 16 + random() * 22);
      const wisp = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      wisp.addColorStop(0, 'rgba(255,252,255,.3)');
      wisp.addColorStop(1, 'rgba(255,252,255,0)');
      ctx.fillStyle = wisp;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    for (let i = 0; i < 45; i++) {
      const [mx, my] = spot(random, room, .9);
      const r = 2 + random() * 4;
      const mote = ctx.createRadialGradient(mx, my, 0, mx, my, r);
      mote.addColorStop(0, 'rgba(255,255,240,.95)');
      mote.addColorStop(1, 'rgba(255,244,200,0)');
      ctx.fillStyle = mote;
      ctx.fillRect(mx - r, my - r, r * 2, r * 2);
    }
  },

  // A court in golden light: petals strewn along the walls, and specks of pollen in the air.
  princely_chamber(ctx, room, random) {
    const { x, y, rx, ry } = room;
    const glow = (gx, gy, w, h, color, alpha) => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.scale(w, h);
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, `rgba(${color},${alpha})`);
      light.addColorStop(.55, `rgba(${color},${alpha * .5})`);
      light.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = light;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    glow(x, y, rx * 1.3, ry * 1.3, '255,236,160', .75);
    for (let i = 0; i < 90 * area(room); i++) {
      const a = random() * TAU;
      const d = .98 - random() ** 2 * .42;
      ctx.save();
      ctx.translate(x + Math.cos(a) * rx * d, y + Math.sin(a) * ry * d);
      ctx.rotate(random() * TAU);
      const [long, wide] = [15 + random() * 10, 10 + random() * 6];
      // Narrow at its base, broad and notched at its tip.
      const petal = new Path2D(`M${-long} 0C${-long * .3} ${-wide * .5} ${long * .2} ${-wide * 1.3} ${long * .85} ${-wide * .6}Q${long * 1.1} ${-wide * .2} ${long * .8} 0Q${long * 1.1} ${wide * .2} ${long * .85} ${wide * .6}C${long * .2} ${wide * 1.3} ${-long * .3} ${wide * .5} ${-long} 0Z`);
      ctx.translate(2, 3);
      ctx.fillStyle = 'rgba(120,78,24,.2)';
      ctx.fill(petal);
      ctx.translate(-2, -3);
      const light = ctx.createLinearGradient(-long, 0, long, 0);
      ['#d9a53a', '#f4d468', '#fff0ae'].forEach((color, k) => light.addColorStop(k / 2, color));
      ctx.fillStyle = light;
      ctx.fill(petal);
      ctx.strokeStyle = 'rgba(176,122,30,.35)';
      ctx.lineWidth = .8;
      ctx.stroke(petal);
      ctx.beginPath();
      for (const side of [-.35, 0, .35]) {
        ctx.moveTo(-long * .8, 0);
        ctx.quadraticCurveTo(0, wide * side, long * .6, wide * side);
      }
      ctx.stroke();
      ctx.restore();
    }
    glow(x, y - ry * .1, rx * .85, ry * .85, '255,248,206', .5);
    for (let i = 0; i < 55; i++) {
      const [mx, my] = spot(random, room, .92);
      const r = 2 + random() * 4.5;
      glow(mx, my, r, r, '255,246,176', .9);
    }
  },

  // A warm nest: padded with down, lined with fine dry fibres, bathed in amber light.
  hatchery(ctx, room, random) {
    const { x: cx, y: cy, rx, ry } = room;
    const puff = (x, y, w, h, color, alpha) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(w, h);
      const down = ctx.createRadialGradient(0, -.15, 0, 0, 0, 1);
      down.addColorStop(0, `rgba(${color},${alpha})`);
      down.addColorStop(.55, `rgba(${color},${alpha * .6})`);
      down.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = down;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    // The mattress hides the bare earth, with plump cushions toward the walls.
    puff(cx, cy, rx * 1.25, ry * 1.25, '247,196,122', 1);
    for (let i = 0; i < 260 * area(room); i++) {
      const [x, y] = spot(random, room, .98);
      const r = 20 + random() * 26;
      puff(x + 3, y + r * .4, r * 1.2, r * .8, '172,92,40', .2);
      puff(x, y, r * 1.2, r * .85, random() > .5 ? '255,226,170' : '252,204,146', .55);
    }
    fibres(ctx, room, random, 30, 58);
    // Tufts of down over the fibres, then the warmth itself.
    for (let i = 0; i < 90 * area(room); i++) {
      const a = random() * TAU;
      const d = .7 + random() * .25;
      puff(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, 14 + random() * 18, 9 + random() * 10, '255,226,172', .4);
    }
    puff(cx, cy, rx * 1.1, ry * 1.1, '255,168,70', .3);
    puff(cx, cy, rx * .7, ry * .7, '255,232,170', .4);
  },

  // A fairy cradle: stuffed with tufts of cotton, in a rosy light.
  nursery(ctx, room, random) {
    const { x: cx, y: cy, rx, ry } = room;
    const glow = (x, y, w, h, color, alpha) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(w, h);
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      light.addColorStop(0, `rgba(${color},${alpha})`);
      light.addColorStop(.6, `rgba(${color},${alpha * .6})`);
      light.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = light;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    glow(cx, cy, rx * 1.6, ry * 1.6, '250,208,208', 1);
    // Soft swells painted from the back, thicker toward the walls, all matted with fine curly fibres.
    ctx.lineCap = 'round';
    const tufts = [];
    for (let y = cy - ry; y < cy + ry; y += 21) for (let x = cx - rx; x < cx + rx; x += 32) tufts.push([x + random() * 26, y + random() * 17]);
    tufts.sort((p, q) => p[1] - q[1]).forEach(([x, y]) => {
      const size = (19 + random() * 12) * (.8 + Math.hypot((x - cx) / rx, (y - cy) / ry) * .4);
      glow(x + 2, y + size * .6, size * 1.25, size * .75, '206,112,134', .3);
      glow(x, y, size * 1.25, size * .9, random() > .5 ? '255,228,224' : '255,216,220', .9);
      glow(x - size * .2, y - size * .25, size * .7, size * .45, '255,250,244', .7);
    });
    for (const [x, y] of tufts) {
      for (let i = 0; i < 26; i++) {
        const a = random() * TAU;
        const d = Math.sqrt(random()) * 26;
        const [px, py] = [x + Math.cos(a) * d, y + Math.sin(a) * d * .7];
        const turn = a + 1.2 + random() * 1.4;
        const length = 8 + random() * 16;
        const bend = turn + (random() - .5) * 2.4;
        ctx.lineWidth = .5 + random() * .7;
        ctx.strokeStyle = random() > .14 ? `rgba(255,252,248,${.35 + random() * .45})` : 'rgba(214,138,152,.3)';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(px + Math.cos(turn) * length * .6, py + Math.sin(turn) * length * .5, px + Math.cos(bend) * length, py + Math.sin(bend) * length * .8);
        ctx.stroke();
      }
    }
    glow(cx, cy, rx * 1.1, ry * 1.1, '255,158,160', .16);
    glow(cx, cy - ry * .1, rx * .75, ry * .75, '255,222,184', .4);
    for (let i = 0; i < 40; i++) {
      const [x, y] = spot(random, room, .9);
      const r = 2 + random() * 4;
      glow(x, y, r, r, '255,250,226', 1);
    }
  },

  granary() {},

  honeypot_hall: hall,
  mealybug_room: hall,

  // Damp floor, faintly lit in blue by the fungus.
  fungus_garden(ctx, room) {
    const cold = ctx.createRadialGradient(room.x, room.y, room.ry * .5, room.x, room.y, room.rx);
    cold.addColorStop(0, 'rgba(128,192,220,.38)');
    cold.addColorStop(1, 'rgba(66,112,146,.15)');
    ctx.fillStyle = cold;
    ctx.fillRect(room.x - room.rx, room.y - room.ry, room.rx * 2, room.ry * 2);
  },

  // Ant bread in the middle, seeds at the front, husks all around.
  mill(ctx, room, random) {
    const { x, y } = room;
    const k = room.rx / 350;   // the heap of bread grows with the room
    const flour = ctx.createRadialGradient(x, y + 10 * k, 5, x, y + 10 * k, 165 * k);
    flour.addColorStop(0, 'rgba(255,240,204,.75)');
    flour.addColorStop(1, 'rgba(255,240,204,0)');
    ctx.fillStyle = flour;
    ctx.fillRect(x - 170 * k, y - 160 * k, 340 * k, 340 * k);

    const seeds = room.props.find((p) => p.kind === 'seeds');
    softShadow(ctx, seeds.x + 5, seeds.y + 6, seeds.rx * 1.25, seeds.ry * 1.35, .55);
    const kinds = ['daisy', 'grass', 'spruce', 'clover', 'birch'];
    Array.from({ length: 80 * area(room) }, () => {
      const a = random() * TAU;
      const d = random() ** .8;
      return [seeds.x + Math.cos(a) * d * (seeds.rx - 14), seeds.y + Math.sin(a) * d * (seeds.ry - 10), (1 - d) * 20];
    }).sort((p, q) => p[1] - q[1]).forEach(([sx, sy, up], i) => drawItem(ctx, kinds[i % 5], sx, sy - up, random() * TAU, .8));

    for (let i = 0; i < 90 * k; i++) {
      const a = Math.PI * (1.1 + random() * .8);
      const d = .5 + random() * .3;
      drawHusk(ctx, x + Math.cos(a) * room.rx * d, y + Math.sin(a) * room.ry * d + 14, random() * TAU, random() > .5);
    }
    for (let i = 0; i < 24; i++) drawHusk(ctx, x + (random() * 190 - 40) * k, y + (105 + random() * 50) * k, random() * TAU, random() > .5);

    softShadow(ctx, x + 10, y + 34 * k, 150 * k, 92 * k, .65);
    // A heap: a ring of pieces, then those resting on top of it.
    for (const [dx, dy, size] of [
      [-8, -46, 38], [-56, -28, 38], [50, -32, 40], [-78, 8, 34], [80, 6, 36], [-40, 34, 38], [44, 36, 38],
      [-26, -24, 36], [30, -20, 36], [2, -30, 40],
    ]) crumb(ctx, x + dx * k, y + dy * k, size * k, random);
    for (let i = 0; i < 70; i++) {
      const a = random() * TAU;
      const d = 95 + random() * 55;
      const size = 1.2 + random() * 3;
      ball(ctx, x + Math.cos(a) * d * k, y + (6 + Math.sin(a) * d * .66) * k, size * 1.2, size, ['#ffeebf', '#eebf72', '#a4642a'], { turn: random() * 3 });
    }
    const warmth = ctx.createRadialGradient(x, y, 10, x, y, 190 * k);
    warmth.addColorStop(0, 'rgba(255,190,90,.24)');
    warmth.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = warmth;
    ctx.fillRect(x - 190 * k, y - 190 * k, 380 * k, 380 * k);
  },

  // Pale limestone, webs in the corners, wrapped prey.
  spider_lair(ctx, room, random) {
    for (let i = 0; i < 150 * area(room); i++) {
      const [x, y] = spot(random, room, .97);
      const r = 5 + random() ** 3 * 34;
      const pit = ctx.createRadialGradient(x, y + r * .2, r * .1, x, y, r);
      pit.addColorStop(0, `rgba(${random() > .7 ? '116,62,32' : '58,46,36'},.6)`);
      pit.addColorStop(.7, 'rgba(120,96,70,.2)');
      pit.addColorStop(1, 'rgba(255,252,240,0)');
      ctx.fillStyle = pit;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.2, r * .85, random() * 3, 0, TAU);
      ctx.fill();
    }
    for (const [dx, dy, r] of [[-.72, -.42, 170], [.74, -.38, 160], [-.68, .52, 150], [.66, .56, 165]]) web(ctx, room.x + dx * room.rx, room.y + dy * room.ry, r * room.rx / 400, random);
    for (const [dx, dy, turn, size] of [[-.62, -.2, .5, 1], [-.5, .5, -.3, .8], [.6, .38, .9, 1.1], [.68, -.12, -.6, .75]]) cocoonedPrey(ctx, room.x + dx * room.rx, room.y + dy * room.ry, turn, size);
  },
};

// Bedding, thicker toward the walls.
function fibres(ctx, room, random, hue, light) {
  ctx.lineCap = 'round';
  for (let i = 0; i < 1500 * area(room); i++) {
    const a = random() * TAU;
    const d = .3 + Math.sqrt(random()) * .66;
    const x = room.x + Math.cos(a) * room.rx * d;
    const y = room.y + Math.sin(a) * room.ry * d;
    const turn = a + Math.PI / 2 + (random() - .5) * 1.5;
    const length = 9 + random() * 19;
    const dx = Math.cos(turn) * length;
    const dy = Math.sin(turn) * length * .8;
    for (const [off, color] of [[1.6, 'rgba(120,58,18,.28)'], [0, `hsl(${hue + random() * 12},${58 + random() * 24}%,${light + random() * 24}%)`]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1 + random();
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy + off);
      ctx.quadraticCurveTo(x + dy * .25, y - dx * .25 + off, x + dx, y + dy + off);
      ctx.stroke();
    }
  }
}

DECOR.crossing = () => {};

// Lateral view: dark back wall, ceiling with stalactites, or roots for the mealybugs, gravel at the bottom.
function hall(ctx, room, random, { tunnels }) {
  const { x, y, rx, ry } = room;
  const rooted = room.type === 'mealybug_room';
  const back = ctx.createLinearGradient(0, y - ry, 0, y + ry);
  back.addColorStop(0, '#2a160b');
  back.addColorStop(.5, '#5e3517');
  back.addColorStop(1, '#93602f');
  ctx.fillStyle = back;
  ctx.fillRect(x - rx * 1.1, y - ry * 1.1, rx * 2.2, ry * 2.2);
  for (let i = 0; i < 900; i++) {
    const [px, py] = spot(random, room, 1.05);
    ctx.fillStyle = random() > .5 ? 'rgba(240,176,100,.09)' : 'rgba(18,7,2,.17)';
    ctx.beginPath();
    ctx.ellipse(px, py, 4 + random() * 22, 2 + random() * 6, (random() - .5) * .5, 0, TAU);
    ctx.fill();
  }
  // Warm light through the honey.
  if (!rooted) for (const [, [tx, ty]] of room.stalactites) {
    const glow = ctx.createRadialGradient(tx, ty + 48, 8, tx, ty + 48, 105);
    glow.addColorStop(0, 'rgba(255,184,74,.32)');
    glow.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(tx - 105, ty - 57, 210, 210);
  }
  // Galleries open through the wall.
  const mouths = tunnels.flatMap((line) => line.filter(([px, py], i) => {
    const inside = (p) => p && Math.hypot((p[0] - x) / rx, (p[1] - y) / ry) < 1;
    return inside([px, py]) !== inside(line[i + 1]) && line[i + 1];
  }));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - rx * 1.2, y - ry * 1.2, rx * 2.4, ry * 2.4);
  for (const [mx, my] of mouths) {
    ctx.moveTo(mx + 40, my);
    ctx.arc(mx, my, 40, 0, TAU);
  }
  ctx.clip('evenodd');
  // Thickness of the walls, then the ceiling's roughness.
  ctx.lineJoin = 'round';
  for (const [width, color] of [[46, 'rgba(16,7,3,.3)'], [30, 'rgba(16,7,3,.4)'], [15, '#6f4a2c']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    smooth(ctx, room.outline);
    ctx.stroke();
  }
  const roof = room.outline.filter((p) => p[1] < y - ry * .3);
  for (let i = 0; i < 120; i++) stalactite(ctx, ...roof[Math.floor(random() * roof.length)].map((v) => v + (random() - .5) * 26), 5 + random() * 11, 3 + random() * 4);
  for (const perch of room.stalactites) {
    const [[bx, by], [, ty]] = perch;
    if (rooted) root(ctx, perch, random);
    else stalactite(ctx, bx, by - 4, ty - by + 4, 15);
  }
  for (let i = 0; i < 420; i++) {
    const a = Math.PI * (.08 + random() * .84);
    const d = .985 - random() * .05;
    const r = 2 + random() * 5;
    ball(ctx, x + Math.cos(a) * rx * d, y + Math.sin(a) * ry * d + 6, r * 1.2, r, ['#e2ab70', '#a06a38', '#4f2f16'], { turn: random() * 3 });
  }
  ctx.restore();
}

/** Point of the root that hangs where a honeypot hall has a stalactite, `k` from 0 at the ceiling to 1 at its tip: { x, y, half, angle }, half its width and its direction. */
function rootAt([[bx, by], [, ty]], k) {
  const length = 50 + (ty - by) * 2.3;
  const sway = (s) => bx + Math.sin(s * 5 + bx) * 13 * s;
  return { x: sway(k), y: by - 12 + length * k, half: 1.5 + 8 * (1 - k) ** .8, angle: Math.atan2(length * .02, sway(k + .01) - sway(k - .01)) };
}

function root(ctx, perch, random) {
  const spine = Array.from({ length: 31 }, (_, i) => rootAt(perch, i / 30));
  ctx.lineCap = 'round';
  // Rootlets first, and their hairs.
  for (let i = 0; i < 11; i++) {
    const from = spine[4 + Math.floor(random() * 25)];
    const side = random() < .5 ? -1 : 1;
    const [dx, dy] = [side * (14 + random() * 26), 12 + random() * 34];
    for (const [width, color, off] of [[2.6, 'rgba(30,14,5,.5)', 1.5], [1.7, '#c9a877', 0]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y + off);
      ctx.quadraticCurveTo(from.x + dx * .8, from.y + dy * .2 + off, from.x + dx, from.y + dy + off);
      ctx.stroke();
    }
  }
  const sides = (out) => [...spine.map((p) => [p.x - p.half * out, p.y]), ...[...spine].reverse().map((p) => [p.x + p.half * out, p.y])];
  ctx.fillStyle = 'rgba(20,9,3,.4)';
  ctx.beginPath();
  polyline(ctx, sides(1.35).map(([px, py]) => [px + 3, py + 2]));
  ctx.fill();
  const bark = ctx.createLinearGradient(spine[0].x - 11, 0, spine[0].x + 11, 0);
  bark.addColorStop(0, '#ecd6aa');
  bark.addColorStop(.4, '#c69f6b');
  bark.addColorStop(1, '#6d4a28');
  ctx.fillStyle = bark;
  ctx.beginPath();
  polyline(ctx, sides(1));
  ctx.fill();
  // Wrinkles across the bark.
  ctx.lineWidth = .8;
  ctx.strokeStyle = 'rgba(84,50,22,.5)';
  for (const { x, y, half } of spine.slice(1, -3)) {
    const from = random() * 1.2 - 1;
    ctx.beginPath();
    ctx.moveTo(x + from * half, y);
    ctx.quadraticCurveTo(x + (from + .4) * half, y + 2, x + Math.min(1, from + .9) * half, y + random());
    ctx.stroke();
  }
}

function stalactite(ctx, x, y, length, half) {
  const stone = ctx.createLinearGradient(x - half, 0, x + half, 0);
  stone.addColorStop(0, '#b27d4b');
  stone.addColorStop(.35, '#8a5b34');
  stone.addColorStop(1, '#3b2212');
  ctx.fillStyle = stone;
  ctx.beginPath();
  ctx.moveTo(x - half, y);
  ctx.quadraticCurveTo(x - half * .25, y + length * .35, x - 1.5, y + length);
  ctx.quadraticCurveTo(x, y + length + 2, x + 1.5, y + length);
  ctx.quadraticCurveTo(x + half * .3, y + length * .35, x + half, y);
  ctx.fill();
}

// Thick torn piece of ant bread: soft open crumb on top, toasted sides.
function crumb(ctx, x, y, r, random) {
  const outline = Array.from({ length: 34 }, (_, i) => {
    const a = i / 34 * TAU;
    const d = r * (.84 + random() * .32);
    return [Math.cos(a) * d * 1.12, Math.sin(a) * d * .82];
  });
  const thickness = r * .42;
  softShadow(ctx, x + r * .16, y + thickness + r * .12, r * 1.4, r * 1.02, .6);
  ctx.save();
  ctx.translate(x, y);
  // Sides, stacked from the floor up: the lower, the darker.
  for (let h = thickness; h > 0; h -= .7) {
    const k = h / thickness;
    ctx.fillStyle = `hsl(${31 - k * 7},${62 - k * 4}%,${66 - k * 36}%)`;
    ctx.beginPath();
    smooth(ctx, outline.map(([px, py]) => [px * (1 + .05 * Math.sin(k * Math.PI)), py + h]));
    ctx.fill();
  }
  // Bubbles opening on the front side.
  for (let i = 0; i < 26; i++) {
    const [px, py] = outline[Math.floor(1 + random() * 15)];
    ball(ctx, px * .97, py + thickness * (.2 + random() * .5), r * (.02 + random() * .05), r * (.015 + random() * .03), ['#7d4519', '#a3662e', '#cf9350'], { light: -1.6 });
  }
  ctx.beginPath();
  smooth(ctx, outline);
  ctx.clip();
  ball(ctx, 0, 0, r * 1.5, r * 1.25, ['#fff8e2', '#fce4b2', '#cf9348'], { light: -2.2 });
  // Fluffy relief of the torn crumb.
  for (let i = 0; i < 150; i++) {
    const size = r * (.06 + random() * .12);
    const tones = random() > .45 ? ['rgba(255,251,234,.75)', 'rgba(255,240,205,.4)', 'rgba(255,236,196,0)'] : ['rgba(222,160,84,.4)', 'rgba(226,168,94,.22)', 'rgba(226,168,94,0)'];
    ball(ctx, (random() - .5) * r * 2.4, (random() - .5) * r * 1.8, size * 1.3, size, tones, { turn: random() * 3 });
  }
  // Uneven bubbles: a few wide ones, many tiny ones, all stretched the same way.
  const grain = random() * .8 - .4;
  for (let i = 0; i < 230; i++) {
    const size = r * (.012 + random() ** 5 * .1);
    const hx = (random() - .5) * r * 2.3;
    const hy = (random() - .5) * r * 1.7;
    ball(ctx, hx, hy, size * (1.3 + random()), size, ['#c07c39', '#d9a05a', '#f3cf90'], { turn: grain + random() * .5, light: -1.6 });
  }
  // Domed top: bright toward the light, falling into shade on the other side.
  const dome = ctx.createRadialGradient(-r * .35, -r * .35, r * .1, -r * .1, -r * .1, r * 1.25);
  dome.addColorStop(0, 'rgba(255,252,236,.45)');
  dome.addColorStop(.5, 'rgba(255,240,205,0)');
  dome.addColorStop(1, 'rgba(120,62,18,.55)');
  ctx.fillStyle = dome;
  ctx.fillRect(-r * 1.6, -r * 1.4, r * 3.2, r * 2.8);
  ctx.restore();
}

// Torn from the insects of the garden: [type, part of the body, scale].
const scraps = (parts) => (ctx, x, y, turn, random) => {
  const [type, part, scale] = parts[Math.floor(random() * parts.length)];
  softShadow(ctx, x + 3, y + 6, (part[1] - part[0]) * scale * .75, (part[3] - part[2]) * scale * .75, .5);
  drawRemains(ctx, type, part, x, y, turn, scale);
};

// Heaps against the walls: how high, how many items on a medium one, the reach of an item, how to draw it, and what shows between them.
const HEAPS = {
  // Fluffy masses of eggs, packed like rice pudding but dry. Scenery, not units.
  royal_chamber: {
    eggs: { high: 46, count: 900, size: 5, core: '#d9cbc0', draw: (ctx, x, y, turn) => ball(ctx, x, y, 6.4, 4.4, ['#fffefa', '#faf3ea', '#d3c3b8'], { turn }) },
  },
  // Food store: insect remains sorted by kind, ant bread, and pieces of the fungus.
  granary: {
    bread_balls: {
      high: 50, count: 120, size: 12, core: '#5d3a1c',
      draw(ctx, x, y, turn, random) {
        softShadow(ctx, x + 2, y + 6, 15, 10, .6);
        drawItem(ctx, 'bread', x, y, turn, 1.1 + random() * .5);
      },
    },
    grubs: { high: 42, count: 48, size: 18, core: '#4a3318', draw: grub },
    segments: { high: 40, count: 100, size: 12, core: '#1d100a', draw: segment },
    wings: { high: 42, count: 60, size: 24, core: '#8d7c68', draw: wing },
    // Those of thief ants: springtails, and the brood of dark ants in spare parts.
    springtails: { high: 46, count: 60, size: 16, core: '#39404c', draw: scraps([['springtail', [-15, 18, -9, 9], 1.5]]) },
    eggshells: { high: 40, count: 90, size: 11, core: '#8f8378', draw: eggshell },
    larva_bits: {
      high: 42, count: 110, size: 12, core: '#8a7a5c',
      draw: (ctx, x, y, turn, random) => ball(ctx, x, y, 7 + random() * 4, 9 + random() * 3, ['#fffdf4', '#eee2cb', '#9c8464'], { turn }),
    },
    pupa_bits: {
      high: 42, count: 60, size: 15, core: '#6b573c',
      draw(ctx, x, y, turn, random) {
        softShadow(ctx, x + 2, y + 6, 19, 13, .5);
        ball(ctx, x, y, 14 + random() * 4, 9, ['#f4e2b8', '#cda872', '#75532f'], { turn });
        ball(ctx, x + Math.cos(turn) * 9, y + Math.sin(turn) * 7, 7, 7.5, ['#3a2a1c', '#20140b', '#0c0603'], { turn });   // torn open
      },
    },
    fungus_chunks: { high: 44, count: 50, size: 15, core: '#24282a', draw: fungusChunk },
    shells: {
      high: 44, count: 90, size: 13, core: '#2a1712',
      draw: scraps([
        ['ladybird', [-21, 14, 0, 17], 1.15], ['ladybird', [-21, 14, -17, 0], 1.15], ['ladybird', [4, 30, -14, 14], 1],
        ['woodlouse', [-32, -4, -18, 18], .9], ['woodlouse', [0, 34, -18, 18], .9],
      ]),
    },
    remains: {
      high: 46, count: 80, size: 15, core: '#2c3014',
      draw: scraps([
        ['caterpillar', [22, 60, -12, 12], 1.1], ['caterpillar', [-52, -18, -12, 12], 1.1], ['caterpillar', [-15, 14, -12, 12], 1.1],
        ['grasshopper', [10, 52, -14, 14], 1], ['woodlouse', [-32, -4, -18, 18], .9],
      ]),
      top(ctx) {
        grasshopperLeg(ctx, -4, -42, -.25, .56);
        grasshopperLeg(ctx, 10, -8, .2, .6);
      },
    },
  },
};

// A heap as { canvas, foot, x, y, width, height }: a dome of items on its footprint, lit from above.
function mound({ x, y, rx, ry }, { high, count, size, core, draw, top }, random) {
  const k = rx / 72;
  const [width, height] = [rx * 2 + 80, ry * 2 + high * k + 80];
  const [canvas, ctx] = canvasOf(width * SCALE, height * SCALE);
  ctx.scale(SCALE, SCALE);
  ctx.translate(width / 2, height - ry - 40);
  const [wide, deep] = [rx - size, ry - size * .7];
  ctx.fillStyle = core;
  for (let up = 0; up < 1; up += .04) {
    ctx.beginPath();
    ctx.ellipse(0, -up * high * k, wide * .92 * Math.sqrt(1 - up), deep * .88 * Math.sqrt(1 - up), 0, 0, TAU);
    ctx.fill();
  }
  // Painted from the back.
  Array.from({ length: Math.round(count * k * k) }, () => {
    const a = random() * TAU;
    const d = Math.sqrt(random());
    return [Math.cos(a) * d * wide, Math.sin(a) * d * deep, (1 - d * d) * high * k];
  }).sort((p, q) => p[1] - q[1]).forEach(([px, py, up]) => draw(ctx, px, py - up, random() * TAU, random));
  top?.(ctx);
  ctx.globalCompositeOperation = 'source-atop';
  const light = ctx.createRadialGradient(-wide * .25, -high * k, 5, 0, -high * k * .4, rx * 1.15);
  light.addColorStop(0, 'rgba(255,246,224,.22)');
  light.addColorStop(.45, 'rgba(60,34,24,0)');
  light.addColorStop(1, 'rgba(44,22,22,.5)');
  ctx.fillStyle = light;
  ctx.fillRect(-width, -height, width * 2, height * 2);
  return { canvas, foot: y, x: x - width / 2, y: y + ry + 40 - height, width, height };
}

// Half of an empty egg, its hollow in sight.
function eggshell(ctx, x, y, turn, random) {
  const r = 7 + random() * 2.5;
  softShadow(ctx, x + 2, y + 4, r * 1.5, r, .45);
  ball(ctx, x, y, r * 1.25, r, ['#ffffff', '#ece7e6', '#aaa0a6'], { turn });
  ctx.fillStyle = 'rgba(112,92,84,.75)';
  ctx.beginPath();
  ctx.ellipse(x + Math.cos(turn) * r * .6, y + Math.sin(turn) * r * .5, r * .42, r * .75, turn, 0, TAU);
  ctx.fill();
}

// Broken piece of the fungus garden: grey, granular, riddled with alveoli.
function fungusChunk(ctx, x, y, turn, random) {
  const r = 13 + random() * 8;
  softShadow(ctx, x + 3, y + 8, r * 1.3, r, .55);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  smooth(ctx, Array.from({ length: 11 }, (_, i) => {
    const a = turn + i / 11 * TAU;
    const d = r * (.82 + random() * .36);
    return [Math.cos(a) * d * 1.1, Math.sin(a) * d * .85];
  }));
  ctx.clip();
  ball(ctx, 0, 0, r * 1.4, r * 1.2, ['#c9cbc2', '#8f928a', '#33373a']);
  const cells = [];
  for (let i = 0; i < 70; i++) {
    const size = r * (.13 + random() * .16);
    const cx = (random() - .5) * r * 2;
    const cy = (random() - .5) * r * 1.6;
    if (cells.some((c) => Math.hypot(c[0] - cx, c[1] - cy) < c[2] + size + r * .09)) continue;
    cells.push([cx, cy, size]);
    ctx.fillStyle = 'rgba(214,218,208,.6)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * .12, size * 1.25, size * 1.15, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1d2020';
    ctx.beginPath();
    ctx.ellipse(cx, cy, size, size * .88, random() * 3, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < r * 9; i++) {
    ctx.fillStyle = random() > .5 ? 'rgba(240,242,232,.35)' : 'rgba(20,24,26,.35)';
    ctx.fillRect((random() - .5) * r * 2.4, (random() - .5) * r * 2, 1, 1);
  }
  // Shaded underside, so that stacked pieces stay distinct.
  const under = ctx.createRadialGradient(-r * .3, -r * .35, r * .5, 0, 0, r * 1.2);
  under.addColorStop(0, 'rgba(12,14,16,0)');
  under.addColorStop(1, 'rgba(12,14,16,.8)');
  ctx.fillStyle = under;
  ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);
  ctx.restore();
}

function grub(ctx, x, y, turn, random) {
  softShadow(ctx, x + 3, y + 7, 27, 14, .5);
  const bend = (random() - .5) * .28;
  for (let i = 0; i < 7; i++) {
    const a = turn + (i - 3) * bend;
    const r = 8 - Math.abs(i - 3) * .9;
    ball(ctx, x + Math.cos(a) * (i - 3) * 6, y + Math.sin(a) * (i - 3) * 4.5, r * .8, r, ['#ecd6a4', '#b9945a', '#694a26'], { turn: a, light: -2.2 });
  }
}

// Thorax ring or severed head.
function segment(ctx, x, y, turn, random) {
  ctx.fillStyle = 'rgba(16,7,2,.4)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 5, 12, 8, 0, 0, TAU);
  ctx.fill();
  ball(ctx, x, y, 8 + random() * 5, 6 + random() * 4, random() > .4 ? ['#8b6246', '#45291a', '#170b05'] : ['#b7a276', '#6f5b38', '#30250f'], { turn });
  ctx.strokeStyle = '#2f1c10';
  limb(ctx, [[x, y], [x + Math.cos(turn) * 13, y + Math.sin(turn) * 10], [x + Math.cos(turn + .6) * 20, y + Math.sin(turn + .6) * 15]], [2, 1.2]);
}

function wing(ctx, x, y, turn) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  const film = ctx.createLinearGradient(-30, 0, 30, 0);
  film.addColorStop(0, 'rgba(255,240,205,.6)');
  film.addColorStop(.6, 'rgba(206,226,224,.42)');
  film.addColorStop(1, 'rgba(236,206,226,.4)');
  ctx.fillStyle = film;
  ctx.strokeStyle = 'rgba(74,48,24,.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-30, 0);
  ctx.bezierCurveTo(-10, -17, 25, -17, 32, -2);
  ctx.bezierCurveTo(28, 12, -6, 11, -30, 0);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = .7;
  for (const [ex, ey] of [[27, -8], [30, -1], [22, 7], [5, 8]]) {
    ctx.beginPath();
    ctx.moveTo(-30, 0);
    ctx.quadraticCurveTo(0, ey * .8, ex, ey);
    ctx.stroke();
  }
  ctx.restore();
}

function grasshopperLeg(ctx, x, y, turn, scale) {
  softShadow(ctx, x + 6, y + 14, 88 * scale, 30, .45);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#7e8a35';
  limb(ctx, [[34, -12], [-58, 16], [-76, 13]], [5.5, 3.5]);
  ctx.strokeStyle = '#4a4a1c';
  for (let i = 0; i < 9; i++) limb(ctx, [[18 - i * 8.5, -7 + i * 2.6], [14 - i * 8.5, -1 + i * 2.6]], [1.3]);
  // Swollen femur with its herringbone.
  ctx.translate(-14, -14);
  ball(ctx, -4, 0, 42, 11, ['#e2e291', '#98a044', '#454d19'], { turn: .04 });
  ctx.strokeStyle = 'rgba(56,62,18,.5)';
  ctx.lineWidth = 1.2;
  for (let i = -30; i < 28; i += 7) {
    ctx.beginPath();
    ctx.moveTo(i, -6);
    ctx.lineTo(i + 6, 0);
    ctx.lineTo(i, 6);
    ctx.stroke();
  }
  ball(ctx, 46, 2, 7, 6.5, ['#c79a5b', '#84552a', '#3c2310']);
  ctx.restore();
}

function web(ctx, x, y, radius, random) {
  const spokes = Array.from({ length: 13 }, (_, i) => i / 13 * TAU + (random() - .5) * .25);
  ctx.strokeStyle = 'rgba(255,255,255,.62)';
  ctx.lineWidth = 1;
  for (const a of spokes) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * radius * 1.4, y + Math.sin(a) * radius * 1.2);
    ctx.stroke();
  }
  // Threads sag toward the centre between two spokes.
  ctx.lineWidth = .8;
  for (let r = 14; r < radius; r += 11 + random() * 5) {
    ctx.beginPath();
    spokes.forEach((a, i) => {
      const b = spokes[(i + 1) % spokes.length] + (i === spokes.length - 1 ? TAU : 0);
      const m = (a + b) / 2;
      ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * .87);
      ctx.quadraticCurveTo(x + Math.cos(m) * r * .82, y + Math.sin(m) * r * .71, x + Math.cos(b) * r, y + Math.sin(b) * r * .87);
    });
    ctx.stroke();
  }
}

function cocoonedPrey(ctx, x, y, turn, size) {
  softShadow(ctx, x + 6, y + 12, 44 * size, 26 * size, .55);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(size, size);
  ball(ctx, 0, 0, 33, 15, ['#ffffff', '#d6d0c4', '#7b7468'], { light: -2.2 - turn });
  ctx.strokeStyle = 'rgba(255,255,255,.6)';
  ctx.lineWidth = .8;
  for (let i = -7; i < 8; i++) {
    const half = 15 * Math.sqrt(1 - (i / 8.3) ** 2);
    ctx.beginPath();
    ctx.moveTo(i * 4, -half);
    ctx.quadraticCurveTo(i * 4 + 8, 0, i * 4 - 3, half);
    ctx.stroke();
  }
  ctx.restore();
}

const STONES = [['#c9bda8', '#8d806c', '#4c4236'], ['#a97b54', '#6f4c31', '#2f1e13'], ['#8a6142', '#573a25', '#23160d']];

/** Earth that fills a room, but for the cavity and the galleries through it: { canvas, x, y, width, height }. */
function rubble(room, [cx, cy, crx, cry]) {
  const random = rng(room.seed);
  const [width, height] = [room.rx * 2 + 60, room.ry * 2 + 60];
  const [canvas, ctx] = canvasOf(width * SCALE, height * SCALE);
  const [x, y] = [room.x - width / 2, room.y - height / 2];
  ctx.scale(SCALE, SCALE);
  ctx.translate(-x, -y);
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath();
  ctx.ellipse(room.x, room.y, room.rx, room.ry, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#6d4d33';
  ctx.beginPath();
  ctx.ellipse(cx, cy, crx, cry, 0, 0, TAU);
  ctx.filter = `blur(${6 * SCALE}px)`;
  ctx.fill();
  ctx.strokeStyle = '#6d4d33';
  ctx.lineWidth = 74;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const way of room.ways) polyline(ctx, way);
  ctx.stroke();
  ctx.filter = 'none';
  for (let i = 0; i < room.rx * room.ry / 260; i++) {
    const tone = random();
    ball(ctx, ...spot(random, room, 1), 1.2 + tone * 3, 1 + tone * 2.4, STONES[tone > .5 ? 1 : 2]);
  }
  ctx.restore();
  // The heap rises away from the cavity: the deepest stones come last, on top.
  const stones = Array.from({ length: Math.round(room.rx * room.ry / 38) }, () => {
    const [sx, sy] = spot(random, room, .98);
    return [sx, sy, 5 + random() ** 2 * 13, random(), Math.hypot((sx - cx) / crx, (sy - cy) / cry)];
  }).filter((stone) => stone[4] > .97 && !room.ways.some((way) => way.some(([wx, wy]) => Math.hypot(wx - stone[0], wy - stone[1]) < 40))).sort((a, b) => a[4] - b[4]);
  for (const [sx, sy, r, tone] of stones) {
    ball(ctx, sx, sy, r * (1 + tone * .3), r, STONES[tone > .88 ? 0 : tone > .4 ? 1 : 2], { turn: tone * 40 });
  }
  return { canvas, x, y, width, height };
}

/** Heap of loose earth at the foot of a wall, where ants dig: `angle` points into the wall. */
function drawRubble(ctx, x, y, angle) {
  const random = rng(Math.round(x * 7 + y * 13));
  softShadow(ctx, x, y + 6, 84, 66, .55);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1.4, 1.4);
  // The furthest stones first, so that the heap rises toward the wall.
  const stones = Array.from({ length: 46 }, () => {
    const a = (random() - .5) * Math.PI * .95;
    const d = Math.sqrt(random()) * 46;
    return [14 - Math.cos(a) * d, Math.sin(a) * d * .85, 3 + random() * 7 * (1 - d / 70)];
  }).sort((a, b) => a[0] - b[0]);
  for (const [sx, sy, r] of stones) {
    const tone = random();
    ball(ctx, sx, sy, r * (1 + random() * .4), r, STONES[tone > .82 ? 0 : tone > .4 ? 1 : 2], { turn: random() * 3, light: -2.2 - angle });
  }
  ctx.restore();
}

return { carve, FADED, faded, shroud, rootAt, rubble, drawRubble };
})();
Game.fungus = (() => {
const { TAU, rng } = Game.util;

// Granular matter: turbulence frays the edges, then is lit as a relief.
const FILTER = `
<svg width="0" height="0" style="position:absolute"><filter id="fungus-grain" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="4" result="lumps"/>
  <feDisplacementMap in="SourceGraphic" in2="lumps" scale="13" xChannelSelector="R" yChannelSelector="G" result="frayed"/>
  <feTurbulence type="fractalNoise" baseFrequency=".42" numOctaves="3" seed="9" result="grain"/>
  <feDiffuseLighting in="grain" surfaceScale="2.6" diffuseConstant="1.25" lighting-color="#f4f2e8" result="relief">
    <feDistantLight azimuth="225" elevation="52"/>
  </feDiffuseLighting>
  <feComposite in="frayed" in2="relief" operator="arithmetic" k1=".95" k2=".3" k3="0" k4="0" result="lit"/>
  <feComposite in="lit" in2="frayed" operator="in"/>
</filter></svg>`;

/** Places the fungus of a room; its whole look lives in fungus.css. */
function growFungus(props, room) {
  const random = rng(room.seed * 131);
  const [dome] = room.props;
  const width = dome.rx * 2;
  const height = dome.ry * 2;
  const parts = [];

  // Alveoli packed by dart throwing, large ones first, foreshortened near the edge.
  const cells = [];
  for (let i = 0; i < 2600; i++) {
    const size = 58 - 44 * Math.min(1, i / 2100) + random() * 8;
    const a = random() * TAU;
    const d = Math.sqrt(random()) * .97;
    const x = width / 2 + Math.cos(a) * d * width / 2;
    const y = height / 2 + Math.sin(a) * d * height / 2;
    const flat = 1 - d * d * .45;
    if (cells.every((c) => Math.hypot(c.x - x, c.y - y) > (c.size + size * flat) * .53 + 2.5)) cells.push({ x, y, size: size * flat, a, d });
  }
  for (let i = 0; i < 26; i++) {
    const a = random() * TAU;
    const d = Math.sqrt(random()) * .45;
    parts.push(`<i class="hyphae" style="left:${50 + Math.cos(a) * d * 100}%;top:${50 + Math.sin(a) * d * 100}%;--size:${14 + random() * 34}px"></i>`);
  }
  for (const c of cells) {
    parts.push(`<i class="alveolus" style="left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;--size:${c.size.toFixed(1)}px;--squash:${(1.05 - c.d * .32).toFixed(2)};--turn:${(c.a + Math.PI / 2).toFixed(2)}rad"></i>`);
  }
  props.insertAdjacentHTML('beforeend', `${FILTER}
    <div class="fungus" style="left:${room.x}px;top:${room.y}px;width:${width}px;height:${height}px">
      <div class="fungus-body">${parts.join('')}</div>
    </div>`);
  return props.lastElementChild;
}

return { growFungus };
})();
Game.rooms = {"stairs_up": {"type": "stairs_up", "sideView": false, "passage": true, "x": 600, "y": 400, "rx": 37, "ry": 37, "seed": 3, "outline": [[638.5, 400.0], [637.7, 403.7], [636.6, 407.3], [635.1, 410.7], [633.5, 413.9], [631.8, 417.0], [630.0, 420.0], [628.0, 423.0], [625.8, 425.8], [623.4, 428.5], [620.7, 431.0], [617.6, 433.0], [614.3, 434.6], [610.8, 435.7], [607.2, 436.3], [603.6, 436.5], [600.0, 436.3], [596.5, 435.8], [593.0, 435.1], [589.6, 434.2], [586.3, 433.1], [583.0, 431.8], [579.9, 430.1], [576.9, 428.2], [574.1, 425.9], [571.7, 423.3], [569.5, 420.4], [567.6, 417.3], [566.1, 414.1], [564.7, 410.7], [563.5, 407.3], [562.6, 403.7], [561.9, 400.0], [561.5, 396.2], [561.6, 392.4], [562.2, 388.5], [563.3, 384.8], [565.1, 381.4], [567.5, 378.3], [570.3, 375.6], [573.4, 373.4], [576.7, 371.6], [580.0, 370.1], [583.4, 368.9], [586.7, 367.8], [589.9, 366.9], [593.2, 366.0], [596.6, 365.4], [600.0, 364.9], [603.5, 364.8], [607.0, 365.0], [610.4, 365.6], [613.8, 366.6], [617.1, 367.9], [620.3, 369.6], [623.4, 371.5], [626.3, 373.7], [629.1, 376.1], [631.7, 378.8], [634.0, 381.8], [636.0, 385.1], [637.5, 388.6], [638.4, 392.4], [638.7, 396.2]], "stalactites": [], "props": []}, "stairs_down": {"type": "stairs_down", "sideView": false, "passage": true, "x": 600, "y": 400, "rx": 37, "ry": 37, "seed": 3, "outline": [[638.5, 400.0], [637.7, 403.7], [636.6, 407.3], [635.1, 410.7], [633.5, 413.9], [631.8, 417.0], [630.0, 420.0], [628.0, 423.0], [625.8, 425.8], [623.4, 428.5], [620.7, 431.0], [617.6, 433.0], [614.3, 434.6], [610.8, 435.7], [607.2, 436.3], [603.6, 436.5], [600.0, 436.3], [596.5, 435.8], [593.0, 435.1], [589.6, 434.2], [586.3, 433.1], [583.0, 431.8], [579.9, 430.1], [576.9, 428.2], [574.1, 425.9], [571.7, 423.3], [569.5, 420.4], [567.6, 417.3], [566.1, 414.1], [564.7, 410.7], [563.5, 407.3], [562.6, 403.7], [561.9, 400.0], [561.5, 396.2], [561.6, 392.4], [562.2, 388.5], [563.3, 384.8], [565.1, 381.4], [567.5, 378.3], [570.3, 375.6], [573.4, 373.4], [576.7, 371.6], [580.0, 370.1], [583.4, 368.9], [586.7, 367.8], [589.9, 366.9], [593.2, 366.0], [596.6, 365.4], [600.0, 364.9], [603.5, 364.8], [607.0, 365.0], [610.4, 365.6], [613.8, 366.6], [617.1, 367.9], [620.3, 369.6], [623.4, 371.5], [626.3, 373.7], [629.1, 376.1], [631.7, 378.8], [634.0, 381.8], [636.0, 385.1], [637.5, 388.6], [638.4, 392.4], [638.7, 396.2]], "stalactites": [], "props": []}, "crossing": {"type": "crossing", "sideView": false, "passage": true, "x": 600, "y": 400, "rx": 37, "ry": 37, "seed": 3, "outline": [[638.5, 400.0], [637.7, 403.7], [636.6, 407.3], [635.1, 410.7], [633.5, 413.9], [631.8, 417.0], [630.0, 420.0], [628.0, 423.0], [625.8, 425.8], [623.4, 428.5], [620.7, 431.0], [617.6, 433.0], [614.3, 434.6], [610.8, 435.7], [607.2, 436.3], [603.6, 436.5], [600.0, 436.3], [596.5, 435.8], [593.0, 435.1], [589.6, 434.2], [586.3, 433.1], [583.0, 431.8], [579.9, 430.1], [576.9, 428.2], [574.1, 425.9], [571.7, 423.3], [569.5, 420.4], [567.6, 417.3], [566.1, 414.1], [564.7, 410.7], [563.5, 407.3], [562.6, 403.7], [561.9, 400.0], [561.5, 396.2], [561.6, 392.4], [562.2, 388.5], [563.3, 384.8], [565.1, 381.4], [567.5, 378.3], [570.3, 375.6], [573.4, 373.4], [576.7, 371.6], [580.0, 370.1], [583.4, 368.9], [586.7, 367.8], [589.9, 366.9], [593.2, 366.0], [596.6, 365.4], [600.0, 364.9], [603.5, 364.8], [607.0, 365.0], [610.4, 365.6], [613.8, 366.6], [617.1, 367.9], [620.3, 369.6], [623.4, 371.5], [626.3, 373.7], [629.1, 376.1], [631.7, 378.8], [634.0, 381.8], [636.0, 385.1], [637.5, 388.6], [638.4, 392.4], [638.7, 396.2]], "stalactites": [], "props": []}, "royal_chamber": {"type": "royal_chamber", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": [{"kind": "eggs", "x": 349.36894203342115, "y": 355.3745272637457, "rx": 72.0, "ry": 41.0}, {"kind": "eggs", "x": 510.7021054155791, "y": 273.7019247050397, "rx": 68.0, "ry": 38.0}, {"kind": "eggs", "x": 714.2785050888302, "y": 275.5161380974602, "rx": 72.0, "ry": 41.0}, {"kind": "eggs", "x": 831.6253288561699, "y": 498.75874001260047, "rx": 63.0, "ry": 36.0}, {"kind": "eggs", "x": 720.5532329507026, "y": 592.7750354463062, "rx": 68.0, "ry": 38.0}, {"kind": "eggs", "x": 467.99256227969363, "y": 573.5157196685534, "rx": 76.0, "ry": 43.0}, {"kind": "eggs", "x": 839.1501524612787, "y": 358.21344680576055, "rx": 78.0, "ry": 44.0}]}, "nursery": {"type": "nursery", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": []}, "hatchery": {"type": "hatchery", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": []}, "princely_chamber": {"type": "princely_chamber", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": []}, "granary": {"type": "granary", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": [{"kind": "bread_balls", "x": 351.2167010984437, "y": 358.05331129030134, "rx": 74.0, "ry": 48.0}, {"kind": "grubs", "x": 713.3357116151782, "y": 271.10653177571845, "rx": 74.0, "ry": 36.0}, {"kind": "wings", "x": 453.2596531879276, "y": 563.5563893150901, "rx": 84.0, "ry": 44.0}, {"kind": "segments", "x": 829.0486199794223, "y": 514.0521144773425, "rx": 52.0, "ry": 36.0}, {"kind": "fungus_chunks", "x": 648.0794548496016, "y": 608.8044331963242, "rx": 74.0, "ry": 38.0}, {"kind": "remains", "x": 512.9982060097697, "y": 279.2452019001074, "rx": 74.0, "ry": 44.0}, {"kind": "shells", "x": 872.3602203408082, "y": 374.03361435607894, "rx": 54.0, "ry": 40.0}]}, "honeypot_hall": {"type": "honeypot_hall", "sideView": true, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [[[369.7, 241.7], [369.7, 269.9]], [[427.2, 222.2], [427.2, 317.6]], [[484.7, 208.6], [484.7, 243.4]], [[541.6, 198.0], [541.6, 307.6]], [[600.0, 191.3], [600.0, 222.2]], [[660.2, 191.8], [660.2, 289.8]], [[719.7, 201.3], [719.7, 229.7]], [[775.7, 219.2], [775.7, 331.6]], [[851.7, 258.0], [851.7, 301.8]]], "props": []}, "fungus_garden": {"type": "fungus_garden", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": [{"kind": "fungus", "x": 600.0, "y": 400.0, "rx": 200.0, "ry": 134.0}]}, "mill": {"type": "mill", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": [{"kind": "bread", "x": 600.0, "y": 404.0, "rx": 113.0, "ry": 79.0}, {"kind": "seeds", "x": 454.0, "y": 510.0, "rx": 64.0, "ry": 39.0}]}, "spider_lair": {"type": "spider_lair", "sideView": false, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [], "props": []}, "mealybug_room": {"type": "mealybug_room", "sideView": true, "passage": false, "x": 600, "y": 400, "rx": 320, "ry": 220, "seed": 3, "outline": [[932.7, 400.0], [926.2, 422.1], [916.2, 443.2], [903.8, 463.4], [889.8, 482.5], [874.9, 501.0], [859.1, 519.0], [842.1, 536.6], [823.4, 553.6], [802.5, 569.6], [778.9, 584.1], [752.6, 596.3], [724.0, 605.8], [693.7, 612.4], [662.5, 616.1], [631.1, 617.1], [600.0, 616.0], [569.5, 613.1], [539.5, 609.0], [510.2, 603.6], [481.3, 597.0], [453.0, 589.0], [425.8, 579.3], [400.0, 567.6], [376.2, 553.9], [354.9, 538.3], [336.2, 521.2], [320.2, 502.8], [306.4, 483.6], [294.7, 463.7], [284.7, 443.1], [276.5, 421.9], [270.4, 400.0], [267.1, 377.5], [267.6, 354.5], [272.7, 331.7], [282.8, 309.7], [298.3, 289.1], [318.6, 270.7], [342.8, 254.9], [369.7, 241.7], [398.2, 230.9], [427.2, 222.2], [456.1, 214.9], [484.7, 208.6], [513.1, 203.0], [541.6, 198.0], [570.5, 194.0], [600.0, 191.3], [630.0, 190.5], [660.2, 191.8], [690.3, 195.4], [719.7, 201.3], [748.2, 209.4], [775.7, 219.2], [802.2, 230.6], [827.5, 243.6], [851.7, 258.0], [874.1, 274.1], [894.3, 291.9], [911.2, 311.4], [924.0, 332.4], [932.0, 354.6], [934.9, 377.3]], "stalactites": [[[369.7, 241.7], [369.7, 269.9]], [[427.2, 222.2], [427.2, 317.6]], [[484.7, 208.6], [484.7, 243.4]], [[541.6, 198.0], [541.6, 307.6]], [[600.0, 191.3], [600.0, 222.2]], [[660.2, 191.8], [660.2, 289.8]], [[719.7, 201.3], [719.7, 229.7]], [[775.7, 219.2], [775.7, 331.6]], [[851.7, 258.0], [851.7, 301.8]]], "props": []}};
Game.icons = {"sugar": "<svg viewBox=\"0 0 32 32\" role=\"img\" aria-label=\"Sugar\">\n        <path d=\"M16 2C19 9 26 14 26 20.5a10 9.5 0 0 1-20 0C6 14 13 9 16 2Z\" fill=\"#f2b42c\" stroke=\"#b97a10\" stroke-width=\"1.5\"/>\n        <path d=\"M10.5 20.5c0-3 1.5-5 3-7\" fill=\"none\" stroke=\"#fff3c4\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>\n      </svg>", "protein": "<svg viewBox=\"0 0 32 32\" role=\"img\" aria-label=\"Protein\">\n        <g transform=\"rotate(-24 16 16)\" stroke-width=\"1.5\">\n          <ellipse cx=\"10\" cy=\"16\" rx=\"7.5\" ry=\"9.5\" fill=\"#838d9a\" stroke=\"#4d5560\"/>\n          <ellipse cx=\"17\" cy=\"16\" rx=\"6.5\" ry=\"12\" fill=\"#99a2ae\" stroke=\"#4d5560\"/>\n          <ellipse cx=\"23\" cy=\"16\" rx=\"6\" ry=\"9.5\" fill=\"#b4bcc6\" stroke=\"#4d5560\"/>\n          <path d=\"M5.5 12.5c.4-1 1-1.7 1.9-2.2M14.5 9.5c.6-1.3 1.3-2 2.3-2.6M21.5 11.5c.5-1 1-1.5 1.8-1.9\" fill=\"none\" stroke=\"#eef2f6\" stroke-width=\"2\" stroke-linecap=\"round\"/>\n        </g>\n      </svg>", "ants": "<svg viewBox=\"0 0 32 32\" role=\"img\" aria-label=\"Ants\">\n        <g fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n          <path d=\"M12 11 6.5 7.5 8 1.5M20 11l5.5-3.5L24 1.5\"/>\n          <path d=\"M11 24c-1.5 3 .5 6 4 6M21 24c1.5 3-.5 6-4 6\" stroke-width=\"2.6\"/>\n        </g>\n        <path d=\"M16 8.5c6 0 9.5 3.5 9.5 8.5S21 26.5 16 26.5 6.5 22 6.5 17 10 8.5 16 8.5Z\" fill=\"#6b4a33\" stroke=\"#3f2d20\" stroke-width=\"1.5\"/>\n        <ellipse cx=\"9.8\" cy=\"17\" rx=\"1.9\" ry=\"2.7\" fill=\"#160d07\"/><ellipse cx=\"22.2\" cy=\"17\" rx=\"1.9\" ry=\"2.7\" fill=\"#160d07\"/>\n      </svg>", "brood": "<svg viewBox=\"0 0 32 32\" role=\"img\" aria-label=\"Brood\">\n        <ellipse cx=\"10\" cy=\"11\" rx=\"5.5\" ry=\"8\" transform=\"rotate(-18 10 11)\" fill=\"#fffdf8\" stroke=\"#a3917c\" stroke-width=\"1.5\"/>\n        <path d=\"M14 26c7 1.5 11.5-2 11.5-9.5\" fill=\"none\" stroke=\"#a3917c\" stroke-width=\"9.5\" stroke-linecap=\"round\"/>\n        <path d=\"M14 26c7 1.5 11.5-2 11.5-9.5\" fill=\"none\" stroke=\"#f3e6cc\" stroke-width=\"6.8\" stroke-linecap=\"round\"/>\n        <path d=\"m16.5 22.8.5 6.4M21 21.5l3 5M22.5 18.5l6 1.2\" stroke=\"#c4ad8a\" stroke-width=\"1.1\" stroke-linecap=\"round\"/>\n      </svg>", "winged": "<svg viewBox=\"0 0 32 32\" role=\"img\" aria-label=\"Royals\">\n        <path d=\"M5 25 2.5 9.5l7.5 6L16 5l6 10.5 7.5-6L27 25Z\" fill=\"#f2c53d\" stroke=\"#9a6b12\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/>\n        <path d=\"M5 25h22v3.5H5Z\" fill=\"#d9a326\" stroke=\"#9a6b12\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/>\n        <g fill=\"#fff3c4\" stroke=\"#9a6b12\" stroke-width=\"1\"><circle cx=\"2.8\" cy=\"8.8\" r=\"1.8\"/><circle cx=\"16\" cy=\"4.2\" r=\"2\"/><circle cx=\"29.2\" cy=\"8.8\" r=\"1.8\"/></g>\n        <path d=\"M16 15.5 19 19l-3 3.8L13 19Z\" fill=\"#d3183a\" stroke=\"#7c0c20\" stroke-width=\"1.1\" stroke-linejoin=\"round\"/>\n        <path d=\"m15.9 16.9-1.4 1.8\" stroke=\"#ff9db0\" stroke-width=\"1.1\" stroke-linecap=\"round\"/>\n      </svg>", "queen": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n      <g fill=\"none\" stroke=\"#2a1b12\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n        <path d=\"M30 31 24 41 21 56M33 32l-2 11 0 13M37 31l3 11-1 14\"/>\n        <path d=\"M50 27l7-1 4 6M49 25l6-5 6 2\" stroke-width=\"1.7\"/>\n      </g>\n      <g fill=\"#4a3022\" stroke=\"#2a1b12\" stroke-width=\"1.6\">\n        <ellipse cx=\"15.5\" cy=\"31\" rx=\"14.5\" ry=\"11.5\" transform=\"rotate(-14 15.5 31)\"/>\n        <ellipse cx=\"28.5\" cy=\"28\" rx=\"2.5\" ry=\"4\"/>\n        <ellipse cx=\"36\" cy=\"25\" rx=\"8\" ry=\"7\" transform=\"rotate(12 36 25)\"/>\n        <ellipse cx=\"47\" cy=\"31\" rx=\"5.5\" ry=\"7.5\" transform=\"rotate(-28 47 31)\"/>\n      </g>\n      <path d=\"M8 24q-3 8 1 17M15 20.5q-3 10 2 21M22 20q-2 9 2.5 17\" fill=\"none\" stroke=\"#a9794f\" stroke-width=\"1.7\"/>\n      <path d=\"M48.5 37l.5 4M51.5 36l2 3.5\" stroke=\"#2a1b12\" stroke-width=\"1.7\" stroke-linecap=\"round\"/>\n      <circle cx=\"48.5\" cy=\"30.5\" r=\"2.5\" fill=\"#fff\"/>\n      <circle cx=\"49.2\" cy=\"31.6\" r=\"1.5\" fill=\"#160d07\"/>\n      <ellipse cx=\"50.5\" cy=\"50\" rx=\"5.5\" ry=\"7\" transform=\"rotate(14 50.5 50)\" fill=\"#e3dcea\" stroke=\"#76688a\" stroke-width=\"1.8\"/>\n      <path d=\"M49.5 46.5q-1.5 2-1.5 4.5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2.4\" stroke-linecap=\"round\"/>\n    </svg>", "idle": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n      <g fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n        <path d=\"M24 44 18 50 14 59M28 45l-2 7 1 7M33 43l5 6 1 10\"/>\n        <path d=\"M34 22 29 15 21 13M39 19 38 11 32 5\" stroke-width=\"2\"/>\n      </g>\n      <g fill=\"#6b4a33\" stroke=\"#3f2d20\" stroke-width=\"1.8\">\n        <ellipse cx=\"13\" cy=\"43\" rx=\"10.5\" ry=\"8\" transform=\"rotate(-14 13 43)\"/>\n        <ellipse cx=\"28\" cy=\"40\" rx=\"7.5\" ry=\"5.5\" transform=\"rotate(-28 28 40)\"/>\n        <ellipse cx=\"39\" cy=\"28\" rx=\"9\" ry=\"10.5\" transform=\"rotate(38 39 28)\"/>\n      </g>\n      <ellipse cx=\"41\" cy=\"24\" rx=\"3.6\" ry=\"4.4\" transform=\"rotate(38 41 24)\" fill=\"#fff\"/>\n      <circle cx=\"42.6\" cy=\"22\" r=\"2.1\" fill=\"#160d07\"/>\n      <path d=\"M47.5 10.5c0-9 13-8.5 12 .5-.6 5-6 5-6 10.5\" fill=\"none\" stroke=\"#d3261b\" stroke-width=\"4.5\" stroke-linecap=\"round\"/>\n      <circle cx=\"53.5\" cy=\"29\" r=\"2.8\" fill=\"#d3261b\"/>\n    </svg>", "wiki": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n      <path d=\"M4 16c10-4 20-3 28 3 8-6 18-7 28-3v35c-10-4-20-3-28 3-8-6-18-7-28-3Z\" fill=\"#8a4a24\" stroke=\"#3f2d20\" stroke-width=\"2\" stroke-linejoin=\"round\"/>\n      <path d=\"M8 13c9-3 17-2 24 4v32c-7-5-15-6-24-3ZM56 13c-9-3-17-2-24 4v32c7-5 15-6 24-3Z\" fill=\"#fffaea\" stroke=\"#3f2d20\" stroke-width=\"1.8\" stroke-linejoin=\"round\"/>\n      <path d=\"M37.5 24c4-2.5 9-3.3 14-2.5M37.5 31c4-2.5 9-3.3 14-2.5M37.5 38c4-2.5 9-3.3 14-2.5\" fill=\"none\" stroke=\"#b9a583\" stroke-width=\"2\" stroke-linecap=\"round\"/>\n      <g transform=\"translate(20 29.5) scale(.72) translate(-20 -30)\"><g fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"1.5\" stroke-linecap=\"round\"><path d=\"m17 27-4-3M17 31h-5M17 35l-4 3M23 27l4-3M23 31h5M23 35l4 3M18.5 18.5 16 15.5M21.5 18.5l2.5-3\"/></g>\n      <g fill=\"#6b4a33\" stroke=\"#3f2d20\" stroke-width=\"1.2\"><ellipse cx=\"20\" cy=\"38.5\" rx=\"4.2\" ry=\"5.2\"/><ellipse cx=\"20\" cy=\"30\" rx=\"2.8\" ry=\"3.6\"/><ellipse cx=\"20\" cy=\"22\" rx=\"3.4\" ry=\"3.6\"/></g></g>\n    </svg>", "works": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\"><use href=\"#shovel\"/></svg>", "eggs": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n      <g transform=\"rotate(-24 32 32)\"><ellipse cx=\"32\" cy=\"32\" rx=\"15\" ry=\"22\" fill=\"#fffdf8\" stroke=\"#a3917c\" stroke-width=\"2.4\"/><ellipse cx=\"32\" cy=\"43\" rx=\"7.5\" ry=\"5.5\" fill=\"#96808c\" opacity=\".45\"/></g>\n    </svg>", "centre": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n        <path d=\"M6 32c11-20 41-20 52 0-11 20-41 20-52 0Z\" fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"5\" stroke-linejoin=\"round\"/><circle cx=\"32\" cy=\"32\" r=\"8\" fill=\"#3f2d20\"/>\n      </svg>", "deselect": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n        <path d=\"M17 17 47 47M47 17 17 47\" fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"9\" stroke-linecap=\"round\"/>\n      </svg>", "act": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n        <g><g fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"5\" stroke-linecap=\"round\"><circle cx=\"32\" cy=\"32\" r=\"15\"/><path d=\"M32 7v12M32 45v12M7 32h12M45 32h12\"/></g><circle cx=\"32\" cy=\"32\" r=\"5\" fill=\"#b3402f\"/></g>\n        <path class=\"undo\" d=\"M17 24h19a12.5 12.5 0 0 1 0 25H23M27 13 16 24l11 11\" fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      </svg>", "fog": "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M2 12c5-8 15-8 20 0-5 8-15 8-20 0Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\"/><circle cx=\"12\" cy=\"12\" r=\"3.2\" fill=\"currentColor\"/></svg>", "build": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\"><g id=\"shovel\">\n          <path d=\"M12 56c2-14 10-20 20-20s18 6 20 20Z\" fill=\"#8d6745\" stroke=\"#3f2d20\" stroke-width=\"2\"/>\n          <path d=\"M27 56c0-7 2-10 5-10s5 3 5 10Z\" fill=\"#2c1d13\"/>\n          <path d=\"M46 7 26 31\" stroke=\"#a5713f\" stroke-width=\"5\" stroke-linecap=\"round\"/>\n          <path d=\"M29 24 34 28C32 37 24 41 17 41 17 34 21 26 29 24Z\" fill=\"#c9ced2\" stroke=\"#5f645f\" stroke-width=\"2\"/>\n        </g></svg>", "tunnel": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n        <g fill=\"none\" stroke-linecap=\"round\"><path d=\"M12 52c20 4 26-8 16-18S24 14 52 12\" stroke=\"#3f2d20\" stroke-width=\"17\"/><path d=\"M12 52c20 4 26-8 16-18S24 14 52 12\" stroke=\"#a5713f\" stroke-width=\"12.5\"/>\n        <path d=\"M12 52c20 4 26-8 16-18S24 14 52 12\" stroke=\"#f3dcae\" stroke-width=\"2.4\" stroke-dasharray=\"1 6\"/></g>\n      </svg>", "stairs": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n          <circle cx=\"32\" cy=\"32\" r=\"25\" fill=\"#2c1d13\" stroke=\"#3f2d20\" stroke-width=\"2\"/>\n          <path d=\"M9.6 21H22v8h10v8h10v8h11.4A25 25 0 0 1 9.6 21Z\" fill=\"#a5713f\"/>\n          <path d=\"M9.6 21H22v8h10v8h10v8h11.4\" fill=\"none\" stroke=\"#f3dcae\" stroke-width=\"3\" stroke-linejoin=\"round\"/>\n          <path d=\"M45 13v14M39.5 21.5l5.5 6 5.5-6\" fill=\"none\" stroke=\"#fff0c8\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n        </svg>", "fill": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n        <path d=\"M6 54C10 40 20 24 32 24s22 16 26 30Z\" fill=\"#6f4c31\" stroke=\"#3f2d20\" stroke-width=\"2\"/>\n        <g stroke=\"#3f2d20\" stroke-width=\"1.6\"><circle cx=\"24\" cy=\"44\" r=\"6.5\" fill=\"#a97b54\"/><circle cx=\"38\" cy=\"46\" r=\"7.5\" fill=\"#8a6142\"/><circle cx=\"33\" cy=\"33\" r=\"5.5\" fill=\"#b98d63\"/><circle cx=\"50\" cy=\"49\" r=\"4.5\" fill=\"#a97b54\"/><circle cx=\"14\" cy=\"50\" r=\"4\" fill=\"#b98d63\"/></g>\n        <path d=\"M32 3v11M26.5 9.5l5.5 6 5.5-6\" fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      </svg>", "fold": "<svg viewBox=\"0 0 64 64\" aria-hidden=\"true\">\n        <path d=\"M17 17 47 47M47 17 17 47\" fill=\"none\" stroke=\"#3f2d20\" stroke-width=\"9\" stroke-linecap=\"round\"/>\n      </svg>"};
