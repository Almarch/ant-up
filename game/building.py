"""Digging the anthill and filling it in: sketches, sites, and what the colony sees underground. See spec/anthill.md."""
import math
import random
from copy import copy

from django.db.models import Q

from . import economy, geometry
from .geometry import CELL, ground, project, room_at, rooms_of, tunnel_curve, tunnels_near, tunnels_of
from .memory import memory
from .models import DEEPEST, GALLERY, QUEENS, TINY, Exploration, Instance, Item, ItemType, Portal, Quest, Room, RoomType, Tunnel, Unit
from .moves import doors
from .params import PARAMS

MARGIN = 45      # earth left between two hollows
GRASP = 1.2      # how close to a gallery one has to point, in half widths of it
STEP = 20        # between two points of a gallery
CUT = 6          # earth between a large hollow and what it leaves of a gallery of thief ants
UNPLANNED = ('crossing', 'spider_lair')   # what the player cannot ask for
THIEF_ROOMS = ('royal_chamber', 'nursery', 'hatchery', 'granary', 'mealybug_room', 'stairs_up', 'stairs_down')


class Impossible(Exception):
    """The sketch breaks a rule."""


def floor(level):
    """The garden, or a floor of the anthill."""
    return memory.kept(('floor', level), lambda: Instance.objects.exclude(kind=Instance.Kind.PLANT).get(level=level), Instance)


def floors():
    """Those of the anthill, from the top."""
    return memory.kept('floors', lambda: list(Instance.objects.filter(kind=Instance.Kind.INTERIOR).order_by('-level')), Instance)


def choices(player):
    """What the player can ask for."""
    types = RoomType.objects.exclude(slug__in=UNPLANNED)
    return types.filter(slug__in=THIEF_ROOMS) if player.thief else types.exclude(slug='mealybug_room')


def sketched(player, instance):
    """Rooms and galleries of a floor still to dig or to fill in, and rooms to turn into something else."""
    return (Room.objects.filter(Q(done=False) | Q(filling=True) | Q(becomes__isnull=False), owner=player, instance=instance).select_related('type', 'becomes'),
            Tunnel.objects.filter(Q(done=False) | Q(filling=True), owner=player, room_a__instance=instance).select_related('room_a__type', 'room_b__type'))


# ---------------------------------------------------------------- sketching

def distance_to_line(p, line):
    return min(math.dist(p, project(p, a, b)) for a, b in zip(line, line[1:]))


def all_tunnels(instance, tiny=True):
    """Galleries of a floor, with or without those of thief ants, that nobody else knows of."""
    return [tunnel for tunnel in geometry.all_tunnels(instance.pk) if tiny or not tunnel.tiny]


def within(room, p, margin=0):
    return math.hypot((p[0] - room.x) / (room.rx + margin), (p[1] - room.y) / (room.ry + margin)) < 1


def all_rooms(instance, tiny=True):
    """Rooms of a floor, and stairs planned above and below that will open there, with or without those of thief ants."""
    planned = memory.kept(('shafts', instance.pk), lambda: [*shafts(instance)], Room)
    return [room for room in (*geometry.all_rooms(instance.pk), *planned) if tiny or not room.tiny]


def shafts(instance):
    """Stairs planned on the floors above and below, that will open here."""
    down, up = Q(instance__level=instance.level + 1), Q(instance__level=instance.level - 1)
    return Room.objects.filter(Q(down, type__slug='stairs_down', done=False) | Q(up, type__slug='stairs_up', done=False)
                               | Q(down, becomes__slug='stairs_down') | Q(up, becomes__slug='stairs_up'))


def check_earth(player, instance, x, y, rx, ry):
    """Whether a room can be dug there."""
    rooms, margin = all_rooms(instance, player.thief), MARGIN * player.grain
    rim = [(x + math.cos(a) * (rx + margin), y + math.sin(a) * (ry + margin)) for a in (i / 24 * math.tau for i in range(24))]
    if not all(0 < px < instance.width and 0 < py < instance.height for px, py in rim):
        raise Impossible('Too close to the edge.')
    if any(within(room, p) or within(room, (x, y), margin) for room in rooms for p in rim) or any(
            math.hypot((room.x - x) / rx, (room.y - y) / ry) < 1 for room in rooms):
        raise Impossible('There is a room here already.')
    for tunnel in all_tunnels(instance, player.thief):
        reach = MARGIN * player.grain + (tunnel.half if player.thief and not tunnel.tiny else 0)
        if any(math.hypot((px - x) / (rx + reach), (py - y) / (ry + reach)) < 1 for px, py in tunnel_curve(tunnel)):
            raise Impossible('There is a gallery here already.')


def design(name):
    """Type and size of a room named `nursery_big`, or `nursery` when it is medium."""
    slug, _, size = name.rpartition('_')
    return (slug, size) if size in Room.Size.values else (name, Room.Size.MEDIUM)


