"""Who plays: how a colony enters the game and leaves it, and the token that tells who leads it. See spec/players.md."""
import math
import random
import secrets
from hashlib import sha256

from django.db.models import Q

from . import economy, population
from .geometry import room_at
from .memory import memory
from .models import QUEENS, Clock, Epitaph, Instance, Magic, Player, Room, Tunnel, Unit, UnitType
from .params import PARAMS

RULES = PARAMS['players']
QUEEN = {'dark': 'queen', 'amazon': 'amazon_queen', 'thief': 'thief_queen'}


# ---------------------------------------------------------------- places

def playing():
    """The colonies that count: somebody leads them, and they have a royal left."""
    return [player for player in Player.objects.all() if (player.ai or player.token) and economy.royals(player)]


def refusal(species):
    """Why nobody can start with that species now, or an empty text."""
    there = playing()
    parasites = sum(player.parasite for player in there)
    if len(there) >= RULES['most'] or not Clock.objects.get(pk=1).open:
        return 'The garden is full. A place opens as soon as a colony falls.'
    if species != 'dark' and (parasites + 1) * RULES['dark_ants_per_parasite'] > len(there) - parasites:
        return 'Too many parasites for so few dark ants. Come back later, or feed them yourself.'
    return ''


def keep(now):
    """Players who have lost all their royals, who stay away or who never start, lose their colony. AIs fill the empty places."""
    for player in Player.objects.all():
        if player.trial_until and now > player.trial_until:
            Unit.objects.filter(Q(owner=player) | Q(carrier__owner=player)).delete()
            Epitaph.objects.create(token=player.token, text='Your queen has waited too long for her first order, and left.')
            player.token, player.trial_until = '', None
        elif player.token and (not economy.royals(player) or now - player.seen_at > RULES['days_away'] * population.DAY):
            if economy.royals(player):
                Epitaph.objects.update_or_create(token=player.token, defaults={'text': f'Nobody has come to see it for {RULES["days_away"]} days.'})
            else:   # unless something has killed it
                Epitaph.objects.get_or_create(token=player.token, defaults={'text': 'Your last royal has fled the royal chamber.'})
            player.token, player.ai = '', not player.parasite
            player.save()
        if not player.token and not any(things.filter(owner=player).exists() for things in (Unit.objects, Room.objects, Tunnel.objects)):
            player.delete()
    if Clock.objects.get(pk=1).open:
        for _ in range(RULES['least'] - len(playing())):
            arrive('dark', now)


# ---------------------------------------------------------------- tokens

def digest(token):
    return sha256(token.encode()).hexdigest()


def led_by(token):
    return Player.objects.filter(token=digest(token)).first() if token else None


def epitaph(token):
    """What ended the colony of a token, or an empty text."""
    return Epitaph.objects.filter(token=digest(token)).values_list('text', flat=True).first() or ''


@memory.undoable
def enter(species, now, token=None):
    """A new player, on trial unless the token is a magic one. Returns the token, of which only the digest is kept."""
    trial = None if token else now + RULES['enter_within_seconds']
    token = token or secrets.token_urlsafe(18)
    arrive(species, now, digest(token), trial)
    return token


def log_in(token, now):
    """Whether it opens a colony. A magic one starts it the first time."""
    magic = Magic.objects.filter(token=digest(token)).first()
    if magic:
        enter(magic.species, now, token)
        magic.delete()
    return led_by(token) is not None


# ---------------------------------------------------------------- arrival

def arrive(species, now, token='', trial=None):
    """A queen lands somewhere, with what she holds. Without a token, an AI leads her."""
    garden = Instance.objects.get(kind=Instance.Kind.EXTERIOR)
    x, y = birthplace(garden, species, now)
    thief = species == 'thief'
    stores = {'sugar': PARAMS['thief']['start_sugar']} if thief else PARAMS['start']
    player = Player.objects.create(name=f'{species} {secrets.token_hex(4)}', ai=not token, token=token, arrived_at=now, seen_at=now, trial_until=trial, thief=thief, amazon=species == 'amazon', **stores)

    def land(slug, x, y, **fields):
        return Unit.objects.create(type=UnitType.objects.get(slug=slug), instance=garden, x=x, y=y, heading=random.uniform(-math.pi, math.pi), **fields)
    queen = land(QUEEN[species], x, y, owner=player, winged=True)
    if thief:
        for side in range(PARAMS['thief']['start_workers']):
            land('thief_worker', x - 45 + 90 * side, y, owner=player)
    if species != 'amazon':
        baby = 'small_baby_mealybug' if thief else 'small_baby_aphid'
        land(baby, x, y, carrier=queen, grows_at=economy.next_stage(baby, now))
    if species == 'dark':
        surround(garden, (x, y), now)
    return player


def birthplace(garden, species, now):
    """Anywhere, out of sight. A dark ant gets a bush nearby, and some room between her and the others."""
    homes = [(unit.x, unit.y) for unit in Unit.objects.filter(type__slug__in=QUEENS)]
    homes += Room.objects.filter(owner__isnull=False, type__slug='stairs_up').values_list('x', 'y')
    bushes, pits = garden.plants.filter(kind='bush').values_list('x', 'y'), garden.antlions.values_list('x', 'y')
    gap = lambda spot, others: min((math.dist(spot, other) for other in others), default=math.inf)
    edge = RULES['lairs_within'][1]
    spots = []
    while len(spots) < 30:
        spot = population.clearing(garden, 100, now)
        if spot and gap(spot, pits) > RULES['pit_gap'] and (species != 'dark' or gap(spot, bushes) < RULES['bush_within'] and edge < spot[0] < garden.width - edge and edge < spot[1] < garden.height - edge):
            if species != 'dark' or gap(spot, homes) > RULES['gap']:
                return spot
            spots.append(spot)
    return max(spots, key=lambda spot: gap(spot, homes))


def surround(garden, spot, now):
    """Three lairs within reach at least, one of which is empty. A new one holds a spider when none does yet."""
    near, far = RULES['lairs_within']
    lairs = [lair for lair in Room.objects.filter(owner=None, type__slug='spider_lair') if math.dist((lair.x, lair.y), spot) < far]
    spiders = [lair.units.filter(type__slug='spider').exists() for lair in lairs]
    for _ in range(100):
        if len(spiders) >= RULES['lairs'] and not all(spiders):
            return
        burrow = population.clearing(garden, 50, now, around=(spot, near, far))
        if burrow and population.open_lair(garden, burrow, not any(spiders), now):
            spiders.append(not any(spiders))
