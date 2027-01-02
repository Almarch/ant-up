"""What the colony produces, stores and eats."""
import math
import random

from django.db.models import Case, Sum, When

from . import building
from .geometry import branch_at, branch_curve, ground, plant_network, roots, room_at, rooms_of
from .memory import memory
from .models import AMAZON_WINGED, QUEENS, WINGED, Branch, Epitaph, Instance, Item, ItemType, Laying, Player, Quest, Room, Unit, UnitType
from .moves import free_spot
from .params import PARAMS

HOUR = 3600
WASTE = ('soil', 'husk')   # what disappears once left outside


# ---------------------------------------------------------------- plants

def photosynthesis(branch):
    pieces = branch.leaves.aggregate(total=Sum('pieces'))['total'] or 0
    return pieces * PARAMS['plants']['photosynthesis_per_piece']


def pasture(aphid):
    """What feeds it: its branch, or for a root mealybug the room whose roots it lives on. None elsewhere."""
    room = aphid.room
    return aphid.branch or (room if aphid.type.mealybug and room and room.done and room.type.slug == 'mealybug_room' else None)


def spots(place):
    """Where aphids can settle on a branch, or on the roots of a room."""
    return branch_curve(place)[2:] if isinstance(place, Branch) else [p for line in roots(place) for p in line]


def share_out(place, now):
    """Split the photosynthesis of a branch, or that of a mealybug room, again after an aphid or a leaf came or went."""
    branch = isinstance(place, Branch)
    aphids = list(place.aphids.all() if branch else place.units.filter(type__slug__endswith='mealybug', carrier=None))
    minutes = PARAMS['plants']['photosynthesis_per_drop_per_minute'] * len(aphids)
    light = photosynthesis(place) if branch else PARAMS['thief']['photosynthesis_per_room'] * (place.done and place.type.slug == 'mealybug_room')
    for aphid in aphids:
        aphid.drop = aphid.ripeness(now)
        aphid.drop_at = now
        aphid.drop_rate = light / minutes / 60
    Unit.objects.bulk_update(aphids, ['drop', 'drop_at', 'drop_rate'])


def settle_aphid(aphid, branch, now):
    """Move an aphid to a branch, or to None where it makes no honeydew. A root mealybug climbs on the roots of its room, if it has any."""
    changed = {aphid.branch, branch}
    if aphid.type.mealybug:
        branch = None
        changed |= {*Room.objects.filter(instance=aphid.instance, type__slug='mealybug_room').select_related('type')}
    aphid.drop, aphid.drop_at, aphid.drop_rate = aphid.ripeness(now), now, 0
    aphid.branch = branch
    if aphid.type.mealybug and not aphid.carrier and (room := pasture(aphid)):
        aphid.x, aphid.y = free_perch(room, aphid, (aphid.x, aphid.y)) or (aphid.x, aphid.y)
    aphid.save()
    for place in changed - {None}:
        share_out(place, now)
    aphid.refresh_from_db()


def age_aphids(now):
    """Aphids grow, then breed, whether they are milked or not. Away from what feeds them, the time left waits in `growth`."""
    for aphid in Unit.objects.filter(type__category='aphid'):
        fed = not aphid.carrier_id and pasture(aphid)
        if fed and aphid.grows_at is None and aphid.growth:
            aphid.grows_at, aphid.growth = now + aphid.growth, 0
            aphid.save()
        elif not fed and aphid.grows_at is not None:
            aphid.grows_at, aphid.growth = None, max(1, aphid.grows_at - now)
            aphid.save()
    for aphid in Unit.objects.filter(type__category='aphid', grows_at__lte=now).select_related('type', 'branch', 'instance', 'room__type'):
        baby, _, _ = aphid.type.slug.rpartition('baby_')
        adult = 'baby' not in aphid.type.slug
        if not adult:   # small_baby_, then baby_
            aphid.type = UnitType.objects.get(slug=aphid.type.slug.removeprefix(baby or 'baby_'))
        due = next_stage(aphid.type.slug, aphid.grows_at)
        aphid.grows_at = due if due > now else next_stage(aphid.type.slug, now)   # nothing to catch up after a long absence
        aphid.save()
        if adult:
            lay_aphid(aphid, now)


