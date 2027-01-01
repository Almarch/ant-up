import { drawSpider } from './critters.js';
import { TAU, ball, limb, polyline } from './util.js';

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
export function drawRemains(ctx, type, [x0, x1, y0, y1], x, y, turn, scale) {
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
export function drawDeadInsect(ctx, { type, sx, sy, angle, left, size: grown }, sun) {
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

export function drawInsect(ctx, unit, sun) {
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
