"""Plain dicts sent to the browser."""
import math
from base64 import b64encode

from django.db.models import Count, F, Q

from ._engine import Eyes
from .building import choices, floor, heaps, place_at, remembered, sight, sketched, under_way, within
from .collective import resting
from .combat import FIGHTING, in_contact
from .economy import heirless, in_royal_chamber, milled_seed, millers, own_brood, royals
from .fog import SIGHT, explored, eyes, lookouts, shape
from .geometry import branch_curve, room_outline, room_props, rooms_of, stalactites, tunnel_curve, tunnels_of
from .memory import memory
from .moves import doors
from .models import DEEPEST, GALLERY, QUEENS, Exploration, Instance, ItemType, Laying, Leaf, Room, RoomType, Tunnel, Unit, UnitType
from .params import PARAMS


def points(line):
    return [[round(x, 1), round(y, 1)] for x, y in line]


def address(instance):
    """What it takes to open its page."""
    return {'id': instance.sha, 'kind': instance.kind, 'name': instance.name, 'level': instance.level}


def openings(portals):
    return [{'id': p.pk, 'x': p.x, 'y': p.y, 'radius': p.radius, 'label': p.label, 'target': address(p.target)}
            for p in portals]


def drawing(room):
    """All it takes to paint a room."""
    return {
        'type': room.type.slug if room.done else 'crossing', 'sideView': room.side_view, 'passage': room.type.passage,
        'x': room.x, 'y': room.y, 'rx': room.rx, 'ry': room.ry, 'seed': room.seed,
        'outline': points(room_outline(room)),
        'stalactites': [points(s) for s in stalactites(room)] if room.side_view else [],
        'props': [dict(zip(('kind', 'x', 'y', 'rx', 'ry'), prop)) for prop in room_props(room)],
    }


def specimens():
    """One room of each type, for the wiki."""
    return {t.slug: drawing(Room(type=t, x=600, y=400, rx=rx, ry=ry, seed=3)) for t in RoomType.objects.all() for rx, ry in [t.radii('medium')]}


def underground(instance, player, now):
    """Rooms and galleries that the colony knows, each with a number for its nest, and those in sight."""
    lit_rooms, lit_tunnels = sight(player, instance, now)
    known_rooms, known_tunnels = remembered(player, instance, now)
    rooms, tunnels = rooms_of(instance.pk), tunnels_of(instance.pk)
    nests = {room.pk: room.pk for room in rooms}
    for tunnel, *_ in tunnels:
        if tunnel.done and tunnel.tiny == tunnel.room_a.tiny == tunnel.room_b.tiny:
            old, new = nests[tunnel.room_b_id], nests[tunnel.room_a_id]
            nests = {pk: new if nest == old else nest for pk, nest in nests.items()}
    seen = [room for room in rooms if room.pk in known_rooms and room.hollow]
    return {
        'seen': {'rooms': sorted(lit_rooms), 'tunnels': sorted(lit_tunnels)},
        'rooms': [{
            # Bare until it is fitted out.
            'id': r.pk, 'nest': nests[r.pk], 'tiny': r.tiny, 'mine': r.owner_id == player.pk, **drawing(r),
        } for r in seen],
        'tunnels': [{'id': t.pk, 'nest': nests[t.room_a_id if t.room_a.tiny == t.tiny else t.room_b_id], 'tiny': t.tiny, 'line': points(line)}
                    for t, line, *_ in tunnels if t.pk in known_tunnels and t.done],
        'portals': [p for p in openings(doors(instance, player.thief or player.sees_all)) if any(within(room, (p['x'], p['y'])) for room in seen)],
    }


