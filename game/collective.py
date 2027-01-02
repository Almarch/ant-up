"""What units do on their own. See the three golden rules in spec/README.md:
only the player explores, ants follow the example, and chance has its say.
"""
import math
import random

from . import building, economy, wildlife
from .geometry import ground, room_at, room_props, rooms_of, spot_in
from .memory import memory
from .models import QUEENS, WINGED, Instance, Item, Leaf, Portal, Quest, Room, Unit
from .moves import cut, length, openings, travel, way_to
from .params import PARAMS

Kind = Quest.Kind
Action = Unit.Action
STORES = ('worker', 'honeypot', 'queen')   # who takes the honeydew of an ant: a worker only when it hangs, to become a honeypot
CHAIN = ('queen', 'larva', 'honeypot')   # who a chain of trophallaxis goes through
HOSTS = ('honeypot', *QUEENS)   # who can always be given honeydew
AMAZON_WORK = (Kind.CARCASS, Kind.CHAIN, Kind.LOOT)   # they only hunt, raid, and feed each other
THIEF_WORK = (Kind.HONEYDEW, Kind.CARCASS, Kind.CHAIN, Kind.DIG, Kind.LOOT, Kind.CLODS)
MILLING = 48   # distance between a major and the seed in its mandibles
HOMES = {'insect_piece': 'granary', 'bread': 'granary', 'fungus': 'granary',
         **{slug: 'mill' for slug in PARAMS['mill']}}
# Where bits are lost in a heap once put down.
HEAPS = {('bread', 'mill'), ('bread', 'granary'), ('fungus', 'granary'), ('fungus', 'fungus_garden')}
# Room, heap and bit that a neutral work picks from.
SOURCES = {Kind.BREAD: ('mill', 'bread', 'bread'), Kind.FUNGUS: ('fungus_garden', 'fungus', 'fungus'),
           Kind.TEND: ('fungus_garden', 'fungus', 'fungus'), Kind.HUSKS: ('mill', 'seeds', 'husk')}
# Bits lying about in its rooms, that these works begin with.
LOST = {Kind.BREAD: {'type__slug': 'bread', 'room__type__slug': 'mill'}, Kind.HUSKS: {'type__slug': 'husk'}}


def pause():
    return random.uniform(*PARAMS['stroll']['pause_seconds'])


def held(unit, now):
    """Whether the player has it selected: it then only obeys."""
    return unit.held_until > now


def wake(unit, now):
    """Decide what an idle unit does next."""
    if unit.action == Action.DIG:
        if building.finish_stint(unit, now):
            delivered(unit, now)
        unit.action = ''
    elif unit.action == Action.MASH:
        economy.mash(unit)
        delivered(unit, now)
        unit.action = ''
    elif unit.action == Action.EAT:
        wildlife.bite(unit, now)
        unit.action, unit.target_leaf = '', None
        if not unit.type.wanders:   # a chrysalis by now
            unit.save()
            return
    elif unit.action:
        end_trophallaxis(unit, now)
    if unit.pending:
        resume(unit, now)
    elif held(unit, now):
        unit.save()
    elif not work(unit, now) and not wildlife.live(unit, now):
        worked, unit.quest, unit.strays = unit.quest, None, False
        if worked and in_the_way(unit):
            unit.follow(ground(unit.instance, unit.slight).route((unit.x, unit.y), spot_in(nearest_room(unit))), unit.speed, now)
        else:
            stroll(unit, now)


def stroll(unit, now):
    here = ground(unit.instance, unit.slight)
    if unit.type.category == 'spider' and not unit.room:   # a fight drew it out of its lair
        unit.follow(here.route((unit.x, unit.y), spot_in(nest_room(unit, 'spider_lair'))), unit.speed, now)
        return
    if unit.type.slug in WINGED and not (unit.room and unit.room.type.slug == 'princely_chamber'):
        court = nest_room(unit, 'princely_chamber')
        if court and travel(unit, now, court.instance, spot_in(court)):
            return
    if unit.type.slug in QUEENS and not unit.room:   # a fight or an order left her in a gallery
        rooms = [room for room in own_rooms(unit) if room.instance_id == unit.instance_id and not room.type.passage and not room.side_view]
        home = min(rooms, key=lambda room: (room.type.slug != 'royal_chamber', math.dist((room.x, room.y), (unit.x, unit.y))), default=None)
        if home and travel(unit, now, home.instance, spot_in(home)):
            return
    goal = here.stroll((unit.x, unit.y), PARAMS['stroll']['reach'][unit.type.category] * unit.grain)
    path = goal and here.route((unit.x, unit.y), goal)
    if path and math.dist(path[0], path[-1]) > 5:
        unit.follow(path, unit.speed * PARAMS['stroll']['speed_factor'], now, stays=True)
    else:
        unit.idle_until = now + pause()
        unit.save()


