"""Game rules: the clock, orders and what happens on arrival.

A move is stored once as a dated path, every client replays it, and `advance` settles whatever came due:
when a client asks for the state, and about every second when nobody does.
"""
import logging
import math
import time

from django.db import transaction
from django.db.models import Q

from . import ai, building, collective, combat, economy, fog, geometry, players, population, traffic, wildlife
from .geometry import branch_at, ground, room_at, stalactites
from .memory import memory, one_at_a_time
from .models import QUEENS, Clock, Instance, Item, Laying, Leaf, Player, Quest, Room, Tunnel, Unit
from .moves import MUZZLE, aim, approach, cut, doors, free_spot, length, short_of, travel
from .params import PARAMS

MAX_HONEYDEW = PARAMS['honeydew']['drops_per_ant']
HANGERS = ('worker', 'honeypot')   # who hangs from a stalactite
PERCH = 45   # how close to its tip a worker has to be sent
GRIND = 'grind'   # order to a major, about a seed of the mill
HOLD = 3   # real seconds during which an ant stays selected after the last visit
Action = Unit.Action


class Refused(Exception):
    """The order breaks a game rule; the message is shown to the player."""


# ---------------------------------------------------------------- time

def game_time(real, clock=None):
    """Time of the game at a real time. It does not catch up with more than a while after the server was stopped."""
    clock = clock or Clock.objects.get_or_create(pk=1, defaults={'time': real, 'seen_at': real})[0]
    rules = PARAMS['clock']
    return clock.time + min(max(0, real - clock.seen_at), rules['rest_after_seconds']) * rules['speed']


def visit(player, real, selected=None):
    """Bring the world up to date for a player who looks at it, and save it from time to time. Returns the time of the game."""
    memory.check()
    try:
        with transaction.atomic():
            now = live(player, real, selected)
            if real - memory.saved_at > PARAMS['clock']['save_every_seconds']:
                memory.flush()
                memory.saved_at = real
            return now
    except BaseException:
        memory.drop()   # it is not what the database says any more
        raise


def go_on():
    """The world lives on its own, even when nobody watches it."""
    step = one_at_a_time(lambda _: visit(None, time.time()))
    while True:
        time.sleep(PARAMS['clock']['step_seconds'])
        try:
            step(None)
        except Exception:
            logging.exception('The world has stumbled.')   # it tries again at the next step


def live(player, real, selected):
    clock, _ = Clock.objects.get_or_create(pk=1, defaults={'time': real, 'seen_at': real})
    now = game_time(real, clock)
    if selected is not None:
        player.units.filter(pk=selected, type__category='ant', held_until__lt=now + (HOLD - 1) * PARAMS['clock']['speed']).update(
            held_until=now + HOLD * PARAMS['clock']['speed'])
    # Larger steps after an absence, so that the page does not wait.
    rules = PARAMS['clock']
    if 0 < now - clock.time < max(rules['least_step_seconds'], min(rules['step_seconds'], 3 * memory.effort)) * rules['speed']:
        return now   # somebody else has just looked. A large world waits for a whole step: less would cost as much
    # Equal steps: a short one to make up the difference would cost as much as the others.
    since, steps = clock.time, max(1, min(rules['max_steps_per_visit'], round((now - clock.time) / rules['step_seconds'])))
    for step in range(1, steps + 1 if now > since else 1):
        clock.time = now if step == steps else since + (now - since) * step / steps
        started = time.perf_counter()
        advance(clock.time)
        memory.effort = time.perf_counter() - started
    clock.seen_at = max(real, clock.seen_at)
    clock.save(update_fields=['time', 'seen_at'])   # the population keeps its own dates there
    return now


def due(now):
    thinks = Q(type__wanders=True) | Q(quest__isnull=False) | ~Q(action='') | Q(pending__isnull=False)
    resting = Q(held_until__gt=now, action='', pending__isnull=True)
    return Unit.objects.filter(
        Q(arrives_at__lte=now) | Q(thinks, ~resting, arrives_at=None, idle_until__lte=now, carrier=None, hangs=False)
    ).exclude(action__in=combat.FIGHTING)


BUSY = Q(quest__isnull=False) | ~Q(action='') | Q(pending__isnull=False)


