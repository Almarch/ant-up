"""Wild insects: how they grow, change shape and travel from plant to plant. Where they come from is in population.py. See spec/creatures.md."""
import math
import random

from . import economy
from ._engine import Discs
from .building import place_at
from .geometry import corridor, ground, project, room_at, rooms_of, spot_in, tunnels_of
from .models import Antlion, Instance, Leaf, Plant, Portal, Room, Unit, UnitType
from .moves import approach, cut, doors, length, travel
from .params import PARAMS

WILD, STAGES = PARAMS['wild'], PARAMS['stages']
FUNGUS = WILD['zombie_fungus']
HUNTERS = ('ladybird', 'ladybird_larva')   # of aphids
TOLERATED = ('springtail', 'silverfish', 'small_woodlouse', 'woodlouse', 'big_woodlouse')   # in an anthill
# What comes after a stage that only takes time.
NEXT = {'ladybird_egg': 'ladybird_larva', 'ladybird_pupa': 'ladybird', 'caterpillar_egg': 'caterpillar', 'caterpillar_pupa': 'butterfly'}


# ---------------------------------------------------------------- appearing

def spawn(slug, instance, spot, now):
    unit = Unit(instance=instance, x=spot[0], y=spot[1], room=room_at(instance, spot), heading=random.uniform(-math.pi, math.pi))
    become(unit, slug, now)


def open_plants():
    """Those that can be climbed: a rosette only once it flowers."""
    return Plant.objects.filter(instance__in=Portal.objects.filter(instance__kind=Instance.Kind.EXTERIOR).values('target')).select_related('instance')


def become(unit, slug, now):
    unit.type = UnitType.objects.get(slug=slug)
    unit.pending = None   # a pupa does not resume the walk of the larva
    unit.food, unit.stage, unit.wounds, unit.fed_until, unit.idle_until = 0, 0, 0, now, now
    unit.grows_at = now + STAGES[slug] * 60 if slug in STAGES else None
    unit.leaves_at = now + PARAMS['population']['days_to_stay'][slug] * 86400 if slug in PARAMS['population']['days_to_stay'] else None
    unit.save()


def grow(now):
    """Eggs hatch, and pupae turn into adults."""
    for young in Unit.objects.filter(type__slug__in=NEXT, grows_at__lte=now).select_related('type'):
        become(young, NEXT[young.type.slug], now)
    Unit.objects.filter(type__slug='zombie_worker', grows_at__lte=now).delete()


# ---------------------------------------------------------------- eating

def herd(instance):
    return instance.units.filter(type__category='aphid', carrier=None)


def feast(hunter, aphid, now):
    """It has devoured an aphid, and rests after a number of them. A larva that is full turns into a pupa."""
    rules = WILD['ladybird']
    hunter.stage = (hunter.stage + 1) % rules['feast']
    if not hunter.stage:
        hunter.fed_until = now + rules['rest_minutes'] * 60
    if hunter.type.slug == 'ladybird_larva':
        hunter.food += rules['worth'][aphid.type.slug]
        hunter.leaves_at = now + PARAMS['population']['days_to_stay']['ladybird_larva'] * 86400
        if hunter.grown > .999:
            become(hunter, 'ladybird_pupa', now)


def bite(caterpillar, now):
    """It has chewed a piece of leaf. After the last one, it turns into a chrysalis."""
    leaf = caterpillar.target_leaf
    if leaf and leaf.pieces:
        economy.nibble(leaf, now)
        caterpillar.food += 1
        if caterpillar.grown == 1:
            become(caterpillar, 'caterpillar_pupa', now)


# ---------------------------------------------------------------- what they do on their own

def live(unit, now):
    """Take the next step of its life. False when it only strolls."""
    act = {'ladybird': hunt, 'ladybird_larva': hunt, 'caterpillar': graze, 'butterfly': flutter, 'springtail': creep, 'silverfish': prowl, 'firebug': gather, 'young_firebug': gather, 'baby_firebug': gather}.get(unit.type.slug)
    return bool(act) and act(unit, now)


def hunt(unit, now):
    """Go to the closest aphid of the plant. When there is none, a ladybird flies away after a while, and one day for good."""
    if unit.fed_until > now:
        return False
    on_plant = unit.instance.kind == Instance.Kind.PLANT
    if unit.type.slug == 'ladybird' and unit.leaves_at is not None and unit.leaves_at <= now:
        unit.grows_at = now   # like an old butterfly
        return flutter(unit, now)
    aphids = herd(unit.instance) if on_plant else []
    if aphids:
        unit.grows_at = None
        path = approach(unit, min(aphids, key=lambda aphid: math.dist((aphid.x, aphid.y), (unit.x, unit.y))), now)
        if path:
            unit.follow(path, unit.speed, now)   # combat takes over once it sees it
        return bool(path)
    if unit.type.slug != 'ladybird':
        return False
    if on_plant and unit.grows_at is None:
        unit.grows_at = now + WILD['ladybird']['stay_minutes'] * 60
    if on_plant and unit.grows_at > now:
        return False
    unit.grows_at = None
    if on_plant:
        take_off(unit, now)
    else:
        nearest = sorted(plants_around(unit), key=lambda portal: math.dist((portal.x, portal.y), (unit.x, unit.y)))
        portal = random.choice([p for p in nearest if math.dist((p.x, p.y), (unit.x, unit.y)) > p.radius][:5])
        fly(unit, [(unit.x, unit.y), (portal.x, portal.y)], now, portal)
    return True


