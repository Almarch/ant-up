"""Fights: who attacks whom, where they stand, blows and deaths. See spec/combat.md."""
import math
import random

from django.db.models import Q

from . import building, collective, economy, wildlife
from ._engine import Discs
from .geometry import ground, project, room_at
from .memory import memory
from .models import DARK_WINGED, QUEENS, Instance, Item, Quest, Room, Unit
from .moves import cut, length
from .params import PARAMS

HUNT, FIGHT = Unit.Action.HUNT, Unit.Action.FIGHT   # sent by the player, or drawn into it
FIGHTING = (HUNT, FIGHT)
SLACK = 14       # an enemy this much further is still within reach
SPACING = 30     # two ants closer than this stand at the same place
visits = {}      # (thief ant, colony led by an AI where she is) -> whether she was noticed when she came in


def advance(now):
    look_out(now)
    fighting = Unit.objects.filter(action__in=FIGHTING)
    everyone = {unit.pk: unit for unit in Unit.objects.filter(
        Q(action__in=FIGHTING) | Q(pk__in=fighting.values('target_unit'))
    ).select_related('type', 'instance', 'owner', 'quest', 'room__type').order_by('pk')}
    packs = {}
    for unit in everyone.values():
        if unit.action in FIGHTING:
            foe = everyone.get(unit.target_unit_id)
            if out_of_sight(unit, foe, now):
                calm(unit, now)
            else:
                packs.setdefault(foe.pk, []).append(unit)
    # All the blows of a step land together.
    struck, killers = {}, {}
    for pk, pack in packs.items():
        foe = everyone[pk]
        for unit, damage in surround(foe, pack, now):
            foe.wounds, foe.wounded_at = foe.wounds_at(now) + damage, now
            struck.setdefault(pk, []).append(unit)
            if foe.wounds >= foe.life:
                killers.setdefault(pk, unit)
    for pk, attackers in struck.items():
        attackers = [unit for unit in attackers if unit.pk not in killers]
        if pk not in killers and attackers:
            strike_back(everyone[pk], attackers, now)
    for pk, killer in killers.items():
        fallen = everyone[pk]
        if fallen.type.slug in QUEENS and killer.owner and not fallen.type.thief and not killer.type.thief:
            # The brood of a queen goes to whoever gave the last blow. Thief ants make no slaves, and are nobody's.
            fallen.owner.units.filter(type__category='brood').update(owner=killer.owner)
        name = killer.type.name.lower()
        economy.mourn(fallen, 'its sister' if killer.owner and killer.owner == fallen.owner else
                      f'{"an" if name[0] in "aeiou" else "a"} {name}{" of another colony" if killer.owner else ""}')
        die(fallen, packs[pk], now)
    for pk, unit in everyone.items():
        if pk not in killers:
            unit.save()
    for pk, attackers in struck.items():
        # Both colonies come to the rescue, but never of a sick ant against her sisters.
        sides = [(unit.owner, everyone[pk]) for unit in attackers] + [(everyone[pk].owner, attackers[0])]
        for owner, foe in {(owner, foe.pk): (owner, foe) for owner, foe in sides}.values():
            if owner and foe.pk and (foe.owner != owner or foe.sick):   # not dead
                call_for_help(owner, foe, now)


def look_out(now):
    """An anthill attacks its intruders, the spider any ant in its lair, the mantis any ant of its plant, a hungry ladybird any aphid of its plant. Amazons and their slaves kill the winged ants born of stolen brood."""
    before = dict(visits)
    visits.clear()   # those who left take their chance again next time
    owners = memory.kept('owners', lambda: dict(Room.objects.values_list('pk', 'owner')), Room)
    for intruder in Unit.objects.filter(instance__kind='interior', type__category__in=('ant', 'spider', 'insect'), carrier=None).exclude(
            type__slug__in=wildlife.TOLERATED):
        if intruder.room_id and owners[intruder.room_id] in (None, intruder.owner_id):
            continue
        room, tunnel = building.place_at(intruder.instance, intruder.position(now), intruder.slight)
        place = room or tunnel
        if not place or place.owner_id in (None, intruder.owner_id):
            continue
        # Only thief ants notice thief ants, and AIs now and then.
        if intruder.type.thief and not place.owner.thief:
            visit = intruder.pk, place.owner_id
            visits[visit] = before[visit] if visit in before else place.owner.ai and random.random() < PARAMS['thief']['noticed_by_ai']
            if not visits[visit]:
                continue
        call_for_help(place.owner, intruder, now)
    for heir in Unit.objects.filter(type__slug__in=DARK_WINGED, carrier=None).select_related('owner', 'instance'):
        if heir.owner.amazon:
            call_for_help(heir.owner, heir, now)
    calm_units = Unit.objects.exclude(action__in=FIGHTING).select_related('type', 'instance', 'room')
    preys = {}   # (category, instance) -> where they are: several hunters look at the same ones
    for spider in calm_units.filter(type__slug='spider', room__isnull=False):
        attack_nearest(spider, 'ant', preys, now, spider.room, 2 * spider.room.rx + 60)   # its whole room
    for mantis in calm_units.filter(type__slug='mantis'):
        attack_nearest(mantis, 'ant', preys, now, sight=wildlife.WILD['mantis']['sight'])
    for ladybird in calm_units.filter(type__slug__in=wildlife.HUNTERS, instance__kind='plant', fed_until__lte=now, flies=False):
        attack_nearest(ladybird, 'aphid', preys, now)