def act(units, now):
    # Targets are left out: they are read when needed, since another arrival may have changed them.
    for unit in list(units.order_by('pk').select_related('instance', 'room', 'quest__instance', 'destination__target')):
        if unit.pk is None:
            continue   # it died meanwhile
        if unit.arrives_at is not None:
            arrive(unit, now)
        else:
            collective.wake(unit, now)


@transaction.atomic
def advance(now, strolls=True):
    wildlife.trap(now)   # first: the paths are still those of the last step
    for unit in Unit.objects.filter(Q(spurred=False, held_until__gt=now) | Q(spurred=True, held_until__lte=now), arrives_at__gt=now):
        unit.change_pace(now)
    for player in Player.objects.all():
        economy.settle(player, now)
    economy.age_aphids(now)
    wildlife.grow(now)
    act(due(now) if strolls else due(now).filter(BUSY), now)
    wildlife.possess(now)
    population.renew(now)
    players.keep(now)
    ai.play(now)
    building.settle(now)
    combat.advance(now)
    collective.meetings(now)
    traffic.regulate(now)
    for player in Player.objects.all():
        fog.explore(player, now)
    if geometry.grown:
        geometry.forget()


# ---------------------------------------------------------------- arrivals

def arrive(unit, now):
    portal, action = unit.destination, unit.action
    if unit.target_unit_id or unit.target_item_id:
        unit.refresh_from_db(fields=('target_unit', 'target_item'))   # gone if another ant was faster
    target = unit.target_unit or unit.target_item or unit.target_leaf
    unit.stop(unit.idle_until if action == Action.MEET else now if unit.quest else now + collective.pause())
    unit.room = room_at(unit.instance, (unit.x, unit.y))
    if unit.type.slug in QUEENS:
        building.found(unit)
    if not action and unit.type.slug in HANGERS and unit.room and unit.room.side_view:
        unit.hangs = any(math.dist((unit.x, unit.y), tip) < 1 for _, tip in stalactites(unit.room))
        if unit.hangs:
            unit.quest = None
    if action == Action.MEET:
        if target:
            collective.face(unit, target)
        unit.action, unit.target_unit = action, target
    elif action == Action.DROP:
        put_down(unit, now)
    elif action == Action.DIG:
        site = unit.quest and building.site_of(unit.quest)
        unit.action, unit.idle_until = action, now + (building.stint(site) if site else 0)
        building.look_at_heap(unit)
    elif action == Action.MASH:
        unit.action, unit.idle_until = action, now + PARAMS['fungus']['mash_seconds']
        if unit.room:
            unit.heading = math.atan2(unit.room.y - unit.y, unit.room.x - unit.x)
    elif action == Action.GATHER:
        economy.pick_up_new(unit, collective.SOURCES[unit.quest.kind][2] if unit.quest.kind in collective.SOURCES else 'soil')
    elif action == Action.LOOT:
        economy.pilfer(unit)
    elif action and target and available(unit, target):
        path = approach(unit, target, now)
        if path and length(path) > MUZZLE / 2 * unit.grain:   # it was moved meanwhile
            unit.follow(path, unit.speed, now, action=action, **aim(target))
            return
        if action == Action.FEED:
            collective.face(unit, target)
            unit.action, unit.target_unit = action, target
            unit.idle_until = now + PARAMS['trophallaxis']['seconds']
        elif action == Action.EAT:
            unit.action, unit.target_leaf = action, target
            unit.idle_until = now + PARAMS['wild']['caterpillar']['seconds_per_piece']
        else:
            take(unit, target, action, now)
    if portal:
        unit.instance = portal.target
        unit.x, unit.y = portal.target_x, portal.target_y
        unit.room = room_at(unit.instance, (unit.x, unit.y))
        unit.idle_until = now  # step away from the opening
        unit.flies = unit.flies and portal.target.kind != Instance.Kind.PLANT
        if unit.type.category == 'ant' and portal.target.kind == Instance.Kind.PLANT:
            wildlife.breathe(unit, now)
        cargo = unit.cargo
        if cargo:
            cargo.instance = portal.target
            cargo.save()
    unit.save()


def available(unit, target):
    if isinstance(target, Leaf):
        return target.pieces > 0
    return not target.carrier_id and target.instance_id == unit.instance_id