def next_stage(slug, now):
    return now + PARAMS['aphids']['minutes'][slug] * 60


def free_perch(place, aphid, near):
    """Closest spot of a branch or of a room where an aphid of that size disturbs nobody, or None."""
    herd = place.aphids.all() if isinstance(place, Branch) else place.units.filter(type__category='aphid', carrier=None).exclude(pk=aphid.pk)
    free = [p for p in spots(place) if all(math.dist(p, (a.x, a.y)) >= 2 * aphid.type.body[0] for a in herd)]
    return min(free, key=lambda p: math.dist(p, near), default=None)


def lay_aphid(mother, now):
    """A small baby on the closest free spot of the branch, or of the roots, if there is one left."""
    others = pasture(mother)
    spot = free_perch(others, Unit(type=mother.type), (mother.x, mother.y))
    if not spot:
        return
    x, y = spot
    slug = f'small_baby_{mother.type.slug}'
    baby = Unit.objects.create(
        type=UnitType.objects.get(slug=slug), instance=mother.instance, x=x, y=y, heading=mother.heading, room=mother.room,
        grows_at=mother.grows_at - next_stage(mother.type.slug, 0) + next_stage(slug, 0))
    settle_aphid(baby, mother.branch, now)


def nibble(leaf, now):
    """Take a piece off a leaf."""
    leaf.pieces -= 1
    leaf.save()
    share_out(leaf.branch, now)
    if leaf.lies:
        plant_network.cache_clear()   # one walks on it


def cut_leaf(ant, leaf, now):
    nibble(leaf, now)
    pick_up_new(ant, 'leaf_piece')


def pick_up_new(ant, slug):
    Item.objects.create(type=memory.kept(('item', slug), lambda: ItemType.objects.get(slug=slug), ItemType), instance=ant.instance, x=ant.x, y=ant.y,
                        rotation=ant.heading, carrier=ant)


def let_go(unit, now):
    """Leave what it carries where it stands."""
    cargo = unit.cargo
    if not cargo:
        return
    if isinstance(cargo, Item) and (unit.instance.kind == Instance.Kind.EXTERIOR and cargo.type.slug in WASTE or unit.type.thief and cargo.type.slug == 'soil'):
        cargo.delete()
        return
    if cargo.type.slug == 'crumb':
        cargo.delete()
        return
    cargo.x, cargo.y = unit.position(now)
    cargo.carrier, cargo.room = None, room_at(unit.instance, (cargo.x, cargo.y))
    cargo.save()
    if isinstance(cargo, Unit) and cargo.type.category == 'aphid':
        settle_aphid(cargo, branch_at(unit.instance, (cargo.x, cargo.y)), now)


def die(unit, now, eaten=False):
    """Remove a unit. Ants and wild creatures leave a carcass, which is returned, unless they were eaten or sick."""
    let_go(unit, now)
    carcass = None
    if unit.type.slug in PARAMS['prey'] and not eaten and not unit.sick:
        x, y = unit.position(now)
        if unit.hangs:   # it falls from its stalactite
            x, y = ground(unit.instance, unit.slight).snap((x, unit.room.y + unit.room.ry))[0]
        carcass = Item.objects.create(
            type=ItemType.objects.get(slug=f'dead_{unit.type.slug}'), instance=unit.instance, x=x, y=y, room=unit.room,
            rotation=unit.heading, proteins=unit.protein, whole=unit.protein, size=unit.size,
            fades_at=now + PARAMS['population']['carcass_hours'] * 3600)
    if unit.type.category == 'aphid':
        unit.room = None
        settle_aphid(unit, None, now)
    unit.delete()
    return carcass


def carve(ant, carcass):
    """Take one protein away, or a crumb for a thief ant."""
    carcass.proteins = round(carcass.proteins - ant.owner.portion, 2)
    if carcass.proteins > 0:
        carcass.save()
    else:
        carcass.delete()
    pick_up_new(ant, 'crumb' if ant.type.thief else 'insect_piece')


