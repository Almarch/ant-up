"""Fog of war: what the colony sees, and what it has already seen."""
import math

from . import building
from .models import Exploration, Instance, Unit
from .params import PARAMS

SIGHT, CELL = PARAMS['fog']['sight'], PARAMS['fog']['cell']


def lookouts(player, garden):
    """Bushes that hold some of its ants: they look out of them."""
    return list(garden.plants.filter(instance__in=whereabouts(player)).values_list('x', 'y'))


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
    garden = Instance.objects.get(kind=Instance.Kind.EXTERIOR)
    columns, rows = shape(garden)
    seen, _ = Exploration.objects.get_or_create(player=player)
    cells = int.from_bytes(seen.cells or b'', 'little')
    lines = {}   # cells in sight, as the bits of a number for each row
    for x, y in eyes(player, garden, now):
        for row in range(max(0, int((y - SIGHT) / CELL)), min(rows, int((y + SIGHT) / CELL) + 1)):
            half = SIGHT ** 2 - ((row + .5) * CELL - y) ** 2
            if half < 0:
                continue
            first, last = max(0, round((x - half ** .5) / CELL)), min(columns, round((x + half ** .5) / CELL))
            if first < last:
                lines[row] = lines.get(row, 0) | (1 << last) - (1 << first)
    for row, bits in lines.items():
        cells |= bits << row * columns
    cells = cells.to_bytes(math.ceil(columns * rows / 8), 'little')
    rooms, tunnels = set(seen.rooms), set(seen.tunnels)
    for floor in Instance.objects.filter(kind=Instance.Kind.INTERIOR, pk__in=whereabouts(player)):
        for known, lit in zip((rooms, tunnels), building.watch(player, floor, now)):
            known |= lit
    if cells != seen.cells or len(rooms) + len(tunnels) > len(seen.rooms) + len(seen.tunnels):
        seen.version += cells != seen.cells
        seen.cells, seen.rooms, seen.tunnels = cells, sorted(rooms), sorted(tunnels)
        seen.save()


def explored(seen, garden, x, y):
    i = int(y / CELL) * shape(garden)[0] + int(x / CELL)
    return bool(seen.cells) and bool(seen.cells[i // 8] >> i % 8 & 1)


def in_sight(p, around):
    return any(math.dist(p, eye) < SIGHT for eye in around)