def take(unit, target, action, now):
    if action == Action.SIP:
        if target.ripeness(now) == 1 and unit.honeydew < MAX_HONEYDEW:
            unit.honeydew += 1
            target.drop, target.drop_at = 0, now
            target.save()
    elif unit.cargo:
        return
    elif action == Action.CUT:
        economy.cut_leaf(unit, target, now)
    elif action == Action.CARVE:
        economy.carve(unit, target)
    else:
        if isinstance(target, Unit) and target.path:
            target.x, target.y = target.position(now)
            target.path, target.arrives_at = [], None
        brood = isinstance(target, Unit) and target.type.category == 'brood'
        if brood and target.type.thief and not unit.type.thief:
            target.delete()   # of no use to anybody else
            return
        target.carrier, target.room = unit, None
        if brood and not target.type.thief:
            target.owner = unit.owner   # whoever touches it last
        target.save()
        if isinstance(target, Unit) and target.type.category == 'aphid':
            economy.settle_aphid(target, None, now)


def put_down(unit, now):
    cargo = unit.cargo
    if not cargo:
        return
    muzzle = MUZZLE * unit.grain
    ahead = unit.x + math.cos(unit.heading) * muzzle, unit.y + math.sin(unit.heading) * muzzle
    # At its feet when a heap is in the way.
    cargo.x, cargo.y = (ground(unit.instance, unit.slight).route((unit.x, unit.y), ahead) or [(unit.x, unit.y)])[-1]
    cargo.x, cargo.y = free_spot(cargo, unit.slight)
    cargo.room = room_at(unit.instance, (cargo.x, cargo.y))
    cargo.carrier = None
    eaten = collective.prey_of(unit, cargo) and cargo.room and cargo.room.done and cargo.room.type.slug == 'granary' and cargo.room.owner == unit.owner
    if eaten or cargo.type.slug == 'crumb':   # nobody finds a crumb left anywhere else
        if eaten:
            economy.store_protein(unit.owner, cargo.type.loot['protein'])
        cargo.delete()
        collective.delivered(unit, now)
        return
    if isinstance(cargo, Item):
        cargo.rotation = unit.heading
        cargo.save()
        if cargo.type.slug in economy.WASTE and unit.instance.kind == Instance.Kind.EXTERIOR:
            cargo.delete()
        elif cargo.room and cargo.room.done and (cargo.type.slug, cargo.room.type.slug) in collective.HEAPS:
            cargo.delete()   # lost in the heaps
        elif cargo.type.slug == 'soil' and unit.type.thief and cargo.room and cargo.room.owner_id == unit.owner_id:
            cargo.delete()   # they keep their own nest clean
        elif cargo.type.slug == 'soil' and unit.type.thief:   # the oldest clods crumble away
            clods = Item.objects.filter(type=cargo.type, instance__kind='interior', carrier=None).order_by('-pk')
            Item.objects.filter(pk__in=list(clods.values_list('pk', flat=True)[PARAMS['thief']['max_clods']:])).delete()
        elif cargo.room and cargo.room.done and (cargo.type.slug, cargo.room.type.slug) == ('insect_piece', 'granary'):
            economy.store_protein(unit.owner)
            cargo.delete()
        collective.delivered(unit, now)
        return
    cargo.heading = unit.heading
    cargo.save()
    if cargo.type.category == 'aphid':
        economy.settle_aphid(cargo, branch_at(unit.instance, (cargo.x, cargo.y)), now)
    elif unit.quest and unit.quest.kind == Quest.Kind.LOOT:
        collective.delivered(unit, now)


# ---------------------------------------------------------------- orders

