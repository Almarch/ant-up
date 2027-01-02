"""World shapes and path finding. The server owns the geometry; clients draw it."""
import heapq
import math
import random
from functools import lru_cache

from .memory import memory
from .models import GALLERY, TINY, Branch, Instance, Leaf, Plant, Room, Tunnel
from .params import PARAMS

FLOOR = 0.82          # walkable share of a room's radii
OPEN = 10           # how close to a larger hollow a gallery of thief ants opens on it
WALL = 30             # height of the walls, as they are drawn
WALL_INSET = 13       # distance between a side-view room's wall and an ant on it
ROCK_MARGIN = 16
PASSAGE = 28          # left between two heaps, for an ant to go through
PROP_MARGIN = 13      # distance between a prop's footprint and the centre of an ant
CELL = 60             # of the map, to find places faster
GOAL = -1             # node id of the destination while searching


def quadratic(a, c, b, spacing=30):
    n = max(2, round((math.dist(a, c) + math.dist(c, b)) / spacing))
    return [
        ((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0],
         (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1])
        for t in (i / n for i in range(n + 1))
    ]


def project(p, a, b):
    """Closest point to p on segment ab."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    k = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / ((dx * dx + dy * dy) or 1)
    k = 0 if k < 0 else 1 if k > 1 else k
    return a[0] + dx * k, a[1] + dy * k


# ---------------------------------------------------------------- shapes

# Footprints of the props nobody can cross: kind, dx, dy, rx, ry. Those of a medium room, they grow with it.
PROPS = {
    'fungus_garden': [('fungus', 0, 0, 200, 134)],
    'mill': [('bread', 0, 4, 113, 79), ('seeds', -146, 110, 64, 39)],
}
# Heaps against the wall: kind, angle in degrees, rx, ry.
HEAPS = {
    'royal_chamber': [('eggs', 205, 72, 41), ('eggs', 250, 68, 38), ('eggs', 300, 72, 41), ('eggs', 25, 63, 36), ('eggs', 62, 68, 38),
                      ('eggs', 122, 76, 43), ('eggs', 162, 78, 44)],
    'granary': [('bread_balls', 205, 74, 48), ('grubs', 300, 74, 36), ('wings', 130, 84, 44), ('segments', 30, 52, 36), ('fungus_chunks', 80, 74, 38),
                ('remains', 250, 74, 44), ('shells', 345, 54, 40)],
    'thief_granary': [('springtails', 205, 74, 48), ('eggshells', 300, 74, 36), ('larva_bits', 130, 84, 44), ('pupa_bits', 30, 62, 40)],
}


def room_props(room):
    if not room.done:
        return []
    k = room.rx / PARAMS['building']['sizes']['medium'][0]
    u = TINY if room.tiny else 1
    props = [(kind, room.x + dx * k, room.y + dy * k, rx * k, ry * k) for kind, dx, dy, rx, ry in PROPS.get(room.type.slug, ())]
    thief = bool(room.owner and room.owner.thief)
    heaps = HEAPS.get('thief_granary' if thief and room.type.slug == 'granary' else room.type.slug, ())
    if (room.type.slug, room.size) == ('granary', 'small'):
        heaps = heaps[:4]
    # They make way for the galleries, and for each other.
    taken = [(*min(line, key=lambda p: abs(math.hypot((p[0] - room.x) / room.rx, (p[1] - room.y) / room.ry) - 1)), 18 * u, 18 * u)
             for tunnel, line, *ends in tunnels_of(room.instance_id) if room.pk in ends and tunnel.tiny == room.tiny] if heaps else []
    outline = room_outline(room)
    for kind, angle, rx, ry in heaps:
        rx, ry, spots = rx * k, ry * k, []
        for i, (x, y) in enumerate(outline):
            a = i / len(outline) * math.tau
            x, y = x - math.cos(a) * rx, y - math.sin(a) * ry + WALL * u   # on the floor, at the foot of the wall
            room_left = min([1, *(math.hypot((x - ox) / (rx + orx + PASSAGE * u), (y - oy) / (ry + ory + PASSAGE * u)) for ox, oy, orx, ory in taken)])
            spots.append((room_left, math.cos(a - math.radians(angle)), x, y))
        room_left, _, x, y = max(spots)
        if room_left < 1:   # no room left for this one
            continue
        taken.append((x, y, rx, ry))
        props.append((kind, x, y, rx, ry))
    return props


def room_outline(room, inset=0, points=64):
    return outline_of(room.seed, room.x, room.y, room.rx, room.ry, inset, points)


@lru_cache(maxsize=4096)
def outline_of(seed, x, y, rx, ry, inset, points):
    rng = random.Random(seed)
    waves = [(h, amp, rng.uniform(0, math.tau)) for h, amp in ((2, .035), (3, .03), (5, .018))]
    outline = []
    for i in range(points):
        a = i / points * math.tau
        k = 1 + sum(amp * math.sin(h * a + phase) for h, amp, phase in waves)
        outline.append((x + math.cos(a) * (rx * k - inset), y + math.sin(a) * (ry * k - inset)))
    return outline


def stalactites(room):
    """(base, tip) pairs along the ceiling, every other one longer. Honeypots hang from the tips, as many as the size of the room allows.

    In a mealybug room, they say where roots hang, see `roots`.
    """
    rng, u = random.Random(room.seed + 1), TINY if room.tiny else 1
    ceiling = [p for p in room_outline(room) if p[1] < room.y]
    count = PARAMS['storage']['honeypots'][room.size]
    result = []
    for i in range(count):
        x = room.x + (-.74 + 1.48 * i / (count - 1)) * room.rx + rng.uniform(-9, 9) * u
        base = min(ceiling, key=lambda p: abs(p[0] - x))
        drop = rng.uniform(26, 48) * u + i % 2 * .3 * room.ry
        if room.type.slug == 'mealybug_room':   # the root stops above the floor
            floor = room.y + room.ry * .72 * math.sqrt(max(0, 1 - ((x - room.x) / room.rx) ** 2))
            drop = min(drop, (floor - base[1] - 38 * u) / 2.3)
        result.append((base, (base[0], base[1] + drop)))
    return result


def roots(room):
    """The line of each root of a mealybug room, from its ceiling down. The same as `rootAt` in anthill.js, drawn there at the scale of dark ants."""
    u = TINY if room.tiny else 1
    lines = []
    for (bx, by), (_, ty) in stalactites(room):
        bx, by, ty = bx / u, by / u, ty / u
        lines.append([((bx + math.sin(k * 5 + bx) * 13 * k) * u, (by - 12 + (50 + (ty - by) * 2.3) * k) * u) for k in (i / 20 for i in range(2, 20))])
    return lines


def tunnel_curve(tunnel):
    return [tuple(p) for p in tunnel.line]


def branch_curve(branch):
    return quadratic((branch.x0, branch.y0), (branch.cx, branch.cy), (branch.x1, branch.y1))


# ---------------------------------------------------------------- network

class Zone:
    """Elliptic floor with props to walk around.

    `nodes` maps ids to the places linked in straight line: the tunnels opening on the zone,
    and stakes planted around its props.
    """

    def __init__(self, room):
        self.x, self.y, rx, ry = room.cavity
        self.rx, self.ry = rx * FLOOR, ry * FLOOR
        self.box = self.x - self.rx, self.y - self.ry, self.x + self.rx, self.y + self.ry
        margin = PROP_MARGIN * (TINY if room.tiny else 1)
        self.props = [(x, y, rx + margin, ry + margin) for _, x, y, rx, ry in room_props(room)]
        self.plant_stakes()

    def plant_stakes(self):
        self.nodes = {}
        self.stakes = [
            p for x, y, rx, ry in self.props
            for p in ((x + math.cos(a) * rx * 1.08, y + math.sin(a) * ry * 1.08)
                      for a in (i / 14 * math.tau for i in range(14)))
            if self.contains(p)]

    def onto(self, p):
        """Closest point of the bare floor, props ignored."""
        dx, dy = (p[0] - self.x) / self.rx, (p[1] - self.y) / self.ry
        k = max(1, math.hypot(dx, dy))
        return self.x + dx / k * self.rx, self.y + dy / k * self.ry

    def clamp(self, p):
        p = self.onto(p)
        if self.contains(p):
            return p
        # Pushed out of the props, or else to the closest stake.
        pushed = []
        for x, y, rx, ry in self.props:
            d = math.hypot((p[0] - x) / rx, (p[1] - y) / ry)
            if 0 < d < 1:
                pushed.append((x + (p[0] - x) / d, y + (p[1] - y) / d))
        return min([q for q in pushed if self.contains(q)] or filter(self.contains, self.stakes), key=lambda q: math.dist(p, q))

    def contains(self, p):
        left, top, right, bottom = self.box
        return left - 1 < p[0] < right + 1 and top - 1 < p[1] < bottom + 1 and math.dist(p, self.onto(p)) < .5 and self.clear(p, p)

    def beside(self, left, top, right, bottom):
        """The props that may reach into a box."""
        return self.props

    def clear(self, a, b):
        """Whether no prop stands between a and b."""
        left, right = (a[0], b[0]) if a[0] < b[0] else (b[0], a[0])
        top, bottom = (a[1], b[1]) if a[1] < b[1] else (b[1], a[1])
        for x, y, rx, ry in self.beside(left, top, right, bottom):
            if x + rx < left or x - rx > right or y + ry < top or y - ry > bottom:
                continue
            near = project((0, 0), ((a[0] - x) / rx, (a[1] - y) / ry), ((b[0] - x) / rx, (b[1] - y) / ry))
            if math.hypot(*near) < .999:
                return False
        return True

    def strollable(self, a, b):
        return self.clear(a, b)

    def reachable(self, p):
        return [i for i, node in self.nodes.items() if self.clear(p, node)]


class Field(Zone):
    """The garden: open ground with rocks to walk around. Bushes are walked under."""

    def __init__(self, width, height, props, openings=()):
        self.width, self.height, self.props, self.openings = width, height, props, openings
        self.box = 30, 30, width - 30, height - 30
        self.blocks = {}   # the props of each block of cells
        self.plant_stakes()

    def onto(self, p):
        return min(self.width - 30, max(30, p[0])), min(self.height - 30, max(30, p[1]))

    def beside(self, left, top, right, bottom):
        if len(self.props) < 30:
            return self.props
        cell = 4 * CELL
        block = left // cell, top // cell, right // cell, bottom // cell
        if block not in self.blocks:
            if len(self.blocks) > 20000:
                self.blocks.clear()
            left, top, right, bottom = block[0] * cell, block[1] * cell, (block[2] + 1) * cell, (block[3] + 1) * cell
            self.blocks[block] = [prop for prop in self.props for x, y, rx, ry in [prop] if left <= x + rx and x - rx <= right and top <= y + ry and y - ry <= bottom]
        return self.blocks[block]

    def strollable(self, a, b):
        # Nobody strolls over an opening, except to step out of it.
        return self.clear(a, b) and not any(
            math.dist(centre, project(centre, a, b)) < radius < math.dist(centre, a)
            for centre, radius in self.openings
            if min(a[0], b[0]) - radius < centre[0] < max(a[0], b[0]) + radius and min(a[1], b[1]) - radius < centre[1] < max(a[1], b[1]) + radius)


class Network:
    """Free zones linked by polylines (tunnels, walls, stems, branches)."""

    def __init__(self):
        self.nodes = []
        self.links = []
        self.segments = []   # (i, j, line)
        self.lines = []      # node ids of each polyline, None if units never idle there
        self.zones = []
        self.cells, self.footholds, self.doorsteps = {}, {}, {}
        self.parts = {}      # a number for each set of linked nodes, by node

    def add_line(self, points, closed=False, roam=True):
        first = len(self.nodes)
        ids = list(range(first, first + len(points)))
        self.nodes += points
        self.links += [[] for _ in points]
        line = len(self.lines)
        self.lines.append(ids if roam else None)
        pairs = list(zip(ids, ids[1:])) + ([(ids[-1], ids[0])] if closed else [])
        for i, j in pairs:
            self.link(i, j)
            self.segments.append((i, j, line))
        return ids

    def link(self, i, j):
        self.links[i].append(j)
        self.links[j].append(i)

    def nearest(self, p, ids):
        return min(ids, key=lambda i: math.dist(p, self.nodes[i]))

    def close_to(self, column, row, cell):
        """Zones and segments that may be the closest to a point of a cell of the map, with their boxes."""
        if (column, row, cell) in self.cells:
            return self.cells[column, row, cell]
        if cell < 16 * CELL:   # one of those of a cell four times larger
            boxes = self.close_to(column // 4, row // 4, 4 * cell)
        else:
            boxes = [(zone.box, zone) for zone in self.zones]
            boxes += [((*map(min, a, b), *map(max, a, b)), s) for s in self.segments for a, b in [(self.nodes[s[0]], self.nodes[s[1]])]]
        x0, y0 = column * cell, row * cell
        x1, y1 = x0 + cell, y0 + cell
        least, gaps = math.inf, []
        for (left, top, right, bottom), _ in boxes:
            dx, dy = x1 - left if x1 - left > right - x0 else right - x0, y1 - top if y1 - top > bottom - y0 else bottom - y0
            if dx * dx + dy * dy < least:
                least = dx * dx + dy * dy
            dx = left - x1 if left > x1 else x0 - right if x0 > right else 0
            dy = top - y1 if top > y1 else y0 - bottom if y0 > bottom else 0
            gaps.append(dx * dx + dy * dy)
        reach = (math.sqrt(least) + 1) ** 2
        close = self.cells[column, row, cell] = [item for item, gap in zip(boxes, gaps) if gap <= reach]
        return close

    def snap(self, p):
        """Closest walkable point, with the zone or segment holding it."""
        close = [shape for _, shape in self.close_to(p[0] // CELL, p[1] // CELL, CELL)] if self.segments else self.zones
        for shape in close:
            if isinstance(shape, Zone) and shape.contains(p):
                return p, shape
        spots = [(s.clamp(p) if isinstance(s, Zone) else project(p, self.nodes[s[0]], self.nodes[s[1]]), s) for s in close]
        return min(spots, key=lambda spot: math.dist(p, spot[0]))

    def part(self, node):
        if node not in self.parts:
            self.parts[node], todo = node, [node]
            while todo:
                for other in self.links[todo.pop()]:
                    if other not in self.parts:
                        self.parts[other] = node
                        todo.append(other)
        return self.parts[node]

    def foothold(self, p):
        """The same as `snap`, which is asked for the same places again and again."""
        p = tuple(p)
        if p not in self.footholds:
            if len(self.footholds) > 20000:
                self.footholds.clear()
            self.footholds[p] = self.snap(p)
        return self.footholds[p]

    def doorstep(self, spot, here):
        """The nodes that one reaches from a foothold, and the sets of linked nodes they belong to."""
        if (spot, here) not in self.doorsteps:
            if len(self.doorsteps) > 20000:
                self.doorsteps.clear()
            nodes = here.reachable(spot) if isinstance(here, Zone) else here[:2]
            self.doorsteps[spot, here] = nodes, {self.part(i) for i in nodes}
        return self.doorsteps[spot, here]

    def route(self, start, goal):
        """Walkable polyline from start to the point closest to goal, or None."""
        origin = start
        start, here = self.foothold(start)
        if math.dist(origin, start) > 1:   # caught inside a prop
            path = self.route(start, goal)
            return path and [origin, *path]
        goal, there = self.foothold(goal)
        if here is there and (not isinstance(here, Zone) or here.clear(start, goal)):
            return [start, goal]
        (entries, parts), (exits, others) = self.doorstep(start, here), self.doorstep(goal, there)
        if parts.isdisjoint(others):
            return None
        nodes, left = self.nodes, {GOAL: 0}   # as the crow flies, to look on the side of the goal first
        best = {i: math.dist(start, nodes[i]) for i in entries}
        previous = {}
        queue = [(d + math.dist(nodes[i], goal), d, i) for i, d in best.items()]
        heapq.heapify(queue)
        while queue:
            _, d, i = heapq.heappop(queue)
            if i == GOAL:
                path = [goal]
                while i in previous:
                    i = previous[i]
                    path.append(nodes[i])
                return [start, *reversed(path)]
            if d > best[i]:
                continue
            steps = [(j, math.dist(nodes[i], nodes[j])) for j in self.links[i]]
            if i in exits:
                steps.append((GOAL, math.dist(nodes[i], goal)))
            for j, length in steps:
                if d + length < best.get(j, math.inf):
                    best[j] = d + length
                    previous[j] = i
                    if j not in left:
                        left[j] = math.dist(nodes[j], goal)
                    heapq.heappush(queue, (d + length + left[j], d + length, j))
        return None

    def stroll(self, p, reach):
        """Random nearby destination on the same floor or line, or None."""
        p, here = self.foothold(p)
        if isinstance(here, Zone):
            for _ in range(8):
                a, d = random.uniform(0, math.tau), random.uniform(.3, 1) * reach
                goal = here.clamp((p[0] + math.cos(a) * d, p[1] + math.sin(a) * d))
                if here.strollable(p, goal):
                    return goal
            return None
        ids = self.lines[here[2]]
        near = [self.nodes[i] for i in ids or [] if 20 < math.dist(p, self.nodes[i]) < reach]
        return random.choice(near) if near else None


def open_on(network, zone, node, mouth=False):
    """Link a node to every other node of the zone in plain sight. A gallery always opens, even behind a prop."""
    here = network.nodes[node]
    for other in zone.reachable(here) or ([network.nearest(here, zone.nodes)] if mouth and zone.nodes else []):
        network.link(node, other)
    zone.nodes[node] = network.nodes[node]


@lru_cache(maxsize=64)
def interior_network(instance_id, slight=False):
    """The nests of thief ants are only there for who is slight enough."""
    network = Network()
    rooms = {r.pk: r for r in rooms_of(instance_id) if slight or not r.tiny}
    zones, walls = {}, {}
    for room in rooms.values():
        if room.side_view:
            walls[room.pk] = network.add_line(room_outline(room, WALL_INSET * (TINY if room.tiny else 1)), closed=True)
            for root in roots(room) if room.type.slug == 'mealybug_room' else ():
                network.link(network.add_line(root)[0], network.nearest(root[0], walls[room.pk]))
            for base, tip in () if room.type.slug == 'mealybug_room' else stalactites(room):
                tip_id, = network.add_line([tip], roam=False)
                wall_id = network.nearest(base, walls[room.pk])
                network.link(tip_id, wall_id)
                network.segments.append((tip_id, wall_id, network.lines.index(walls[room.pk])))
        else:
            zones[room.pk] = Zone(room)
            network.zones.append(zones[room.pk])
            for stake in zones[room.pk].stakes:
                open_on(network, zones[room.pk], network.add_line([stake], roam=False)[0])

    def inside(room, p):
        if not room.hollow and not room.mouth:   # filled in toward its middle, where its galleries meet
            x, y, rx, ry = room.cavity
            return math.hypot((p[0] - x) / rx, (p[1] - y) / ry) < FLOOR
        reach = 1 if room.side_view or not room.hollow else FLOOR
        return math.hypot((p[0] - room.x) / room.rx, (p[1] - room.y) / room.ry) < reach

    large = []
    for tunnel, line, *ends in tunnels_of(instance_id):
        if tunnel.tiny and not slight:
            continue
        ends = [rooms.get(pk) for pk in ends]
        free = [p for p in line if not any(room and inside(room, p) for room in ends)]
        if not free and not tunnel.done:
            continue
        ids = network.add_line(free or [line[len(line) // 2]], roam=False)
        if not tunnel.tiny:
            large.append(ids)
        for room, mouth in zip(ends, (ids[0], ids[-1])):
            if not room or not room.hollow and room.mouth and math.dist(room.mouth, network.nodes[mouth]) > 1:
                continue   # rubble still blocks the other galleries
            if room.pk in zones:
                open_on(network, zones[room.pk], mouth, mouth=True)
            else:
                network.link(mouth, network.nearest(network.nodes[mouth], walls[room.pk]))

    # A gallery of thief ants that was cut by a larger hollow still opens on it.
    for tip in [room for room in rooms.values() if room.tiny and room.type.slug == 'crossing']:
        spot = tip.x, tip.y
        beside = [network.nearest(spot, ids) for ids in large if min(math.dist(spot, project(spot, network.nodes[i], network.nodes[j])) for i, j in zip(ids, ids[1:] or ids)) < GALLERY + OPEN]
        halls = [room for room in rooms.values() if not room.tiny for x, y, rx, ry in [room.cavity] if math.hypot((tip.x - x) / (rx + OPEN), (tip.y - y) / (ry + OPEN)) < 1]
        if beside or halls:
            door, = network.add_line([spot], roam=False)
            open_on(network, zones[tip.pk], door, mouth=True)
            for node in beside:
                network.link(door, node)
            for room in halls:
                if room.pk in zones:
                    open_on(network, zones[room.pk], door, mouth=True)
                else:
                    network.link(door, network.nearest(spot, walls[room.pk]))
    return network


@lru_cache(maxsize=64)
def plant_network(instance_id):
    plant = Instance.objects.select_related('plant').get(pk=instance_id).plant
    network = Network()
    if plant.kind == Plant.Kind.BUSH:
        network.add_line(quadratic((plant.stem_x, plant.stem_foot),
                                   (plant.stem_x, (plant.stem_foot + plant.stem_top) / 2),
                                   (plant.stem_x, plant.stem_top)))
    lines = [branch_curve(branch) for branch in plant.branches.order_by('pk')]
    if plant.kind != Plant.Kind.BUSH:
        # Its single branch is its stem. One also walks along the leaves.
        network.add_line(lines.pop())
        lines = [quadratic((leaf.x, leaf.y), ((leaf.x + leaf.end[0]) / 2, (leaf.y + leaf.end[1]) / 2), leaf.end)
                 for leaf in Leaf.objects.filter(branch__plant=plant, pieces__gt=0)]
    for points in lines:
        joint = network.nearest(points[0], range(len(network.nodes)))
        network.link(network.add_line(points)[0], joint)
    return network


class Garden(Network):
    """The whole garden. A route only looks at the rocks and antlions beside it: there are too many of them to link them all."""

    def __init__(self, instance):
        super().__init__()
        self.field = Field(instance.width, instance.height,
                           tuple((r.x, r.y, r.radius + ROCK_MARGIN, r.radius + ROCK_MARGIN) for r in instance.rocks.all()),
                           [((p.x, p.y), p.radius) for p in instance.portals.all()])
        self.zones.append(self.field)
        self.pits = [(a.x, a.y, a.radius + ROCK_MARGIN, a.radius + ROCK_MARGIN) for a in instance.antlions.all()]

    def route(self, start, goal):
        # Each pit of an antlion is noticed most of the time, not always.
        noticed = [pit for pit in self.pits if random.random() < PARAMS['wild']['antlion']['avoided']]
        if self.field.contains(start) and self.field.contains(goal) and self.field.clear(start, goal) and not any(
                math.dist(pit[:2], project(pit[:2], start, goal)) < pit[2] for pit in noticed):
            return [tuple(start), tuple(goal)]
        beside = tuple(rock for rock in (*self.field.props, *noticed) if math.dist(rock[:2], project(rock[:2], start, goal)) < rock[2] + 400)
        return around(self.field.width, self.field.height, beside).route(start, goal)


class Detour(Network):
    """The open ground around a few rocks. What one sees from a stake is only looked at when a way goes through it."""

    def __init__(self, field):
        super().__init__()
        self.zones.append(field)
        self.nodes, self.links = field.stakes, Views(field)
        field.nodes = dict(enumerate(field.stakes))

    def part(self, node):
        return 0   # the search tells by itself when there is no way


class Views(dict):
    def __init__(self, field):
        self.field = field

    def __missing__(self, i):
        self[i] = self.field.reachable(self.field.stakes[i])
        return self[i]


@lru_cache(maxsize=512)
def around(width, height, rocks):
    return Detour(Field(width, height, rocks))


@lru_cache(maxsize=8)
def exterior_network(instance_id):
    return Garden(Instance.objects.get(pk=instance_id))


def ground(instance, slight=False):
    """Path finder of an instance: `route(start, goal)` and `stroll(p, reach)`. `slight`: for who fits in the nests of thief ants."""
    if instance.kind == Instance.Kind.INTERIOR:
        return interior_network(instance.pk, slight)
    return {
        Instance.Kind.EXTERIOR: exterior_network,
        Instance.Kind.PLANT: plant_network,
    }[instance.kind](instance.pk)


# ---------------------------------------------------------------- places

def all_rooms(instance_id):
    """Rooms of a floor, the planned ones too."""
    return memory.kept(('rooms', instance_id), lambda: [*Room.objects.filter(instance=instance_id)], Room)


def all_tunnels(instance_id):
    return memory.kept(('tunnels', instance_id), lambda: [*Tunnel.objects.filter(room_a__instance=instance_id)], Tunnel)


@lru_cache(maxsize=64)
def rooms_of(instance_id):
    """Rooms one can walk in."""
    return [room for room in all_rooms(instance_id) if room.done or room.work > 0 and not room.type.passage]


@lru_cache(maxsize=64)
def tunnels_of(instance_id):
    """Galleries one can walk in: (tunnel, line, room at its start, room at its end).

    While it is dug, a gallery is made of a dead end or two, that end nowhere.
    """
    stretches = []
    for tunnel in all_tunnels(instance_id):
        if tunnel.done:
            stretches.append((tunnel, tunnel_curve(tunnel), tunnel.room_a_id, tunnel.room_b_id))
            continue
        for work, way, room in zip((tunnel.work, tunnel.far_work), tunnel.ways, (tunnel.room_a_id, tunnel.room_b_id)):
            if work:
                stretches.append((tunnel, way, room, None))
    return stretches


@lru_cache(maxsize=256)
def corridor(tunnel):
    """The points of a finished gallery that lie between its two rooms."""
    return [p for p in tunnel_curve(tunnel) if not room_at(tunnel.room_a.instance, p)]


grown = []   # sites dug a little further during this step: the ground is worked out again at its end, once for all


def forget():
    """The ground has changed under the garden."""
    grown.clear()
    for known in (rooms_of, tunnels_of, interior_network, corridor, rooms_near, tunnels_near):
        known.cache_clear()


@lru_cache(maxsize=None)
def rooms_near(instance_id, column, row, cell=CELL):
    """Rooms that reach a cell of the map, looked for among those of a cell sixteen times larger."""
    left, top = column * cell, row * cell
    rooms = rooms_near(instance_id, column // 16, row // 16, 16 * cell) if cell == CELL else [(room, *room.cavity) for room in rooms_of(instance_id)]
    return [(room, x, y, rx, ry) for room, x, y, rx, ry in rooms
            if x - rx <= left + cell and x + rx >= left and y - ry <= top + cell and y + ry >= top]


@lru_cache(maxsize=None)
def tunnels_near(instance_id, slight, column, row, cell=CELL):
    """Galleries that are the closest somewhere in a cell of the map, as (tunnel, points)."""
    middle = (column + .5) * cell, (row + .5) * cell
    tunnels = (tunnels_near(instance_id, slight, column // 16, row // 16, 16 * cell) if cell == CELL else
               [(tunnel, line) for tunnel, line, *_ in tunnels_of(instance_id) if slight or not tunnel.tiny])
    far = [(min(math.dist(middle, q) for q in line), tunnel, line) for tunnel, line in tunnels]
    least = min((d for d, *_ in far), default=0)
    return [(tunnel, line) for d, tunnel, line in far if d <= least + cell * 1.5]


def room_at(instance, p):
    """Room of the point, or None in a gallery and outdoors."""
    if instance.kind != Instance.Kind.INTERIOR:
        return None
    for room, x, y, rx, ry in rooms_near(instance.pk, p[0] // CELL, p[1] // CELL):
        if math.hypot((p[0] - x) / rx, (p[1] - y) / ry) < 1:
            return room
    return None


def spot_in(room):
    """Random spot of the bare floor of a room."""
    a, d = random.uniform(0, math.tau), math.sqrt(random.random()) * .7
    p = room.x + math.cos(a) * room.rx * d, room.y + math.sin(a) * room.ry * d
    return ground(room.instance, room.tiny).snap(p)[0]


@lru_cache(maxsize=64)
def branches_of(instance_id):
    return [(branch, branch_curve(branch)) for branch in Branch.objects.filter(plant__instance=instance_id)]


def branch_at(instance, p):
    """What bears aphids at this point: a side branch of a bush, or the stem of a rosette. None elsewhere."""
    if instance.kind != Instance.Kind.PLANT or (abs(p[0] - instance.plant.stem_x) < 14) == (instance.plant.kind == Plant.Kind.BUSH):
        return None
    return min(branches_of(instance.pk), key=lambda pair: min(
        math.dist(p, project(p, a, b)) for a, b in zip(pair[1], pair[1][1:])))[0]
