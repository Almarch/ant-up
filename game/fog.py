"""Fog of war: what the colony sees, and what it has already seen."""
import math
from collections import defaultdict

from . import building
from .memory import memory
from .models import Exploration, Plant, Unit
from .params import PARAMS

SIGHT, CELL = PARAMS['fog']['sight'], PARAMS['fog']['cell']
SQUARE = .7 * SIGHT
looked = {}   # player -> the cells it had explored at the last step, where it looked from, and the cells from which everything in sight is explored


def lookouts(player, garden):
    """Bushes that hold some of its ants: they look out of them."""
    plants = memory.kept('lookouts', lambda: [*Plant.objects.values_list('exterior', 'instance', 'x', 'y')], Plant)
    inside = whereabouts(player)
    return [(x, y) for exterior, instance, x, y in plants if instance in inside and exterior == garden.pk]


def whereabouts(player):
    """Ids of the instances where it has ants."""
    return set(player.units.filter(type__category='ant').values_list('instance', flat=True))


def eyes(player, garden, now):
    """Where its ants see the garden from."""
    return [ant.position(now) for ant in player.units.filter(type__category='ant', instance=garden).only(*Unit.WAY)] + lookouts(player, garden)


def shape(garden):
    """Columns and rows of cells."""
    return math.ceil(garden.width / CELL), math.ceil(garden.height / CELL)


def explore(player, now):
    garden = building.floor(0)
    columns, rows = shape(garden)
    seen, _ = Exploration.objects.get_or_create(player=player)
    cells = int.from_bytes(seen.cells or b'', 'little')
    lines = {}   # cells in sight, as the bits of a number for each row
    spots, (known, before, familiar) = {*eyes(player, garden, now)}, looked.get(player.pk, (None, set(), set()))
    if known != cells:
        before, familiar = set(), set()
    places = set()
    for x, y in spots - before:   # whoever has not moved sees nothing new
        place = int(x / CELL), int(y / CELL)
        if place in familiar:
            continue
        places.add(place)
        for row in range(max(0, int((y - SIGHT) / CELL)), min(rows, int((y + SIGHT) / CELL) + 1)):
            half = SIGHT ** 2 - ((row + .5) * CELL - y) ** 2
            if half < 0:
                continue
            first, last = max(0, round((x - half ** .5) / CELL)), min(columns, round((x + half ** .5) / CELL))
            if first < last:
                lines[row] = lines.get(row, 0) | (1 << last) - (1 << first)
    for row, bits in lines.items():
        cells |= bits << row * columns
    reach = math.ceil(SIGHT / CELL) + 1
    for column, row in places:   # from where there is nothing left to discover
        first, last = max(0, column - reach), min(columns, column + reach + 1)
        view = (1 << last) - (1 << first)
        if all(cells >> i * columns & view == view for i in range(max(0, row - reach), min(rows, row + reach + 1))):
            familiar.add((column, row))
    looked[player.pk] = cells, spots, familiar
    cells = cells.to_bytes(math.ceil(columns * rows / 8), 'little')
    rooms, tunnels = set(seen.rooms), set(seen.tunnels)
    inside = whereabouts(player)
    for floor in (floor for floor in building.floors() if floor.pk in inside):
        for known, lit in zip((rooms, tunnels), building.watch(player, floor, now)):
            known |= lit
    if cells != seen.cells or len(rooms) + len(tunnels) > len(seen.rooms) + len(seen.tunnels):
        seen.version += cells != seen.cells
        seen.cells, seen.rooms, seen.tunnels = cells, sorted(rooms), sorted(tunnels)
        seen.save()


def explored(seen, garden, x, y):
    i = int(y / CELL) * shape(garden)[0] + int(x / CELL)
    return bool(seen.cells) and bool(seen.cells[i // 8] >> i % 8 & 1)


def squares(spots):
    """Where a colony looks from, by squares of the garden. They are small enough for an eye to see the whole of its own."""
    found = defaultdict(list)
    for x, y in spots:
        found[x // SQUARE, y // SQUARE].append((x, y))
    return found


def in_sight(p, around):
    """Whether one of these eyes sees a point."""
    column, row = p[0] // SQUARE, p[1] // SQUARE
    return (column, row) in around or any(
        math.dist(p, eye) < SIGHT for i in range(-2, 3) for j in range(-2, 3) for eye in around.get((column + i, row + j), ()))