@memory.undoable
def order(player, ant_id, now, x=None, y=None, portal_id=None, action='', **target):
    """Send a unit to a point, through a portal of its instance, or to act on something."""
    unit = (Unit.objects.select_related('type', 'instance', 'quest')
            .filter(pk=ant_id, owner=player, type__category='ant').first())
    if not unit:
        raise Refused('You do not control this unit.')
    memory.journal.add((Unit, unit.pk))
    if unit.sick and unit.grows_at <= now:
        raise Refused('The fungus leads this ant now.')

    if target:
        thing = find_target(player, unit, now, action, **target)
        path, portal, target = approach(unit, thing, now), None, aim(thing)
        if path:
            unit.quest = example(unit, action, thing) or unit.quest
        if path and action == GRIND:
            # Nothing to do on arrival: it is at work as long as it stays there.
            path = ground(unit.instance, unit.slight).route(unit.position(now), (thing.x, thing.y))
            path, action, target = cut(path, max(1, length(path) - collective.MILLING)), '', {}
    elif action == Action.DIG:
        if not unit.type.can_carry or unit.type.amazon or unit.instance.kind == Instance.Kind.PLANT:
            raise Refused('It cannot dig.')
        try:
            unit.quest = building.dig_quest(player, unit.instance, (x, y))
        except building.Impossible as refusal:
            raise Refused(str(refusal))
        soil = unit.cargo and unit.cargo.type.slug == 'soil'
        filling = (unit.quest.room or unit.quest.tunnel).filling
        place, spot = building.face(unit.quest)
        if soil or filling or place != unit.instance:
            # Earth first goes to the garden, or comes from there. An entrance is dug from there too.
            unit.pending, unit.strays, unit.stage = None, False, 0
            if not soil:
                economy.let_go(unit, now)
            if not (collective.carry_home(unit, unit.cargo, now) if soil else collective.fetch_earth(unit, now) if filling
                    else travel(unit, now, place, spot, Action.DIG)):
                raise Refused('There is no way to get there.')
            return unit
        path, portal = ground(unit.instance, unit.slight).route(unit.position(now), spot), None
        if path:
            economy.let_go(unit, now)   # its mandibles are needed
    else:
        if action == Action.DROP and not unit.cargo:
            raise Refused('This ant carries nothing.')
        if action == Action.DROP and unit.instance.kind == Instance.Kind.INTERIOR and unit.cargo.type.slug == 'soil':
            room, tunnel = building.place_at(unit.instance, ground(unit.instance, unit.slight).snap((x, y))[0], unit.slight)
            if not unit.type.thief or (room or tunnel).owner_id in (None, player.pk):
                raise Refused('Earth is only left outside, or in the nest of others by thief ants.')
        if action == Action.LOOT:
            plunder(player, unit, room_at(unit.instance, (x, y)))
        if (action == Action.DROP and unit.instance.kind == Instance.Kind.PLANT and unit.cargo.type.slug.endswith('aphid')
                and not branch_at(unit.instance, ground(unit.instance, unit.slight).snap((x, y))[0])):
            raise Refused('Aphids only feed on the side branches of a bush, or on the stem of a rosette.')
        room = room_at(unit.instance, (x, y)) if action == Action.DROP else None
        if room and room.done and (unit.cargo.type.slug, room.type.slug) == ('leaf_piece', 'fungus_garden'):
            # A leaf is not left on the fungus, but mashed into it.
            action = Action.MASH
            _, (x, y) = collective.beside_heap(unit, Quest.Kind.FUNGUS, math.atan2(y - room.y, x - room.x))
        path, portal = find_way(unit, now, x, y, portal_id)
        if path and action:
            path = short_of(path, unit)
    if not path:
        raise Refused('There is no way to get there.')
    # Only the example of the player outlives an order, not the neutral work.
    if unit.quest and unit.quest.neutral:
        unit.quest = None
    unit.pending, unit.strays, unit.stage = None, False, 0
    if action == Action.HUNT:
        combat.engage(unit, thing, now, action)
        unit.save()
        return unit
    unit.follow(path, unit.speed, now, portal, action, **target)
    traffic.regulate(now)
    return unit


def plunder(player, unit, room):
    """Send a thief ant to the granary of others, which is an example for her sisters."""
    if not unit.type.thief or not unit.type.can_carry or not economy.plunderable(room, player):
        raise Refused('There is nothing to steal here.')
    if unit.cargo:
        raise Refused('Its mandibles are already full.')
    if not collective.nest_room(unit, 'granary'):
        raise Refused('Your colony needs a granary first.')
    unit.quest = Quest.objects.get_or_create(kind='loot', instance=unit.instance, room=room)[0]


def find_way(unit, now, x, y, portal_id):
    """Path to a point, or through a portal."""
    portal, goal = None, (x, y)
    if portal_id is not None:
        portal = doors(unit.instance, unit.slight).filter(pk=portal_id).first()
        if not portal:
            raise Refused('This opening is not here.')
        goal = portal.x, portal.y
    elif unit.type.slug in HANGERS and not unit.cargo:
        tip = free_stalactite(unit, goal)
        # A worker has to be shown the stalactite.
        if tip and (unit.type.slug == 'honeypot' or math.dist(tip, goal) < PERCH):
            goal = tip
    path = ground(unit.instance, unit.slight).route(unit.position(now), goal)
    if path and portal:
        path.append((portal.x, portal.y))
    return path, portal


