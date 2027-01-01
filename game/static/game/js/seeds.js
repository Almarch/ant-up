import { TAU, ball, limb, smooth } from './util.js';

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
export const FLAT = new Set(['clover', 'birch', 'spruce']);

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
export function drawItem(ctx, type, x, y, rotation, scale = 1, shadow = true, roll = 0) {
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
export function drawHusk(ctx, x, y, rotation, striped, light = -2.2 - rotation) {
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