def sketch_room(player, instance, name, x, y, from_garden=False):
    """Place a room or stairs, or give another use to the room that is there, which keeps its size. Returns whether it needs a gallery."""
    slug, size = design(name)
    size = Room.Size.TINY if player.thief else size
    kind = choices(player).filter(slug=slug).first()
    if not kind or size == Room.Size.TINY and not player.thief:
        raise Impossible('Nobody can dig that.')
    here = next((room for room in all_rooms(instance, player.thief) if within(room, (x, y)) and not room.type.passage), None)
    rx, ry = kind.radii(size)
    if here and not kind.stairs:
        if here.owner != player or not here.hollow:
            raise Impossible('There is a room here already.')
        if not here.done:   # bare walls: it is fitted out for something else
            here.type = kind
            here.save()
            geometry.forget()
            return False
        here.becomes, here.work, here.filling = None if here.type == kind else kind, 0, False
        here.save()
        return False
    gallery, cut = (None, None) if from_garden or not kind.stairs else landing(player, instance, (x, y))
    if gallery:
        x, y = (gallery.x, gallery.y) if cut is None else gallery.line[cut]
    else:
        check_earth(player, instance, x, y, rx, ry)
    if kind.stairs:
        level = instance.level + (1 if slug == 'stairs_up' else -1)
        if level < DEEPEST:
            raise Impossible('It is too deep.')
        there = floor(level)
        if level:
            check_earth(player, there, x, y, rx, ry)
        else:
            obstacles = [(o.x, o.y, o.radius) for group in (there.rocks.all(), there.antlions.all(), there.plants.all(), doors(there, player.thief)) for o in group]
            if any(math.dist((x, y), (ox, oy)) < radius + 80 * player.grain for ox, oy, radius in obstacles):
                raise Impossible('Something stands above.')
    if gallery:
        here = gallery if cut is None else split(gallery, cut)
        if here.done:
            here.becomes, here.work = kind, 0
        else:
            here.type = kind   # they open once the gallery is dug up to there
        here.save()
        geometry.forget()
        return False
    Room.objects.create(type=kind, size=size, instance=instance, owner=player, x=x, y=y, rx=rx, ry=ry, done=False,
                        seed=random.randint(1, 10 ** 6), mouth=[x, y] if from_garden else None)
    return not from_garden


def landing(player, instance, p):
    """Crossing or gallery of the colony under the point, where stairs can open. A gallery is returned with the index where to cut it."""
    own = {'owner': player, 'instance': instance, 'type__passage': True}
    passages = [room for room in Room.objects.filter(**own).select_related('type', 'instance') if room.tiny == player.thief]
    for room in passages:
        if within(room, p, 15 * player.grain):
            if room.type.stairs or room.becomes:
                raise Impossible('There are stairs here already.')
            return room, None
    near = nearest_tunnel(p, [t for t in all_tunnels(instance) if t.owner == player and t.tiny == player.thief])
    if not near:
        return None, None
    if near.filling or not near.done and near.progress:
        raise Impossible('Ants are working on this gallery.')
    cut = min(range(len(near.line)), key=lambda i: math.dist(p, near.line[i]))
    if any(within(room, near.line[cut], near.half) for room in (near.room_a, near.room_b)):
        raise Impossible('Too close to the end of the gallery.')
    return near, cut


def anchor(player, instance, p, now):
    """Room, stairs or gallery under the point, to start a gallery from, or None. A gallery is returned with the index where to cut it."""
    known_rooms, known_tunnels = remembered(player, instance, now)
    rooms = [r for r in all_rooms(instance) if r.instance_id == instance.pk and (r.owner == player or r.pk in known_rooms)]
    for room in rooms:
        if within(room, p, 15 * player.grain if room.type.passage else 0):
            if room.filling:
                raise Impossible('This room is being filled in.')
            return room, None
    tunnels = [t for t in all_tunnels(instance) if t.owner == player or t.pk in known_tunnels]
    near = nearest_tunnel(p, tunnels)
    if not near:
        return None
    if near.filling or not near.done and near.progress:
        raise Impossible('Ants are working on this gallery.')
    line = tunnel_curve(near)
    return near, min(range(1, len(line) - 1), key=lambda i: math.dist(p, line[i]))


def nearest_tunnel(p, tunnels):
    """The gallery that one points at, or None."""
    return min((t for t in tunnels if distance_to_line(p, tunnel_curve(t)) < GRASP * t.half),
               key=lambda t: distance_to_line(p, tunnel_curve(t)) / t.half, default=None)


def winding(points, step):
    """Smooth line through the points (Catmull-Rom)."""
    line = [points[0]]
    for a, b, c, d in zip([points[0], *points], points, points[1:], [*points[2:], points[-1]]):
        steps = max(1, round(math.dist(b, c) / step))
        for t in (i / steps for i in range(1, steps + 1)):
            line.append(tuple(b[k] + t / 2 * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])))
                              for k in (0, 1)))
    return line


