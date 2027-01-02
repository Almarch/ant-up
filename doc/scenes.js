// Living illustrations of the wiki, drawn with the code of the game, copied in game.js.
const { TAU, canvasOf, polyline, rng } = Game.util;
const { drawAcid, drawCrumbs, leafAngle, muzzle } = Game.ants;
const { drawUnit } = Game.units;
const { drawItem } = Game.seeds;
const { drawMeal, gardenGround } = Game.garden;
const { branchHalf, leaf, plantScene, plantSprite } = Game.plants;
const { carve, drawRubble, rootAt } = Game.anthill;
const { growFungus } = Game.fungus;

const CATEGORIES = [
  [/^((amazon_)?(egg|larva|cocoon)|thief_(egg|larva|pupa))$/, 'brood'], [/aphid$|mealybug$/, 'aphid'], [/^(worker|major|queen|honeypot|prince|amazon_|thief_)/, 'ant'], [/^zombie_/, 'fungus'], [/^spider$/, 'spider'],
  [/^dead_|^(daisy|dandelion|grass|clover|birch|spruce|leaf_piece|mash|bread|fungus|insect_piece|husk|soil)$/, 'item'],
];
const categoryOf = (type) => CATEGORIES.find(([pattern]) => pattern.test(type))?.[1] || 'insect';

const garden = gardenGround({ width: 40000, height: 4000, rocks: [], antlions: [], portals: [] });
const pit = { x: 1000, y: 1000, radius: 130, seed: 3 };
const hole = { x: 850, y: 1000, radius: 48, label: 'Enter the anthill', target: { kind: 'interior' } };
const doorstep = gardenGround({ width: 2000, height: 2000, rocks: [], antlions: [], portals: [hole] });
const sand = gardenGround({ width: 2000, height: 2000, rocks: [], antlions: [pit], portals: [] });
const earth = canvasOf(600, 600);
const grain = rng(5);
earth[1].fillStyle = '#8d6745';
earth[1].fillRect(0, 0, 600, 600);
for (let i = 0; i < 3000; i++) {
  earth[1].fillStyle = grain() > .5 ? 'rgba(255,230,186,.2)' : 'rgba(36,18,6,.22)';
  earth[1].fillRect(grain() * 598, grain() * 598, 1 + grain() * 2.5, 1 + grain() * 2);
}

const gallery = carve([], [[[0, 1000], [1400, 1000]]], []);

let dandelion;   // drawn once, by the only page that shows its stem
let bush;        // the same, for the inside of a bush
let site;        // and for a gallery that is being dug

/** Height of the branch of that bush. Its stem is at x = 400, out of sight. */
const bough = (x) => 1022 - (x - 1000) * .1 - (x - 1000) ** 2 * .00015;

