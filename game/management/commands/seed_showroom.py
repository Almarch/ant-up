"""Fill the database with the show room: every room type, each with its own ants."""
import math
import random
import time

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from game import population
from game.building import design
from game.economy import larva_seconds, next_stage, share_out
from game.geometry import branch_curve, corridor, exterior_network, forget, interior_network, quadratic, room_at, roots, stalactites
from game.memory import memory
from game.models import (
    DEEPEST, WINGED, Antlion, Branch, Clock, Instance, Item, ItemType, Leaf, Plant, Player, Portal, Quest, Rock, Room, RoomType, Tunnel, Unit,
    UnitType,
)
from game.params import PARAMS
from game.players import digest
from game.wildlife import bloom

TOKEN = 'showroom'   # opens its colony
WIDTH, HEIGHT = 12000, 7000   # shared by the exterior and the interior, which overlap exactly
NEST = (4000, 1960)
AMAZON_NEST = (10500, 5000)   # far away: with the spiders, the bosses of the garden
# Opening and middle of each lair, its size, and whether a spider lives there. They all look the same from the garden.
LAIRS = [((7300, 1100), (7480, 1720), 'big', True), ((6600, 4950), (6420, 5580), 'medium', True), ((1250, 4900), (1480, 5520), 'small', True),
         ((9400, 2700), (9250, 3330), 'big', False), ((1300, 850), (1500, 1450), 'medium', False), ((4150, 5000), (4330, 5620), 'small', False)]

