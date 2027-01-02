"""Galleries are narrow: nothing gets past a major in there, friend or foe. See spec/anthill.md.

A major has the right of way. Whatever comes the other way goes back to the room behind it, and waits there until she is out.
"""
import math
from collections import defaultdict

from . import collective, combat
from ._engine import Queue
from .geometry import axis, corridor, ground, places, room_at, spot_in
from .models import Instance, Unit
from .moves import cut, length

AHEAD = 1.5     # seconds one looks ahead
CONTACT = .9    # of the bodies of the two that meet
Action = Unit.Action


class Walker:
    """A unit in a gallery, or about to enter it. `here` and `there` are its places along the gallery, now and soon."""

    def __init__(self, unit, now):
        self.unit = unit
        self.spots, self.tunnels = places(unit.instance_id).follow(unit, unit.slight, [now + AHEAD * i / 4 for i in range(5 if unit.arrives_at else 1)])
        self.crosses = {tunnel.pk for tunnel in self.tunnels if tunnel}

    def enter(self, tunnel):
        self.here, self.there = along(tunnel, self.spots[0]), along(tunnel, self.spots[-1])
        self.inside = self.tunnels[0] == tunnel
        return self

    @property
    def state(self):
        """What the engine needs to tell whether it comes too close to another one."""
        return self.here, self.there, self.unit.pk, self.major, self.fights, self.unit.type.body[0] * self.unit.size, self.unit.reach if self.fights else 0

    @property
    def major(self):
        return self.unit.type.slug == 'major'

    @property
    def fights(self):
        return self.unit.action in combat.FIGHTING

    @property
    def backs(self):
        return bool(self.unit.pending) and not self.unit.action and self.unit.arrives_at is not None


def along(tunnel, p):
    """Distance from the first room of a gallery. Beyond its ends, it goes on into the rooms."""
    return axis(tunnel).along(p)


def open_wide(tunnel):
    """A gallery still being dug, or stopped by rubble, is a site: ants crowd in there."""
    return tunnel.done and not tunnel.filling and tunnel.room_a.hollow and tunnel.room_b.hollow and len(corridor(tunnel)) > 1


def regulate(now):
    units = Unit.objects.filter(instance__kind=Instance.Kind.INTERIOR, carrier=None, hangs=False)
    majors = [Walker(unit, now) for unit in units.filter(type__slug='major')]
    taken = {tunnel.pk: tunnel for walker in majors for tunnel in walker.tunnels if tunnel and open_wide(tunnel)}
    if not taken:
        return
    floors = {tunnel.room_a.instance_id for tunnel in taken.values()}
    walkers = majors + [Walker(unit, now) for unit in units.filter(instance__in=floors, type__category__in=('ant', 'spider', 'insect')).exclude(
        type__slug='major').exclude(type__slug__startswith='thief_').exclude(room__isnull=False, arrives_at=None)]   # thief ants pass between her legs
    inside = defaultdict(set)   # places in the list of those that were in each gallery at some point
    for i, walker in enumerate(walkers):
        walker.rank = i
        for pk in walker.crosses:
            inside[pk].add(walker.rank)
    for tunnel in taken.values():
        crowd = [walkers[i].enter(tunnel) for i in sorted(inside[tunnel.pk]) if tunnel.pk in walkers[i].crosses]
        drivers = [walker for walker in crowd if walker.major]
        # Majors settle it between them first, then again as long as somebody has to stop or turn back.
        order = sorted(crowd, key=lambda walker: not walker.major)
        queue = Queue([walker.state for walker in order], CONTACT)
        for _ in range(3):
            k = first = queue.next(0)
            while k >= 0:
                major, other = order[k // len(order)], order[k % len(order)]
                for walker in give_way(tunnel, major, other, drivers, now):
                    walker.__init__(walker.unit, now)
                    queue.update(order.index(walker), walker.enter(tunnel).state)
                    for pk in walker.crosses:
                        inside[pk].add(walker.rank)
                k = queue.next(k + 1)
            if first < 0:
                break


def give_way(tunnel, major, other, drivers, now):
    """Keep two units that come too close from crossing. Returns those whose way has changed."""
    side = 1 if other.here > major.here else -1
    comes, pushes = (other.there - other.here) * side < -1, (major.there - major.here) * side > 1
    if not pushes and other.unit.arrives_at is not None:
        hold(other, now)
        return [other]
    if not comes:
        still = other.unit.arrives_at is None
        if still and not other.major and not other.unit.action and other.inside:
            back_off(tunnel, other, side, now)
            return [other]
        hold(major, now)
        return [major]
    if major.inside != other.inside:
        loser = other if major.inside else major
    elif major.fights and other.fights:
        loser = other
    else:
        rank = lambda walker: (walker.fights, walker.major, walker.backs, collective.held(walker.unit, now), -walker.unit.pk)
        loser = min(major, other, key=rank)
    if loser.fights or not loser.inside or loser.unit.action == Action.MEET:
        hold(loser, now)
    else:
        away = side if loser is other else -side
        if any((third.here - loser.here) * away > 0 > (third.there - third.here) * away for third in drivers):
            hold(major, now)   # caught between two of them: they go first
            hold(other, now)
            return [major, other]
        back_off(tunnel, loser, away, now)
    return [loser]


def hold(walker, now):
    """Wait where it is, for a second. A wild insect gives up, and so does an ant on its way to a trophallaxis."""
    unit, spot = walker.unit, walker.spots[0]
    if unit.type.category != 'ant' or unit.action == Action.MEET:
        greets = unit.action == Action.MEET
        unit.path = [spot, spot]
        unit.stop(now if greets else now + collective.pause())
        unit.room = room_at(unit.instance, spot)
    else:
        left = (unit.arrives_at - max(now, unit.departed_at)) * unit.path_speed
        unit.path = cut(unit.path[::-1], left)[::-1]
        unit.departed_at = now + 1
        unit.arrives_at = unit.departed_at + left / unit.path_speed
    unit.save()


def back_off(tunnel, walker, side, now):
    """Go to the room at that end of the gallery, and take up its way again later."""
    unit = walker.unit
    if unit.type.category == 'ant':
        unit.pending = unit.pending or collective.park(unit)
    line = corridor(tunnel)[::side]
    beyond = [p for p in line if (along(tunnel, p) - walker.here) * side > 0] or line[-1:]
    room = tunnel.room_b if side > 0 else tunnel.room_a
    unit.follow([walker.spots[0], *beyond, *ground(unit.instance, unit.slight).route(beyond[-1], spot_in(room))[1:]], unit.speed, now)
