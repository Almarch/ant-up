// The heads of the three species, seen from the front, as under a macro lens. Centre of the head at (0, 0), about 200 high, mandibles down.
import { TAU, rng } from './util.js';

const HEADS = {
  dark: {
    shell: ['#a98a6c', '#5d412d', '#33211a', '#120a07'], gloss: '#ffe9cf', hair: '#e9cd9a',
    outline: [[0, -93], [34, -94], [66, -82], [84, -52], [88, -10], [82, 30], [66, 62], [44, 78], [0, 84]],
    eye: { x: 70, y: -12, rx: 13, ry: 21, tilt: .16, rings: 9 }, ocelli: true,
    socket: [25, 30], scape: [[25, 30], [72, 2], [112, -66]], funicle: [[112, -66], [138, -50], [162, -8], [158, 52]], joints: 11, girth: 6.5, club: 1.15,
    clypeus: [[0, 36], [26, 42], [50, 62], [40, 82], [0, 88]], mandible: 'teeth', hairs: 150, down: 1100,
  },
  amazon: {
    shell: ['#eea06a', '#b3481f', '#742510', '#2b0b05'], gloss: '#ffe3c4', hair: '#f2c27c',
    outline: [[0, -100], [32, -101], [58, -90], [75, -58], [79, -16], [75, 24], [62, 56], [42, 72], [0, 76]],
    eye: { x: 62, y: -14, rx: 14, ry: 23, tilt: .14, rings: 10 }, ocelli: true,
    socket: [21, 36], scape: [[21, 36], [66, 14], [100, -50]], funicle: [[100, -50], [132, -44], [160, -6], [164, 54]], joints: 11, girth: 6.5, club: 1.1,
    clypeus: [[0, 46], [22, 50], [42, 62], [34, 74], [0, 77]], mandible: 'sickle', hairs: 70, down: 700,
  },
  thief: {
    shell: ['#ffe9a6', '#e6ac3c', '#a86a17', '#4a2706'], gloss: '#fffbe6', hair: '#fff0bd',
    outline: [[0, -98], [30, -101], [56, -90], [69, -60], [73, -14], [70, 28], [58, 60], [40, 76], [0, 80]],
    eye: { x: 58, y: 8, rx: 4.6, ry: 5.6, tilt: 0, rings: 2 },
    socket: [17, 34], scape: [[17, 34], [58, 16], [84, -36]], funicle: [[84, -36], [108, -40], [134, -18], [146, 34]], joints: 9, girth: 6, club: 2.1,
    clypeus: [[0, 40], [15, 44], [30, 62], [24, 82], [0, 84]], mandible: 'small', hairs: 210, down: 0,
  },
};

const mirrored = (half) => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];

/** Smooth closed curve through points. */
function closed(points) {
  const path = new Path2D();
  const at = (i) => points[(i + points.length) % points.length];
  path.moveTo(...at(0));
  points.forEach((p, i) => {
    const [a, c, d] = [at(i - 1), at(i + 1), at(i + 2)];
    path.bezierCurveTo(p[0] + (c[0] - a[0]) / 6, p[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - p[0]) / 6, c[1] - (d[1] - p[1]) / 6, ...c);
  });
  path.closePath();
  return path;
}

const along = ([a, b, c, d], t) => [0, 1].map((i) => (d ? (1 - t) ** 3 * a[i] + 3 * t * (1 - t) ** 2 * b[i] + 3 * t * t * (1 - t) * c[i] + t ** 3 * d[i]
  : (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]));