def in_the_way(unit):
    """A major that works does not end up as the cork of a gallery. Only the player posts one there."""
    return unit.type.slug == 'major' and unit.instance.kind == Instance.Kind.INTERIOR and not unit.room


def nearest_room(unit):
    return min(rooms_of(unit.instance_id), key=lambda room: math.dist((room.x, room.y), (unit.x, unit.y)))


def strolling(unit):
    return unit.arrives_at is not None and unit.path_speed < unit.speed


# ---------------------------------------------------------------- quests

def nest_room(unit, slug):
    """Closest room of a kind in the nest of the unit, on its floor if possible, or None."""
    rooms = [room for room in own_rooms(unit) if room.type.slug == slug]
    return min(rooms, key=lambda room: (abs(room.instance.level - unit.instance.level), math.dist((room.x, room.y), (unit.x, unit.y))), default=None)


def own_rooms(unit):
    return [room for nest in building.floors() for room in rooms_of(nest.pk)
            if room.done and room.owner_id == unit.owner_id]


def work(unit, now):
    """Take the next step of its quest. False when there is nothing left to do."""
    if unit.type.category != 'ant':
        return False
    quest, cargo = unit.quest, unit.cargo
    if cargo:
        return carry_home(unit, cargo, now)
    if not quest or unit.type.slug in QUEENS:   # a queen does what she is told once, and never makes a job of it
        return False
    if quest.kind == Kind.HONEYDEW:
        return collect_honeydew(unit, quest, now)
    if unit.honeydew:
        return empty_abdomen(unit, now)
    if quest.kind in (Kind.SEEDS, Kind.CLODS):
        reach = PARAMS['quests']['seed_radius']
        seeds = [s for s in quest.instance.items.filter(type__slug__in=PARAMS['mill'] if quest.kind == Kind.SEEDS else ['soil'], carrier=None).exclude(
            pk__in=claimed('target_item')) if math.dist((s.x, s.y), (quest.x, quest.y)) < reach]
        seed = nearest(unit, seeds, now)
        return bool(seed) and travel(unit, now, quest.instance, (seed.x, seed.y), Action.GRAB, seed)
    if quest.kind == Kind.LEAVES:
        # A leaf already gnawed comes first.
        leaves = list(quest.branch.leaves.filter(pieces__gt=0))
        fewest = min((leaf.pieces for leaf in leaves), default=0)
        leaf = nearest(unit, [leaf for leaf in leaves if leaf.pieces == fewest], now)
        return bool(leaf) and travel(unit, now, quest.instance, leaf.end, Action.CUT, leaf)
    if quest.kind == Kind.MILL:
        return grind(unit, now)
    if quest.kind == Kind.DIG:
        site = building.site_of(quest)
        if site and site.filling:
            return fetch_earth(unit, now)
        return bool(site) and travel(unit, now, *building.face(quest), Action.DIG)
    if quest.kind == Kind.CARCASS:
        carcass = quest.instance.items.filter(proteins__gt=0, x=quest.x, y=quest.y, carrier=None).first()
        whole = carcass and unit.type.thief and carcass.type.loot   # light enough to be carried
        return bool(carcass) and travel(unit, now, quest.instance, (quest.x, quest.y), Action.GRAB if whole else Action.CARVE, carcass)
    if quest.kind == Kind.LOOT:
        return plunder(unit, quest.room, now)
    if quest.kind == Kind.CHAIN:
        return visit(unit, CHAIN[unit.stage], now) or skip_visit(unit, now)
    if quest.kind == Kind.SOIL:
        clods = Item.objects.filter(type__slug='soil', room__owner=unit.owner)
        if clods.count() >= PARAMS['quests']['max_soil_clods']:
            clod = clods.filter(carrier=None).exclude(pk__in=claimed('target_item')).order_by('?').first()
            return bool(clod) and travel(unit, now, clod.instance, (clod.x, clod.y), Action.GRAB, clod)
        room = any_room(unit)
        return travel(unit, now, room.instance, spot_in(room), Action.GATHER)
    if quest.kind in LOST:
        bit = nearest(unit, Item.objects.filter(**LOST[quest.kind], room__owner=unit.owner, carrier=None).exclude(pk__in=claimed('target_item')), now)
        if bit:
            return travel(unit, now, bit.instance, (bit.x, bit.y), Action.GRAB, bit)
    heap = beside_heap(unit, quest.kind, random.uniform(0, math.tau))
    return bool(heap) and travel(unit, now, *heap, Action.GATHER)


