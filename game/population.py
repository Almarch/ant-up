"""How the world renews itself: what comes back, what fades, and how an empty anthill falls into ruin. See spec/population.md."""
import math
import random
import time
from collections import defaultdict

from django.db.models import Exists, F, OuterRef, Q

from . import building, economy, fog, geometry
from ._engine import Eyes
from .geometry import branch_curve, ground, plant_network, quadratic, spot_in
from .models import Antlion, Branch, Clock, Instance, Item, ItemType, Leaf, Plant, Player, Portal, Quest, Rock, Room, RoomType, Tunnel, Unit, UnitType
from .params import PARAMS
from .wildlife import WILD, become, open_plants, spawn

RULES, HOUR, DAY = PARAMS['population'], 3600, 86400
ROSETTES = (Plant.Kind.DAISY, Plant.Kind.DANDELION)
WOODLICE = ('small_woodlouse', 'woodlouse', 'big_woodlouse')
trodden = {Room: set(), Tunnel: set()}   # where ants were seen since the last round of the ruins
watched = {}   # (player, instance) -> real time at which a page last showed it


def renew(now):
    elapsed = now - Clock.objects.get(pk=1).renewed_at
    if elapsed < RULES['every_seconds']:
        return
    Clock.objects.update(renewed_at=now)
    days, garden = elapsed / DAY, Instance.objects.get(kind=Instance.Kind.EXTERIOR)
    Item.objects.filter(fades_at__lte=now).delete()
    regrow(days, now)
    rosettes(garden, days, now)
    climb(days, now)
    roam(garden, days, now)
    dig_pits(garden, days)
    dig_lairs(garden, days, now)
    creep_in(days, now)
    infect(days, now)
    decay(now)


# ---------------------------------------------------------------- chance and places

def draw(expected):
    """How many came, when that many were expected."""
    return int(expected) + (random.random() < expected % 1)


def target(name, width, height):
    """How many of a kind a garden holds."""
    across, down = RULES['view']
    return round(RULES['per_view'][name] * width * height / across / down)


def missing(name, garden, count):
    return max(0, target(name, garden.width, garden.height) - count)


def watching(instance, p, now):
    """Whether a player has this place under the eyes: a page is open there, and it is not in the fog."""
    for (player, place), at in watched.items():
        if place != instance.pk or time.time() - at > RULES['glance_seconds']:
            continue
        player = Player.objects.filter(pk=player).first()
        if not player:   # lost meanwhile
            continue
        if player.sees_all or instance.kind == Instance.Kind.PLANT:
            return True
        if instance.kind == Instance.Kind.EXTERIOR:
            if Eyes(fog.eyes(player, instance, now), fog.SIGHT).see(p):
                return True
        else:
            room, tunnel = building.place_at(instance, p)
            rooms, tunnels = building.sight(player, instance, now)
            if room and room.pk in rooms or tunnel and tunnel.pk in tunnels:
                return True
    return False


def clearing(garden, radius, now, gap=0, around=None):
    """Random free spot of the garden, out of sight of the players, or None when none was found. `around`: a place, and how far from it at least and at most."""
    taken = [(*thing, gap) for thing in garden.plants.values_list('x', 'y', 'radius')]
    for model in (Rock, Antlion, Portal):
        taken += [(*thing, 0) for thing in model.objects.filter(instance=garden).values_list('x', 'y', 'radius')]
    for _ in range(50):
        p = random.uniform(300, garden.width - 300), random.uniform(300, garden.height - 300)
        if around:
            (x, y), *reach = around
            a, d = random.uniform(0, math.tau), random.uniform(*reach)
            p = x + math.cos(a) * d, y + math.sin(a) * d
        if all(math.dist(p, (x, y)) > r + radius + more for x, y, r, more in taken) and not watching(garden, p, now):
            return p
    return None


# ---------------------------------------------------------------- plants

