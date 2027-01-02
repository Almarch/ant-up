import { TAU, canvasOf, clamp, polyline, rng } from './util.js';
import { drawAcid, drawCrumbs, drawSporeRain, leafAngle, muzzle, toil } from './ants.js';
import { broodHalf, honeydewSpot } from './critters.js';
import { crowd, rock } from './crowd.js';
import { FLAT } from './seeds.js';
import { drawUnit } from './units.js';
import { branchHalf, onLeaf, plantScene, plantSprite, traceLeaf } from './plants.js';
import { drawMeal, gardenGround } from './garden.js';
import { carve, FADED, faded, drawRubble, rootAt, rubble, shroud } from './anthill.js';
import { growFungus } from './fungus.js';

const layout = JSON.parse(document.getElementById('layout').textContent);
const { kind, unitTypes } = layout;
const sun = kind !== 'interior';
const props = document.getElementById('props');
const deselect = document.getElementById('deselect');
const idleButton = document.getElementById('idle');
const laying = document.getElementById('laying');
const workshop = document.getElementById('workshop');
const [works, eggs, centre, actButton] = ['works', 'eggs', 'centre', 'act'].map((id) => document.getElementById(id));
const nav = document.querySelector('nav');
const small = matchMedia('(max-width: 760px), (max-height: 500px)');
const fogButton = document.getElementById('fog');
const { minutes: paceSlider, majors: majorSlider } = laying.elements;
const ground = document.getElementById('ground');
const stage = document.getElementById('stage');
const groundCtx = ground.getContext('2d');
const ctx = stage.getContext('2d');

// ---------------------------------------------------------------- server

const POLL = 400;
const MEAL = 4000;            // ms for an antlion to devour an ant
const units = new Map();      // items included, under the key `item-<id>`
const meals = [];             // ants that antlions are devouring: { ant, pit, since }
const crossing = new Map();   // unit id -> instance it was sent to
let latest = 0;               // time of the game at the last poll
let latestAt = 0;             // and when it was, on this side
const page = Math.random().toString(36).slice(2);   // who it is for the server, that only sends it what has changed
let got = 0;                  // number of the last answer
let queens = [];              // where they are, and how they lay
let trial = null;             // when the colony goes away, unless it is given a first order
let heirless = false;         // whether the colony lacks winged ants
let shortcuts = {};           // digit -> ant that it selects, and where it is

// Thief ants, their brood, their herd and their nest are three times smaller.
const TINY = 1 / 3;
const isThief = ({ type }) => type.startsWith('thief');
const isMealybug = ({ type }) => type.endsWith('mealybug');
const grain = (thing) => (isThief(thing) ? TINY : 1);
const MAX_ZOOM = 12;

const gameTime = () => latest + (performance.now() - latestAt) / 1000 * layout.clockSpeed;

/** The stocks grow: their bar shrinks rather than run under the levels. */
const bar = document.getElementById('status');
const fit = new ResizeObserver(() => {
  bar.style.scale = Math.min(1, (nav.getBoundingClientRect().left - bar.offsetLeft - 10) / bar.offsetWidth);
});
fit.observe(bar);
fit.observe(document.body);

async function refresh() {
  const response = await fetch(`/api/instances/${layout.id}/state/?${new URLSearchParams({ page, got, ...(selected && { selected }), ...(fog && { explored: fog.version }) })}`);
  if (response.status === 404 && kind === 'plant') enter({ kind: 'exterior' }, selected);   // it has wilted
  if (response.status === 403) location.assign('/');   // the colony is lost
  if (!response.ok) throw new Error(response.statusText);
  const state = await response.json();
  if (state.now < latest || state.number <= got) return;
  latest = state.now;
  latestAt = performance.now();
  if (!state.number) return;   // nothing has happened
  got = state.number;
  queens = state.laying;
  heirless = state.heirless;
  trial = state.trial;
  shortcuts = state.shortcuts;
  idleButton.hidden = !state.resting;
  lockMajors();
  for (const [name, amount] of Object.entries(state.stocks)) {
    const stock = document.getElementById(name);
    stock.lastElementChild.textContent = layout.thief && ['sugar', 'protein'].includes(name) ? amount.toFixed(1) : amount;
    stock.classList.toggle('empty', !amount || name === 'winged' && heirless);
  }
  fogButton?.classList.toggle('chosen', state.seesAll);
  if (fog) roll(state.fog);
  gnaw(state.leaves);
  plans = state.plans || [];
  const items = state.items.map((item) => ({ ...item, id: `item-${item.id}`, itemId: item.id, path: [] }));
  for (const fresh of [...state.units, ...items]) {
    const unit = units.get(fresh.id);
    if (unit) Object.assign(unit, fresh);
    else units.set(fresh.id, { stride: 0, angle: fresh.heading, phase: parseInt(fresh.id, 16) % 1000, ...fresh });
  }
  const present = state.whole && new Set([...state.units, ...items].map(({ id }) => id));
  for (const id of state.whole ? [...units.keys()].filter((known) => !present.has(known)) : state.gone) {
    const ant = units.get(id);
    const pit = ant.mine && kind === 'exterior' && layout.antlions.find((p) => Math.hypot(p.x - ant.sx, p.y - ant.sy) < p.radius + 60);   // the page may be a little early or late
    if (pit) meals.push({ ant, pit, since: performance.now() });
    units.delete(id);
    if (selected !== id) continue;
    select(null);
    // The view follows the selected ant.
    if (crossing.has(id)) enter(crossing.get(id), id);
  }
  // Last: another answer may come meanwhile.
  if (kind === 'interior') await look(state);
  if (kind === 'exterior' && state.garden !== layout.garden) await replant();
}

/** Plants, pits and openings that came, grew or went. Only the tiles of the ground that they touch are painted again. */
async function replant() {
  const fresh = await (await fetch(`/api/instances/${layout.id}/garden/`)).json();
  const name = (thing) => JSON.stringify(thing);
  const [before, after] = [layout, fresh].map(({ antlions, portals }) => new Map([...antlions, ...portals].map((thing) => [name(thing), thing])));
  const known = new Map(bushes.map((bush) => [`${bush.x},${bush.y},${bush.stage}`, bush]));
  Object.assign(layout, fresh);
  bushes = layout.plants.map((plant) => known.get(`${plant.x},${plant.y},${plant.stage}`) || { ...plant, half: plant.radius * 1.4 });
  garden.forget([...before, ...after].filter(([key]) => !before.has(key) || !after.has(key)).map(([, thing]) => thing));
  dirty = true;
}

// Redraws the plant when leaves were cut, or have grown back.
function gnaw(cut) {
  const left = new Map(cut);
  for (const leaf of leaves.values()) {
    const pieces = left.get(leaf.id) ?? leaf.whole;
    if (leaf.pieces === pieces) continue;
    leaf.pieces = pieces;
    dirty = true;
  }
}

async function poll() {
  try {
    await refresh();
    hurry();
    welcome();
  } catch {
    // Server away: try again at the next poll.
  }
  setTimeout(poll, POLL);
}

/** A red ring shows where an order is refused. */
async function order(unit, body) {
  const [x, y] = pointer;
  const accepted = await post(unit, 'order', body);
  if (!accepted) marker = { x, y, life: 1, refused: true };
  return accepted;
}