def plans(player, instance, now):
    """What is still to dig on a floor. In the garden, the entrances."""
    garden = instance.kind == Instance.Kind.EXTERIOR
    rooms, tunnels = sketched(player, floor(-1) if garden else instance)
    if garden:
        rooms, tunnels = [room for room in rooms if room.entrance], []

    others = []
    if player.thief and not garden:   # what may come through their walls, where they have been
        known_rooms, known_tunnels = remembered(player, instance, now)
        begun = {'done': False, 'filling': False}
        ways_in = {pk for tunnel, _, *ends in tunnels_of(instance.pk) if tunnel.done and tunnel.pk in known_tunnels for pk in ends}
        others = [room for room in Room.objects.filter(**begun, instance=instance, work__gt=0, type__passage=False).exclude(owner=player).exclude(size=Room.Size.TINY).select_related('type', 'becomes')
                  if room.pk in known_rooms | ways_in]
        rooms = [*rooms, *others]
        ways_out = [tunnel for tunnel in Tunnel.objects.filter(Q(work__gt=0) | Q(far_work__gt=0), **begun, tiny=False, room_a__instance=instance).exclude(owner=player).select_related('room_a__type', 'room_b__type')
                    if tunnel.pk in known_tunnels or known_rooms & {tunnel.room_a_id, tunnel.room_b_id}]
        tunnels, others = [*tunnels, *ways_out], [*others, *ways_out]

    def common(site):
        """What the ants at work have done so far counts at once, for the eye only."""
        near, far = under_way(site, now)
        if site.filling:
            if not site.done:
                site.work = max(0, site.work - near)
            if isinstance(site, Tunnel):
                site.far_work = max(0, site.far_work - far)
        elif isinstance(site, Tunnel):
            site.work, site.far_work = site.work + near, site.far_work + far
        else:
            site.work = site.work + near if site.hollow else min(site.work + near, (site.labour if site.type.passage else site.rubble) - 1)
        return {'id': site.pk, 'tiny': site.tiny, 'progress': round(min(1, site.progress), 3), 'filling': site.filling,
                'foreign': site in others, 'heaps': [] if site in others else [[round(x), round(y), round(angle, 2)] for _, (x, y), angle in heaps(site)]}

    def ways(room):
        """Galleries that still meet in the middle of a room while it is filled in."""
        return [points(tunnel_curve(t)) for t in Tunnel.objects.filter(Q(room_a=room) | Q(room_b=room), done=True)]

    return [{**common(r), 'kind': 'room', 'name': 'To fill in' if r.filling else (r.becomes or r.type).name, 'clearing': r.hollow,
             'x': r.x, 'y': r.y, 'rx': r.rx, 'ry': r.ry, 'seed': r.seed,
             'cavity': None if r.hollow or not r.work or r.type.passage else [round(v, 1) for v in r.cavity], 'ways': ways(r) if r.filling and not r.mouth else []} for r in rooms] + [
            {'clearing': t.done, **common(t), 'kind': 'tunnel', 'line': points(tunnel_curve(t)),
             'dug': [] if t.done else [points(way) for way, work in zip(t.ways, (t.work, t.far_work)) if work]} for t in tunnels]


def garden(instance, player, now):
    """What grows, comes and goes in the garden. `garden` changes with it."""
    portals = openings(doors(instance, player.thief or player.sees_all))
    antlions = list(instance.antlions.values('x', 'y', 'radius', 'seed'))
    plants = [{'x': p.x, 'y': p.y, 'radius': p.radius, 'seed': p.seed, 'kind': p.kind, 'leaves': p.number, 'stage': p.stage_at(now)}
              for p in instance.plants.annotate(number=Count('branches__leaves')).order_by('pk')]
    return {'portals': portals, 'antlions': antlions, 'plants': plants, 'garden': garden_key(instance, player, now)}


def garden_key(instance, player, now):
    return str(hash((tuple((p.pk, p.stage_at(now)) for p in instance.plants.only('flowers_at').order_by('pk')), tuple(instance.antlions.values_list('pk', 'x', 'y').order_by('pk')),
                     tuple(doors(instance, player.thief or player.sees_all).values_list('pk', 'label').order_by('pk')))))