def attack_nearest(unit, category, preys, now, room=None, sight=PARAMS['combat']['sight']):
    here, key = unit.position(now), (category, unit.instance_id)
    if key not in preys:
        found = [(prey, prey.position(now)) for prey in Unit.objects.filter(type__category=category, instance=unit.instance_id, carrier=None)]
        preys[key] = found, Discs([(spot, 0) for _, spot in found])
    found, spots = preys[key]
    around = [(distance, prey.pk, prey, spot) for distance, i in spots.within(here, sight) for prey, spot in [found[i]]]
    seen = [spotted for spotted in around if not room or room_at(unit.instance, spotted[3]) == room]
    if seen:
        _, _, prey, _ = min(seen)
        engage(unit, prey, now)
        unit.save()


def out_of_sight(unit, foe, now):
    """Whether it gives up. Only an order of the player is carried out from any distance, and the spider lets nobody go."""
    return (not foe or foe.flies or foe.carrier_id or foe.instance_id != unit.instance_id or unit.action == FIGHT and unit.type.category != 'spider'
            and math.dist(unit.position(now), foe.position(now)) > 2 * PARAMS['combat']['sight']
            or foe.slight and not unit.slight and sheltered(foe, now))


def sheltered(unit, now):
    """Whether it is in a nest of thief ants, where nobody larger can follow."""
    room, tunnel = building.place_at(unit.instance, unit.position(now))
    return unit.instance.kind == Instance.Kind.INTERIOR and bool((room or tunnel) and (room or tunnel).tiny)


# ---------------------------------------------------------------- in and out of a fight

def halt(unit, now):
    unit.x, unit.y = unit.position(now)
    unit.path, unit.arrives_at, unit.destination = [], None, None
    unit.room = room_at(unit.instance, (unit.x, unit.y))


def engage(unit, foe, now, action=FIGHT):
    economy.let_go(unit, now)
    if action == FIGHT and unit.action not in FIGHTING:
        unit.pending = unit.pending or collective.park(unit)   # what it was told to do is only put off
    halt(unit, now)
    unit.action, unit.target_unit, unit.target_item, unit.target_leaf = action, foe, None, None
    unit.hangs = False
    unit.idle_until = now + 1


def calm(unit, now):
    halt(unit, now)
    unit.action, unit.target_unit = '', None
    unit.idle_until = now


def strike_back(foe, attackers, now):
    if not foe.melee:
        if foe.type.category == 'insect' and foe.type.wanders:
            flee(foe, attackers, now)
        return
    # It turns to whoever strikes it, unless busy with one who does or with an order of the player.
    if foe.action == HUNT or foe.action == FIGHT and foe.target_unit in attackers:
        return
    if collective.held(foe, now) and foe.arrives_at is not None:
        return
    here = foe.position(now)
    engage(foe, min(attackers, key=lambda unit: math.dist(here, unit.position(now))), now)


def flee(insect, attackers, now):
    """Run to the place around that is the furthest from the attackers, unless already on the run."""
    if insect.path and insect.path_speed == insect.speed:
        return
    paths, here = ground(insect.instance, insect.slight), insect.position(now)
    around = [paths.snap((here[0] + math.cos(a) * PARAMS['combat']['flight'], here[1] + math.sin(a) * PARAMS['combat']['flight']))[0]
              for a in (i / 8 * math.tau for i in range(8))]
    if insect.type.slug == 'springtail':   # it never leaves its room or its gallery
        home = building.place_at(insect.instance, here)
        around = [p for p in around if building.place_at(insect.instance, p) == home] or [here]
    spot = max(around, key=lambda p: min(math.dist(p, unit.position(now)) for unit in attackers))
    path = paths.route(here, spot)
    if path and length(path) > 2:
        insect.follow(path, insect.speed, now)


def call_for_help(owner, foe, now):
    """Ants of the colony that are close enough to a fight join it."""
    reach, here = PARAMS['combat']['help'], foe.position(now)
    ants = Unit.objects.filter(owner=owner, instance=foe.instance_id, type__category='ant', carrier=None, held_until__lte=now, hangs=False)
    loaded = {*Unit.objects.filter(carrier__owner=owner).values_list('carrier', flat=True),
              *Item.objects.filter(carrier__owner=owner).values_list('carrier', flat=True)}
    for ant in ants.exclude(action__in=FIGHTING).exclude(pk=foe.pk).select_related('type', 'instance'):
        there = ant.position(now)
        if ant.melee and ant.pk not in loaded and math.dist(here, there) < reach:
            path = ground(ant.instance, ant.slight).route(there, here)
            if path and length(path) < reach:
                engage(ant, foe, now)
                ant.save()


