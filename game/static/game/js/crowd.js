// Bodies take room: ants step aside for each other, and jostle the brood, the seeds and the clods, that roll a little and come back.
// For the eye only: the server knows where everything lies, and these shifts stay small.
import { bodyOf } from './ants.js';
import { TAU, clamp } from './util.js';

const MARGIN = 1.15;    // room between two ants that cross
const FORESEE = 40;     // distance at which they start to step aside
const HASTE = 260;      // px/s, fastest push
const SPRING = 45;      // of the rocking, and how fast it dies out
const DAMPING = 3.2;

// Discs along a body of a given half length and half width, as [place along it, radius].
const discs = ([long, wide]) => (long - wide > 2 ? [[wide - long, wide], [0, wide], [long - wide, wide]] : [[0, (long + wide) / 2]]);

/** Shifts the units that would overlap. `confine(unit, radius)` keeps a shifted unit between the walls. */
export function crowd(units, types, dt, confine) {
  const bodies = [];
  for (const unit of units) {
    const { category, body, grindable } = types[unit.type];
    const ant = category === 'ant';
    const rushes = unit.type === 'silverfish';   // it shoves its way through
    if (!ant && !rushes && category !== 'brood' && !grindable && unit.type !== 'soil' || unit.carrier || unit.hanging || unit.up || unit.flies || unit.left) continue;
    unit.ox ??= 0;
    unit.oy ??= 0;
    const shape = ant ? bodyOf(unit) : discs(body);
    const tail = Math.min(...shape.map(([x, r]) => x - r));
    const front = Math.max(...shape.map(([x, r]) => x + r));
    const pace = unit.moving ? unit.speed : 0;
    bodies.push({
      unit, ant, rushes, shape, cos: Math.cos(unit.angle), sin: Math.sin(unit.angle), pace, aside: [0, 0, 0, 0],
      middle: (front + tail) / 2, long: (front - tail) / 2, wide: Math.max(...shape.map(([, r]) => r)), range: Math.max(front, -tail),
      // Whoever fights, feeds or grinds stays where it is.
      fixed: Boolean(ant && (unit.partner || unit.strikes) || unit.chewed),
    });
  }
  const pairs = [];
  bodies.forEach((a, i) => {
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (Math.max(a.wide, b.wide) > 2.2 * Math.min(a.wide, b.wide) && (a.ant || a.rushes) && (b.ant || b.rushes)) continue;   // thief ants pass between the legs of the others
      const reach = a.range + b.range + (a.ant && b.ant ? FORESEE : 8);
      if (Math.abs(a.unit.x0 - b.unit.x0) < reach && Math.abs(a.unit.y0 - b.unit.y0) < reach) pairs.push([a, b]);
    }
  });

  for (const [a, b] of pairs) if (a.ant && b.ant && (a.pace || b.pace)) stepAside(a, b);
  for (const body of bodies) {
    const { unit, aside, ant, pace, fixed } = body;
    const k = 1 - Math.exp(-dt * (pace || fixed ? 6 : ant ? 1.5 : .7));
    unit.ox += (aside[0] + aside[1] - unit.ox) * k;
    unit.oy += (aside[2] + aside[3] - unit.oy) * k;
    confine(unit, body.wide);
  }
  // A walking ant makes its way: the others are pushed, the lighter the further. Two that walk share what the walls denied them.
  const ease = (body) => (body.fixed ? 0 : body.ant || body.rushes ? (body.pace || body.rushes ? .03 : 1) / body.wide ** 2 : 1);
  for (let round = 0; round < 3; round++) {
    for (const [a, b] of pairs) {
      const [ka, kb] = [ease(a), ease(b)];
      const hit = ka + kb && overlap(a, b);
      if (!hit) continue;
      const push = Math.min(hit.depth, HASTE * dt) / (ka + kb);
      for (const [body, k] of [[a, -ka], [b, kb]]) {
        if (!k) continue;
        body.unit.ox += hit.nx * push * k;
        body.unit.oy += hit.ny * push * k;
        confine(body.unit, body.wide);
      }
    }
  }
  for (const { unit } of bodies) {
    unit.sx += unit.ox;
    unit.sy += unit.oy;
  }
}