def pilfer(thief):
    """Take a crumb from the granary of others."""
    room, crumb = thief.room, PARAMS['thief']['loot']['crumb']['protein']
    if not plunderable(room, thief.owner):
        return
    room.owner.protein -= crumb
    room.owner.save(update_fields=['protein'])
    pick_up_new(thief, 'crumb')


def plunderable(room, thieves):
    """Whether there is something to steal in the heaps of a room."""
    return bool(room and room.done and room.type.slug == 'granary' and room.owner_id not in (None, thieves.pk)
                and Player.objects.get(pk=room.owner_id).protein >= PARAMS['thief']['loot']['crumb']['protein'])


# ---------------------------------------------------------------- stocks

def hanging(player, slug):
    """Its honeypots in place, or the workers about to be some."""
    return player.units.filter(type__slug=slug, hangs=True, room__type__slug='honeypot_hall', room__done=True).select_related('type', 'instance')


def become_honeypot(worker):
    """It is fed for the first time."""
    worker.type = UnitType.objects.get(slug='honeypot')
    deposit(worker, worker.owner)
    worker.save()


def storage(player):
    """Room for sugar and for proteins."""
    size = PARAMS['storage']
    queens = player.units.filter(type__slug__in=QUEENS).count()
    granaries = [size['protein']['thief_granary' if player.thief else room.size] for nest in building.floors() for room in rooms_of(nest.pk)
                 if room.type.slug == 'granary' and room.done and room.owner_id == player.pk]
    if player.thief:
        return queens * size['sugar']['thief_queen'], sum(granaries)
    return (hanging(player, 'honeypot').count() * size['sugar']['honeypot'] + queens * size['sugar']['queen'],
            sum(granaries) + queens * size['protein']['queen'])


def deposit(ant, player):
    """Empty the abdomen of an ant into the reserve. What does not fit is lost."""
    player.refresh_from_db()
    player.sugar = min(storage(player)[0], player.sugar + ant.honeydew / PARAMS['honeydew']['drops_per_sugar'] * player.portion)
    player.save()
    ant.honeydew = 0


def store_protein(player, amount=1):
    player.refresh_from_db()
    player.protein = min(storage(player)[1], player.protein + amount)
    player.save()


def settle(player, now):
    """Bring the economy of a player up to date. Returns the time it was given."""
    elapsed = now - (player.settled_at or now)
    player.settled_at = now
    if elapsed > 0:
        eat(player, elapsed, now)
        player.protein += grind(player, elapsed) + digest(player, elapsed)
        player.protein = min(storage(player)[1], player.protein)
        lay(player, now)
        raise_brood(player, elapsed, now)
    player.save()
    return elapsed


def eat(player, elapsed, now):
    ants = player.units.filter(type__category='ant')
    player.hunger += elapsed * ants.count() / (PARAMS['food']['hours_per_sugar_per_ant'] * HOUR)
    meals = int(player.hunger)
    player.hunger -= meals
    missing = max(0, math.ceil(meals - player.sugar / player.portion - 1e-6))
    player.sugar = max(0, player.sugar - meals * player.portion)
    starve(ants, missing, now)


def starve(units, count, now):
    """Each missing meal kills one of the units, at random. Winged ants only die once nobody else is left, and the queen last."""
    rank = Case(When(type__slug__in=QUEENS, then=2), When(type__slug__in=WINGED, then=1), default=0)
    for unit in units.select_related('type', 'instance', 'room').order_by(rank, '?')[:count]:
        mourn(unit, 'famine')
        die(unit, now)


def millers(player):
    """Majors at work in the mill."""
    return player.units.filter(quest__kind='mill', room__type__slug='mill', pending__isnull=True)


def milled_seed(player):
    """The seed that a colony is grinding: the one it was shown, then the closest to it."""
    seeds = Item.objects.filter(room__type__slug='mill', room__done=True, room__owner=player, type__slug__in=PARAMS['mill'], carrier=None)
    quest = Quest.objects.filter(kind='mill', room__owner=player).first() if seeds.exists() else None
    return quest and min(seeds.select_related('type').order_by('pk'), default=None,
                         key=lambda seed: math.dist((seed.x, seed.y), (quest.x, quest.y)))