const GROUNDS = {
  garden: (ctx, rect) => garden(ctx, rect, 1),
  pit: (ctx, rect) => sand(ctx, rect, 1),
  burrow: (ctx, rect) => doorstep(ctx, rect, 1),
  nest: (ctx, rect) => {
    ctx.fillStyle = ctx.createPattern(earth[0], 'repeat');
    ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
  },
  // The same stretch over and over, every other one mirrored so that they join.
  gallery: (ctx, rect) => {
    ctx.fillStyle = '#2c1d13';
    ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    for (let i = Math.floor(rect.x0 / 1000); i * 1000 < rect.x1; i++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * 1000, rect.y0, 1000.5, rect.y1 - rect.y0);
      ctx.clip();
      ctx.translate((i + i % 2) * 1000, 0);
      if (i % 2) ctx.scale(-1, 1);
      ctx.drawImage(gallery.canvas, gallery.x - 200, gallery.y, gallery.width, gallery.height);
      ctx.restore();
    }
    // Lit up: the ant is as dark as the earth.
    ctx.globalCompositeOperation = 'color-dodge';
    ctx.fillStyle = '#858585';
    ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    ctx.globalCompositeOperation = 'source-over';
  },
  // Profile of a branch, its upper side at y = 1000.
  branch: (ctx, rect) => {
    const air = ctx.createLinearGradient(0, rect.y0, 0, rect.y1);
    air.addColorStop(0, '#a9c987');
    air.addColorStop(1, '#4b7a40');
    ctx.fillStyle = air;
    ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    for (const [y, width, color] of [[1010, 20, '#35542a'], [1007, 12, '#5d8443'], [1004, 6, '#86ad5e'], [1002, 2, '#c4dd97']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      polyline(ctx, [[rect.x0, y], [rect.x1, y]]);
      ctx.stroke();
    }
  },
  // A root that hangs in the dark, its middle at x = 1000.
  root: (ctx, rect) => {
    GROUNDS.nest(ctx, rect);
    ctx.fillStyle = 'rgba(30,14,5,.65)';
    ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    ctx.lineCap = 'round';
    for (let y = Math.ceil(rect.y0 / 5) * 5; y < rect.y1; y += 5) {
      // Rootlets, on either side.
      const lean = Math.sin(y * 1.7);
      const side = lean < 0 ? -1 : 1;
      ctx.strokeStyle = '#a98353';
      ctx.lineWidth = .5;
      ctx.beginPath();
      ctx.moveTo(1000 + side * 4, y);
      ctx.quadraticCurveTo(1000 + side * 10, y + 1, 1000 + side * (12 + 5 * Math.abs(lean)), y + 6 + 3 * lean);
      ctx.stroke();
    }
    const bark = ctx.createLinearGradient(995.5, 0, 1004.5, 0);
    bark.addColorStop(0, '#ecd6aa');
    bark.addColorStop(.45, '#c69f6b');
    bark.addColorStop(1, '#6d4a28');
    ctx.fillStyle = bark;
    ctx.fillRect(995.5, rect.y0, 9, rect.y1 - rect.y0);
    ctx.strokeStyle = 'rgba(84,50,22,.45)';
    ctx.lineWidth = .35;
    for (let y = Math.ceil(rect.y0 / 2.5) * 2.5; y < rect.y1; y += 2.5) {
      const lean = Math.sin(y * 3.1);
      ctx.beginPath();
      ctx.moveTo(997.5 + lean * 1.5, y);
      ctx.quadraticCurveTo(999.5 + lean * 1.5, y + .8, 1001.5 + lean * 1.5, y + lean * .4);
      ctx.stroke();
    }
  },
  // Inside of a dandelion, its stem at x = 1000, halfway up: the aphids stay away from the flower.
  stem: (ctx) => {
    if (!dandelion) {
      const [canvas, c] = canvasOf(1500, 1200);
      dandelion = canvas;
      c.scale(2.5, 2.5);
      c.translate(-150, -820);
      plantScene({ width: 900, height: 1600, plant: { kind: 'dandelion', seed: 4, stemX: 450, stemTop: 720, stemFoot: 1500, leaves: [] } })(c);
    }
    ctx.drawImage(dandelion, 700, 760, 600, 480);
  },
  bush: (ctx) => {
    if (!bush) {
      const [canvas, c] = canvasOf(1250, 730);
      bush = canvas;
      c.scale(2.6, 2.6);
      c.translate(-460, -460);
      const random = rng(8);
      const line = Array.from({ length: 41 }, (_, i) => [100 + i * 30, bough(400 + i * 30) - 400]);
      // As they grow in the game: some hang below the branch, others stand behind it. Many are already gnawed.
      const leaves = line.slice(3).filter((_, i) => i % 2).flatMap(([x, y], i) => [
        { x, y: y + 3, angle: .75 + random() * .4, length: 95 + random() * 55, tone: 1.6 + random() * 1.6, fold: .75 + random() * .3, pieces: [2, 3, 1, 3][i % 4] },
        { x, y: y - 3, angle: -.7 - random() * .5, length: 80 + random() * 50, tone: .4 + random() * 1.2, fold: .7 + random() * .3, pieces: [3, 3, 1, 3, 2][i % 5] },
      ]);
      plantScene({ width: 1400, height: 1100, plant: { kind: 'bush', seed: 4, stemX: 100, stemTop: 100, stemFoot: 1000, branches: [line], leaves } })(c, { x0: 0, x1: 1400, y0: 0, y1: 1100 });
    }
    ctx.drawImage(bush, 760, 860, 1250 / 2.6, 730 / 2.6);
  },
  // A gallery out of a hatchery whose wall is at x = 900, dug up to the heap; the rest is a sketch, as in the game.
  site: (ctx, rect) => {
    if (!site) {
      const room = Game.rooms.hatchery;
      const [x, y] = [900 - room.rx, 1000];
      site = carve([{ ...room, x, y, outline: room.outline.map(([px, py]) => [px + x - room.x, py + y - room.y]) }], [], []);
    }
    ctx.fillStyle = '#2c1d13';
    ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#6d4d33';
    ctx.lineWidth = 74;
    ctx.beginPath();
    polyline(ctx, [[880, 1000], [1095, 1000]]);
    ctx.stroke();
    ctx.drawImage(site.canvas, site.x, site.y, site.width, site.height);
    ctx.strokeStyle = 'rgba(255,240,200,.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 11]);
    ctx.beginPath();
    for (const wall of [963, 1037]) polyline(ctx, [[900, wall], [rect.x1, wall]]);
    ctx.stroke();
    ctx.restore();
    drawRubble(ctx, 1110, 1000, 0);
  },
};

const visible = new Set();
const watch = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) visible.add(target);
    else visible.delete(target);
  }
}, { rootMargin: '80px' });