def worth_stealing(unit, brood):
    """Thief ants eat all but their own, and theirs is of no use to anybody else."""
    return not brood.type.thief or unit.type.thief and brood.owner_id != unit.owner_id


def plunder(unit, room, now):
    """Go back to a room of others for some more: crumbs in a granary for thief ants, brood anywhere else."""
    if not room or room.owner_id == unit.owner_id:   # taken over meanwhile
        return False
    if unit.type.thief and economy.plunderable(room, unit.owner):
        return travel(unit, now, room.instance, spot_in(room), Action.LOOT)
    brood = nearest(unit, [young for young in room.units.filter(type__category='brood', carrier=None).exclude(pk__in=claimed('target_unit'))
                           if worth_stealing(unit, young)], now)
    return bool(brood) and travel(unit, now, room.instance, (brood.x, brood.y), Action.GRAB, brood)


def beside_heap(unit, kind, angle):
    slug, prop, _ = SOURCES[kind]
    room = nest_room(unit, slug)
    if not room:
        return None
    x, y = next((x, y) for name, x, y, _, _ in room_props(room) if name == prop)
    return room.instance, ground(room.instance).snap((x + math.cos(angle) * 90, y + math.sin(angle) * 60))[0]


def beside_seed(seed):
    """Any side of a seed that is not blocked by a heap."""
    angles = [random.uniform(0, math.tau) for _ in range(12)]
    spots = [ground(seed.instance).snap((seed.x + math.cos(a) * MILLING, seed.y + math.sin(a) * MILLING))[0] for a in angles]
    return min(spots, key=lambda spot: abs(math.dist(spot, (seed.x, seed.y)) - MILLING))


def grind(unit, now):
    if unit.stage:   # a seed is done
        unit.stage = 0
        delivered(unit, now)
        if unit.strays:
            return False
        if unit.quest.kind != Kind.MILL:
            return work(unit, now)
    seed = economy.milled_seed(unit.owner)
    mill = nest_room(unit, 'mill')
    if not mill:
        return False
    if unit.room != mill or seed and math.dist((unit.x, unit.y), (seed.x, seed.y)) > MILLING * 1.5:
        return travel(unit, now, mill.instance, beside_seed(seed) if seed else spot_in(mill))
    if seed:
        unit.heading = math.atan2(seed.y - unit.y, seed.x - unit.x)
        unit.idle_until = now + pause()
        unit.save()
    else:
        stroll(unit, now)   # waiting for the next seed
    return True


def claimed(field):
    """Things that an ant is already walking to."""
    return Unit.objects.filter(**{f'{field}__isnull': False}).values(field)


def nearest(unit, things, now):
    here = unit.position(now)
    return min(things, key=lambda thing: (abs(getattr(thing, 'instance', unit.instance).level - unit.instance.level), math.dist(here, (thing.x, thing.y))),
               default=None)


def any_room(unit):
    return random.choice([room for room in own_rooms(unit) if not room.type.passage and not room.side_view])


def prey_of(unit, cargo):
    """Whether it is something to eat for a thief ant: anything but her own brood."""
    return unit.type.thief and bool(cargo.type.loot) and not (cargo.type.slug.startswith('thief_') and cargo.owner_id == unit.owner_id)