function glow(ctx, x, y, rx, ry, color, alpha, turn = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(rx, ry);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(.35, `${color}88`);
  light.addColorStop(1, `${color}00`);
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

/** A piece of the shell: lit from the top left, dark and round at its edges, with a thin light from behind. */
function plate(ctx, path, [light, mid, dark, black], [x, y, r], inside) {
  const shade = ctx.createRadialGradient(x - r * .3, y - r * .45, r * .05, x, y, r * 1.15);
  shade.addColorStop(0, light);
  shade.addColorStop(.28, mid);
  shade.addColorStop(.72, dark);
  shade.addColorStop(1, black);
  ctx.fillStyle = shade;
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  inside?.();
  ctx.strokeStyle = black;
  for (let i = 9; i; i--) {
    ctx.globalAlpha = .1;
    ctx.lineWidth = i * r * .045;
    ctx.stroke(path);
  }
  ctx.globalAlpha = .5;
  ctx.strokeStyle = mid;
  ctx.lineWidth = r * .022;
  ctx.stroke(path);
  ctx.restore();
}

function hair(ctx, x, y, angle, size, color, alpha, width = .9) {
  const [tx, ty] = [x + Math.cos(angle) * size, y + Math.sin(angle) * size];
  const bend = size * .18;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - Math.sin(angle) * width / 2, y + Math.cos(angle) * width / 2);
  ctx.quadraticCurveTo((x + tx) / 2 - Math.sin(angle) * bend, (y + ty) / 2 + Math.cos(angle) * bend, tx, ty);
  ctx.quadraticCurveTo((x + tx) / 2 - Math.sin(angle) * (bend - width), (y + ty) / 2 + Math.cos(angle) * (bend - width), x + Math.sin(angle) * width / 2, y - Math.cos(angle) * width / 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function segment(ctx, [x0, y0], [x1, y1], r0, r1, head) {
  const [length, angle] = [Math.hypot(x1 - x0, y1 - y0), Math.atan2(y1 - y0, x1 - x0)];
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(angle);
  const path = new Path2D();
  path.moveTo(0, -r0 * .62);
  path.bezierCurveTo(length * .3, -r0, length * .6, -r1 * 1.15, length * .94, -r1 * .9);
  path.quadraticCurveTo(length * 1.05, 0, length * .94, r1 * .9);
  path.bezierCurveTo(length * .6, r1 * 1.15, length * .3, r0, 0, r0 * .62);
  path.closePath();
  const lit = -Math.sign(Math.cos(angle)) || -1;   // the light stays above
  const r = Math.max(r0, r1) * 1.1;
  const shade = ctx.createLinearGradient(0, lit * r, 0, -lit * r);
  const [light, mid, dark, black] = head.shell;
  [[0, dark], [.25, light], [.45, mid], [.8, dark], [1, black]].forEach(([at, color]) => shade.addColorStop(at, color));
  ctx.fillStyle = shade;
  ctx.fill(path);
  ctx.strokeStyle = black;
  ctx.lineWidth = .8;
  ctx.globalAlpha = .7;
  ctx.stroke(path);
  ctx.restore();
}

function antenna(ctx, head, random) {
  const { scape, funicle, joints, girth, club } = head;
  const down = (x, y, angle, r) => {
    for (let i = 0; i < 5; i++) {
      const side = random() < .5 ? -1 : 1;
      hair(ctx, x + (random() - .5) * 8 - Math.sin(angle) * r * side * .8, y + (random() - .5) * 8 + Math.cos(angle) * r * side * .8, angle + side * (.5 + random() * .4), 4 + random() * 5, head.hair, .55, .7);
    }
  };
  const steps = 7;
  for (let i = 0; i < steps; i++) {   // a single piece, drawn bit by bit
    const [a, b] = [along(scape, i / steps), along(scape, Math.min(1, (i + 1.25) / steps))];
    if (i === steps - 1 || !i) down(...a, Math.atan2(b[1] - a[1], b[0] - a[0]), girth * .6);
  }
  const path = new Path2D();
  const sides = [-1, 1].map((side) => Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const [[x, y], [nx, ny]] = [along(scape, t), along(scape, t + .01)];
    const angle = Math.atan2(ny - y, nx - x);
    const r = girth * (.5 + .42 * t);
    return [x - Math.sin(angle) * r * side, y + Math.cos(angle) * r * side];
  }));
  [...sides[0], ...sides[1].reverse()].forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p)));
  path.closePath();
  const [[x0, y0], , [x1, y1]] = scape;
  const [nx, ny] = [(y1 - y0), -(x1 - x0)].map((v) => v / Math.hypot(x1 - x0, y1 - y0) * girth * 2.2);
  const [cx, cy] = along(scape, .5);
  const [light, mid, dark, black] = head.shell;
  const shade = ctx.createLinearGradient(cx + nx, cy + ny, cx - nx, cy - ny);
  [[0, dark], [.38, light], [.52, mid], [.75, dark], [1, black]].forEach(([at, color]) => shade.addColorStop(at, color));
  ctx.lineJoin = 'round';
  ctx.fillStyle = shade;
  ctx.fill(path);
  ctx.strokeStyle = black;
  ctx.lineWidth = .9;
  ctx.stroke(path);
  for (let i = 0; i < 12; i++) down(...along(scape, .1 + i / 13), Math.atan2(y1 - y0, x1 - x0), girth * .8);
  for (let i = joints - 1; i >= 0; i--) {
    const wide = club > 2 ? (i >= joints - 2 ? club : 1) : 1 + (club - 1) * i / joints + .15 * (i / joints);
    // The last joint is the longest, and the two joints of a club make up half of the funicle.
    const span = (k) => (club > 2 ? (k <= joints - 2 ? k / (joints - 2) * .52 : .52 + (k - joints + 2) * .24) : Math.min(1, k / (joints + .5) + (k === joints ? .05 : 0)));
    const [a, b] = [along(funicle, span(i)), along(funicle, span(i + 1))];
    segment(ctx, a, b, girth * .62 * wide, girth * .78 * wide * (i === joints - 1 ? .6 : 1), head);
    down(...b, Math.atan2(b[1] - a[1], b[0] - a[0]), girth * .7 * wide);
  }
}