// Each one keeps to its right, unless they already walk well apart.
function stepAside(a, b) {
  const centre = ({ unit, cos, sin, middle }) => [unit.x0 + cos * middle, unit.y0 + sin * middle];
  const extent = (body, x, y) => Math.hypot(body.long * (body.cos * x + body.sin * y), body.wide * (body.cos * y - body.sin * x));
  let ux = a.cos * a.pace - b.cos * b.pace;
  let uy = a.sin * a.pace - b.sin * b.pace;
  const speed = Math.hypot(ux, uy);
  const walker = a.pace ? a : b;
  [ux, uy] = speed > 8 ? [ux / speed, uy / speed] : [walker.cos, walker.sin];
  const [ax, ay] = centre(a);
  const [bx, by] = centre(b);
  const ramp = clamp(1 - (Math.abs((bx - ax) * ux + (by - ay) * uy) - extent(a, ux, uy) - extent(b, ux, uy)) / FORESEE, 0, 1);
  if (!ramp) return;
  const apart = (by - ay) * ux - (bx - ax) * uy;
  const need = (extent(a, -uy, ux) + extent(b, -uy, ux)) * MARGIN;
  const side = apart > need / 2 ? 1 : -1;
  const shift = ramp * Math.max(0, need - side * apart) * side;
  const share = [a, b].map((body) => Boolean(body.pace) && !body.fixed);
  const each = shift / (share[0] + share[1] || 1);
  [[a, -each], [b, each]].forEach(([body, d], i) => {
    if (!share[i]) return;
    // The widest step to each side: meeting a whole file takes no more than meeting one.
    const { aside } = body;
    body.aside = [Math.min(aside[0], -uy * d), Math.max(aside[1], -uy * d), Math.min(aside[2], ux * d), Math.max(aside[3], ux * d)];
  });
}

// Direction of a shift, or any when they lie right on top of each other.
function away(x, y, a, b) {
  const d = Math.hypot(x, y);
  const any = a.unit.phase + b.unit.phase;
  return d > .01 ? [x / d, y / d] : [Math.cos(any), Math.sin(any)];
}

function overlap(a, b) {
  const [dx, dy] = [b.unit.x0 + b.unit.ox - a.unit.x0 - a.unit.ox, b.unit.y0 + b.unit.oy - a.unit.y0 - a.unit.oy];
  const apart = a.pace || b.pace ? null : away(dx + b.cos * b.middle - a.cos * a.middle, dy + b.sin * b.middle - a.sin * a.middle, a, b);
  let hit = null;
  for (const [p, r] of a.shape) {
    for (const [q, s] of b.shape) {
      const x = dx + b.cos * q - a.cos * p;
      const y = dy + b.sin * q - a.sin * p;
      const d = Math.hypot(x, y);
      const depth = r + s - d;
      if (depth <= 0) continue;
      if (apart) {
        // At rest, two crossed bodies leave by the same side all along.
        const along = x * apart[0] + y * apart[1];
        const way = Math.sqrt((r + s) ** 2 - d * d + along * along) - along;
        if (way > (hit?.depth || 0)) hit = { depth: way, nx: apart[0], ny: apart[1] };
      } else if (depth > (hit?.depth || 0)) {
        const [nx, ny] = away(x, y, a, b);
        hit = { depth, nx, ny };
      }
    }
  }
  const rusher = [a, b].find((body) => body.rushes && body.pace);
  if (hit && rusher) {
    // Out of its way, to the side: nobody is driven along.
    const side = dy * rusher.cos - dx * rusher.sin < 0 ? -1 : 1;
    [hit.nx, hit.ny] = [-rusher.sin * side, rusher.cos * side];
  }
  return hit;
}

/** Rolls a brood, a seed or a clod on its long axis: `roll`, in radians. It rocks when it is put down or pushed, and then settles. What is `flat` never turns over. */
export function rock(unit, width, flat, dt) {
  const across = (unit.oy || 0) * Math.cos(unit.angle) - (unit.ox || 0) * Math.sin(unit.angle);
  const pushed = across - (unit.across ?? across);
  unit.across = across;
  unit.sway ??= 0;
  unit.swing ??= 0;
  if (unit.wasHeld && !unit.carrier) unit.swing += unit.phase % 2 ? 3 : -3;
  unit.wasHeld = Boolean(unit.carrier);
  unit.swing += clamp(pushed, -2, 2) * .5 - (SPRING * unit.sway + DAMPING * unit.swing) * dt;
  unit.sway = clamp(unit.sway + unit.swing * dt, -.6, .6);
  unit.roll = unit.carrier ? 0 : unit.sway + (flat ? 0 : across / width % TAU);
}