def layout(instance, player, now):
    """Static description of an instance, embedded once in its page."""
    data = {
        **address(instance), 'width': instance.width, 'height': instance.height,
        'thief': player.thief,
        'portals': openings(doors(instance, player.thief or player.sees_all)) if instance.kind == Instance.Kind.PLANT else [],
        'unitTypes': {t.slug: {'name': t.name, 'category': t.category, 'canCarry': t.can_carry, 'carriable': t.carriable, 'body': t.body, 'blows': t.blows}
                      for t in UnitType.objects.all()},
    }
    data['unitTypes'] |= {i.slug: {'name': i.name, 'category': 'item', 'canCarry': False, 'carriable': True,
                                   'grindable': i.slug in PARAMS['mill'], 'body': i.body}
                          for i in ItemType.objects.all()}
    # What the view opens on: the anthill, or the first ant of who has none.
    home = Room.objects.filter(owner=player, type__slug='stairs_up', instance__level__gte=min(-1, instance.level)).order_by('instance__level').first()
    ant = player.units.filter(type__category='ant', instance=instance).first()
    data['home'] = [home.x, home.y] if home else ant.position(now) if ant else [instance.width / 2, instance.height / 2]
    data['mashSeconds'] = PARAMS['fungus']['mash_seconds']
    data['clockSpeed'] = PARAMS['clock']['speed']
    data['maxLayingMinutes'] = PARAMS['laying']['max_minutes_between_eggs']
    if instance.kind == Instance.Kind.EXTERIOR:
        data['rocks'] = list(instance.rocks.values('x', 'y', 'radius', 'seed'))
        data |= garden(instance, player, now)
        half = GALLERY * player.grain
        data['rooms'] = [{'type': 'stairs_down', 'name': ['Stairs down'], 'rx': half, 'ry': half}]
        data['fog'] = {**PARAMS['fog'], 'columns': shape(instance)[0], 'rows': shape(instance)[1]}
    elif instance.kind == Instance.Kind.INTERIOR:
        data['underground'] = underground(instance, player, now)
        # What can be built: [name, choice] are its places in the menus.
        types, sizes = choices(player).order_by('passage', 'pk'), ('small', 'medium', 'big')
        rooms = [(t, t.slug, 'tiny', [t.name]) for t in types if not t.passage] if player.thief else [
            (t, f'{t.slug}_{size}', size, [t.name, size.capitalize()]) for t in types if not t.passage for size in sizes]
        rooms += [(t, t.slug, 'tiny' if player.thief else 'medium', [name.capitalize() for name in t.name.split()]) for t in types if t.passage and (t.slug != 'stairs_down' or instance.level > DEEPEST)]
        data['rooms'] = [{'type': name, 'name': menus, 'rx': t.radii(size)[0], 'ry': t.radii(size)[1]} for t, name, size, menus in rooms]
    else:
        plant = instance.plant
        data['plant'] = {
            'kind': plant.kind, 'seed': plant.seed, 'stemX': plant.stem_x,
            'stemTop': plant.stem_top, 'stemFoot': plant.stem_foot,
            'branches': [points(branch_curve(b)) for b in plant.branches.order_by('pk')],
            'leaves': list(Leaf.objects.filter(branch__plant=plant).order_by('pk').values(
                'id', 'x', 'y', 'angle', 'length', 'tone', 'fold', 'pieces', 'whole')),
        }
    return data


def lit(thing, now, rooms, tunnels):
    if thing.room_id:
        return thing.room_id in rooms
    room, tunnel = place_at(thing.instance, thing.position(now) if isinstance(thing, Unit) else (thing.x, thing.y))
    return room.pk in rooms if room else bool(tunnel) and tunnel.pk in tunnels