def regrow(days, now):
    """Bushes get their leaves back, a few a day on each branch."""
    for branch in Branch.objects.filter(Exists(Leaf.objects.filter(branch=OuterRef('pk'), pieces__lt=F('whole'))), plant__kind=Plant.Kind.BUSH):
        for leaf in branch.leaves.filter(pieces__lt=F('whole')).order_by('pieces')[:draw(RULES['leaves_per_branch_per_day'] * days)]:
            leaf.pieces = leaf.whole
            leaf.save()
            economy.share_out(branch, now)


def rosettes(garden, days, now):
    """They sprout, grow, flower, and wilt once they have no leaf left."""
    standing = garden.plants.filter(kind__in=ROSETTES)
    for plant in standing.filter(flowers_at__lte=now).exclude(instance__in=garden.portals.values('target')):
        open_flower(plant)
    for plant in standing.exclude(Exists(Leaf.objects.filter(branch__plant=OuterRef('pk'), pieces__gt=0))):
        wilt(plant, now)
    for _ in range(draw(missing('rosettes', garden, standing.count()) * days)):
        radius = random.randint(420, 520)
        spot = clearing(garden, radius, now, 200)
        if spot:
            sprout(garden, *spot, radius, random.choice(ROSETTES), now + 3 * RULES['rosette_stage_days'] * DAY)


def sprout(garden, x, y, radius, kind, flowers_at, luck=random):
    """A rosette, which cannot be climbed until it flowers."""
    instance = Instance.objects.create(kind='plant', level=1, width=2700, height=3500)
    instance.name = f'{kind.capitalize()} {instance.sha[:7]}'
    instance.save()
    plant = Plant.objects.create(kind=kind, instance=instance, exterior=garden, x=x, y=y, radius=radius, seed=luck.randint(1, 10 ** 6),
                                 stem_x=1350, stem_top=luck.randint(900, 1200), stem_foot=3330, flowers_at=flowers_at)
    grow_rosette(plant, luck)
    return plant


def grow_rosette(plant, luck=random):
    """A bare stem, and 3 to 5 large leaves lying at its foot."""
    x, foot = plant.stem_x, plant.stem_foot
    stem = Branch.objects.create(plant=plant, x0=x, y0=foot, cx=x, cy=(foot + plant.stem_top) / 2, x1=x, y1=plant.stem_top)
    whole = PARAMS['plants']['pieces_per_rosette_leaf']
    for i in range(luck.randint(3, 5)):
        rise = luck.uniform(.03, .07) + i // 2 * luck.uniform(.11, .15)
        Leaf.objects.create(branch=stem, x=x, y=foot - 6, angle=-rise if i % 2 else math.pi + rise, length=luck.uniform(850, 1150),
                            tone=luck.uniform(1.6, 3), fold=luck.uniform(.8, 1), pieces=whole, whole=whole)
    return [stem]


def open_flower(plant):
    """From now on, one climbs it."""
    garden, inside, foot, spot = plant.exterior, plant.instance, (plant.stem_x, plant.stem_foot), (plant.x, plant.y)
    for here, p, radius, label, there, q in ((garden, spot, 110, 'Climb the plant', inside, foot), (inside, foot, 80, 'Climb down to the garden', garden, spot)):
        Portal.objects.create(instance=here, x=p[0], y=p[1], radius=radius, label=label, target=there, target_x=q[0], target_y=q[1])


def wilt(plant, now):
    """Whoever walks finds itself at its foot, with what it carries. The aphids and the eggs are lost."""
    inside, garden = plant.instance, plant.exterior
    for unit in inside.units.filter(carrier=None):
        if unit.type.category == 'ant' or unit.type.slug in ('ladybird', 'ladybird_larva', 'caterpillar'):
            unit.path, unit.arrives_at, unit.destination = [], None, None
            unit.target_unit = unit.target_item = unit.target_leaf = None
            unit.instance, unit.room, unit.quest, unit.pending, unit.action, unit.flies = garden, None, None, None, '', False
            unit.x, unit.y = ground(garden, unit.slight).snap((plant.x + random.uniform(-80, 80), plant.y + random.uniform(-80, 80)))[0]
            unit.save()
            for model in (Unit, Item):
                model.objects.filter(carrier=unit).update(instance=garden)
    for model in (Unit, Item, Quest):
        model.objects.filter(instance=inside).delete()
    inside.delete()
    plant_network.cache_clear()


