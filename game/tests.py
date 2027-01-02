import itertools
import json
import math
import random
import re
import time
from io import BytesIO, StringIO
from unittest.mock import patch
from urllib.error import URLError

from django.apps import apps
from django.conf import settings
from django.core.management import call_command
from django.db import transaction
from django.db.models import F, Q
from django.test import TestCase

from . import _engine, ai, building, collective, combat, economy, fog, players, population, serializers, traffic, wildlife, world
from .geometry import ROCK_MARGIN, Zone, branch_at, branch_curve, corridor, exterior_network, forget, ground, room_props, stalactites, tunnels_of
from .management.commands.build_wiki import THEMES, wiki
from .memory import memory
from .models import (
    Exploration, Antlion, Clock, Epitaph, Instance, Item, ItemType, Laying, Leaf, Plant, Player, Portal, Quest, Room, RoomType, Tunnel, Unit, UnitType,
)
from .moves import cut, length
from .params import PARAMS


class WorldTests(TestCase):
    def test_the_engine_finds_the_same_as_a_plain_search(self):
        draw = random.Random(3)
        spots = [(draw.uniform(-500, 3000), draw.uniform(-500, 3000)) for _ in range(200)]
        lines = [(i, i % 3 == 0, spots[i:i + 4]) for i in range(0, 120, 4)]
        rooms = [(i, x, y, 150, 90) for i, (x, y) in enumerate(spots[120:150])]
        floor, eyes = _engine.Floor(rooms, lines, 60), _engine.Eyes(spots[:20], 400)
        discs = _engine.Discs([(spot, 50) for spot in spots[:50]])
        for p in spots:
            self.assertEqual(floor.room(p), next((i for i, x, y, rx, ry in rooms if math.hypot((p[0] - x) / rx, (p[1] - y) / ry) < 1), None))
            for slight in (False, True):
                self.assertEqual(floor.tunnel(p, slight), min((min(math.dist(p, q) for q in line), i) for i, tiny, line in lines if slight or not tiny)[1])
            self.assertEqual(eyes.see(p), any(math.dist(p, eye) < 400 for eye in spots[:20]))
            self.assertEqual(discs.hold(p), any(math.dist(p, spot) < 50 for spot in spots[:50]))
            self.assertEqual([i for _, i in discs.within(p, 300)], [i for i in range(50) if math.dist(p, spots[i]) < 300])
        pairs = {(i, j) for i, others in _engine.close_by(spots, [i % 2 for i in range(200)], 90) for j in others}
        self.assertEqual(pairs, {(i, j) for j in range(200) for i in range(j) if (i % 2 or j % 2) and math.dist(spots[i], spots[j]) <= 90})
        # What is explored stays so, and nothing is seen beyond the edges.
        cells = _engine.explore(bytes([0, 0, 0, 1]), 10, 10, [(50, 50)], 200, 100)
        self.assertEqual([i for i in range(100) if cells[i // 8] >> i % 8 & 1], [0, 1, 10, 11, 24])
        with self.assertRaises(TypeError):
            floor.room(None)

    @classmethod
    def setUpTestData(cls):
        call_command('seed_showroom', verbosity=0, stdout=open('/dev/null', 'w'))
        cls.player = Player.objects.get(name='player1')
        cls.exterior = Instance.objects.get(kind='exterior')
        cls.interior = Instance.objects.get(level=-1)
        cls.plant = Instance.objects.filter(kind='plant').first()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        memory.drop()

    def setUp(self):
        forget()   # what other tests have dug
        exterior_network.cache_clear()
        population.watched.clear()
        ai.thoughts.clear()
        ai.errands.clear()
        for places in population.trodden.values():
            places.clear()
        memory.drop()
        Clock.objects.update(seen_at=time.time())   # nothing to catch up since the world was made
        self.client.cookies['token'] = 'showroom'

    def ant(self, slug, instance):
        return instance.units.filter(type__slug=slug, owner=self.player).first()

    def room(self, slug):
        return Room.objects.filter(type__slug=slug).order_by('pk').first()

    def send(self, unit, body):
        return self.client.post(f'/api/units/{unit.sha}/order/', json.dumps(body), 'application/json')

    # ------------------------------------------------------------ show room

    def test_every_type_is_on_display(self):
        self.assertEqual(set(UnitType.objects.all()), {u.type for u in Unit.objects.select_related('type')})
        self.assertEqual(set(RoomType.objects.all()), {r.type for r in Room.objects.select_related('type')})

    def test_majors_are_in_the_mill(self):
        mill = self.room('mill')
        majors = self.interior.units.filter(type__slug='major')
        self.assertEqual(len(majors), 2)
        for unit in majors:
            self.assertLess(math.hypot((unit.x - mill.x) / mill.rx, (unit.y - mill.y) / mill.ry), 1)

    def test_seeding_twice_is_refused(self):
        with self.assertRaises(Exception):
            call_command('seed_showroom', verbosity=0)

    def test_a_new_player_starts_with_a_queen_and_an_aphid(self):
        self.new_world()
        Unit.objects.filter(type__category__in=('ant', 'aphid')).delete()
        Player.objects.all().delete()
        self.enter('dark')
        player = Player.objects.exclude(token='').get()
        garden = Instance.objects.get(kind='exterior')
        queen = player.units.get()
        self.assertEqual((queen.type.slug, queen.instance.kind, queen.cargo.type.slug), ('queen', 'exterior', 'small_baby_aphid'))
        self.assertFalse(Room.objects.filter(owner=player).exists())
        self.assertEqual(self.client.get('/exterior/').status_code, 200)
        self.assertEqual(self.client.get('/interior/').status_code, 200)
        self.assertTrue(queen.winged)
        world.order(player, queen.pk, 0, x=queen.x + 85, y=queen.y)
        queen.refresh_from_db()
        self.assertAlmostEqual(queen.arrives_at, 1, places=1)   # as fast as a worker
        self.assertEqual(Unit.objects.filter(type__category='aphid').count(), 1)
        # She can leave the aphid on a plant.
        bush = garden.portals.filter(target__kind='plant').first()
        with transaction.atomic():
            world.order(player, queen.pk, 5, portal_id=bush.pk)
            queen.refresh_from_db()
            world.arrive(queen, queen.arrives_at)
            branch = bush.target.plant.branches.first()
            x, y = branch_curve(branch)[8]
            world.order(player, queen.pk, 1000, action='drop', x=x, y=y)
            queen.refresh_from_db()
            world.arrive(queen, queen.arrives_at)
            aphid = Unit.objects.get(type__category='aphid')
            self.assertEqual((aphid.carrier, aphid.instance, aphid.branch), (None, bush.target, branch))
            self.assertGreater(aphid.drop_rate, 0)
            transaction.set_rollback(True)
        memory.drop()
        queen = player.units.get()
        self.assertFalse(economy.in_royal_chamber(queen))
        # An inhabited lair cannot be taken, an empty one becomes her anthill.
        spider = Unit.objects.filter(type__slug='spider').first()
        lair = Room.objects.filter(type__slug='spider_lair').exclude(units__type__slug='spider').first()
        for room, founded in ((spider.room, False), (lair, True)):
            queen.instance, queen.x, queen.y = room.instance, room.x, room.y - room.ry * .5
            queen.follow([(queen.x, queen.y), (room.x, room.y)], 30, 0)
            world.arrive(queen, 100)
            room.refresh_from_db()
            self.assertEqual((room.type.slug, room.owner), ('spider_lair', player if founded else None))
        # Her wings fall with the first egg.
        world.set_laying(player, queen.pk, 0, minutes=1)
        Laying.objects.update(next_at=0)
        economy.lay(player, 1)
        queen.refresh_from_db()
        self.assertEqual((queen.winged, player.units.filter(type__slug='egg').count()), (False, 1))
        self.assertEqual(queen.speed, PARAMS['units']['queen']['speed'])
        exit = Room.objects.get(owner=player, type__slug='stairs_up')
        burrow = garden.portals.get(x=exit.x, y=exit.y)
        self.assertEqual(burrow.label, 'Enter the spider lair')
        self.assertFalse(economy.in_royal_chamber(queen))
        # It takes ants to make a royal chamber of it.
        self.assertEqual(self.plan(lair.instance, tool='royal_chamber', at=[lair.x, lair.y]).json(), {'link': False})
        room.refresh_from_db()
        building.complete(room)
        burrow.refresh_from_db()
        self.assertEqual(burrow.label, 'Enter the anthill')
        queen.room.refresh_from_db()
        self.assertTrue(economy.in_royal_chamber(queen))
        self.assertEqual(self.plan(lair.instance, tool='nursery', at=[lair.x, lair.y + 800]).json(), {'link': True})
        self.assertEqual(self.plan(lair.instance, tool='tunnel', path=[[lair.x, lair.y + 800], [lair.x, lair.y]]).status_code, 200)
        self.assertEqual(Plant.objects.filter(kind='bush').count(), PARAMS['new_world']['plants'])
        self.assertEqual(Plant.objects.exclude(kind='bush').count(), population.target('rosettes', garden.width, garden.height))
        self.assertFalse(Unit.objects.filter(Q(type__category='aphid', carrier=None) | Q(type__slug__startswith='ladybird')).exists())
        woodlice = Unit.objects.filter(type__slug__endswith='woodlouse')
        self.assertGreater(woodlice.count(), 12)
        self.assertLessEqual({w.room.type.slug for w in woodlice.select_related('room__type')}, {'spider_lair', 'royal_chamber'})   # or the lair she took
        self.assertFalse(woodlice.filter(type__slug='big_woodlouse').exclude(room__size='big').exists())
        self.assertTrue(0 < Unit.objects.filter(type__slug='spider').count() < Room.objects.filter(type__slug='spider_lair').count())
        ends = [(p.x, p.y) for p in garden.portals.all()[:12]]
        for start, end in zip(ends, ends[1:]):
            path = ground(garden).route(start, end)
            for rock in garden.rocks.all():
                self.assertGreater(building.distance_to_line((rock.x, rock.y), path), rock.radius)

    # ------------------------------------------------------------ geometry

    def test_exterior_and_interior_overlap(self):
        self.assertEqual((self.exterior.width, self.exterior.height), (self.interior.width, self.interior.height))
        openings = Portal.objects.filter(instance__kind__in=('exterior', 'interior'),
                                         target__kind__in=('exterior', 'interior'))
        self.assertEqual(len(openings), 22)   # three anthills, six lairs and two stairs, both ways
        for portal in openings:
            self.assertEqual((portal.x, portal.y), (portal.target_x, portal.target_y))

    def test_spider_lair_is_far_and_isolated(self):
        lairs = Room.objects.filter(type__slug='spider_lair')
        self.assertEqual((len(lairs), Unit.objects.filter(type__slug='spider', room__in=lairs).count()), (6, 3))
        for lair in lairs:
            for room in Room.objects.exclude(owner=None):
                self.assertGreater(math.dist((lair.x, lair.y), (room.x, room.y)), lair.rx + room.rx + 300)
                self.assertIsNone(ground(self.interior).route((room.x, room.y), (lair.x, lair.y)))

    def test_every_anthill_room_is_reachable(self):
        for entrance in Room.objects.filter(type__slug='exit').exclude(owner=None):
            for room in Room.objects.exclude(owner=None):
                path = ground(self.interior).route((entrance.x, entrance.y), (room.x, room.y))
                self.assertEqual(path is not None, room.owner == entrance.owner, room)

    def test_paths_go_around_props_and_every_free_spot_is_reachable(self):
        for room in Room.objects.exclude(type__side_view=True):
            props = room_props(room)
            zone = Zone(room)
            entry = zone.clamp((room.x, room.y))
            for i in range(-9, 10):
                for j in range(-9, 10):
                    spot = zone.clamp((room.x + i / 10 * room.rx, room.y + j / 10 * room.ry))
                    path = ground(room.instance, room.tiny).route(entry, spot)
                    self.assertLess(math.dist(path[-1], spot), .1)
                    for a, b in zip(path, path[1:]):
                        for k in range(21):
                            x, y = a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20
                            for kind, px, py, rx, ry in props:
                                self.assertGreater(math.hypot((x - px) / rx, (y - py) / ry), 1, (room, kind))

    def test_nobody_starts_inside_a_prop(self):
        rooms = [Zone(r) for r in Room.objects.filter(type__side_view=False)]
        for unit in self.interior.units.filter(type__category__in=('ant', 'brood')):
            for zone in rooms:
                self.assertTrue(zone.clear((unit.x, unit.y), (unit.x, unit.y)), unit)

    def test_every_branch_is_reachable(self):
        for plant in Instance.objects.filter(kind='plant').select_related('plant'):
            for branch in plant.plant.branches.all():
                path = ground(plant).route((plant.plant.stem_x, plant.plant.stem_foot), (branch.x1, branch.y1))
                self.assertLess(math.dist(path[-1], (branch.x1, branch.y1)), 1)

    def test_paths_go_around_rocks(self):
        circles = [(r.x, r.y, r.radius + ROCK_MARGIN) for r in self.exterior.rocks.all()]
        for x, y, _ in circles:
            path = ground(self.exterior).route((x - 500, y + 5), (x + 500, y))
            path = path[1:] if math.dist(*path[:2]) > 1 and not self.free(path[0], circles) else path
            for (ax, ay), (bx, by) in zip(path, path[1:]):
                for i in range(51):
                    p = ax + (bx - ax) * i / 50, ay + (by - ay) * i / 50
                    self.assertTrue(self.free(p, circles), p)

    def free(self, p, circles):
        return all(math.dist(p, (x, y)) > radius - 1 for x, y, radius in circles)

    def test_ants_walk_under_bushes(self):
        bush = self.plant.plant
        ant = self.ant('worker', self.exterior)
        world.order(self.player, ant.pk, time.time(), x=bush.x + 150, y=bush.y)
        ant.refresh_from_db()
        self.assertEqual(ant.path[-1], [bush.x + 150, bush.y])
        # Coming down from the plant, it is free to go at once.
        climber = self.ant('worker', self.plant)
        world.order(self.player, climber.pk, time.time(), portal_id=self.plant.portals.get().pk)
        climber.refresh_from_db()
        world.arrive(climber, climber.arrives_at)
        climber.refresh_from_db()
        self.assertEqual((climber.instance, climber.x, climber.y), (self.exterior, bush.x, bush.y))
        self.assertIsNotNone(ground(self.exterior).stroll((bush.x, bush.y), 300))

    # ------------------------------------------------------------ orders

    def test_ant_enters_the_anthill_at_the_same_spot(self):
        ant = self.ant('worker', self.exterior)
        portal = self.exterior.portals.get(label='Enter the anthill', tiny=False)
        now = time.time()
        world.order(self.player, ant.pk, now, portal_id=portal.pk)
        ant.refresh_from_db()
        world.arrive(ant, ant.arrives_at)
        ant.refresh_from_db()
        self.assertEqual((ant.instance, ant.x, ant.y), (self.interior, portal.x, portal.y))

    def test_walking_over_an_opening_is_not_entering(self):
        ant = self.ant('worker', self.exterior)
        portal = self.exterior.portals.get(label='Enter the anthill', tiny=False)
        world.order(self.player, ant.pk, time.time(), x=portal.x, y=portal.y)
        ant.refresh_from_db()
        world.arrive(ant, ant.arrives_at)
        self.assertEqual(ant.instance, self.exterior)

    def test_advance_settles_due_moves_only(self):
        ant = self.ant('worker', self.plant)
        now = time.time()
        foot = self.plant.portals.get()
        world.order(self.player, ant.pk, now, portal_id=foot.pk)
        ant.refresh_from_db()
        world.advance(ant.arrives_at - 1)
        ant.refresh_from_db()
        self.assertEqual(ant.instance, self.plant)
        world.advance(ant.arrives_at)
        ant.refresh_from_db()
        self.assertEqual(ant.instance, self.exterior)

    def test_new_order_starts_from_the_current_position(self):
        ant = self.ant('worker', self.exterior)
        now = time.time()
        world.order(self.player, ant.pk, now, x=ant.x + 300, y=ant.y + 300)
        ant.refresh_from_db()
        expected = ant.position(now + 1)
        world.order(self.player, ant.pk, now + 1, x=100, y=100)
        ant.refresh_from_db()
        self.assertLess(math.dist(expected, ant.path[0]), .2)

    def test_everybody_climbs(self):
        for slug in ('queen', 'honeypot', 'major'):
            ant = self.ant(slug, self.interior)
            Unit.objects.filter(pk=ant.pk).update(instance=self.exterior, room=None, x=4000, y=2100, path=[], arrives_at=None)
            portal = self.exterior.portals.filter(target__kind='plant').first()
            self.assertEqual(self.send(ant, {'portal': portal.pk}).status_code, 200)
            ant.refresh_from_db()
            world.arrive(ant, ant.arrives_at)
            branch = portal.target.plant.branches.first()
            self.assertEqual(self.send(ant, {'x': branch.x1, 'y': branch.y1}).status_code, 200)

    def test_honeypots_leave_freely_and_hang_on_free_tips(self):
        hall, nursery = self.room('honeypot_hall'), self.room('nursery')
        unit = self.ant('honeypot', self.interior)
        world.order(self.player, unit.pk, time.time(), x=nursery.x, y=nursery.y)
        unit.refresh_from_db()
        self.assertLess(math.dist(unit.path[-1], (nursery.x, nursery.y)), 1)
        world.order(self.player, unit.pk, time.time(), x=hall.x, y=hall.y)
        unit.refresh_from_db()
        tips = [tip for _, tip in stalactites(hall)]
        self.assertLess(min(math.dist(unit.path[-1], tip) for tip in tips), .2)
        for other in self.interior.units.filter(type=unit.type).exclude(pk=unit.pk):
            self.assertGreater(math.dist(unit.path[-1], (other.x, other.y)), 5)

    # ------------------------------------------------------------ carrying

    def settle(self, unit):
        """Let the unit finish its order, however long it chases its target."""
        unit.refresh_from_db()
        while unit.arrives_at and (unit.action or unit.destination_id):
            now = unit.arrives_at
            world.arrive(unit, now)
            unit.refresh_from_db()
        return now

    def test_carry_everything_and_drop_it_at_the_right_spot(self):
        entrance = self.room('crossing')
        ant = self.ant('worker', self.interior)
        now = time.time()
        for slug in ('egg', 'larva', 'cocoon'):
            thing = self.interior.units.filter(type__slug=slug).first()
            world.order(self.player, ant.pk, now, action='grab', unit_id=thing.pk)
            now = self.settle(ant)
            self.assertEqual(ant.cargo, thing)
            world.order(self.player, ant.pk, now, action='drop', x=entrance.x, y=entrance.y)
            now = self.settle(ant)
            thing.refresh_from_db()
            self.assertIsNone(thing.carrier)
            # Right there, or beside what already lies there.
            self.assertLess(math.dist((thing.x, thing.y), (entrance.x, entrance.y)), {'egg': 2, 'larva': 25, 'cocoon': 40}[slug])

    def test_a_seed_follows_its_carrier_inside(self):
        ant = self.ant('worker', self.exterior)
        seed = self.exterior.items.first()
        world.order(self.player, ant.pk, time.time(), action='grab', item_id=seed.pk)
        now = self.settle(ant)
        portal = self.exterior.portals.get(label='Enter the anthill', tiny=False)
        world.order(self.player, ant.pk, now, portal_id=portal.pk)
        self.settle(ant)
        seed.refresh_from_db()
        self.assertEqual((seed.carrier, seed.instance), (ant, self.interior))
        seeds = self.client.get(f'/api/instances/{self.interior.sha}/state/').json()['items']
        self.assertEqual([s['carrier'] for s in seeds], [ant.sha])

    def arena(self, *ants, instance=None, foe='woodlouse', x=3000, y=2700):
        """An enemy alone with some ants, set down around it at given distances."""
        self.player.units.filter(type__slug__in=('worker', 'major')).exclude(pk__in=[ant.pk for ant, _ in ants]).delete()
        foe = Unit.objects.filter(type__slug=foe).first()
        Unit.objects.filter(pk=foe.pk).update(instance=instance or self.exterior, x=x, y=y, heading=0, path=[], arrives_at=None,
                                              idle_until=1e9, room=None)
        for i, (ant, distance) in enumerate(ants):
            Unit.objects.filter(pk=ant.pk).update(instance=instance or self.exterior, x=x + distance, y=y + 25 * i, room=None,
                                                  idle_until=1e9, path=[], arrives_at=None)
            ant.refresh_from_db()
        foe.refresh_from_db()
        return foe

    def fight(self, now, until, limit=120):
        while not until():
            now += 1
            self.assertLess(now, limit)
            world.advance(now)
        return now

    def recruits(self, slug, count):
        return [Unit.objects.create(type=UnitType.objects.get(slug=slug), instance=self.exterior, owner=self.player, x=1, y=1)
                for _ in range(count)]

    def test_a_hunt_needs_blows_then_gives_the_example_of_carving(self):
        ant, helper = self.recruits('worker', 2)
        foe = self.arena((ant, 200), (helper, 260), foe='silverfish')
        self.assertEqual(self.send(ant, {'action': 'hunt', 'unit': foe.sha}).status_code, 200)
        with patch('game.collective.random.random', return_value=.99), patch('game.economy.settle'):
            now = self.fight(0, lambda: not Unit.objects.filter(pk=foe.pk).exists())
            self.assertGreaterEqual(now, 3)
            carcass = Item.objects.get(type__slug='dead_silverfish')
            self.assertEqual(carcass.proteins, 5)
            ant.refresh_from_db()
            helper.refresh_from_db()
            self.assertEqual((ant.quest.kind, ant.action), ('carcass', ''))
            self.assertIsNone(helper.quest)   # a fight is no quest
            helper.delete()
            before = Player.objects.get(pk=self.player.pk).protein
            self.fight(now, lambda: Player.objects.get(pk=self.player.pk).protein == before + 5, limit=2000)
        self.assertFalse(Item.objects.filter(type__slug__in=('dead_silverfish', 'insect_piece')).exists())

    def test_two_ants_bite_and_the_others_spray(self):
        workers, majors = self.recruits('worker', 4), self.recruits('major', 1)
        foe = self.arena(*[(ant, 150 + 20 * i) for i, ant in enumerate(workers + majors)], foe='ladybird')
        for ant in workers + majors:
            combat.engage(ant, foe, 0)
            ant.save()
        with patch('game.models.UnitType.life', 1e6):
            for t in range(1, 21):
                world.advance(t)
        foe.refresh_from_db()
        spots = {}
        for ant in workers + majors:
            ant.refresh_from_db()
            spots[ant] = combat.in_contact(ant, foe)
        self.assertEqual(sum(spots.values()), 2)
        self.assertTrue(spots[majors[0]])   # majors first
        front = [ant for ant in spots if spots[ant]]
        self.assertGreater(math.dist((front[0].x, front[0].y), (front[1].x, front[1].y)), 30)
        for ant in set(spots) - set(front):
            self.assertLess(math.dist((ant.x, ant.y), (foe.x, foe.y)), 135)
        wounds = foe.wounds
        with patch('game.models.UnitType.life', 1e6):
            world.advance(21)
        foe.refresh_from_db()
        self.assertAlmostEqual(foe.wounds - wounds, 2 + 1.5 + 3 * .4, delta=.1)

    def test_another_ant_takes_the_place_of_a_dead_one(self):
        ants = self.recruits('worker', 4)
        foe = self.arena(*[(ant, 150 + 20 * i) for i, ant in enumerate(ants)], foe='spider')
        for ant in ants:
            combat.engage(ant, foe, 0)
            ant.save()
        now = self.fight(0, lambda: len([a for a in Unit.objects.filter(pk__in=[a.pk for a in ants])]) == 2)
        world.advance(now + 1)
        for t in range(2, 5):
            world.advance(now + t)
        self.assertLess(Unit.objects.filter(pk__in=[a.pk for a in ants]).count(), 3)
        spider = Unit.objects.get(pk=foe.pk)
        self.assertGreater(spider.wounds, 0)

    def test_a_spider_kills_a_worker_at_once_but_not_a_major(self):
        for slug, *blows in (('worker', 1, 1, 1), ('major', 2, 3, 3)):
            life = UnitType.objects.get(slug=slug).life
            self.assertEqual([math.ceil(life / UnitType.objects.get(slug=foe).melee) for foe in ('spider', 'amazon_worker', 'amazon_queen')], blows)

    def test_a_queen_does_not_get_out_of_an_inhabited_lair(self):
        spider = Unit.objects.filter(type__slug='spider').exclude(room=None).first()
        lair, queen = spider.room, self.player.units.get(type__slug='queen')
        door = min(lair.instance.portals.filter(target=self.exterior), key=lambda p: math.dist((p.x, p.y), (lair.x, lair.y)))
        Unit.objects.filter(pk=spider.pk).update(x=lair.x - lair.rx * .8, y=lair.y)
        Unit.objects.filter(pk=queen.pk).update(instance=lair.instance, x=lair.x + lair.rx * .8, y=lair.y, room=lair, path=[], arrives_at=None, hangs=False)
        queen.refresh_from_db()
        self.assertEqual(self.send(queen, {'portal': door.pk}).status_code, 200)
        self.fight(Clock.objects.get().time, lambda: not Unit.objects.filter(pk=queen.pk).exists(), limit=30)
        self.assertEqual(Unit.objects.get(pk=spider.pk).instance, lair.instance)

    def test_a_harmless_insect_runs_away(self):
        ant, = self.recruits('worker', 1)
        foe = self.arena((ant, 60), foe='woodlouse')
        combat.engage(ant, foe, 0)
        ant.save()
        with patch('game.models.UnitType.life', 1e6):
            self.fight(0, lambda: Unit.objects.get(pk=foe.pk).wounds > 0, 30)
        runner = Unit.objects.get(pk=foe.pk)
        ant.refresh_from_db()
        self.assertTrue(runner.path)
        self.assertGreater(math.dist(runner.path[-1][:2], (ant.x, ant.y)), math.dist((runner.x, runner.y), (ant.x, ant.y)))
        self.assertEqual(runner.action, '')

    def test_wounds_heal_by_one_per_minute(self):
        ant = self.ant('worker', self.interior)
        ant.wounds, ant.wounded_at = 5, 100
        self.assertEqual([ant.wounds_at(100), ant.wounds_at(220), ant.wounds_at(1000)], [5, 3, 0])

    def test_a_struck_ant_strikes_back_with_its_colony(self):
        ant, friend, far = self.recruits('worker', 3)
        foe = self.arena((ant, 100), (friend, 250), (far, 900), foe='ladybird')
        seed = Item.objects.create(type=ItemType.objects.get(slug='grass'), instance=self.exterior, x=1, y=1, rotation=0, carrier=ant)
        combat.engage(foe, ant, 0)
        foe.save()
        self.fight(0, lambda: Unit.objects.get(pk=ant.pk).action == 'fight', 20)
        seed.refresh_from_db()
        self.assertIsNone(seed.carrier)
        friend.refresh_from_db()
        far.refresh_from_db()
        self.assertEqual((friend.action, far.action), ('fight', ''))

    def test_the_spider_attacks_ants_and_the_ladybird_aphids(self):
        spider = Unit.objects.filter(type__slug='spider').exclude(room=None).first()
        intruder = self.ant('worker', self.interior)
        Unit.objects.filter(pk=intruder.pk).update(x=spider.x + 200, y=spider.y, room=spider.room, idle_until=1e9)
        combat.advance(1)
        spider.refresh_from_db()
        self.assertEqual((spider.action, spider.target_unit), ('fight', intruder))
        ladybird = Unit.objects.filter(type__slug='ladybird', instance__kind='plant').first()
        aphid = ladybird.instance.units.filter(type__slug='aphid').first()
        Unit.objects.filter(pk=ladybird.pk).update(x=aphid.x, y=aphid.y, path=[], arrives_at=None, action='', target_unit=None)
        herd = ladybird.instance.units.filter(type__category='aphid')
        before = herd.count()
        for t in range(2, 8):
            combat.advance(t)
        self.assertEqual(herd.count(), before - 1)
        ladybird.refresh_from_db()
        self.assertEqual((ladybird.stage, ladybird.fed_until), (1, 0))   # the frenzy goes on

    def test_two_ants_fight_on_both_sides_of_a_branch(self):
        ladybird = Unit.objects.filter(type__slug='ladybird', instance__kind='plant').first()
        branch = max(ladybird.instance.plant.branches.all(), key=lambda b: abs(b.x1 - b.x0))
        line = branch_curve(branch)
        ladybird.instance.units.filter(type__category='aphid').delete()
        ants = self.recruits('worker', 2)
        x, y = line[len(line) // 2]
        self.arena(*[(ant, 0) for ant in ants], instance=ladybird.instance, foe='ladybird', x=x, y=y)
        foe = Unit.objects.get(instance=ladybird.instance, x=x, y=y, type__slug='ladybird')
        Unit.objects.filter(pk=foe.pk).update(heading=math.atan2(branch.y1 - branch.y0, branch.x1 - branch.x0))
        for i, ant in enumerate(ants):
            Unit.objects.filter(pk=ant.pk).update(x=line[1 + i][0], y=line[1 + i][1])
            ant.refresh_from_db()
            combat.engage(ant, foe, 0)
            ant.save()
        with patch('game.models.UnitType.life', 1e6):
            for t in range(1, 25):
                world.advance(t)
        sides = [Unit.objects.get(pk=ant.pk).x - Unit.objects.get(pk=foe.pk).x for ant in ants]
        self.assertLess(sides[0] * sides[1], 0)

    def test_two_ants_after_the_last_protein(self):
        first, second = self.exterior.units.filter(type__slug='worker', owner=self.player)[:2]
        carcass = Item.objects.create(type=ItemType.objects.get(slug='dead_springtail'), instance=self.exterior,
                                      x=first.x, y=first.y + 100, rotation=0, proteins=1)
        for ant in (first, second):
            Unit.objects.filter(pk=ant.pk).update(x=carcass.x, y=carcass.y - 100, idle_until=0)
            self.assertEqual(self.send(ant, {'action': 'carve', 'item': carcass.pk}).status_code, 200)
        self.assertEqual(self.send(first, {'action': 'grab', 'item': carcass.pk}).status_code, 409)
        self.assertEqual(self.send(first, {'action': 'carve', 'item': carcass.pk}).status_code, 200)
        first.refresh_from_db()
        world.advance(first.arrives_at + 1)
        self.assertEqual(Item.objects.filter(type__slug='insect_piece').count(), 1)
        self.assertFalse(Item.objects.filter(pk=carcass.pk).exists())

    def test_two_ants_cannot_hold_the_same_egg(self):
        first, second = self.interior.units.filter(type__slug='worker')[:2]
        egg = self.interior.units.filter(type__slug='egg').first()
        for ant in (first, second):
            world.order(self.player, ant.pk, time.time(), action='grab', unit_id=egg.pk)
        self.settle(first)
        self.settle(second)
        self.assertEqual((first.cargo, second.cargo), (egg, None))

    def test_refused_loads(self):
        worker, queen = self.ant('worker', self.interior), self.ant('queen', self.interior)
        eggs = self.interior.units.filter(type__slug='egg')
        self.assertEqual(self.send(worker, {'action': 'grab', 'unit': queen.sha}).status_code, 409)
        self.assertEqual(self.send(worker, {'action': 'drop', 'x': 1, 'y': 1}).status_code, 409)
        self.assertEqual(self.send(worker, {'action': 'grab', 'unit': eggs[0].sha}).status_code, 200)
        self.settle(worker)
        self.assertEqual(self.send(worker, {'action': 'grab', 'unit': eggs[1].sha}).status_code, 409)

    def visitor(self, slug, room, owner=None):
        """An ant that stands in the middle of a room, idle."""
        return Unit.objects.create(type=UnitType.objects.get(slug=slug), owner=owner or self.player, instance=room.instance, x=room.x, y=room.y, room=room, idle_until=1e9)

    def test_brood_belongs_to_the_last_ant_that_touched_it(self):
        amazon = self.interior.units.filter(type__slug='amazon_worker').first()
        self.assertEqual(self.send(amazon, {'x': 1, 'y': 1}).status_code, 409)
        cradle = Room.objects.get(type__slug='nursery', owner=amazon.owner)
        egg = cradle.units.filter(type__slug='amazon_egg').first()
        thief = self.visitor('worker', cradle)
        self.assertEqual(self.send(thief, {'action': 'hunt', 'unit': egg.sha}).status_code, 409)
        self.assertEqual(self.send(thief, {'action': 'grab', 'unit': egg.sha}).status_code, 200)
        self.settle(thief)
        egg.refresh_from_db()
        self.assertEqual((egg.carrier, egg.owner), (thief, self.player))
        # A meal is enough too, and an ant feeds any larva that lies at home.
        larva = self.interior.units.filter(type__slug='larva', owner=self.player).first()
        Unit.objects.filter(pk=larva.pk).update(owner=amazon.owner)
        self.interior.units.filter(type__slug='larva').exclude(pk=larva.pk).delete()
        nurse = self.visitor('worker', larva.room)
        self.assertTrue(collective.visit(nurse, 'larva', 0))
        self.assertEqual(nurse.target_unit, larva)
        nurse.action = 'feed'
        collective.end_trophallaxis(nurse, 0)
        larva.refresh_from_db()
        self.assertEqual(larva.owner, self.player)
        # Its caste does not change: here, an amazon for the colony.
        self.player.protein = 100
        while Unit.objects.filter(pk=egg.pk, type__category='brood').exists():
            economy.raise_brood(self.player, 600, 0)
        egg.refresh_from_db()
        self.assertEqual((egg.type.slug, egg.owner), ('amazon_worker', self.player))

    def test_a_colony_without_any_room_moves_no_soil(self):
        ant = self.ant('worker', self.interior)
        ant.quest = Quest.objects.create(kind='soil')
        Room.objects.filter(owner=self.player).update(owner=None)
        self.assertFalse(collective.work(ant, 0))
        economy.pick_up_new(ant, 'soil')
        self.assertFalse(collective.work(ant, 0))

    def test_raids_are_an_example(self):
        cradle = Room.objects.get(type__slug='nursery', owner__amazon=True)
        Unit.objects.filter(owner=cradle.owner, type__category='ant').delete()
        queen = self.player.units.get(type__slug='queen')
        eggs = list(cradle.units.filter(type__category='brood'))
        for slug in ('worker', 'amazon_worker'):
            raider, recruit = self.visitor(slug, cradle), self.visitor(slug, cradle)
            egg = eggs.pop()
            world.order(self.player, raider.pk, 0, action='grab', unit_id=egg.pk)
            raider.refresh_from_db()
            self.assertEqual((raider.quest.kind, raider.quest.room), ('loot', cradle))
            self.assertTrue(collective.may_join(recruit, raider.quest, 0))
            # She brings it next to her queen, then comes back for more.
            with patch('game.collective.random.random', return_value=.99):
                now = self.live(0, lambda: Unit.objects.filter(pk=egg.pk, carrier=None, owner=self.player).exists())
                egg.refresh_from_db()
                self.assertEqual(egg.instance, queen.instance)
                self.assertLess(math.dist((egg.x, egg.y), queen.position(now)), 250)
                self.live(now, lambda: Unit.objects.filter(carrier=raider).exclude(pk=egg.pk).exists())
            self.assertIn(raider.cargo, eggs)
            Unit.objects.filter(pk__in=(raider.pk, recruit.pk)).delete()
        # Nothing to take from a room that has become theirs, and an AI sorts its brood itself.
        Room.objects.filter(pk=cradle.pk).update(owner=self.player)
        raider = self.visitor('worker', cradle)
        self.assertFalse(collective.plunder(raider, Room.objects.get(pk=cradle.pk), 0))
        Unit.objects.filter(pk=eggs[-1].pk).update(carrier=raider)
        self.player.ai = True
        self.player.save()
        raider.refresh_from_db()
        self.assertFalse(collective.work(raider, 0))

    def test_amazons_only_hunt_and_raid(self):
        plant = self.plant
        queen, worker = (Unit.objects.create(type=UnitType.objects.get(slug=slug), owner=self.player, instance=plant, x=1350, y=3000) for slug in ('amazon_queen', 'amazon_worker'))
        aphid, leaf = plant.units.filter(type__slug='aphid').first(), Leaf.objects.filter(branch__plant=plant.plant).first()
        Unit.objects.filter(pk=aphid.pk).update(drop=1)
        for body in ({'action': 'sip', 'unit': aphid.sha}, {'action': 'grab', 'unit': aphid.sha}, {'action': 'cut', 'leaf': leaf.pk}):
            for ant in (queen, worker):
                self.assertEqual(self.send(ant, body).status_code, 409, body)
        nursery, seed = self.room('nursery'), self.exterior.items.filter(type__slug='grass').first()
        egg = nursery.units.filter(type__slug='egg').first()
        for ant in (queen, worker):
            Unit.objects.filter(pk=ant.pk).update(instance=self.exterior, x=seed.x + 30, y=seed.y)
            self.assertEqual(self.send(ant, {'action': 'grab', 'item': seed.pk}).status_code, 409)
            Unit.objects.filter(pk=ant.pk).update(instance=self.interior, x=nursery.x, y=nursery.y)
            self.assertEqual(self.send(ant, {'action': 'dig', 'x': nursery.x, 'y': nursery.y}).status_code, 409)
            self.assertEqual(self.send(ant, {'action': 'grab', 'unit': egg.sha}).status_code, 200)
            ant.refresh_from_db()
        self.assertEqual({kind for kind in Quest.Kind.values if collective.able(worker, kind)}, {'carcass', 'chain', 'loot'})
        self.assertFalse(collective.idle(queen, 1e9))   # she only does what the player says
        worker.quest = Quest.objects.create(kind='carcass', instance=self.interior)
        with patch('game.collective.random.random', side_effect=[.05, .5]):
            collective.delivered(worker, 1e9)
        self.assertEqual(worker.quest.kind, 'chain')

    # ------------------------------------------------------------ honeydew

    def branch_with_aphids(self, count=1):
        """A bare branch of the plant, and that many adults moved to it."""
        branch = self.plant.plant.branches.exclude(aphids=None).first()
        aphids = list(self.plant.units.filter(type__slug='aphid').select_related('type'))
        for aphid in self.plant.units.filter(type__category='aphid', branch=branch).select_related('type'):
            economy.settle_aphid(aphid, None, 0)
        for aphid in aphids[:count]:
            aphid.refresh_from_db()
            economy.settle_aphid(aphid, branch, 0)
        return branch, aphids[:count]

    def test_honeydew_fills_the_ant_and_grows_back(self):
        ant = self.ant('worker', self.plant)
        now = 1e6
        aphids = list(self.plant.units.filter(type__category='aphid', drop_rate__gt=0).select_related('type'))
        for aphid in aphids[:world.MAX_HONEYDEW]:
            world.order(self.player, ant.pk, now, action='sip', unit_id=aphid.pk)
            now = self.settle(ant)
        self.assertEqual(ant.honeydew, world.MAX_HONEYDEW)
        with self.assertRaisesMessage(world.Refused, 'full'):
            world.order(self.player, ant.pk, now, action='sip', unit_id=aphids[-1].pk)
        aphid.refresh_from_db()
        self.assertEqual(aphid.ripeness(now), 0)
        with self.assertRaisesMessage(world.Refused, 'full'):
            world.order(self.player, ant.pk, now, action='sip', unit_id=aphid.pk)

    def test_the_aphids_of_a_branch_share_its_photosynthesis(self):
        for count in (1, 3):
            branch, aphids = self.branch_with_aphids(count)
            light = 3 * branch.leaves.count()
            for aphid in aphids:
                aphid.refresh_from_db()
                self.assertAlmostEqual(1 / aphid.drop_rate, 600 * count / light)
        leaf = branch.leaves.first()
        economy.cut_leaf(self.ant('worker', self.plant), leaf, 0)
        aphid.refresh_from_db()
        self.assertAlmostEqual(1 / aphid.drop_rate, 600 * 3 / (light - 1))

    def test_aphids_only_produce_on_a_side_branch(self):
        branch, (aphid,) = self.branch_with_aphids()
        aphid.refresh_from_db()
        aphid.drop, aphid.drop_at = .5, 0
        aphid.save()
        ant = self.ant('worker', self.plant)
        world.take(ant, aphid, 'grab', 0)
        aphid.refresh_from_db()
        self.assertEqual((aphid.branch, aphid.ripeness(1e6)), (None, .5))
        ant.x, ant.y, ant.heading = self.plant.plant.stem_x, self.plant.plant.stem_foot - 100, math.pi / 2
        world.put_down(ant, 0)
        aphid.refresh_from_db()
        self.assertEqual((aphid.carrier, aphid.branch, aphid.ripeness(1e6)), (None, None, .5))
        world.take(ant, aphid, 'grab', 0)
        ant.x, ant.y, ant.heading = branch.x1, branch.y1, 0
        world.put_down(ant, 0)
        aphid.refresh_from_db()
        self.assertEqual((aphid.branch, aphid.ripeness(1e6)), (branch, 1))

    def test_aphids_grow_then_breed_with_time(self):
        branch, (aphid,) = self.branch_with_aphids()
        Unit.objects.filter(type__category='aphid').update(grows_at=None)
        Unit.objects.filter(pk=aphid.pk).update(type=UnitType.objects.get(slug='small_baby_aphid'), grows_at=1800)
        for now, slug in ((1799, 'small_baby_aphid'), (1800, 'baby_aphid'), (3599, 'baby_aphid'), (3600, 'aphid'), (5399, 'aphid')):
            economy.age_aphids(now)
            aphid.refresh_from_db()
            self.assertEqual((aphid.type.slug, branch.aphids.count()), (slug, 1))
        economy.age_aphids(5400)
        self.assertEqual(sorted(branch.aphids.values_list('type__slug', flat=True)), ['aphid', 'small_baby_aphid'])
        # A branch only has so much room, and an aphid that is not on a branch does not breed.
        for i in range(12):
            economy.age_aphids(7200 + 1800 * i)
        crowd = branch.aphids.count()
        herd = [(a.x, a.y) for a in branch.aphids.all()]
        self.assertGreaterEqual(min(math.dist(a, b) for a in herd for b in herd if a != b), 28)
        economy.age_aphids(1e6)
        self.assertEqual(branch.aphids.count(), crowd)
        alone = branch.aphids.filter(type__slug='aphid').first()
        economy.settle_aphid(alone, None, 1e6)
        Unit.objects.filter(type__category='aphid').exclude(pk=alone.pk).update(grows_at=None)
        economy.age_aphids(2e6)
        self.assertEqual(branch.aphids.count(), crowd - 1)

    def test_a_herd_only_grows_where_it_feeds(self):
        branch, (aphid,) = self.branch_with_aphids()
        ant = self.ant('worker', self.plant)
        Unit.objects.filter(pk=aphid.pk).update(type=UnitType.objects.get(slug='small_baby_aphid'), grows_at=1800)
        economy.age_aphids(1000)
        aphid.refresh_from_db()
        world.take(ant, aphid, 'grab', 1000)
        for now in (1000, 5000):
            economy.age_aphids(now)   # carried around: 800 s are left
        aphid.refresh_from_db()
        self.assertEqual(aphid.type.slug, 'small_baby_aphid')
        ant.x, ant.y, ant.heading = branch.x1, branch.y1, 0
        world.put_down(ant, 5000)
        for now, slug in ((5000, 'small_baby_aphid'), (5799, 'small_baby_aphid'), (5800, 'baby_aphid')):
            economy.age_aphids(now)
            aphid.refresh_from_db()
            self.assertEqual(aphid.type.slug, slug)
        # A root mealybug only lives in its room.
        room, nursery = self.room('mealybug_room'), self.room('nursery')
        bug = Unit.objects.create(type=UnitType.objects.get(slug='small_baby_mealybug'), instance=nursery.instance, x=nursery.x, y=nursery.y, room=nursery, grows_at=1800)
        economy.age_aphids(1e5)
        bug.refresh_from_db()
        self.assertEqual((bug.type.slug, bug.grows_at), ('small_baby_mealybug', None))
        Unit.objects.filter(pk=bug.pk).update(instance=room.instance, x=room.x, y=room.y, room=room)
        for now in (1e5, 2e5):
            economy.age_aphids(now)
        bug.refresh_from_db()
        self.assertEqual(bug.type.slug, 'baby_mealybug')

    def test_aphids_never_move(self):
        self.assertFalse(world.due(1e9).filter(type__category='aphid').exists())

    def test_dry_aphids_give_nothing(self):
        ant = self.ant('worker', self.plant)
        aphid = self.plant.units.filter(type__slug='small_baby_aphid').first()
        aphid.drop, aphid.drop_rate = .5, 0
        aphid.save()
        self.assertEqual(self.send(ant, {'action': 'sip', 'unit': aphid.sha}).status_code, 409)

    # ------------------------------------------------------------ leaves

    def test_a_leaf_is_cut_in_three_times_for_the_fungus(self):
        ant = self.ant('worker', self.plant)
        leaf = Leaf.objects.filter(branch__plant=self.plant.plant).first()
        garden = self.room('fungus_garden')
        now = 0
        for left in (2, 1, 0):
            world.order(self.player, ant.pk, now, action='cut', leaf_id=leaf.pk)
            now = self.settle(ant)
            leaf.refresh_from_db()
            self.assertEqual((leaf.pieces, ant.cargo.type.slug), (left, 'leaf_piece'))
            ant.cargo.delete()
        with self.assertRaises(world.Refused):
            world.order(self.player, ant.pk, now, action='cut', leaf_id=leaf.pk)
        Item.objects.create(type=ItemType.objects.get(slug='mash'), instance=self.interior,
                            x=garden.x, y=garden.y, rotation=0, room=garden)
        self.assertAlmostEqual(economy.digest(self.player, 5 * 3600), 2.5)
        self.assertAlmostEqual(economy.digest(self.player, 50 * 3600), 2.5)
        self.assertEqual(economy.digest(self.player, 3600), 0)

    def test_leaves_are_mashed_into_the_fungus(self):
        ant, garden = self.ant('worker', self.interior), self.room('fungus_garden')
        Unit.objects.filter(pk=ant.pk).update(quest=None, held_until=1e9)
        piece = Item.objects.create(type=ItemType.objects.get(slug='leaf_piece'), instance=self.interior,
                                    x=0, y=0, rotation=0, carrier=ant)
        world.order(self.player, ant.pk, 0, action='drop', x=garden.x, y=garden.y)
        ant.refresh_from_db()
        now = ant.arrives_at
        world.arrive(ant, now)
        self.assertEqual((ant.action, ant.idle_until), ('mash', now + 60))
        collective.wake(ant, now + 60)
        piece.refresh_from_db()
        self.assertEqual((piece.type.slug, piece.carrier, piece.room, ant.action), ('mash', None, garden, ''))
        state = self.client.get(f'/api/instances/{self.interior.sha}/state/').json()
        self.assertNotIn(piece.pk, [item['id'] for item in state['items']])   # within the fungus
        self.assertEqual(self.send(ant, {'action': 'grab', 'item': piece.pk}).status_code, 409)

    # ------------------------------------------------------------ stocks

    def test_storage_counts_hanging_honeypots_only(self):
        self.assertEqual(economy.storage(self.player), (3 * 20 + 100, 100 + 50 + 150 + 100))
        pot = self.ant('honeypot', self.interior)
        nursery = self.room('nursery')
        world.order(self.player, pot.pk, 0, x=nursery.x, y=nursery.y)
        self.assertEqual(economy.storage(self.player)[0], 2 * 20 + 100)

    def test_seeds_need_ten_major_hours(self):
        mill = self.room('mill')
        seed = Item.objects.create(type=ItemType.objects.get(slug='daisy'), instance=self.interior,
                                   x=mill.x + 220, y=mill.y, rotation=0, room=mill)
        self.assertEqual(economy.grind(self.player, 3600), 0)   # nobody was told to
        for major in self.interior.units.filter(type__slug='major'):
            self.assertEqual(self.send(major, {'action': 'grind', 'item': seed.pk}).status_code, 200)
            major.refresh_from_db()
            world.arrive(major, major.arrives_at)
        self.assertEqual(economy.millers(self.player).count(), 2)
        self.assertAlmostEqual(economy.grind(self.player, 4 * 3600), 8)
        self.assertAlmostEqual(economy.grind(self.player, 3600), 2)
        seed.refresh_from_db()
        self.assertEqual((seed.type.slug, seed.carrier.type.slug), ('bread', 'major'))
        self.assertEqual(economy.grind(self.player, 3600), 0)
        with patch('game.collective.random.random', return_value=.99), patch('game.economy.settle'):
            self.run_world(max(m.departed_at for m in self.interior.units.filter(type__slug='major')) + 60, 40)
        self.assertFalse(Item.objects.filter(pk=seed.pk).exists())   # lost in the heap of bread

    def seed_in_the_mill(self, dx, dy):
        mill = self.room('mill')
        return Item.objects.create(type=ItemType.objects.get(slug='grass'), instance=self.interior,
                                   x=mill.x + dx, y=mill.y + dy, rotation=0, room=mill)

    def test_only_majors_are_told_or_recruited_to_grind(self):
        worker, major, seed = self.ant('worker', self.interior), self.ant('major', self.interior), self.seed_in_the_mill(220, 0)
        self.assertEqual(self.send(worker, {'action': 'grind', 'item': seed.pk}).status_code, 409)
        self.assertEqual(self.send(major, {'action': 'grind', 'item': self.exterior.items.first().pk}).status_code, 409)
        quest = Quest.objects.create(kind='mill', instance=self.interior, room=self.room('mill'))
        self.assertEqual([collective.may_join(ant, quest, 1) for ant in (worker, major)], [False, True])

    def test_a_major_grinds_the_seed_it_was_shown_then_the_next_one(self):
        major = self.ant('major', self.interior)
        self.alone(major)
        other, shown = self.seed_in_the_mill(-220, 0), self.seed_in_the_mill(220, 0)
        self.assertEqual(self.send(major, {'action': 'grind', 'item': shown.pk}).status_code, 200)
        major.refresh_from_db()
        now = self.run_world(major.departed_at, 20)
        for seed in (shown, other):
            major.refresh_from_db()
            seed.refresh_from_db()
            self.assertGreater(seed.work, 0)
            self.assertLess(math.dist((major.x, major.y), (seed.x, seed.y)), 64)
            turn = math.atan2(seed.y - major.y, seed.x - major.x) - major.heading
            self.assertGreater(math.cos(turn), .95)
            Item.objects.filter(pk=seed.pk).update(work=1e6)
            with patch('game.collective.random.random', return_value=.99):
                now = self.run_world(now, 40)
        major.refresh_from_db()
        self.assertEqual((major.quest.kind, major.room), ('mill', self.room('mill')))   # waits for more

    def test_fungus_is_moved_around(self):
        ant = self.ant('worker', self.interior)
        self.alone(ant)
        Unit.objects.filter(pk=ant.pk).update(quest=Quest.objects.create(kind='tend'), idle_until=0)
        with patch('game.collective.random.random', return_value=.99):
            carried = 0
            for t in range(1, 120):
                world.advance(t)
                carried += Item.objects.filter(type__slug='fungus', carrier=ant).exists()
        self.assertGreater(carried, 0)
        self.assertLess(Item.objects.filter(type__slug='fungus').count(), 2)

    def test_ants_eat_one_sugar_every_five_hours(self):
        self.player.sugar = 1000
        ants = self.player.units.filter(type__category='ant').count()
        economy.eat(self.player, 5 * 3600 + 1, 0)
        self.assertEqual(self.player.sugar, 1000 - ants)

    def test_missing_sugar_kills_winged_ants_then_the_queen_last(self):
        ants = self.player.units.filter(type__category='ant')
        ants.filter(type__slug='amazon_worker').delete()
        ants.update(grows_at=None)
        before = ants.count()
        self.player.sugar = 2
        economy.eat(self.player, 5 * 3600 * 5.5 / before, 0)
        self.assertEqual((ants.count(), self.player.sugar), (before - 3, 0))
        self.assertEqual(set(ants.filter(type__slug__in=('princess', 'prince', 'queen')).values_list('type__slug', flat=True)), {'princess', 'prince', 'queen'})
        for left in (3, 1, 0):
            self.player.hunger = ants.count() - left + .01
            economy.eat(self.player, 1, 0)
            self.assertEqual(ants.count(), left)
            self.assertEqual(ants.filter(type__slug='queen').exists(), left > 0)
        # Every one of them can be eaten, even those that hung from the ceiling.
        dead = Item.objects.filter(type__slug__startswith='dead_')
        self.assertEqual(dead.count(), before)
        self.assertEqual({item.type.slug: item.proteins for item in dead}, {
            'dead_worker': 2, 'dead_honeypot': 2, 'dead_major': 4, 'dead_princess': 4, 'dead_prince': 4, 'dead_queen': 10})
        hall = self.room('honeypot_hall')
        self.assertTrue(all(item.y > hall.y for item in dead.filter(type__slug='dead_honeypot')))

    # ------------------------------------------------------------ brood

    def raise_egg(self, caste, slug_of_room, proteins=100):
        self.player.units.filter(type__category='brood').delete()
        self.player.protein = proteins
        room = self.room(slug_of_room)
        egg = Unit.objects.create(type=UnitType.objects.get(slug='egg'), caste=UnitType.objects.get(slug=caste),
                                  owner=self.player, instance=self.interior, x=room.x, y=room.y, room=room, fed_until=600)
        minutes = 0
        while Unit.objects.filter(pk=egg.pk, type__category='brood').exists():
            economy.raise_brood(self.player, 60, 0)
            minutes += 1
        return egg, minutes

    def test_brood_time_and_cost(self):
        for caste, minutes, cost in (('worker', 50, 5), ('major', 110, 11)):
            egg, spent = self.raise_egg(caste, 'granary')
            egg.refresh_from_db()
            self.assertEqual((egg.type.slug, spent, self.player.protein), (caste, 10 + minutes, 100 - cost))

    def test_nursery_hatchery_and_fungus_depend_on_the_depth(self):
        for slug, speeds in (('nursery', [1.5, 1.75, 2]), ('hatchery', [2, 1.75, 1.5])):
            room = self.room(slug)
            for level, speed in zip((-1, -2, -3), speeds):
                with patch.object(room.instance, 'level', level):
                    self.assertEqual(economy.care(room), speed)
        larva = self.interior.units.filter(type__slug='larva').first()
        cocoon = self.interior.units.filter(type__slug='cocoon').first()
        Unit.objects.filter(pk__in=(larva.pk, cocoon.pk)).update(growth=0, fed_until=600)
        economy.raise_brood(self.player, 60, 0)
        larva.refresh_from_db()
        cocoon.refresh_from_db()
        self.assertEqual((larva.room.type.slug, larva.growth, cocoon.room.type.slug, cocoon.growth), ('nursery', 90, 'hatchery', 120))
        for garden, proteins in zip(Room.objects.filter(type__slug='fungus_garden').order_by('-instance__level'), (.5, .75)):
            mash = Item.objects.create(type=ItemType.objects.get(slug='mash'), instance=garden.instance, x=garden.x, y=garden.y, rotation=0, room=garden)
            self.assertAlmostEqual(economy.digest(self.player, 3600), proteins)
            mash.delete()

    def test_missing_protein_kills_larvae(self):
        egg, minutes = self.raise_egg('worker', 'granary', proteins=2)
        self.assertFalse(Unit.objects.filter(pk=egg.pk).exists())
        self.assertEqual(minutes, 30)

    def test_a_share_of_the_eggs_are_majors_in_the_royal_chamber_only(self):
        queen = self.ant('queen', self.interior)
        eggs = self.player.units.filter(type__slug='egg')
        before = eggs.count()
        world.set_laying(self.player, queen.pk, 0, minutes=5)
        world.set_laying(self.player, queen.pk, 0, majors=40)
        self.player.protein = 10
        economy.lay(self.player, 299)
        self.assertEqual(eggs.count(), before)
        for now, room, dice, caste in ((300, 'royal_chamber', .39, 'major'), (600, 'royal_chamber', .41, 'worker'), (900, 'mill', .39, 'worker')):
            Unit.objects.filter(pk=queen.pk).update(room=self.room(room))
            with patch('game.economy.random.random', return_value=dice):
                economy.lay(self.player, now)
            self.assertEqual(eggs.order_by('pk').last().caste.slug, caste)
        self.assertEqual((eggs.count(), self.player.protein), (before + 3, 7))
        with self.assertRaises(world.Refused):   # still in the mill
            world.set_laying(self.player, queen.pk, 0, majors=50)
        world.set_laying(self.player, queen.pk, 0, minutes=None)
        economy.lay(self.player, 1e6)
        self.assertEqual((eggs.count(), Laying.objects.get().majors), (before + 3, 40))

    def populate(self, number):
        """Bring the population to that number with workers that stand in the garden."""
        ants = self.player.units.filter(type__category='ant')
        workers = ants.filter(type__slug='worker', instance=self.exterior)
        worker, missing = UnitType.objects.get(slug='worker'), number - ants.count()
        if missing < 0:
            workers.filter(pk__in=list(workers.values_list('pk', flat=True)[:-missing])).delete()
        Unit.objects.bulk_create([Unit(type=worker, owner=self.player, instance=self.exterior, x=4000, y=2200) for _ in range(missing)])

    def next_egg(self):
        """What the queen lays, whatever her pace. She always draws a worker."""
        Laying.objects.update(next_at=0)
        with patch('game.economy.random.random', return_value=.99):
            economy.lay(self.player, 1)
        egg = self.player.units.filter(type__slug__endswith='egg').order_by('pk').last()
        egg.delete()   # room for the next one
        return 'winged' if egg.caste.slug.endswith(('princess', 'prince')) else egg.caste.slug

    def test_the_first_egg_of_some_populations_is_winged_if_nobody_is(self):
        queen, court = self.ant('queen', self.interior), self.room('princely_chamber')
        world.set_laying(self.player, queen.pk, 0, minutes=5)
        self.player.protein = 50
        heirs = self.player.units.filter(type__slug__in=('princess', 'prince'))
        heirs.update(room=self.room('nursery'))   # not counted there
        for number, eggs in ((49, ['worker', 'worker']), (50, ['winged', 'worker']), (51, ['worker']), (60, ['winged']), (50, ['winged', 'worker']), (90, ['winged', 'worker'])):
            self.populate(number)
            self.assertEqual([self.next_egg() for _ in eggs], eggs, number)
        heirs.filter(type__slug='prince').update(room=court)
        for number in (70, 80):
            self.populate(number)
            self.assertEqual(self.next_egg(), 'worker')
        self.populate(99)
        self.assertEqual(self.next_egg(), 'worker')
        # The same for an amazon queen, with princesses and princes of her race.
        heirs.update(room=None)
        Unit.objects.filter(pk=queen.pk).update(type=UnitType.objects.get(slug='amazon_queen'))
        self.populate(70)
        self.assertEqual([self.next_egg() for _ in range(2)], ['winged', 'amazon_worker'])

    def test_a_large_colony_without_winged_ants_lays_nothing_else(self):
        queen, court = self.ant('queen', self.interior), self.room('princely_chamber')
        Unit.objects.filter(pk=queen.pk).update(room=self.room('royal_chamber'))
        world.set_laying(self.player, queen.pk, 0, minutes=5)
        self.player.protein = 50
        heirs = self.player.units.filter(type__slug__in=('princess', 'prince'))
        for number, eggs in ((100, 'worker'), (199, 'worker'), (200, 'worker'), (299, 'worker'), (300, 'winged')):   # two of them
            self.populate(number)
            self.assertEqual([self.next_egg() for _ in range(3)], [eggs] * 3, number)
        self.populate(100)
        heirs.update(room=self.room('nursery'))   # not counted there
        self.assertTrue(economy.heirless(self.player))
        with self.assertRaises(world.Refused):
            world.set_laying(self.player, queen.pk, 0, majors=5)
        Unit.objects.filter(pk=queen.pk).update(room=None)   # anywhere
        self.assertEqual([self.next_egg() for _ in range(3)], ['winged'] * 3)
        # They go to their chamber by themselves.
        princess, nursery = self.player.units.get(type__slug='princess'), self.room('nursery')
        self.assertTrue(princess.winged)
        Unit.objects.filter(pk=princess.pk).update(room=nursery, x=nursery.x, y=nursery.y, idle_until=0, path=[], arrives_at=None)
        for now in range(1, 120):
            for unit in world.due(now).filter(pk=princess.pk).select_related('type', 'instance', 'room__type'):
                world.arrive(unit, now) if unit.arrives_at else collective.wake(unit, now)
        self.assertEqual(Unit.objects.get(pk=princess.pk).room, court)
        self.assertFalse(economy.heirless(self.player))

    def test_a_crowded_room_shares_its_bonus(self):
        hatchery, cocoon, egg = self.room('hatchery'), UnitType.objects.get(slug='cocoon'), UnitType.objects.get(slug='egg')
        hatchery.units.filter(type__category='brood').delete()
        place = {'owner': self.player, 'instance': self.interior, 'room': hatchery, 'x': hatchery.x, 'y': hatchery.y, 'fed_until': 1e6}
        bonus = PARAMS['speed_by_depth']['hatchery'][-self.interior.level - 1] - 1
        for size, places in PARAMS['brood']['places'].items():
            Room.objects.filter(pk=hatchery.pk).update(size=size)
            hatchery.units.filter(type=cocoon).delete()
            young = [Unit.objects.create(type=cocoon, caste=UnitType.objects.get(slug='worker'), **place) for _ in range(places)]
            stray = Unit.objects.create(type=egg, caste=UnitType.objects.get(slug='worker'), **place)   # not at home here: no bonus, no share
            self.assertEqual(economy.care(Room.objects.get(pk=hatchery.pk)), 1 + bonus)
            young += [Unit.objects.create(type=cocoon, caste=UnitType.objects.get(slug='worker'), **place) for _ in range(places // 2)]
            economy.raise_brood(self.player, 100, 0)
            for unit, speed in ((young[0], 1 + bonus * 2 / 3), (young[-1], 1 + bonus * 2 / 3), (stray, 1)):
                unit.refresh_from_db()
                self.assertAlmostEqual(unit.growth, 100 * speed)

    def test_brood_and_seeds_lie_side_by_side(self):
        nursery, ant = self.room('nursery'), self.ant('worker', self.interior)
        nursery.units.filter(type__category='brood').delete()
        cocoons = [Unit.objects.create(type=UnitType.objects.get(slug='cocoon'), owner=self.player, instance=self.interior, carrier=ant, x=0, y=0)]
        things = []
        for i in range(24):
            Unit.objects.filter(pk=ant.pk).update(x=nursery.x, y=nursery.y, room=nursery, path=[], arrives_at=None)
            ant.refresh_from_db()
            if i % 2:
                thing = Item.objects.create(type=ItemType.objects.get(slug='daisy'), instance=self.interior, carrier=ant, x=0, y=0, rotation=0)
            else:
                thing = cocoons.pop() if cocoons else Unit.objects.create(type=UnitType.objects.get(slug='amazon_egg'), owner=self.player, instance=self.interior, carrier=ant, x=0, y=0)
            world.put_down(ant, 0)
            thing.refresh_from_db()
            self.assertEqual((thing.carrier, thing.room), (None, nursery))
            things.append(thing)
        for a, b in itertools.combinations(things, 2):
            self.assertGreaterEqual(math.dist((a.x, a.y), (b.x, b.y)), sum(a.type.body + b.type.body) / 2 - .001)

    def test_the_brood_of_a_queen_goes_to_whoever_kills_her(self):
        queen, amazon, spider = self.ant('queen', self.interior), Unit.objects.get(type__slug='amazon_queen'), Unit.objects.filter(type__slug='spider').first()
        ours, theirs = (owner.units.filter(type__category='brood') for owner in (self.player, amazon.owner))
        Unit.objects.filter(pk=ours.first().pk).update(carrier=self.ant('worker', self.interior), room=None)   # wherever it is
        number, before, place = ours.count(), theirs.count(), {field: getattr(queen, field) for field in ('instance', 'room', 'x', 'y')}
        for killer, left in ((spider, number), (amazon, 0)):
            queen = Unit.objects.create(type=UnitType.objects.get(slug='queen'), owner=self.player, **place)
            Unit.objects.filter(pk=queen.pk).update(wounds=queen.life - 1, wounded_at=0)
            Unit.objects.filter(pk=killer.pk).update(**{**place, 'x': queen.x + 60}, path=[], arrives_at=None, action=combat.FIGHT, target_unit=queen)
            with patch('game.combat.look_out'), patch('game.combat.call_for_help'):
                for now in range(1, 15):
                    combat.advance(now)
            self.assertFalse(Unit.objects.filter(pk=queen.pk).exists(), killer)
            self.assertEqual(ours.count(), left)
        self.assertEqual(theirs.count(), before + number)

    def test_predators_eat_the_ants_they_kill(self):
        dead = Item.objects.filter(type__slug__startswith='dead_')
        for killer, left in (('spider', 0), ('mantis', 0), ('ladybird', 0), ('amazon_worker', 1)):
            ant, attacker = self.ant('worker', self.interior), Unit.objects.filter(type__slug=killer).first()
            combat.die(ant, [attacker], 0)
            self.assertFalse(Unit.objects.filter(pk=ant.pk).exists())
            self.assertEqual(dead.count(), left, killer)
        dead.delete()
        combat.die(Unit.objects.filter(type__slug='ladybird').first(), [self.ant('worker', self.interior)], 0)
        self.assertEqual(dead.get().type.slug, 'dead_ladybird')

    # ------------------------------------------------------------ selection

    def test_a_selected_ant_is_faster_even_halfway(self):
        ant = self.ant('worker', self.exterior)
        self.alone(ant)
        Unit.objects.filter(pk=ant.pk).update(quest=None)
        world.order(self.player, ant.pk, 0, x=ant.x + 850, y=ant.y)
        start = ant.x
        with patch('game.economy.settle'), patch('game.population.renew'):
            for now, held_until, expected in ((2, 0, 170), (4, 6, 340), (6, 6, 340 + 255), (8, 0, 340 + 255 + 170)):
                Unit.objects.filter(pk=ant.pk).update(held_until=held_until)
                ant.refresh_from_db()
                self.assertAlmostEqual(ant.position(now)[0] - start, expected, delta=1)   # no leap when its pace changes
                world.advance(now)
                ant.refresh_from_db()
                self.assertAlmostEqual(ant.position(now)[0] - start, expected, delta=1)
        self.assertEqual((ant.spurred, round(ant.path_speed)), (False, 85))
        Unit.objects.filter(pk=ant.pk).update(held_until=1e9)
        world.order(self.player, ant.pk, 8, x=start, y=ant.y)
        ant.refresh_from_db()
        self.assertEqual(ant.path_speed, 85 * 1.5)

    def test_shortcuts_belong_to_one_ant_and_are_found_from_any_instance(self):
        a, b, spider = self.ant('worker', self.interior), self.ant('major', self.interior), Unit.objects.filter(type__slug='spider').first()
        give = lambda ant, key: self.client.post(f'/api/units/{ant.sha}/shortcut/', json.dumps({'key': key}), 'application/json').status_code
        shortcuts = lambda: {key: found['id'] for key, found in self.client.get(f'/api/instances/{self.exterior.sha}/state/').json()['shortcuts'].items()}
        self.assertEqual([give(a, 1), give(b, 0), give(a, 10), give(a, None), give(spider, 2)], [200, 200, 400, 400, 409])
        self.assertEqual(shortcuts(), {'1': a.sha, '0': b.sha})
        self.assertEqual(give(b, 1), 200)
        self.assertEqual(shortcuts(), {'1': b.sha})

    # ------------------------------------------------------------ autonomy

    def run_world(self, start, seconds):
        Clock.objects.update(renewed_at=start, ruined_at=start)   # no eleven days of wild life at once
        Player.objects.update(seen_at=start)   # nor a player who stayed away
        for t in range(1, seconds + 1):
            world.advance(start + t)
        return start + seconds

    def alone(self, ant):
        """Remove everybody who could meet the ant."""
        self.player.units.filter(type__slug__in=('worker', 'major')).exclude(pk=ant.pk).delete()

    def test_nobody_works_before_the_player_gives_the_example(self):
        self.run_world(1e6, 40)
        self.assertFalse(Quest.objects.exists())
        self.assertFalse(self.plant.units.filter(honeydew__gt=0).exists())

    def test_a_collector_works_alone_once_deselected(self):
        ant = self.ant('worker', self.plant)
        self.alone(ant)
        now = 1e6
        aphid = self.plant.units.filter(type__slug='aphid', drop_rate__gt=0).first()
        world.order(self.player, ant.pk, now, action='sip', unit_id=aphid.pk)
        now = self.settle(ant)
        Unit.objects.filter(pk=ant.pk).update(held_until=now + 30)
        self.run_world(now, 25)
        ant.refresh_from_db()
        self.assertEqual((ant.honeydew, ant.arrives_at), (1, None))   # selected, it waits for orders
        sugar = Player.objects.get(pk=self.player.pk).sugar
        with patch('game.collective.random.random', return_value=.99):   # never gives up
            now = self.run_world(now + 25, 350)
        self.assertGreater(Player.objects.get(pk=self.player.pk).sugar, sugar)
        ant.refresh_from_db()
        self.assertEqual(ant.quest.kind, 'honeydew')

    def test_giving_up(self):
        ant = self.ant('worker', self.interior)
        quest = Quest.objects.create(kind='honeydew', instance=self.plant)
        for dice, kind, strays in (([.5], 'honeydew', False), ([.05, .05], 'honeydew', True), ([.05, .5, .0], 'chain', False)):
            ant.quest, ant.strays = quest, False
            with patch('game.collective.random.random', side_effect=dice), \
                    patch('game.collective.random.choices', return_value=['chain']):
                collective.delivered(ant, 0)
            self.assertEqual((ant.quest.kind, ant.strays), (kind, strays))
        # It stops somewhere on the way back, and is idle again.
        ant.quest, ant.strays = quest, True
        with patch('game.moves.random.random', return_value=.3):
            self.assertTrue(collective.work(ant, 0))
        self.assertEqual((ant.quest, ant.strays, ant.destination), (None, False, None))

    def test_busy_ants_greet_recruit_and_resume(self):
        busy, idle = self.exterior.units.filter(owner=self.player, type__slug='worker')[:2]
        self.player.units.filter(type__slug__in=('worker', 'major')).exclude(pk__in=(busy.pk, idle.pk)).delete()
        world.order(self.player, busy.pk, 0, x=busy.x + 600, y=busy.y + 300)
        busy.refresh_from_db()
        busy.quest = Quest.objects.create(kind='honeydew', instance=self.plant)
        busy.save()
        goal = busy.path[-1]
        idle.x, idle.y = busy.position(1)
        idle.x, idle.y, idle.idle_until = idle.x + 60, idle.y, 1e9
        idle.save()
        collective.meetings(1)
        for ant in (busy, idle):
            ant.refresh_from_db()
            self.assertEqual(ant.action, 'meet')
        with patch('game.collective.random.random', return_value=.1):
            self.run_world(1, 5)
        idle.refresh_from_db()
        busy.refresh_from_db()
        self.assertEqual(idle.quest, busy.quest)
        self.assertEqual((busy.path[-1], busy.pending), (goal, None))

    def test_a_selected_ant_makes_no_detour(self):
        a, b = self.exterior.units.filter(owner=self.player, type__slug='worker')[:2]
        Unit.objects.exclude(pk__in=(a.pk, b.pk)).filter(type__category='ant').update(sociable_at=1e9)
        world.order(self.player, a.pk, 0, x=a.x + 500, y=a.y)
        Unit.objects.filter(pk=a.pk).update(held_until=1e9)
        for distance, action in ((60, ''), (15, 'meet')):
            Unit.objects.filter(pk=b.pk).update(x=a.x + distance, y=a.y)
            collective.meetings(0)
            b.refresh_from_db()
            self.assertEqual(b.action, action)

    # ------------------------------------------------------------ clock

    def test_the_colony_rests_while_nobody_looks(self):
        clock = Clock.objects.get()
        real, before = clock.seen_at, clock.time
        rest = PARAMS['clock']['rest_after_seconds']
        with patch('game.world.advance'):
            self.assertAlmostEqual(world.visit(self.player, real + 5), before + 5)
            self.assertAlmostEqual(world.visit(self.player, real + 90000), before + 5 + rest)

    def test_the_game_runs_by_itself_through_skipped_time(self):
        clock, ant = Clock.objects.get(), self.ant('worker', self.plant)
        real, before = clock.seen_at, clock.time
        self.alone(ant)
        aphid = self.plant.units.filter(type__slug='aphid', drop_rate__gt=0).first()
        Unit.objects.filter(pk=aphid.pk).update(drop=1)
        world.order(self.player, ant.pk, before, action='sip', unit_id=aphid.pk)
        egg = self.player.units.filter(type__slug='egg').first()
        Player.objects.update(sugar=0, settled_at=before)
        with patch('game.collective.random.random', return_value=.99), patch('game.economy.eat'), patch('game.combat.look_out'):   # never gives up
            for _ in range(11):
                world.skip(self.player, real, 60)
        self.assertEqual(Clock.objects.get().time, before + 660)
        self.assertEqual(world.game_time(real), before + 660)
        egg.refresh_from_db()
        self.assertEqual(egg.type.slug, 'larva')
        self.assertGreater(Player.objects.get(pk=self.player.pk).sugar, 1)   # more than one round

    def test_skipping_is_for_development(self):
        skip = lambda seconds: self.client.post('/api/skip/', json.dumps({'seconds': seconds}), 'application/json').status_code
        self.assertEqual(skip(60), 404)
        with self.settings(DEV_TOOLS=True), patch('game.world.advance'), patch('game.world.act'):
            self.assertEqual([skip(seconds) for seconds in (60, 600, 601, 0, -5, 'a', None)], [200, 200, 400, 400, 400, 400, 400])

    def test_winged_amazons_have_their_chamber(self):
        for slug in ('amazon_princess', 'amazon_prince'):
            self.assertEqual(Unit.objects.get(type__slug=slug).room.type.slug, 'princely_chamber')

    # ------------------------------------------------------------ building

    def plan(self, floor=None, **body):
        return self.client.post('/api/plans/', json.dumps({'floor': (floor or self.interior).sha, **body}), 'application/json')

    def diggers(self, *spot, floor=None):
        """Every worker underground digs there until nothing is left to do."""
        floor = floor or self.interior
        ants = list(floor.units.filter(type__slug='worker', owner=self.player, hangs=False))
        Item.objects.filter(carrier__in=ants).delete()
        for ant in ants:
            self.assertEqual(self.send(ant, {'action': 'dig', 'x': spot[0], 'y': spot[1]}).status_code, 200)
        now = Clock.objects.get().time
        with patch('game.building.PARAMS', PARAMS | {'building': PARAMS['building'] | {'stint_seconds': 20000}}), \
                patch('game.building.stint', return_value=5), patch('game.economy.settle'), patch('game.collective.meetings'), \
                patch('game.collective.random.random', return_value=.99):
            for _ in range(800):
                if not any(site.exists() for site in building.sketched(self.player, floor)):
                    return
                now += 10
                world.advance(now)
        self.fail('Nothing was finished.')

    def test_dig_a_room_and_its_gallery(self):
        self.assertEqual(self.plan(tool='nursery', at=[3930, 4100]).json(), {'link': True})
        self.assertEqual(self.plan(tool='nursery', at=[3950, 4120]).status_code, 409)     # taken
        self.assertEqual(self.plan(tool='spider_lair', at=[6000, 6000]).status_code, 409)
        self.assertEqual(self.plan(tool='tunnel', path=[[6000, 6000], [3930, 4100]]).status_code, 409)   # it starts from nowhere
        self.assertEqual(self.plan(tool='tunnel', path=[[3930, 4100], [3930, 3360]]).status_code, 200)
        room = Room.objects.get(x=3930, y=4100)
        reached = lambda: math.dist(ground(self.interior).route((3930, 3360), (room.x, room.y))[-1], (room.x, room.y)) < 60
        self.assertFalse(reached())
        self.diggers(3930, 4100)
        room.refresh_from_db()
        self.assertTrue(room.done)
        self.assertTrue(reached())

    def test_a_new_exit_opens_in_the_garden(self):
        self.assertEqual(self.plan(tool='stairs_up', at=[2700, 2050]).status_code, 200)
        self.assertEqual(self.plan(tool='tunnel', path=[[2700, 2050], [3100, 2490]]).status_code, 200)
        portals = Portal.objects.count()
        self.diggers(2700, 2050)
        self.assertEqual(Portal.objects.count(), portals + 2)

    def test_a_gallery_can_lead_nowhere_and_open_anywhere(self):
        x, y = 3930, 4300
        self.assertEqual(self.plan(tool='tunnel', path=[[3930, 3360], [x, y]]).status_code, 200)
        end = Room.objects.get(x=x, y=y)
        self.assertEqual((end.type.slug, end.done), ('crossing', False))
        gallery = Tunnel.objects.get(room_b=end)
        # Stairs planned in the middle of it, then given up.
        middle = gallery.line[len(gallery.line) * 2 // 3]
        self.assertEqual(self.plan(tool='stairs_down', at=[middle[0] + 20, middle[1]]).json(), {'link': False})
        stairs = Room.objects.get(type__slug='stairs_down', x=middle[0], y=middle[1])
        self.assertEqual(self.plan(tool='stairs_down', at=middle).status_code, 409)
        self.assertEqual(self.plan(tool='fill', at=middle).status_code, 200)
        stairs.refresh_from_db()
        self.assertEqual((stairs.type.slug, Tunnel.objects.filter(done=False).count()), ('crossing', 2))
        self.diggers(x, y)
        end.refresh_from_db()
        self.assertTrue(end.done)
        # In a gallery that is already dug, they are fitted out, and ants still go through.
        portals = Portal.objects.count()
        self.assertEqual(self.plan(tool='stairs_down', at=middle).json(), {'link': False})
        self.assertEqual(Portal.objects.count(), portals)
        self.diggers(*middle)
        stairs.refresh_from_db()
        self.assertEqual((stairs.type.slug, stairs.becomes, Portal.objects.count()), ('stairs_down', None, portals + 2))
        self.assertIsNotNone(ground(self.interior).route((3930, 3360), (x, y)))
        # A dead end goes on further, and stairs are no end.
        self.assertEqual(self.plan(tool='tunnel', path=[[x, y], [x + 300, y + 100]]).status_code, 200)
        self.assertEqual(self.plan(tool='tunnel', path=[middle, [middle[0] + 400, middle[1]]]).status_code, 200)

    def test_a_gallery_can_start_from_another(self):
        tunnel = Tunnel.objects.filter(room_a=self.room('granary'), room_b=self.room('mill')).get()
        line = building.tunnel_curve(tunnel)
        middle = line[len(line) // 2]
        self.plan(tool='granary_medium', at=[3400, 4200])
        self.assertEqual(self.plan(tool='tunnel', path=[[3400, 4200], middle]).status_code, 200)
        self.assertEqual(self.interior.rooms.filter(type__slug='crossing', owner=self.player).count(), 2)
        self.assertIsNotNone(ground(self.interior).route((3040, 3280), (3930, 3360)))
        self.assertEqual(self.plan(tool='fill', at=[3400, 4200]).status_code, 200)
        self.assertFalse(Room.objects.filter(done=False).exists())

    def test_a_gallery_winds_and_is_dug_from_both_ends(self):
        path = [[3040, 3280], [2600, 3700], [3100, 3900], [3500, 3750], [3930, 3360]]
        self.assertEqual(self.plan(tool='tunnel', path=path).status_code, 200)
        self.assertEqual(self.plan(tool='tunnel', path=[path[0], [2500, 3300], [2560, 3300], [2500, 3340], path[-1]]).status_code, 409)
        tunnel = Tunnel.objects.get(done=False)
        for x, y in path[1:-1]:
            self.assertLess(building.distance_to_line((x, y), building.tunnel_curve(tunnel)), 1)
        granary, mill = [spot for _, spot, _ in building.heaps(tunnel)]
        ants = list(self.interior.units.filter(type__slug='worker', owner=self.player)[:2])
        for ant, spot in zip(ants, (granary, mill)):
            self.assertEqual(self.send(ant, {'action': 'dig', 'x': spot[0], 'y': spot[1]}).status_code, 200)
            ant.refresh_from_db()
        self.assertEqual([ant.quest.far for ant in ants], [False, True])
        with patch('game.building.PARAMS', PARAMS | {'building': PARAMS['building'] | {'stint_seconds': tunnel.labour * .4}}):
            for ant in ants:
                building.finish_stint(ant, 0)
            forget()
            self.assertEqual(len([t for t, *_ in building.tunnels_of(self.interior.pk) if t == tunnel]), 2)
            tunnel.refresh_from_db()
            self.assertFalse(tunnel.done)
            for way in tunnel.ways:   # both heaps moved back
                self.assertAlmostEqual(length(way) / length(tunnel.course), .4)
            Item.objects.filter(carrier__in=ants).delete()
            building.finish_stint(ants[0], 0)
        tunnel.refresh_from_db()
        self.assertTrue(tunnel.done)

    def test_each_stint_moves_the_heap_back(self):
        self.plan(tool='tunnel', path=[[3040, 3280], [3300, 3900], [3930, 3360]])
        tunnel, ant = Tunnel.objects.get(done=False), self.ant('worker', self.interior)
        wall = building.heaps(tunnel)[0][1]
        world.order(self.player, ant.pk, 0, action='dig', x=wall[0], y=wall[1])
        ant.refresh_from_db()
        building.finish_stint(ant, 0)
        tunnel = Tunnel.objects.get(pk=tunnel.pk)
        self.assertAlmostEqual(math.dist(wall, building.heaps(tunnel)[0][1]), 5, places=1)
        self.assertEqual(ant.cargo.type.slug, 'soil')
        # Its clod can only be left outside.
        with self.assertRaises(world.Refused):
            world.order(self.player, ant.pk, 0, action='drop', x=ant.x + 50, y=ant.y)
        for _ in range(4):
            collective.work(ant, 0)
            self.assertNotEqual(ant.action, 'dig')
            world.arrive(ant, ant.arrives_at)
            if not ant.cargo:
                break
        self.assertEqual(ant.instance, self.exterior)
        self.assertFalse(self.exterior.items.filter(type__slug='soil').exists())   # and disappears there

    def test_a_room_is_cleared_of_its_rubble_then_fitted_out(self):
        self.plan(tool='nursery', at=[3930, 4100])
        self.plan(tool='tunnel', path=[[3930, 4100], [3930, 3360]])
        room, tunnel, ant = Room.objects.get(x=3930, y=4100), Tunnel.objects.get(done=False), self.ant('worker', self.interior)
        x, y = building.heaps(tunnel)[0][1]
        world.order(self.player, ant.pk, 0, action='dig', x=x, y=y)
        ant.refresh_from_db()

        def dig(seconds):
            Item.objects.filter(carrier=ant).delete()
            with patch('game.building.PARAMS', PARAMS | {'building': PARAMS['building'] | {'stint_seconds': seconds}}):
                building.finish_stint(ant, 0)
            forget()
            room.refresh_from_db()

        reached = lambda x, y: math.dist(ground(self.interior).route((3930, 3360), (x, y))[-1], (x, y)) < 1
        dig(tunnel.labour)
        self.assertLess(room.mouth[1], room.y - room.ry + 1)   # the gallery stops at the wall
        self.assertFalse(reached(room.x, room.y))
        dig(room.rubble / 2)
        self.assertTrue(reached(room.x, room.y - 100))
        self.assertFalse(reached(room.x, room.y + 100))
        dig(room.rubble / 2)
        self.assertTrue(room.hollow)
        self.assertFalse(room.done)
        self.assertTrue(reached(room.x, room.y + 100))
        self.assertEqual(collective.work(ant, 0), True)
        self.assertEqual(ant.instance.kind, 'interior')
        dig(3600)
        self.assertTrue(room.done)

    def test_husks_are_taken_outside(self):
        ant = self.ant('worker', self.interior)
        ant.quest = Quest.objects.create(kind='husks')
        ant.save()
        now = 0
        with patch('game.collective.random.random', return_value=.99):
            seen = False
            collective.work(ant, now)
            for _ in range(12):
                ant.refresh_from_db()
                if ant.arrives_at:
                    now = ant.arrives_at
                    world.arrive(ant, now)
                    seen |= Item.objects.filter(type__slug='husk', carrier=ant).exists()
                    if seen and not Item.objects.filter(type__slug='husk').exists():
                        break
                ant.refresh_from_db()
                collective.work(ant, now)
        self.assertTrue(seen)
        self.assertEqual(ant.instance, self.exterior)
        self.assertFalse(Item.objects.filter(type__slug='husk').exists())

    def test_digging_shows_at_once_even_for_a_loaded_ant(self):
        self.plan(tool='tunnel', path=[[3040, 3280], [3300, 3900], [3930, 3360]])
        tunnel, ant = Tunnel.objects.get(done=False), self.ant('worker', self.interior)
        seed = Item.objects.create(type=ItemType.objects.get(slug='grass'), instance=self.interior, x=0, y=0, rotation=0, carrier=ant)
        _, (x, y), _ = building.heaps(tunnel)[0]
        world.order(self.player, ant.pk, 0, action='dig', x=x, y=y)
        seed.refresh_from_db()
        self.assertIsNone(seed.carrier)
        ant.refresh_from_db()
        now = ant.arrives_at
        world.arrive(ant, now)
        self.assertGreater(math.cos(math.atan2(y - ant.y, x - ant.x) - ant.heading), .99)
        self.assertEqual(ant.idle_until, now + 5)
        self.assertAlmostEqual(building.under_way(tunnel, now + 3)[0], 27)
        self.assertEqual(Tunnel.objects.get(pk=tunnel.pk).work, 0)

    def test_fill_in_a_room_then_its_gallery(self):
        granary = self.room('granary')
        nursery = self.room('nursery')
        self.assertEqual(self.plan(tool='fill', at=[nursery.x, nursery.y]).status_code, 409)     # brood lives there
        self.assertEqual(self.plan(tool='fill', at=[4000, 2075]).status_code, 409)               # the only way out
        self.plan(tool='granary_medium', at=[3400, 4200])
        self.plan(tool='tunnel', path=[[3400, 4200], [granary.x, granary.y]])
        self.assertEqual(self.plan(tool='fill', at=[granary.x, granary.y]).status_code, 200)
        self.assertEqual(Tunnel.objects.filter(done=False).count(), 1)   # the sketch that starts there is kept
        self.plan(tool='fill', at=[3400, 4200])
        self.diggers(granary.x, granary.y)
        granary.refresh_from_db()
        self.assertEqual((granary.type.slug, granary.rx), ('crossing', 37))
        self.assertIsNotNone(ground(self.interior).route((3100, 2490), (3930, 3360)))
        tunnel = Tunnel.objects.get(room_a=self.room('royal_chamber'), room_b=granary)
        spot = tunnel.line[len(tunnel.line) // 2]
        self.assertEqual(self.plan(tool='fill', at=spot).status_code, 200)
        self.assertEqual(self.plan(tool='fill', at=spot).status_code, 200)   # changed its mind
        self.assertFalse(Tunnel.objects.filter(filling=True).exists())
        self.plan(tool='fill', at=spot)
        self.diggers(*spot)
        self.assertFalse(Tunnel.objects.filter(pk=tunnel.pk).exists())
        for unit in self.interior.units.filter(owner=self.player, arrives_at=None, carrier=None):
            self.assertLess(math.dist((unit.x, unit.y), ground(self.interior).snap((unit.x, unit.y))[0]), 40)

    def test_filling_in_is_digging_backwards(self):
        a, b = self.room('granary'), self.room('mill')
        tunnel = Tunnel.objects.get(room_a=a, room_b=b)
        course = tunnel.course
        self.plan(tool='fill', at=course[len(course) // 2])
        ant = self.ant('worker', self.interior)

        def round_trip(times=1):
            for _ in range(times):
                Item.objects.filter(carrier=ant).delete()
                economy.pick_up_new(ant, 'soil')
                building.finish_stint(ant, 0)
                ant.refresh_from_db()
            return Tunnel.objects.get(pk=tunnel.pk)

        world.order(self.player, ant.pk, 0, action='dig', x=course[len(course) // 2][0], y=course[len(course) // 2][1])
        ant.refresh_from_db()
        self.assertTrue(ant.destination or ant.action == 'gather')   # it first goes for earth outside
        self.assertFalse(building.finish_stint(ant, 0))   # nothing without earth
        half = tunnel.labour / 2
        started = round_trip()
        self.assertFalse(started.done)
        open_ways = [started.work, started.far_work]
        self.assertAlmostEqual(max(open_ways), half)
        self.assertAlmostEqual(min(open_ways), half - 45)
        # Changing one's mind: there is only that clod to dig again.
        self.plan(tool='fill', at=course[len(course) // 2])
        self.assertAlmostEqual(Tunnel.objects.get(pk=tunnel.pk).progress, 1 - 45 / tunnel.labour)
        self.plan(tool='fill', at=course[len(course) // 2])
        round_trip(math.ceil(half / 45) * 2)   # one side, then the other
        building.settle(0)
        self.assertFalse(Tunnel.objects.filter(pk=tunnel.pk).exists())

    def cancel(self, site, client=None):
        kind = 'tunnel' if isinstance(site, Tunnel) else 'room'
        return (client or self.client).post(f'/api/plans/{kind}/{site.pk}/cancel/')

    def test_a_gallery_given_up_stays_as_it_is(self):
        route = lambda a, b: ground(self.interior).route(a, b)
        for filling in (False, True):
            tunnel = max(Tunnel.objects.filter(room_a__instance=self.interior, owner=self.player, tiny=False), key=lambda t: t.labour)
            course, length = tunnel.course, tunnel.labour
            near, far = tunnel.labour * .3, tunnel.labour * .25
            Tunnel.objects.filter(pk=tunnel.pk).update(done=False, filling=filling, work=near, far_work=far)
            forget()
            crumb = Item.objects.create(type=ItemType.objects.get(slug='soil'), instance=self.interior, x=course[2][0], y=course[2][1], rotation=0)
            with transaction.atomic():
                self.assertEqual(self.cancel(tunnel).status_code, 200)
                self.assertFalse(Tunnel.objects.filter(pk=tunnel.pk).exists())
                ends = [Tunnel.objects.get(room_a=room, room_b__type__slug='crossing', room_b__done=True, pk__gt=tunnel.pk) for room in (tunnel.room_a, tunnel.room_b)]
                for end, share in zip(ends, (.3, .25)):
                    self.assertTrue(end.done)
                    self.assertAlmostEqual(math.dist((end.room_b.x, end.room_b.y), end.line[-1]), 0)
                    self.assertLess(abs(end.labour / length - share), .2)
                self.assertFalse(building.sketched(self.player, self.interior)[1].exists())
                self.assertEqual(self.plan(tool='fill', at=ends[0].line[-1]).status_code, 200)   # and can be filled in
                self.assertEqual(self.client.get(f'/api/instances/{self.interior.sha}/state/').status_code, 200)
                self.assertTrue(Item.objects.filter(pk=crumb.pk).exists())   # still in the open part
                transaction.set_rollback(True)
            forget()
            memory.drop()
        # Nearly through: both parts touch.
        Tunnel.objects.filter(pk=tunnel.pk).update(filling=True, work=tunnel.labour / 2 - 1, far_work=tunnel.labour / 2 - 1)
        self.cancel(tunnel)
        tunnel.refresh_from_db()
        self.assertEqual((tunnel.done, tunnel.filling), (True, False))
        self.assertEqual(self.cancel(tunnel).status_code, 409)   # nothing to give up

    def test_giving_up_a_room(self):
        before = Room.objects.count(), Tunnel.objects.count()
        self.plan(tool='granary_medium', at=[3930, 4100])
        self.plan(tool='tunnel', path=[[3930, 4100], [3930, 3360]])
        room = Room.objects.get(x=3930, y=4100)
        other = Player.objects.exclude(pk=self.player.pk).first()
        Room.objects.filter(pk=room.pk).update(owner=other)
        self.assertEqual(self.cancel(room).status_code, 409)   # not ours
        Room.objects.filter(pk=room.pk).update(owner=self.player)
        # Its gallery was begun: that part stays.
        gallery = Tunnel.objects.get(Q(room_a=room) | Q(room_b=room))
        end = 'work' if gallery.room_b == room else 'far_work'
        Tunnel.objects.filter(pk=gallery.pk).update(**{end: gallery.labour / 2})
        self.assertEqual(self.cancel(room).status_code, 200)
        self.assertFalse(Room.objects.filter(pk=room.pk).exists())
        self.assertEqual((Room.objects.count(), Tunnel.objects.count()), (before[0] + 1, before[1] + 1))
        # Another use: it keeps the former one.
        mill = self.room('mill')
        self.plan(tool='granary_medium', at=[mill.x, mill.y])
        mill.refresh_from_db()
        self.assertIsNotNone(mill.becomes)
        self.cancel(mill)
        mill.refresh_from_db()
        self.assertEqual((mill.becomes, mill.type.slug, mill.done), (None, 'mill', True))

    def test_rubble_comes_back_from_the_far_side_of_a_room(self):
        self.plan(tool='granary_medium', at=[3930, 4100])
        self.plan(tool='tunnel', path=[[3930, 4100], [3930, 3360]])
        self.diggers(3930, 4100)
        room = Room.objects.get(x=3930, y=4100)
        self.plan(tool='fill', at=[3930, 4100])
        room.refresh_from_db()
        building.begin_filling(room)
        room.work /= 2
        x, y, rx, ry = room.cavity
        self.assertLess(y, room.y)              # what is left lies on the side of the gallery
        self.assertLess(ry, room.ry)
        self.diggers(3930, 4100)
        end = Room.objects.get(pk=room.pk)
        self.assertEqual(end.type.slug, 'crossing')
        self.assertLess(end.y, room.y - room.ry + 1)

    def test_an_exit_closes_with_its_gallery(self):
        self.plan(tool='stairs_up', at=[2700, 2050])
        self.plan(tool='tunnel', path=[[2700, 2050], [3100, 2490]])
        self.diggers(2700, 2050)
        portals = Portal.objects.count()
        gallery = Tunnel.objects.get(Q(room_a__x=2700) | Q(room_b__x=2700))
        spot = gallery.line[len(gallery.line) // 2]
        self.assertEqual(self.plan(tool='fill', at=spot).status_code, 200)
        self.diggers(*spot)
        self.assertEqual(Portal.objects.count(), portals - 2)
        self.assertFalse(Room.objects.filter(x=2700).exists())

    def test_giving_up_a_gallery_leaves_its_stairs_open(self):
        self.plan(tool='stairs_up', at=[2700, 2050])
        self.plan(tool='tunnel', path=[[2700, 2050], [3100, 2490]])
        self.diggers(2700, 2050)
        first = Tunnel.objects.get(Q(room_a__x=2700) | Q(room_b__x=2700))
        portals = Portal.objects.count()
        for work in (0, 1):   # not begun, or hardly
            Tunnel.objects.filter(pk=first.pk).update(done=False, work=work, far_work=0)
            self.assertEqual(self.cancel(first).status_code, 200)
            self.assertFalse(Tunnel.objects.filter(pk=first.pk).exists())
            self.assertEqual((Room.objects.filter(x=2700, done=True).count(), Portal.objects.count()), (1, portals))
            self.assertEqual(self.plan(tool='tunnel', path=[[2700, 2050], [3100, 2490]]).status_code, 200)
            first = Tunnel.objects.get(Q(room_a__x=2700) | Q(room_b__x=2700))

    def test_a_room_changes_use(self):
        nursery = self.room('nursery')
        self.assertEqual(self.plan(tool='granary_medium', at=[nursery.x, nursery.y]).json(), {'link': False})
        self.diggers(nursery.x, nursery.y)
        nursery.refresh_from_db()
        self.assertEqual((nursery.type.slug, nursery.becomes), ('granary', None))

    def test_rooms_without_ants_are_dark(self):
        lair = Room.objects.filter(type__slug='spider_lair', units__type__slug='spider').first()
        nursery = self.room('nursery')
        state = lambda: self.client.get(f'/api/instances/{self.interior.sha}/state/').json()
        self.assertIn(nursery.pk, state()['seen']['rooms'])
        self.assertNotIn(lair.pk, state()['seen']['rooms'])
        self.assertNotIn('spider', {u['type'] for u in state()['units']})
        ant = self.ant('worker', self.interior)
        Unit.objects.filter(pk=ant.pk).update(x=lair.x - 100, y=lair.y, room=lair, path=[], arrives_at=None, idle_until=1e12)
        rooms, tunnels = building.sight(self.player, self.interior, 0)
        self.assertIn(lair.pk, rooms)
        self.assertEqual(Tunnel.objects.filter(pk__in=tunnels, owner=None).count(), 1)
        Unit.objects.filter(room=nursery, owner=self.player, type__category='ant').delete()
        self.assertNotIn(nursery.pk, building.sight(self.player, self.interior, 0)[0])
        # But what was seen once is remembered, like all that the colony has dug. Who lives there is not.
        known = lambda: {r['id'] for r in self.client.get(f'/api/instances/{self.interior.sha}/underground/').json()['rooms']}
        fog.explore(self.player, 0)
        other = Room.objects.filter(type__slug='spider_lair', units__type__slug='spider').exclude(pk=lair.pk).first()
        Unit.objects.filter(pk=ant.pk).update(x=3930, y=3360, room=self.room('mill'))
        self.assertLessEqual({nursery.pk, lair.pk}, known())
        self.assertNotIn(lair.pk, state()['seen']['rooms'])
        self.assertNotIn('spider', {u['type'] for u in state()['units']})
        if other:
            self.assertNotIn(other.pk, known())

    # ------------------------------------------------------------ floors

    def test_stairs_open_a_landing_on_the_next_floor(self):
        below = Instance.objects.get(level=-2)
        self.assertEqual(self.plan(tool='stairs_down', at=[3940, 3420]).status_code, 409)   # the mill is there
        self.assertEqual(self.plan(below, tool='stairs_up', at=[4000, 2620]).status_code, 409)   # under the nursery
        self.assertEqual(self.plan(tool='stairs_down', at=[3400, 4200]).status_code, 200)
        self.assertEqual(self.plan(below, tool='mill', at=[3400, 4200]).status_code, 409)   # the stairs will come out there
        self.assertEqual(self.plan(tool='tunnel', path=[[3400, 4200], [3040, 3280]]).status_code, 200)
        self.assertFalse(below.rooms.filter(x=3400).exists())
        self.diggers(3400, 4200)
        landing = below.rooms.get(x=3400, y=4200)
        self.assertEqual((landing.type.slug, landing.owner, landing.done), ('stairs_up', self.player, True))
        ant = self.ant('worker', self.interior)
        way = Portal.objects.get(instance=self.interior, x=3400)
        Unit.objects.filter(pk=ant.pk).update(quest=None)
        now = Clock.objects.get().time + 1e5
        world.order(self.player, ant.pk, now, portal_id=way.pk)
        now = self.settle(ant)
        self.assertEqual((ant.instance, ant.room), (below, landing))
        # A gallery starts from the landing: the stairs then cannot close.
        self.assertEqual(self.plan(below, tool='tunnel', path=[[3400, 4200], [3950, 3420]]).status_code, 200)
        gallery = Tunnel.objects.get(Q(room_a__x=3400) | Q(room_b__x=3400), room_a__instance=self.interior)
        spot = gallery.line[len(gallery.line) // 2]
        self.assertFalse(building.cuts_off(gallery))
        gallery.filling = True
        building.remove(gallery, now)
        ant.refresh_from_db()
        self.assertEqual((ant.instance, below.rooms.filter(x=3400).exists()), (below, True))   # another end is still planned
        gallery = Tunnel.objects.get(room_a=landing)
        gallery.filling = True
        building.remove(gallery, now)
        ant.refresh_from_db()
        self.assertFalse(Room.objects.filter(x=3400).exists())
        self.assertFalse(Portal.objects.filter(x=3400).exists())

    def test_the_only_stairs_of_a_floor_cannot_close(self):
        gallery = Tunnel.objects.get(room_b=self.room('stairs_down'))
        self.assertEqual(self.plan(tool='fill', at=gallery.line[len(gallery.line) // 2]).status_code, 409)
        self.assertEqual(self.plan(Instance.objects.get(level=-3), tool='stairs_down', at=[2000, 2000]).status_code, 409)

    def test_ants_travel_through_the_floors(self):
        ant = Instance.objects.get(level=-3).units.filter(type__slug='worker').first()
        self.alone(ant)
        ant.quest = Quest.objects.create(kind='husks')
        ant.save()
        now, levels = 0, []
        with patch('game.collective.random.random', return_value=.99):
            for _ in range(40):
                ant.refresh_from_db()
                if not ant.arrives_at:
                    self.assertTrue(collective.work(ant, now))
                    ant.refresh_from_db()
                now = max(now, ant.arrives_at)
                world.arrive(ant, now)
                if not levels or levels[-1] != ant.instance.level:
                    levels.append(ant.instance.level)
                if ant.instance.level == 0 and not ant.cargo:
                    break
        self.assertEqual(levels[-3:], [-2, -1, 0])

    def test_rooms_come_in_three_sizes(self):
        self.assertEqual([Room(size=size, type=RoomType.objects.get(slug='mill')).rubble / 3600 for size in ('small', 'medium', 'big')], [2, 3, 5])
        small = Room.objects.get(type__slug='granary', size='small')
        # It changes its use, not its size.
        self.assertEqual(self.plan(small.instance, tool='mill_big', at=[small.x, small.y]).json(), {'link': False})
        small.refresh_from_db()
        self.assertEqual((small.becomes.slug, small.size, small.rx), ('mill', 'small', 230))
        self.assertEqual(self.plan(tool='nursery_big', at=[3930, 4200]).json(), {'link': True})
        room = Room.objects.get(x=3930, y=4200)
        self.assertEqual((room.type.slug, room.size, room.rx, room.ry), ('nursery', 'big', 430, 296))
        for tool in ('spider_lair_small', 'crossing', 'nursery_huge'):
            self.assertEqual(self.plan(tool=tool, at=[7000, 6000]).status_code, 409)
        self.assertEqual({(room.size, room.rx, room.ry) for room in Room.objects.filter(type__passage=False).exclude(size='tiny')}, {('small', 230, 158), ('medium', 320, 220), ('big', 430, 296)})

    def test_every_size_of_every_room_can_be_walked(self):
        for kind in RoomType.objects.filter(passage=False).exclude(slug='mealybug_room'):
            for size in ('small', 'medium', 'big'):
                rx, ry = kind.radii(size)
                room = Room(type=kind, instance=self.interior, size=size, x=6000, y=6000, rx=rx, ry=ry, seed=3)
                if kind.side_view:
                    tips = [tip for _, tip in stalactites(room)]
                    self.assertEqual(len(tips), {'small': 6, 'medium': 9, 'big': 12}[size])
                    self.assertGreater(min(math.dist(a, b) for a in tips for b in tips if a != b), 58)   # two honeypots side by side
                    self.assertTrue(all(y + 74 < 6000 + ry * math.sqrt(1 - ((x - 6000) / rx) ** 2) for x, y in tips))
                    continue
                zone, props = Zone(room), room_props(room)
                for i in range(64):
                    a = i / 64 * math.tau
                    wall = zone.onto((room.x + math.cos(a) * rx, room.y + math.sin(a) * ry))
                    self.assertTrue(zone.contains(zone.clamp(wall)))
                for _, x, y, prx, pry in props:
                    if kind.slug in ('fungus_garden', 'mill'):   # one walks all around the middle
                        self.assertLess(math.hypot((x - room.x) / zone.rx, 0) + (prx + 13) / zone.rx, 1.25)

    # ------------------------------------------------------------ honeypots

    def test_a_fed_worker_becomes_a_honeypot(self):
        hall, ant = self.room('honeypot_hall'), self.ant('worker', self.interior)
        others = [(u.x, u.y) for u in self.interior.units.filter(hangs=True)]
        tip = next(tip for _, tip in stalactites(hall) if min(math.dist(tip, other) for other in others) > 5)
        self.assertEqual(self.send(ant, {'x': tip[0], 'y': tip[1] + 100}).status_code, 200)   # too far from it
        ant.refresh_from_db()
        self.assertGreater(math.dist(ant.path[-1], tip), 5)
        self.assertEqual(self.send(ant, {'x': tip[0] + 10, 'y': tip[1] + 10}).status_code, 200)
        ant.refresh_from_db()
        world.arrive(ant, ant.arrives_at)
        ant.refresh_from_db()
        self.assertTrue(ant.hangs)
        self.assertFalse(world.due(1e12).filter(pk=ant.pk).exists())   # it waits
        self.assertFalse(collective.idle(ant, 1e12))
        room = economy.storage(self.player)[0]
        porter = self.ant('worker', self.plant)
        self.alone_with(porter, ant)
        Unit.objects.filter(pk=porter.pk).update(honeydew=10, quest=Quest.objects.create(kind='honeydew', instance=self.plant))
        Player.objects.filter(pk=self.player.pk).update(sugar=0)
        with patch('game.collective.random.random', return_value=.99), patch('game.economy.settle'):
            self.fight(0, lambda: Unit.objects.get(pk=ant.pk).type.slug == 'honeypot', 400)   # before the honeypots in place
        self.assertEqual(economy.storage(self.player)[0], room + 20)
        self.assertEqual(Player.objects.get(pk=self.player.pk).sugar, 1)
        world.order(self.player, ant.pk, 1000, x=4000, y=2620)
        ant.refresh_from_db()
        self.assertFalse(ant.hangs)

    def alone_with(self, *ants):
        self.player.units.filter(type__slug__in=('worker', 'major')).exclude(pk__in=[ant.pk for ant in ants]).delete()

    # ------------------------------------------------------------ wild insects

    def test_a_ladybird_larva_grows_with_the_aphids_it_eats(self):
        larva = Unit.objects.filter(type__slug='ladybird_larva').first()
        Unit.objects.filter(pk=larva.pk).update(food=0)
        larva.refresh_from_db()
        young = larva.life, larva.melee, larva.protein, larva.size
        self.assertEqual(young, (8, .5, 2, .35))
        kinds = {slug: Unit.objects.filter(type__slug=slug).first() for slug in ('small_baby_aphid', 'baby_aphid', 'aphid')}
        wildlife.feast(larva, kinds['aphid'], 0)
        wildlife.feast(larva, kinds['baby_aphid'], 0)
        wildlife.feast(larva, kinds['small_baby_aphid'], 0)
        self.assertAlmostEqual(larva.food, 1 + 1 / 2 + 1 / 3, places=5)
        self.assertEqual(larva.life, 8)   # by steps
        self.assertGreater(larva.size, .35)
        larva.food = 16
        self.assertEqual((larva.life, larva.protein), (36, 6))
        for _ in range(14):
            wildlife.feast(larva, kinds['aphid'], 50)
        self.assertEqual((larva.type.slug, larva.grows_at), ('ladybird_pupa', 50 + 3600))
        wildlife.grow(3649)
        self.assertEqual(Unit.objects.get(pk=larva.pk).type.slug, 'ladybird_pupa')
        wildlife.grow(3650)
        self.assertEqual(Unit.objects.get(pk=larva.pk).type.slug, 'ladybird')

    def test_a_larva_that_was_on_its_way_becomes_a_still_pupa(self):
        larva = Unit.objects.filter(type__slug='ladybird_larva').select_related('type', 'instance').first()
        Unit.objects.filter(pk=larva.pk).update(food=30, idle_until=0, action='', path=[], arrives_at=None,
                                                pending={'goal': [larva.x, larva.y], 'portal': None, 'action': '', 'unit': None, 'item': None, 'leaf': None})
        larva.refresh_from_db()
        wildlife.feast(larva, Unit.objects.filter(type__slug='aphid').first(), 0)
        world.advance(1)
        larva = Unit.objects.select_related('type').get(pk=larva.pk)
        self.assertEqual((larva.type.slug, larva.path), ('ladybird_pupa', []))

    def test_a_ladybird_devours_ten_aphids_then_rests(self):
        ladybird = Unit.objects.filter(type__slug='ladybird', instance__kind='plant').first()
        herd = ladybird.instance.units.filter(type__category='aphid')
        while herd.count() < 14:
            herd.create(type=herd[0].type, instance=ladybird.instance, x=herd[0].x + herd.count(), y=herd[0].y, branch=herd[0].branch, grows_at=1e9)
        Unit.objects.filter(pk=ladybird.pk).update(x=herd[0].x, y=herd[0].y, path=[], arrives_at=None, action='', target_unit=None, idle_until=0)
        Unit.objects.filter(instance=ladybird.instance).exclude(pk=ladybird.pk).exclude(pk__in=herd).delete()
        before = herd.count()
        for now in range(1, 400):
            world.advance(now)
            ladybird.refresh_from_db()
            if ladybird.fed_until > now:
                break
        self.assertEqual((before - herd.count(), ladybird.fed_until), (10, now + 3600))
        for later in range(now + 1, now + 60):
            world.advance(later)
        self.assertEqual(before - herd.count(), 10)

    def test_a_ladybird_stops_at_each_aphid(self):
        ladybird = Unit.objects.filter(type__slug='ladybird', instance__kind='plant').first()
        plant = ladybird.instance
        plant.units.exclude(pk=ladybird.pk).delete()
        line = max((branch_curve(branch) for branch in plant.plant.branches.all()), key=length)
        for x, y in line[4:13:4]:
            plant.units.create(type=UnitType.objects.get(slug='aphid'), x=x, y=y)
        Unit.objects.filter(pk=ladybird.pk).update(x=line[0][0], y=line[0][1], path=[], arrives_at=None, action='', target_unit=None, idle_until=0)
        still, left = 0, 3
        for now in (tick / 4 for tick in range(4, 160)):
            world.advance(now)
            ladybird.refresh_from_db()
            aphids = plant.units.filter(type__category='aphid').count()
            if aphids < left:
                self.assertGreaterEqual(still, PARAMS['wild']['ladybird']['bite_seconds'])
                left = aphids
            still = 0 if ladybird.path else still + .25
        self.assertEqual(left, 0)

    def test_firebugs_stay_together_and_are_easy_prey(self):
        first = Unit.objects.filter(type__slug='firebug').first()
        Unit.objects.filter(type__slug='firebug').exclude(pk__lte=first.pk + 4).delete()
        baby = Unit.objects.filter(type__slug='baby_firebug').first()
        herd = Unit.objects.filter(Q(type__slug='firebug') | Q(pk=baby.pk)).order_by('pk')
        self.assertEqual(herd.count(), 6)
        Unit.objects.exclude(Q(pk__in=herd) | Q(type__slug='grasshopper')).delete()
        start = first.x, first.y
        moved = 0
        for now in range(1, 900, 5):
            world.advance(now)
            spots = [bug.position(now) for bug in herd]
            moved = max(moved, math.dist(start, spots[0]))
            self.assertLess(max(math.dist(spots[0], spot) for spot in spots), PARAMS['wild']['firebug']['near'])
        self.assertGreater(moved, 50)
        ant, = self.recruits('worker', 1)
        bug = herd.exclude(pk=baby.pk).last()
        x, y = bug.position(now)
        self.arena((ant, 150), foe='grasshopper', x=x, y=y)
        Unit.objects.filter(type__slug='grasshopper').delete()
        combat.engage(ant, bug, now, combat.HUNT)
        ant.save()
        self.fight(now, lambda: not Unit.objects.filter(pk=bug.pk).exists(), now + 60)
        self.assertEqual(Item.objects.get(type__slug='dead_firebug').proteins, 3)

    def test_a_silverfish_visits_the_anthill(self):
        fish = Unit.objects.filter(type__slug='silverfish').first()
        Unit.objects.filter(type__slug='silverfish').exclude(pk=fish.pk).delete()
        for door in self.exterior.portals.filter(target=self.interior):
            if building.place_at(self.interior, (door.target_x, door.target_y))[0].owner == self.player:
                break
        Unit.objects.filter(pk=fish.pk).update(x=door.x + 300, y=door.y, path=[], arrives_at=None, idle_until=0)
        fish.refresh_from_db()
        with patch('game.wildlife.random.random', return_value=.3):
            wildlife.live(fish, 0)
            self.assertEqual(fish.destination, door)
            world.advance(fish.arrives_at + .1)
            rooms = set()
            for now in range(10, 200):
                world.advance(now)
                fish = Unit.objects.select_related('instance', 'room').get(pk=fish.pk)
                self.assertEqual(fish.instance.kind, 'interior')
                rooms.add(fish.room)
        self.assertGreater(len(rooms - {None}), 2)
        self.assertEqual(fish.wounds, 0)
        with patch('game.wildlife.random.random', return_value=.05):
            for now in range(200, 300):
                world.advance(now)
                if Unit.objects.get(pk=fish.pk).instance == self.exterior:
                    break
        self.assertEqual(Unit.objects.get(pk=fish.pk).instance, self.exterior)

    def test_a_ladybird_flies_to_another_plant_when_there_is_no_aphid_left(self):
        ladybird = Unit.objects.filter(type__slug='ladybird', instance__kind='plant').first()
        home = ladybird.instance
        for plant in Instance.objects.filter(kind='plant'):
            plant.units.filter(type__category='aphid').delete()
        Unit.objects.exclude(pk=ladybird.pk).delete()
        seen = set()
        for now in range(1, 700):
            world.advance(now)
            ladybird = Unit.objects.select_related('type', 'instance').get(pk=ladybird.pk)
            seen.add((ladybird.instance.kind, ladybird.flies))
            if ladybird.instance.kind == 'plant' and ladybird.instance != home:
                break
        self.assertNotEqual(ladybird.instance, home)
        self.assertEqual(seen, {('plant', False), ('plant', True), ('exterior', True)})
        self.assertGreater(now, 300)

    def test_a_caterpillar_eats_the_plant_then_becomes_a_butterfly(self):
        caterpillar = Unit.objects.filter(type__slug='caterpillar', instance__kind='plant').first()
        leaves = Leaf.objects.filter(branch__plant__instance=caterpillar.instance)
        pieces = lambda: sum(leaves.values_list('pieces', flat=True))
        Unit.objects.exclude(pk=caterpillar.pk).exclude(owner=self.player, instance=self.exterior).exclude(owner=self.player, type__slug='queen').delete()
        Unit.objects.filter(pk=caterpillar.pk).update(food=297)
        before = pieces()
        for now in range(1, 2400, 5):
            world.advance(now)
            caterpillar = Unit.objects.select_related('type', 'instance').get(pk=caterpillar.pk)
            if caterpillar.type.slug == 'caterpillar_pupa':
                break
        self.assertEqual((caterpillar.instance.kind, caterpillar.path, before - pieces()), ('plant', [], 3))
        self.assertGreater(now, 1800)
        self.assertLess(now, 1950)   # it never stops eating
        self.assertAlmostEqual(caterpillar.grows_at, now + 3600, delta=6)
        hanging = caterpillar.x, caterpillar.y
        for now in (now + 1800, now + 3500, now + 3700, now + 3800):
            world.advance(now)
            caterpillar = Unit.objects.select_related('type', 'instance').get(pk=caterpillar.pk)
            if now < caterpillar.grows_at and caterpillar.type.slug == 'caterpillar_pupa':
                self.assertEqual((caterpillar.x, caterpillar.y, caterpillar.path), (*hanging, []))
        self.assertEqual((caterpillar.type.slug, caterpillar.instance.kind, caterpillar.flies), ('butterfly', 'exterior', True))
        Unit.objects.filter(pk=self.ant('worker', self.exterior).pk).update(held_until=0)
        self.assertEqual(self.send(self.ant('worker', self.exterior), {'action': 'hunt', 'unit': caterpillar.sha}).status_code, 409)
        # It leaves the garden in the end.
        Unit.objects.filter(pk=caterpillar.pk).update(grows_at=0, x=200, path=[], arrives_at=None, idle_until=0)
        for now in (now + 1, now + 100, now + 200):
            world.advance(now)
        self.assertFalse(Unit.objects.filter(pk=caterpillar.pk).exists())

    def test_a_caterpillar_walks_to_the_next_bush_when_there_is_no_leaf_left(self):
        caterpillar = Unit.objects.filter(type__slug='caterpillar', instance__kind='plant').first()
        Leaf.objects.filter(branch__plant__instance=caterpillar.instance).update(pieces=0)
        Unit.objects.filter(pk=caterpillar.pk).update(path=[], arrives_at=None, idle_until=0)
        first, visited = caterpillar.instance_id, []
        for _ in range(2):
            caterpillar = Unit.objects.select_related('type', 'instance', 'destination__target').get(pk=caterpillar.pk)
            wildlife.live(caterpillar, 0)
            world.arrive(caterpillar, caterpillar.arrives_at)
            visited.append(caterpillar.instance.kind)
        self.assertEqual(visited, ['exterior', 'plant'])
        self.assertNotEqual(caterpillar.instance_id, first)

    def test_a_small_insect_leaves_a_small_carcass(self):
        caterpillar = Unit.objects.filter(type__slug='caterpillar').first()
        caterpillar.food = 150
        carcass = economy.die(caterpillar, 0)
        self.assertEqual((carcass.proteins, carcass.whole, round(carcass.size, 2)), (10, 10, .6))

    # ------------------------------------------------------------ population

    def days(self, *days):
        """Rounds of the population, at given days from the start."""
        for day in days:
            population.renew(day * 86400)

    def test_dead_insects_disappear(self):
        beetle = economy.die(Unit.objects.filter(type__slug='ladybird').first(), 0)
        self.days(.99)
        self.assertTrue(Item.objects.filter(pk=beetle.pk).exists())
        self.days(1.01)
        self.assertFalse(Item.objects.filter(pk=beetle.pk).exists())

    def test_leaves_grow_back_on_bushes_only(self):
        bush, rosette = (Plant.objects.filter(kind=kind).first().branches.first() for kind in ('bush', 'daisy'))
        for branch in (bush, rosette):
            branch.leaves.update(pieces=0)
        Leaf.objects.filter(pk=rosette.leaves.first().pk).update(pieces=5)
        aphid = Unit.objects.filter(type__slug='aphid', instance=bush.plant.instance).first()
        economy.settle_aphid(aphid, bush, 0)
        self.assertEqual(Unit.objects.get(pk=aphid.pk).drop_rate, 0)
        self.days(1)
        self.assertEqual((bush.leaves.filter(pieces=F('whole')).count(), rosette.leaves.filter(pieces=F('whole')).count()), (3, 0))
        self.assertGreater(Unit.objects.get(pk=aphid.pk).drop_rate, 0)

    def test_a_rosette_grows_then_flowers_then_wilts(self):
        plant = population.sprout(self.exterior, 6000, 3000, 420, 'daisy', 6 * 86400)
        self.assertEqual([plant.stage_at(day * 86400) for day in (0, 1.9, 2.1, 4.1, 5.9, 6, 30)], [0, 0, 1, 2, 2, 3, 3])
        doors = self.exterior.portals.filter(target=plant.instance)
        self.days(5.9)
        self.assertFalse(doors.exists() or plant in wildlife.open_plants())
        self.days(6.1)
        self.assertTrue(doors.exists() and plant in wildlife.open_plants())
        ant, aphid, lost = self.ant('worker', self.exterior), *Unit.objects.filter(type__slug='aphid')[:2]
        Unit.objects.filter(pk__in=(ant.pk, lost.pk)).update(instance=plant.instance, x=1350, y=2000, path=[], arrives_at=None)
        Unit.objects.filter(pk=aphid.pk).update(instance=plant.instance, carrier=ant)
        Leaf.objects.filter(branch__plant=plant).update(pieces=0)
        self.days(6.2)
        self.assertFalse(Plant.objects.filter(pk=plant.pk).exists() or Instance.objects.filter(pk=plant.instance_id).exists() or Unit.objects.filter(pk=lost.pk).exists())
        ant, aphid = (Unit.objects.get(pk=unit.pk) for unit in (ant, aphid))
        self.assertEqual((ant.instance, aphid.instance, aphid.carrier), (self.exterior, self.exterior, ant))
        self.assertLess(math.dist((ant.x, ant.y), (plant.x, plant.y)), 300)
        memory.flush()

    def test_the_page_follows_what_changes_in_the_garden(self):
        ask = lambda what: self.client.get(f'/api/instances/{self.exterior.sha}/{what}/').json()
        key = ask('state')['garden']
        self.assertEqual((ask('state')['garden'], ask('garden')['garden']), (key, key))
        population.sprout(self.exterior, 6000, 3000, 420, 'daisy', time.time() + 1e9)
        self.assertEqual((ask('state')['garden'] == key, ask('garden')['plants'][-1]['stage']), (False, 0))
        Leaf.objects.filter(branch__plant=self.plant.plant).update(pieces=0)
        population.wilt(self.plant.plant, 0)
        self.assertEqual(self.client.get(f'/api/instances/{self.plant.sha}/state/').status_code, 404)

    def test_the_garden_fills_up_to_its_density_and_no_further(self):
        names = {'seeds': lambda: self.exterior.items.filter(type__slug__in=PARAMS['mill']).count(), 'antlions': self.exterior.antlions.count,
                 'rosettes': lambda: Plant.objects.exclude(kind='bush').count(), 'silverfish': lambda: Unit.objects.filter(type__slug='silverfish').count(),
                 'grasshopper': lambda: Unit.objects.filter(type__slug='grasshopper').count(), 'firebug_groups': lambda: len(population.groups(self.exterior, 0))}
        Item.objects.filter(type__slug__in=PARAMS['mill']).delete()
        Unit.objects.filter(type__slug__in=('silverfish', 'grasshopper', 'firebug', 'young_firebug', 'baby_firebug')).delete()
        density = {'seeds': 60, 'antlions': 12, 'rosettes': 13, 'silverfish': 6, 'grasshopper': 6, 'firebug_groups': 6}
        with patch.dict(population.RULES, view=[self.exterior.width, self.exterior.height], per_view=density | {'lairs': 0}), patch('game.population.climb'):
            self.days(*range(1, 60))
            self.assertEqual({name: count() for name, count in names.items()}, density)
            rocks = [(rock.x, rock.y, rock.radius) for rock in self.exterior.rocks.all()]
            for thing in [*self.exterior.items.filter(type__slug__in=PARAMS['mill']), *self.exterior.antlions.all()]:
                self.assertTrue(all(math.dist((thing.x, thing.y), rock[:2]) > rock[2] for rock in rocks))
        self.assertLessEqual(max(map(len, population.groups(self.exterior, 0))), PARAMS['wild']['firebug']['group'][1] * 2)   # two groups may meet

    def test_plants_get_their_intruders_at_random(self):
        Unit.objects.filter(type__category='insect').delete()
        rates = dict.fromkeys(PARAMS['population']['per_plant_per_day'], 1)
        with patch.dict(population.RULES, per_plant_per_day=rates):
            population.climb(1, 0)
        for slug in rates:
            self.assertEqual(Unit.objects.filter(type__slug=slug).count(), Plant.objects.count())
        wildlife.grow(1800)
        self.assertEqual(Unit.objects.filter(type__slug='caterpillar').count(), Plant.objects.count())
        self.assertFalse(Unit.objects.filter(type__slug='caterpillar_egg').exists())
        # A mantis leaves after two days, and so does a larva that finds nothing to eat.
        Unit.objects.filter(type__category='aphid').delete()
        population.roam(self.exterior, 0, 3 * 86400)
        self.assertFalse(Unit.objects.filter(type__slug__in=('mantis', 'ladybird_larva')).exists())

    def test_an_old_ladybird_leaves_for_good(self):
        ladybird = Unit.objects.filter(type__slug='ladybird', instance__kind='plant').first()
        Unit.objects.filter(pk=ladybird.pk).update(leaves_at=10, path=[], arrives_at=None, action='', idle_until=0)
        now = 10
        for _ in range(6):
            bug = Unit.objects.filter(pk=ladybird.pk).select_related('type', 'instance').first()
            if not bug:
                break
            wildlife.live(bug, now)
            if bug.pk:
                now = bug.arrives_at
                world.arrive(bug, now)
        self.assertFalse(Unit.objects.filter(pk=ladybird.pk).exists())

    def test_nothing_appears_under_the_eyes_of_a_player(self):
        ant = self.ant('worker', self.exterior)
        here, far = (ant.x + 100, ant.y), (ant.x, 6900)
        self.assertFalse(population.watching(self.exterior, here, 0))   # nobody looks
        self.client.get(f'/api/instances/{self.exterior.sha}/state/')
        self.assertEqual([population.watching(self.exterior, p, 0) for p in (here, far)], [True, False])
        self.assertFalse(population.watching(self.plant, None, 0))
        self.client.get(f'/api/instances/{self.plant.sha}/state/')
        self.assertTrue(population.watching(self.plant, None, 0))
        nursery, lair = self.room('nursery'), self.room('spider_lair')
        self.client.get(f'/api/instances/{self.interior.sha}/state/')
        self.assertEqual([population.watching(self.interior, (room.x, room.y), 0) for room in (nursery, lair)], [True, False])

    def test_springtails_come_back_but_not_at_thief_ants(self):
        tails = Unit.objects.filter(type__slug='springtail')
        tails.delete()
        for _ in range(60):
            population.creep_in(1, 0)
        places = [building.place_at(tail.instance, (tail.x, tail.y))[0] for tail in tails.select_related('instance')]
        most = sum(PARAMS['population']['springtails'][room.size] for room in Room.objects.filter(owner=self.player, done=True, type__passage=False))
        self.assertEqual(len([room for room in places if room.owner == self.player]), most)
        self.assertEqual({room.owner.name for room in places}, {'player1', 'amazons'})
        tail, home = tails.first(), places[0]
        with patch('game.wildlife.random.random', return_value=0):
            wildlife.live(tail, 0)
        end = building.place_at(tail.instance, tail.path[-1])[0]
        self.assertEqual((end.owner, tail.destination), (home.owner, None))   # another room, by the galleries

    def test_the_fungus_comes_out_of_nowhere(self):
        sick = Unit.objects.filter(type__category='ant', grows_at__isnull=False)
        sick.update(grows_at=None)
        healthy = Unit.objects.filter(type__slug='worker').count()
        population.infect(2000 / healthy * 2, 0)
        self.assertEqual({(ant.type.slug, ant.grows_at) for ant in sick.all()}, {('worker', 86400)})
        self.assertEqual(sick.all().count(), 2)

    def test_an_abandoned_room_falls_into_ruin(self):
        nursery, granary = self.room('nursery'), self.room('granary')
        larva = self.interior.units.filter(type__slug='larva', owner=self.player, room=nursery).first()
        self.interior.units.filter(type__category='ant', room=nursery).update(x=granary.x, y=granary.y, room=granary)
        Unit.objects.filter(type__category='ant').update(path=[], arrives_at=None)
        with patch('game.population.roam'), patch('game.population.climb'), patch('game.population.infect'), patch('game.population.creep_in'):
            self.days(.5)
            self.days(1.4)
            nursery.refresh_from_db()
            self.assertTrue(nursery.done)
            self.days(1.6)
            nursery.refresh_from_db()
            self.assertEqual((nursery.done, nursery.hollow, nursery.type.slug), (False, True, 'nursery'))
            self.assertTrue(Unit.objects.filter(pk=larva.pk).exists())
            # Ants may fit it out for something else.
            self.assertEqual(self.plan(self.interior, tool='hatchery', at=[nursery.x, nursery.y]).status_code, 200)
            nursery.refresh_from_db()
            self.assertEqual((nursery.type.slug, nursery.progress > 0), ('hatchery', True))
            self.days(2.6)
            nursery.refresh_from_db()
            self.assertEqual((nursery.hollow, nursery.progress), (False, 0))
            self.assertFalse(Unit.objects.filter(pk=larva.pk).exists())
            self.assertTrue(nursery.mouth)
            self.days(3.6)
            nursery.refresh_from_db()
            self.assertEqual(nursery.type.slug, 'crossing')
            granary.refresh_from_db()
            self.assertTrue(granary.done)   # somebody is there
            self.days(4.7)
            self.assertFalse(Tunnel.objects.filter(Q(room_a=nursery) | Q(room_b=nursery), tiny=False).exists() and Room.objects.filter(pk=nursery.pk, visited_at__gt=4 * 86400).exists())
        memory.flush()

    def test_a_dead_anthill_becomes_a_lair_again(self):
        amazons = Player.objects.get(name='amazons')
        rooms = Room.objects.filter(owner=amazons)
        door = self.exterior.portals.get(label='Enter the amazon nest')
        exit = rooms.get(type__slug='stairs_up')
        first = building.way_in(exit)[0]
        amazons.units.filter(type__category='ant').delete()
        with patch('game.population.roam'), patch('game.population.climb'), patch('game.population.infect'), patch('game.population.creep_in'):
            self.days(.5, 1.6, 2.6)
            first.refresh_from_db()
            door.refresh_from_db()
            self.assertEqual((first.type.slug, first.owner, first.done, door.label), ('spider_lair', None, True, 'Enter the spider lair'))
            with patch('game.population.random.random', return_value=.1):
                self.days(3.7)
            self.assertEqual(first.units.get(type__category='spider').type.slug, 'spider')
            self.days(4.8, 5.9, 7)
        self.assertFalse(rooms.exists() or Tunnel.objects.filter(owner=amazons).exists() or amazons.units.exclude(room=None).exists())
        self.assertTrue(ground(self.interior).route((exit.x, exit.y), (first.x, first.y)))
        # A queen may found there.
        queen = self.player.units.get(type__slug='queen')
        Room.objects.filter(owner=self.player).update(owner=None)
        first.units.filter(type__slug='spider').delete()
        queen.room = first
        building.found(queen)
        exit.refresh_from_db()
        first.refresh_from_db()
        self.assertEqual((first.owner, exit.owner), (self.player, self.player))

    def test_a_granary_runs_dry(self):
        room, thief = self.room('granary'), Unit.objects.filter(type__slug='thief_worker').first()
        Player.objects.filter(pk=self.player.pk).update(protein=.6)
        taken = []
        for _ in range(3):
            thief.room = Room.objects.get(pk=room.pk)
            before = Item.objects.filter(type__slug='crumb').count()
            economy.pilfer(thief)
            taken.append(Item.objects.filter(type__slug='crumb').count() - before)
            Item.objects.filter(type__slug='crumb').delete()
        self.assertEqual(taken, [1, 1, 0])

    def test_thief_ants_take_four_crumbs_per_protein(self):
        thief = Unit.objects.filter(type__slug='thief_worker').first()
        carcass = Item.objects.create(type=ItemType.objects.get(slug='dead_spider'), instance=self.interior, x=0, y=0, rotation=0, proteins=1, whole=1)
        left = []
        for _ in range(4):
            economy.carve(thief, carcass)
            left.append(carcass.proteins)
        self.assertEqual(left, [.75, .5, .25, 0])
        self.assertFalse(Item.objects.filter(type__slug='dead_spider', proteins__lte=1).exists())

    def test_the_world_goes_on_without_any_page(self):
        with patch('game.world.time.sleep', side_effect=[None, None, KeyboardInterrupt]), patch('game.world.visit') as visit:
            self.assertRaises(KeyboardInterrupt, world.go_on)
        self.assertEqual(visit.call_count, 2)

    # ------------------------------------------------------------ rosettes

    def test_the_leaves_of_a_rosette_feed_its_stem(self):
        plant = Plant.objects.filter(kind='daisy').first()
        stem, inside = plant.branches.get(), plant.instance
        leaves = list(stem.leaves.all())
        self.assertIn(len(leaves), (3, 4, 5))
        self.assertEqual({a.branch for a in inside.units.filter(type__category='aphid')}, {stem})
        self.assertEqual(economy.photosynthesis(stem), 30 * len(leaves))
        leaf = leaves[0]
        ant = self.ant('worker', self.plant)
        Unit.objects.filter(pk=ant.pk).update(instance=inside, x=plant.stem_x, y=plant.stem_foot, path=[], arrives_at=None, idle_until=0, quest=None, held_until=1e9)
        self.assertEqual(self.send(ant, {'action': 'cut', 'leaf': leaf.pk}).status_code, 200)
        ant.refresh_from_db()
        self.assertLess(math.dist(ant.path[-1], leaf.end), 20)   # at its tip
        world.arrive(ant, ant.arrives_at)
        gnawed = Leaf.objects.get(pk=leaf.pk)
        self.assertEqual((gnawed.pieces, ant.cargo.type.slug), (29, 'leaf_piece'))
        self.assertLess(math.dist(gnawed.end, (leaf.x, leaf.y)), math.dist(leaf.end, (leaf.x, leaf.y)))
        self.assertEqual(economy.photosynthesis(stem), 30 * len(leaves) - 1)

    def test_aphids_are_only_put_down_where_they_feed(self):
        for plant, good in ((self.plant.plant, None), (Plant.objects.filter(kind='dandelion').first(), None)):
            inside, bush = plant.instance, plant.kind == 'bush'
            ant = self.player.units.filter(type__slug='worker', quest=None).first()
            aphid = inside.units.filter(type__category='aphid').first()
            line = branch_curve(plant.branches.first())
            side = plant.branches.first().leaves.first()
            stem, beside = (plant.stem_x, plant.stem_foot - 900), line[len(line) // 2] if bush else (side.x + math.cos(side.angle) * 400, side.y + math.sin(side.angle) * 400)
            Unit.objects.filter(pk=ant.pk).update(instance=inside, x=plant.stem_x, y=plant.stem_foot - 200, room=None, path=[], arrives_at=None, action='')
            Unit.objects.filter(pk=aphid.pk).update(carrier=ant, branch=None, drop_rate=0)
            for spot, allowed in ((stem, not bush), (beside, bush)):
                status = self.send(ant, {'action': 'drop', 'x': spot[0], 'y': spot[1]}).status_code
                self.assertEqual(status, 200 if allowed else 409, (plant.kind, spot))
                if allowed:
                    ant.refresh_from_db()
                    world.arrive(ant, ant.arrives_at)
                    aphid.refresh_from_db()
                    self.assertIsNotNone(aphid.branch)
                    Unit.objects.filter(pk=aphid.pk).update(carrier=ant, branch=None, drop_rate=0)
            Unit.objects.filter(pk=aphid.pk).delete()

    # ------------------------------------------------------------ intruders

    def test_the_anthill_attacks_intruders_but_tolerates_some(self):
        nursery = self.room('nursery')
        for slug, attacked in (('springtail', False), ('silverfish', False), ('woodlouse', False), ('grasshopper', True)):
            intruder = Unit.objects.filter(type__slug=slug).first()
            Unit.objects.filter(pk=intruder.pk).update(instance=self.interior, x=nursery.x, y=nursery.y, room=nursery, path=[], arrives_at=None, idle_until=1e9)
            combat.look_out(0)
            self.assertEqual(Unit.objects.filter(action='fight', target_unit=intruder, owner=self.player).exists(), attacked)
        # The spider at home is no intruder, an ant of the player in the amazon nest is one.
        spider = Unit.objects.filter(type__slug='spider').first()
        self.assertFalse(Unit.objects.filter(target_unit=spider).exists())
        chamber, ant = Room.objects.get(type__slug='royal_chamber', owner__name='amazons'), self.ant('worker', self.exterior)
        Unit.objects.filter(pk=ant.pk).update(instance=self.interior, x=chamber.x, y=chamber.y, room=chamber, path=[], arrives_at=None)
        combat.look_out(0)
        self.assertTrue(Unit.objects.filter(action='fight', target_unit=ant, type__slug='amazon_worker').exists())

    # ------------------------------------------------------------ fog

    def test_a_page_is_only_sent_what_changed(self):
        look = lambda got: self.client.get(f'/api/instances/{self.interior.sha}/state/', {'page': 'a', 'got': got}).json()
        with patch('game.world.visit', return_value=0):   # the world stands still
            whole = look(0)
            self.assertTrue(whole['whole'])
            self.assertGreater(len(whole['units']), 20)
            self.assertEqual(look(whole['number']).keys(), {'now'})
            ant, dead = self.interior.units.filter(type__slug='worker', owner=self.player)[:2]
            ant.x += 10
            ant.save()
            dead.delete()
            new = look(whole['number'])
            self.assertFalse(new['whole'])
            self.assertEqual(([unit['id'] for unit in new['units']], new['gone']), ([ant.sha], [dead.sha]))
            self.assertTrue(look(whole['number'])['whole'])   # the last answer never came
            self.assertGreater(look(1000)['number'], 1000)    # the server has started again

    def test_the_garden_is_only_seen_by_the_ants(self):
        look = lambda **query: self.client.get(f'/api/instances/{self.exterior.sha}/state/', query).json()
        kept = self.ant('worker', self.exterior)
        Unit.objects.filter(owner=self.player).exclude(pk=kept.pk).exclude(instance=self.interior).delete()
        ladybird = self.exterior.units.filter(type__slug='woodlouse').first()
        far = Item.objects.create(type=ItemType.objects.get(slug='grass'), instance=self.exterior, x=11000, y=6500, rotation=0)

        def place(thing, x, y):
            type(thing).objects.filter(pk=thing.pk).update(x=x, y=y, **({'path': [], 'arrives_at': None, 'idle_until': 1e12} if isinstance(thing, Unit) else {}))
            fog.explore(self.player, 0)
            return {u['id'] for u in look()['units']} | {i['id'] for i in look()['items']}

        place(kept, 2000, 3000)
        self.assertIn(ladybird.sha, place(ladybird, 2600, 3000))
        self.assertNotIn(ladybird.sha, place(ladybird, 3100, 3000))   # beyond 1000 px
        self.assertNotIn(far.pk, place(kept, 2000, 3000))
        self.assertIn(far.pk, place(kept, 11000, 6000))
        self.assertIn(far.pk, place(kept, 2000, 3000))   # remembered
        state = look()
        self.assertNotIn('cells', look(explored=state['fog']['version'])['fog'])
        # An ant in a bush looks out of it.
        Unit.objects.filter(pk=kept.pk).update(instance=self.plant, x=1350, y=3000, path=[], arrives_at=None, idle_until=1e12)
        bush = self.plant.plant
        self.assertEqual(look()['fog']['bushes'], [[bush.x, bush.y]])
        self.assertIn(ladybird.sha, place(ladybird, bush.x + 400, bush.y))

    def test_no_fog_shows_everything(self):
        self.assertEqual(self.client.post('/api/fog/').status_code, 404)
        everything = lambda: [len(self.client.get(f'/api/instances/{place.sha}/state/').json()['units']) == place.units.count()
                              for place in (self.exterior, self.interior)]
        self.assertEqual(everything(), [False, False])
        with self.settings(DEV_TOOLS=True):
            self.assertEqual(self.client.post('/api/fog/').status_code, 200)
            self.assertEqual(everything(), [True, True])
            rooms = self.client.get(f'/api/instances/{self.interior.sha}/underground/').json()['rooms']
            self.assertEqual(len(rooms), self.interior.rooms.count())
        self.assertEqual(everything(), [False, False])   # without the tools, the fog is back

    # ------------------------------------------------------------ http

    def test_pages(self):
        self.assertEqual(self.client.get('/interior/4/').status_code, 404)
        for url in ('/exterior/', '/interior/', '/interior/3/', f'/plant/{self.plant.sha}/'):
            self.assertEqual(self.client.get(url).status_code, 200)
        self.assertEqual(self.client.get('/').status_code, 200)
        self.assertEqual(self.client.get(f'/plant/{self.exterior.sha}/').status_code, 404)

    def test_state_only_holds_the_units_of_the_instance(self):
        units = self.client.get(f'/api/instances/{self.plant.sha}/state/').json()['units']
        self.assertEqual({u['id'] for u in units}, set(self.plant.units.values_list('sha', flat=True)))

    def test_bad_orders(self):
        ant = self.ant('worker', self.exterior)
        for body in ({}, [], {'x': 'left', 'y': 1}, {'x': float('nan'), 'y': 1}, {'portal': None},
                     {'action': 'eat', 'x': 1, 'y': 1}, {'action': 'grab'}, {'action': 'cut'}, {'action': 'drop'}):
            self.assertEqual(self.send(ant, body).status_code, 400, body)
        inside = self.interior.portals.first()
        self.assertEqual(self.send(ant, {'portal': inside.pk}).status_code, 409)
        spider = Unit.objects.filter(type__slug='spider').first()
        self.assertEqual(self.send(spider, {'x': 1, 'y': 1}).status_code, 409)

    def test_laying_api(self):
        queen = self.ant('queen', self.interior)
        for body, status in (({'minutes': 10}, 200), ({'minutes': None}, 200), ({'minutes': 300}, 400), ({'minutes': 0}, 400),
                             ({'majors': 100}, 200), ({'majors': 101}, 400), ({'winged': 3}, 400), ({'caste': 'queen'}, 400), ({}, 400)):
            response = self.client.post(f'/api/units/{queen.sha}/laying/', json.dumps(body), 'application/json')
            self.assertEqual(response.status_code, status, body)

    def test_the_queen_is_found_from_any_instance(self):
        queen = self.ant('queen', self.interior)
        state = self.client.get(f'/api/instances/{self.exterior.sha}/state/').json()
        self.assertIn((queen.sha, self.interior.sha), [(q['queen'], q['instance']['id']) for q in state['laying']])

    def test_idle_ants_are_found_one_after_the_other(self):
        ants = list(self.player.units.filter(type__slug__in=('worker', 'major')).order_by('pk')[:3])
        self.player.units.filter(type__can_carry=True).exclude(pk__in=[a.pk for a in ants]).delete()
        find = lambda after='': self.client.get(f'/api/idle/?after={after}').json()['ant']
        self.assertEqual([find()['id'], find(ants[0].sha)['id'], find(ants[2].sha)['id']],
                         [ants[0].sha, ants[1].sha, ants[0].sha])
        world.order(self.player, ants[0].pk, 0, x=ants[0].x + 100, y=ants[0].y)
        self.assertEqual(find()['id'], ants[1].sha)
        Unit.objects.filter(pk__in=[a.pk for a in ants]).update(quest=Quest.objects.create(kind='chain'))
        self.assertIsNone(find())
        # The button goes away with the last of them.
        rested = lambda: self.client.get(f'/api/instances/{self.interior.sha}/state/').json()['resting']
        self.assertFalse(rested())
        Unit.objects.filter(pk=ants[1].pk).update(quest=None, action='', idle_until=1e12)
        self.assertTrue(rested())

    # ------------------------------------------------------------ traffic

    def gallery(self, *places):
        """Ants alone in a long gallery of the anthill, at given distances from its first room."""
        tunnel = max((t for t, *_ in tunnels_of(self.interior.pk) if traffic.open_wide(t) and t.owner == self.player), key=lambda t: length(corridor(t)))
        Unit.objects.exclude(type__slug='queen').delete()
        Unit.objects.filter(type__slug='queen').update(idle_until=1e9)
        ants = []
        for slug, s in places:
            x, y = cut(corridor(tunnel), s)[-1]
            ants.append(Unit.objects.create(type=UnitType.objects.get(slug=slug), instance=self.interior, x=x, y=y, idle_until=1e9,
                                            owner=self.player if UnitType.objects.get(slug=slug).category == 'ant' else None))
        return tunnel, ants

    def watch(self, tunnel, ants, now, seconds):
        """Lets time pass. Yields the places of the ants along the gallery, None once out of it."""
        for t in range(now, now + seconds):
            world.advance(t)
            for ant in ants:
                ant.refresh_from_db()
            for later in (t, t + .5):
                yield [None if building.place_at(self.interior, ant.position(later))[0] else traffic.along(tunnel, ant.position(later)) for ant in ants]

    def cross_over(self, tunnel, ant, room, now=0):
        world.order(self.player, ant.pk, now, x=room.x, y=room.y)

    def test_a_worker_gives_way_to_a_major_in_a_gallery(self):
        tunnel, (major, worker) = self.gallery(('major', 5), ('worker', 200))
        with patch('game.collective.meetings'), patch('game.population.renew'):
            self.cross_over(tunnel, major, tunnel.room_b)
            self.cross_over(tunnel, worker, tunnel.room_a)
            for m, w in self.watch(tunnel, (major, worker), 1, 120):
                if m is not None and w is not None:
                    self.assertLess(m, w)
        self.assertEqual((building.place_at(self.interior, major.position(121))[0], building.place_at(self.interior, worker.position(121))[0]),
                         (tunnel.room_b, tunnel.room_a))   # each of them in the end

    def test_of_two_majors_the_selected_one_goes_first(self):
        tunnel, (one, two) = self.gallery(('major', 5), ('major', 250))
        Unit.objects.filter(pk=two.pk).update(held_until=1e9)
        with patch('game.collective.meetings'), patch('game.population.renew'):
            self.cross_over(tunnel, one, tunnel.room_b)
            self.cross_over(tunnel, two, tunnel.room_a)
            out = None
            for a, b in self.watch(tunnel, (one, two), 1, 150):
                if a is not None and b is not None:
                    self.assertLess(a, b)
                out = out or (two if b is None else None)
        self.assertEqual(out, two)
        self.assertEqual(building.place_at(self.interior, one.position(151))[0], tunnel.room_b)

    def test_a_major_posted_in_a_gallery_is_a_cork(self):
        tunnel, (major, worker, fish) = self.gallery(('major', 120), ('worker', 5), ('silverfish', 5))
        with patch('game.collective.meetings'), patch('game.population.renew'), patch('game.wildlife.prowl', return_value=False):
            self.cross_over(tunnel, worker, tunnel.room_b)
            path = ground(self.interior).route((fish.x, fish.y), (tunnel.room_b.x, tunnel.room_b.y))
            fish.follow(path, fish.speed, 0)
            traffic.regulate(0)
            for m, w, f in self.watch(tunnel, (major, worker, fish), 1, 60):
                self.assertAlmostEqual(m, 120, delta=1)
                self.assertTrue(w is None or w < m)
                self.assertTrue(f is None or f < m)
            self.assertNotEqual(building.place_at(self.interior, worker.position(60))[0], tunnel.room_b)
            self.cross_over(tunnel, major, tunnel.room_b, 61)
            list(self.watch(tunnel, (major, worker, fish), 61, 60))
        self.assertEqual(building.place_at(self.interior, worker.position(121))[0], tunnel.room_b)

    def test_a_major_that_stops_working_leaves_the_gallery(self):
        tunnel, (major,) = self.gallery(('major', 120))
        Unit.objects.filter(pk=major.pk).update(idle_until=0, quest=Quest.objects.create(kind='carcass', instance=self.interior, x=0, y=0))
        list(self.watch(tunnel, (major,), 1, 30))
        self.assertTrue(major.room)

    # ------------------------------------------------------------ antlions and mantises

    def test_an_ant_that_walks_into_a_pit_is_devoured(self):
        pit = self.exterior.antlions.first()
        start, end = (pit.x - 400, pit.y), (pit.x + 400, pit.y + 20)
        with patch('game.geometry.random.random', return_value=.89):   # noticed
            path = ground(self.exterior).route(start, end)
        self.assertGreater(building.distance_to_line((pit.x, pit.y), path), pit.radius)
        with patch('game.geometry.random.random', return_value=.91):
            path = ground(self.exterior).route(start, end)
        self.assertEqual(path, [start, end])
        worker = self.ant('worker', self.exterior)
        seed = self.exterior.items.filter(carrier=None).first()
        Item.objects.filter(pk=seed.pk).update(carrier=worker)
        queen = self.player.units.get(type__slug='queen')
        for ant in (worker, queen):
            ant.instance = self.exterior
            ant.follow(path, 100, 0)
        wildlife.trap(2)
        self.assertTrue(Unit.objects.filter(pk=worker.pk).exists())
        wildlife.trap(7)   # even when a step leaps over the pit
        self.assertFalse(Unit.objects.filter(pk=worker.pk).exists() or Item.objects.filter(pk=seed.pk).exists())
        self.assertTrue(Unit.objects.filter(pk=queen.pk).exists())

    def test_the_mantis_kills_on_sight_and_stays_in_her_plant(self):
        mantis = Unit.objects.get(type__slug='mantis')
        ant = self.ant('worker', self.exterior)
        Unit.objects.filter(pk=ant.pk).update(instance=mantis.instance, x=mantis.x, y=mantis.y, path=[], arrives_at=None, idle_until=1e9)
        for now in range(1, 6):
            combat.advance(now)
        self.assertFalse(Unit.objects.filter(pk=ant.pk).exists())
        prey = self.ant('major', self.exterior)
        Unit.objects.filter(pk=prey.pk).update(x=mantis.instance.plant.x, y=mantis.instance.plant.y)
        for now in range(10, 200, 5):
            world.advance(now)
        mantis.refresh_from_db()
        self.assertEqual(mantis.instance.kind, 'plant')

    def test_an_infected_plant_infects_one_climber_in_five(self):
        husk = Unit.objects.filter(type__slug='zombie_worker').first()
        sick = husk.instance, self.plant
        for caste in ('worker', 'major', 'queen', 'amazon_worker'):
            for bush, roll, infected in ((sick[0], .19, True), (sick[0], .21, False), (sick[1], .19, False)):
                ant = Unit.objects.create(type=UnitType.objects.get(slug=caste), instance=self.exterior, owner=self.player, x=bush.plant.x - 50, y=bush.plant.y)
                ant.follow([(ant.x, ant.y), (bush.plant.x, bush.plant.y)], 50, 0, bush.portals.get().target.portals.get(target=bush))
                with patch('game.wildlife.random.random', return_value=roll):
                    world.arrive(ant, 1)
                ant.refresh_from_db()
                self.assertEqual((ant.instance, ant.grows_at), (bush, 1 + 24 * 3600 if infected else None))
        # Walking under it is harmless.
        ant.instance, ant.x = self.exterior, sick[0].plant.x - 50
        ant.follow([(ant.x, sick[0].plant.y), (sick[0].plant.x, sick[0].plant.y)], 50, 10)
        with patch('game.wildlife.random.random', return_value=0):
            world.arrive(ant, 11)
        self.assertFalse(ant.sick)

    def test_the_fungus_leads_an_ant_to_the_top_of_a_plant_and_blooms(self):
        Unit.objects.filter(type__slug__in=('zombie_worker', 'mantis')).delete()
        ant = self.ant('worker', self.interior)
        self.alone(ant)
        Unit.objects.filter(pk=ant.pk).update(grows_at=50, held_until=1e9)
        state = self.client.get(f'/api/instances/{self.interior.sha}/state/').json()
        self.assertEqual([unit['infected'] for unit in state['units'] if unit['id'] == ant.sha], [True])
        world.order(self.player, ant.pk, 10, x=ant.x + 20, y=ant.y)
        with self.assertRaises(world.Refused):
            world.order(self.player, ant.pk, 60, x=ant.x, y=ant.y)
        husks, now = Unit.objects.filter(type__slug='zombie_worker'), 50
        ants = self.player.units.filter(type__category='ant').count()
        with patch('game.economy.settle', return_value=0), patch('game.combat.advance'):
            while not husks.exists():
                now += 1
                self.assertLess(now, 600)
                world.advance(now)
            husk = husks.get()
            self.assertEqual((husk.owner, husk.x, husk.y), (None, *husk.instance.plant.summit))
            self.assertEqual(self.player.units.filter(type__category='ant').count(), ants - 1)
            self.assertFalse(Item.objects.filter(type__slug='dead_worker').exists())
            # The next one does not bloom on the same plant.
            plant = husk.instance.plant
            other = Unit.objects.create(type=UnitType.objects.get(slug='worker'), instance=husk.instance, owner=self.player,
                                        x=plant.stem_x, y=plant.summit[1], grows_at=now)
            wildlife.possess(now)
            other.refresh_from_db()
            self.assertEqual(other.destination.target, self.exterior)
            other.delete()
            wildlife.grow(now + 24 * 3600 - 1)
            self.assertTrue(husks.exists())
            wildlife.grow(now + 24 * 3600)
            self.assertFalse(husks.exists())

    def test_a_sick_ant_is_killed_by_her_sisters(self):
        hunter, sister, sick = self.recruits('worker', 3)
        self.arena((hunter, 200), (sister, 260), (sick, 0))
        self.assertEqual(self.send(hunter, {'action': 'hunt', 'unit': sick.sha}).status_code, 409)
        Unit.objects.filter(pk=sick.pk).update(grows_at=1e6)
        self.assertEqual(self.send(sick, {'action': 'hunt', 'unit': sick.sha}).status_code, 409)
        self.assertEqual(self.send(hunter, {'action': 'hunt', 'unit': sick.sha}).status_code, 200)
        targets = set()
        def over():
            targets.update(Unit.objects.filter(pk=sister.pk).values_list('target_unit', flat=True))
            return not Unit.objects.filter(pk=sick.pk).exists()
        with patch('game.collective.random.random', return_value=.99), patch('game.economy.settle'):
            self.fight(0, over)
        self.assertIn(sick.pk, targets)
        self.assertNotIn(hunter.pk, targets)   # she helps to kill her, and never turns against a healthy one
        self.assertTrue(Unit.objects.filter(pk=hunter.pk).exists())
        self.assertFalse(Item.objects.filter(type__slug='dead_worker').exists())
        husk = Unit.objects.filter(type__slug='zombie_worker').first()
        Unit.objects.filter(pk=hunter.pk).update(instance=husk.instance, x=husk.x, y=husk.y, path=[], arrives_at=None)
        self.assertEqual(self.send(hunter, {'action': 'hunt', 'unit': husk.sha}).status_code, 409)

    def test_a_queen_does_not_stay_in_a_gallery(self):
        queen = self.ant('queen', self.interior)
        gallery = next(t for t in Tunnel.objects.filter(room_a__instance=self.interior) if t.owner_id == queen.owner_id and t.done and not t.tiny)
        x, y = gallery.line[len(gallery.line) // 2]
        queen.x, queen.y, queen.room, queen.path, queen.arrives_at = x, y, None, [], None
        collective.stroll(queen, 0)
        self.assertEqual(building.place_at(self.interior, queen.path[-1])[0].type.slug, 'royal_chamber')

    def test_long_bodies_reach_a_major_in_a_gallery(self):
        """Her right of way does not keep an attacker out of reach."""
        tunnel, (major, _) = self.gallery(('major', 250), ('worker', 20))
        x, y = cut(corridor(tunnel), 40)[-1]
        queen = Unit.objects.create(type=UnitType.objects.get(slug='amazon_queen'), owner=Player.objects.get(name='amazons'), instance=self.interior,
                                    x=x, y=y, winged=True)
        combat.engage(queen, major, 0)
        queen.save()
        for now in range(1, 30):
            combat.advance(now)
            traffic.regulate(now)
        self.assertFalse(Unit.objects.filter(pk=major.pk).exists())

    # ------------------------------------------------------------ amazons

    def test_queens_only_carry_brood_and_aphids(self):
        thieves = self.thieves()
        for queen, herd, other in ((self.player.units.get(type__slug='queen'), 'small_baby_aphid', 'small_baby_mealybug'), (thieves.units.filter(type__slug='thief_queen').first(), 'small_baby_mealybug', 'small_baby_aphid')):
            Unit.objects.filter(pk=queen.pk).update(x=4000, y=1500, room=None, instance=self.exterior, path=[], arrives_at=None, action='')
            stranger, *loads = [Unit.objects.create(type=UnitType.objects.get(slug=slug), instance=self.exterior, x=4030, y=1500 + 20 * i)
                                for i, slug in enumerate((other, herd, 'egg', 'amazon_larva'))]
            seed = Item.objects.create(type=ItemType.objects.get(slug='grass'), instance=self.exterior, x=4030, y=1480, rotation=0)
            for refused in ({'unit_id': stranger.pk}, {'item_id': seed.pk}):
                with self.assertRaises(world.Refused):
                    world.order(queen.owner, queen.pk, 0, action='grab', **refused)
            now = 0
            for load in loads:
                world.order(queen.owner, queen.pk, now, action='grab', unit_id=load.pk)
                now = self.live(now, lambda: Unit.objects.filter(pk=load.pk, carrier=queen).exists())
                world.order(queen.owner, queen.pk, now, action='drop', x=4100, y=1500)
                now = self.live(now, lambda: Unit.objects.filter(pk=load.pk, carrier=None).exists())

    def test_an_amazon_queen_takes_over_the_anthill_next_to_her(self):
        player, neighbours = players.led_by(players.enter('amazon', 0)), self.player
        queen, hatchery = player.units.get(type__slug='amazon_queen'), Room.objects.filter(owner=neighbours, type__slug='hatchery').first()
        rooms, cocoons = Room.objects.filter(owner=neighbours).count(), neighbours.units.filter(type__slug='cocoon').count()
        self.assertEqual((queen.winged, queen.cargo, player.units.count()), (True, None, 1))
        queen.instance, queen.room, queen.x, queen.y = hatchery.instance, hatchery, hatchery.x, hatchery.y
        queen.save()
        building.found(queen)
        self.assertFalse(Room.objects.filter(owner=player).exists())   # somebody still lives there
        neighbours.units.filter(type__category='ant').delete()
        building.found(queen)
        self.assertFalse(Room.objects.filter(owner=neighbours).exists() or Tunnel.objects.filter(owner=neighbours).exists())
        self.assertEqual(Room.objects.filter(owner=player).count(), rooms)
        # The cocoons that she touched hatch for her.
        cocoon = hatchery.units.filter(type__slug='cocoon').first()
        world.order(player, queen.pk, 0, action='grab', unit_id=cocoon.pk)
        self.settle(queen)
        player.refresh_from_db()
        economy.raise_brood(player, 600, 0)
        cocoon.refresh_from_db()
        self.assertEqual((cocoon.type.slug, cocoon.owner), ('worker', player))
        self.assertEqual(neighbours.units.filter(type__slug='cocoon').count(), cocoons - 1)
        # A kill does not put her to work.
        carcass = Item.objects.create(type=ItemType.objects.get(slug='dead_worker'), instance=hatchery.instance, x=hatchery.x + 60, y=hatchery.y, rotation=0, proteins=5)
        queen.refresh_from_db()
        queen.quest = Quest.objects.create(kind='carcass', instance=carcass.instance, x=carcass.x, y=carcass.y)
        collective.wake(queen, 0)
        self.assertEqual((queen.quest, queen.action), (None, ''))

    def test_amazons_kill_the_winged_ants_of_others(self):
        amazons, court = Player.objects.get(name='amazons'), Room.objects.get(type__slug='princely_chamber', owner__name='amazons')
        heirs = economy.at_court(amazons).count()
        dark = [Unit.objects.create(type=UnitType.objects.get(slug='princess'), owner=owner, instance=court.instance, room=room, x=room.x, y=room.y, winged=True)
                for owner, room in ((amazons, court), (self.player, self.room('princely_chamber')))]
        self.assertEqual(economy.at_court(amazons).count(), heirs)
        Unit.objects.create(type=UnitType.objects.get(slug='amazon_worker'), owner=amazons, instance=court.instance, room=court, x=court.x + 80, y=court.y)
        self.fight(0, lambda: not Unit.objects.filter(pk=dark[0].pk).exists())
        self.assertEqual((economy.at_court(amazons).count(), Unit.objects.filter(pk=dark[1].pk).exists()), (heirs, True))
        self.assertTrue(Item.objects.filter(type__slug='dead_princess').exists())

    # ------------------------------------------------------------ thief ants

    def thieves(self):
        """Play the thief ants of the show room, with the dark colony beside them."""
        thieves = Player.objects.get(name='thieves')
        self.player.token, thieves.token, thieves.ai = '', self.player.token, False
        self.player.save()
        thieves.save()
        return thieves

    def thief_room(self, slug):
        return Room.objects.get(type__slug=slug, size='tiny', owner__thief=True)

    def test_nobody_sees_the_nest_of_thief_ants(self):
        self.client.get(f'/api/instances/{self.interior.sha}/state/')
        state = self.client.get(f'/api/instances/{self.interior.sha}/state/').json()
        nest = self.client.get(f'/api/instances/{self.interior.sha}/underground/').json()
        self.assertFalse([u for u in state['units'] if u['type'].startswith('thief') or 'mealybug' in u['type']])
        self.assertFalse([thing for thing in nest['rooms'] + nest['tunnels'] if thing['tiny']])
        garden = self.client.get('/exterior/').context['layout']
        self.assertEqual(len([p for p in garden['portals'] if p['target']['kind'] == 'interior']), 8)
        Player.objects.filter(pk=self.player.pk).update(no_fog=True)
        with self.settings(DEV_TOOLS=True):
            nest = self.client.get(f'/api/instances/{self.interior.sha}/underground/').json()
            self.assertEqual(len([room for room in nest['rooms'] if room['tiny']]), 7)
        self.thieves()
        nest = self.client.get(f'/api/instances/{self.interior.sha}/underground/').json()
        self.assertTrue([room for room in nest['rooms'] if room['tiny']])
        self.assertFalse([room for room in nest['rooms'] if room['type'] == 'mill'])

    def test_only_thief_ants_fit_in_their_galleries(self):
        nursery, hosts = self.thief_room('nursery'), self.room('nursery')
        for slight in (True, False):
            path = ground(self.interior, slight).route((hosts.x, hosts.y), (nursery.x, nursery.y))
            self.assertEqual(math.dist(path[-1], (nursery.x, nursery.y)) < 1, slight)
        worker = self.interior.units.filter(type__slug='worker').first()
        portal = self.exterior.portals.get(tiny=True)
        with self.assertRaises(world.Refused):
            world.order(self.player, self.ant('worker', self.exterior).pk, 0, portal_id=portal.pk)
        self.assertFalse(worker.slight)

    def test_dark_ants_do_not_notice_thief_ants(self):
        thief = self.interior.units.filter(type__slug='thief_worker').first()
        nursery = self.room('nursery')
        Unit.objects.filter(pk=thief.pk).update(x=nursery.x, y=nursery.y, room=nursery)
        combat.look_out(0)
        self.assertFalse(Unit.objects.filter(action='fight', type__slug__in=('worker', 'major', 'thief_worker')).exists())
        # An AI notices one visit out of ten, once and for all.
        hunted = lambda: Unit.objects.filter(action='fight', target_unit=thief).exists()
        Player.objects.filter(pk=self.player.pk).update(ai=True)
        for dice, expected in ((.5, False), (.05, True)):
            combat.visits.clear()
            for now, luck in enumerate((dice, 1 - dice)):
                with patch('game.combat.random.random', return_value=luck):
                    combat.look_out(now)
                self.assertEqual(hunted(), expected)
        Unit.objects.filter(action='fight').update(action='', target_unit=None)
        Player.objects.filter(pk=self.player.pk).update(ai=False)
        # Other thief ants do.
        rivals = Player.objects.create(name='rivals', thief=True)
        den = self.thief_room('nursery')
        Unit.objects.filter(pk=thief.pk).update(x=den.x, y=den.y, room=den, owner=rivals)
        combat.look_out(0)
        self.assertTrue(Unit.objects.filter(action='fight', type__slug='thief_worker', target_unit=thief).exists())

    def test_an_entrance_is_dug_from_the_garden(self):
        where = [4000, 1500]
        for tool, floor, status in (('granary', self.exterior, 409), ('stairs_down', self.exterior, 200)):
            answer = self.client.post('/api/plans/', json.dumps({'floor': floor.sha, 'tool': tool, 'at': where}), 'application/json')
            self.assertEqual(answer.status_code, status)
        plans = self.client.get(f'/api/instances/{self.exterior.sha}/state/').json()['plans']
        self.assertEqual([(plan['x'], plan['y'], len(plan['heaps'])) for plan in plans], [(4000, 1500, 1)])
        ant = self.ant('worker', self.exterior)
        self.assertEqual(self.send(ant, {'x': 4000, 'y': 1500, 'action': 'dig'}).status_code, 200)
        room = Room.objects.get(x=4000, y=1500)
        Room.objects.filter(pk=room.pk).update(work=room.labour - 60)
        now = self.live(Clock.objects.get().time, lambda: Portal.objects.filter(x=4000, y=1500).count() == 2)
        room = Room.objects.get(x=4000, y=1500)
        self.assertEqual((room.done, room.instance, room.type.slug), (True, self.interior, 'stairs_up'))
        # A gallery can start from there, and the entrance stays although it leads nowhere yet.
        self.assertEqual(self.plan(tool='tunnel', path=[[4000, 1500], [4000, 2190]]).status_code, 409)   # the exit stands there
        building.fill(self.player, self.interior, 3930, 3360, now)
        self.assertTrue(Room.objects.filter(pk=room.pk).exists())

    def test_thief_ants_steal_to_eat(self):
        thieves = self.thieves()
        pantry, eggs = self.room('granary'), self.room('nursery')
        ant, other = Unit.objects.filter(type__slug='thief_worker')[:2]
        granary = self.thief_room('granary')
        Unit.objects.filter(pk=ant.pk).update(x=pantry.x, y=pantry.y + 60, room=pantry)
        spot = ground(self.interior, True).snap((pantry.x + 40, pantry.y + 60))[0]
        world.order(thieves, ant.pk, 0, x=spot[0], y=spot[1], action='loot')
        now = self.live(0, lambda: Player.objects.get(pk=thieves.pk).protein)
        self.assertAlmostEqual(Player.objects.get(pk=thieves.pk).protein, .25)
        ant.refresh_from_db()
        # Brood next: the larva slows her down, and only counts once in the granary.
        larva = eggs.units.filter(type__slug='larva').first()
        Unit.objects.filter(pk=ant.pk).update(x=larva.x + 20, y=larva.y, room=eggs, quest=None, action='', path=[], arrives_at=None, pending=None)
        Item.objects.filter(carrier=ant).delete()
        world.order(thieves, ant.pk, now, action='grab', unit_id=larva.pk)
        now = self.live(now, lambda: Unit.objects.filter(pk=larva.pk, carrier=ant).exists())
        ant = Unit.objects.get(pk=ant.pk)
        self.assertAlmostEqual(ant.speed, 48)
        self.assertEqual((ant.quest.kind, ant.quest.room), ('loot', eggs))
        self.live(now, lambda: not Unit.objects.filter(pk=larva.pk).exists())
        self.assertAlmostEqual(Player.objects.get(pk=thieves.pk).protein, 2.75)
        self.assertEqual(economy.storage(thieves), (100, 50))
        self.assertEqual(granary.owner, thieves)
        # Their own brood is not food, and nobody else has any use for it.
        egg = Unit.objects.filter(type__slug='thief_egg').first()
        self.assertFalse(collective.prey_of(other, egg))
        world.take(self.interior.units.filter(type__slug='worker').first(), egg, 'grab', now)
        self.assertFalse(Unit.objects.filter(type__slug='thief_egg', pk=egg.pk).exists())

    def test_thief_ants_may_leave_their_earth_at_their_hosts(self):
        thieves = self.thieves()
        pantry, granary = self.room('granary'), self.thief_room('granary')
        ant = Unit.objects.filter(type__slug='thief_worker').first()
        Unit.objects.filter(pk=ant.pk).update(x=pantry.x, y=pantry.y + 60, room=pantry, instance=self.interior, quest=None, path=[], arrives_at=None, action='')
        ant.refresh_from_db()
        economy.pick_up_new(ant, 'soil')
        # Not at home, but anywhere in the granary of others, where it comes before stealing.
        with self.assertRaises(world.Refused):
            world.order(thieves, ant.pk, 0, x=granary.x, y=granary.y, action='drop')
        world.order(thieves, ant.pk, 0, x=pantry.x + 40, y=pantry.y + 60, action='drop')
        now = self.live(0, lambda: Item.objects.filter(type__slug='soil', carrier=None, room=pantry).exists())
        # She keeps her own nest clean, even when she fits a room out.
        economy.pick_up_new(Unit.objects.get(pk=ant.pk), 'soil')
        digger = Unit.objects.get(pk=ant.pk)
        digger.x, digger.y = granary.x, granary.y
        world.put_down(digger, now)
        self.assertEqual(Item.objects.filter(type__slug='soil').count(), 1)
        # By herself, she takes it outside, even from there.
        ant = Unit.objects.get(pk=ant.pk)
        ant.path, ant.arrives_at, ant.action, ant.x, ant.y = [], None, '', pantry.x, pantry.y + 60
        ant.save()
        economy.pick_up_new(ant, 'soil')
        self.assertTrue(collective.carry_home(ant, Unit.objects.get(pk=ant.pk).cargo, now))
        self.assertEqual(ant.destination.target, self.exterior)

    def test_picking_up_a_clod_is_an_example(self):
        thieves, pantry = self.thieves(), self.room('granary')
        soil = ItemType.objects.get(slug='soil')
        near, next_to_it, far = [Item.objects.create(type=soil, instance=self.interior, room=pantry, x=pantry.x + dx, y=pantry.y + 60, rotation=0) for dx in (0, 40, 4000)]
        for ant in (Unit.objects.filter(type__slug='thief_worker').first(), self.ant('worker', self.interior)):
            Unit.objects.filter(pk=ant.pk).update(x=pantry.x, y=pantry.y + 50, room=pantry, instance=self.interior, quest=None, path=[], arrives_at=None, action='')
            world.order(ant.owner, ant.pk, 0, action='grab', item_id=near.pk)
            ant = Unit.objects.get(pk=ant.pk)
            self.assertEqual((ant.quest.kind, collective.able(ant, 'clods')), ('clods', True))
            other = Unit.objects.exclude(pk=ant.pk).filter(type=ant.type, owner=ant.owner).first()
            other.x, other.y, other.room, other.instance, other.quest = ant.x, ant.y, pantry, self.interior, ant.quest   # recruited
            other.path, other.arrives_at, other.action = [], None, ''
            self.assertTrue(collective.work(other, 0))
            self.assertEqual(other.target_item, next_to_it)   # neither the one she goes for, nor the far one
            Unit.objects.filter(pk__in=(ant.pk, other.pk)).update(target_item=None, quest=None, path=[], arrives_at=None, action='')
        digger = Unit.objects.get(pk=ant.pk)
        world.take(digger, near, 'grab', 0)
        digger = Unit.objects.get(pk=ant.pk)
        self.assertTrue(collective.carry_home(digger, digger.cargo, 0))
        self.assertEqual(digger.destination.target, self.exterior)

    def test_what_an_ant_carries_is_seen_with_it(self):
        ant = self.ant('worker', self.exterior)
        baby = Unit.objects.create(type=UnitType.objects.get(slug='small_baby_aphid'), instance=self.exterior, x=10, y=10, carrier=ant)   # picked up far away
        state = self.client.get(f'/api/instances/{self.exterior.sha}/state/').json()
        self.assertIn(baby.sha, {unit['id'] for unit in state['units']})

    def live(self, now, until):
        for _ in range(4000):
            if until():
                return now
            now += 1
            with patch.dict(PARAMS['quests'], stop_chance=0):   # nobody gives up
                world.act(world.due(now).filter(world.BUSY), now)
        self.fail('It never happened.')

    def test_to_each_her_own_cattle(self):
        thieves = self.thieves()
        bug = Unit.objects.filter(type__slug='mealybug').first()
        self.assertGreater(bug.drop_rate, 0)
        Unit.objects.filter(pk=bug.pk).update(drop=1)
        ant = Unit.objects.filter(type__slug='thief_worker').first()
        room = self.thief_room('mealybug_room')
        Unit.objects.filter(pk=ant.pk).update(x=room.x, y=room.y + room.ry - 5, room=room)
        world.order(thieves, ant.pk, 0, action='sip', unit_id=bug.pk)
        now = self.live(0, lambda: Unit.objects.get(pk=ant.pk).honeydew)
        ant.refresh_from_db()
        self.assertEqual((ant.quest.kind, ant.quest.room), ('honeydew', room))
        # Ten drops make a quarter of sugar, once a queen has them.
        Player.objects.filter(pk=thieves.pk).update(sugar=0)
        Unit.objects.filter(pk=ant.pk).update(honeydew=10)
        self.live(now, lambda: Player.objects.get(pk=thieves.pk).sugar)
        self.assertAlmostEqual(Player.objects.get(pk=thieves.pk).sugar, .25)
        # No aphids for them, no mealybugs for the others.
        aphid = Unit.objects.filter(type__slug='aphid').first()
        for player, slug, prey in ((thieves, 'thief_worker', aphid), (self.player, 'worker', bug)):
            unit = Unit.objects.filter(owner=player, type__slug=slug, arrives_at=None).first()
            Unit.objects.filter(pk=unit.pk).update(instance=prey.instance)
            unit.refresh_from_db()
            with self.assertRaises(world.Refused):
                world.find_target(player, unit, now, 'grab', unit_id=prey.pk)
        # They breed on the roots of their room.
        herd = room.units.filter(type__category='aphid').count()
        economy.lay_aphid(Unit.objects.get(pk=bug.pk), now)
        self.assertEqual(room.units.filter(type__category='aphid').count(), herd + 1)

    def thief_people(self):
        return [Unit.objects.filter(**{f'type__slug__{end}': name}).count() for end, name in (('startswith', 'thief_'), ('endswith', 'mealybug'))]

    def assertNobodyInTheEarth(self, floor=None):
        floor = floor or self.interior
        for unit in floor.units.filter(carrier=None).select_related('type', 'instance'):
            spot = unit.position(0)
            self.assertLess(math.dist(spot, ground(floor, unit.slight).snap(spot)[0]), 40 * unit.grain, unit)

    def dig_through(self, name, x, y, share):
        """A room of dark ants over the nest, cleared up to there."""
        site = Room.objects.filter(x=x, y=y, size='small').first()
        if not site:
            site = Room.objects.create(type=RoomType.objects.get(slug=name), size='small', instance=self.interior, owner=self.player, x=x, y=y, rx=230, ry=158, seed=1, done=False)
        site.work, site.mouth = site.rubble * share, [x, y - 158]
        site.save()
        forget()
        building.unearth(site, 0)
        return site

    def test_a_third_of_a_room_destroys_what_it_covers(self):
        people, nursery = self.thief_people(), self.thief_room('nursery')
        hollows = lambda: (set(Room.objects.filter(size='tiny').values_list('pk', flat=True)), set(Tunnel.objects.filter(tiny=True).values_list('pk', flat=True)))
        before, bare = hollows(), set(nursery.units.values_list('pk', flat=True))
        x, y = 3650, 2970   # over three rooms, beside the others
        building.check_earth(self.player, self.interior, x, y, 230, 158)   # nothing warns the player
        site = self.dig_through('granary', x, y, .33)
        self.assertEqual(hollows(), before)   # a sketch, or a beginning, does no harm
        self.dig_through('granary', x, y, .34)
        left = set(Room.objects.filter(size='tiny').exclude(type__slug='crossing').values_list('type__slug', flat=True))
        self.assertEqual(left, {'royal_chamber', 'granary', 'stairs_up'})
        self.assertEqual(self.thief_people(), people)   # nobody dies
        cx, cy, rx, ry = site.cavity
        for unit in Unit.objects.filter(pk__in=bare, carrier=None):
            self.assertLess(math.hypot((unit.x - cx) / rx, (unit.y - cy) / ry), 1)   # in the third that is clear
        self.assertNobodyInTheEarth()
        after = hollows()
        building.unearth(site, 0)
        self.assertEqual(hollows(), after)   # once and for all
        # What is left of their galleries opens on the new room.
        Room.objects.filter(pk=site.pk).update(done=True, work=0)
        forget()
        chamber = self.thief_room('royal_chamber')
        for slight in (True, False):
            way = ground(self.interior, slight).route((site.x, site.y), (chamber.x, chamber.y))
            self.assertEqual(math.dist(way[-1], (chamber.x, chamber.y)) < 1, slight)
        tip = next(room for room in Room.objects.filter(size='tiny', type__slug='crossing') if building.within(site, (room.x, room.y), 10))
        self.assertFalse(building.within(site, (tip.x, tip.y), 5))

    def test_a_gallery_cuts_those_of_thief_ants_as_it_goes(self):
        people, x, y = self.thief_people(), 6200, 4500
        chamber, granary = [Room.objects.create(type=RoomType.objects.get(slug=name), size='tiny', instance=self.interior, owner=Player.objects.get(name='thieves'), x=x, y=y + side * 200, rx=77, ry=53, seed=1)
                            for name, side in (('royal_chamber', -1), ('granary', 1))]
        tunnel = Tunnel.objects.create(room_a=chamber, room_b=granary, line=[(x, y - 200 + i * 20) for i in range(21)], owner=chamber.owner, tiny=True)
        crumb = Item.objects.create(type=ItemType.objects.get(slug='soil'), instance=self.interior, x=x, y=y, rotation=0)
        ends = [building.crossing(self.player, self.interior, x + side * 250, y, False, done=True) for side in (-1, 1)]
        for end in ends:
            end.save()
        line = [(x - 250 + i * 20, y) for i in range(26)]
        site = Tunnel.objects.create(room_a=ends[0], room_b=ends[1], line=line, owner=self.player, done=False)
        for share, cut in ((.3, False), (.55, True)):
            site.work = site.labour * share
            site.save()
            forget()
            building.unearth(site, 0)
            self.assertEqual(not Tunnel.objects.filter(pk=tunnel.pk).exists(), cut)
        self.assertTrue(Room.objects.filter(pk__in=(chamber.pk, granary.pk)).count() == 2 and self.thief_people() == people)
        crumb.refresh_from_db()
        self.assertLess(abs(crumb.y - y), 37)
        self.assertNobodyInTheEarth()
        # They cross the gallery to go from one half to the other.
        way = ground(self.interior, True).route((chamber.x, chamber.y), (granary.x, granary.y))
        self.assertLess(math.dist(way[-1], (granary.x, granary.y)), 1)
        self.assertLess(length(way), 2 * math.dist((chamber.x, chamber.y), (granary.x, granary.y)))

    def test_the_stock_of_a_destroyed_granary_is_lost(self):
        thieves, granary = Player.objects.get(name='thieves'), self.thief_room('granary')
        Player.objects.filter(pk=thieves.pk).update(protein=15)
        self.dig_through('granary', granary.x, granary.y + 100, .4)
        self.assertFalse(Room.objects.filter(pk=granary.pk).exists())
        economy.settle(thieves, 1)
        thieves.refresh_from_db()
        self.assertEqual(thieves.protein, 0)

    def test_thief_ants_do_not_dig_through_each_other(self):
        rivals = Player.objects.create(name='rivals', thief=True, token='rivals-token')
        nursery = self.thief_room('nursery')
        with self.assertRaises(building.Impossible):
            building.sketch_room(rivals, self.interior, 'nursery', nursery.x + 40, nursery.y)

    def test_stairs_of_thief_ants_are_destroyed_on_both_floors(self):
        people, exit = self.thief_people(), Room.objects.get(type__slug='stairs_up', size='tiny')
        site = self.dig_through('granary', exit.x, exit.y + 30, .4)
        self.assertFalse(Portal.objects.filter(tiny=True).exists() or Room.objects.filter(pk=exit.pk).exists())
        self.assertEqual(self.thief_people(), people)
        # From one floor to the next.
        thieves, below = Player.objects.get(name='thieves'), building.floor(-2)
        stairs = Room.objects.create(type=RoomType.objects.get(slug='stairs_down'), size='tiny', instance=self.interior, owner=thieves, x=900, y=900, rx=12.3, ry=12.3, seed=1)
        building.open_stairs(stairs)
        landing = building.twin(stairs)
        ant = Unit.objects.filter(type__slug='thief_worker').first()
        Unit.objects.filter(pk=ant.pk).update(instance=below, room=landing, x=900, y=900, carrier=None, path=[], arrives_at=None)
        self.dig_through('granary', 900, 920, .4)
        self.assertFalse(Room.objects.filter(pk__in=(stairs.pk, landing.pk)).exists())
        ant = Unit.objects.get(pk=ant.pk)
        self.assertEqual(ant.instance, self.interior)

    def test_thief_ants_see_the_building_sites_of_their_hosts(self):
        thieves = self.thieves()
        hosts, now = self.room('nursery'), 0
        sites = lambda player: {plan['id'] for plan in serializers.plans(player, self.interior, now) if plan['foreign']}
        site = Room.objects.create(type=RoomType.objects.get(slug='mill'), size='small', instance=self.interior, owner=self.player, x=5000, y=3500, rx=230, ry=158, seed=1, done=False, work=5000, mouth=[5000, 3342])
        Tunnel.objects.create(room_a=hosts, room_b=site, line=[(hosts.x, hosts.y), (5000, 3500)], owner=self.player)
        forget()
        Exploration.objects.filter(player=thieves).update(rooms=[], tunnels=[])
        Unit.objects.filter(owner=thieves, room=hosts).update(room=None, x=0, y=0)
        self.assertEqual(sites(thieves), set())
        ant = thieves.units.filter(type__slug='thief_worker', instance=self.interior).first()
        Unit.objects.filter(pk=ant.pk).update(room=hosts, x=hosts.x, y=hosts.y, path=[], arrives_at=None)
        self.assertEqual(sites(thieves), {site.pk})   # she has been where it starts
        self.assertFalse(sites(self.player))   # it is its own

    def test_one_egg_out_of_200_is_a_thief_queen(self):
        thieves = self.thieves()
        queen = Unit.objects.filter(type__slug='thief_queen', owner=thieves).first()
        Player.objects.filter(pk=thieves.pk).update(protein=15, sugar=5)
        world.set_laying(thieves, queen.pk, 0, minutes=1)
        with self.assertRaises(world.Refused):
            world.set_laying(thieves, queen.pk, 0, majors=100)

        def lay(at):
            before = set(Unit.objects.values_list('pk', flat=True))
            thieves.refresh_from_db()
            economy.lay(thieves, at)
            thieves.save()
            egg, = Unit.objects.exclude(pk__in=before)
            return egg.caste.slug

        Laying.objects.filter(queen=queen).update(eggs=198)
        self.assertEqual(lay(61), 'thief_worker')
        chamber = queen.room
        Unit.objects.filter(pk=queen.pk).update(room=None, x=chamber.x + 1000)
        self.assertEqual([lay(61 + 61 * i) for i in (1, 2)], ['thief_worker'] * 2)   # elsewhere, they do not count
        self.assertEqual(Laying.objects.get(queen=queen).eggs, 199)
        Unit.objects.filter(pk=queen.pk).update(room=chamber, x=chamber.x)
        self.assertEqual([lay(61 * i) for i in (4, 5)], ['thief_queen', 'thief_worker'])

    def test_the_thief_game(self):
        self.new_world()
        self.enter('thief')
        player = Player.objects.exclude(token='').get()
        garden, floor = Instance.objects.get(kind='exterior'), Instance.objects.get(level=-1)
        x, y = population.clearing(garden, 900, 0)   # room enough to dig
        player.units.update(x=x, y=y)
        queen = player.units.get(type__slug='thief_queen')
        self.assertEqual((player.thief, player.sugar, player.units.count(), queen.cargo.type.slug), (True, 50, 3, 'small_baby_mealybug'))
        self.assertTrue(queen.winged)
        layout = self.client.get('/interior/').context['layout']
        self.assertEqual({room['type'] for room in layout['rooms']},
                         {'royal_chamber', 'nursery', 'hatchery', 'granary', 'mealybug_room', 'stairs_up', 'stairs_down'})
        x, y = queen.x + math.copysign(500, garden.width / 2 - queen.x), queen.y   # never over the edge
        world.sketch(player, 0, garden, 'stairs_down', x=x, y=y)
        world.sketch(player, 0, floor, 'granary', x=x, y=y + 120)
        world.sketch(player, 0, floor, 'tunnel', path=[(x, y), (x, y + 120)])
        room = Room.objects.get(type__slug='granary', owner=player)
        self.assertEqual((room.size, Tunnel.objects.get(owner=player).tiny), ('tiny', True))
        entrance = Room.objects.get(type__slug='stairs_up', owner=player)
        Room.objects.filter(pk=entrance.pk).update(work=entrance.labour - 60)
        workers = list(player.units.filter(type__slug='thief_worker'))
        for ant in workers:
            world.order(player, ant.pk, 0, x=x, y=y, action='dig')
        now = self.live(0, lambda: Room.objects.get(pk=entrance.pk).done)
        # The same ants go on with the gallery, then with the room.
        now = self.live(now, lambda: Room.objects.get(pk=room.pk).work > 60)
        Room.objects.filter(pk=room.pk).update(work=room.labour - 60)
        self.live(now, lambda: Room.objects.get(pk=room.pk).done)
        player.refresh_from_db()
        self.assertEqual(economy.storage(player), (50, 50))

    # ------------------------------------------------------------ wiki

    def test_the_wiki_is_up_to_date(self):
        for file, content in wiki().items():
            self.assertTrue(file.read_text() == content, f'{file.name}: run python manage.py build_wiki')
        for page in (settings.BASE_DIR / 'doc').iterdir():
            self.assertEqual(self.client.get(f'/doc/{page.name}').status_code, 200)

    def test_every_model_is_in_the_diagrams(self):
        self.assertEqual(sorted(name for names in THEMES.values() for name in names), sorted(model.__name__ for model in apps.get_app_config('game').get_models()))

    def test_the_links_of_the_wiki_lead_somewhere(self):
        pages = {page.name: page.read_text() for page in (settings.BASE_DIR / 'doc').glob('*.html')}
        for name, text in pages.items():
            self.assertNotIn('<!--', text)   # what is not for players goes to spec/
            for target, anchor in re.findall(r'href="([\w.]*)(?:#([\w-]+))?"', text):
                if not target.endswith(('.css', '.png')):
                    self.assertIn(target or name, pages)
                    self.assertTrue(not anchor or f'id="{anchor}"' in pages[target or name], f'{name}: {target}#{anchor}')

    def test_the_links_of_the_specifications_lead_somewhere(self):
        spec = settings.BASE_DIR / 'spec'
        anchors = {page.name: {re.sub(r'[^\w -]', '', title.lower()).replace(' ', '-') for title in re.findall(r'^#+ (.+)$', page.read_text(), re.M)}
                   for page in spec.glob('*.md')}
        for name in anchors:
            for target, anchor in re.findall(r'\]\((?!http)([^)#]*)#?([^)]*)\)', (spec / name).read_text()):
                self.assertTrue((spec / (target or name)).exists(), f'{name}: {target}')
                self.assertTrue(not anchor or anchor in anchors[target or name], f'{name}: {target}#{anchor}')

    def test_the_wiki_stands_alone(self):
        doc = settings.BASE_DIR / 'doc'
        for page in (page for page in doc.glob('*.*') if page.suffix not in ('.webp', '.png')):
            text = page.read_text()
            self.assertFalse(re.search(r'^import |^export |\bimport\(|\bfetch\(', text, re.M), page.name)
            for address in re.findall(r"""(?:href|src)=['"]([^'"#$]+)""", text):
                self.assertTrue(address.startswith('data:') or not address.startswith(('/', '..', 'http')) and (doc / address).exists(), f'{page.name}: {address}')
        rooms = {room for page in doc.glob('*.html') for room in re.findall('data-room="([^"]+)"', page.read_text())}
        self.assertLessEqual(rooms, set(RoomType.objects.values_list('slug', flat=True)))

    # ------------------------------------------------------------ simulated players

    def mind(self):
        Player.objects.filter(pk=self.player.pk).update(ai=True)
        return ai.Mind(Player.objects.get(pk=self.player.pk), 0)

    def test_a_simulated_player_founds_its_anthill(self):
        self.new_world()
        kept = [player.pk for player in Player.objects.filter(ai=True)[:2]]
        Unit.objects.filter(Q(type__category='ant') & ~Q(owner__in=kept) | Q(type__category='aphid') & ~Q(carrier__owner__in=kept)).delete()
        Player.objects.exclude(pk__in=kept).delete()
        Unit.objects.filter(type__slug__in=('spider', 'mantis')).delete()
        Antlion.objects.all().delete()
        player, now = Player.objects.filter(ai=True).last(), 0   # the other one has its own herd, far away
        queen = player.units.get(type__slug='queen')
        aphid = queen.cargo
        while not Room.objects.filter(owner=player, type__slug='spider_lair').exists() and now < 7200:
            now += 1
            world.act(world.due(now), now)
            if not now % 5:
                for one in Player.objects.filter(ai=True):
                    fog.explore(one, now)
                ai.play(now)
        self.assertTrue(Room.objects.filter(owner=player, type__slug='spider_lair').exists())
        self.assertIsNone(queen.cargo)
        self.assertIsNotNone(aphid.branch)   # set on a bush
        ai.play(now + 10)
        self.assertEqual(Laying.objects.get(queen=queen).minutes, PARAMS['ai']['minutes_between_eggs'])

    # ------------------------------------------------------------ players

    def new_world(self):
        call_command('new_world', reset=True, verbosity=0, stdout=open('/dev/null', 'w'))
        forget()
        exterior_network.cache_clear()

    def enter(self, species):
        answer = self.client.post('/api/enter/', json.dumps({'species': species}), 'application/json')
        return answer.status_code, answer.json()

    def test_a_new_world_has_ten_queens_far_from_each_other(self):
        self.new_world()
        queens = Unit.objects.filter(type__slug='queen')
        self.assertEqual((queens.count(), Player.objects.filter(ai=True).count()), (PARAMS['players']['least'],) * 2)
        self.assertEqual({queen.cargo.type.slug for queen in queens}, {'small_baby_aphid'})
        self.assertGreater(min(math.dist((a.x, a.y), (b.x, b.y)) for a, b in itertools.combinations(queens, 2)), PARAMS['players']['gap'] * .8)
        lairs, garden = Room.objects.filter(type__slug='spider_lair', owner=None), Instance.objects.get(kind='exterior')
        for queen in queens:
            near = [room.units.filter(type__slug='spider').exists() for room in lairs if math.dist((room.x, room.y), (queen.x, queen.y)) < 5000]
            self.assertGreaterEqual(len(near), 3)
            self.assertFalse(all(near))
            self.assertTrue(any(math.dist((bush.x, bush.y), (queen.x, queen.y)) < PARAMS['players']['bush_within'] for bush in garden.plants.filter(kind='bush')))

    def test_a_token_opens_its_colony(self):
        self.new_world()
        self.client.cookies.clear()
        self.assertRedirects(self.client.get('/exterior/'), '/')
        self.assertEqual(self.client.get('/api/idle/').status_code, 403)
        status, body = self.enter('dark')
        player = Player.objects.get(token=players.digest(body['token']))
        self.assertEqual((status, player.ai, player.units.get(type__slug='queen').winged, len(players.playing())), (200, False, True, 11))
        self.assertFalse(Player.objects.filter(token=body['token']).exists())   # only its digest is kept
        self.assertEqual(self.client.get('/exterior/').status_code, 200)
        self.assertNotContains(self.client.get('/'), body['token'])
        self.client.cookies.clear()
        log_in = lambda token: self.client.post('/api/login/', json.dumps({'token': token}), 'application/json').status_code
        self.assertEqual((log_in('wrong'), self.client.get('/exterior/').status_code), (404, 302))
        self.assertEqual((log_in(body['token']), self.client.get('/exterior/').status_code), (200, 200))

    def test_places_are_limited(self):
        self.new_world()
        rules = PARAMS['players']
        self.assertEqual([self.enter('amazon')[0], self.enter('thief')[0], self.enter('amazon')[0]], [200, 200, 409])   # ten dark ants feed two
        while len(players.playing()) < rules['most']:
            self.assertEqual(self.enter('dark')[0], 200)
        self.assertEqual([self.enter(species)[0] for species in players.QUEEN], [409] * 3)
        self.assertEqual(self.enter('spider')[0], 400)
        # A magic token does not care. It is used once, then opens the same colony.
        out = StringIO()
        call_command('magic_token', sp='amazon', stdout=out)
        token = out.getvalue().strip()
        for _ in range(2):
            self.assertEqual(self.client.post('/api/login/', json.dumps({'token': token}), 'application/json').status_code, 200)
            self.assertEqual(len(players.playing()), rules['most'] + 1)
        self.assertTrue(players.led_by(token).amazon)

    def test_a_player_without_any_royal_loses_everything(self):
        state = lambda: self.client.get(f'/api/instances/{self.interior.sha}/state/')
        self.assertEqual(state().json()['stocks']['winged'], 1 + economy.at_court(self.player).count())
        self.player.units.filter(type__slug='queen').delete()
        players.keep(0)
        self.assertEqual(state().status_code, 200)   # somebody is left at court
        self.player.units.filter(type__slug__in=('princess', 'prince')).delete()
        players.keep(0)
        self.assertEqual(state().status_code, 403)
        for _ in range(2):
            self.assertContains(self.client.get('/'), 'Your colony is lost. Your last royal has fled the royal chamber.')
        player = Player.objects.get(pk=self.player.pk)
        self.assertEqual((player.ai, player.token), (True, ''))   # an AI leads its last ants
        self.assertNotIn(player, players.playing())
        player.units.all().delete()
        Tunnel.objects.filter(owner=player).delete()
        Room.objects.filter(owner=player).delete()
        players.keep(0)
        self.assertFalse(Player.objects.filter(pk=player.pk).exists())

    def test_a_dead_token_tells_what_killed_the_colony(self):
        token, queen = self.client.cookies['token'].value, self.player.units.get(type__slug='queen')
        place = {field: getattr(queen, field) for field in ('type', 'owner', 'instance', 'room', 'x', 'y')}
        economy.starve(Unit.objects.filter(pk=queen.pk), 1, 0)
        self.assertEqual(players.epitaph(token), '')   # her heirs go on without her
        economy.at_court(self.player).delete()
        amazons = Player.objects.get(amazon=True)
        for slug, owner, sick, end in (('spider', None, None, 'a spider.'), ('amazon_worker', amazons, None, 'an amazon worker of another colony.'),
                                       ('worker', self.player, 1e9, 'its sister.')):
            queen = Unit.objects.create(**place, grows_at=sick)
            Unit.objects.filter(pk=queen.pk).update(wounds=queen.life - 1, wounded_at=0)
            killer = Unit.objects.create(type=UnitType.objects.get(slug=slug), owner=owner, instance=queen.instance, room=queen.room, x=queen.x + 60, y=queen.y, action=combat.FIGHT, target_unit=queen)
            with patch('game.combat.look_out'), patch('game.combat.call_for_help'):
                for now in range(1, 15):
                    combat.advance(now)
            self.assertFalse(Unit.objects.filter(pk=queen.pk).exists(), slug)
            self.assertEqual(players.epitaph(token), f'Your last royal has been killed by {end}')
            killer.delete()
        plant = Plant.objects.filter(kind='bush').first()
        queen = Unit.objects.create(**{**place, 'instance': plant.instance, 'room': None, 'x': plant.summit[0], 'y': plant.summit[1]}, grows_at=1)
        wildlife.possess(2)
        self.assertFalse(Unit.objects.filter(pk=queen.pk).exists())
        self.assertIn('killed by the zombie fungus, Cordyceps.', players.epitaph(token))
        queen = Unit.objects.create(**place)
        economy.starve(Unit.objects.filter(pk=queen.pk), 1, 0)
        players.keep(0)
        end = 'Your colony is lost. Your last royal has been killed by famine.'
        self.assertContains(self.client.get('/'), end)
        answer = self.client.post('/api/login/', json.dumps({'token': token}), 'application/json')
        self.assertEqual((answer.status_code, answer.json()['error']), (404, end))

    def test_who_stays_away_loses_the_colony(self):
        thieves = self.thieves()
        Player.objects.filter(pk=self.player.pk).update(token='dark')
        late = PARAMS['players']['days_away'] * 86400
        players.keep(late - 1)
        self.assertEqual(Player.objects.exclude(token='').count(), 2)
        players.keep(late + 1)
        self.assertEqual(Player.objects.exclude(token='').count(), 0)
        self.assertEqual({*Epitaph.objects.values_list('text', flat=True)}, {'Nobody has come to see it for 3 days.'})
        self.assertEqual([Player.objects.get(pk=pk).ai for pk in (self.player.pk, thieves.pk)], [True, False])   # an AI only knows dark ants

    def test_a_new_player_has_to_give_an_order(self):
        self.new_world()
        rules = PARAMS['players']
        known = [*Player.objects.values_list('pk', flat=True)]
        for species in ('dark', 'thief', 'dark'):
            self.enter(species)
        never, slow, quick = Player.objects.exclude(pk__in=known).order_by('pk')
        self.assertEqual(never.trial_until, never.arrived_at + rules['enter_within_seconds'])
        # The cookie is that of the last one. Looking again does not give more time.
        for _ in range(2):
            self.assertEqual(self.client.get('/exterior/').status_code, 200)
        quick.refresh_from_db()
        self.assertAlmostEqual(quick.trial_until - quick.arrived_at, rules['order_within_seconds'], delta=5)
        queen = quick.units.get(type__slug='queen')
        self.assertEqual(self.send(queen, {'x': -1e6, 'y': 'a'}).status_code, 400)
        quick.refresh_from_db()
        self.assertIsNotNone(quick.trial_until)
        self.assertEqual(self.send(queen, {'x': queen.x + 50, 'y': queen.y}).status_code, 200)
        quick.refresh_from_db()
        self.assertIsNone(quick.trial_until)
        Player.objects.filter(pk=slow.pk).update(trial_until=slow.arrived_at + rules['order_within_seconds'])
        babies = Unit.objects.filter(type__slug='small_baby_mealybug', carrier__owner=slow)
        self.assertEqual(babies.count(), 1)
        players.keep(slow.arrived_at + rules['order_within_seconds'] + 1)
        self.assertEqual([Player.objects.filter(pk=player.pk).exists() for player in (never, slow, quick)], [True, False, True])
        self.assertIn('first order', Epitaph.objects.get(token=slow.token).text)
        self.assertFalse(Unit.objects.filter(type__slug__in=('thief_queen', 'thief_worker', 'small_baby_mealybug')).exists())
        players.keep(never.arrived_at + rules['enter_within_seconds'] + 1)
        self.assertEqual([Player.objects.filter(pk=player.pk).exists() for player in (never, quick)], [False, True])
        # Whoever has a magic token is trusted.
        out = StringIO()
        call_command('magic_token', sp='dark', stdout=out)
        players.log_in(out.getvalue().strip(), 0)
        self.assertIsNone(players.led_by(out.getvalue().strip()).trial_until)

    def test_robots_do_not_get_in(self):
        self.new_world()
        before = Player.objects.count()
        self.assertNotIn('turnstile', self.client.get('/').content.decode())
        with self.settings(TURNSTILE_SITE_KEY='site', TURNSTILE_SECRET='secret'), patch('game.humans.urlopen') as verify:
            self.assertIn('data-sitekey="site"', self.client.get('/').content.decode())
            verify.assert_not_called()
            for answer, status in ((b'{"success": false}', 403), (b'{"success": true}', 200)):
                verify.return_value.__enter__.return_value = BytesIO(answer)
                self.assertEqual(self.enter('dark')[0], status)
            verify.side_effect = URLError('down')
            self.assertEqual(self.enter('dark')[0], 503)
        self.assertEqual(Player.objects.count(), before + 1)

    def test_the_colonies_are_listed(self):
        out = StringIO()
        call_command('check_players', stdout=out)
        lines = out.getvalue().splitlines()
        self.assertEqual(len(lines), 1 + Player.objects.count())
        mine = next(line.split() for line in lines if line.startswith(self.player.name))
        self.assertEqual(mine[1:3] + mine[5:7], ['dark', 'player', str(self.player.units.filter(type__category='ant').count()), str(economy.royals(self.player))])

    def test_fallen_ais_are_replaced(self):
        self.new_world()
        fallen = Player.objects.filter(ai=True).first()
        fallen.units.all().delete()
        players.keep(0)
        self.assertEqual((len(players.playing()), Player.objects.filter(pk=fallen.pk).exists()), (PARAMS['players']['least'], False))

    def test_lairs_open_by_themselves(self):
        self.new_world()
        garden, free = Instance.objects.get(kind='exterior'), Room.objects.filter(type__slug='spider_lair')
        free.filter(pk__in=[*free.values_list('pk', flat=True)][5:]).delete()
        population.dig_lairs(garden, 1, 0)
        self.assertGreater(free.count(), 10)   # drawn at random
        for lair in free:
            self.assertTrue(lair.units.exists())

    # ------------------------------------------------------------ how they lead

    def test_a_simulated_player_stops_laying_once_large(self):
        Player.objects.filter(pk=self.player.pk).update(protein=1e4)
        queen = self.ant('queen', self.interior)
        for most, minutes in ((1000, 1), (10, None), (70, None), (1000, 1)):   # it only starts again well below
            with patch.dict(ai.RULES, population=most, slack=50):
                self.mind().lay()
            self.assertEqual(Laying.objects.get(queen=queen).minutes, minutes)

    def test_a_simulated_player_draws_winding_galleries(self):
        known = {*Tunnel.objects.values_list('pk', flat=True)}
        while not (gallery := Tunnel.objects.exclude(pk__in=known).first()):   # the show room is crowded
            self.mind().place('granary_small', self.interior)
        self.assertEqual((gallery.room_b.type.slug, gallery.done, gallery.owner), ('granary', False, self.player))
        a, b = gallery.line[0], gallery.line[-1]
        self.assertGreater(building.distance_to_line(max(gallery.line, key=lambda p: building.distance_to_line(p, [a, b])), [a, b]), 40)

    def test_a_simulated_player_hunts_but_makes_no_war(self):
        mind = self.mind()
        ladybird = Unit.objects.filter(type__slug='ladybird').first()
        for kind in ('ladybird', 'amazon_worker'):
            prey = ladybird if kind == 'ladybird' else Unit.objects.filter(type__slug=kind).first()
            prey.instance, prey.x, prey.y, prey.room = self.interior, self.room('nursery').x, self.room('nursery').y, self.room('nursery')
            prey.save()
        self.player.units.filter(type__slug='worker').update(grows_at=None)   # nor are there sick ants
        nursery = self.room('nursery')
        for ant in mind.ants:   # a crowd around it
            if ant.type.slug in ('worker', 'major'):
                ant.instance, ant.x, ant.y, ant.room, ant.path, ant.arrives_at, ant.hangs = self.interior, nursery.x, nursery.y, nursery, [], None, False
                ant.save()
        for _ in range(3):
            mind.hunt()
        self.assertEqual({ant.target_unit.type.category for ant in mind.ants if ant.action == 'hunt'}, {'insect'})
        self.assertIn(ladybird, {ant.target_unit for ant in mind.ants if ant.action == 'hunt'})

    def test_each_colony_has_its_own_mill_and_fungus(self):
        other = Player.objects.get(name='amazons')
        self.seed_in_the_mill(0, 60)
        mill = self.room('mill')
        Quest.objects.create(kind='mill', instance=self.interior, room=mill, x=mill.x, y=mill.y)
        self.assertEqual((economy.milled_seed(self.player) is None, economy.milled_seed(other)), (False, None))
        garden = self.room('fungus_garden')
        Item.objects.create(type=ItemType.objects.get(slug='mash'), instance=self.interior, x=garden.x, y=garden.y, rotation=0, room=garden)
        self.assertEqual(economy.digest(other, 3600), 0)
        self.assertGreater(economy.digest(self.player, 3600), 0)