def graze(unit, now):
    """Eat the closest leaf. When none is left, walk to the next plant."""
    if unit.instance.kind == Instance.Kind.PLANT:
        leaf = min(Leaf.objects.filter(branch__plant__instance=unit.instance, pieces__gt=0), default=None,
                   key=lambda leaf: math.dist((leaf.x, leaf.y), (unit.x, unit.y)))
        if leaf:
            unit.follow(approach(unit, leaf, now), unit.speed, now, action=Unit.Action.EAT, target_leaf=leaf)
            return True
        portal = unit.instance.portals.first()
    else:
        green = set(Leaf.objects.filter(pieces__gt=0).values_list('branch__plant__instance', flat=True))
        portal = min((p for p in plants_around(unit) if p.target_id in green), default=None,
                     key=lambda p: math.dist((p.x, p.y), (unit.x, unit.y)))
    if portal:
        path = ground(unit.instance, unit.slight).route((unit.x, unit.y), (portal.x, portal.y))
        unit.follow([*path, (portal.x, portal.y)], unit.speed, now, portal)
    return bool(portal)


def flutter(unit, now):
    """Wander over the garden, then leave it for good."""
    if unit.instance.kind == Instance.Kind.PLANT:
        take_off(unit, now)
        return True
    width, height = unit.instance.width, unit.instance.height
    if not 0 <= unit.x <= width:
        unit.delete()
        return True
    if unit.grows_at <= now:
        goal = -300 if unit.x < width / 2 else width + 300, unit.y
    else:
        a, d = random.uniform(0, math.tau), random.uniform(300, 1200)
        goal = min(width - 100, max(100, unit.x + math.cos(a) * d)), min(height - 100, max(100, unit.y + math.sin(a) * d))
    fly(unit, [(unit.x, unit.y), goal], now)
    return True


def creep(unit, now):
    """A springtail visits the rooms of its floor, or wanders where it is."""
    here, paths = (unit.x, unit.y), ground(unit.instance, unit.slight)
    home = unit.instance.kind == Instance.Kind.INTERIOR and next(filter(None, place_at(unit.instance, here)), None)
    if home and home.owner_id and random.random() < WILD['springtail']['leave_chance']:
        room = random.choice([room for room in rooms_of(unit.instance_id) if room.owner_id == home.owner_id and room.done and not room.type.passage] or [None])
        path = room and paths.route(here, spot_in(room))
        if path and length(path) > 5:
            unit.follow(path, unit.speed * PARAMS['stroll']['speed_factor'], now, stays=True)
            return True
    tunnel = unit.instance.kind == Instance.Kind.INTERIOR and not unit.room and place_at(unit.instance, (unit.x, unit.y))[1]
    if not tunnel:
        return False
    near = [p for p in corridor(tunnel) if 5 < math.dist(p, (unit.x, unit.y)) < PARAMS['stroll']['reach']['insect']]
    path = near and ground(unit.instance, unit.slight).route((unit.x, unit.y), random.choice(near))
    if path:
        unit.follow(path, unit.speed * PARAMS['stroll']['speed_factor'], now, stays=True)
    return bool(path)


def gather(unit, now):
    """Firebugs wander in groups: the first one strolls, the others, young and baby included, stay around it."""
    rules, here = WILD['firebug'], (unit.x, unit.y)
    near = [bug for bug in unit.instance.units.filter(type__slug='firebug', pk__lt=unit.pk).order_by('pk')
            if math.dist(bug.position(now), here) < rules['near']]
    if not near:
        return False
    x, y = near[0].path[-1] if near[0].path else (near[0].x, near[0].y)
    a, d = random.uniform(0, math.tau), random.uniform(.3, 1) * rules['spread']
    paths = ground(unit.instance, unit.slight)
    path = paths.route(here, paths.snap((x + math.cos(a) * d, y + math.sin(a) * d))[0])
    if path and length(path) > 5:
        unit.follow(path, unit.speed * PARAMS['stroll']['speed_factor'], now, stays=True)
    return bool(unit.path)