UNIT_TYPES = [
    # slug, name, category, wanders, can_carry, carriable
    ('worker', 'Worker', 'ant', True, True, False),
    ('major', 'Major', 'ant', True, True, False),
    ('honeypot', 'Honeypot', 'ant', False, False, False),
    ('queen', 'Queen', 'ant', True, False, False),
    ('princess', 'Princess', 'ant', True, False, False),
    ('prince', 'Prince', 'ant', True, False, False),
    ('egg', 'Egg', 'brood', False, False, True),
    ('larva', 'Larva', 'brood', False, False, True),
    ('cocoon', 'Cocoon', 'brood', False, False, True),
    ('aphid', 'Aphid', 'aphid', False, False, True),
    ('baby_aphid', 'Big baby aphid', 'aphid', False, False, True),
    ('small_baby_aphid', 'Small baby aphid', 'aphid', False, False, True),
    ('spider', 'Spider', 'spider', True, False, False),
    ('ladybird_egg', 'Ladybird egg', 'insect', False, False, False),
    ('ladybird_larva', 'Ladybird larva', 'insect', True, False, False),
    ('ladybird_pupa', 'Ladybird pupa', 'insect', False, False, False),
    ('ladybird', 'Ladybird', 'insect', True, False, False),
    ('grasshopper', 'Grasshopper', 'insect', True, False, False),
    ('small_woodlouse', 'Small woodlouse', 'insect', True, False, False),
    ('woodlouse', 'Woodlouse', 'insect', True, False, False),
    ('big_woodlouse', 'Big woodlouse', 'insect', True, False, False),
    ('caterpillar_egg', 'Caterpillar egg', 'insect', False, False, False),
    ('caterpillar', 'Caterpillar', 'insect', True, False, False),
    ('caterpillar_pupa', 'Chrysalis', 'insect', False, False, False),
    ('mantis', 'Praying mantis', 'insect', True, False, False),
    ('butterfly', 'Butterfly', 'insect', True, False, False),
    ('firebug', 'Firebug', 'insect', True, False, False),
    ('young_firebug', 'Young firebug', 'insect', True, False, False),
    ('baby_firebug', 'Baby firebug', 'insect', True, False, False),
    ('springtail', 'Springtail', 'insect', True, False, False),
    ('silverfish', 'Silverfish', 'insect', True, False, False),
    ('zombie_worker', 'Zombie fungus', 'fungus', False, False, False),
    ('amazon_worker', 'Amazon worker', 'ant', True, True, False),
    ('amazon_queen', 'Amazon queen', 'ant', True, True, False),
    ('amazon_princess', 'Amazon princess', 'ant', True, False, False),
    ('amazon_prince', 'Amazon prince', 'ant', True, False, False),
    ('amazon_egg', 'Amazon egg', 'brood', False, False, True),
    ('amazon_larva', 'Amazon larva', 'brood', False, False, True),
    ('amazon_cocoon', 'Amazon cocoon', 'brood', False, False, True),
    ('thief_worker', 'Thief worker', 'ant', True, True, False),
    ('thief_queen', 'Thief queen', 'ant', True, False, False),
    ('thief_egg', 'Thief egg', 'brood', False, False, True),
    ('thief_larva', 'Thief larva', 'brood', False, False, True),
    ('thief_pupa', 'Thief pupa', 'brood', False, False, True),
    ('mealybug', 'Root mealybug', 'aphid', False, False, True),
    ('baby_mealybug', 'Young root mealybug', 'aphid', False, False, True),
    ('small_baby_mealybug', 'Baby root mealybug', 'aphid', False, False, True),
]
ROOM_TYPES = [
    # slug, name, side_view, passage
    ('stairs_up', 'Stairs up', False, True),
    ('stairs_down', 'Stairs down', False, True),
    ('crossing', 'Crossing', False, True),
    ('royal_chamber', 'Royal chamber', False, False),
    ('nursery', 'Nursery', False, False),
    ('hatchery', 'Hatchery', False, False),
    ('princely_chamber', 'Princely chamber', False, False),
    ('granary', 'Granary', False, False),
    ('honeypot_hall', 'Honeypot hall', True, False),
    ('fungus_garden', 'Fungus garden', False, False),
    ('mill', 'Mill', False, False),
    ('spider_lair', 'Spider lair', False, False),
    ('mealybug_room', 'Mealybug room', True, False),
]
# Key, type and size (medium if none is given), place.
ANTHILL = [
    ('exit', 'stairs_up', NEST), ('crossing', 'crossing', (4000, 2190)),
    ('royal_chamber', 'royal_chamber', (3100, 2490)), ('nursery', 'nursery', (4000, 2620)),
    ('fungus_garden', 'fungus_garden', (4960, 2530)), ('granary', 'granary', (3040, 3280)),
    ('mill', 'mill', (3930, 3360)), ('honeypot_hall', 'honeypot_hall', (5080, 3380)),
    ('hatchery', 'hatchery', (2200, 2760)), ('princely_chamber', 'princely_chamber', (2230, 3380)), ('down', 'stairs_down', (4480, 2960)),
]
TUNNELS = [
    ('exit', 'crossing', 12), ('crossing', 'royal_chamber', 50), ('crossing', 'nursery', -14), ('crossing', 'fungus_garden', -50),
    ('royal_chamber', 'nursery', 40), ('nursery', 'fungus_garden', -40), ('royal_chamber', 'granary', 45),
    ('royal_chamber', 'hatchery', 40), ('hatchery', 'princely_chamber', 25), ('nursery', 'down', -20),
    ('granary', 'mill', -35), ('nursery', 'mill', 45), ('mill', 'honeypot_hall', 30), ('fungus_garden', 'honeypot_hall', -30),
]
# Deeper floors: rooms and galleries.
DEPTHS = {
    -2: ([('up', 'stairs_up', (4480, 2960)), ('crossing', 'crossing', (4500, 3150)), ('nursery', 'nursery', (3950, 3420)),
          ('granary', 'granary_small', (5060, 3420)), ('down', 'stairs_down', (4490, 3700))],
         [('up', 'crossing', 10), ('crossing', 'nursery', 25), ('crossing', 'granary', -25), ('crossing', 'down', 15)]),
    -3: ([('up', 'stairs_up', (4490, 3700)), ('crossing', 'crossing', (4500, 3890)), ('fungus_garden', 'fungus_garden', (3900, 4250)),
          ('granary', 'granary_big', (5140, 4260))],
         [('up', 'crossing', 10), ('crossing', 'fungus_garden', 25), ('crossing', 'granary', -25)]),
}
AMAZON_ROOMS = [
    ('exit', 'stairs_up', AMAZON_NEST), ('crossing', 'crossing', (10480, 5230)),
    ('royal_chamber', 'royal_chamber', (10170, 5720)), ('nursery', 'nursery_big', (10900, 6250)),
    ('princely_chamber', 'princely_chamber', (9400, 5900)),
]
AMAZON_TUNNELS = [('exit', 'crossing', 10), ('crossing', 'royal_chamber', 40), ('crossing', 'nursery', -110),
                  ('royal_chamber', 'nursery', -40), ('royal_chamber', 'princely_chamber', 25)]
