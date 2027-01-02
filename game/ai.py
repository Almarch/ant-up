"""Simulated players: each leads a colony of dark ants, from a lone queen to a stable anthill, or what a player left behind. See spec/ai.md.

One of them does what a player does: it explores, gives the example, draws plans and sets the pace of its queen. Ants do
the rest, see collective.py. It only knows what its ants have seen of the garden.
"""
import math
import random
from collections import Counter, defaultdict

from django.db.models import Q, Sum

from . import building, collective, combat, economy, fog
from ._engine import Eyes
from .geometry import branch_curve, spot_in, stalactites
from .memory import memory
from .models import Branch, Exploration, Instance, Item, Laying, Plant, Player, Quest, Room, Tunnel, Unit
from .moves import travel
from .params import PARAMS

RULES = PARAMS['ai']
Action, Kind = Unit.Action, Quest.Kind
GAME = ('small_woodlouse', 'woodlouse', 'big_woodlouse', 'firebug', 'young_firebug', 'caterpillar')   # what it hunts for food: nothing that runs faster than ants
PESTS = ('ladybird', 'ladybird_larva', 'ladybird_pupa', 'caterpillar')   # and what it hunts anyway
CRADLES = {'egg': 'nursery', 'larva': 'nursery', 'cocoon': 'hatchery'}
thoughts = {}                # player -> last turn at which it thought
errands = defaultdict(dict)  # player -> ant -> (instance, spot, action, target): where it leads her, through several openings


def play(now):
    for player in Player.objects.filter(ai=True):
        turn = (now + player.pk) // RULES['think_seconds']   # not all of them at once
        if thoughts.get(player.pk) != turn:
            thoughts[player.pk] = turn
            Mind(player, now).think()


