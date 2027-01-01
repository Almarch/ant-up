import { TAU, ball, canvasOf, limb, polyline, rng, smooth, softShadow } from './util.js';
import { drawHusk, drawItem } from './seeds.js';
import { drawRemains } from './insects.js';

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
export function carve(rooms, tunnels, portals) {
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

export const FADED = 'grayscale(.8) brightness(.42)';

/** Where nobody is now. */
export function faded(source) {
  const [canvas, ctx] = canvasOf(source.width, source.height);
  ctx.filter = FADED;
  ctx.drawImage(source, 0, 0);
  return canvas;
}

/** The same nest, dark except for the rooms and galleries in sight. */
export function shroud(nest, rooms, tunnels, dark) {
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
export function rootAt([[bx, by], [, ty]], k) {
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
export function rubble(room, [cx, cy, crx, cry]) {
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
export function drawRubble(ctx, x, y, angle) {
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
