"""Fog of war: what the colony sees, and what it has already seen."""
import math

from . import _engine, building
from .memory import memory
from .models import Exploration, Plant, Unit
from .params import PARAMS

SIGHT, CELL = PARAMS['fog']['sight'], PARAMS['fog']['cell']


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
    cells = _engine.explore(bytes(seen.cells or b''), columns, rows, eyes(player, garden, now), SIGHT, CELL)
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