def sketch_tunnel(player, instance, path, now):
    """Gallery from a place to another, or to nowhere yet, through any number of bends."""
    grain, half = player.grain, GALLERY * player.grain
    ends = [anchor(player, instance, p, now) for p in (path[0], path[-1])]
    if not ends[0]:
        raise Impossible('A gallery starts from a room or a gallery.')
    if not ends[1]:   # a dead end
        ends[1] = crossing(player, instance, *path[-1], player.thief), None
    if ends[0][0] == ends[1][0]:
        raise Impossible('A gallery links two places.')
    spots = [(thing.x, thing.y) if cut is None else tunnel_curve(thing)[cut] for thing, cut in ends]
    line = winding([spots[0], *path[1:-1], spots[1]], STEP * grain)
    if not all(half < x < instance.width - half and half < y < instance.height - half for x, y in line):
        raise Impossible('Too close to the edge.')
    for i, p in enumerate(line):
        if any(math.dist(p, q) < 2 * half + 15 * grain for q in line[i + 260 // STEP:]):
            raise Impossible('Its bends are too tight.')
    others = all_tunnels(instance, player.thief)
    beside = {pk for thing, cut in ends if cut is not None for pk in (thing.room_a_id, thing.room_b_id)}
    for room in all_rooms(instance, player.thief):
        if (room, None) not in ends and any(within(room, p, 0 if room.pk in beside else MARGIN * grain) for p in line):
            raise Impossible('A room stands in the way.')
    for tunnel in others:
        # It may only come close to the galleries that share one of its ends, and only there.
        near = [(lambda p, room=thing: within(room, p, 110 * room.half / GALLERY)) if cut is None else (lambda p, spot=spot, half=thing.half: math.dist(p, spot) < 130 * half / GALLERY)
                for (thing, cut), spot in zip(ends, spots)
                if (thing.pk in (tunnel.room_a_id, tunnel.room_b_id) if cut is None else thing == tunnel)]
        curve, reach = tunnel_curve(tunnel), tunnel.half + 15
        (left, right), (top, bottom) = [(min(values) - reach, max(values) + reach) for values in zip(*curve)]
        if any(left < p[0] < right and top < p[1] < bottom and distance_to_line(p, curve) < reach and not any(shared(p) for shared in near) for p in line):
            raise Impossible('A gallery stands in the way.')
    room_a, room_b = [thing if cut is None else split(thing, cut) for thing, cut in ends]
    if not room_b.pk:
        room_b.save()
    Tunnel.objects.create(room_a=room_a, room_b=room_b, line=line, owner=player, done=False, tiny=player.thief)
    geometry.forget()


def crossing(owner, instance, x, y, tiny, done=False):
    kind, size = RoomType.objects.get(slug='crossing'), Room.Size.TINY if tiny else Room.Size.MEDIUM
    half, _ = kind.radii(size)
    return Room(type=kind, instance=instance, owner=owner, x=x, y=y, rx=half, ry=half, seed=1, done=done, size=size)


def split(tunnel, i):
    """Cut a gallery in two at a crossing."""
    middle = crossing(tunnel.owner, tunnel.instance, *tunnel.line[i], tunnel.tiny, tunnel.done)
    middle.save()
    rest = Tunnel.objects.create(room_a=middle, room_b=tunnel.room_b, line=tunnel.line[i:], owner=tunnel.owner, done=tunnel.done, tiny=tunnel.tiny)
    for seen in Exploration.objects.all():
        if tunnel.pk in seen.tunnels:   # both halves are still known
            seen.rooms, seen.tunnels = [*seen.rooms, middle.pk], [*seen.tunnels, rest.pk]
            seen.save()
    tunnel.room_b, tunnel.line = middle, tunnel.line[:i + 1]
    tunnel.save()
    return middle


# ---------------------------------------------------------------- filling in

def fill(player, instance, x, y, now):
    """Have a room or a gallery filled in. What was only planned, or not finished, is given up at once."""
    site = site_at(player, instance, (x, y))
    rooms = [room for room in instance.rooms.filter(owner=player, done=True, type__passage=False) if within(room, (x, y))]
    if rooms and isinstance(site, Tunnel):
        site = None   # its line starts in the middle of the room
    if site and (site.filling or site.done):
        # Changed its mind. What was already filled in is to dig again.
        site.filling = False
        if isinstance(site, Room) and site.done:
            site.becomes, site.work = None, 0
        site.save()
        return
    if site and not site.work and not getattr(site, 'far_work', 0):
        if isinstance(site, Room) and site.type.stairs and Tunnel.objects.filter(Q(room_a=site) | Q(room_b=site)).count() > 1:
            site.type = RoomType.objects.get(slug='crossing')   # the gallery goes on without them
            site.save()
        else:
            remove(site, now)
        return
    tunnel = nearest_tunnel((x, y), [t for t in all_tunnels(instance) if t.owner == player])
    if not site and rooms:
        site = rooms[0]
    elif not site and tunnel:
        site = tunnel
        if cuts_off(site):
            raise Impossible('It would cut a room off from the garden.')
    elif not site:
        raise Impossible('There is nothing to fill in here.')
    if isinstance(site, Room) and site.units.filter(Q(type__can_carry=False) | Q(type__slug__in=QUEENS), owner=player).exists():
        raise Impossible('Somebody lives here.')
    site.filling = True
    site.save()


def cancel(site, now):
    """Give up what ants have to do there. A gallery stays as it is now, open up to its heaps of earth."""
    if site.done or site.filling and isinstance(site, Room):   # what was already filled in of a room is to dig again
        site.filling = False
        if isinstance(site, Room) and site.done:
            site.becomes, site.work = None, 0
        site.save()
        return
    if isinstance(site, Room):
        galleries = Tunnel.objects.filter(Q(room_a=site) | Q(room_b=site))
        if site.type.stairs and not site.work and galleries.count() > 1:
            site.type = RoomType.objects.get(slug='crossing')   # the gallery goes on without them
            site.save()
            return
        for gallery in galleries.filter(Q(work__gt=0) | Q(far_work__gt=0), done=False):
            cancel(gallery, now)
        remove(site, now)
        return
    site.filling = False
    length = lambda line: sum(math.dist(a, b) for a, b in zip(line, line[1:]))
    if length(site.course) - sum(map(length, site.ways)) < 2 * site.half and site.room_a.hollow and site.room_b.hollow:
        complete(site)   # both parts touch
        return
    for room, way in zip((site.room_a, site.room_b), site.ways):
        if length(way) > 2 * site.half:
            tip = crossing(site.owner, site.instance, *way[-1], site.tiny, done=True)
            tip.save()
            inside = [p for p in site.line if within(room, p)]
            Tunnel.objects.create(room_a=room, room_b=tip, line=[*(inside if room == site.room_a else inside[::-1]), *way], owner=site.owner, tiny=site.tiny)
    remove(site, now)


def joined(site):
    """Finished galleries that reach a room. Those of thief ants do not count for the others."""
    return Tunnel.objects.filter(Q(room_a=site) | Q(room_b=site), done=True, tiny__in=(False, site.tiny))


def begin_filling(site):
    """A finished hollow becomes one that was just dug, to go backwards from there."""
    if isinstance(site, Room):
        galleries = joined(site)
        # A dead end is filled in toward its gallery, a crossroads toward its middle, so that nobody is cut off.
        only = galleries[0] if len(galleries) == 1 else None
        site.mouth = only and list(only.course[0 if only.room_a_id == site.pk else -1])
        site.done, site.work, site.becomes = False, site.rubble, None
    else:
        # From its middle to both ends, or from the end that nothing else reaches.
        dead_a, dead_b = [room.type.slug == 'crossing' and not joined(room).exclude(pk=site.pk).exists()
                          for room in (site.room_a, site.room_b)]
        share = 0 if dead_a else 1 if dead_b else .5
        site.done, site.work, site.far_work = False, site.labour * share, site.labour * (1 - share)


def bury(site, now):
    """What lies under the earth that ants just brought is lost, and whoever stands there is pushed away."""
    instance = site.instance
    here = lambda p: within(site, p) if isinstance(site, Room) else distance_to_line(p, tunnel_curve(site)) < site.half
    for item in instance.items.filter(carrier=None):
        spot = item.x, item.y
        if here(spot) and math.dist(spot, ground(instance, True).snap(spot)[0]) > site.half:
            item.delete()
    push_out(instance, now)


def push_out(instance, now):
    """Move whoever is caught in the earth to the closest hollow."""
    for unit in instance.units.filter(carrier=None).select_related('type', 'instance'):
        here = unit.position(now)
        spot = ground(instance, unit.slight).snap(here)[0]
        if math.dist(here, spot) > GALLERY * unit.grain:
            if unit.path:
                unit.stop(now)
            unit.x, unit.y = spot
            unit.room = room_at(instance, spot)
            unit.save()
            if unit.type.category == 'aphid':
                economy.settle_aphid(unit, None, now)


def twin(stairs):
    """The other end of some stairs, or None in the garden."""
    up = stairs.type.slug == 'stairs_up'
    return Room.objects.filter(type__slug='stairs_down' if up else 'stairs_up', instance__level=stairs.instance.level + (1 if up else -1),
                               x=stairs.x, y=stairs.y).first()


def cuts_off(tunnel):
    """Whether anything would lose its way to the garden without this gallery. Its own ends may close if nothing else uses them."""
    links = [{t.room_a_id, t.room_b_id} for t in Tunnel.objects.filter(done=True, filling=False, tiny__in=(False, tunnel.tiny)).exclude(pk=tunnel.pk)]
    used = set().union(*links)
    stairs = [(room.pk, other.pk) for room in Room.objects.filter(type__slug='stairs_down', done=True).select_related('type', 'instance')
              if (other := twin(room))]
    exits = set(Room.objects.filter(type__slug='stairs_up', instance__level=-1, done=True).values_list('pk', flat=True))

    def reached(links):
        places = set(exits)
        while more := [link for link in links if link & places and not link <= places]:
            places = places.union(*more)
        return places

    links += [set(pair) for pair in stairs]
    closing = {room.pk for room in (tunnel.room_a, tunnel.room_b) if room.type.passage} - used
    # Stairs close by both ends.
    closing = {pk for pk in closing if not any(pk in pair and used & set(pair) for pair in stairs)}
    closing |= {pk for pair in stairs if closing & set(pair) for pk in pair}
    return bool(reached([*links, {tunnel.room_a_id, tunnel.room_b_id}]) - reached(links) - closing)


def remove(site, now):
    """Put the earth back, with what was left there."""
    instance, filled = site.instance, site.filling
    ends = {site.pk} if isinstance(site, Room) else {site.room_a_id, site.room_b_id}
    if not site.tiny:   # so do the galleries of thief ants that came in there, unless another gallery still does
        for tunnel in Tunnel.objects.filter(Q(room_a__in=ends) | Q(room_b__in=ends), tiny=True).select_related('room_a__type', 'room_b__type'):
            host = tunnel.room_a if tunnel.room_a_id in ends else tunnel.room_b
            if isinstance(site, Room) or host.type.passage and not joined(host).exclude(pk=site.pk).exists():
                ends |= {tunnel.room_a_id, tunnel.room_b_id}
                tunnel.delete()
    if isinstance(site, Room):
        Item.objects.filter(room=site, carrier=None).delete()
        ends |= {pk for pair in Tunnel.objects.filter(Q(room_a=site) | Q(room_b=site)).values_list('room_a', 'room_b') for pk in pair}
        galleries = joined(site)
        if galleries.exists():
            if site.mouth and len(galleries) == 1:
                # Its only gallery stops at the wall.
                only = galleries[0]
                only.line = [p for p in only.line if not within(site, p)]
                only.save()
                site.x, site.y = site.mouth
            # Its galleries still meet there.
            site.type, site.becomes, site.mouth = RoomType.objects.get(slug='crossing'), None, None
            site.rx = site.ry = site.half
            site.done, site.filling, site.work = True, False, 0
            site.save()
        else:
            site.delete()
    else:
        others = [tunnel for room in (site.room_a, site.room_b) for tunnel in joined(room).exclude(pk=site.pk)]
        buried = [item.pk for item in instance.items.filter(room=None, carrier=None)
                  if distance_to_line((item.x, item.y), tunnel_curve(site)) < site.half
                  and not any(distance_to_line((item.x, item.y), tunnel_curve(tunnel)) < tunnel.half for tunnel in others)]
        Item.objects.filter(pk__in=buried).delete()
        site.delete()
    links = Tunnel.objects.all()
    unused = Room.objects.filter(Q(done=True) | Q(type__slug='crossing'), type__passage=True).exclude(
        Q(pk__in=links.values('room_a')) | Q(pk__in=links.values('room_b'))).select_related('type', 'instance')
    for room in unused.filter(pk__in=ends):
        if room.type.stairs:
            if not filled:
                continue   # giving up a gallery leaves its stairs open
            other = twin(room)
            if other and not unused.filter(pk=other.pk).exists():
                continue   # a gallery still leads to its other end
            there = other.instance if other else floor(0)
            Portal.objects.filter(Q(instance=instance, target=there) | Q(instance=there, target=instance), x=room.x, y=room.y).delete()
            geometry.exterior_network.cache_clear()
            if other:
                # Whoever stands on the landing comes back.
                there.items.filter(room=other, carrier=None).delete()
                for unit in there.units.filter(carrier=None):
                    if within(other, unit.position(now)):
                        if unit.path:
                            unit.stop(now)
                        unit.instance, unit.x, unit.y = instance, room.x, room.y
                        unit.save()
                        for model in (Unit, Item):
                            model.objects.filter(carrier=unit).update(instance=instance)
                other.delete()
        room.delete()
    geometry.forget()
    name_burrows()
    push_out(instance, now)


def settle(now):
    """Close what the ants have finished filling in."""
    for model in (Room, Tunnel):
        for site in model.objects.filter(filling=True):
            if filled(site):
                remove(site, now)


def site_at(player, instance, p):
    rooms, tunnels = sketched(player, instance)
    return next((room for room in rooms if within(room, p)), None) or nearest_tunnel(p, tunnels)


# ---------------------------------------------------------------- digging

def filled(site):
    return site.filling and not site.done and max(site.work, getattr(site, 'far_work', 0)) <= 0


def unfinished(site):
    return not site.done or site.filling or bool(getattr(site, 'becomes', None))


def within_reach(site):
    if isinstance(site, Tunnel):
        return site.done or site.room_a.hollow or site.room_b.hollow
    return site.done or site.entrance or not site.type.passage and site.work > 0


def next_site(site):
    """The site itself, or the first one linked to it that ants can get to."""
    queue, seen = [site], set()
    while queue:
        site = queue.pop(0)
        key = type(site), site.pk
        if key in seen:
            continue
        seen.add(key)
        if isinstance(site, Tunnel):
            if unfinished(site) and within_reach(site):
                return site
            queue += [room for room in (site.room_a, site.room_b) if not room.done or room.type.passage]   # on, past a crossing
        else:
            if unfinished(site) and within_reach(site):
                return site
            queue += Tunnel.objects.filter(Q(room_a=site) | Q(room_b=site), done=False).select_related(
                'room_a__type', 'room_b__type')
    return None


def dig_quest(player, instance, p):
    """From the garden, only the entrances can be dug."""
    if instance.kind == Instance.Kind.EXTERIOR:
        instance = floor(-1)
        site = next((room for room in sketched(player, instance)[0] if room.entrance and within(room, p)), None)
    else:
        site = site_at(player, instance, p)
    site = site and next_site(site)
    if not site:
        raise Impossible('Ants cannot get to it.')
    # Two groups may have ended up on the same site.
    quest = {'kind': 'dig', 'instance': instance, **aims(site, p)}
    return Quest.objects.filter(**quest).first() or Quest.objects.create(**quest)


def aims(site, p=None):
    """How a quest points to a site, from the end of the gallery that is the closest to p."""
    ends = heaps(site) if p else []
    return {'room': site if isinstance(site, Room) else None, 'tunnel': site if isinstance(site, Tunnel) else None,
            'far': min(ends, key=lambda heap: math.dist(p, heap[1]))[0] if ends
            else isinstance(site, Tunnel) and not site.room_a.hollow}


def site_of(quest):
    """What is left to do, or None."""
    if memory.find(Quest, quest.pk) is not quest:
        quest.refresh_from_db(fields=('room', 'tunnel', 'far'))   # it may have moved on, or be gone
    site = quest.room or quest.tunnel
    return site if site and unfinished(site) and not filled(site) else None


def heaps(site):
    """Heaps of loose earth that show where ants work: (whether at the far end, spot, direction of the wall)."""
    if not within_reach(site):
        return []
    if site.filling and site.done:
        site = copy(site)
        begin_filling(site)
    if isinstance(site, Room) and site.type.passage:
        return [(False, (site.x, site.y), 0)]
    if isinstance(site, Room) and (site.filling or not site.hollow):
        # All along the edge of the rubble, away from the mouth.
        x, y, rx, ry = site.cavity
        ahead = math.atan2((site.y - site.mouth[1]) / ry, (site.x - site.mouth[0]) / rx) if site.mouth else 0
        return [(False, (x + math.cos(a) * rx, y + math.sin(a) * ry), a) for a in (ahead + i * (.4 if site.mouth else .7) for i in range(-4, 5))]
    if isinstance(site, Room):
        return [(False, (site.x + math.cos(a) * site.rx * k, site.y + math.sin(a) * site.ry * k), a)
                for a, k in ((i * 2.4 + .6, .25 + .5 * (i * .618 % 1)) for i in range(3))]
    found = []
    for far, room, way in zip((False, True), (site.room_a, site.room_b), site.ways):
        if room.hollow and (not site.filling or (site.far_work if far else site.work) > 0):
            course = site.course[::-1] if far else site.course
            (ax, ay), (bx, by) = way[-2:] if len(way) > 1 else course[:2]
            found.append((far, way[-1], math.atan2(by - ay, bx - ax)))
    return found


def face(quest):
    """Where the ants of a quest work: around one of its heaps, or anywhere in a room to clear."""
    site = quest.room or quest.tunnel
    if isinstance(site, Room) and site.hollow and not site.filling:
        return site.instance, geometry.spot_in(site)
    ends, place = heaps(site), floor(0) if isinstance(site, Room) and site.type.passage else quest.instance
    x, y = random.choice([spot for far, spot, _ in ends if far == quest.far] or [spot for _, spot, _ in ends])
    near = 18 * site.half / GALLERY
    return place, ground(place, site.tiny).snap((x + random.uniform(-near, near), y + random.uniform(-near, near)))[0]


def look_at_heap(unit):
    site = site_of(unit.quest) if unit.quest else None
    if site:
        x, y = min((spot for _, spot, _ in heaps(site)), key=lambda spot: math.dist(spot, (unit.x, unit.y)))
        unit.heading = math.atan2(y - unit.y, x - unit.x)


def stint(site):
    """Seconds an ant works at a time. One that digs soon has its mandibles full, and has to go outside."""
    rules = PARAMS['building']
    digging = site.filling or not site.done and not (isinstance(site, Room) and site.hollow)
    return rules['seconds_to_dig_a_clod' if digging else 'stint_seconds']


def under_way(site, now):
    """Seconds of labour from each end since the ants at work there began their stint."""
    ants = Unit.objects.filter(action='dig', arrives_at=None, quest__in=Quest.objects.filter(
        kind='dig', **{'room' if isinstance(site, Room) else 'tunnel': site}))
    lasts, labour, near, far = stint(site), PARAMS['building']['stint_seconds'], 0, 0
    for until, at_far_end in ants.values_list('idle_until', 'quest__far'):
        done = min(1, max(0, 1 - (until - now) / lasts)) * labour
        near, far = (near, far + done) if at_far_end else (near + done, far)
    return near, far


def finish_stint(unit, now):
    """The ant has worked for a while: the site moves on. Whether its round is over: a digger still has a clod to carry away."""
    site = site_of(unit.quest) if unit.quest and unit.quest.kind == 'dig' else None
    if not site:
        return False
    seconds = PARAMS['building']['stint_seconds']
    if site.filling:
        if not Item.objects.filter(carrier=unit, type__slug='soil').exists():
            return False
        Item.objects.filter(carrier=unit).delete()
        if site.done:
            begin_filling(site)
        end = 'far_work' if unit.quest.far else 'work'
        setattr(site, end, max(0, getattr(site, end) - seconds))
        site.save()
        if not getattr(site, end):   # this side is closed: on to the other one
            Quest.objects.filter(kind='dig', tunnel__isnull=False, tunnel=site.pk if isinstance(site, Tunnel) else None).update(far=not unit.quest.far)
        geometry.forget()
        bury(site, now)
        if isinstance(site, Room):
            economy.share_out(site, now)   # its roots are of no use any more
        return True
    if unit.quest.far:
        site.far_work += seconds
    else:
        site.work += seconds
    site.save()
    economy.pick_up_new(unit, 'soil')
    if site.progress >= 1:
        complete(site)
    else:
        geometry.grown.append(site)
    if isinstance(site, Room):
        economy.share_out(site, now)
    if not site.tiny:
        unearth(site, now)
        for room in (site,) if isinstance(site, Room) else (site.room_a, site.room_b):
            if room.type.stairs and room.done and (landing := twin(room)):
                unearth(landing, now)
    return False


def unearth(site, now):
    """A large hollow goes through the nests of thief ants. The rooms that it touches are destroyed, and so are the stretches of gallery in its way.

    Whoever was there ends up in the new hollow. What is left of a gallery opens on it: see `geometry.interior_network`.
    """
    instance, half = site.instance, GALLERY * TINY
    nests = Room.objects.filter(size=Room.Size.TINY).select_related('type', 'instance')
    if not nests.filter(instance=instance).exists():
        return
    if isinstance(site, Room):
        # Not before a third of it is clear: one sketch after another would raze a nest for free.
        if not site.done and site.work < (site.labour if site.type.passage else site.rubble) / 3:
            return
        ends, lines, hollows = (site,), [], [site]
    else:
        ends = site.room_a, site.room_b
        lines = [line for line in ([site.course] if site.done else [way for way, work in zip(site.ways, (site.work, site.far_work)) if work]) if len(line) > 1]
        hollows = [room for room in ends if room.type.passage and room.done and not room.tiny]
    spots = [p for line in lines for p in line] or [(site.x, site.y)]

    def dug(p, margin=0):
        return any(within(room, p, margin) for room in hollows) or any(distance_to_line(p, line) < GALLERY + margin for line in lines)

    def hit(room):
        if room.type.passage:
            return dug((room.x, room.y), half if room.type.stairs else CUT)
        return any(map(dug, geometry.room_outline(room))) or any(within(room, p) for p in spots)

    def lost(tunnel, p):
        """Whether that point of a gallery goes. Where it was led into the site on purpose, it stays."""
        return any(end.pk in rooms and within(end, p) for end in (tunnel.room_a, tunnel.room_b)) or tunnel.instance == instance and dug(p, CUT) and not any(
            end.pk in (tunnel.room_a_id, tunnel.room_b_id) and within(end, p, 60) for end in ends)

    def galleries():
        """Those that lose something, with their points, close to each other."""
        found = []
        for tunnel in Tunnel.objects.filter(Q(room_a__instance=instance) | Q(room_a__in=rooms), tiny=True).select_related('room_a__type', 'room_a__instance', 'room_b__type'):
            if any(lost(tunnel, p) for p in tunnel_curve(tunnel)):
                line = [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for (ax, ay), (bx, by) in zip(tunnel.line, tunnel.line[1:])
                        for n in [math.ceil(math.dist((ax, ay), (bx, by)) / 2) or 1] for i in range(n)]
                found.append((tunnel, [*line, tuple(tunnel.line[-1])]))
        return found

    rooms = {room.pk: room for room in nests.filter(instance=instance) if hit(room)}
    for room in [*rooms.values()]:
        if room.type.stairs and room.done and (other := twin(room)):
            rooms[other.pk] = other
    hurt = galleries()
    if not rooms and not hurt:
        return
    for tunnel, _ in hurt:
        if not tunnel.done or tunnel.filling:   # what ants were doing there is given up
            cancel(tunnel, now)
    geometry.forget()
    hurt = galleries()
    floors = {room.instance for room in rooms.values()} | {instance}

    bare, walkers = [], []
    for there in floors:
        for thing in [*there.units.filter(carrier=None).select_related('type', 'instance', 'room'), *there.items.filter(carrier=None).select_related('type')]:
            spot = thing.position(now) if isinstance(thing, Unit) else (thing.x, thing.y)
            room, tunnel = place_at(there, spot)
            if room and room.pk in rooms or tunnel and tunnel.tiny and distance_to_line(spot, tunnel_curve(tunnel)) < half and lost(tunnel, spot):
                bare.append((thing, spot))
            elif isinstance(thing, Unit) and thing.slight and any(there == instance and dug(p, CUT) or any(room.instance == there and within(room, p) for room in rooms.values()) for p in thing.path):
                walkers.append((thing, spot))

    for tunnel, line in hurt:
        kept, stretch = [], []
        for i, p in enumerate(line):
            if not lost(tunnel, p):
                stretch.append(i)
            if stretch and (stretch[-1] < i or i == len(line) - 1):
                kept.append((stretch[0], stretch[-1]))
                stretch = []
        new_rooms, new_tunnels = [], []
        for i, j in kept:
            whole = i == 0 or j == len(line) - 1
            if j - i < 2 or not whole and (j - i) * 2 < 2 * half:   # too short to be anything
                continue
            tips = [room if last else crossing(tunnel.owner, tunnel.instance, *line[k], True, done=True)
                    for room, k, last in ((tunnel.room_a, i, i == 0), (tunnel.room_b, j, j == len(line) - 1))]
            for tip in tips:
                if not tip.pk:
                    tip.save()
                    new_rooms.append(tip.pk)
            new_tunnels.append(Tunnel.objects.create(room_a=tips[0], room_b=tips[1], line=[*line[i:j:3], line[j]], owner=tunnel.owner, tiny=True).pk)
        for seen in Exploration.objects.all():
            if tunnel.pk in seen.tunnels:
                seen.rooms, seen.tunnels = [*seen.rooms, *new_rooms], [*seen.tunnels, *new_tunnels]
                seen.save()
    links = Tunnel.objects.exclude(pk__in=[tunnel.pk for tunnel, _ in hurt])
    alone = Room.objects.filter(pk__in=[pk for tunnel, _ in hurt for pk in (tunnel.room_a_id, tunnel.room_b_id)], type__slug='crossing', size=Room.Size.TINY).exclude(
        Q(pk__in=links.values('room_a')) | Q(pk__in=links.values('room_b')))
    gone = [*rooms, *alone.values_list('pk', flat=True)]
    for room in rooms.values():
        if room.type.stairs:
            Portal.objects.filter(tiny=True, x=room.x, y=room.y).delete()
    Tunnel.objects.filter(pk__in=[tunnel.pk for tunnel, _ in hurt]).delete()
    Room.objects.filter(pk__in=gone).delete()
    geometry.forget()
    geometry.exterior_network.cache_clear()
    name_burrows()

    for thing, spot in bare:
        if isinstance(thing, Unit) and thing.path:
            thing.stop(now)
        a, d = random.uniform(0, math.tau), random.uniform(0, 60)
        x, y = min(spots, key=lambda p: math.dist(p, spot)) if lines else site.cavity[:2]
        thing.instance = instance
        thing.x, thing.y = ground(instance).snap((x + math.cos(a) * d, y + math.sin(a) * d))[0]
        thing.room = room_at(instance, (thing.x, thing.y))
        thing.save()
        if isinstance(thing, Unit):
            for model in (Unit, Item):
                model.objects.filter(carrier=thing).update(instance=instance)
            if thing.type.category == 'aphid':
                economy.settle_aphid(thing, None, now)
    for unit, spot in walkers:   # their way is cut
        unit.stop(now)
        unit.x, unit.y = spot
        unit.room = room_at(unit.instance, spot)
        unit.save()
    for there in floors:
        push_out(there, now)


def complete(site):
    if isinstance(site, Room) and site.becomes:
        site.type, site.becomes = site.becomes, None
    if isinstance(site, Room):
        Item.objects.filter(type__slug__in=('soil', 'mash'), room=site, carrier=None).delete()
        if site.type.passage:   # an entrance
            open_stairs(site)
    site.done, site.work = True, 0
    if isinstance(site, Tunnel):
        site.far_work = 0
    site.save()
    if isinstance(site, Tunnel):
        for room, wall in ((site.room_a, site.course[0]), (site.room_b, site.course[-1])):
            if room.done:
                continue
            if room.type.stairs:
                open_stairs(room)
            room.done, room.work, room.mouth = room.type.passage, max(1, room.work), room.mouth or wall   # full of rubble
            room.save()
    geometry.forget()
    name_burrows()
    done = {'room': site} if isinstance(site, Room) else {'tunnel': site}
    Quest.objects.filter(kind='dig', **done).update(**aims(next_site(site)))


def open_stairs(room):
    """They lead to the garden, or to a landing on the next floor, from which galleries can start."""
    up = room.type.slug == 'stairs_up'
    here, there = room.instance, floor(room.instance.level + (1 if up else -1))
    if there.level:
        Room.objects.create(type=RoomType.objects.get(slug='stairs_down' if up else 'stairs_up'), instance=there, owner=room.owner, size=room.size,
                            x=room.x, y=room.y, rx=room.rx, ry=room.ry, seed=room.seed)
    for start, end in ((here, there), (there, here)):
        label = ('Enter the anthill' if not start.level else 'Go outside' if not end.level
                 else f'Go {"up" if end.level > start.level else "down"} to floor \N{MINUS SIGN}{-end.level}')
        Portal.objects.create(instance=start, x=room.x, y=room.y, radius=(42 if start.level else 48) * room.half / GALLERY, label=label, tiny=room.tiny,
                              target=end, target_x=room.x, target_y=room.y)
    geometry.exterior_network.cache_clear()


def name_burrows():
    """An opening is named after the first room behind it."""
    instance = floor(-1)
    length = lambda way: sum(math.dist(a, b) for a, b in zip(way, way[1:]))
    for exit in instance.rooms.filter(type__slug='stairs_up', done=True, owner__isnull=False):
        ways = [(way, room) for room in instance.rooms.filter(done=True, type__passage=False, owner=exit.owner).select_related('type')
                if (way := ground(instance, exit.tiny).route((exit.x, exit.y), (room.x, room.y)))]
        first = min(ways, key=lambda found: length(found[0]), default=(None, None))[1]
        Portal.objects.filter(instance__kind=Instance.Kind.EXTERIOR, x=exit.x, y=exit.y).update(
            label='Enter the spider lair' if first and first.type.slug == 'spider_lair' else 'Enter the anthill')


# ---------------------------------------------------------------- founding

def way_in(exit):
    """The first room behind an opening, then the opening, the galleries and the crossings that lead to it. None when there is no room."""
    galleries = [tunnel for tunnel in all_tunnels(exit.instance, exit.tiny) if tunnel.done and tunnel.tiny == exit.tiny]
    queue, seen = [[exit]], {exit.pk}
    while queue:
        way = queue.pop(0)
        for tunnel in galleries:
            for here, there in ((tunnel.room_a, tunnel.room_b), (tunnel.room_b, tunnel.room_a)):
                if here.pk == way[-1].pk and there.pk not in seen:
                    seen.add(there.pk)
                    if not there.type.passage and there.hollow:
                        return [there, *way, tunnel]
                    if there.type.passage:
                        queue.append([*way, tunnel, there])
    return None


def found(queen):
    """A queen without an anthill settles in the spider lair where she stands, if nobody lives there. It stays as it is until ants fit it out.

    She also takes over the whole anthill of a colony once all its ants are dead.
    """
    lair = queen.room
    if not lair or Room.objects.filter(owner=queen.owner).exists():
        return
    if lair.owner:
        if not lair.owner.units.filter(type__category='ant').exists():
            for hollows in (Tunnel, Room):
                hollows.objects.filter(owner=lair.owner).update(owner=queen.owner)
            geometry.forget()
            name_burrows()
        return
    if lair.type.slug != 'spider_lair' or lair.units.filter(type__slug='spider').exists():
        return
    for exit in lair.instance.rooms.filter(type__slug='stairs_up', owner=None).select_related('type', 'instance'):
        way = way_in(exit)
        if way and way[0] == lair:
            for site in way[1:]:
                type(site).objects.filter(pk=site.pk).update(owner=queen.owner)
    lair.owner, lair.visited_at = queen.owner, None
    lair.save()
    geometry.forget()
    name_burrows()


# ---------------------------------------------------------------- what is seen

def place_at(instance, p, slight=True):
    """(room, None) or (None, tunnel) holding the point. Whoever is not slight cannot be in a gallery of thief ants."""
    room = room_at(instance, p)
    if room:
        return room, None
    near = tunnels_near(instance.pk, slight, p[0] // CELL, p[1] // CELL)
    return None, (near[0] if len(near) == 1 else min(near, default=(None,), key=lambda stretch: min(math.dist(p, q) for q in stretch[1])))[0]


def sight(player, instance, now):
    """Ids of the rooms and galleries of a floor in sight of the colony, or all of them without any fog."""
    if player.sees_all:
        return {room.pk for room in rooms_of(instance.pk)}, {tunnel.pk for tunnel, *_ in tunnels_of(instance.pk)}
    return watch(player, instance, now)


def remembered(player, instance, now):
    """Ids of those that it sees or has seen once, and of all its own."""
    lit_rooms, lit_tunnels = sight(player, instance, now)
    seen, _ = Exploration.objects.get_or_create(player=player)
    return (lit_rooms | {room.pk for room in rooms_of(instance.pk) if room.owner_id == player.pk or room.pk in seen.rooms},
            lit_tunnels | {tunnel.pk for tunnel, *_ in tunnels_of(instance.pk) if tunnel.owner_id == player.pk or tunnel.pk in seen.tunnels})


def watch(player, instance, now):
    """Ids of the rooms and galleries of a floor that its ants see.

    A room is seen when an ant of the colony is in it. A gallery is seen when it holds an ant, or leads to a room
    or a gallery that is seen; light goes through crossings and stairs, but not through dark rooms.
    Nobody sees the nests of thief ants but themselves.
    """
    rooms, tunnels = set(), set()
    ants = player.units.filter(type__category='ant', instance=instance)
    still = Q(arrives_at=None, room__isnull=False)
    rooms.update(ants.filter(still).values_list('room', flat=True).distinct())
    for ant in ants.exclude(still).only(*Unit.WAY):
        room, tunnel = place_at(instance, ant.position(now), ant.slight)
        if room:
            rooms.add(room.pk)
        elif tunnel:
            tunnels.add(tunnel.pk)
    passages = {room.pk for room in rooms_of(instance.pk) if room.type.passage}
    links = [(tunnel.pk, a, b) for tunnel, _, a, b in tunnels_of(instance.pk) if player.thief or not tunnel.tiny]
    grown = True
    while grown:
        grown = False
        for pk, a, b in links:
            if pk not in tunnels and (a in rooms or b in rooms):
                tunnels.add(pk)
                grown = True
            if pk in tunnels and {a, b} & passages - rooms:
                rooms |= {a, b} & passages
                grown = True
    return rooms, tunnels