# In the walls of the anthill.
THIEF_NEST = (3490, 2750)
THIEF_ROOMS = [
    ('exit', 'stairs_up_tiny', THIEF_NEST), ('crossing', 'crossing_tiny', (3490, 2820)),
    ('royal_chamber', 'royal_chamber_tiny', (3310, 2920)), ('nursery', 'nursery_tiny', (3670, 2920)),
    ('granary', 'granary_tiny', (3310, 3055)), ('hatchery', 'hatchery_tiny', (3670, 3055)),
    ('mealybug_room', 'mealybug_room_tiny', (3490, 2928)),
]
THIEF_TUNNELS = [('exit', 'crossing', 3), ('crossing', 'royal_chamber', 8), ('crossing', 'nursery', -8), ('crossing', 'mealybug_room', 3),
                 ('royal_chamber', 'granary', 8), ('nursery', 'hatchery', -8)]
ROOM_ANTS = {
    'royal_chamber': {'queen': 1, 'worker': 2},
    'nursery': {'worker': 3},
    'fungus_garden': {'worker': 2},
    'granary': {'worker': 1},
    'mill': {'major': 2, 'worker': 1},
    'hatchery': {'worker': 1},
    'princely_chamber': {'princess': 1, 'prince': 1},
    'amazon_royal_chamber': {'amazon_queen': 1, 'amazon_worker': 5},
    'amazon_princely_chamber': {'amazon_princess': 1, 'amazon_prince': 1},
    'amazon_nursery': {'amazon_worker': 3},
    'thief_royal_chamber': {'thief_queen': 2, 'thief_worker': 2},
    'thief_nursery': {'thief_worker': 2},
    'thief_granary': {'thief_worker': 1},
}
ROCKS = [(4850, 1900, 80), (3350, 2150, 70), (7450, 900, 120), (5700, 2500, 60), (4600, 3600, 95), (2750, 3500, 70), (8600, 1400, 95),
         (6900, 4700, 90), (900, 5100, 85), (10950, 4800, 75), (10000, 4600, 70), (8900, 5600, 100), (2300, 700, 75), (11200, 2300, 95),
         (5600, 6200, 80), (2600, 6300, 90)]
PLANTS = [(3150, 2720, 290), (4480, 2800, 330), (5560, 2050, 300), (3700, 3950, 340), (2100, 2000, 320), (6300, 3500, 350),
          (5000, 900, 310), (8300, 3000, 340), (9900, 1200, 330), (2300, 4500, 320), (7900, 5900, 340), (5300, 5300, 300),
          (11100, 3600, 330), (3200, 5900, 310)]
ROSETTES = [(3300, 1500, 230, 'daisy'), (4800, 1350, 250, 'dandelion'), (7100, 2300, 220, 'daisy'), (9000, 4400, 240, 'dandelion')]
ANTLIONS = [(10300, 6300, 130), (700, 3300, 120)]
WOODLICE = ('small_woodlouse', 'woodlouse', 'big_woodlouse')
ITEM_TYPES = [
    ('daisy', 'Daisy seed'), ('dandelion', 'Dandelion seed'), ('grass', 'Grass seed'),
    ('clover', 'Clover seed'), ('birch', 'Birch seed'), ('spruce', 'Spruce seed'), ('leaf_piece', 'Piece of leaf'), ('mash', 'Mashed leaf'), ('bread', 'Bit of ant bread'),
    ('fungus', 'Bit of fungus'), ('soil', 'Clod of soil'), ('husk', 'Husk'),
    ('dead_springtail', 'Dead springtail'), ('dead_silverfish', 'Dead silverfish'), ('dead_firebug', 'Dead firebug'), ('dead_young_firebug', 'Dead young firebug'), ('dead_baby_firebug', 'Dead baby firebug'),
    ('dead_small_woodlouse', 'Dead small woodlouse'), ('dead_woodlouse', 'Dead woodlouse'), ('dead_big_woodlouse', 'Dead big woodlouse'),
    ('dead_ladybird_larva', 'Dead ladybird larva'), ('dead_ladybird_pupa', 'Dead ladybird pupa'), ('dead_ladybird', 'Dead ladybird'), ('dead_grasshopper', 'Dead grasshopper'),
    ('dead_caterpillar', 'Dead caterpillar'), ('dead_caterpillar_pupa', 'Dead chrysalis'), ('dead_mantis', 'Dead praying mantis'), ('dead_spider', 'Dead spider'), ('insect_piece', 'Piece of insect'), ('crumb', 'Crumb'),
    ('dead_worker', 'Dead worker'), ('dead_honeypot', 'Dead honeypot'), ('dead_major', 'Dead major'), ('dead_queen', 'Dead queen'), ('dead_princess', 'Dead princess'), ('dead_prince', 'Dead prince'),
    ('dead_amazon_worker', 'Dead amazon worker'), ('dead_amazon_queen', 'Dead amazon queen'), ('dead_amazon_princess', 'Dead amazon princess'), ('dead_amazon_prince', 'Dead amazon prince'),
]