def carry_home(unit, cargo, now):
    if prey_of(unit, cargo):
        granary = nest_room(unit, 'granary')
        return bool(granary) and travel(unit, now, granary.instance, spot_in(granary), Action.DROP)
    if isinstance(cargo, Unit) and cargo.type.category == 'brood' and not unit.type.thief and unit.type.slug not in QUEENS and not unit.owner.ai:   # an AI sorts its brood itself
        queen = nearest(unit, Unit.objects.filter(type__slug__in=QUEENS, owner=unit.owner, carrier=None), now)
        if not queen:
            return False
        (x, y), a, d = queen.position(now), random.uniform(0, math.tau), queen.reach + unit.reach
        return travel(unit, now, queen.instance, ground(queen.instance).snap((x + math.cos(a) * d, y + math.sin(a) * d))[0], Action.DROP)
    if not isinstance(cargo, Item):
        return False   # aphids go where the player says
    if unit.quest and unit.quest.kind == Kind.TEND and cargo.type.slug == 'fungus':
        # Set back on the fungus, further round.
        garden = nest_room(unit, 'fungus_garden')
        if not garden:
            return False
        angle = math.atan2(unit.y - garden.y, unit.x - garden.x) + random.uniform(1, math.tau - 1)
        return travel(unit, now, *beside_heap(unit, Kind.TEND, angle), Action.DROP)
    if unit.quest and unit.quest.kind == Kind.DIG and cargo.type.slug == 'soil':
        site = building.site_of(unit.quest)
        if site and site.filling:
            return travel(unit, now, *building.face(unit.quest), Action.DIG)
        if site and unit.room == site and site.hollow:   # fitting a room out only moves the earth about
            return travel(unit, now, site.instance, spot_in(site), Action.DROP)
    if unit.quest and unit.quest.kind == Kind.MILL and cargo.type.slug == 'bread':
        heap = beside_heap(unit, Kind.BREAD, random.uniform(0, math.tau))
        return bool(heap) and travel(unit, now, *heap, Action.DROP)
    if cargo.type.slug == 'leaf_piece':
        heap = beside_heap(unit, Kind.FUNGUS, random.uniform(0, math.tau))
        return bool(heap) and travel(unit, now, *heap, Action.MASH)
    if cargo.type.slug == 'husk' or cargo.type.slug == 'soil' and not (unit.quest and unit.quest.kind == Kind.SOIL):
        # Nowhere else.
        heap = outside(unit, now)
        return bool(heap) and travel(unit, now, *heap, Action.DROP)
    room = any_room(unit) if cargo.type.slug == 'soil' else nest_room(unit, HOMES[cargo.type.slug])
    return bool(room) and travel(unit, now, room.instance, spot_in(room), Action.DROP)


def outside(unit, now):
    """A spot of the garden around the closest exit, where waste is left and earth taken."""
    garden = building.floor(0)
    if unit.instance == garden:
        site = unit.quest and unit.quest.room
        burrow = site if site and site.entrance else min((door for door in openings(garden, unit.slight) if door.target.kind == Instance.Kind.INTERIOR), default=unit, key=lambda p: math.dist((p.x, p.y), (unit.x, unit.y)))
    else:
        crossed = way_to(unit, garden, None, now)
        if not crossed:
            return None
        burrow = crossed[-1]
    a, d = random.uniform(0, math.tau), random.uniform(90, 190) * unit.grain
    return garden, ground(garden).snap((burrow.x + math.cos(a) * d, burrow.y + math.sin(a) * d * .85))[0]


def fetch_earth(unit, now):
    """Dig a clod outside and bring it back."""
    heap = outside(unit, now)
    return bool(heap) and travel(unit, now, *heap, Action.GATHER)


def collect_honeydew(unit, quest, now):
    on_plant = unit.instance_id == quest.instance_id
    if unit.honeydew and (not on_plant or unit.honeydew >= PARAMS['honeydew']['drops_per_ant']):
        return empty_abdomen(unit, now)
    place = quest.room or getattr(quest.instance, 'plant', None)
    aphids = list((quest.room or quest.instance).units.filter(type__category='aphid', carrier=None, drop_rate__gt=0)) if place else []
    if not aphids and not unit.honeydew:
        return False
    if not on_plant:
        return travel(unit, now, quest.instance, spot_in(place) if quest.room else (place.stem_x, place.stem_foot))
    taken = set(claimed('target_unit').values_list('target_unit', flat=True))
    aphid = nearest(unit, [a for a in aphids if a.ripeness(now) == 1 and a.pk not in taken], now)
    if aphid:
        return travel(unit, now, quest.instance, (aphid.x, aphid.y), Action.SIP, aphid)
    if unit.honeydew:
        return empty_abdomen(unit, now)
    stroll(unit, now)   # waiting for the next drop
    return True


def empty_abdomen(unit, now):
    return any(visit(unit, slug, now) for slug in STORES)


def visit(unit, slug, now):
    """Walk to the closest unit of a type for a trophallaxis."""
    if slug in ('worker', 'honeypot'):
        hosts = economy.hanging(unit.owner, slug)
    else:
        hosts = Unit.objects.filter(carrier=None, instance__kind='interior').select_related('instance')
        # Any larva that lies at home, whatever its faction. But thief ants only raise their own, and nobody else does.
        hosts = (hosts.filter(type__category='brood', type__slug__endswith='larva', room__owner=unit.owner) if slug == 'larva' else
                 hosts.filter(type__slug__in=QUEENS, owner=unit.owner))
    if slug == 'larva':
        hosts = hosts.filter(type__slug__startswith='thief_', owner=unit.owner) if unit.type.thief else hosts.exclude(type__slug__startswith='thief_')
    # A chain weaves through the brood; a full ant takes the shortest way.
    host = random.choice(hosts) if slug == 'larva' and hosts else nearest(unit, hosts, now)
    return bool(host) and travel(unit, now, host.instance, host.position(now), Action.FEED, host)


