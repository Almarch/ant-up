import { TAU, ball, canvasOf, clamp, lerp, polyline, rng } from './util.js';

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
export function leaf(ctx, x, y, angle, length, tone, fold = 1, gone = 0) {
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

export function bushSprite({ radius, seed }) {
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

export const LYING = 3;   // a leaf of more pieces than that is a large one, lying at the foot of a rosette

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
export function rosetteSprite({ radius, seed, kind, leaves, stage = 3 }) {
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

export const plantSprite = (plant) => (plant.kind === 'bush' ? bushSprite(plant) : rosetteSprite(plant));

// ---------------------------------------------------------------- inside a plant

const STEM = 15;   // half thickness of the stem of a rosette

/** Half thickness of a branch: thinner away from the stem. */
export function branchHalf(x, stemX) {
  if (Math.abs(x - stemX) <= STEM) return STEM;
  return lerp(12, 4, clamp(Math.abs(x - stemX) / 1100, 0, 1));
}

/** Outline of a leaf, to point at it. */
export function traceLeaf(ctx, { x, y, angle, length, fold, pieces, whole }, kind) {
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
export function onLeaf({ x, y, angle, length, fold, pieces, whole }, [px, py], kind) {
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

export function plantScene(layout) {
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