class Mind:
    """What a simulated player has in front of it at some moment."""

    def __init__(self, player, now):
        self.player, self.now = player, now
        self.garden = building.floor(0)
        self.ants = list(player.units.filter(type__category='ant'))
        self.queen = next((ant for ant in self.ants if ant.type.slug == 'queen'), None)
        self.rooms = list(Room.objects.filter(owner=player).select_related('type', 'becomes', 'instance').order_by('pk'))
        self.seen = Exploration.objects.get_or_create(player=player)[0]
        self.errands = errands[player.pk]
        self.herds = defaultdict(Counter)   # instance of a plant -> branch -> aphids
        for aphid in Unit.objects.filter(type__category='aphid', carrier=None, branch__isnull=False):
            self.herds[aphid.instance_id][aphid.branch_id] += 1
        exits = [room for room in self.rooms if room.type.slug == 'stairs_up' and room.instance.level == -1 and room.done]
        self.home = (exits[0].x, exits[0].y) if exits else self.camp()
        self.size = len(self.ants)
        self.orders = 2 + self.size // 50   # of each kind, every time it thinks

    def think(self):
        if not any(ant.type.slug in ('queen', 'worker', 'major') for ant in self.ants):
            return   # it only knows dark ants
        if not self.rooms:
            if self.queen and (self.queen.arrives_at is None or collective.strolling(self.queen)):
                self.settle_down()
            return
        self.lead()
        self.lay()
        self.carry()
        self.build()
        self.hang()
        self.spread()
        self.hunt()
        self.share_work()
        self.explore()

    # ------------------------------------------------------------ what it knows

    def camp(self):
        """Where a queen without any anthill looks around: the herd she left nearby, or where she stands."""
        if not self.queen:
            return 0, 0
        bush = Plant.objects.filter(instance=self.queen.instance).first()
        here = (bush.x, bush.y) if bush else self.queen.position(self.now)
        herds = [] if self.queen.cargo else [(plant.x, plant.y) for plant in Plant.objects.filter(instance__in=self.herds) if self.knows(plant.x, plant.y)]
        return min(herds, key=lambda spot: math.dist(spot, here), default=here)

    def knows(self, x, y):
        return fog.explored(self.seen, self.garden, x, y)

    def far(self, x, y):
        return math.dist((x, y), self.home)

    def bushes(self):
        """Those it has seen around its home, the closest first, without the deadly ones."""
        deadly = {*Unit.objects.filter(type__slug__in=('mantis', 'zombie_worker')).values_list('instance', flat=True)}
        return sorted((bush for bush in memory.kept('bushes', lambda: [*Plant.objects.filter(kind='bush').select_related('instance')], Plant, Instance)
                       if bush.instance_id not in deadly and self.far(bush.x, bush.y) < RULES['territory'] and self.knows(bush.x, bush.y)),
                      key=lambda bush: self.far(bush.x, bush.y))

    def unknown(self, here):
        """Somewhere in the fog, as close as possible. None when it has seen all its territory."""
        for reach in (2000, 4000, 8000):
            turns = [(random.uniform(0, math.tau), random.uniform(reach / 2, reach)) for _ in range(20)]
            spots = [(here[0] + math.cos(a) * d, here[1] + math.sin(a) * d) for a, d in turns]
            spots = [(x, y) for x, y in spots if 500 < x < self.garden.width - 500 and 500 < y < self.garden.height - 500
                     and self.far(x, y) < RULES['territory'] and not self.knows(x, y)]
            if spots:
                return min(spots, key=lambda spot: self.far(*spot))
        return None

    def own(self, slug, done=True):
        return [room for room in self.rooms if (room.becomes or room.type).slug == slug and (not done or room.done and not room.becomes)]

    # ------------------------------------------------------------ leading ants

    def pick(self, instance, spot, slugs=('worker', 'major'), anyone=False):
        """The closest ant that it can lead: one without any real work, unless anyone will do."""
        ready = [ant for ant in self.ants if ant.action in ('', Action.SIP) and not ant.pending and not ant.hangs and ant.type.slug in slugs and ant.id not in self.errands
                 and (anyone or not ant.quest_id or ant.quest.neutral) and not ant.sick]
        depths = {ant.instance_id: ant for ant in ready}
        depths = {pk: abs(ant.instance.level - instance.level) if pk != instance.pk else -1 for pk, ant in depths.items()}
        levels = [depths[ant.instance_id] for ant in ready]
        for least in sorted({*levels}):   # only as many as it takes: this is asked for each ant it leads
            near = [ant for ant, far in zip(ready, levels) if far == least and not ant.cargo]
            if near:
                return min(near, key=lambda ant: math.dist(ant.position(self.now), spot))
        return None

    def loads(self):
        """The ants that wait with brood or an aphid in their mandibles, and what it is."""
        return [(ant, ant.cargo) for ant in self.ants if ant.type.slug in ('worker', 'major') and ant.pk not in self.errands and not ant.action and isinstance(ant.cargo, Unit)]

    def send(self, ant, instance, spot, action='', target=None):
        """Lead an ant somewhere, however many openings there are on the way."""
        ant.quest, ant.pending, ant.strays, ant.stage = None, None, False, 0
        if not travel(ant, self.now, instance, spot, action, target):
            self.errands.pop(ant.pk, None)
            ant.save()
        elif ant.destination_id:
            self.errands[ant.pk] = instance, spot, action, target and target.pk
        else:
            self.errands.pop(ant.pk, None)   # the last leg

    def lead(self):
        """The next leg of those on an errand, that follow nobody else."""
        ants = {ant.pk: ant for ant in self.ants}
        for pk, (instance, spot, action, target) in list(self.errands.items()):
            ant, thing = ants.get(pk), target and memory.find(Unit, target)
            if not ant or target and (not thing or thing.carrier_id):
                del self.errands[pk]
            elif ant.quest or ant.arrives_at is None and not ant.action or collective.strolling(ant):
                self.send(ant, thing.instance if thing else instance, thing.position(self.now) if thing else spot, action, thing)

    def show(self, ant, quest):
        """Give the example."""
        ant.quest, ant.pending, ant.strays, ant.stage = quest, None, False, 0
        if not collective.work(ant, self.now):
            ant.quest = None
            ant.save()

    # ------------------------------------------------------------ alone

    def settle_down(self):
        """The queen leaves her aphid in a bush, then looks for a lair. Nothing tells her whether a spider lives there."""
        queen = self.queen
        if queen.cargo:
            if queen.instance.kind == Instance.Kind.PLANT:
                travel(queen, self.now, queen.instance, self.meadow(queen.instance_id), Action.DROP)
                return
            bush = next(iter(self.bushes()), None)
            if bush and travel(queen, self.now, bush.instance, (bush.stem_x, bush.stem_foot)):
                return
        else:
            exits = [room for room in building.floor(-1).rooms.filter(type__slug='stairs_up', owner=None).select_related('type', 'instance') if self.knows(room.x, room.y)]
            for exit in sorted(exits, key=lambda room: self.far(room.x, room.y)):
                lair = (building.way_in(exit) or [None])[0]
                if lair and lair.type.slug == 'spider_lair' and travel(queen, self.now, lair.instance, (lair.x, lair.y)):
                    return
        if queen.instance != self.garden:   # she has to see where she is first
            travel(queen, self.now, self.garden, None)
        elif spot := self.unknown(queen.position(self.now)):
            travel(queen, self.now, self.garden, spot)

    def meadow(self, instance):
        """The middle of the richest branch of a plant without any aphid."""
        free = Branch.objects.filter(plant__instance=instance).exclude(pk__in=self.herds[instance]).annotate(light=Sum('leaves__pieces')).order_by('-light').first()
        line = free and branch_curve(free)
        return line and line[len(line) // 2]

    # ------------------------------------------------------------ the queen and her brood

    def lay(self):
        """As fast as proteins allow, until the colony is large enough."""
        queen = self.queen
        if not queen:
            return
        chamber = next(iter(self.own('royal_chamber')), None)
        if chamber and queen.room != chamber and queen.pk not in self.errands and not queen.action and (queen.arrives_at is None or collective.strolling(queen)):
            self.send(queen, chamber.instance, spot_in(chamber))
        brood = list(self.player.units.filter(type__category='brood'))
        meals = sum((economy.larva_seconds(young.caste) - (0 if young.type.slug == 'egg' else young.fed_until)) / 60 / PARAMS['brood']['meal_minutes'] for young in brood)
        laying = Laying.objects.filter(queen=queen).first() or Laying(queen=queen)
        most = RULES['population'] if laying.minutes else RULES['population'] - RULES['slack']
        fed = self.player.protein - meals > PARAMS['laying']['ants_per_winged'] / 10 and self.player.sugar > self.size / PARAMS['food']['hours_per_sugar_per_ant']
        minutes = RULES['minutes_between_eggs'] if fed and self.size + len(brood) < most else None
        majors = RULES['majors'] if economy.in_royal_chamber(queen) else 0
        if (laying.minutes, laying.majors) != (minutes, majors):
            laying.next_at = max(self.now, laying.next_at)
            laying.minutes, laying.majors = minutes, majors
            laying.save()

    def carry(self):
        """Brood goes to the rooms made for it, as long as they are not full."""
        places = {slug: [room for room in self.own(slug) if room.units.filter(type__category='brood').count() < PARAMS['brood']['places'][room.size]]
                  for slug in {*CRADLES.values()}}
        for ant, load in self.loads():
            if load.type.slug in CRADLES:
                rooms = places[CRADLES[load.type.slug]] or [room for room in self.rooms if room.done and not room.type.passage]
                room = min(rooms, key=lambda room: abs(room.instance.level - ant.instance.level))
                self.send(ant, room.instance, spot_in(room), Action.DROP)
        fetched = {*self.player.units.filter(target_unit__isnull=False).values_list('target_unit', flat=True), *(target for *_, target in self.errands.values())}
        astray = [young for young in self.player.units.filter(type__slug__in=CRADLES, carrier=None) if young.pk not in fetched
                  and places[CRADLES[young.type.slug]] and not (young.room and young.room.type.slug == CRADLES[young.type.slug])]
        for young in astray[:self.orders]:
            if ant := self.pick(young.instance, (young.x, young.y)):
                self.send(ant, young.instance, (young.x, young.y), Action.GRAB, young)

    # ------------------------------------------------------------ the anthill

    def build(self):
        self.sites = [*(room for room in self.rooms if building.unfinished(room) and not room.type.passage),
                      *Tunnel.objects.filter(Q(done=False) | Q(filling=True), owner=self.player).select_related('room_a__type', 'room_b__type')]
        if sum(isinstance(site, Room) for site in self.sites) + sum(room.type.stairs and not room.done for room in self.rooms) > self.size // RULES['ants_per_site']:
            return
        lair = next((room for room in self.rooms if room.type.slug == 'spider_lair' and not room.becomes), None)
        if lair and self.size >= RULES['rooms']['hatchery']:
            building.sketch_room(self.player, lair.instance, 'hatchery', lair.x, lair.y)
            return
        name, level = self.next_room()
        if name and not any(site in self.sites and site.hollow for site in self.own(name.split('_big')[0], done=False)):
            for above in range(-1, level, -1):   # a way down first
                stairs = [room for room in self.rooms if room.type.slug == 'stairs_down' and room.instance.level == above]
                if not stairs:
                    name, level = 'stairs_down', above
                    break
                if not any(room.done for room in stairs):
                    return
            self.place(name, building.floor(level))
        elif not self.sites and self.size >= RULES['rooms']['nursery']:
            self.shortcut()

    def next_room(self):
        """What the colony needs most, and on which floor: each room where it works best."""
        deep = random.choice((-2, -3))
        first = {'granary': ('granary_small', -1), 'honeypot_hall': ('honeypot_hall_small', -1), 'fungus_garden': ('fungus_garden', -3),
                 'nursery': ('nursery', -3), 'royal_chamber': ('royal_chamber', deep), 'mill': ('mill', -1), 'princely_chamber': ('princely_chamber', deep)}
        for slug, plan in first.items():
            if self.size >= RULES['rooms'][slug] and not self.own(slug, done=False):
                return plan
        if self.size < max(RULES['rooms'].values()):
            return None, 0
        places = lambda slug: sum(PARAMS['brood']['places'][room.size] for room in self.own(slug, done=False))
        brood = Counter(CRADLES.get(slug) for slug in self.player.units.filter(type__category='brood').values_list('type__slug', flat=True))
        pots = sum(PARAMS['storage']['honeypots'][room.size] for room in self.own('honeypot_hall', done=False))
        exits = [room for room in self.own('stairs_up', done=False) if room.instance.level == -1]
        shafts = Counter(room.instance.level for room in self.own('stairs_down', done=False))
        sugar, protein = economy.storage(self.player)
        for needed, plan in (
                (pots * PARAMS['storage']['sugar']['honeypot'] < self.size * RULES['sugar_per_ant'] - PARAMS['storage']['sugar']['queen'], ('honeypot_hall_big', -1)),
                (len(exits) <= self.size // RULES['ants_per_exit'], ('stairs_up', -1)),
                (shafts[-1] <= self.size // RULES['ants_per_exit'], ('stairs_down', -1)),
                (shafts[-2] <= self.size // RULES['ants_per_exit'], ('stairs_down', -2)),
                (brood['nursery'] > places('nursery'), ('nursery_big', -3)),
                (brood['hatchery'] > places('hatchery'), ('hatchery_big', -1)),
                (self.player.protein > .8 * protein and len(self.own('granary', done=False)) <= 1 + self.size // RULES['ants_per_granary'], ('granary_big', deep))):
            if needed:
                return plan
        return None, 0

    def place(self, name, floor):
        """Draw a room somewhere around the others, and the gallery that leads there."""
        slug, size = building.design(name)
        hollows = [room for room in self.rooms if room.instance_id == floor.pk and room.done]
        for _ in range(30):
            near = min(random.choices(hollows, k=2), key=lambda room: self.far(room.x, room.y))
            reach = near.rx + PARAMS['building']['sizes'][size][0] * (not slug.startswith('stairs')) + random.uniform(200, 700)
            a = random.uniform(0, math.tau)
            try:
                alone = building.sketch_room(self.player, floor, name, near.x + math.cos(a) * reach, near.y + math.sin(a) * reach)
            except building.Impossible:
                continue
            if not alone:   # stairs, in a gallery
                return
            room = Room.objects.filter(owner=self.player, instance=floor).latest('pk')
            if self.dig_to(near, room):
                return
            building.remove(room, self.now)

    def dig_to(self, a, b):
        """Draw a gallery with one or two bends between two places. Whether there was room for it."""
        gap = math.dist((a.x, a.y), (b.x, b.y))
        ux, uy = (b.x - a.x) / gap, (b.y - a.y) / gap
        wall_a, wall_b = (1 / math.hypot(ux / room.rx, uy / room.ry) for room in (a, b))
        for _ in range(12):
            side, bends = random.choice((-1, 1)) * random.uniform(.15, .45) * gap, random.choice(((.5,), (.25, .75)))
            path = [(a.x, a.y)]
            for i, share in enumerate(bends):
                along, aside = wall_a + (gap - wall_a - wall_b) * share, side * (-1) ** i
                path.append((a.x + ux * along - uy * aside, a.y + uy * along + ux * aside))
            try:
                building.sketch_tunnel(self.player, a.instance, [*path, (b.x, b.y)], self.now)
                return True
            except building.Impossible:
                continue
        return False

    def shortcut(self):
        """One more gallery, between two rooms that none links: an anthill is a maze."""
        floors = defaultdict(list)
        for room in self.rooms:
            if room.done and room.type.slug != 'crossing':
                floors[room.instance_id].append(room)
        rooms = random.choice([*floors.values()])
        tunnels = Tunnel.objects.filter(owner=self.player, room_a__in=rooms, room_b__in=rooms)
        if len(rooms) < 3 or tunnels.count() >= RULES['galleries_per_room'] * len(rooms):
            return
        linked = {frozenset(pair) for pair in tunnels.values_list('room_a', 'room_b')}
        pairs = [(a, b) for a in rooms for b in rooms if a.pk < b.pk and frozenset((a.pk, b.pk)) not in linked]
        for a, b in sorted(pairs, key=lambda pair: math.dist((pair[0].x, pair[0].y), (pair[1].x, pair[1].y)))[:5]:
            if self.dig_to(a, b):
                return

    def hang(self):
        """Workers are sent to the honeypot halls, where they wait to become honeypots."""
        waiting = [ant for ant in self.ants if ant.hangs]
        taken = [(ant.x, ant.y) for ant in waiting] + [ant.path[-1] for ant in self.ants if ant.path] + [spot for _, spot, *_ in self.errands.values()]
        free = [(room, tip) for room in self.own('honeypot_hall') for _, tip in stalactites(room) if all(math.dist(tip, spot) > 5 for spot in taken)]
        on_their_way = sum(any(math.dist(tip, spot) < 5 for spot in taken) for room in self.own('honeypot_hall') for _, tip in stalactites(room))
        if free and on_their_way < self.size * RULES['honeypots']:
            room, tip = free[0]
            if ant := self.pick(room.instance, tip, ('worker',)):
                self.send(ant, room.instance, tip)

    # ------------------------------------------------------------ the garden

    def spread(self):
        """Aphids are moved to new branches, then to new bushes: the herd must outlive any ladybird."""
        bushes = self.bushes()
        grazed = [bush for bush in bushes if self.herds.get(bush.instance_id)]
        wanted = 2 + self.size // RULES['ants_per_branch']
        for ant, load in self.loads():
            if load.type.category == 'aphid':
                roomy = [bush for bush in bushes if len(self.herds.get(bush.instance_id, ())) < RULES['branches_per_bush']]
                new = [bush for bush in roomy if bush not in grazed]
                here = [bush for bush in roomy if bush.instance_id == ant.instance_id]
                bush = next(iter((new if len(grazed) < RULES['least_bushes'] and sum(map(len, self.herds.values())) > 2 else here) or roomy or bushes), None)
                if bush and (spot := self.meadow(bush.instance_id)):
                    self.send(ant, bush.instance, spot, Action.DROP)
        moved = [thing for ant in self.ants for thing in (ant.cargo, ant.action == Action.GRAB and ant.target_unit) if isinstance(thing, Unit) and thing.type.category == 'aphid']
        if len(moved) > self.size // 200 or sum(len(self.herds[bush.instance_id]) for bush in grazed) >= wanted and len(grazed) >= min(RULES['least_bushes'], len(bushes)):
            return
        crowds = [(count, bush, branch) for bush in grazed for branch, count in self.herds[bush.instance_id].items() if count > 2]
        if crowds:
            _, bush, branch = max(crowds, key=lambda crowd: crowd[0])
            aphid = Unit.objects.filter(branch=branch, type__slug='aphid', carrier=None).first()
            if aphid and (ant := self.pick(bush.instance, (aphid.x, aphid.y), anyone=True)):
                self.send(ant, bush.instance, (aphid.x, aphid.y), Action.GRAB, aphid)

    def hunt(self):
        """The first proteins of a colony, and later what eats its herd and its leaves. Its own sick ants too, before they climb a bush. Never another colony."""
        rooms, harmful = {room.pk for room in self.rooms}, [*(ant for ant in self.ants if ant.sick)]
        preys = Unit.objects.filter(type__slug__in=(*PESTS, *GAME), carrier=None, flies=False)
        harmful += preys.filter(Q(type__slug__in=PESTS, instance__in=[*self.herds]) | Q(type__slug__in=PESTS, room__in=rooms))
        game = []
        if self.own('granary') and self.player.protein < .9 * economy.storage(self.player)[1]:
            eyes = Eyes(fog.eyes(self.player, self.garden, self.now), fog.SIGHT)
            game = [prey for prey in preys.filter(Q(instance=self.garden) | Q(room__in=rooms)) if prey.room_id or
                    self.far(*prey.position(self.now)) < RULES['hunting_ground'] and eyes.see(prey.position(self.now))]
            game.sort(key=lambda prey: (prey.room_id is None, self.far(*prey.position(self.now))))
        hunted = {ant.target_unit_id for ant in self.ants if ant.action in combat.FIGHTING}
        harmful.sort(key=lambda prey: prey.room_id is None)
        for prey in [prey for prey in harmful + game if prey.pk not in hunted][:1 + self.size // 50]:
            here = prey.position(self.now)
            least = 2 + int(prey.life) // 10 if prey.melee else 3
            able = [ant for ant in self.ants if ant.type.slug in ('worker', 'major') and ant != prey and not ant.sick and not ant.hangs and not ant.cargo and ant.action not in combat.FIGHTING]
            pack = sorted((ant for ant in able if ant.instance_id == prey.instance_id and (ant.instance.level == 1 or math.dist(ant.position(self.now), here) < PARAMS['fog']['sight'])),
                          key=lambda ant: math.dist(ant.position(self.now), here))
            if len(pack) >= min(least, len(able)) and (len(pack) >= 2 or not prey.melee):
                for ant in pack[:least + 2]:
                    self.errands.pop(ant.pk, None)
                    combat.engage(ant, prey, self.now, Action.HUNT)
                    ant.save()
            else:
                coming = sum(instance == prey.instance and not action for instance, _, action, _ in self.errands.values())
                for _ in range(least - len(pack) - coming):   # they gather around it first
                    if ant := self.pick(prey.instance, here):
                        self.send(ant, prey.instance, here)

    def explore(self):
        outside = sum(instance == self.garden and not action for instance, _, action, _ in self.errands.values()) + sum(
            ant.instance == self.garden and ant.arrives_at is not None and not ant.quest and not ant.destination_id and not collective.strolling(ant) for ant in self.ants)
        if self.size >= RULES['rooms']['honeypot_hall'] and outside <= self.size // 200 and (spot := self.unknown(self.home)):
            if ant := self.pick(self.garden, spot, ('worker',)):
                self.send(ant, self.garden, spot)

    # ------------------------------------------------------------ work

    def share_work(self):
        """Give the example of whatever too few ants do."""
        busy = Counter(ant.quest.kind for ant in self.ants if ant.quest)
        hands = sum(ant.type.can_carry and not ant.hangs for ant in self.ants) - 1
        sugar, protein = economy.storage(self.player)
        short = self.player.protein < .9 * protein
        seeds = Item.objects.filter(room__in=[room.pk for room in self.own('mill')], type__slug__in=PARAMS['mill'], carrier=None).count()
        shares = {
            Kind.HONEYDEW: (RULES['shares']['honeydew'] if self.player.sugar < .8 * sugar else RULES['shares']['honeydew'] / 3, self.milking),
            Kind.DIG: (RULES['shares']['dig'] * bool(self.sites), self.digging),
            Kind.CARCASS: (RULES['shares']['carcass'] * (short and bool(self.own('granary'))), self.carving),
            Kind.LEAVES: (RULES['shares']['leaves'] * (short and bool(self.own('fungus_garden'))), self.cutting),
            Kind.SEEDS: (RULES['shares']['seeds'] * (short and bool(self.own('mill')) and seeds < 20), self.gathering),
            Kind.MILL: (RULES['shares']['mill'] * (short and bool(seeds)), self.grinding)}
        for kind, (share, quest_of) in shares.items():
            few = min(self.orders, math.ceil(share * hands) - busy[kind])
            quest = few > 0 and quest_of()
            for _ in range(few if quest else 0):
                place = quest.instance
                ant = self.pick(place, (quest.x or 0, quest.y or 0), ('major',) if kind == Kind.MILL else ('worker', 'major') if kind == Kind.DIG else ('worker',))
                if not ant:
                    break
                self.show(ant, quest)

    def milking(self):
        """The herd with the fewest collectors for its size."""
        crews = Counter(ant.quest.instance_id for ant in self.ants if ant.quest and ant.quest.kind == Kind.HONEYDEW)
        herds = [bush for bush in self.bushes() if self.herds.get(bush.instance_id)]
        bush = min(herds, key=lambda bush: crews[bush.instance_id] / len(self.herds[bush.instance_id]), default=None)
        return bush and Quest.objects.get_or_create(kind=Kind.HONEYDEW, instance=bush.instance, room=None)[0]

    def digging(self):
        for site in random.sample(self.sites, len(self.sites)):
            spot = (site.x, site.y) if isinstance(site, Room) else site.line[len(site.line) // 2]
            try:
                return building.dig_quest(self.player, site.instance, spot)
            except building.Impossible:
                continue
        return None

    def carving(self):
        rooms = {room.pk for room in self.rooms}
        dead = [item for item in Item.objects.filter(proteins__gt=0, carrier=None) if item.room_id in rooms or item.instance_id in self.herds
                or item.instance == self.garden and self.far(item.x, item.y) < RULES['territory'] / 2 and self.knows(item.x, item.y)]
        item = min(dead, key=lambda item: self.far(item.x, item.y) if item.instance == self.garden else 0, default=None)
        return item and Quest.objects.get_or_create(kind=Kind.CARCASS, instance=item.instance, x=item.x, y=item.y)[0]

    def cutting(self):
        """The richest branch of a bush without any herd, among the closest that are not too gnawed."""
        bushes = self.bushes()
        for bush in sorted(bushes, key=lambda bush: bool(self.herds.get(bush.instance_id))):
            branches = Branch.objects.filter(plant=bush).exclude(pk__in=self.herds.get(bush.instance_id, ())).annotate(left=Sum('leaves__pieces'), whole=Sum('leaves__whole'))
            rich = [branch for branch in branches if branch.left > RULES['leaves_left'] * branch.whole]
            if rich:
                return Quest.objects.get_or_create(kind=Kind.LEAVES, instance=bush.instance, branch=max(rich, key=lambda branch: branch.left))[0]
        return None

    def gathering(self):
        seeds = [seed for seed in Item.objects.filter(instance=self.garden, type__slug__in=PARAMS['mill'], carrier=None)
                 if self.far(seed.x, seed.y) < RULES['territory'] and self.knows(seed.x, seed.y)]
        seed = min(seeds, key=lambda seed: self.far(seed.x, seed.y), default=None)
        return seed and Quest.objects.get_or_create(kind=Kind.SEEDS, instance=self.garden, x=seed.x, y=seed.y)[0]

    def grinding(self):
        quest = Quest.objects.filter(kind=Kind.MILL, room__owner=self.player).first()
        mill = self.own('mill')[0]
        return quest or Quest.objects.create(kind=Kind.MILL, instance=mill.instance, room=mill, x=mill.x, y=mill.y)