def face(u, player, now, shas, foe, grinding):
    """What the page knows of a unit. Kept from one time to the next, unless it changes with time or with those around."""
    key = u.stamp, player.pk, shas.get(u.carrier_id), grinding
    if u.shown and u.shown[0] == key:
        return u.shown[1]
    shown = {
        'id': u.sha, 'type': u.type.slug, 'mine': u.owner_id == player.pk,
        'foreign': u.owner_id not in (None, player.pk),
        'x': round(u.x, 1), 'y': round(u.y, 1), 'heading': round(u.heading, 3),
        'path': u.path, 'speed': u.path_speed, 'departedAt': u.departed_at,
        'carrier': shas.get(u.carrier_id), 'honeydew': u.honeydew, 'ripeness': round(u.ripeness(now), 2),
        'quest': u.quest.kind if u.quest else None, 'shortcut': u.shortcut, 'grinding': grinding,
        'winged': u.winged, 'hangs': u.hangs, 'flies': u.flies, 'size': round(u.size, 2), 'eating': u.action == 'eat' and u.arrives_at is None,
        'infected': u.sick,
        'digging': u.action == 'dig' and u.arrives_at is None,
        'mashing': u.idle_until if u.action == 'mash' and u.arrives_at is None else None,   # until then
        # Share of its life, None when unharmed.
        'life': round(1 - u.wounds_at(now) / u.life, 2) if u.wounds_at(now) else None,
        'foe': foe and foe.sha,
        'strikes': (None if not foe or u.arrives_at is not None else
                    'melee' if in_contact(u, foe) else 'acid' if u.type.acid else None),
        # In the middle of a trophallaxis.
        'partner': shas.get(u.target_unit_id) if u.action in ('feed', 'meet') and u.arrives_at is None else None,
    }
    if not (u.wounds or u.drop or u.drop_rate or u.action in (*FIGHTING, 'feed', 'meet')):
        u.shown = key, shown
    return shown