async function post(unit, what, body) {
  const response = await fetch(`/api/units/${unit.id}/${what}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': document.cookie.match(/csrftoken=(\w+)/)[1] },
    body: JSON.stringify(body),
  });
  if (!response.ok) return false;
  await refresh();
  return true;
}

/** Shows another instance in this tab, along with an ant that just went there, as close as before if `zoom` tells. */
function enter(instance, antId, zoom = '') {
  const page = { plant: `/plant/${instance.id}/`, interior: `/interior/${-instance.level}/`, exterior: '/exterior/' }[instance.kind];
  location.assign(antId ? `${page}#ant=${antId},${zoom}` : page);
}

/** Seconds left to give a first order. */
function hurry() {
  const note = document.getElementById('trial');
  note.hidden = !trial;
  if (trial) note.textContent = `Give your queen an order: ${Math.max(0, Math.ceil(trial - gameTime()))} s left`;
}

/** Selects the ant followed from the previous instance, unless it has gone further meanwhile. */
function welcome() {
  const [id, zoom] = location.hash.slice('#ant='.length).split(',');
  const ant = units.get(id);
  history.replaceState(null, '', location.pathname);
  if (ant) focusOn(ant, Number(zoom) || undefined);
}

/** Selects an ant wherever it is. */
async function join(id, instance, zoom) {
  if (instance.id !== layout.id) return enter(instance, id, zoom);
  if (!units.has(id)) await refresh();   // it has just come in
  if (units.has(id)) focusOn(units.get(id), zoom);
}

function focusOn(ant, zoom = (isThief(ant) ? 4 : 1.2) * (small.matches ? .75 : 1)) {
  select(ant);
  place(ant, gameTime(), 0);   // where it is by now, not where it set off
  Object.assign(camera, { x: ant.sx, y: ant.sy, zoom });
  moveCamera();
}

// ---------------------------------------------------------------- scenery

const camera = { x: layout.width / 2, y: layout.height / 2, zoom: 1 };
const view = { width: 0, height: 0, ratio: 1 };
let dirty = true;
let bushes = [];
const leaves = new Map(kind === 'plant' ? layout.plant.leaves.map((leaf) => [leaf.id, leaf]) : []);
let halls = [];
let plans = [];               // sketches of the player
const known = { rooms: new Map(), tunnels: new Map() };       // what the colony sees or has seen
let carvings = 0;            // times it was learnt
let walls = [];              // rooms and pieces of galleries, each with the distance out of it
const CELL = 40;
const cells = new Map();     // cell of the map -> the walls that count there
const nests = new Map();      // nest -> { signature, tiny, bare, full, grey, shown }: those of thief ants come last, over the others
const domes = new Map();      // room -> its fungus
let paintGround;
let garden;                  // its ground

if (kind === 'exterior') {
  garden = gardenGround(layout);
  // Bushes are drawn when they first come into view.
  bushes = layout.plants.map((plant) => ({ ...plant, half: plant.radius * 1.4 }));
  paintGround = (c, rect) => garden(c, rect, camera.zoom);
} else if (kind === 'interior') {
  const earth = earthPattern();
  learn(layout.underground);
  paintGround = (c, rect) => {
    c.fillStyle = earth;
    c.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    for (const { grey, shown } of nests.values()) for (const nest of [grey, shown]) if (nest) c.drawImage(nest.canvas, nest.x, nest.y, nest.width, nest.height);
  };
} else {
  paintGround = plantScene(layout);
}

/** A hollow or a plan of thief ants, three times larger: it is drawn like any other, then shrunk. */
function grown(hollow) {
  const big = (v) => (Array.isArray(v) ? v.map(big) : v / TINY);
  const result = { ...hollow };
  for (const key of ['x', 'y', 'rx', 'ry', 'radius', 'line', 'outline', 'stalactites', 'cavity', 'ways', 'dug']) if (hollow[key]) result[key] = big(hollow[key]);
  if (hollow.props) result.props = hollow.props.map(grown);
  if (hollow.heaps) result.heaps = hollow.heaps.map(([x, y, angle]) => [x / TINY, y / TINY, angle]);
  return result;
}

function shrunk({ x, y, width, height, foot, ...picture }) {
  const heaps = picture.heaps?.map(shrunk);
  return { ...picture, heaps, x: x * TINY, y: y * TINY, width: width * TINY, height: height * TINY, foot: foot * TINY };
}

/** The line of a tiny gallery up to the floor of the larger rooms that it enters. */
function untilFloor({ line }) {
  const rooms = [...known.rooms.values()].filter((room) => !room.tiny);
  const on = (room, x, y) => Math.hypot((x - room.x) / room.rx, (y - room.y) / room.ry) < 1;
  return line.filter(([x, y]) => !rooms.some((room) => on(room, x, y) && (room.passage || on(room, x, y - 30))));
}

/** Adds what was discovered to what is known, and carves the nests that changed. All is learnt again when the anthill changed. */
function learn({ rooms, tunnels, portals, seen }, changed) {
  carvings++;
  if (changed) {
    known.rooms.clear();
    known.tunnels.clear();
    layout.portals = [];
  }
  rooms.forEach((room) => known.rooms.set(room.id, room));
  for (const tunnel of tunnels) {
    const [xs, ys] = [0, 1].map((i) => tunnel.line.map((p) => p[i]));
    known.tunnels.set(tunnel.id, { ...tunnel, box: [Math.min(...xs) - 90, Math.min(...ys) - 90, Math.max(...xs) + 90, Math.max(...ys) + 90] });
  }
  layout.portals = [...new Map([...layout.portals, ...portals].map((p) => [p.id, p])).values()];
  cells.clear();
  walls = [...known.rooms.values()].map((room) => {
    const from = (o, x, y) => (Math.hypot((x - o.x) / o.rx, (y - o.y) / o.ry) - 1) * Math.min(o.rx, o.ry);
    return {
      tiny: room.tiny, box: [room.x - room.rx - 90, room.y - room.ry - 90, room.x + room.rx + 90, room.y + room.ry + 90],
      gap: (x, y) => room.props.reduce((out, prop) => Math.max(out, -from(prop, x, y)), from(room, x, y)),
    };
  });
  for (const { line, box, tiny } of known.tunnels.values()) {
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      const [dx, dy] = [bx - ax, by - ay];
      const square = dx ** 2 + dy ** 2 || 1;
      walls.push({ tiny, box, gap: (x, y) => {
        const k = clamp(((x - ax) * dx + (y - ay) * dy) / square, 0, 1);
        return Math.hypot(x - ax - dx * k, y - ay - dy * k) - GALLERY * (tiny ? TINY : 1);
      } });
    }
  }
  for (const room of rooms) {
    if (domes.get(room.id)?.type === room.type) continue;
    domes.get(room.id)?.element?.remove();
    domes.set(room.id, { type: room.type, element: room.type === 'fungus_garden' && growFungus(props, room) });
  }
  const groups = Map.groupBy([...known.rooms.values(), ...known.tunnels.values()], (hollow) => hollow.nest);
  for (const nest of nests.keys()) if (!groups.has(nest)) nests.delete(nest);
  for (const [nest, hollows] of groups) {
    const { tiny } = hollows[0];
    if (tiny) hollows.filter((h) => h.line).forEach((tunnel) => { tunnel.shown = untilFloor(tunnel); });
    const signature = JSON.stringify(hollows.map((h) => [h.id, h.type, h.line?.length, h.line?.at(-1), h.shown?.length]));
    if (nests.get(nest)?.signature === signature) continue;
    const [inside, lines] = [hollows.filter((h) => h.outline), hollows.filter((h) => h.line).map((h) => h.shown || h.line).filter((line) => line.length > 1)];
    if (!inside.length && !lines.length) continue;
    const full = tiny ? carve(inside.map(grown), grown({ ways: lines }).ways, layout.portals.map(grown)) : carve(inside, lines, layout.portals);
    const bare = tiny ? shrunk(full) : full;
    nests.set(nest, { signature, tiny, full, bare, grey: { ...bare, canvas: faded(bare.canvas) } });
  }
  for (const [id, nest] of [...nests].filter(([, { tiny }]) => tiny)) {
    nests.delete(id);
    nests.set(id, nest);
  }
  light(seen);
}

/** Leaves in grey the rooms without any ant of the colony. */
function light({ rooms, tunnels }) {
  const lit = [...known.rooms.values()].filter((room) => rooms.includes(room.id));
  const ways = [...known.tunnels.values()].filter((tunnel) => tunnels.includes(tunnel.id));
  for (const [id, nest] of nests) {
    const inside = lit.filter((room) => room.nest === id);
    const lines = ways.filter((tunnel) => tunnel.nest === id).map((tunnel) => tunnel.shown || tunnel.line).filter((line) => line.length > 1);
    const dark = [...known.rooms.values()].filter((room) => room.nest === id && !room.passage && !rooms.includes(room.id));
    if (!inside.length && !lines.length) nest.shown = null;
    else nest.shown = nest.tiny ? shrunk(shroud(nest.full, inside.map(grown), grown({ ways: lines }).ways, dark.map(grown))) : shroud(nest.full, inside, lines, dark);
  }
  halls = lit.filter((room) => room.sideView).map((room) => {
    const k = room.tiny ? TINY : 1;
    const roots = room.type === 'mealybug_room' ? (room.tiny ? grown(room) : room).stalactites.flatMap((perch) => Array.from({ length: 19 }, (_, i) => rootAt(perch, .1 + i * .05))) : [];
    return { ...room, roots: roots.map(({ x, y, half }) => ({ x: x * k, y: y * k, half: half * k })) };
  });
  for (const [id, { element }] of domes) if (element) element.style.filter = rooms.includes(id) ? '' : FADED;
  dirty = true;
}

let sight = '';

/** Follows what the colony sees underground. */
async function look(state) {
  const now = JSON.stringify([state.seen, state.shape]);
  if (now === sight) return;
  const changed = sight && JSON.parse(sight)[1] !== state.shape;
  sight = now;
  const { rooms, tunnels } = state.seen;
  if (!changed && rooms.every((id) => known.rooms.has(id)) && tunnels.every((id) => known.tunnels.has(id))) light(state.seen);
  else learn(await (await fetch(`/api/instances/${layout.id}/underground/`)).json(), changed);
}

const roomAt = ([x, y], type) => [...known.rooms.values()].find((room) => (!type || room.type === type)
  && Math.hypot((x - room.x) / room.rx, (y - room.y) / room.ry) < 1);

function earthPattern() {
  const random = rng(11);
  const [tile, c] = canvasOf(1500, 1500);
  c.fillStyle = ['#2c1d13', '#251a15', '#1e1817'][-1 - layout.level];   // colder in the depths
  c.fillRect(0, 0, 1500, 1500);
  for (let i = 0; i < 24000; i++) {
    c.fillStyle = random() > .5 ? 'rgba(150,104,64,.16)' : 'rgba(6,3,1,.26)';
    c.fillRect(random() * 1500, random() * 1500, 1 + random() * 5, 1 + random() * 3);
  }
  for (let i = 0; i < 22; i++) {
    const r = 3 + random() * 11;
    c.fillStyle = `rgba(${96 + random() * 40},${70 + random() * 26},48,.35)`;
    c.beginPath();
    c.ellipse(20 + random() * 1460, 20 + random() * 1460, r * 1.3, r, random() * 3, 0, TAU);
    c.fill();
  }
  return groundCtx.createPattern(tile, 'repeat');
}

function frameRegion(x0, y0, x1, y1) {
  camera.zoom = clamp(Math.min(view.width / (x1 - x0), view.height / (y1 - y0)), .2, layout.thief ? 4 : 1.4);
  camera.x = (x0 + x1) / 2;
  camera.y = (y0 + y1) / 2;
  moveCamera();
}

function moveCamera() {
  camera.zoom = clamp(camera.zoom, .2, MAX_ZOOM);
  const halfW = view.width / 2 / camera.zoom;
  const halfH = view.height / 2 / camera.zoom;
  camera.x = halfW * 2 >= layout.width ? layout.width / 2 : clamp(camera.x, halfW, layout.width - halfW);
  camera.y = halfH * 2 >= layout.height ? layout.height / 2 : clamp(camera.y, halfH, layout.height - halfH);
  dirty = true;
}

function resize() {
  view.ratio = Math.min(devicePixelRatio, 2);
  view.width = innerWidth;
  view.height = innerHeight;
  for (const canvas of [ground, stage]) {
    canvas.width = view.width * view.ratio;
    canvas.height = view.height * view.ratio;
  }
  moveCamera();
}

function aim(c) {
  const k = camera.zoom * view.ratio;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(k, 0, 0, k, c.canvas.width / 2 - camera.x * k, c.canvas.height / 2 - camera.y * k);
}

const toWorld = (event) => [
  camera.x + (event.clientX - view.width / 2) / camera.zoom,
  camera.y + (event.clientY - view.height / 2) / camera.zoom,
];