# ---------------------------------------------------------------- creatures

def climb(days, now):
    """Eggs on the plants, and praying mantises."""
    plants = list(open_plants())
    for slug, rate in RULES['per_plant_per_day'].items():
        for plant in random.sample(plants, min(len(plants), draw(len(plants) * rate * days))):
            inside = plant.instance
            leaf = Leaf.objects.filter(branch__plant=plant, pieces__gt=0).order_by('?').first()
            if not leaf or watching(inside, None, now) or slug == 'mantis' and inside.units.filter(type__slug='mantis').exists():
                continue
            spot = ground(inside).snap((leaf.x, leaf.y))[0] if slug != 'mantis' else random.choice(branch_curve(leaf.branch)[3:-1])
            spawn(slug, inside, spot, now)


def roam(garden, days, now):
    """Seeds, and the insects of the garden."""
    seeds = Item.objects.filter(type__slug__in=PARAMS['mill'], instance=garden).count()
    for _ in range(draw(missing('seeds', garden, seeds) * days)):
        if spot := clearing(garden, 25, now):
            Item.objects.create(type=ItemType.objects.get(slug=random.choice(list(PARAMS['mill']))), instance=garden, x=spot[0], y=spot[1],
                                rotation=random.uniform(0, math.tau))
    for slug, pace in (('grasshopper', 7), ('silverfish', 1)):
        for _ in range(draw(missing(slug, garden, Unit.objects.filter(type__slug=slug).count()) * days / pace)):
            if spot := clearing(garden, 40, now):
                spawn(slug, garden, spot, now)
    packs = groups(garden, now)
    for pack in packs:
        x, y = pack[0].position(now)
        if len(pack) < WILD['firebug']['group'][1] and random.random() < days and not watching(garden, (x, y), now):
            a = random.uniform(0, math.tau)
            spot = ground(garden).snap((x + math.cos(a) * WILD['firebug']['spread'], y + math.sin(a) * WILD['firebug']['spread']))[0]
            slugs = RULES['firebugs'] if any(bug.type.slug == 'firebug' for bug in pack) else {'firebug': 1}   # the young follow a grown one
            spawn(random.choices(list(slugs), slugs.values())[0], garden, spot, now)
    for _ in range(draw(missing('firebug_groups', garden, len(packs)) * days)):
        if spot := clearing(garden, 100, now):
            spawn('firebug', garden, spot, now)
    for mantis in Unit.objects.filter(leaves_at__lte=now, type__slug='mantis').exclude(action__in=('hunt', 'fight')):
        if not watching(mantis.instance, None, now):
            mantis.delete()
    Unit.objects.filter(leaves_at__lte=now, type__slug='ladybird_larva').exclude(action__in=('hunt', 'fight')).delete()   # starved


def groups(garden, now):
    """Firebugs that live together."""
    packs = []
    for bug in garden.units.filter(type__slug__in=RULES['firebugs']).order_by('pk'):
        pack = next((pack for pack in packs if math.dist(pack[0].position(now), bug.position(now)) < WILD['firebug']['near']), None)
        if pack:
            pack.append(bug)
        else:
            packs.append([bug])
    return packs


def dig_pits(garden, days):
    """An antlion leaves its pit for another place once in a while. One in excess just leaves."""
    now, pits = Clock.objects.get(pk=1).renewed_at, list(garden.antlions.all())
    left = target('antlions', garden.width, garden.height)
    moving = [pit for pit in pits if random.random() < days / RULES['antlion_days'] and not watching(garden, (pit.x, pit.y), now)]
    extra = len(pits) - left
    for pit in moving[:max(0, extra)]:
        pit.delete()
    for pit in moving[max(0, extra):] + [Antlion(instance=garden) for _ in range(draw(max(0, -extra) * days))]:
        radius = random.randint(*WILD['antlion']['radius'])
        if spot := clearing(garden, radius + 300, now):
            pit.x, pit.y, pit.radius, pit.seed = *spot, radius, random.randint(1, 10 ** 6)
            pit.save()
    if moving or extra < 0:
        geometry.exterior_network.cache_clear()