def grind(player, elapsed):
    seed = milled_seed(player)
    majors = seed and millers(player).count()
    if not majors:
        return 0
    recipe = PARAMS['mill'][seed.type.slug]
    total = recipe['major_hours'] * HOUR
    done = min(total - seed.work, elapsed * majors)
    seed.work += done
    if seed.work >= total:
        # The round is over: one of the majors takes the paste to the heap of bread.
        free = millers(player).exclude(pk__in=Item.objects.filter(carrier__isnull=False).values('carrier'))
        porter = min(free, key=lambda major: math.dist((major.x, major.y), (seed.x, seed.y)))
        free.exclude(pk=porter.pk).update(stage=1)
        seed.type, seed.work, seed.carrier, seed.room = ItemType.objects.get(slug='bread'), 0, porter, None
    seed.save()
    return done / total * recipe['protein']


def mash(ant):
    """The piece of leaf it has chewed becomes part of the fungus: nobody sees it any more, but it is digested there."""
    leaf, garden = ant.cargo, ant.room
    if not leaf or not garden or garden.type.slug != 'fungus_garden':
        return
    leaf.type, leaf.carrier, leaf.room = ItemType.objects.get(slug='mash'), None, garden
    leaf.save()


def digest(player, elapsed):
    """The fungus of a colony eats all the mash at the same time, faster in the depths."""
    recipe = PARAMS['fungus']
    total = recipe['hours_per_leaf_piece'] * HOUR
    seconds = 0
    for depth, speed in enumerate(PARAMS['speed_by_depth']['fungus_garden'], 1):
        pieces = Item.objects.filter(room__type__slug='fungus_garden', room__owner=player, type__slug='mash', instance__level=-depth)
        for piece in pieces:
            piece.work += elapsed * speed
            seconds += elapsed * speed - max(0, piece.work - total)
            if piece.work < total:
                piece.save()
            else:
                piece.delete()
    return seconds / total * recipe['protein_per_leaf_piece']


# ---------------------------------------------------------------- brood

def in_royal_chamber(queen):
    return bool(queen.room and queen.room.done and queen.room.type.slug == 'royal_chamber')


def at_court(player):
    """Its winged ants, once they are in the princely chamber: nobody counts them before. Amazons only recognise their own."""
    return player.units.filter(type__slug__in=AMAZON_WINGED if player.amazon else WINGED, room__type__slug='princely_chamber', room__done=True, room__owner=player)


def royals(player):
    """Its queens, and its winged ants at court: it takes one to keep a colony going until 100 ants, and another one per hundred ants. Without any, its player is eliminated."""
    return player.units.filter(type__slug__in=QUEENS).count() + at_court(player).count()


def mourn(unit, killer):
    """Remember what kills the last royal of a player."""
    player = unit.owner
    if player and player.token and royals(player) == 1 and (unit.type.slug in QUEENS or at_court(player).filter(pk=unit.pk).exists()):
        Epitaph.objects.update_or_create(token=player.token, defaults={'text': f'Your last royal has been killed by {killer}.'})


def heirless(player):
    """Whether it lacks winged ants for its size. Its queen then lays nothing else. Thief ants have none."""
    return not player.thief and at_court(player).count() < player.units.filter(type__category='ant').count() // PARAMS['laying']['ants_per_winged']


def lacks_winged(player):
    """Whether the next egg has to be a winged ant: a large colony lacks some, or a growing one has none at the first egg of some populations."""
    population = player.units.filter(type__category='ant').count()
    if not player.thief and population in PARAMS['laying']['first_winged_at'] and player.tested_at != population:
        player.tested_at = population
        return not at_court(player).exists()
    return heirless(player)