function eye(ctx, { x, y, rx, ry, tilt, rings }, random) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const rim = new Path2D();
  rim.ellipse(0, 0, rx * 1.16, ry * 1.12, 0, 0, TAU);
  ctx.fillStyle = '#0006';
  ctx.fill(rim);
  const ball = new Path2D();
  ball.ellipse(0, 0, rx, ry, 0, 0, TAU);
  const shade = ctx.createRadialGradient(-rx * .3, -ry * .4, 0, 0, 0, ry * 1.1);
  [[0, '#6f6460'], [.3, '#2b2423'], [1, '#050404']].forEach(([at, color]) => shade.addColorStop(at, color));
  ctx.fillStyle = shade;
  ctx.fill(ball);
  ctx.save();
  ctx.clip(ball);
  const step = rx / rings;
  for (let row = -Math.ceil(ry / step); row * step < ry; row++) {
    for (let column = -rings - 1; column <= rings; column++) {
      const [fx, fy] = [(column + (row & 1) / 2) * step * 1.05, row * step * .92];
      const edge = Math.hypot(fx / rx, fy / ry);
      if (edge > 1.05) continue;
      const lit = Math.max(0, 1 - Math.hypot(fx / rx + .35, fy / ry + .45) / 1.1);
      ctx.fillStyle = `rgba(${150 + 90 * lit}, ${140 + 85 * lit}, ${135 + 85 * lit}, ${.1 + .5 * lit + random() * .05})`;
      ctx.beginPath();
      ctx.arc(fx - step * .1, fy - step * .1, step * .33, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
  glow(ctx, -rx * .35, -ry * .45, rx * .5, ry * .32, '#ffffff', .75);
  ctx.restore();
}

/** The right one, as we see it. Drawn from the joint at the corner of the mouth. */
function mandible(ctx, head) {
  const shell = head.mandible === 'sickle' ? ['#d98a50', '#8a3315', '#4a1508', '#170502'] : head.shell;
  if (head.mandible === 'sickle') {
    const blade = new Path2D();
    blade.moveTo(50, 50);
    blade.bezierCurveTo(74, 74, 76, 118, 42, 148);
    blade.bezierCurveTo(24, 163, 0, 170, -26, 168);
    blade.bezierCurveTo(0, 160, 18, 148, 31, 132);
    blade.bezierCurveTo(48, 110, 46, 88, 26, 72);
    blade.closePath();
    plate(ctx, blade, shell, [46, 100, 62], () => {
      ctx.strokeStyle = '#ffd9ad';
      ctx.lineCap = 'round';
      for (const [width, alpha] of [[7, .1], [4, .16], [1.8, .5]]) {
        [ctx.lineWidth, ctx.globalAlpha] = [width, alpha];
        ctx.beginPath();
        ctx.moveTo(56, 70);
        ctx.bezierCurveTo(68, 98, 58, 126, 32, 146);
        ctx.stroke();
      }
    });
    ctx.fillStyle = '#1b0602';
    for (let i = 0; i < 22; i++) {   // hardly any teeth: a saw, as fine as can be
      const t = .1 + i / 26;
      const [x, y] = along([[26, 72], [46, 88], [48, 110], [31, 132]], t);
      ctx.beginPath();
      ctx.arc(x - .4, y, .9, 0, TAU);
      ctx.fill();
    }
    return;
  }
  const small = head.mandible === 'small';
  const [wide, low, teeth] = small ? [42, 122, 4] : [60, 132, 7];
  const edge = Array.from({ length: teeth * 2 + 1 }, (_, i) => {
    const t = i / (teeth * 2);
    const out = i % 2 ? 0 : 7 - 2.5 * (1 - t);   // from the tip, the longest tooth, to the base
    return [-2 - out * .9 + (1 - t) * 7 - t * 2, 88 + (low - 88) * t + (i % 2 ? -2 : 1)];
  });
  const jaw = new Path2D();
  jaw.moveTo(wide - 10, small ? 62 : 58);
  jaw.bezierCurveTo(wide + 9, small ? 80 : 78, wide + 1, low - 16, small ? 10 : 16, low + 1);
  jaw.quadraticCurveTo(4, low + 6, ...edge.at(-1));
  edge.slice(0, -1).reverse().forEach((p) => jaw.lineTo(...p));
  jaw.lineTo(wide - 24, 74);
  jaw.closePath();
  plate(ctx, jaw, shell, [wide * .5, 100, small ? 40 : 54], () => {
    ctx.strokeStyle = shell[3];
    for (let i = 0; i < 9; i++) {   // furrows
      ctx.globalAlpha = .2;
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(wide - 6 - i * 4, 70);
      ctx.quadraticCurveTo(wide + 2 - i * 5, 98, 20 - i * 2, low);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    glow(ctx, wide * .62, 92, 9, 20, head.gloss, .45, .5);
  });
  ctx.strokeStyle = '#1a0a04';
  ctx.globalAlpha = .75;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  edge.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function drawHead(ctx, species) {
  const head = HEADS[species];
  const random = rng(species.length * 97 + 5);
  const both = (draw) => [1, -1].forEach((side) => {
    ctx.save();
    ctx.scale(side, 1);
    draw(side);
    ctx.restore();
  });
  const shell = closed(mirrored(head.outline));
  both(() => mandible(ctx, head));
  plate(ctx, shell, head.shell, [0, -8, 108], () => {
    for (let i = 0; i < 2600; i++) {   // the grain of the shell
      const [x, y] = [(random() * 2 - 1) * 92, random() * 190 - 102];
      ctx.globalAlpha = .05 + random() * .09;
      ctx.strokeStyle = random() < .5 ? head.shell[3] : head.shell[0];
      ctx.lineWidth = .6;
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + random() * 2, random() * TAU, random() * TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    glow(ctx, -30, -56, 42, 26, head.gloss, .5, -.45);
    glow(ctx, -24, -62, 16, 8, '#ffffff', .55, -.4);
    glow(ctx, 38, -50, 30, 30, head.gloss, .16);
    both(() => {   // cheeks, and the hollow where the antenna turns
      glow(ctx, 58, 36, 20, 26, head.gloss, .14);
      glow(ctx, head.socket[0] + 5, head.socket[1] - 6, 20, 18, head.shell[3], .85);
    });
    ctx.strokeStyle = head.shell[3];
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = .5;
    ctx.beginPath();   // from the forehead to the mouth
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 30);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let i = 0; i < head.down; i++) {   // a short silky down, combed toward the mouth
      const [x, y] = [(random() * 2 - 1) * 88, random() * 180 - 95];
      hair(ctx, x, y, Math.PI / 2 - x * .008 + (random() - .5) * .5, 4 + random() * 4, head.hair, .1 + random() * .16, .7);
    }
  });
  const shield = closed(mirrored(head.clypeus));
  plate(ctx, shield, head.shell, [0, 64, 46], () => {
    glow(ctx, -8, 56, 20, 12, head.gloss, .55);
    glow(ctx, -6, 53, 8, 4, '#ffffff', .5);
  });
  if (head.ocelli) {
    for (const [x, y] of [[0, -60], [-10, -72], [10, -72]]) {
      ctx.fillStyle = '#0a0605';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, TAU);
      ctx.fill();
      glow(ctx, x - .8, y - .9, 1.5, 1.5, '#ffffff', .9);
    }
  }
  both(() => eye(ctx, head.eye, random));
  for (let i = 0; i < head.hairs; i++) {
    const t = random() * TAU;
    const reach = Math.sqrt(random());
    const [x, y] = [Math.cos(t) * 78 * reach, Math.sin(t) * 88 * reach - 8];
    if (reach > .55 || species === 'thief') hair(ctx, x, y, Math.atan2(y + 8, x) + (random() - .5) * .5, 10 + random() * 14, head.hair, .35 + random() * .4);
  }
  for (let i = 0; i < 16; i++) {   // over the mouth
    const x = -32 + i * 4.3;
    hair(ctx, x, 80 - Math.abs(x) * .22, Math.PI / 2 - x * .01, 16 + random() * 12, head.hair, .7);
  }
  both(() => {
    const [x, y] = head.socket;
    const lobe = new Path2D();
    lobe.ellipse(x - 1, y + 1, 9.5, 8, -.5, 0, TAU);
    plate(ctx, lobe, head.shell, [x - 2, y - 1, 10]);
    antenna(ctx, head, random);
  });
}