// ---------------------------------------------------------------- fog of war

// Black where nobody has been yet, grey where nobody is now.
const fog = kind === 'exterior' ? { version: '', bushes: [], cells: '', lifted: false, unseen: canvasOf(layout.fog.columns, layout.fog.rows), veil: canvasOf(1, 1) } : null;

/** Takes in what the colony has explored. */
function roll({ cells, ...state }) {
  Object.assign(fog, state);
  if (cells === undefined) return;
  fog.cells = atob(cells);
  const { columns, rows } = layout.fog;
  const image = new ImageData(columns, rows);
  for (let i = 0; i < columns * rows; i++) image.data[i * 4 + 3] = explored(i) ? 0 : 255;
  fog.unseen[1].putImageData(image, 0, 0);
}

const explored = (i) => fog.cells.charCodeAt(i >> 3) >> (i & 7) & 1;

/** Whether the point lies in the black. */
function unseen([x, y]) {
  return fog && !fog.lifted && !explored(Math.floor(y / layout.fog.cell) * layout.fog.columns + Math.floor(x / layout.fog.cell));
}

function drawFog(rect) {
  const { sight, cell, columns, rows } = layout.fog;
  const [canvas, c] = fog.veil;
  const k = camera.zoom / 4;   // soft enough at a quarter of the resolution
  canvas.width = Math.ceil(view.width / 4);
  canvas.height = Math.ceil(view.height / 4);
  c.scale(k, k);
  c.translate(-rect.x0, -rect.y0);
  c.fillStyle = 'rgba(52,56,54,.62)';
  c.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
  c.filter = `blur(${cell * .7 * k}px)`;   // hides the cells
  c.drawImage(fog.unseen[0], 0, 0, columns * cell, rows * cell);
  c.filter = 'none';
  c.globalCompositeOperation = 'destination-out';
  const ants = [...units.values()].filter(commandable).map((ant) => [ant.x0, ant.y0]);
  for (const [x, y] of [...ants, ...meals.map(({ ant }) => [ant.x0, ant.y0]), ...fog.bushes]) {
    if (x + sight < rect.x0 || x - sight > rect.x1 || y + sight < rect.y0 || y - sight > rect.y1) continue;
    const light = c.createRadialGradient(x, y, sight * .8, x, y, sight);
    light.addColorStop(0, '#000');
    light.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = light;
    c.fillRect(x - sight, y - sight, sight * 2, sight * 2);
  }
  ctx.drawImage(canvas, rect.x0, rect.y0, canvas.width / k, canvas.height / k);
}

// ---------------------------------------------------------------- units

const STAND = 11;   // an ant's feet, below its centre
const GALLERY = 37;  // half width
const BACK = 14;     // what each wall takes from a floor seen at an angle, for the centre of an ant
const FRONT = 12;
const SINK = 15;     // from the middle of a gallery down to the middle of its floor
const THICKNESS = { brood: 7, item: 9 };
const TURN = { caterpillar: 1.5, woodlouse: 3, big_woodlouse: 3, grasshopper: 5, butterfly: 3, mantis: 5 };   // large bodies turn slowly; others: 9

// Height of a branch at px, or null beyond its ends.
function heightOf(line, px) {
  const i = line.findIndex(([bx], j) => j && (bx - px) * (line[j - 1][0] - px) <= 0);
  if (i < 0) return null;
  const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
  return ay + (by - ay) * (px - ax) / (bx - ax);
}

// Profile of the wood under a long body centred on (x, y): offset -> height relative to the
// centre. Followed step by step, from twig to branch, and straight on past the tip.
function rideAt(x, y) {
  const pace = 20;
  const { branches, stemX } = layout.plant;
  const top = (px, height) => height - branchHalf(px, stemX) + 2;
  const follow = (way) => {
    const heights = [y];
    for (let i = 1; i < 16; i++) {
      const px = x + way * i * pace;
      const straight = 2 * heights[i - 1] - (heights[i - 2] ?? heights[i - 1]);
      const near = branches.map((line) => heightOf(line, px)).filter((h) => h !== null && Math.abs(h - straight) < 16)
        .sort((a, b) => Math.abs(a - straight) - Math.abs(b - straight));
      heights.push(near.length ? near[0] : straight);
    }
    return heights.map((h, i) => top(x + way * i * pace, h) - top(x, y));
  };
  const sides = { 1: follow(1), [-1]: follow(-1) };
  const ride = (offset) => {
    const side = sides[offset < 0 ? -1 : 1];
    const k = Math.min(side.length - 1.001, Math.abs(offset) / pace);
    const i = Math.floor(k);
    return side[i] + (side[i + 1] - side[i]) * (k - i);
  };
  ride.y = top(x, y);
  return ride;
}

const passing = (unit) => {
  const foe = unit.moving && units.get(unit.foe);
  return foe && Math.hypot(foe.x0 - unit.x0, foe.y0 - unit.y0) < (reachOf(foe) || 20);
};

// Replays the path of a unit, then derives where and how it is drawn.
function place(unit, now, dt) {
  let { x, y } = unit;
  let heading = unit.heading;
  unit.moving = unit.laden = false;
  if (unit.path.length) {
    let left = Math.max(0, now - unit.departedAt) * unit.speed;
    unit.journey = unit.path.reduce((sum, [px, py], i, path) => sum + (i && Math.hypot(px - path[i - 1][0], py - path[i - 1][1])), 0);
    unit.progress = left / unit.journey;
    for (let i = 1; i < unit.path.length; i++) {
      const [ax, ay] = unit.path[i - 1];
      const [bx, by] = unit.path[i];
      const length = Math.hypot(bx - ax, by - ay);
      if (length) heading = Math.atan2(by - ay, bx - ax);
      unit.moving = left < length;
      const k = unit.moving ? left / length : 1;
      x = ax + (bx - ax) * k;
      y = ay + (by - ay) * k;
      if (unit.moving) break;
      left -= length;
    }
  }
  if (unit.mashing || unit.digging) unit.grinding = true;
  if (unit.moving) unit.stride += unit.speed * dt * .32;
  const turn = Math.atan2(Math.sin(heading - unit.angle), Math.cos(heading - unit.angle));
  unit.angle += turn * (1 - Math.exp(-dt * (TURN[unit.type] || 9)));
  unit.x0 = x;
  unit.y0 = y;
  unit.sx = x;
  unit.sy = y;
  unit.up = null;
  unit.hanging = false;

  if (unit.flies) return;
  const { category } = unitTypes[unit.type];
  if (kind === 'plant' && (category === 'fungus' || layout.plant.kind !== 'bush' && category === 'aphid') && Math.abs(x - layout.plant.stemX) < 14) {
    // On either side of the stem.
    const side = unit.phase % 2 ? 1 : -1;
    unit.up = [side, 0];
    unit.sx = x + side * (branchHalf(x, layout.plant.stemX) + STAND - 2);
  } else if (kind === 'plant' && Math.abs(x - layout.plant.stemX) > 14) {
    // Profile, feet on the upper side of the branch.
    const flip = Math.cos(unit.angle) >= 0 ? 1 : -1;
    const lift = branchHalf(x, layout.plant.stemX) + (THICKNESS[category] || STAND) - 2;
    // It gets past its enemy by walking under the branch.
    const under = passing(unit) ? -1 : 1;
    unit.up = [0, -under];
    if (unit.type === 'caterpillar') unit.ride = rideAt(x, y);
    unit.sx = x + Math.sin(unit.angle) * lift * flip * under;
    unit.sy = y - Math.cos(unit.angle) * lift * flip * under;
  } else if (kind === 'plant' && passing(unit)) {
    unit.sx = x + 34;   // or by the side of the stem
  }
  unit.toil = unit.digging ? toil(unit, performance.now()) : null;
  if (unit.toil) {
    unit.sx += Math.cos(unit.angle) * unit.toil.push;
    unit.sy += Math.sin(unit.angle) * unit.toil.push;
  }
  if (unit.strikes === 'melee') {
    const lunge = Math.max(0, Math.sin(performance.now() / 1000 * TAU * unitTypes[unit.type].blows + unit.phase)) * 7 * grain(unit);
    unit.sx += Math.cos(unit.angle) * lunge;
    unit.sy += Math.sin(unit.angle) * lunge;
  }
  for (const hall of halls) {
    if (Math.hypot((x - hall.x) / hall.rx, (y - hall.y) / hall.ry) > 1) continue;
    const root = hall.roots.find((p) => Math.hypot(p.x - x, p.y - y) < 2.5);
    unit.up = [(hall.x - x) / hall.rx, (hall.y - y) / hall.ry];
    if (root) {
      // On one side of it, feet on the bark.
      const side = unit.phase % 2 ? 1 : -1;
      unit.up = [side, 0];
      unit.sx = x + side * (root.half + STAND * TINY);
    }
    unit.hanging = unit.hangs && !unit.moving;
  }
}

// What an ant carries moves with its mandibles.
function hold(thing, ant) {
  const reach = muzzle(ant) + (thing.type === 'aphid' ? 8 : thing.type === 'mealybug' ? 3 : !isThief(ant) ? 0 : thing.type === 'soil' ? 6
    : unitTypes[thing.type].category === 'brood' ? Math.max(0, broodHalf(thing) - 2) : 0);   // they hold by the end what is larger than themselves
  ant.laden = !ant.mashing;
  thing.angle = ant.angle + (ant.toil?.turn ?? 0);
  thing.up = ant.up;
  [thing.x0, thing.y0, thing.burrowed] = [ant.x0, ant.y0, ant.burrowed];   // behind the same walls
  thing.moving = false;
  thing.sx = ant.sx + Math.cos(thing.angle) * reach;
  thing.sy = ant.sy + Math.sin(thing.angle) * reach;
  // Chewed into a paste, more and more.
  if (thing.type === 'leaf_piece') thing.chewed = ant.mashing ? clamp(1 - (ant.mashing - gameTime()) / layout.mashSeconds, 0, 1) : 0;
  if (thing.type === 'leaf_piece') thing.angle = leafAngle(ant);
}