def lay(player, now):
    cost = PARAMS['brood']['egg_protein'] * player.portion
    if player.tested_at != player.units.filter(type__category='ant').count():
        player.tested_at = 0
    queens = {*player.units.filter(type__slug__in=QUEENS).values_list('pk', flat=True)}
    due = [laying for laying in memory.kept('layings', lambda: [*Laying.objects.all()], Laying) if laying.queen_id in queens and laying.minutes is not None and laying.next_at <= now]
    for laying in sorted(due, key=lambda laying: laying.next_at):
        queen = laying.queen
        if player.protein < cost - 1e-6:
            continue
        x, y = queen.position(now)
        a, d = random.uniform(0, math.tau), random.uniform(55, 95) * queen.grain
        x, y = ground(queen.instance, queen.slight).snap((x + math.cos(a) * d, y + math.sin(a) * d))[0]
        player.protein = max(0, player.protein - cost)
        Unit.objects.filter(pk=queen.pk).update(winged=False)   # she tears her wings off
        race, royal = queen.type.race, in_royal_chamber(queen)
        if queen.type.thief:
            laying.eggs += royal
            chosen = royal and laying.eggs % PARAMS['thief']['eggs_per_queen'] == 0
        else:
            chosen = royal and random.random() * 100 < laying.majors
        if lacks_winged(player):
            caste = random.choice(('princess', 'prince'))
        else:
            caste = {'': 'major', 'thief_': 'queen'}.get(race, 'worker') if chosen else 'worker'
        egg = Unit(type=UnitType.objects.get(slug=f'{race}egg'), caste=UnitType.objects.get(slug=race + caste), owner=player,
                   instance=queen.instance, x=x, y=y, heading=a, fed_until=PARAMS['brood']['egg_minutes'] * 60)
        egg.x, egg.y = free_spot(egg, queen.slight)
        egg.room = room_at(egg.instance, (egg.x, egg.y))
        egg.save()
        laying.next_at = now + laying.minutes * 60
        laying.save()


CARE = {'nursery': ('egg', 'larva', 'amazon_egg', 'amazon_larva', 'thief_egg', 'thief_larva'), 'hatchery': ('cocoon', 'amazon_cocoon', 'thief_pupa')}


def care(room):
    """How many times faster the brood grows in a room made for it. Beyond its places, all that lies there shares the same bonus."""
    bonus = PARAMS['speed_by_depth'][room.type.slug][-room.instance.level - 1] - 1
    young = room.units.filter(type__slug__in=CARE[room.type.slug]).count()
    return 1 + bonus * min(1, PARAMS['brood']['places'][room.size] / max(1, young))


def own_brood(player):
    """The brood that it raises. Thief ants only keep that of others to eat it."""
    return player.units.filter(type__category='brood', type__slug__startswith='thief_' if player.thief else '')


def raise_brood(player, elapsed, now):
    brood = own_brood(player)
    speeds = {}
    for young in brood:
        if young.growth < young.fed_until:
            room = young.room
            if not room or not room.done or young.type.slug not in CARE.get(room.type.slug, ()):
                speed = 1
            else:
                speed = speeds[room.pk] = speeds.get(room.pk) or care(room)
            young.growth = min(young.growth + elapsed * speed, young.fed_until)
            young.save()
    missing = 0
    for young in [young for young in brood if young.growth >= young.fed_until]:
        missing += mature(young, player, now)
    starve(brood.exclude(type__slug__endswith='egg'), missing, now)


def larva_seconds(caste):
    return PARAMS['brood']['larva_minutes'][caste.slug] * 60


def mature(young, player, now):
    """Next stage or next meal of a brood. Returns the meals that were missing."""
    rules, race = PARAMS['brood'], young.type.race
    if young.type.slug.endswith('egg'):
        young.type = UnitType.objects.get(slug=f'{race}larva')
        young.growth = young.fed_until = 0
    elif young.growth >= larva_seconds(young.caste):
        if young.carrier:
            young.x, young.y = young.carrier.position(now)
        young.type, young.caste, young.carrier = young.caste, None, None
        young.growth = young.fed_until = 0
        young.idle_until, young.winged = now, young.type.slug in (*WINGED, 'thief_queen')   # until her first egg
        young.save()
        return 0
    meal = rules['meal_protein'] * player.portion
    fed = player.protein >= meal - 1e-6
    if fed:
        player.protein = max(0, player.protein - meal)
    young.fed_until += rules['meal_minutes'] * 60
    if young.growth >= larva_seconds(young.caste) - rules['cocoon_minutes'] * 60:
        young.type = UnitType.objects.get(slug='thief_pupa' if young.type.thief else f'{race}cocoon')
    young.save()
    return 0 if fed else 1