def skip_visit(unit, now):
    """Nobody to visit at this stage of the chain."""
    unit.stage = (unit.stage + 1) % len(CHAIN)
    if not unit.stage:
        delivered(unit, now)
    unit.idle_until = now + pause()
    unit.save()
    return True


def delivered(unit, now):
    """A round is over: roll the dice."""
    rules = PARAMS['quests']
    if not unit.quest or held(unit, now):
        return
    if unit.quest.neutral:
        if random.random() < rules['neutral_stop_chance']:
            unit.quest = None
    elif random.random() < rules['stop_chance']:
        if random.random() < rules['idle_share_of_stops']:
            unit.strays = True
        else:
            weights = {kind: weight for kind, weight in rules['neutral_weights'].items() if able(unit, kind)}
            kind, = random.choices(list(weights), weights.values())
            unit.quest, _ = Quest.objects.get_or_create(kind=kind, instance=None)


# ---------------------------------------------------------------- trophallaxis

def park(unit):
    """What it was told to do, to be resumed after a meeting."""
    if unit.arrives_at is None or strolling(unit):
        return None
    return {'goal': unit.path[-1], 'portal': unit.destination_id, 'action': unit.action, 'unit': unit.target_unit_id,
            'item': unit.target_item_id, 'leaf': unit.target_leaf_id}


def resume(unit, now):
    order, unit.pending = unit.pending, None
    path = ground(unit.instance, unit.slight).route((unit.x, unit.y), order['goal'])
    if not path:   # the way was filled in meanwhile
        unit.save()
        return
    if order['portal']:
        path.append(tuple(order['goal']))
    portal, *targets = (order[name] and memory.find(model, order[name]) for name, model in (('portal', Portal), ('unit', Unit), ('item', Item), ('leaf', Leaf)))
    unit.follow(path, unit.speed, now, portal, order['action'], *targets)