const scenes = new Map();
for (const figure of document.querySelectorAll('[data-scene]')) {
  const { ground = 'garden', zoom = 1, rise = 0, far = 0, units } = JSON.parse(figure.dataset.scene);
  const canvas = figure.querySelector('canvas');
  scenes.set(canvas, {
    ground, zoom, rise, far,
    frame: figure.closest('.full') ? 736 : figure.closest('.square') ? 620 : figure.closest('.large') ? 400 : 236,   // the width it is meant for: smaller figures show as much, from further away
    units: units.map(({ dx = 0, dy = 0, ...unit }, i) => ({
      id: i + 1, phase: 7 + i * 13, angle: 0, stride: 0, honeydew: 0, ripeness: 0, moving: false, dx, dy, category: categoryOf(unit.type), ...unit,
    })),
  });
  watch.observe(canvas);
}

function paint(canvas, scene, t, dt) {
  const ratio = Math.min(devicePixelRatio, 2);
  const [width, height] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(width * ratio)) [canvas.width, canvas.height] = [width * ratio, height * ratio];
  const ctx = canvas.getContext('2d');
  // The first one leads: the ground passes under it.
  const [first] = scene.units;
  if (first.feasts) {
    // Half a second to the next aphid, then a stop of one second to devour it.
    first.beat = t / 1000 % 1.5;
    first.moving = first.beat < .5;
    first.strikes = first.moving ? null : 'melee';
    scene.far = (Math.floor(t / 1500) + Math.min(1, first.beat * 2)) * 30;
  } else if (first.grazes) {
    // As in the game: ten minutes on each third of a leaf, then a step of 33 px at 25 px/s. The page opens on a leaf already started.
    const thirds = t / 600000 + .5;
    const step = Math.min(1, thirds % 1 * 600 * .75);
    first.moving = step < 1;
    first.eating = !first.moving;
    scene.far = (Math.floor(thirds) + step - 1) * 100 / 3 - 12;
  } else if (first.moving && !first.side && !first.walks && !first.roams && !first.files && !first.falls && !first.hauls && !first.raids) scene.far += (first.speed || 60) * dt * (Math.cos(first.angle) < 0 ? -1 : 1);
  const zoom = scene.zoom * Math.min(1, width / scene.frame);
  const [halfW, halfH] = [width / 2 / zoom, height / 2 / zoom];
  // The hole stays at the left edge, whatever the width: all the rest is for the file.
  const x = scene.ground === 'burrow' ? hole.x + halfW - 58 : 1000 + scene.far % 30000;
  const rect = { x0: x - halfW, x1: x + halfW, y0: 1000 - halfH * 1.5, y1: 1000 + halfH * 2.2 };
  const k = zoom * ratio;
  ctx.setTransform(k, 0, 0, k, canvas.width / 2 - x * k, canvas.height / 2 - 1000 * k);
  if (scene.ground === 'branch') ctx.translate(0, halfH * (.45 - scene.rise));
  ctx.save();
  GROUNDS[scene.ground](ctx, rect);
  if (scene.ground === 'gallery') {
    // The front wall hides what goes behind it.
    ctx.beginPath();
    ctx.rect(rect.x0, rect.y0, rect.x1 - rect.x0, 1034.5 - rect.y0);
    ctx.clip();
  }
  for (const unit of scene.units) {
    if (unit.side) {
      // Comes from its side, mouth to mouth for 1.2 s as in the game, then turns back.
      const beat = t / 1000 % 5;
      unit.partner = beat > 1.6 && beat < 2.8;
      unit.moving = !unit.partner;
      unit.dx = unit.side * (20 + 85 * Math.max(0, 1.6 - beat, beat - 3.2));
      unit.angle = (unit.side < 0 ? 0 : Math.PI) + Math.PI * Math.min(1, Math.max(0, (beat - 2.8) / .4));
    }
    if (unit.walks) {
      // Along the branch, `walks` px ahead of the others, from one side of the picture to the other, again and again:
      // on it toward the stem, `under` it the other way.
      unit.back = !unit.under;
      unit.dx = (unit.under ? -1 : 1) * (230 - (t / 1000 * unit.speed + unit.walks) % 460);
    }
    // At random, no further than `roams` px from the middle.
    if (unit.roams) roam(unit, { room: { rx: unit.roams[0], ry: unit.roams[1] }, free: () => true }, dt);
    if (unit.hauls) {
      // Out with its load, back without it. The third number, from 0 to 2, sets it ahead of the others.
      const [near, far, ahead = 0] = unit.hauls;
      const k = (t / 1000 * unit.speed / Math.abs(far - near) + ahead) % 2;
      Object.assign(unit, { dx: k < 1 ? far - k * (far - near) : near + (k - 1) * (far - near), angle: k < 1 === far > near ? Math.PI : 0, loaded: k < 1 });
    }
    if (unit.raids) {
      // Out of the burrow and away, `raids` px ahead of the others, again and again.
      const far = (t / 1000 * unit.speed + unit.raids) % 576;
      Object.assign(unit, { dx: hole.x - x + far, dy: Math.sin(far / 90) * 14, angle: Math.atan(Math.cos(far / 90) * 14 / 90), fade: Math.min(1, far / 45) });
    }
    // Walks into the pit for 2 s, is devoured, and another one comes after a while.
    const fall = unit.falls && t / 1000 % 8;
    if (unit.falls) unit.dx = Math.min(fall, 2) * unit.speed - 250;
    // In file along the stem, `files` px ahead of the others, again and again.
    if (unit.files) unit.dy = Math.sin(unit.angle) * ((t / 1000 * unit.speed + unit.files) % 380 - 190);
    unit.sx = unit.x0 = x + unit.dx;
    unit.sy = unit.y0 = 1000 + unit.dy;
    if (fall > 2) {
      if (fall < 6) drawMeal(ctx, pit, unit, (fall - 2) / 4, t);
      continue;
    }
    if (unit.held) {
      // In the mandibles of the one listed just before it, or `held` px ahead of its centre if it is larger than its thief.
      const bearer = scene.units[unit.id - 2];
      bearer.laden = !bearer.hauls || bearer.loaded;
      if (!bearer.laden) continue;
      const reach = unit.held === true ? muzzle(bearer) : unit.held;
      unit.sx = bearer.sx + Math.cos(bearer.angle) * reach;
      unit.sy = bearer.sy + Math.sin(bearer.angle) * reach;
      unit.carrier = bearer.id;
      unit.fade = bearer.fade;
      unit.angle = unit.type === 'leaf_piece' ? leafAngle(bearer) : bearer.angle;
    } else if (scene.ground === 'bush') {
      // Feet on the branch, or `under` it. `back`: toward the stem.
      if (unit.goal) unit.back = unit.goal[0] < unit.dx;
      const way = unit.under ? -1 : 1;
      const slope = Math.atan(bough(unit.sx + 1) - bough(unit.sx));
      const lift = (branchHalf(unit.sx, 400) + 9) * way;
      unit.sy = unit.y0 = bough(unit.sx) - Math.cos(slope) * lift;
      unit.sx = unit.x0 = unit.sx + Math.sin(slope) * lift;
      Object.assign(unit, { angle: unit.back ? Math.PI + slope : slope, up: [0, -way] });
    }
    if (unit.strikes === 'melee') {
      // Lunges once per second, as in the game.
      const lunge = Math.max(0, Math.sin(unit.feasts ? (unit.beat - .5) * Math.PI : t / 1000 * TAU + unit.phase)) * 7;
      unit.sx += Math.cos(unit.angle) * lunge;
      unit.sy += Math.sin(unit.angle) * lunge;
    }
    if (unit.digging) {
      // It bites into the earth, again and again.
      const bite = Math.sin(t / 260 + unit.phase) * 5;
      unit.sx += Math.cos(unit.angle) * bite;
      unit.sy += Math.sin(unit.angle) * bite;
    }
    if (unit.moving && !unit.roams) unit.stride += (unit.speed || 60) * dt * .32;
    if (unit.type === 'grasshopper') Object.assign(unit, { journey: 200, progress: t / 900 % 1 });
    if (scene.ground === 'branch') {
      unit.up = [0, -1];
      unit.y0 = 1010;
      unit.sy -= unit.category === 'brood' ? 7 : 11;
      unit.ride = Object.assign(() => 0, { y: 1000 });
    }
    // Every 12 s: an ant walks up to the mantis, that watches it, then snaps it after 10 s and eats it.
    const beat = t / 1000 % 12;
    if (unit.snaps) unit.snap = beat < 10 ? 0 : .65 * Math.min(1, (beat - 10) / .12, Math.max(0, 1 - (beat - 10.25) / .5));
    if (unit.prey) {
      unit.moving = beat < 2 || beat > 10.12;
      unit.sx = x + 384 - 65 * Math.min(2, beat);
      if (beat > 10.12) {
        // At the tip of its claws, that bring it back to the mouth.
        const { snap } = first;
        const [px, py, turn] = [14 + 46 * snap, 7 + 13 * snap, snap * .6];
        unit.sx = first.sx + 4.4 * (25 + px * Math.cos(turn) - py * Math.sin(turn));
        unit.sy = first.sy + 4.4 * (px * Math.sin(turn) + py * Math.cos(turn) - 31.5);
        const left = Math.min(1, 11.7 - beat);
        if (left <= 0) continue;
        ctx.save();
        ctx.translate(unit.sx, unit.sy);
        ctx.scale(left, left);
        ctx.translate(-unit.sx, -unit.sy);
        drawUnit(ctx, unit, 'ant', t, true);
        ctx.restore();
        continue;
      }
    }
    if (unit.flank) {
      // On either side of the stem, as in the game, or of the root.
      unit.up = [unit.flank, 0];
      unit.sx += unit.flank * (scene.ground === 'root' ? 4.5 + 11 / 3 : 24);
    }
    if (unit.ripens) unit.ripeness = Math.min(1, t / 5000 % 1.3);
    if (unit.feasts) {
      // A row of aphids of all ages, each devoured in one bite, `feasts` px ahead of its middle.
      const next = Math.round((x + unit.dx + unit.feasts) / 30 + Math.max(0, 1 - unit.beat * 2));
      for (let i = next + (unit.beat > 1); i * 30 < rect.x1 + 40; i++) {
        const type = ['aphid', 'small_baby_aphid', 'baby_aphid', 'aphid', 'baby_aphid', 'small_baby_aphid', 'small_baby_aphid'][i % 7];
        const [sx, sy] = [i * 30, 989];
        drawUnit(ctx, { type, sx, sy, x0: sx, y0: 1010, up: [0, -1], angle: i % 3 ? 0 : Math.PI, phase: i, stride: 0 }, 'aphid', t, true);
      }
    }
    if (unit.grazes) {
      // Leaves that bend toward its head, gnawed third by third: none is left behind.
      const head = unit.sx + 215;
      for (let base = Math.ceil((head + 22) / 100) * 100; base < rect.x1 + 150; base += 100) {
        leaf(ctx, base, 1003, Math.PI + .5, 135, 3, .9, base - head > 90 ? 0 : base - head > 55 ? 1 : 2);
      }
    }
    ctx.globalAlpha = unit.fade ?? 1;
    drawUnit(ctx, unit, unit.category, t, ['garden', 'pit', 'burrow', 'branch', 'stem', 'bush'].includes(scene.ground));
    ctx.globalAlpha = 1;
    if (unit.strikes === 'acid') drawAcid(ctx, unit, scene.units[0], t);
    if (unit.digging) drawCrumbs(ctx, unit, t);
  }
  ctx.restore();
}

