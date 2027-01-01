import { TAU, ball, limb, softShadow } from './util.js';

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
export const broodScale = (unit) => (isAmazon(unit) ? 1.4 : isThief(unit) ? 1 / 3 : 1);
/** Half the length of a brood. */
export const broodHalf = (unit) => ({ egg: 6, larva: 14, cocoon: 19, pupa: 18 })[unit.type.split('_').pop()] * broodScale(unit);

/** Pearly and slightly translucent: the germ shows through the shell. */
export function drawEgg(ctx, egg) {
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
export function drawLarva(ctx, larva, t) {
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
export function drawCocoon(ctx, cocoon) {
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
export function drawPupa(ctx, pupa) {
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
export function honeydewSpot(aphid) {
  const scale = APHID_SCALE[aphid.type];
  const x = -24 * scale;
  const y = aphid.up ? (feetOf(aphid) / scale - (aphid.type.endsWith('mealybug') ? 9.5 : 17)) * scale * mirrored(aphid) : 0;
  const c = Math.cos(aphid.angle);
  const s = Math.sin(aphid.angle);
  return [aphid.sx + x * c - y * s, aphid.sy + x * s + y * c];
}

export function drawHoneydew(ctx, aphid) {
  const r = feetOf(aphid) * .33 * Math.cbrt(aphid.ripeness);
  ball(ctx, ...honeydewSpot(aphid), r, r, ['rgba(255,253,240,.95)', 'rgba(255,232,170,.75)', 'rgba(196,140,50,.9)'], { gloss: 1 });
}

/** Aphid seen from above: on the ground, on a stem, or carried. */
export function drawAphidTop(ctx, aphid, t, sun) {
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
export function drawAphid(ctx, aphid, t) {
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
export function drawMealybug(ctx, bug, t) {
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
export function drawSpider(ctx, spider, t) {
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