def die(unit, pack, now):
    # A predator eats the ants it kills.
    eaten = unit.type.category == 'ant' and any(attacker.type.category != 'ant' for attacker in pack)
    carcass = economy.die(unit, now, eaten)
    for attacker in pack:
        if attacker.action == HUNT and carcass:
            # The hunt is no example, but what comes next is.
            attacker.quest = Quest.objects.get_or_create(
                kind='carcass', instance=carcass.instance, x=carcass.x, y=carcass.y)[0]
        if attacker.type.slug in wildlife.HUNTERS and unit.type.category == 'aphid':
            wildlife.feast(attacker, unit, now)
        calm(attacker, now)


# ---------------------------------------------------------------- places and blows

def girth(foe, spot):
    """Distance from the centre of a creature to its skin, on the side of a spot. Bodies are ellipses."""
    a, b = (half * foe.size for half in foe.type.body)
    turn = math.atan2(spot[1] - foe.y, spot[0] - foe.x) - foe.heading
    return a * b / math.hypot(b * math.cos(turn), a * math.sin(turn))


def surround(foe, pack, now):
    """Bring the attackers of a creature to their places; yields the blows of those who are there."""
    rules = PARAMS['combat']
    here = foe.position(now)
    ready = []
    for unit in pack:
        paths = ground(foe.instance, unit.slight)
        spot = unit.position(now)
        path = paths.route(spot, here)
        if path:
            ready.append((unit, spot, path, length(path), unit.reach + girth(foe, path[-2])))
        else:
            calm(unit, now)
    # Majors go first once they are there, then the closest, except those who are walking past it.
    over = lambda distance, contact: distance < contact * .6
    ready.sort(key=lambda r: (not (r[0].type.slug == 'major' and r[3] < rules['acid_range']), over(*r[3:]), r[3]))
    taken = []
    for unit, spot, path, distance, contact in ready:
        paths = ground(foe.instance, unit.slight)
        turn = math.atan2(spot[1] - here[1], spot[0] - here[0])
        out = lambda far: paths.route(spot, paths.snap((here[0] + math.cos(turn) * far, here[1] + math.sin(turn) * far))[0])
        devours = unit.type.slug in wildlife.HUNTERS and foe.type.category == 'aphid'
        if len(taken) < rules['melee_places'] and unit.melee:
            # A ladybird devours an aphid in one go.
            damage = foe.life if devours else unit.melee
            stuck = unit.path and unit.departed_at >= now   # traffic holds it there: it bites from where it is
            way = (out(contact) if over(distance, contact) and not stuck else [spot] if distance <= contact + SLACK
                   else cut(path, distance - contact))
            if taken and math.dist(way[-1], taken[0]) < SPACING:
                across = paths.snap((2 * here[0] - taken[0][0], 2 * here[1] - taken[0][1]))[0]
                if math.dist(across, taken[0]) > SPACING:
                    way = [spot] if math.dist(spot, across) < SLACK else get_past(paths, foe, spot, here, across, contact)
            taken.append(way[-1])
        else:
            damage = unit.type.acid
            # Not all on the same line.
            stand = contact + (rules['acid_range'] - contact) * (.6 + .4 * (unit.pk * .618 % 1))
            if contact + SLACK < distance <= max(rules['acid_range'], stand):
                way = [spot]
            elif distance > stand:
                way = cut(path, distance - stand)
            else:   # too close: someone else holds the front
                way = out(stand)
                if length(way) > 2 * stand:
                    way = [spot]
        if length(way) > 2:
            if not unit.path or math.dist(unit.path[-1], way[-1]) > SLACK:
                unit.follow(way, unit.speed, now, action=unit.action, target_unit=foe)
            # A ladybird always stops to devour an aphid.
            unit.idle_until = (unit.arrives_at + wildlife.WILD['ladybird']['bite_seconds'] if devours else max(unit.idle_until, now))
            if unit.type.category != 'spider' or distance > contact + SLACK + foe.speed * bool(foe.path):
                continue   # only the spider bites on the run
        elif unit.path:
            halt(unit, now)
        unit.heading = math.atan2(here[1] - unit.y, here[0] - unit.x)
        if now >= unit.idle_until:
            blows = int((now - unit.idle_until) * unit.type.blows) + 1
            unit.idle_until += blows / unit.type.blows
            if damage:
                yield unit, damage * blows


def get_past(paths, foe, spot, here, across, contact):
    """Way to the other side: around the creature, or along the branch and under it."""
    way = paths.route(spot, across)
    if foe.instance.kind == Instance.Kind.PLANT or math.dist(here, project(here, spot, across)) > contact * .8:
        return way
    turn = math.atan2(across[1] - here[1], across[0] - here[0]) + math.pi / 2
    flanks = [paths.snap((here[0] + math.cos(turn) * contact * side, here[1] + math.sin(turn) * contact * side))[0]
              for side in (-1, 1)]
    flank = min(flanks, key=lambda p: math.dist(p, spot))
    return paths.route(spot, flank) + paths.route(flank, across)[1:]


def in_contact(unit, foe):
    return math.dist((unit.x, unit.y), (foe.x, foe.y)) <= unit.reach + girth(foe, (unit.x, unit.y)) + SLACK