def state(instance, player, now, known=None):
    """Live state of an instance, polled by its tab. `known` is the version of the explored ground that it already has."""
    units = instance.units.select_related('type', 'quest', 'room__type').order_by('pk')
    items = instance.items.exclude(type__slug='mash').select_related('type').order_by('pk')   # mash is within the fungus
    inside = instance.kind == Instance.Kind.INTERIOR
    if inside:
        lit_rooms, lit_tunnels = sight(player, instance, now)
        units = units.filter(Q(room=None) | Q(room__in=lit_rooms) | Q(owner=player))   # most of the others are in the dark
        units = [u for u in units if u.carrier_id or u.owner_id == player.pk and u.type.category == 'ant'
                 or lit(u, now, lit_rooms, lit_tunnels)]
        seen = {u.pk for u in units}
        units = [u for u in units if not u.carrier_id or u.carrier_id in seen]
        items = [i for i in items if i.carrier_id in seen
                 or not i.carrier_id and lit(i, now, lit_rooms, lit_tunnels)]
    fog = {}
    if instance.kind == Instance.Kind.EXTERIOR:
        seen, _ = Exploration.objects.get_or_create(player=player)
        around = Eyes(eyes(player, instance, now), SIGHT)
        fog = {'bushes': lookouts(player, instance), 'version': seen.version, 'lifted': player.sees_all}
        if known != seen.version:
            fog['cells'] = b64encode(seen.cells).decode()
        if not player.sees_all:
            # Things that lie on explored ground are remembered, those who move are only seen by an ant.
            units = [u for u in units if u.owner_id == player.pk or u.carrier_id or around.see(u.position(now))]
            here = {u.pk for u in units}
            units = [u for u in units if not u.carrier_id or u.carrier_id in here]
            items = [i for i in items if (i.carrier_id in here if i.carrier_id else explored(seen, instance, i.x, i.y))]
    shown = (lambda stock: math.floor(stock * 10 + 1e-6) / 10) if player.thief else int
    shas = {u.pk: u.sha for u in units}
    here = {u.pk: u for u in units}
    foes = {u.pk: here[u.target_unit_id] for u in units if u.action in FIGHTING and u.target_unit_id in here}
    seed = milled_seed(player)
    grinding = set(millers(player).filter(arrives_at=None).values_list('pk', flat=True)) if seed else set()
    return {
        'now': now,
        'stocks': {
            'sugar': shown(player.sugar), 'protein': shown(player.protein),
            'ants': player.units.filter(type__category='ant').count(),
            'brood': own_brood(player).count(),
            'winged': royals(player),
        },
        'heirless': heirless(player),
        'trial': player.trial_until,
        'resting': any(True for _ in resting(player, now)),
        'laying': [{'queen': queen.sha, 'instance': address(queen.instance), 'minutes': laying and laying.minutes, 'majors': laying.majors if laying else 0,
                    'royal': in_royal_chamber(queen)}
                   for queen in player.units.filter(type__slug__in=QUEENS).select_related('room__type', 'instance')
                   for laying in [Laying.objects.filter(queen=queen).first()]],
        'shortcuts': {ant.shortcut: {'id': ant.sha, 'instance': address(ant.instance)}
                      for ant in player.units.exclude(shortcut=None).select_related('instance')},
        'seesAll': player.sees_all,
        'fog': fog,
        'leaves': [[leaf.pk, leaf.pieces] for leaf in Leaf.objects.filter(
            branch__plant__instance=instance, pieces__lt=F('whole'))],
        'units': [face(u, player, now, shas, foes.get(u.pk), u.pk in grinding) for u in units],
        'items': [{
            'id': i.pk, 'type': i.type.slug, 'x': round(i.x, 1), 'y': round(i.y, 1),
            'heading': round(i.rotation, 3), 'carrier': shas.get(i.carrier_id),
            # Share of a dead insect that is left.
            'left': i.proteins and i.proteins / i.whole, 'size': round(i.size, 2),
            # Share of a seed that the majors have already chewed.
            'chewed': i.type.slug in PARAMS['mill'] and round(i.work / (PARAMS['mill'][i.type.slug]['major_hours'] * 3600), 3),
            'ground': bool(grinding) and i.pk == seed.pk,
        } for i in items],
        **({'garden': garden_key(instance, player, now), 'plans': plans(player, instance, now)} if instance.kind == Instance.Kind.EXTERIOR else {}),
        **({'seen': {'rooms': sorted(lit_rooms), 'tunnels': sorted(lit_tunnels)}, 'plans': plans(player, instance, now),
            # Changes with the shape of the anthill.
            'shape': str(hash((player.sees_all,) + tuple((r.pk, r.type_id, r.done, r.hollow) for r in rooms_of(instance.pk)) + tuple((t.pk, t.done) for t, *_ in tunnels_of(instance.pk))))} if inside else {}),
    }


sent = {}   # by page: number of the last answer, units and items it held, and how many changes the world had been through


def up_to_date(page, got):
    """Whether nothing has happened since the last answer to a page."""
    number, *_, news = sent.get(page, (0, 0))
    return got == number > 0 and news == memory.news


def changes(state, page, got):
    """The same state, without the units and items that the page already has: it tells the number of the last answer it received."""
    number, *known, _ = sent.pop(page, (0, {}, {}, 0))
    if got != number:
        number, known = max(got, number), ({}, {})   # an answer was lost or crossed another one, or the server has started again
    now = [{thing['id']: thing for thing in state[name]} for name in ('units', 'items')]
    sent[page] = number + 1, *now, memory.news
    if len(sent) > 200:
        del sent[next(iter(sent))]   # the page that has been silent for the longest time
    fresh = [[thing for pk, thing in things.items() if had.get(pk) is not thing and had.get(pk) != thing] for things, had in zip(now, known)]
    return state | {
        'number': number + 1, 'whole': not got or not any(known), 'units': fresh[0], 'items': fresh[1],
        'gone': [*(known[0].keys() - now[0].keys()), *(f'item-{pk}' for pk in known[1].keys() - now[1].keys())]}