def dig_lairs(garden, days, now):
    """Spiders and woodlice dig their own, besides the ruins that they inherit."""
    free = Room.objects.filter(owner=None, type__slug='spider_lair').count()
    for _ in range(draw(missing('lairs', garden, free) * days)):
        if spot := clearing(garden, 50, now):
            open_lair(garden, spot, random.random() < RULES['spider_chance'], now)


def open_lair(garden, spot, spider, now):
    """A burrow that leads to a lair, away from any other hollow. Whether there was room for it."""
    floor, (x, y), size = building.floor(-1), spot, random.choice((Room.Size.SMALL, Room.Size.MEDIUM, Room.Size.BIG))
    side = random.choice((-180, 180))
    if not (1000 < x < floor.width - 1000 and 1000 < y < floor.height - 1300) or any(math.dist(spot, (room.x, room.y)) < RULES['lair_gap'] for room in floor.rooms.all()):
        return False
    hollows = []
    for slug, size, p in (('stairs_up', Room.Size.MEDIUM, spot), ('spider_lair', size, (x + side, y + 620))):
        kind = RoomType.objects.get(slug=slug)
        rx, ry = kind.radii(size)
        hollows.append(Room.objects.create(type=kind, size=size, instance=floor, x=p[0], y=p[1], rx=rx, ry=ry, seed=random.randint(1, 10 ** 6)))
    exit, lair = hollows
    Tunnel.objects.create(room_a=exit, room_b=lair, line=quadratic(spot, (x + side / 2 - 34, y + 310 + side / 20), (lair.x, lair.y)))
    for here, there, radius, label in ((garden, floor, 46, 'Enter the spider lair'), (floor, garden, 42, 'Go outside')):
        Portal.objects.create(instance=here, x=x, y=y, radius=radius, label=label, target=there, target_x=x, target_y=y)
    geometry.forget()
    geometry.exterior_network.cache_clear()
    move_in(lair, spider, now)
    return True


def creep_in(days, now):
    """Springtails come into the rooms of dark ants and amazons."""
    nests, tails = defaultdict(list), defaultdict(int)
    for room in Room.objects.filter(owner__thief=False, done=True, type__passage=False).select_related('type', 'instance', 'owner'):
        nests[room.owner_id].append(room)
    for tail in Unit.objects.filter(type__slug='springtail').select_related('room'):
        place = tail.room or next(filter(None, building.place_at(tail.instance, tail.position(now))), None)
        tails[place and place.owner_id] += 1
    for owner, rooms in nests.items():
        most = sum(RULES['springtails'][room.size] for room in rooms)
        for room in rooms:
            if tails[owner] < most and random.random() < days / RULES['springtail_days'] and not watching(room.instance, (room.x, room.y), now):
                spawn('springtail', room.instance, spot_in(room), now)
                tails[owner] += 1


def infect(days, now):
    """A worker catches the zombie fungus out of nowhere."""
    healthy = Unit.objects.filter(type__slug='worker', grows_at=None)
    for worker in healthy.order_by('?')[:draw(healthy.count() / RULES['worker_days_per_fungus'] * days)]:
        worker.grows_at = now + WILD['zombie_fungus']['incubation_hours'] * HOUR
        worker.save()


# ---------------------------------------------------------------- ruins

