"""How units get to places and to things."""
import heapq
import math
import random
from itertools import count

from .geometry import ground, room_at
from .memory import memory
from .models import Instance, Item, Leaf, Portal, Unit, cut
from .params import PARAMS

MUZZLE = 16   # an ant acts on what lies this far ahead of it


def length(path):
    return sum(math.dist(a, b) for a, b in zip(path, path[1:]))


def short_of(path, unit):
    """The same path, stopped as soon as the mandibles reach its end."""
    # At least one pixel, for the ant to face its target.
    return cut(path, max(1, length(path) - MUZZLE * unit.grain))


def free_spot(thing, slight=False):
    """Closest place where a brood, a seed or a clod lies beside the others, not over them. It stays where it is if there is none."""
    here, body = (thing.x, thing.y), thing.type.body
    if not body:
        return here
    lying = [*Unit.objects.filter(instance=thing.instance, type__category='brood', carrier=None),
             *Item.objects.filter(instance=thing.instance, type__slug__in=(*PARAMS['mill'], 'soil'), carrier=None)]
    others = [((other.x, other.y), sum(other.type.body + body) / 2) for other in lying if other != thing]
    room, ring = room_at(thing.instance, here), sum(body) / 2
    reach = 11 * ring + 200
    close = [(other, gap) for other, gap in others if math.dist(here, other) < reach + gap]
    for i in range(12):
        spots = [(here[0] + math.cos(a) * i * ring, here[1] + math.sin(a) * i * ring) for a in (k / (6 * i or 1) * math.tau for k in range(6 * i or 1))]
        for spot in (ground(thing.instance, slight).snap(spot)[0] for spot in spots):
            if room_at(thing.instance, spot) == room and all(math.dist(spot, other) >= gap for other, gap in (close if math.dist(here, spot) < reach else others)):
                return spot
    return here


def aim(target):
    """How a unit refers to its target."""
    field = {Unit: 'target_unit', Item: 'target_item', Leaf: 'target_leaf'}[type(target)]
    return {field: target}


def approach(unit, target, now):
    spot = target.position(now) if isinstance(target, Unit) else target.end if isinstance(target, Leaf) else (target.x, target.y)
    path = ground(unit.instance, unit.slight).route(unit.position(now), spot)
    return path and short_of(path, unit)


def doors(instance, slight):
    """Openings of an instance, without those of thief ants for who is too large for them."""
    openings = instance.portals.select_related('target')
    return openings if slight else openings.filter(tiny=False)


def openings(place, slight):
    """The same as `doors`, kept at hand."""
    return memory.kept(('doors', place.pk, bool(slight)), lambda: list(doors(place, slight).order_by('pk')), Portal)


def way_to(unit, instance, spot, now):
    """Openings to cross toward a spot of another instance, or to anywhere there. None when there is no way."""
    queue, seen, order = [(0, 0, 0, unit.instance, unit.position(now), [], None)], set(), count(1)
    while queue:
        _, _, distance, place, here, crossed, portal = heapq.heappop(queue)
        if portal:   # an opening known as the crow flies: the real way is only looked for when nothing else is closer
            path = portal.pk not in seen and ground(place, unit.slight).route(here, (portal.x, portal.y))
            if path:
                seen.add(portal.pk)
                walked = distance + length(path)
                heapq.heappush(queue, (walked, next(order), walked, portal.target, (portal.target_x, portal.target_y), [*crossed, portal], None))
            continue
        if here is None:
            return crossed
        if place == instance and (crossed or spot):
            path = ground(place, unit.slight).route(here, spot) if spot else [here]
            if path:
                walked = distance + length(path)
                heapq.heappush(queue, (walked, next(order), walked, place, None, crossed, None))
                continue
        for portal in openings(place, unit.slight):
            # Bushes and burrows open on the garden, where every place is linked.
            if portal.pk in seen or portal.target.kind == Instance.Kind.PLANT and portal.target != instance:
                continue
            if place.kind == Instance.Kind.EXTERIOR and portal.target.kind == Instance.Kind.INTERIOR != instance.kind:
                continue   # nothing to look for underground
            heapq.heappush(queue, (distance + math.dist(here, (portal.x, portal.y)), next(order), distance, place, here, crossed, portal))
    return None


def travel(unit, now, instance, spot, action='', target=None):
    """Take the next leg toward a spot of any instance, to act there. False when there is no way."""
    portal = None
    path = unit.instance_id == instance.pk and ground(instance, unit.slight).route(unit.position(now), spot)
    if not path:
        # Another instance, or another nest underground, which is reached through the garden.
        crossed = way_to(unit, instance, spot, now)
        if not crossed:
            return False
        portal = crossed[0]
        path, action, target = ground(unit.instance, unit.slight).route(unit.position(now), (portal.x, portal.y)), '', None
    if unit.strays:
        # It gives up at a random point of the way, spread evenly over the legs that remain.
        legs = len(crossed) + 1 if portal else 1
        if random.random() < 1 / legs:
            unit.quest, unit.strays = None, False
            goes = 1 if unit.type.slug == 'major' and unit.instance.kind == Instance.Kind.INTERIOR else random.random()   # she would block a gallery
            unit.follow(cut(path, max(1, goes * length(path))), unit.speed, now)
            return True
    if action:
        path = short_of(path, unit)
    unit.follow(path, unit.speed, now, portal, action, **aim(target) if target else {})
    return True