def find_target(player, unit, now, action, unit_id=None, item_id=None, leaf_id=None):
    """What the player points at, once checked that the ant can act on it."""
    lifts = unit.type.slug in QUEENS and action == Action.GRAB and unit_id is not None
    if not unit.type.can_carry and not lifts:
        raise Refused(f'A {unit.type.name.lower()} cannot do that.')
    if unit.cargo:
        raise Refused('Its mandibles are already full.')
    others = unit.instance.units.select_related('type').filter(Q(owner=None) | Q(owner=player) | Q(type__category='brood'), carrier=None)
    if action == Action.CUT:
        target = Leaf.objects.filter(pk=leaf_id, pieces__gt=0, branch__plant__instance=unit.instance).first()
    elif action == Action.FEED:
        target = others.filter(Q(type__slug__in=collective.HOSTS) | Q(hangs=True), pk=unit_id).first()
    elif action == GRIND:
        if unit.type.slug != 'major':
            raise Refused('Only majors grind seeds.')
        target = unit.instance.items.filter(
            pk=item_id, carrier=None, room__type__slug='mill', room__owner=player, type__slug__in=PARAMS['mill']).first()
    elif action == Action.HUNT:
        target = unit.instance.units.select_related('type').filter(pk=unit_id, carrier=None, flies=False).exclude(
            Q(owner=player, grows_at=None) | Q(type__category__in=('aphid', 'brood', 'fungus')) | Q(pk=unit.pk)).first()
    elif action == Action.CARVE:
        target = unit.instance.items.filter(pk=item_id, proteins__gt=0).first()
    elif item_id is not None:
        light = Q(proteins=0) | Q(type__slug__in=PARAMS['thief']['loot'] if unit.type.thief else ())
        target = unit.instance.items.filter(light, pk=item_id, carrier=None).exclude(type__slug='mash').first()
    else:
        target = others.filter(pk=unit_id, type__carriable=True).first()
    if not target:
        raise Refused('It cannot do that.')
    if not unit.type.can_carry and target.type.category not in ('aphid', 'brood'):
        raise Refused('A queen only carries brood and aphids.')
    if unit.type.amazon and action not in (Action.HUNT, Action.CARVE) and not (
            target.type.slug == 'insect_piece' if isinstance(target, Item) else isinstance(target, Unit) and target.type.category == 'brood'):
        raise Refused('Amazons only carry brood and pieces of insects.')
    if action in (Action.SIP, Action.GRAB) and isinstance(target, Unit) and target.type.category == 'aphid' and target.type.mealybug != unit.type.thief:
        raise Refused('Thief ants only raise root mealybugs.' if unit.type.thief else 'Only thief ants raise root mealybugs.')
    if unit.type.thief and (action == Action.CUT or action == Action.GRAB and isinstance(target, Item) and not target.type.loot and target.type.slug != 'soil'):
        raise Refused('Thief ants only carry brood, root mealybugs, earth and what they eat.')
    if action == Action.FEED and not unit.honeydew:
        raise Refused('Its abdomen holds no honeydew.')
    if action == Action.SIP:
        if unit.honeydew >= MAX_HONEYDEW:
            raise Refused('Its abdomen is full of honeydew.')
        if target.ripeness(now) < 1:
            raise Refused('This aphid has no honeydew yet.')
    return target


def example(unit, action, target):
    """The quest that an order of the player starts, if any."""
    if action == Action.SIP:
        return Quest.objects.get_or_create(kind='honeydew', instance=unit.instance, room=target.room if target.type.mealybug else None)[0]
    if action == GRIND:
        return Quest.objects.update_or_create(
            kind='mill', room__owner=unit.owner, defaults={'instance': unit.instance, 'room': target.room, 'x': target.x, 'y': target.y})[0]
    if action == Action.CARVE:
        return Quest.objects.get_or_create(kind='carcass', instance=unit.instance, x=target.x, y=target.y)[0]
    if action == Action.CUT:
        return Quest.objects.get_or_create(kind='leaves', instance=unit.instance, branch=target.branch)[0]
    if isinstance(target, Item) and target.type.slug in PARAMS['mill'] and unit.instance.kind == Instance.Kind.EXTERIOR:
        return Quest.objects.create(kind='seeds', instance=unit.instance, x=target.x, y=target.y)
    if isinstance(target, Item) and target.type.slug == 'soil':
        return Quest.objects.create(kind='clods', instance=unit.instance, x=target.x, y=target.y)
    if action == Action.GRAB and target.room and target.room.owner_id != unit.owner_id and isinstance(target, Unit) and target.type.category == 'brood' and collective.worth_stealing(unit, target):
        return Quest.objects.get_or_create(kind='loot', instance=unit.instance, room=target.room)[0]