let last = performance.now();
requestAnimationFrame(function frame(t) {
  const dt = Math.min(.1, (t - last) / 1000);
  last = t;
  for (const canvas of visible) (scenes.has(canvas) ? paint : live)(canvas, scenes.get(canvas) || homes.get(canvas), t, dt);
  requestAnimationFrame(frame);
});

// ---------------------------------------------------------------- icons of the game

for (const icon of document.querySelectorAll('[data-icon]')) icon.innerHTML = Game.icons[icon.dataset.icon];

// ---------------------------------------------------------------- still pictures

/** Fits a drawing of that size in the canvas of a figure. */
function still(figure, width, height, draw) {
  const canvas = figure.querySelector('canvas');
  const ratio = Math.min(devicePixelRatio, 2);
  [canvas.width, canvas.height] = [canvas.clientWidth * ratio, canvas.clientHeight * ratio];
  const ctx = canvas.getContext('2d');
  const k = Math.min(canvas.width / width, canvas.height / height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(k, k);
  draw(ctx, k / ratio);
}

for (const figure of document.querySelectorAll('[data-item]')) {
  // Centred on what is drawn, awns and parachutes included.
  const [, probe] = canvasOf(300, 300);
  drawItem(probe, figure.dataset.item, 150, 150, -.4, 1);
  const { data } = probe.getImageData(0, 0, 300, 300);
  const [xs, ys] = [[], []];
  for (let i = 0; i < 90000; i++) {
    if (data[i * 4 + 3] < 30) continue;
    xs.push(i % 300 - 150);
    ys.push(Math.floor(i / 300) - 150);
  }
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const [x0, x1, y0, y1] = [xs[0], xs.at(-1), ys[0], ys.at(-1)];
  still(figure, Math.max(60, x1 - x0 + 14), Math.max(44, y1 - y0 + 12), (ctx) => {
    ctx.fillStyle = '#c3d295';
    ctx.fillRect(-200, -200, 400, 400);
    drawItem(ctx, figure.dataset.item, -(x0 + x1) / 2, -(y0 + y1) / 2, -.4, 1);
  });
}

for (const figure of document.querySelectorAll('[data-plant]')) {
  still(figure, 860, 800, (ctx) => {
    ctx.fillStyle = '#c3d295';
    ctx.fillRect(-2000, -2000, 4000, 4000);
    const { canvas, half } = plantSprite({ radius: 290, seed: 12, leaves: 5, kind: figure.dataset.plant });
    ctx.drawImage(canvas, -half, -half, half * 2, half * 2);
  });
}

// ---------------------------------------------------------------- rooms and their inhabitants

const homes = new Map();
const brood = (type, count, columns, dx, dy, step) => Array.from({ length: count }, (_, i) => ({
  type, angle: grain() * 2 - 1, dx: dx + i % columns * step + grain() * 14, dy: dy + Math.floor(i / columns) * step * .8 + grain() * 12,
}));
const worker = { type: 'worker', roams: true };

// `dx`, `dy`: from the centre of the room. `holds`: in the mandibles. `chews`: seconds to turn it into a paste.
const INHABITANTS = {
  royal_chamber: [{ type: 'queen', dx: 20, dy: 0, angle: .3 }, { ...worker, holds: 'egg' }, worker, worker, worker],
  nursery: [...brood('egg', 12, 4, -215, -60, 32), ...brood('larva', 8, 4, 10, -40, 52), { ...worker, holds: 'larva' }, worker, worker],
  hatchery: [...brood('cocoon', 10, 5, -130, -50, 56), { ...worker, holds: 'cocoon' }, worker, worker],
  princely_chamber: [{ type: 'princess', roams: true, speed: 40, reach: .55 }, { type: 'princess', roams: true, speed: 40, reach: .55 }, { type: 'prince', roams: true }, { type: 'prince', roams: true }].map((one) => ({ ...one, winged: true })),
  granary: [{ ...worker, holds: 'insect_piece' }, worker, worker],
  honeypot_hall: [...[0, 2, 3, 5, 6, 8].map((perch) => ({ type: 'honeypot', perch })), worker, worker, worker],
  fungus_garden: [
    { type: 'worker', dx: -228, dy: 78, angle: -.5, holds: 'leaf_piece', chews: 9 },
    { type: 'worker', dx: 228, dy: -75, angle: 2.7, holds: 'leaf_piece', chews: 11 },
    { type: 'worker', dx: 140, dy: 148, angle: -1.9, holds: 'leaf_piece', chews: 10 },
    ...[{ holds: 'leaf_piece' }, { holds: 'leaf_piece' }, {}].map((load) => ({ ...worker, reach: .88, ...load })),
  ],
  mill: [
    { type: 'major', dx: -225, dy: -30, angle: -.4, holds: 'daisy', chews: 16 },
    { type: 'major', dx: 215, dy: -65, angle: 2.6, holds: 'spruce', chews: 20 },
    { type: 'major', dx: 55, dy: 154, angle: -.15, holds: 'clover', chews: 13 },
    { ...worker, holds: 'grass' }, worker,
  ],
  // `root`: on which one, how far down from the ceiling, and on which side of it.
  mealybug_room: [
    ...[[0, .55, 1], [1, .3, -1], [1, .52, 1], [1, .74, -1], [3, .28, 1], [3, .5, -1], [3, .7, 1], [5, .36, -1], [5, .58, 1], [6, .6, -1], [7, .3, 1], [7, .5, -1], [7, .72, 1], [8, .5, -1]]
      .map((root, i) => ({ type: i % 5 === 4 ? 'small_baby_mealybug' : i % 3 === 2 ? 'baby_mealybug' : 'mealybug', root, ripens: true })),
    ...[[1, 0], [3, .9], [5, 1.5], [7, .5]].map(([root, ahead], i) => ({ type: 'thief_worker', climbs: [root, ahead, i % 2 ? 1 : -1], speed: 14 })),
  ],
  stairs_down: [{ type: 'worker', crosses: true, holds: 'egg' }],
  spider_lair: [{ type: 'spider', roams: true, speed: 54, reach: .4 }],
};

/** On the side of a root, feet on the bark. The room is that of the thief ants, three times smaller than its drawing. */
function cling(unit, room, [index, k, side], down) {
  const { x, y, half, angle } = rootAt(room.stalactites[index], k);
  Object.assign(unit, { dx: (x - room.x + side * (half + 11)) / 3, dy: (y - room.y) / 3, up: [side, 0], angle: down ? angle : angle + Math.PI });
}

/** Walks at random, around the props and the ants at work. */
function roam(unit, { room, free }, dt) {
  unit.rest -= dt;
  unit.moving = false;
  if (unit.rest > 0) return;
  if (room.sideView) {
    // Back and forth on the floor, along the lower half of the outline.
    unit.spot += unit.way * unit.speed * dt / (room.rx * TAU / 64);
    if (unit.spot < 9 || unit.spot > 23) unit.way = unit.spot < 9 ? 1 : -1;
    const [a, b] = [Math.floor(unit.spot), Math.floor(unit.spot) + 1].map((i) => room.outline[i].map((v, j) => (v - [room.x, room.y][j]) * .84));
    const k = unit.spot % 1;
    [unit.dx, unit.dy] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    unit.angle = Math.atan2((b[1] - a[1]) * unit.way, (b[0] - a[0]) * unit.way);
    unit.up = [-unit.dx / room.rx, -unit.dy / room.ry];
    unit.moving = true;
  } else {
    if (!unit.goal) {
      const [a, d] = [Math.random() * TAU, Math.sqrt(Math.random()) * unit.reach];
      const [x, y] = [Math.cos(a) * d * room.rx, Math.sin(a) * d * room.ry];
      for (let k = 0; k <= 1; k += .04) if (!free(unit.dx + (x - unit.dx) * k, unit.dy + (y - unit.dy) * k)) return;
      unit.goal = [x, y];
    }
    const [x, y] = [unit.goal[0] - unit.dx, unit.goal[1] - unit.dy];
    const left = Math.hypot(x, y);
    const step = Math.min(left, unit.speed * dt);
    const heading = Math.atan2(y, x);
    unit.moving = true;
    unit.dx += Math.cos(heading) * step;
    unit.dy += Math.sin(heading) * step;
    unit.angle += Math.atan2(Math.sin(heading - unit.angle), Math.cos(heading - unit.angle)) * (1 - Math.exp(-dt * 9));
    if (left - step < 1) [unit.goal, unit.rest] = [null, Math.random() < .5 ? 0 : 1 + Math.random() * 2];
  }
  unit.stride += unit.speed * dt * .32;
}

function settle(canvas, room, nest, inhabitants = INHABITANTS[room.type]) {
  const [back, copy] = canvasOf(canvas.width, canvas.height);
  copy.drawImage(canvas, 0, 0);
  // The earth in front, that hides what goes behind it.
  const [cover, c] = canvasOf(canvas.width, canvas.height);
  c.setTransform(canvas.getContext('2d').getTransform());
  c.drawImage(nest.front, nest.x, nest.y, nest.width, nest.height);
  c.resetTransform();
  c.globalCompositeOperation = 'source-in';
  c.drawImage(back, 0, 0);
  // So does each heap.
  const heaps = nest.heaps.map((heap) => {
    const [picture, h] = canvasOf(canvas.width, canvas.height);
    h.setTransform(canvas.getContext('2d').getTransform());
    h.drawImage(heap.canvas, heap.x, heap.y, heap.width, heap.height);
    h.resetTransform();
    h.globalCompositeOperation = 'source-in';
    h.drawImage(back, 0, 0);
    return { picture, foot: heap.foot };
  }).sort((a, b) => a.foot - b.foot);
  const units = inhabitants.map(({ holds, perch, ...unit }, i) => ({
    phase: 7 + i * 13, angle: 0, stride: 0, honeydew: 0, speed: 85, reach: .8, rest: 0, category: categoryOf(unit.type), grinding: !!unit.chews,
    ...perch >= 0 && { hanging: true, dx: room.stalactites[perch][1][0] - room.x, dy: room.stalactites[perch][1][1] - room.y },
    ...holds && { load: { type: holds, category: categoryOf(holds), phase: i, angle: i, carrier: 1, ground: unit.type === 'major' } },
    ...unit,
  }));
  const obstacles = [
    ...room.props.map((p) => [p.x - room.x, p.y - room.y, p.rx + 26, p.ry + 26]),
    ...units.filter((unit) => unit.dx !== undefined).map((unit) => [unit.dx, unit.dy, ...unit.category === 'brood' ? [26, 26] : [75, 60]]),
  ];
  const free = (x, y) => obstacles.every(([ox, oy, rx, ry]) => Math.hypot((x - ox) / rx, (y - oy) / ry) > 1);
  for (const unit of units.filter((one) => one.roams)) {
    [unit.spot, unit.way] = [10 + Math.random() * 12, Math.random() < .5 ? 1 : -1];
    do {
      const [a, d] = [Math.random() * TAU, Math.sqrt(Math.random()) * unit.reach];
      [unit.dx, unit.dy] = [Math.cos(a) * d * room.rx, Math.sin(a) * d * room.ry];
    } while (!free(unit.dx, unit.dy));
  }
  homes.set(canvas, { room, back, cover, heaps, units, free });
  watch.observe(canvas);
}

function live(canvas, home, t, dt) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(home.back, 0, 0);
  ctx.restore();
  const hidden = [...home.heaps];
  const hide = () => {
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(hidden.shift().picture, 0, 0);
    ctx.restore();
  };
  for (const unit of [...home.units].sort((a, b) => a.dy - b.dy)) {
    while (hidden.length && hidden[0].foot < home.room.y + unit.dy) hide();
    if (unit.roams) roam(unit, home, dt);
    if (unit.crosses) {
      // Out of one opening, along the gallery, into the other one, again and again.
      const far = t / 1000 * unit.speed % 420;
      const turn = far / 300 * TAU;
      Object.assign(unit, { dx: far - 150, dy: Math.sin(turn) * 9, angle: Math.atan2(Math.cos(turn) * 9 * TAU, 300), moving: true });
      unit.stride += unit.speed * dt * .32;
      ctx.globalAlpha = Math.max(0, Math.min(1, far / 25, (300 - far) / 25));
    }
    if (unit.root) cling(unit, home.room, unit.root, unit.phase % 2);
    if (unit.ripens) unit.ripeness = Math.min(1, (t / 9000 + unit.phase * .37) % 1.2);
    if (unit.climbs) {
      // Down the root with an empty belly, back up with a full one.
      const [index, ahead, side] = unit.climbs;
      const k = (t / 1000 * unit.speed / 70 + ahead) % 2;
      cling(unit, home.room, [index, .08 + .8 * (k < 1 ? k : 2 - k), side], k < 1);
      Object.assign(unit, { moving: true, honeydew: k < 1 ? 0 : 10, stride: unit.stride + unit.speed * dt * .32 });
    }
    unit.sx = unit.x0 = home.room.x + unit.dx;
    unit.sy = unit.y0 = home.room.y + unit.dy;
    drawUnit(ctx, unit, unit.category, t, false);
    const { load } = unit;
    if (!load) continue;
    unit.laden = !unit.chews;
    load.sx = unit.sx + Math.cos(unit.angle) * muzzle(unit);
    load.sy = unit.sy + Math.sin(unit.angle) * muzzle(unit);
    if (!load.ground) load.angle = load.type === 'leaf_piece' ? leafAngle(unit) : unit.angle;
    if (unit.chews) load.chewed = (t / 1000 / unit.chews + unit.phase * .3) % 1;
    drawUnit(ctx, load, load.category, t, false);
    ctx.globalAlpha = 1;
  }
  while (hidden.length) hide();
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(home.cover, 0, 0);
  ctx.restore();
}