def decay(now):
    """What no ant has visited for a long time loses its use, falls in, then disappears."""
    for ant in Unit.objects.filter(type__category='ant', instance__kind='interior', carrier=None).select_related('type', 'instance', 'room'):
        place = ant.room or next(filter(None, building.place_at(ant.instance, ant.position(now), ant.slight)), None)
        if place:
            trodden[type(place)].add(place.pk)
    clock = Clock.objects.get(pk=1)
    if now - clock.ruined_at < HOUR:
        return
    Clock.objects.update(ruined_at=now)
    for model, pks in trodden.items():
        model.objects.filter(Q(pk__in=pks) | Q(visited_at=None, owner__isnull=False) & (Q(done=True) | Q(work__gt=0))).update(visited_at=now)   # a plan does not age
        pks.clear()
    inhabit(now)
    ages, floor = RULES['ruin_hours'], building.floor(-1)
    idle = lambda site: (now - site.visited_at) / HOUR if site.visited_at is not None else 0
    doorsteps, ways = set(), set()
    for exit in floor.rooms.filter(type__slug='stairs_up', done=True).exclude(size=Room.Size.TINY).select_related('type'):
        way = building.way_in(exit)
        if way:
            doorsteps.add(way[0].pk)
            ways |= {(type(site), site.pk) for site in way[1:]}
    for room in Room.objects.filter(owner__isnull=False, type__passage=False, visited_at__lte=now - ages['bare'] * HOUR).select_related('type', 'instance', 'owner'):
        alone = not room.owner.units.filter(type__category='ant').exists()
        if room.pk in doorsteps:
            if alone and idle(room) >= ages['fallen']:
                give_back(room, now)
            elif room.done and not alone and room.type.slug != 'spider_lair':
                strip(room)
        elif idle(room) >= ages['gone']:
            empty(room)
            building.remove(room, now)
        elif idle(room) >= ages['fallen'] and room.work != 0 | room.done:
            cave_in(room)
        elif room.done:
            strip(room)
    for tunnel in Tunnel.objects.filter(owner__isnull=False, visited_at__lte=now - ages['galleries'] * HOUR).select_related('room_a__type', 'room_b__type'):
        ends = [room for room in (tunnel.room_a, tunnel.room_b) if room.type.passage and idle(room) >= ages['galleries']]
        if ends and (Tunnel, tunnel.pk) not in ways:
            tunnel.filling = True   # its stairs go with it
            building.remove(tunnel, now)


def strip(room):
    """Bare walls: it takes ants to fit it out again, for the same use or another."""
    room.done, room.work, room.becomes, room.filling = False, room.rubble, None, False
    room.save()
    geometry.forget()


def cave_in(room):
    """It is full of earth again, and still to dig."""
    empty(room)
    gallery = building.joined(room).first()
    wall = gallery and gallery.course[0 if gallery.room_a_id == room.pk else -1]
    room.done, room.work, room.becomes, room.filling, room.mouth = False, 0, None, False, wall
    room.save()
    geometry.forget()


def empty(room):
    """What lies in a room is lost."""
    for model in (Unit, Item):
        model.objects.filter(room=room, carrier=None).delete()


def give_back(room, now):
    """The first room of a dead anthill is a spider lair, wild again, with its way out."""
    empty(room)
    room.type, room.done, room.work, room.becomes, room.filling, room.mouth = RoomType.objects.get(slug='spider_lair'), True, 0, None, False, None
    exits = []
    for exit in building.floor(-1).rooms.filter(type__slug='stairs_up', done=True).exclude(size=Room.Size.TINY):
        way = building.way_in(exit)
        if way and way[0] == room:
            exits.append(exit)
            for site in way[1:]:
                type(site).objects.filter(pk=site.pk).update(owner=None, visited_at=None)
    room.owner, room.visited_at = None, now   # until somebody moves in
    room.save()
    for exit in exits:
        Portal.objects.filter(instance__kind='exterior', x=exit.x, y=exit.y).update(label='Enter the spider lair')
    geometry.forget()


def inhabit(now):
    """A spider, or woodlice, move into the lairs that were given back."""
    for lair in Room.objects.filter(owner=None, type__slug='spider_lair', visited_at__lte=now - RULES['lair_hours'] * HOUR).select_related('instance', 'type'):
        if lair.units.filter(type__category='ant').exists():
            continue
        move_in(lair, random.random() < RULES['spider_chance'], now)
        Room.objects.filter(pk=lair.pk).update(visited_at=None)


def move_in(lair, spider, now):
    if spider:
        spawn('spider', lair.instance, spot_in(lair), now)
        return
    kinds = WOODLICE if lair.size == Room.Size.BIG else WOODLICE[:2]
    for i in range(random.randint(*PARAMS['new_world']['woodlice'])):
        spawn(kinds[i % len(kinds)], lair.instance, spot_in(lair), now)