class Command(BaseCommand):
    help = __doc__
    size, nest, amazon_nest, lairs, rocks, antlions, plants, rosettes = (WIDTH, HEIGHT), NEST, AMAZON_NEST, LAIRS, ROCKS, ANTLIONS, PLANTS, ROSETTES
    woodlice = (3, 3)   # in each empty lair
    anthill, tunnels, depths, amazon_rooms, thief_rooms = ANTHILL, TUNNELS, DEPTHS, AMAZON_ROOMS, THIEF_ROOMS
    foragers = 5   # ants of the colony that are outside
    aphids = 15    # on each plant
    firebugs = 3   # groups, the first one close to the start
    # Loose in the garden, then in the plants, by the number of the plant.
    insects = {'grasshopper': 2, 'caterpillar': 1, 'butterfly': 3}
    climbers = {5: 'ladybird', 9: 'ladybird', 7: 'caterpillar', 1: 'ladybird_egg', 2: 'ladybird_larva', 4: 'ladybird_larva', 6: 'ladybird_pupa', 8: 'caterpillar_egg', 10: 'caterpillar', 11: 'caterpillar_pupa', 12: 'mantis', 3: 'zombie_worker', 13: 'zombie_worker', 15: 'zombie_worker'}
    sick = 1       # worker near the start, that the zombie fungus is about to lead away

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true', help='erase the current world first')
        parser.add_argument('--if-empty', action='store_true', help='do nothing when a world exists')

    @transaction.atomic
    def handle(self, *args, reset, if_empty, **options):
        if Instance.objects.exists():
            if if_empty:
                return
            if not reset:
                raise CommandError('A world already exists. Use --reset to erase it.')
            for model in (Clock, Unit, Quest, Item, Room, Instance, Player, UnitType, RoomType, ItemType):
                model.objects.all().delete()
        Clock.objects.create(pk=1, time=0, seen_at=time.time())
        self.rng = random.Random(20261230)
        self.player = Player.objects.create(name='player1', token=digest(TOKEN), **PARAMS['start']) if self.anthill else None
        self.amazons = Player.objects.create(name='amazons', ai=True, amazon=True, **PARAMS['start']) if self.amazon_rooms else None
        self.thieves = Player.objects.create(name='thieves', ai=True, thief=True, sugar=PARAMS['thief']['start_sugar']) if self.thief_rooms else None
        self.unit_types = {row[0]: UnitType.objects.create(**dict(zip(
            ('slug', 'name', 'category', 'wanders', 'can_carry', 'carriable'), row))) for row in UNIT_TYPES}
        self.exterior = Instance.objects.create(kind='exterior', name='Garden', width=self.size[0], height=self.size[1])
        self.floors = {level: Instance.objects.create(kind='interior', level=level, name=f'Floor \N{MINUS SIGN}{-level}', width=self.size[0], height=self.size[1])
                       for level in range(-1, DEEPEST - 1, -1)}
        self.interior = self.floors[-1]
        self.build_interior()
        self.build_exterior()
        for number, plant in enumerate([*self.plants, *self.rosettes], 1):
            self.build_plant(number, *plant)
        self.release_insects()
        memory.flush()
        self.stdout.write(f'World ready: {Unit.objects.count()} units, '
                          f'{Instance.objects.count()} instances.')

    def unit(self, slug, instance, x, y, heading=None, **fields):
        unit_type = self.unit_types[slug]
        faction = None if unit_type.category not in ('ant', 'brood') else {'amazon_': self.amazons, 'thief_': self.thieves}.get(unit_type.race, self.player)
        if slug in WINGED:
            fields['winged'] = True
        Unit.objects.create(
            type=unit_type, instance=instance, x=x, y=y, room=room_at(instance, (x, y)), **{'owner': faction, **fields},
            heading=self.rng.uniform(-math.pi, math.pi) if heading is None else heading)

    def link(self, a, b, spot_a, spot_b, radius_a, radius_b, label_a, label_b, tiny=False):
        for here, there, spot, target, radius, label in (
                (a, b, spot_a, spot_b, radius_a, label_a), (b, a, spot_b, spot_a, radius_b, label_b)):
            Portal.objects.create(instance=here, x=spot[0], y=spot[1], radius=radius, label=label,
                                  target=there, target_x=target[0], target_y=target[1], tiny=tiny)

    # ------------------------------------------------------------ interior

    def build_interior(self):
        self.room_types = {row[0]: RoomType.objects.create(**dict(zip(('slug', 'name', 'side_view', 'passage'), row)))
                           for row in ROOM_TYPES}
        rooms = self.dig(self.player, self.anthill, self.tunnels)
        for level, (places, tunnels) in self.depths.items():
            deep = self.dig(self.player, places, tunnels, self.floors[level])
            up = deep['up']
            self.link(self.floors[level + 1], self.floors[level], (up.x, up.y), (up.x, up.y), 42, 42,
                      f'Go down to floor \N{MINUS SIGN}{-level}', f'Go up to floor \N{MINUS SIGN}{-level - 1}')
            for room in deep.values():
                if not room.type.passage:
                    self.unit('worker', self.floors[level], *interior_network(self.floors[level].pk).snap((room.x + room.rx * .7, room.y))[0])
        if self.amazon_rooms:
            rooms |= {f'amazon_{key}': room for key, room in self.dig(self.amazons, self.amazon_rooms, AMAZON_TUNNELS).items()}
        for opening, middle, size, inhabited in self.lairs:
            lair = self.dig(None, [('exit', 'stairs_up', opening), ('lair', f'spider_lair_{size}', middle)], [('exit', 'lair', 35)])['lair']
            if inhabited:
                self.unit('spider', self.interior, lair.x + 20, lair.y + 30, 2.6)
            else:
                kinds = WOODLICE if size == 'big' else WOODLICE[:2]
                for i in range(self.rng.randint(*self.woodlice)):
                    self.unit(kinds[i % len(kinds)], self.interior, *self.floor_spot(lair, .7))

        if self.thief_rooms:
            den = self.dig(self.thieves, self.thief_rooms, THIEF_TUNNELS)
            self.link(self.exterior, self.interior, THIEF_NEST, THIEF_NEST, 16, 14, 'Enter the anthill', 'Go outside', tiny=True)
            # They come into the nursery of their neighbours.
            a, b = den['nursery'], rooms['nursery']
            Tunnel.objects.create(room_a=a, room_b=b, owner=self.thieves, tiny=True, line=quadratic(
                (a.x, a.y), ((a.x + b.x) / 2, (a.y + b.y) / 2 + 20), (b.x, b.y), 10))
            forget()
            rooms |= {f'thief_{key}': room for key, room in den.items()}
            self.hide_thieves(den)
        self.populate(rooms)

        if self.amazon_rooms:
            cradle = rooms['amazon_nursery']
            for slug, count, columns, dx, dy, step_x, step_y in (
                    ('amazon_egg', 16, 4, -225, -48, 34, 32), ('amazon_larva', 9, 3, -50, -32, 54, 48),
                    ('amazon_cocoon', 6, 2, 135, -45, 54, 44)):
                for i in range(count):
                    self.unit(slug, self.interior, cradle.x + dx + i % columns * step_x + self.rng.uniform(-8, 8),
                              cradle.y + dy + i // columns * step_y + self.rng.uniform(-7, 7), self.rng.uniform(-1.2, 1.2),
                              **self.brood(slug.removeprefix('amazon_'), 'amazon_worker'))

    def hide_thieves(self, den):
        for slug, room, count in (('thief_egg', 'nursery', 7), ('thief_larva', 'nursery', 4), ('thief_pupa', 'hatchery', 4)):
            for i in range(count):
                x = den[room].x - 30 + i % 4 * 14 + (slug == 'thief_larva') * 8
                self.unit(slug, self.interior, x, den[room].y - 14 + i // 4 * 9 + (slug == 'thief_larva') * 24, self.rng.uniform(-1.2, 1.2),
                          **self.brood(slug.removeprefix('thief_').replace('pupa', 'cocoon'), 'thief_worker'))
        for i, line in enumerate(roots(den['mealybug_room'])):
            for stage, spot in (('mealybug', line[6]), (('small_baby_mealybug', 'baby_mealybug')[i % 2], line[13])):
                self.unit(stage, self.interior, *spot, self.rng.choice((-1, 1)) * math.pi / 2, grows_at=self.rng.uniform(.3, 1) * next_stage(stage, 0),
                          drop=self.rng.random())
        share_out(den['mealybug_room'], 0)

    def inhabit(self, rooms, ants):
        for slug, counts in ants.items():
            for kind, count in counts.items():
                for _ in range(count):
                    x, y = self.floor_spot(rooms[slug], .1 if 'queen' in kind and count == 1 else .6)
                    self.unit(kind, self.interior, x, y)

    def populate(self, rooms):
        self.inhabit(rooms, ROOM_ANTS)
        nursery, hall = rooms['nursery'], rooms['honeypot_hall']
        for i in range(8):
            self.unit('egg', self.interior, nursery.x - 230 + i % 4 * 30 + self.rng.uniform(-7, 7),
                      nursery.y - 40 + i // 4 * 27 + self.rng.uniform(-6, 6), **self.brood('egg'))
        for i in range(4):
            self.unit('larva', self.interior, nursery.x - 65 + i % 4 * 42 + self.rng.uniform(-13, 13),
                      nursery.y + 5 + i // 4 * 38 + self.rng.uniform(-11, 11), **self.brood('larva'))
        for i in range(3):
            self.unit('cocoon', self.interior, rooms['hatchery'].x + i % 3 * 36 + self.rng.uniform(-10, 10),
                      rooms['hatchery'].y - 45 + i // 3 * 32 + self.rng.uniform(-9, 9), self.rng.uniform(-1.2, 1.2),
                      **self.brood('cocoon'))

        tips = [tip for _, tip in stalactites(hall)]
        for i, (x, y) in enumerate(tips):
            if i in (2, 5, 8):
                self.unit('honeypot', self.interior, x, y, hangs=True)
        self.unit('worker', self.interior, hall.x - 200, hall.y + hall.ry * .9, 0)
        for spot in (*(self.floor_spot(rooms[slug], .7) for slug in ('mill', 'granary', 'granary')), corridor(Tunnel.objects.first())[1]):
            self.unit('springtail', self.interior, *spot)

    def dig(self, owner, places, tunnels, instance=None):
        instance = instance or self.interior
        rooms = {}
        for key, name, (x, y) in places:
            slug, size = design(name)
            rx, ry = self.room_types[slug].radii(size)
            rooms[key] = Room.objects.create(type=self.room_types[slug], size=size, instance=instance, owner=owner, x=x, y=y, rx=rx, ry=ry,
                                             seed=Room.objects.filter(instance=instance).count() + 1)
        for a, b, bend in tunnels:
            a, b = rooms[a], rooms[b]
            dx, dy, length = b.x - a.x, b.y - a.y, math.dist((a.x, a.y), (b.x, b.y))
            Tunnel.objects.create(room_a=a, room_b=b, owner=owner, tiny=a.tiny, line=quadratic(
                (a.x, a.y), ((a.x + b.x) / 2 - dy / length * bend, (a.y + b.y) / 2 + dx / length * bend), (b.x, b.y), 30 * a.half / 37))
        forget()
        exterior_network.cache_clear()
        return rooms

    def brood(self, stage, caste=None):
        """Caste and age of a brood raised so far without missing a meal."""
        rules = PARAMS['brood']
        caste = self.unit_types[caste or self.rng.choice(('worker', 'worker', 'worker', 'worker', 'major'))]
        meal, cocoon = rules['meal_minutes'] * 60, rules['cocoon_minutes'] * 60
        first, last = {'egg': (0, rules['egg_minutes'] * 60), 'larva': (0, larva_seconds(caste) - cocoon),
                       'cocoon': (larva_seconds(caste) - cocoon, larva_seconds(caste))}[stage]
        growth = self.rng.uniform(first, last - 1)
        return {'caste': caste, 'growth': growth, 'fed_until': last if stage == 'egg' else (growth // meal + 1) * meal}

    def floor_spot(self, room, reach):
        a, d = self.rng.uniform(0, math.tau), math.sqrt(self.rng.random()) * reach
        spot = room.x + math.cos(a) * room.rx * d, room.y + math.sin(a) * room.ry * d
        return interior_network(self.interior.pk, room.tiny).snap(spot)[0]

    # ------------------------------------------------------------ exterior

    def build_exterior(self):
        if self.anthill:
            self.link(self.exterior, self.interior, self.nest, self.nest, 48, 42, 'Enter the anthill', 'Go outside')
        for opening, *_ in self.lairs:
            self.link(self.exterior, self.interior, opening, opening, 46, 42, 'Enter the spider lair', 'Go outside')
        for index, (x, y, radius) in enumerate(self.rocks):
            Rock.objects.create(instance=self.exterior, x=x, y=y, radius=radius, seed=index + 1)
        for index, (x, y, radius) in enumerate(self.antlions):
            Antlion.objects.create(instance=self.exterior, x=x, y=y, radius=radius, seed=index + 1)
        for i in range(self.foragers):
            a = i / 5 * math.tau
            self.unit('major' if i == 0 else 'worker', self.exterior,
                      self.nest[0] + math.cos(a) * self.rng.uniform(110, 230),
                      self.nest[1] + 40 + math.sin(a) * self.rng.uniform(90, 170))

        if self.amazon_rooms:
            self.link(self.exterior, self.interior, self.amazon_nest, self.amazon_nest, 52, 42, 'Enter the amazon nest', 'Go outside')
            for i in range(3):
                a = i / 3 * math.tau
                self.unit('amazon_worker', self.exterior, self.amazon_nest[0] + math.cos(a) * self.rng.uniform(120, 230),
                          self.amazon_nest[1] + 40 + math.sin(a) * self.rng.uniform(100, 170))

        item_types = [ItemType.objects.create(slug=slug, name=name) for slug, name in ITEM_TYPES]
        seeds = []
        for x, y, radius, *_ in [*self.plants, *self.rosettes]:
            for i in range(14):
                a, d = self.rng.uniform(0, math.tau), radius + self.rng.uniform(25, 190)
                sx, sy = x + math.cos(a) * d, y + math.sin(a) * d
                clear = (40 < sx < self.size[0] - 40 and 40 < sy < self.size[1] - 40
                         and all(math.dist((sx, sy), rock[:2]) > rock[2] + 25 for rock in self.rocks)
                         and all(math.dist((sx, sy), plant[:2]) > plant[2] + 24 for plant in [*self.plants, *self.rosettes])
                         and all(math.dist((sx, sy), nest) > 170 for nest in (self.nest, self.amazon_nest, *(opening for opening, *_ in self.lairs))))
                if clear:
                    seeds.append(Item(type=item_types[i % 6], instance=self.exterior, x=sx, y=sy, rotation=self.rng.uniform(0, math.tau)))
        for seed in self.sow(seeds):
            seed.save()

    def sow(self, seeds):
        return seeds

    # ------------------------------------------------------------ plants

    def build_plant(self, number, x, y, radius, kind='bush', flowers_at=0):
        width, height, stem_x, foot = 2700, 3500, 1350, 3330
        instance = Instance.objects.create(kind='plant', level=1, width=width, height=height)
        instance.name = f'{kind.capitalize()} {instance.sha[:7]}'
        instance.save()
        plant = Plant.objects.create(kind=kind, instance=instance, exterior=self.exterior, x=x, y=y, radius=radius,
                                     seed=100 + number, stem_x=stem_x, stem_top=330 if kind == 'bush' else self.rng.randint(900, 1200), stem_foot=foot, flowers_at=flowers_at)
        if flowers_at <= 0:
            population.open_flower(plant)

        branches = self.grow_bush(plant) if kind == 'bush' else population.grow_rosette(plant, self.rng)
        for i in range(self.aphids_on(number)):
            # A slope of the branch gives the aphid its resting angle.
            branch = self.rng.choice(branches)
            line = branch_curve(branch)
            j = self.rng.randrange(3, len(line) - 1)
            (ax, ay), (bx, by) = line[j], line[j + 1]
            flip = self.rng.choice((0, math.pi))
            self.unit(('aphid', 'baby_aphid', 'aphid', 'small_baby_aphid', 'aphid', 'aphid')[i % 6], instance, ax, ay,
                      math.atan2(by - ay, bx - ax) + flip, branch=branch, drop=self.rng.random(),
                      grows_at=1800 * (i + number / len(self.plants)) / self.aphids_on(number))
        for branch in branches:
            share_out(branch, 0)
        if number == 1 and self.foragers:
            line = branch_curve(branches[0])
            self.unit('worker', instance, *line[len(line) // 2], 0)

    def aphids_on(self, number):
        return self.aphids

    def grow_bush(self, plant):
        stem_x, foot = plant.stem_x, plant.stem_foot
        branches = []
        count = self.rng.randint(11, 14)
        side = self.rng.choice((-1, 1))
        for i in range(count):
            k = i / (count - 1)
            y0 = foot - 380 - k * (foot - 380 - 420) + self.rng.uniform(-40, 40)
            reach = (1150 - 550 * k) * self.rng.uniform(.8, 1)
            rise = self.rng.uniform(90, 250)
            x1 = stem_x + side * reach
            main = Branch.objects.create(plant=plant, x0=stem_x, y0=y0, cx=stem_x + side * reach * .5,
                                         cy=y0 - rise * .15, x1=x1, y1=y0 - rise)
            branches.append(main)
            if reach > 750 and self.rng.random() < .7:
                line = branch_curve(main)
                tx, ty = line[round(len(line) * .45)]
                branches.append(Branch.objects.create(
                    plant=plant, x0=tx, y0=ty, cx=tx + side * 130, cy=ty + 25,
                    x1=tx + side * self.rng.uniform(280, 360), y1=ty + self.rng.uniform(60, 110)))
            side = -side

        for branch in branches:
            self.grow_leaves(branch)
        return branches

    def grow_leaves(self, branch):
        """Leaves hang below the walkway or stand far behind it, never over the ants."""
        line = branch_curve(branch)
        uniform = self.rng.uniform
        out = 1 if branch.x1 > branch.x0 else -1
        leaves = []
        for i in range(4, len(line), 2):
            (px, py), (x, y) = line[i - 1], line[i]
            slope = math.atan2(y - py, x - px)
            leaves.append(Leaf(branch=branch, x=x, y=y + 3, angle=slope + out * uniform(.75, 1.15),
                               length=uniform(95, 150), tone=uniform(1.6, 3.2), fold=uniform(.75, 1.05)))
            leaves.append(Leaf(branch=branch, x=x, y=y - 3, angle=slope - out * uniform(.7, 1.2),
                               length=uniform(80, 130), tone=uniform(.4, 1.6), fold=uniform(.7, 1)))
        (px, py), (x, y) = line[-2:]
        leaves.append(Leaf(branch=branch, x=x, y=y, angle=math.atan2(y - py, x - px), length=uniform(125, 150),
                           tone=uniform(2.4, 3.6), fold=uniform(.8, 1)))
        Leaf.objects.bulk_create(leaves)

    # ------------------------------------------------------------ insects

    def around_rock(self, i):
        return 'silverfish', *['woodlouse'] * (i % 5 == 2)

    def release_insects(self):
        for i, (x, y, radius) in enumerate(self.rocks):   # where it is damp
            for slug in self.around_rock(i):
                a = self.rng.uniform(0, math.tau)
                self.unit(slug, self.exterior, x + math.cos(a) * (radius + 40), y + math.sin(a) * (radius + 40))
        for slug, count in self.insects.items():
            for _ in range(count):
                spot = self.rng.uniform(300, self.size[0] - 300), self.rng.uniform(300, self.size[1] - 300)
                self.unit(slug, self.exterior, *exterior_network(self.exterior.pk).snap(spot)[0], **self.stage(slug))
        for i, plant in enumerate(Plant.objects.filter(exterior=self.exterior).order_by('pk')):
            slug = self.climbers.get(i)
            if slug == 'zombie_worker':
                bloom(plant, self.rng.uniform(.5, 1) * PARAMS['wild']['zombie_fungus']['bloom_hours'] * 3600)
            elif slug:
                line = branch_curve(self.rng.choice(list(plant.branches.order_by('pk'))))
                j = self.rng.randrange(3, len(line) - 1)
                (ax, ay), (bx, by) = line[j], line[j + 1]
                self.unit(slug, plant.instance, ax, ay, math.atan2(by - ay, bx - ax) + self.rng.choice((0, math.pi)), **self.stage(slug))

        field = exterior_network(self.exterior.pk)
        for i in range(self.firebugs):
            x, y = (self.rng.uniform(500, size - 500) for size in self.size) if i or not self.anthill else (self.nest[0] + 600, self.nest[1] + 350)
            for slug in ['firebug'] * self.rng.randint(*PARAMS['wild']['firebug']['group']) + ['young_firebug', 'baby_firebug']:
                self.unit(slug, self.exterior, *field.snap((x + self.rng.uniform(-100, 100), y + self.rng.uniform(-100, 100)))[0])

        for _ in range(self.sick):
            self.unit('worker', self.exterior, self.nest[0] + 260, self.nest[1] + 60, grows_at=600)

    def stage(self, slug):
        """How far a wild insect is in its life."""
        fields = {'flies': slug == 'butterfly'}
        if slug in PARAMS['growth']:
            fields['food'] = round(self.rng.uniform(.1, .9) * PARAMS['growth'][slug]['meals'])
        if slug in PARAMS['population']['days_to_stay']:
            fields['leaves_at'] = self.rng.uniform(.2, 1) * PARAMS['population']['days_to_stay'][slug] * 86400
        if slug in PARAMS['stages']:
            fields['grows_at'] = self.rng.uniform(.5, 1) * PARAMS['stages'][slug] * 60
        return fields