const near = ({ sx, sy }, { x0, y0, x1, y1 }) => sx > x0 - 270 && sx < x1 + 270 && sy > y0 - 270 && sy < y1 + 270;

// Distance out of the floor, negative on it. It starts below the back wall, that nobody climbs, and goes on behind the front wall.
const offFloor = ([x, y], unit) => {
  const k = unit.burrowed ? TINY : 1;
  return Math.max(outside([x, y], unit), outside([x, y - BACK * k], unit), outside([x, y + FRONT * k], unit));
};

/** Whether it is in a hollow of thief ants, where only the small ones fit. */
function burrowed({ x0: x, y0: y }) {
  return [...known.rooms.values()].some((room) => room.tiny && Math.hypot((x - room.x) / room.rx, (y - room.y) / room.ry) < 1)
    || [...known.tunnels.values()].some(({ shown, box }) => shown && x > box[0] && x < box[2] && y > box[1] && y < box[3]
      && shown.some(([px, py]) => Math.hypot(px - x, py - y) < GALLERY * TINY + 4));
}

/** Keeps where a unit stands between the walls, until it moves or more is known of the nest. */
function situate(unit) {
  const { x0: x, y0: y } = unit;
  if (unit.site?.x !== x || unit.site.y !== y || unit.site.carvings !== carvings) {
    unit.burrowed = [...nests.values()].some(({ tiny }) => tiny) && burrowed(unit);
    unit.site = { x, y, carvings, burrowed: unit.burrowed, out: outside([x, y], unit), offFloor: offFloor([x, y], unit) };
    unit.site.sink = sink(unit);
    if (unit.type === 'spider') unit.narrow = narrow([x, y]);
  }
  unit.burrowed = unit.site.burrowed;
}

/** How much lower a unit stands in a gallery. Nothing in a room, at an opening, or where nothing is carved yet. */
function sink(unit) {
  const { x, y, out } = unit.site;
  const k = unit.burrowed ? TINY : 1;
  const from = [-out / 15 / k, ...layout.portals.map((p) => (Math.hypot(x - p.x, y - p.y) - 15 * k) / 50 / k)];
  for (const room of known.rooms.values()) if (!room.passage) from.push((Math.hypot((x - room.x) / room.rx, (y - room.y) / room.ry) - 1) * room.ry / 50 / k);
  return SINK * k * clamp(Math.min(...from), 0, 1);
}

/** How far a spider has folded its legs: from 0, one length away from the walls of a room, to 1 in a gallery. */
function narrow([x, y]) {
  const gaps = [...known.rooms.values()].filter((room) => !room.passage).map((room) => (Math.hypot((x - room.x) / room.rx, (y - room.y) / room.ry) - 1) * room.ry);
  return clamp(1 + Math.min(...gaps) / 100, 0, 1);
}

// Distance out of the anthill, negative inside: beyond the closest wall, or into what stands in a room.
function outside([x, y], unit) {
  const slight = isThief(unit) || isMealybug(unit) || unit.type === 'springtail' || unit.burrowed;
  const [column, row] = [Math.floor(x / CELL), Math.floor(y / CELL)];
  const key = (column * 1e4 + row) * 2 + (slight ? 1 : 0);
  if (!cells.has(key)) {
    // Only the walls that are the closest somewhere in this cell.
    const [cx, cy] = [(column + .5) * CELL, (row + .5) * CELL];
    const gaps = walls.filter(({ tiny }) => slight || !tiny).map((wall) => [wall, wall.gap(cx, cy)]);
    const least = Math.min(...gaps.map(([, gap]) => gap));
    cells.set(key, gaps.filter(([, gap]) => gap <= least + CELL * Math.SQRT2).map(([wall]) => wall));
  }
  let out = 1000;
  for (const { box, gap } of cells.get(key)) {
    if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]) out = Math.min(out, gap(x, y));
  }
  return out;
}

/** Keeps a shifted unit off the walls: it slides along them. */
function confine(unit, radius) {
  const shift = Math.hypot(unit.ox, unit.oy);
  if (kind !== 'interior' || shift < 1) return;
  const most = Math.max(-radius, unit.site.offFloor) + .5;
  if (unit.site.offFloor + shift <= most) return;   // too far from the walls to reach them
  const at = (dx, dy) => offFloor([unit.x0 + unit.ox + dx, unit.y0 + unit.oy + dy], unit);
  for (let i = 0; i < 3; i++) {
    const out = at(0, 0);
    if (out <= most) return;
    const [gx, gy] = [at(1, 0) - out, at(0, 1) - out];
    const slope = Math.hypot(gx, gy) || 1;
    unit.ox -= gx / slope * (out - most);
    unit.oy -= gy / slope * (out - most);
  }
}

/** Small bar over a unit that is hurt. */
function drawLife(unit) {
  const k = grain(unit);
  const [x, y] = [unit.sx - 17 * k, unit.sy - (reachOf(unit) || 20) * 1.1 - 14 * k];
  ctx.fillStyle = 'rgba(24,16,10,.75)';
  ctx.fillRect(x - k, y - k, 36 * k, 6 * k);
  ctx.fillStyle = unit.life > .5 ? '#7ec850' : unit.life > .25 ? '#f0b62e' : '#e2452f';
  ctx.fillRect(x, y, 34 * k * unit.life, 4 * k);
}