def prowl(unit, now):
    """A silverfish runs all over the garden, enters the anthills it comes across, and visits their rooms."""
    rules, here = WILD['silverfish'], (unit.x, unit.y)
    if unit.instance.kind == Instance.Kind.INTERIOR:
        owner = getattr(unit.room or place_at(unit.instance, here, unit.slight)[1], 'owner', None)
        if owner and random.random() > rules['leave_chance']:
            room = Room.objects.filter(owner=owner, done=True, type__passage=False).exclude(size='tiny').select_related('type', 'instance').order_by('?').first()
            return bool(room) and travel(unit, now, room.instance, spot_in(room))
        return travel(unit, now, Instance.objects.get(kind=Instance.Kind.EXTERIOR), here)
    near = [door for door in doors(unit.instance, unit.slight).filter(target__kind=Instance.Kind.INTERIOR)
             if math.dist((door.x, door.y), here) < rules['scent']]
    for door in near:
        owner = room_at(door.target, (door.target_x, door.target_y)).owner
        guests = Unit.objects.filter(type__slug='silverfish', instance__kind=Instance.Kind.INTERIOR)
        if owner and random.random() < rules['enter_chance'] and guests.count() < rules['most']:
            unit.follow(ground(unit.instance, unit.slight).route(here, (door.x, door.y)), unit.speed, now, door)
            return True
    a, d = random.uniform(0, math.tau), random.uniform(*rules['leg'])
    path = ground(unit.instance, unit.slight).route(here, ground(unit.instance, unit.slight).snap((unit.x + math.cos(a) * d, unit.y + math.sin(a) * d))[0])
    if path:
        unit.follow(path, unit.speed, now)
    return bool(path)


def plants_around(unit):
    return unit.instance.portals.filter(target__kind=Instance.Kind.PLANT)


def take_off(unit, now):
    """Leave a plant by the air."""
    portal = unit.instance.portals.first()
    fly(unit, [(unit.x, unit.y), (unit.x + random.choice((-600, 600)), -200)], now, portal)


def fly(unit, path, now, portal=None):
    unit.flies = True   # until it lands on a plant
    unit.follow(path, PARAMS['units'][unit.type.slug]['flight'], now, portal)


# ---------------------------------------------------------------- zombie fungus

def breathe(ant, now):
    """It has just climbed a plant. One breath of spores may be enough."""
    if not ant.sick and ant.instance.units.filter(type__slug='zombie_worker').exists() and random.random() < FUNGUS['chance']:
        ant.grows_at = now + FUNGUS['incubation_hours'] * 3600


def possess(now):
    """The fungus leads the ants it has finished growing in to the top of the closest plant without a husk, where it blooms."""
    for ant in (Unit.objects.filter(type__category='ant', grows_at__lte=now, arrives_at=None, pending__isnull=True)
                .exclude(action__in=(Unit.Action.HUNT, Unit.Action.FIGHT)).select_related('type', 'instance')):
        economy.mourn(ant, 'the zombie fungus, Cordyceps')   # a winged ant no longer counts once it has left its chamber
        economy.let_go(ant, now)
        ant.quest, ant.action, ant.target_unit, ant.hangs = None, '', None, False
        here = ant.instance.plant if ant.instance.kind == Instance.Kind.PLANT else ant
        taken = Plant.objects.filter(instance__units__type__slug='zombie_worker')
        plant = min(open_plants().exclude(pk__in=taken) or open_plants(), key=lambda plant: math.dist((plant.x, plant.y), (here.x, here.y)))
        if plant == here and math.dist((ant.x, ant.y), plant.summit) < 1:
            bloom(plant, now + FUNGUS['bloom_hours'] * 3600)
            economy.die(ant, now)
        elif not travel(ant, now, plant.instance, plant.summit):
            ant.save()


def bloom(plant, until):
    x, y = plant.summit
    Unit.objects.create(type=UnitType.objects.get(slug='zombie_worker'), instance=plant.instance, x=x, y=y, heading=-math.pi / 2, grows_at=until)


# ---------------------------------------------------------------- antlions

def trap(now):
    """Whatever ant has walked into the pit of an antlion is devoured, with what it carries. A queen gets out of it."""
    pits = list(Antlion.objects.all())
    holes = Discs([((pit.x, pit.y), pit.radius) for pit in pits])
    for ant in Unit.objects.filter(type__category='ant', instance__kind='exterior', arrives_at__isnull=False).exclude(type__slug__endswith='queen'):
        walked = holes.beside(ant.path) and [*cut(ant.path, max(0, now - ant.departed_at) * ant.path_speed)]
        if walked and any(math.dist((pit.x, pit.y), project((pit.x, pit.y), a, b)) < pit.radius for pit in pits for a, b in zip(walked, walked[1:])):
            if ant.cargo:
                ant.cargo.delete()
            ant.delete()
