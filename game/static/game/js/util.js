export const TAU = Math.PI * 2;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, k) => a + (b - a) * k;

// Seeded generator (mulberry32): decor must be identical on every client.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return [canvas, canvas.getContext('2d')];
}

// Closed smooth curve through the middles of the outline's edges.
export function smooth(ctx, points) {
  const last = points[points.length - 1];
  ctx.moveTo((last[0] + points[0][0]) / 2, (last[1] + points[0][1]) / 2);
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  });
  ctx.closePath();
}

export function polyline(ctx, points) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

// Shaded ellipsoid. `light` is the direction of the light in the current frame,
// `gloss` the strength of the specular reflection.
export function ball(ctx, x, y, rx, ry, [bright, base, dark], { turn = 0, light = -2.2, gloss = 0 } = {}) {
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
export function softShadow(ctx, x, y, rx, ry, alpha = .5) {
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
export function outlineLimb(ctx, joints, widths) {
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
export function limb(ctx, joints, widths) {
  ctx.lineCap = 'round';
  for (let i = 1; i < joints.length; i++) {
    ctx.lineWidth = widths[i - 1];
    ctx.beginPath();
    ctx.moveTo(...joints[i - 1]);
    ctx.lineTo(...joints[i]);
    ctx.stroke();
  }
}