/** Digit that selects an ant, beside it. */
function drawShortcut(unit) {
  const [x, y] = middle(unit);
  const far = (reachOf(unit) || 25) * .75 + 6 / camera.zoom;
  ctx.font = `700 ${14 / camera.zoom}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4 / camera.zoom;
  ctx.strokeStyle = 'rgba(30,20,10,.75)';
  ctx.strokeText(unit.shortcut, x + far, y - far);
  ctx.fillStyle = '#fff4bd';
  ctx.fillText(unit.shortcut, x + far, y - far);
}

/** Over an ant when two colonies meet: a green disc on yours, a red triangle on the others. As large at any zoom. */
function drawSide(unit) {
  const size = 5 / camera.zoom;
  const [x, y] = [unit.sx, unit.sy - (reachOf(unit) || 20) * 1.1 - 22 * grain(unit) - size];
  ctx.beginPath();
  if (unit.mine) ctx.arc(x, y, size, 0, TAU);
  else {
    ctx.moveTo(x - size * 1.2, y - size);
    ctx.lineTo(x + size * 1.2, y - size);
    ctx.lineTo(x, y + size * 1.1);
    ctx.closePath();
  }
  ctx.lineWidth = 3 / camera.zoom;
  ctx.strokeStyle = 'rgba(24,16,10,.75)';
  ctx.stroke();
  ctx.fillStyle = unit.mine ? '#6fd34a' : '#f0402f';
  ctx.fill();
}

function tracePlan(plan) {
  if (plan.kind === 'room') ctx.ellipse(plan.x, plan.y, plan.rx, plan.ry, 0, 0, TAU);
  else polyline(ctx, plan.line);
}

/** Both walls of a gallery. */
function traceWalls(line, half = GALLERY) {
  for (const side of [-half, half]) {
    polyline(ctx, line.map(([x, y], i) => {
      const [[ax, ay], [bx, by]] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const long = Math.hypot(bx - ax, by - ay) || 1;
      return [x - (by - ay) / long * side, y + (bx - ax) / long * side];
    }));
  }
}

const rubbles = new Map();

/** Rubble left in a room, painted again when it has moved by a few pixels. */
function rubbleOf(plan) {
  const key = plan.cavity.map((v) => Math.round(v / 3)).join();
  if (rubbles.get(plan.id)?.key !== key) rubbles.set(plan.id, { key, ...rubble(plan, plan.cavity) });
  return rubbles.get(plan.id);
}

/** Sketch in dotted lines, over the part that is already dug, with a heap of earth where ants work. That of others is red, and lets the nest show through. */
function drawPlan(plan) {
  ctx.save();
  const all = (things) => (plan.tiny ? things.map(grown) : things);
  if (plan.tiny) {
    ctx.scale(TINY, TINY);
    plan = grown(plan);
  }
  if (plan.kind === 'tunnel') {
    // It stops at the walls of the rooms.
    ctx.beginPath();
    ctx.rect(0, 0, layout.width / TINY, layout.height / TINY);
    for (const room of all([...plans.filter((p) => p.kind === 'room' && !p.clearing), ...[...known.rooms.values()].filter((r) => !r.passage && !plans.some((p) => !p.clearing && p.x === r.x && p.y === r.y))])) {
      ctx.moveTo(room.x + room.rx, room.y);
      ctx.ellipse(room.x, room.y, room.rx, room.ry, 0, 0, TAU);
    }
    ctx.clip('evenodd');
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  if (plan.foreign) ctx.globalAlpha = .35;
  if (!plan.clearing) {
    ctx.fillStyle = ctx.strokeStyle = '#6d4d33';
    ctx.lineWidth = 74;
    ctx.beginPath();
    if (plan.cavity) {
      const { canvas, x, y, width, height } = rubbleOf(plan);
      ctx.drawImage(canvas, x, y, width, height);
    } else if (plan.kind === 'tunnel') {
      for (const way of plan.dug) polyline(ctx, way);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = plan.foreign ? 'rgba(255,106,77,.9)' : plan.filling ? 'rgba(255,170,120,.85)' : 'rgba(255,240,200,.8)';
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 11]);
  ctx.beginPath();
  if (plan.kind === 'room') tracePlan(plan);
  else traceWalls(plan.line);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  if (plan.tiny) ctx.scale(TINY, TINY);
  if (!plan.cavity) for (const heap of plan.heaps) drawRubble(ctx, ...heap);
  const [x, y] = plan.kind === 'room' ? [plan.x, plan.y] : plan.line[Math.floor(plan.line.length / 2)];
  const title = plan.rx > 40 ? plan.name : sun ? '▼' : { 'Stairs up': '▲', 'Stairs down': '▼' }[plan.name];
  if (plan.kind === 'room' && title) {
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(24,16,10,.75)';
    ctx.strokeText(title, x, y + (plan.rx > 40 ? -8 : 8));
    ctx.fillStyle = '#fff0c8';
    ctx.fillText(title, x, y + (plan.rx > 40 ? -8 : 8));
  }
  if (plan.progress && plan.kind === 'room') {
    ctx.fillStyle = 'rgba(24,16,10,.75)';
    ctx.fillRect(x - 41, y + 5, 82, 9);
    ctx.fillStyle = '#f0c96a';
    ctx.fillRect(x - 40, y + 6, 80 * Math.min(1, plan.progress), 7);
  }
  ctx.restore();
}

/** Where the cross that gives up a site is, just below it. */
function crossOf({ kind: form, name, x, y, ry, line, tiny, foreign }) {
  if (foreign || name === 'Crossing') return null;   // it goes with its gallery
  const gap = 15 / camera.zoom;
  if (form === 'room') return [x, y + ry + gap];
  const i = Math.floor(line.length / 2);
  const [[ax, ay], [bx, by]] = [line[i - 1], line[Math.min(i + 1, line.length - 1)]];
  const side = (GALLERY * (tiny ? TINY : 1) + gap) / (Math.hypot(bx - ax, by - ay) || 1) * (bx < ax ? -1 : 1);
  return [line[i][0] - (by - ay) * side, line[i][1] + (bx - ax) * side];
}

const crossAt = ([x, y]) => plans.find((plan) => {
  const spot = crossOf(plan);
  return spot && Math.hypot(spot[0] - x, spot[1] - y) < 11 / camera.zoom;
});

function drawCross(plan) {
  const spot = crossOf(plan);
  if (!spot) return;
  ctx.save();
  ctx.translate(...spot);
  ctx.scale(1 / camera.zoom, 1 / camera.zoom);
  ctx.fillStyle = crossAt(pointer) === plan ? '#c8402c' : 'rgba(252,247,234,.9)';
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = crossAt(pointer) === plan ? '#fff' : '#3f2d20';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const k of [-1, 1]) {
    ctx.moveTo(-3.2, -3.2 * k);
    ctx.lineTo(3.2, 3.2 * k);
  }
  ctx.stroke();
  ctx.restore();
}

const REACH = {
  queen: 48, major: 30, honeypot: 34, spider: 90, silverfish: 44, firebug: 28, young_firebug: 24, baby_firebug: 17, ladybird: 66, ladybird_larva: 62, ladybird_pupa: 44, small_woodlouse: 38, woodlouse: 56,
  big_woodlouse: 80, grasshopper: 66, caterpillar: 66, caterpillar_pupa: 56, mantis: 120,
  amazon_worker: 40, amazon_queen: 60, princess: 48, prince: 28, amazon_princess: 60, amazon_prince: 28,
  thief_worker: 11, thief_queen: 21, thief_egg: 5, thief_larva: 8, thief_pupa: 9, mealybug: 10, baby_mealybug: 8, small_baby_mealybug: 6, crumb: 8,
  larva: 22, cocoon: 26, amazon_egg: 18, amazon_larva: 26, amazon_cocoon: 30,
};
const reachOf = ({ type, size = 1 }) => REACH[type.replace('dead_', '')] * size;

function middle(unit) {
  if (unit.hanging) return [unit.sx, unit.sy + (unit.type === 'worker' ? 14 : 32)];
  if (unit.type === 'caterpillar_pupa' && unit.up) return [unit.x0, unit.y0 + 64];
  const back = { queen: 24, honeypot: 24, spider: 30, thief_queen: 8 }[unit.type] || 0;
  return [unit.sx - Math.cos(unit.angle) * back, unit.sy - Math.sin(unit.angle) * back];
}

/** Lines do not grow with the zoom once it is close. */
const fine = (width) => width / Math.max(1, camera.zoom / 2);

function ring(unit, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = fine(width);
  ctx.beginPath();
  ctx.arc(...middle(unit), reachOf(unit) || 25, 0, TAU);
  ctx.stroke();
}

// ---------------------------------------------------------------- input

let selected = null;
let hovered = null;
let prey = null;       // what a right click would act on: { thing, action }
let doorway = null;
let perch = null;      // stalactite that a click would send the ant to
let marker = null;
let drag = null;
let nectar = null;     // aphid whose drop a left click would collect
let touch = false;     // whether the last pointer was a finger
let armed = false;     // whether the next touch acts, as a right click does
const reach = () => (touch ? 26 : 16) / camera.zoom;

/** Panel of the queen: minutes between two eggs, and share of the majors among them. */
function showLaying(unit) {
  laying.hidden = eggs.hidden = !unit?.type.endsWith('queen') || !unit.mine;
  if (laying.hidden) return;
  const { minutes, majors } = queens.find((queen) => queen.queen === unit.id);
  paceSlider.value = minutes ? Math.log(minutes) / Math.log(layout.maxLayingMinutes) * 100 : 100;
  majorSlider.value = majors;
  majorSlider.parentElement.hidden = isAmazon(unit) || isThief(unit);   // they have none
  lockMajors();
  showSliders();
}

/** The share of majors is only chosen in the royal chamber, and not while the colony lacks winged ants. */
function lockMajors() {
  const queen = queens.find((one) => one.queen === selected);
  majorSlider.disabled = !queen?.royal || heirless;
  laying.lastElementChild.textContent = heirless ? 'Not enough winged ants in the princely chamber: she lays nothing else.' : majorSlider.parentElement.hidden ? '' : 'Majors: only in the royal chamber.';
  for (const one of [laying, eggs]) one.classList.toggle('warning', heirless);
}

// Logarithmic slider, from 1 minute to the longest interval, which means never.
function chosenPace() {
  const minutes = Math.round(layout.maxLayingMinutes ** (paceSlider.value / 100));
  return minutes < layout.maxLayingMinutes ? minutes : null;
}

function showSliders() {
  const minutes = chosenPace();
  paceSlider.previousElementSibling.textContent = minutes ? `every ${minutes} min` : 'never';
  majorSlider.previousElementSibling.textContent = `${majorSlider.value} %`;
}

if (layout.thief) document.getElementById('winged').title = 'Queens';
laying.addEventListener('input', showSliders);
paceSlider.addEventListener('change', () => post(units.get(selected), 'laying', { minutes: chosenPace() }));
majorSlider.addEventListener('change', () => post(units.get(selected), 'laying', { majors: Number(majorSlider.value) }));

idleButton.addEventListener('click', async () => {
  const { ant } = await (await fetch(`/api/idle/?after=${selected ?? ''}`)).json();
  if (ant) join(ant.id, ant.instance);
});

document.getElementById('queen').addEventListener('click', () => {
  if (!queens.length) return;
  const { queen, instance } = queens[(queens.findIndex((one) => one.queen === selected) + 1) % queens.length];
  join(queen, instance);
});

const develop = (tool, body = {}) => fetch(`/api/${tool}/`, {
  method: 'POST', body: JSON.stringify(body), headers: { 'X-CSRFToken': document.cookie.match(/csrftoken=(\w+)/)[1] },
});
fogButton?.addEventListener('click', async () => {
  await develop('fog');
  await refresh();
});
// The game runs by itself, minute after minute, and the player only watches.
const skipping = document.getElementById('skipping');
skipping?.addEventListener('keydown', (event) => event.stopPropagation());
for (const button of document.querySelectorAll('#dev [value]')) {
  button.addEventListener('click', async () => {
    take(null);
    select(null);
    const [title, bar] = skipping.children;
    title.textContent = button.textContent;
    [bar.value, bar.max] = [0, button.value];
    skipping.showModal();
    while (skipping.open && bar.value < bar.max && (await develop('skip', { seconds: 60 })).ok) bar.value++;
    skipping.close();
    await refresh();
  });
}

deselect.addEventListener('click', () => (tool ? take(null) : select(null)));

function select(unit) {
  if (selected !== null && units.has(selected)) units.get(selected).selected = false;
  selected = unit ? unit.id : null;
  prey = nectar = null;
  armed = false;
  showLaying(unit);
  deselect.hidden = !unit && !tool;
  if (unit) unit.selected = true;
}

// ---------------------------------------------------------------- building

let tool = null;       // { name, path, bent, refused }: a type of room, `tunnel` or `fill`; `path` holds the bends of a gallery, the last one made at `bent`
let pointer = [0, 0];

function take(name, path = []) {
  tool = name && { name, path };
  armed = false;
  if (name) unfold();   // the map is what matters now
  works.classList.toggle('chosen', Boolean(name));
  for (const button of workshop.querySelectorAll('button')) button.classList.toggle('chosen', button.value === name);
  const stairs = Boolean(name?.startsWith('stairs'));
  document.getElementById('stairs').classList.toggle('chosen', stairs);
  document.getElementById('build').classList.toggle('chosen', Boolean(name) && !stairs && !['tunnel', 'fill'].includes(name));
  stage.style.cursor = name ? 'crosshair' : 'grab';
  prey = nectar = null;
  deselect.hidden = !tool && selected === null;
}

if (kind !== 'plant') {
  const list = workshop.querySelector('div');
  const entry = (value, textContent) => Object.assign(document.createElement('button'), { value, textContent });
  for (const { type, name: [group, choice] } of layout.rooms) {
    if (!choice) {
      list.append(entry(type, group));
      continue;
    }
    if (type.startsWith('stairs')) {
      document.querySelector('#stairs + div').append(entry(type, choice));
      continue;
    }
    let menu = list.querySelector(`[data-group="${group}"]`);
    if (!menu) {
      menu = document.createElement('details');
      menu.dataset.group = group;
      menu.name = 'rooms';
      menu.append(Object.assign(document.createElement('summary'), { textContent: group }), document.createElement('div'));
      list.append(menu);
    }
    menu.lastElementChild.append(entry(type, choice));
  }
  for (const button of workshop.querySelectorAll('button[value]')) {
    button.addEventListener('click', () => take(tool?.name === button.value ? null : button.value));
  }
  workshop.hidden = false;
  if (sun) {   // only stairs there, and only down
    workshop.classList.add('garden');
    document.getElementById('stairs').addEventListener('click', (event) => {
      event.preventDefault();
      take(tool ? null : 'stairs_down');
    });
  }
}

/** The building tools and the sliders of the queen are folded behind one button each. So are the levels, on a small screen. */
function unfold(panel) {
  for (const one of [nav, workshop, laying]) one.classList.toggle('open', one === panel && !one.classList.contains('open'));
  for (const menu of workshop.querySelectorAll('details')) menu.open = false;
  eggs.classList.toggle('chosen', laying.classList.contains('open'));
}
nav.addEventListener('click', (event) => {
  if (!small.matches || !event.target.closest('.here')) return;
  event.preventDefault();
  unfold(nav);
});
works.hidden = kind !== 'interior';
works.addEventListener('click', () => (tool ? take(null) : unfold(workshop)));
eggs.addEventListener('click', () => unfold(laying));
document.getElementById('fold').addEventListener('click', () => unfold());

const nearLine = (point, { line, tiny }) => line.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) < (tiny ? 15 : 40));

/** Room or gallery under the point, dug or only sketched, that a gallery may start from or end at. */
function placeAt([x, y]) {
  const rooms = [...plans.filter((p) => p.kind === 'room'), ...known.rooms.values()];
  const tunnels = [...plans.filter((p) => p.kind === 'tunnel'), ...known.tunnels.values()];
  return rooms.find((r) => Math.hypot((x - r.x) / Math.max(r.rx, r.tiny ? 17 : 52), (y - r.y) / Math.max(r.ry, r.tiny ? 17 : 52)) < 1) || tunnels.find((t) => nearLine([x, y], t));
}

async function useTool(point) {
  const { name, path, bent } = tool;
  // A double click ends a gallery in the earth.
  const ends = path.length > 1 && performance.now() - bent < 450 && Math.hypot(point[0] - path.at(-1)[0], point[1] - path.at(-1)[1]) * camera.zoom < (touch ? 30 : 12);
  if (name === 'tunnel' && !ends) {
    const place = placeAt(point);
    if (!path.length && !place) {
      tool.refused = performance.now();
      return;
    }
    // Each click in the earth is a bend; the gallery ends at another place.
    if (!path.length || !place || place.id === placeAt(path[0])?.id) {
      path.push(point);
      tool.bent = performance.now();
      return;
    }
  }
  const response = await fetch('/api/plans/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': document.cookie.match(/csrftoken=(\w+)/)[1] },
    body: JSON.stringify({ floor: layout.id, tool: name, ...(name === 'tunnel' ? { path: ends ? path : [...path, point] } : { at: point }) }),
  });
  if (!response.ok) {
    if (tool) tool.refused = performance.now();
    return;
  }
  // A new room has to be linked by a gallery.
  if ((await response.json()).link) take('tunnel', [point]);
  else take(null);
  await refresh();
}

/** Forgets the last bend, then the tool. */
function stepBack() {
  if (tool.path.length > 1) tool.path.pop();
  else take(null);
}

/** Smooth line through the bends, as the server draws it. */
function winding(points) {
  const line = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 2)], points[i - 1], points[i], points[Math.min(points.length - 1, i + 1)]];
    const steps = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / (layout.thief ? 20 * TINY : 20)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      line.push([0, 1].map((k) => b[k] + t / 2 * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])))));
    }
  }
  return line;
}

/** The sketch under the pointer, red for a moment when it is refused. */
function drawTool() {
  const { name, path, refused } = tool;
  ctx.strokeStyle = performance.now() - refused < 900 ? '#ff5a45' : name === 'fill' ? '#ffaa78' : '#fff0c0';
  ctx.lineWidth = 3 / camera.zoom;
  ctx.setLineDash([5 / camera.zoom, 9 / camera.zoom]);
  ctx.beginPath();
  // Over a room, a type changes its use.
  const place = placeAt(pointer);
  const half = layout.thief ? GALLERY * TINY : GALLERY;
  if (name === 'tunnel') {
    if (path.length) traceWalls(winding([...path, pointer]), half);
    ctx.moveTo(pointer[0] + half, pointer[1]);
    ctx.arc(...pointer, half, 0, TAU);
  } else if (name === 'fill' && place) {
    if (place.line) traceWalls(place.line, place.tiny ? GALLERY * TINY : GALLERY);
    else ctx.ellipse(place.x, place.y, place.rx, place.ry, 0, 0, TAU);
  } else if (name === 'fill') {
    ctx.arc(...pointer, 24, 0, TAU);
  } else {
    const room = !name.startsWith('stairs') && place?.outline && !place.passage && place;
    // Stairs open in a gallery too.
    const nearest = (line) => line.reduce((a, b) => (Math.hypot(a[0] - pointer[0], a[1] - pointer[1]) < Math.hypot(b[0] - pointer[0], b[1] - pointer[1]) ? a : b));
    const spot = name.startsWith('stairs') && place?.line ? nearest(place.line) : name.startsWith('stairs') && place?.rx < 40 ? [place.x, place.y] : pointer;
    const { x, y, rx, ry } = room || { x: spot[0], y: spot[1], ...layout.rooms.find((r) => r.type === name) };
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

const cargoOf = (ant) => [...units.values()].find((u) => u.carrier === ant.id);

// They only hunt and raid.
const isAmazon = (ant) => ant.type.startsWith('amazon');

const commandable = (unit) => unit.mine && unitTypes[unit.type].category === 'ant';

function unitAt([x, y]) {
  let best = null;
  let bestDistance = Infinity;
  for (const unit of units.values()) {
    if (!commandable(unit)) continue;
    const [mx, my] = middle(unit);
    const d = Math.hypot(mx - x, my - y);
    if (d < Math.max(REACH[unit.type] || 25, reach()) && d < bestDistance) [best, bestDistance] = [unit, d];
  }
  return best;
}

/** Aphid whose drop a left click would collect. */
function nectarAt([x, y], ant) {
  if (!unitTypes[ant.type].canCarry || isAmazon(ant) || cargoOf(ant)) return null;
  const radius = Math.max(16 * grain(ant), reach());
  return [...units.values()].filter((u) => u.ripeness === 1 && !u.carrier && isMealybug(u) === isThief(ant))
    .map((u) => [u, Math.min(Math.hypot(u.sx - x, u.sy - y), Math.hypot(honeydewSpot(u)[0] - x, honeydewSpot(u)[1] - y))])
    .filter(([, d]) => d < radius).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
}

/** Heap of earth under the point, where an ant can be put to work. */
function heapAt([x, y]) {
  for (const plan of plans.filter((p) => !p.foreign)) {
    if (plan.cavity) {
      // The whole rubble can be clicked.
      const [cx, cy, rx, ry] = plan.cavity;
      if (Math.hypot((x - plan.x) / plan.rx, (y - plan.y) / plan.ry) < 1 && Math.hypot((x - cx) / rx, (y - cy) / ry) > .85) {
        return { thing: plan, action: 'dig', heap: [Math.round(x), Math.round(y)] };
      }
      continue;
    }
    const heap = plan.heaps.find(([hx, hy]) => Math.hypot(hx - x, hy - y) < (plan.tiny ? 21 : 62));
    if (heap) return { thing: plan, action: 'dig', heap };
  }
  return null;
}

// Queens only carry brood and aphids.
const lifts = (ant) => unitTypes[ant.type].canCarry || /queen$/.test(ant.type);

/** What a right click would act on. */
function preyAt([x, y], ant) {
  // In a mill, a major grinds the seeds.
  const grindable = (thing) => ant.type === 'major' && unitTypes[thing.type].grindable && roomAt([thing.x, thing.y], 'mill');
  let best = null;
  let bestDistance = Infinity;
  const consider = (thing, action, [px, py], radius) => {
    const d = Math.hypot(px - x, py - y);
    const rank = action === 'carve' ? d + 1000 : d;   // the dead lie under everything else
    if (d < radius && rank < bestDistance) [best, bestDistance] = [{ thing, action }, rank];
  };
  for (const thing of units.values()) {
    if (thing.carrier || thing.flies) continue;
    if (ant.honeydew && (thing.hangs || /honeypot|queen$/.test(thing.type))) consider(thing, 'feed', middle(thing), REACH[thing.type] || 25);
    const { category, carriable } = unitTypes[thing.type];
    const enemy = thing.foreign && category !== 'brood' || ['insect', 'spider'].includes(category) || thing.infected && thing !== ant;
    if (!enemy && !carriable) continue;
    if (!unitTypes[ant.type].canCarry && !['aphid', 'brood'].includes(category)) continue;
    if (isAmazon(ant) && !enemy && category !== 'brood' && !thing.left && thing.type !== 'insect_piece') continue;
    if (category === 'aphid' && isMealybug(thing) !== isThief(ant)) continue;
    const feast = isThief(ant) && thing.type === 'dead_springtail';   // carried whole
    if (isThief(ant) && category === 'item' && !thing.left && thing.type !== 'soil') continue;
    consider(thing, enemy ? 'hunt' : thing.left && !feast ? 'carve' : grindable(thing) ? 'grind' : 'grab', [thing.sx, thing.sy], Math.max(reachOf(thing) || 16, reach()));
  }
  if (isAmazon(ant) || !unitTypes[ant.type].canCarry) return best;
  const heap = heapAt([x, y]);
  if (heap) return heap;
  if (best) return best;
  const plan = plans.find((p) => !p.foreign && (p.kind === 'room' ? Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry) < 1 : !roomAt([x, y]) && nearLine([x, y], p)));
  if (plan) return { thing: plan, action: 'dig' };
  const granary = isThief(ant) && !ant.honeydew && kind === 'interior' && roomAt([x, y], 'granary');
  if (granary && !granary.mine) return { thing: { type: 'crumb', sx: x, sy: y }, action: 'loot' };
  // Cutting a leaf destroys it: a drop of honeydew comes first.
  const drop = nectarAt([x, y], ant);
  if (drop) return { thing: drop, action: 'sip' };
  if (isThief(ant)) return null;
  for (const leaf of [...leaves.values()].reverse()) {
    if (onLeaf(leaf, [x, y], layout.plant.kind)) return { thing: leaf, action: 'cut' };
  }
  return null;
}

const portalAt = ([x, y]) => layout.portals.find((p) => (kind !== 'interior' || roomAt([p.x, p.y])) && !unseen([p.x, p.y]) && Math.hypot(p.x - x, p.y - y) < Math.max(p.radius, Math.min(40, 14 / camera.zoom)));

/** Free stalactite under the point, from which a worker can hang until it is fed. */
function perchAt([x, y], ant) {
  if (ant?.type !== 'worker' || cargoOf(ant)) return null;
  const taken = [...units.values()].filter((u) => u.hangs);
  return halls.flatMap((hall) => hall.stalactites.map(([, tip]) => tip))
    .find((tip) => Math.hypot(tip[0] - x, tip[1] - y) < 45 && !taken.some((u) => Math.hypot(u.x - tip[0], u.y - tip[1]) < 5)) ?? null;
}

// Close enough, bushes are see-through: ants are sent under them, and climb by the middle.
const closeUp = () => camera.zoom >= 1;

/** Portal of the bush under the point: the whole bush can be clicked, not only its middle. */
function bushAt([x, y]) {
  const bush = bushes.find((b) => Math.hypot(b.x - x, b.y - y) < b.radius);
  return bush && portalAt([bush.x, bush.y]);
}

async function click(point) {
  const site = crossAt(point);
  if (site) {
    await fetch(`/api/plans/${site.kind}/${site.id}/cancel/`, { method: 'POST', headers: { 'X-CSRFToken': document.cookie.match(/csrftoken=(\w+)/)[1] } });
    await refresh();
    return;
  }
  const unit = units.get(selected);
  const portal = portalAt(point) || (!closeUp() && bushAt(point));
  if (unit && portal) {
    if (await order(unit, { portal: portal.id })) crossing.set(unit.id, portal.target);
    return;
  }
  const aphid = unit && nectarAt(point, unit);
  if (aphid) {
    crossing.delete(unit.id);
    await order(unit, { action: 'sip', unit: aphid.id });
    return;
  }
  const target = unitAt(point);
  const heap = unit && unitTypes[unit.type].canCarry && heapAt(point);
  if (target) {
    select(target === unit ? null : target);
  } else if (heap) {
    crossing.delete(unit.id);
    await order(unit, { action: 'dig', x: heap.heap[0], y: heap.heap[1] });
  } else if (unit) {
    marker = { x: point[0], y: point[1], life: 1 };
    crossing.delete(unit.id);
    await order(unit, { x: point[0], y: point[1] });
  } else if (bushAt(point)) {
    enter(bushAt(point).target);
  }
}

/** Returns whether there was something to do there. */
async function rightClick(point) {
  const unit = units.get(selected);
  if (!unit) return false;
  if (cargoOf(unit) && !(unitTypes[unit.type].canCarry && heapAt(point))) {
    marker = { x: point[0], y: point[1], life: 1 };
    crossing.delete(unit.id);
    return order(unit, { action: 'drop', x: point[0], y: point[1] });
  }
  const target = lifts(unit) && preyAt(point, unit);
  if (!target) return false;
  prey = null;
  const { thing, action } = target;
  crossing.delete(unit.id);
  return order(unit, ['dig', 'loot'].includes(action) ? { action, x: point[0], y: point[1] } : action === 'cut' ? { action, leaf: thing.id } : thing.itemId ? { action, item: thing.itemId } : { action, unit: thing.id });
}

/** What the pointer is over. */
function hover(point) {
  hovered = unitAt(point);
  const ant = units.get(selected);
  doorway = portalAt(point) || (!hovered && !(ant && closeUp()) && bushAt(point));
  prey = ant && lifts(ant) ? (cargoOf(ant) ? unitTypes[ant.type].canCarry && heapAt(point) : preyAt(point, ant)) : null;
  nectar = ant ? nectarAt(point, ant) : null;
  perch = perchAt(point, ant);
}

/** Moves the view, so that a point of the world is under a point of the screen. */
function pin([x, y], { clientX, clientY }) {
  camera.x = x - (clientX - view.width / 2) / camera.zoom;
  camera.y = y - (clientY - view.height / 2) / camera.zoom;
  moveCamera();
}

/** A touch that acts. When there is nothing to act on, the button stays on for another try. */
async function act(point) {
  pointer = point;
  armed = false;
  if (!await rightClick(point) && units.has(selected)) {
    armed = true;
    marker = { x: point[0], y: point[1], life: 1, refused: true };
  }
}

const fingers = new Map();
let pinch = null;      // two fingers: { gap, zoom, held }, with the point of the world held between them
const between = () => {
  const [a, b] = [...fingers.values()];
  return { gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 };
};

function release(event) {
  fingers.delete(event.pointerId);
  clearTimeout(drag?.press);
  drag = pinch = null;
  if (touch) hovered = prey = nectar = doorway = perch = null;   // a finger does not hover
}

stage.addEventListener('pointerdown', (event) => {
  if (event.button) return;
  stage.setPointerCapture(event.pointerId);
  touch = event.pointerType === 'touch';
  const point = toWorld(event);
  drag = { x: event.clientX, y: event.clientY, cx: camera.x, cy: camera.y, moved: fingers.size > 0 };
  unfold();
  if (!touch) return;
  pointer = point;
  fingers.set(event.pointerId, event);
  if (fingers.size > 1) {
    release({});
    const { gap, ...middle } = between();
    pinch = { gap, zoom: camera.zoom, held: toWorld(middle) };
  } else if (!tool) {
    hover(point);
    // A long press acts, without the button.
    const pressed = drag;
    drag.press = setTimeout(() => {
      if (!units.has(selected)) return;
      pressed.moved = pressed.still = true;
      navigator.vibrate?.(15);
      act(point).then(() => { armed = false; });
    }, 450);
  }
});
stage.addEventListener('pointermove', (event) => {
  if (fingers.has(event.pointerId)) fingers.set(event.pointerId, event);
  if (pinch) {
    const { gap, ...middle } = between();
    camera.zoom = clamp(pinch.zoom * gap / pinch.gap, .2, MAX_ZOOM);
    pin(pinch.held, middle);
    return;
  }
  if (!drag) {
    if (event.pointerType === 'touch') return;
    touch = false;
    const point = toWorld(event);
    pointer = point;
    if (tool) return;
    hover(point);
    stage.style.cursor = hovered || doorway || nectar || perch || prey?.heap || crossAt(point) ? 'pointer' : selected ? 'crosshair' : 'grab';
    return;
  }
  if (touch && tool) {   // one finger moves the sketch, two move the map
    pointer = toWorld(event);
    return;
  }
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  drag.moved ||= Math.hypot(dx, dy) > (touch ? 10 : 6);
  if (drag.moved && !drag.still) {
    clearTimeout(drag.press);
    camera.x = drag.cx - dx / camera.zoom;
    camera.y = drag.cy - dy / camera.zoom;
    moveCamera();
  }
});
stage.addEventListener('pointerup', (event) => {
  const { moved } = drag || { moved: true };
  release(event);
  if (moved) return;
  const point = toWorld(event);
  if (touch) pointer = point;
  (tool ? useTool : armed && !crossAt(point) ? act : click)(point);
});
stage.addEventListener('pointercancel', release);
stage.addEventListener('wheel', (event) => {
  event.preventDefault();
  const point = toWorld(event);
  camera.zoom = clamp(camera.zoom * Math.exp(-event.deltaY * .0012), .2, MAX_ZOOM);
  pin(point, event);
}, { passive: false });
stage.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  if (touch) return;   // some phones send one after a long press
  if (tool) stepBack();
  else rightClick(toWorld(event));
});
actButton.addEventListener('click', () => {
  if (tool) stepBack();
  else armed = !armed;
});
centre.addEventListener('click', recentre);

function recentre() {
  const unit = units.get(selected);
  if (!unit) return;
  [camera.x, camera.y] = [unit.sx, unit.sy];
  moveCamera();
}

/** The buttons that depend on the selected ant, and on where it is. */
function showActions(chosen, { x0, y0, x1, y1 }) {
  actButton.hidden = tool ? !tool.path.length : !chosen || !lifts(chosen);
  actButton.classList.toggle('undo', Boolean(tool));
  actButton.classList.toggle('chosen', armed);
  centre.hidden = !chosen || chosen.sx > x0 && chosen.sx < x1 && chosen.sy > y0 && chosen.sy < y1;
}

addEventListener('keydown', (event) => {
  // By the place of the key: digits need Shift on some keyboards.
  const [, digit] = event.code.match(/^(?:Digit|Numpad)(\d)$/) || [];
  if (digit && !event.altKey && !event.metaKey) {
    event.preventDefault();   // browsers change tab or zoom
    if (event.ctrlKey && units.has(selected)) post(units.get(selected), 'shortcut', { key: Number(digit) });
    else if (shortcuts[digit]) join(shortcuts[digit].id, shortcuts[digit].instance, camera.zoom);
  }
  if (event.code === 'Space') {
    event.preventDefault();   // it would press the last button again
    recentre();
  }
  if (event.key !== 'Escape') return;
  if (tool) take(null);
  else if (kind === 'plant') enter({ kind: 'exterior' });
  else select(null);
});
addEventListener('resize', resize);

// ---------------------------------------------------------------- frame

let last = performance.now();

const backdrop = canvasOf(1, 1);

/** Units underground. Those in the nests of thief ants are only hidden by its walls, and the others only by theirs. */
function drawUnderground(crew, draw) {
  const small = crew.filter((unit) => unit.burrowed);
  if (!small.length) return drawBehindWalls(crew, draw, false);
  drawBehindWalls(crew.filter((unit) => !unit.burrowed), draw, false);
  return drawBehindWalls(small, draw, true);
}

/** Units underground, from the back: the heaps, then the earth in front of a room or a gallery, hide what is behind them. */
function drawBehindWalls(crew, draw, tiny) {
  const walls = [...nests.values()].filter((nest) => nest.tiny === tiny).map(({ bare }) => bare);
  // The sketches, already drawn, are put back below at the end.
  const [canvas, c] = backdrop;
  [canvas.width, canvas.height] = [stage.width, stage.height];
  c.drawImage(stage, 0, 0);
  aim(ctx);
  const { in: inside = [], out = [] } = Object.groupBy(crew, (unit) => ((units.has(unit.carrier) ? outside([unit.x0, unit.y0], unit) : unit.site.out) < 20 ? 'in' : 'out'));
  const heaps = walls.flatMap((nest) => nest.heaps).sort((a, b) => a.foot - b.foot);
  const hide = ({ canvas: heap, x, y, width, height }) => {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(heap, x, y, width, height);
    ctx.globalCompositeOperation = 'source-over';
  };
  for (const unit of inside) {
    while (heaps.length && heaps[0].foot < unit.sy) hide(heaps.shift());
    draw(unit);
  }
  heaps.forEach(hide);
  ctx.globalCompositeOperation = 'destination-out';
  for (const { front, x, y, width, height } of walls) ctx.drawImage(front, x, y, width, height);
  ctx.globalCompositeOperation = 'source-over';
  out.forEach(draw);   // at work in a site, that is not carved yet
  ctx.globalCompositeOperation = 'destination-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(groundCtx.getTransform());
}

function frame(t) {
  const dt = Math.min(.1, (t - last) / 1000);
  last = t;
  const halfW = view.width / 2 / camera.zoom;
  const halfH = view.height / 2 / camera.zoom;
  const rect = { x0: camera.x - halfW, y0: camera.y - halfH, x1: camera.x + halfW, y1: camera.y + halfH };
  if (dirty) {
    aim(groundCtx);
    const missing = paintGround(groundCtx, rect);
    props.style.transform = `translate(${view.width / 2 - camera.x * camera.zoom}px, ${view.height / 2 - camera.y * camera.zoom}px) scale(${camera.zoom})`;
    dirty = Boolean(missing);
  }

  aim(ctx);
  plans.forEach(drawPlan);
  const now = gameTime();
  const visible = [];
  for (const unit of units.values()) place(unit, now, dt);
  if (kind === 'interior') for (const unit of units.values()) situate(unit);
  if (kind !== 'plant') crowd([...units.values()].filter((unit) => near(unit, rect)), unitTypes, dt, confine);   // up there, they use both sides of the wood
  if (kind === 'interior') for (const unit of units.values()) if (!unit.up) unit.sy += unit.site.sink;
  for (const unit of units.values()) {
    if (units.has(unit.carrier)) hold(unit, units.get(unit.carrier));
    const { category, body, grindable } = unitTypes[unit.type];
    if (category === 'brood' || grindable || unit.type === 'soil') rock(unit, body[1], FLAT.has(unit.type) || unit.type.endsWith('larva'), dt);
    if (near(unit, rect)) visible.push(unit);
  }
  // A load is drawn right over its carrier, a dead insect under everybody.
  const depth = (unit) => (unit.left ? -Infinity : units.has(unit.carrier) ? units.get(unit.carrier).sy + .01 : unit.sy);
  const draw = (unit) => drawUnit(ctx, unit, unitTypes[unit.type].category, t, sun);
  const grounded = visible.sort((a, b) => depth(a) - depth(b) || 0).filter((unit) => !unit.flies);
  if (kind === 'interior') drawUnderground(grounded, draw);
  else grounded.forEach(draw);

  if ([...units.values()].some((unit) => unit.type === 'zombie_worker')) drawSporeRain(ctx, { ...rect, x0: Math.max(0, rect.x0), x1: Math.min(layout.width, rect.x1) }, t);

  while (meals.length && t - meals[0].since > MEAL) meals.shift();
  for (const { ant, pit, since } of meals) drawMeal(ctx, pit, ant, clamp((t - since) / MEAL, 0, 1), t);
  visible.filter((unit) => unit.strikes === 'acid' && units.has(unit.foe)).forEach((unit) => drawAcid(ctx, unit, units.get(unit.foe), t));
  visible.filter((unit) => unit.digging).forEach((unit) => drawCrumbs(ctx, unit, t));
  visible.filter((unit) => unit.life !== null && !unit.itemId).forEach(drawLife);
  const ants = visible.filter((unit) => unitTypes[unit.type].category === 'ant' && (unit.mine || unit.foreign));
  if (ants.some((unit) => unit.mine) && ants.some((unit) => unit.foreign)) ants.forEach(drawSide);
  visible.filter((unit) => unit.mine && unit.shortcut !== null).forEach(drawShortcut);

  const chosen = units.get(selected);
  showActions(chosen, rect);
  // Bushes fade as the view closes in.
  const veil = 1 - .55 * clamp((camera.zoom - .8) / .4, 0, 1);
  const crowded = bushes.filter((bush) => bush.canvas).length > 20;
  for (const bush of bushes) {
    if (bush.x + bush.half < rect.x0 || bush.x - bush.half > rect.x1 || bush.y + bush.half < rect.y0 || bush.y - bush.half > rect.y1) {
      if (crowded) bush.canvas = null;
      continue;
    }
    bush.canvas ||= plantSprite(bush).canvas;
    // See through the bush that hides the selected ant.
    ctx.globalAlpha = chosen && Math.hypot(chosen.sx - bush.x, chosen.sy - bush.y) < bush.radius ? .45 : veil;
    ctx.drawImage(bush.canvas, bush.x - bush.half, bush.y - bush.half, bush.half * 2, bush.half * 2);
  }
  ctx.globalAlpha = 1;
  visible.filter((unit) => unit.flies).forEach((unit) => drawUnit(ctx, unit, unitTypes[unit.type].category, t, sun));
  if (fog && !fog.lifted) drawFog(rect);

  if (perch && chosen && !tool) {
    ctx.strokeStyle = '#ffc94d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(perch[0], perch[1] + 14, 24, 0, TAU);
    ctx.stroke();
  }
  if (doorway && !tool) {
    ctx.strokeStyle = 'rgba(255,246,196,.9)';
    ctx.lineWidth = 3 / camera.zoom;
    ctx.beginPath();
    ctx.arc(doorway.x, doorway.y, doorway.radius, 0, TAU);
    ctx.stroke();
  }
  if (doorway && !tool && doorway.target.kind !== 'plant') {
    ctx.font = `700 ${15 / camera.zoom}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4 / camera.zoom;
    ctx.strokeStyle = 'rgba(30,20,10,.7)';
    ctx.strokeText(doorway.label, doorway.x, doorway.y - doorway.radius - 10 / camera.zoom);
    ctx.fillStyle = '#fff6d2';
    ctx.fillText(doorway.label, doorway.x, doorway.y - doorway.radius - 10 / camera.zoom);
  }
  if (tool) drawTool();
  else plans.forEach(drawCross);
  if (hovered && units.has(hovered.id) && hovered !== chosen) ring(hovered, 'rgba(255,255,235,.6)', 2);
  if (nectar && units.has(nectar.id)) {
    ctx.strokeStyle = '#ffc94d';
    ctx.lineWidth = fine(2);
    ctx.beginPath();
    ctx.arc(...honeydewSpot(nectar), isMealybug(nectar) ? 3 : 7, 0, TAU);
    ctx.stroke();
  }
  if (prey && prey.action !== 'sip' && !prey.thing.carrier) {
    const { thing, action } = prey;
    const crushed = chosen && action === 'grab' && isThief(thing) && !isThief(chosen);
    ctx.strokeStyle = crushed ? '#ff6a4d' : { feed: '#ffc94d', hunt: '#ff6a4d' }[action] || '#d6f58a';
    ctx.lineWidth = fine(2);
    ctx.beginPath();
    if (action === 'cut') traceLeaf(ctx, thing, layout.plant.kind);
    else if (prey.heap && !thing.cavity) ctx.arc(prey.heap[0], prey.heap[1], thing.tiny ? 21 : 62, 0, TAU);
    else if (action === 'dig') tracePlan(thing);
    else if (action === 'feed') ctx.arc(...middle(thing), REACH[thing.type] || 25, 0, TAU);
    else ctx.arc(thing.sx, thing.sy, reachOf(thing) || 19, 0, TAU);
    ctx.stroke();
  }
  if (chosen) ring(chosen, '#fff4bd', 3.5);
  if (marker) {
    ctx.globalAlpha = marker.life;
    ctx.strokeStyle = marker.refused ? '#ff5a45' : '#fff9d8';
    ctx.lineWidth = fine(3);
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, fine(10 + (1 - marker.life) * 18), 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    marker.life -= dt;
    if (marker.life <= 0) marker = null;
  }
  requestAnimationFrame(frame);
}

