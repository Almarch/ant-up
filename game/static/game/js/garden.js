import { TAU, ball, canvasOf, lerp, polyline, rng } from './util.js';
import { drawUnit } from './units.js';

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
export function drawMeal(ctx, pit, ant, k, t) {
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
export function gardenGround(layout) {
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
