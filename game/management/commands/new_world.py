"""Fill the database with a new world: a vast wild garden, drawn at random, where the first AIs land. See spec/world.md."""
import math
import random

from django.db import transaction

from game import players, population
from game.memory import memory
from game.models import Clock, Instance
from game.params import PARAMS

from . import seed_showroom


class Command(seed_showroom.Command):
    help = __doc__
    size, nest, amazon_nest = (57000, 33000), (0, 0), (0, 0)   # twenty times the show room
    anthill = tunnels = amazon_rooms = thief_rooms = lairs = ()
    depths = {}
    foragers = aphids = sick = 0

    @transaction.atomic
    def handle(self, *args, reset, if_empty, **options):
        if if_empty and Instance.objects.exists():
            return
        random.seed()
        count = PARAMS['new_world']
        holds = lambda name: population.target(name, *self.size)
        taken = self.plants = []
        for _ in range(count['plants']):
            radius = random.randint(580, 700)
            self.plants.append((*self.free_spot(taken, radius + 800), radius))
        taken, self.rosettes, self.rocks, self.antlions = [*self.plants], [], [], []
        grown = 3 * PARAMS['population']['rosette_stage_days'] * population.DAY
        for _ in range(holds('rosettes')):
            radius = random.randint(420, 520)
            self.rosettes.append((*self.free_spot(taken, radius + 600), radius, random.choice(('daisy', 'dandelion')), random.uniform(-grown, grown)))   # half of them flower
            taken.append(self.rosettes[-1][:3])
        for things, number, sizes, gap in ((self.rocks, count['rocks'], (60, 120), 150), (self.antlions, holds('antlions'), PARAMS['wild']['antlion']['radius'], 300)):
            for _ in range(number):
                radius = random.randint(*sizes)
                things.append((*self.free_spot(taken, radius + gap), radius))
                taken.append(things[-1])
        self.insects = {'grasshopper': holds('grasshopper'), 'silverfish': holds('silverfish'), 'caterpillar': count['caterpillars']}
        self.firebugs = holds('firebug_groups')
        climbers = [slug for slug, number in count['insects_in_plants'].items() for _ in range(number)]
        self.climbers = dict(zip(random.sample(range(count['plants']), len(climbers)), climbers))
        super().handle(*args, reset=reset, if_empty=if_empty, **options)
        population.dig_lairs(self.exterior, 1, 0)
        Clock.objects.update(open=True)
        players.keep(0)
        memory.flush()

    def free_spot(self, taken, gap):
        """Random place, at least that far from the edge of everything else."""
        while True:
            x, y = random.randint(1000, self.size[0] - 1000), random.randint(1000, self.size[1] - 1300)
            if all(math.dist((x, y), (ox, oy)) > radius + gap for ox, oy, radius in taken):
                return x, y

    def populate(self, rooms):
        pass

    def around_rock(self, i):
        return ()

    def sow(self, seeds):
        return random.sample(seeds, population.target('seeds', *self.size))