def free_stalactite(unit, goal):
    """Closest free tip to the goal, when the goal lies in a side-view room."""
    for room in unit.instance.rooms.filter(type__side_view=True):
        if math.hypot((goal[0] - room.x) / room.rx, (goal[1] - room.y) / room.ry) > 1.1:
            continue
        others = unit.instance.units.filter(type__slug__in=HANGERS).exclude(pk=unit.pk)
        taken = [o.path[-1] if o.path else (o.x, o.y) for o in others]
        free = [tip for _, tip in stalactites(room) if all(math.dist(tip, t) > 5 for t in taken)]
        return min(free, key=lambda tip: math.dist(tip, goal), default=None)


@memory.undoable
def set_laying(player, queen_id, now, **changes):
    """Pace of a queen: `minutes` between two eggs, or None to stop. And the percentage of `majors`, from the royal chamber only."""
    queen = player.units.select_related('type', 'room__type').filter(pk=queen_id, type__slug__in=QUEENS).first()
    if not queen:
        raise Refused('Only your queen lays eggs.')
    if 'majors' in changes:
        if queen.type.amazon or queen.type.thief:
            raise Refused('They have no majors.')
        if not economy.in_royal_chamber(queen):
            raise Refused('Majors are only chosen in the royal chamber.')
        if economy.heirless(player):
            raise Refused('The colony lacks winged ants: the queen lays nothing else.')
    if changes.get('minutes'):
        changes['next_at'] = now + changes['minutes'] * 60
    Laying.objects.update_or_create(queen=queen, defaults=changes)


@memory.undoable
def set_shortcut(player, ant_id, key):
    """Digit that selects an ant. It belongs to one ant at a time."""
    if not player.units.filter(pk=ant_id, type__category='ant').exists():
        raise Refused('You do not control this unit.')
    player.units.filter(shortcut=key).update(shortcut=None)
    Unit.objects.filter(pk=ant_id).update(shortcut=key)


@transaction.atomic
def skip(player, real, seconds):
    """Development tool: live through some time at once. Ants at work act every second, as usual; so does everybody during a fight.

    Strolls, meetings and accounts wait for longer steps, which is what makes it fast.
    """
    start, steps = visit(player, real), PARAMS['clock']['skip_step_seconds']
    for second in range(1, seconds + 1):
        now = start + second
        if Unit.objects.filter(action__in=combat.FIGHTING).exists() or not second % steps['meetings']:
            advance(now, strolls=not second % steps['strolls'])
        else:
            wildlife.trap(now)
            act(due(now).filter(BUSY), now)
    Clock.objects.update(time=start + seconds)


@memory.undoable
def cancel(player, now, kind, pk):
    """Give up a building site."""
    site = (Tunnel if kind == 'tunnel' else Room).objects.filter(pk=pk, owner=player).first()
    if not site or not building.unfinished(site):
        raise Refused('Nobody works there.')
    building.cancel(site, now)
    return {}


@memory.undoable
def sketch(player, now, instance, tool, **where):
    """Draw a plan of the anthill, or have a part of it filled in. Says whether the new room still needs a gallery."""
    try:
        if instance.kind == Instance.Kind.EXTERIOR:
            if tool != 'stairs_down':
                raise Refused('Only stairs are dug from the garden.')
            building.sketch_room(player, building.floor(-1), 'stairs_up', **where, from_garden=True)
        elif tool == 'fill':
            building.fill(player, instance, **where, now=now)
        elif tool == 'tunnel':
            building.sketch_tunnel(player, instance, **where, now=now)
        else:
            return {'link': building.sketch_room(player, instance, tool, **where)}
    except building.Impossible as refusal:
        raise Refused(str(refusal))