// Console access for development: `ants.camera`, `ants.units`, `ants.frameRegion(...)`.
window.ants = { camera, units, frameRegion };

const around = ([x, y], dx, dy) => [x - dx, y - dy, x + dx, y + dy];
resize();
const [nearX, nearY] = layout.thief ? [300, 205] : [900, 620];
if (kind === 'exterior') frameRegion(...around(layout.home, nearX, nearY));
else if (kind === 'interior') {
  // What the colony sees of its nest, if anything.
  const { rooms: hollows } = layout.underground;
  const nest = hollows.find((r) => r.x === layout.home[0] && r.y === layout.home[1])?.nest;
  const rooms = nest ? hollows.filter((r) => r.nest === nest) : hollows;
  if (rooms.length) {
    frameRegion(Math.min(...rooms.map((r) => r.x - r.rx)) - 100, Math.min(...rooms.map((r) => r.y - r.ry)) - 100,
      Math.max(...rooms.map((r) => r.x + r.rx)) + 100, Math.max(...rooms.map((r) => r.y + r.ry)) + 100);
  } else {
    frameRegion(...around(layout.home, nearX, nearY));
  }
}
else frameRegion(layout.plant.stemX - 750, layout.height - 1150, layout.plant.stemX + 750, layout.height);
// Each instance keeps its own view while the player visits the others.
const memory = `view-${layout.id}`;
Object.assign(camera, JSON.parse(sessionStorage.getItem(memory)));
moveCamera();
addEventListener('pagehide', () => sessionStorage.setItem(memory, JSON.stringify(camera)));
poll();
requestAnimationFrame(frame);