def meetings(now):
    """Stop the ants of a colony that come across each other."""
    rules = PARAMS['trophallaxis']
    loaded = {*Unit.objects.filter(carrier__isnull=False).values_list('carrier', flat=True),
              *Item.objects.filter(carrier__isnull=False).values_list('carrier', flat=True)}
    ants = (Unit.objects.filter(type__category='ant', sociable_at__lte=now, hangs=False).exclude(type__slug='honeypot')
            .exclude(grows_at__lte=now).exclude(action__in=(Action.MEET, Action.HUNT, Action.FIGHT)).exclude(action__in=(Action.FEED, Action.DIG), arrives_at=None)
            .select_related('instance').order_by('pk'))
    groups = {}
    for ant in ants:
        if ant.pk not in loaded:
            groups.setdefault((ant.instance_id, ant.owner_id), []).append((ant, ant.position(now)))
    cell = max(rules['detour'], rules['detour_when_selected'])
    for group in groups.values():
        busy, cells, moving = set(), {}, {}
        for i, (ant, p) in enumerate(group):
            cells.setdefault((p[0] // cell, p[1] // cell), []).append(i)
            if ant.arrives_at is not None:
                moving.setdefault((p[0] // cell, p[1] // cell), []).append(i)
        for i, (a, p) in enumerate(group):
            if a.pk in busy:
                continue
            column, row = p[0] // cell, p[1] // cell
            others = moving if a.arrives_at is None else cells   # two that stand still do not meet
            around = [j for dx in (-1, 0, 1) for dy in (-1, 0, 1) for j in others.get((column + dx, row + dy), ()) if j > i and math.dist(p, group[j][1]) <= cell]
            for b, q in (group[j] for j in sorted(around)):
                near = rules['detour_when_selected' if held(a, now) or held(b, now) else 'detour']
                if (math.dist(p, q) > near or b.pk in busy
                        or a.arrives_at is None and b.arrives_at is None
                        or now - a.met.get(str(b.pk), -math.inf) < rules['same_pair_rest_seconds']):
                    continue
                path = ground(a.instance, a.slight).route(p, q)
                if path and length(path) <= near * 1.2:
                    meet(a, b, path, now)
                    busy |= {a.pk, b.pk}
                    break


def meet(a, b, path, now):
    """Bring two ants face to face, the path going from the first to the second."""
    gap = length(path) - a.type.reach - b.type.reach
    ways = cut(path, max(0, gap / 2)), cut(path[::-1], max(0, gap / 2))
    if gap < 0:
        # Too close already: the one the player does not hold steps back.
        still, other = (b, a) if held(b, now) else (a, b)
        x, y = still.position(now)
        ox, oy = other.position(now)
        turn = math.atan2(oy - y, ox - x) if math.dist((x, y), (ox, oy)) > 1 else still.heading
        far = still.type.reach + other.type.reach
        back = ground(a.instance, a.slight).snap((x + math.cos(turn) * far, y + math.sin(turn) * far))[0]
        step = [(ox, oy), back]
        ways = ([(x, y)], step) if other is b else (step, [(x, y)])
    arrivals = [now + length(way) / ant.speed for ant, way in zip((a, b), ways)]
    rules = PARAMS['trophallaxis']
    end = max(arrivals) + rules['seconds']
    ends = ways[0][-1], ways[1][-1]
    for ant, other, way, face in ((a, b, ways[0], ends[1]), (b, a, ways[1], ends[0])):
        ant.pending = park(ant)
        ant.met = {pk: t for pk, t in ant.met.items() if now - t < rules['same_pair_rest_seconds']} | {str(other.pk): now}
        ant.sociable_at = end + rules['rest_seconds']
        ant.idle_until = end
        if length(way) > 1:
            ant.follow(way, ant.speed, now, action=Action.MEET, target_unit=other, stays=True)
        else:
            ant.x, ant.y = way[-1]
            ant.path, ant.arrives_at, ant.destination = [], None, None
            ant.heading = math.atan2(face[1] - ant.y, face[0] - ant.x)
            ant.action, ant.target_unit, ant.target_item, ant.target_leaf = Action.MEET, other, None, None
            ant.save()


def face(unit, other):
    """Turn to the place where the other one is, or is about to stop."""
    x, y = other.path[-1] if other.path else (other.x, other.y)
    if (x, y) != (unit.x, unit.y):
        unit.heading = math.atan2(y - unit.y, x - unit.x)


def end_trophallaxis(unit, now):
    action, partner = unit.action, unit.target_unit
    unit.action, unit.target_unit = '', None
    if not partner:
        return
    if action == Action.MEET:
        if partner.quest and may_join(unit, partner.quest, now) and random.random() < PARAMS['quests']['recruit_chance']:
            unit.quest = partner.quest
        return
    if partner.type.category == 'brood' and not partner.carrier_id:   # whoever feeds it adopts it
        partner.owner = unit.owner
        partner.save(update_fields=['owner'])
    collected = unit.honeydew
    if collected and (partner.hangs or partner.type.slug in HOSTS):
        if partner.type.slug == 'worker':
            economy.become_honeypot(partner)
        economy.deposit(unit, unit.owner)
    if not unit.quest:
        return
    if unit.quest.kind == Kind.HONEYDEW and collected:
        delivered(unit, now)
    elif unit.quest.kind == Kind.CHAIN:
        unit.stage = (unit.stage + 1) % len(CHAIN)
        if not unit.stage:
            delivered(unit, now)


def idle(unit, now):
    """Whether it is free to follow an example. A queen never does."""
    return (unit.type.can_carry and unit.type.slug not in QUEENS and not unit.quest and not unit.pending and not unit.hangs
            and not held(unit, now))


def able(unit, kind):
    """Whether its caste does this kind of work."""
    if unit.type.amazon or unit.type.thief:
        return kind in (AMAZON_WORK if unit.type.amazon else THIEF_WORK)
    return kind != Kind.MILL or unit.type.slug == 'major'


def may_join(unit, quest, now):
    return idle(unit, now) and able(unit, quest.kind)


def resting(player, now):
    """Ants with nothing to do, one after the other."""
    ants = player.units.filter(type__can_carry=True, quest=None).select_related('type', 'instance', 'room__type')
    return (ant for ant in ants.order_by('pk') if idle(ant, now) and not ant.action and not ant.cargo
            and (ant.arrives_at is None or strolling(ant)))


def idle_ant(player, now, after):
    """First ant at rest after a given one, going round in circles."""
    ants = list(resting(player, now))
    return next((ant for ant in ants if ant.pk > after), ants[0] if ants else None)