for (const figure of document.querySelectorAll('[data-room], [data-roots]')) {
  // The mealybug room is not in the game yet: it has the outline of a honeypot hall.
  const room = 'roots' in figure.dataset ? { ...Game.rooms.honeypot_hall, type: 'mealybug_room' } : Game.rooms[figure.dataset.room];
  const { leads } = figure.dataset;
  if (leads) {
    // Both stairs, at the ends of one gallery.
    const ends = [[room, -1], [Game.rooms[leads], 1]].map(([end, side]) => ({
      ...end, x: end.x + side * 150, outline: end.outline.map(([x, y]) => [x + side * 150, y]),
    }));
    still(figure, 500, 232, (ctx) => {
      ctx.fillStyle = '#2c1d13';
      ctx.fillRect(-2000, -2000, 4000, 4000);
      ctx.translate(-room.x, -room.y);
      const line = Array.from({ length: 21 }, (_, i) => [room.x - 150 + i * 15, room.y + Math.sin(i / 20 * TAU) * 9]);
      const nest = carve(ends, [line], ends.map(({ x, y }) => ({ x, y, radius: 42, target: {} })));
      ctx.drawImage(nest.canvas, nest.x, nest.y, nest.width, nest.height);
      settle(figure.querySelector('canvas'), { ...room, y: room.y + 15, rx: 165, ry: 7 }, nest);
    });
    continue;
  }
  if ('perches' in figure.dataset) {
    // Close to two stalactites in the middle of the hall.
    still(figure, 430, 200, (ctx) => {
      ctx.fillStyle = '#2c1d13';
      ctx.fillRect(-2000, -2000, 4000, 4000);
      ctx.translate(-room.x, -270);
      const nest = carve([room], [], []);
      ctx.drawImage(nest.canvas, nest.x, nest.y, nest.width, nest.height);
      settle(figure.querySelector('canvas'), room, nest, [{ type: 'worker', perch: 4 }, { type: 'honeypot', perch: 5 }]);
    });
    continue;
  }
  if (room.type === 'mealybug_room') {
    // Drawn in full, then shown three times smaller, at the scale of its inhabitants.
    still(figure, room.rx * .7, room.ry * .735, (ctx) => {
      ctx.fillStyle = '#2c1d13';
      ctx.fillRect(-2000, -2000, 4000, 4000);
      ctx.translate(-room.x, -room.y);
      const { canvas, front, x, y, width, height } = carve([room], [], []);
      const nest = { front, heaps: [], x: room.x + (x - room.x) / 3, y: room.y + (y - room.y) / 3, width: width / 3, height: height / 3 };
      ctx.drawImage(canvas, nest.x, nest.y, nest.width, nest.height);
      settle(figure.querySelector('canvas'), { ...room, rx: room.rx / 3, ry: room.ry / 3, outline: room.outline.map(([px, py]) => [room.x + (px - room.x) / 3, room.y + (py - room.y) / 3]) }, nest);
    });
    continue;
  }
  const close = 'close' in figure.dataset;   // on what stands in the middle, with nobody around
  still(figure, close ? 200 : Math.max(room.rx, 90) * 2.1, close ? 170 : Math.max(room.ry, 60) * 2.2, (ctx, k) => {
    ctx.fillStyle = '#2c1d13';
    ctx.fillRect(-2000, -2000, 4000, 4000);
    ctx.translate(-room.x, -room.y);
    const nest = carve([room], [], [{ x: room.x, y: room.y, radius: 42, target: {} }]);
    ctx.drawImage(nest.canvas, nest.x, nest.y, nest.width, nest.height);
    if (INHABITANTS[room.type] && !close) settle(figure.querySelector('canvas'), room, nest);
    if (room.type !== 'fungus_garden') return;
    const layer = figure.appendChild(document.createElement('div'));
    layer.className = 'props';
    const canvas = figure.querySelector('canvas');
    layer.style.transform = `translate(${canvas.clientWidth / 2 - room.x * k}px, ${canvas.clientHeight / 2 - room.y * k}px) scale(${k})`;
    growFungus(layer, room);
  });
}
