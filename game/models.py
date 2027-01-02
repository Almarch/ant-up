"""Persistent world. Times are epoch seconds; positions are world pixels."""
import math
import secrets
from functools import cached_property

from django.conf import settings
from django.db import models
from django.db.models.query_utils import DeferredAttribute

from .memory import Link, LinkField, Remembered, SingleLinkField, memory
from .params import PARAMS


DEEPEST = -3   # floor of the anthill
QUEENS = ('queen', 'amazon_queen', 'thief_queen')
TINY = 1 / 3   # scale of thief ants and of their nest
DARK_WINGED, AMAZON_WINGED = ('princess', 'prince'), ('amazon_princess', 'amazon_prince')
WINGED = DARK_WINGED + AMAZON_WINGED   # the winged castes


def new_sha():
    """Public id, for the addresses and the API."""
    return secrets.token_hex(6)


class Kind(Link):
    """Types never change while the server runs: they are read once."""

    def __init__(self, field):
        super().__init__(field)
        self.known = {None: None}

    def __get__(self, instance, cls=None):
        if instance is None:
            return self
        pk = getattr(instance, self.attname)
        if pk not in self.known:
            self.known[pk] = self.field.related_model.objects.get(pk=pk)
        return self.known[pk]


class KindField(models.ForeignKey):
    forward_related_accessor_class = Kind
    descriptor_class = DeferredAttribute

    def deconstruct(self):
        name, _, args, kwargs = super().deconstruct()
        return name, 'django.db.models.ForeignKey', args, kwargs


class Clock(models.Model):
    """Time of the game, a single row. It stands still while the server is stopped."""

    time = models.FloatField()
    seen_at = models.FloatField()   # real time of the last visit
    renewed_at = models.FloatField(default=0)   # last round of the population
    ruined_at = models.FloatField(default=0)    # and of the ruins
    open = models.BooleanField(default=False)   # whether colonies come and go, see players.py: not in the show room


class Player(models.Model):
    """A faction. Every ant, brood, room and gallery belongs to one; brood changes sides, see `Unit.owner`."""

    name = models.CharField(max_length=40, unique=True)
    ai = models.BooleanField(default=False)      # led by a simulated player, see ai.py: from the start, or once its player has lost it
    token = models.CharField(max_length=64, blank=True, default='', db_index=True)   # digest of what its player logs in with. Empty: nobody does
    arrived_at = models.FloatField(default=0)
    seen_at = models.FloatField(default=0)       # last time its player looked at it
    trial_until = models.FloatField(null=True)   # the colony goes away then, unless its player gives a first order
    amazon = models.BooleanField(default=False)  # a colony of amazons
    thief = models.BooleanField(default=False)   # a colony of thief ants: tiny hollows that nobody else sees, and a tiny economy
    sugar = models.FloatField(default=0)
    protein = models.FloatField(default=0)
    hunger = models.FloatField(default=0)        # part of the next sugar already due, from 0 to 1
    settled_at = models.FloatField(null=True)    # last time its economy was brought up to date
    no_fog = models.BooleanField(default=False)  # development tool, see `sees_all`
    tested_at = models.PositiveIntegerField(default=0)   # population at which an egg was last tested, see `economy.lacks_winged`. 0 once it has changed

    def __str__(self):
        return self.name

    @property
    def parasite(self):
        return self.thief or self.amazon

    @property
    def sees_all(self):
        return settings.DEV_TOOLS and self.no_fog

    @property
    def portion(self):
        """What its ants eat, cost and harvest, compared with dark ants."""
        return PARAMS['thief']['economy'] if self.thief else 1

    @property
    def grain(self):
        """Size of what it digs, compared with dark ants."""
        return TINY if self.thief else 1


class Magic(models.Model):
    """A token that starts a game whatever the number of players, until somebody uses it."""

    token = models.CharField(max_length=64, unique=True)   # its digest
    species = models.CharField(max_length=10)


class Exploration(models.Model):
    """What a player has seen: the garden, one bit per cell, row after row, and the rooms and galleries underground, by their ids."""

    player = models.OneToOneField(Player, models.CASCADE)
    cells = models.BinaryField(default=b'')
    version = models.PositiveIntegerField(default=0)   # changes with the cells
    rooms = models.JSONField(default=list)
    tunnels = models.JSONField(default=list)


class Instance(models.Model):
    """One playable map, shown in its own browser tab."""

    class Kind(models.TextChoices):
        EXTERIOR = 'exterior'
        INTERIOR = 'interior'
        PLANT = 'plant'

    sha = models.CharField(max_length=12, unique=True, default=new_sha)
    kind = models.CharField(max_length=10, choices=Kind)
    name = models.CharField(max_length=40)
    level = models.SmallIntegerField(default=0)   # 1 for plants, 0 for the garden, and down to DEEPEST
    width = models.IntegerField()
    height = models.IntegerField()

    def __str__(self):
        return self.name


class Portal(models.Model):
    """One-way opening. Exterior and interior ends share the same x, y."""

    instance = LinkField(Instance, models.CASCADE, related_name='portals')
    x = models.FloatField()
    y = models.FloatField()
    radius = models.FloatField()
    label = models.CharField(max_length=60)
    target = LinkField(Instance, models.CASCADE, related_name='+')
    target_x = models.FloatField()
    target_y = models.FloatField()
    tiny = models.BooleanField(default=False)   # of a nest of thief ants: nobody else sees it nor fits in

    def __str__(self):
        return self.label


# ---------------------------------------------------------------- exterior

class Rock(models.Model):
    instance = models.ForeignKey(Instance, models.CASCADE, related_name='rocks')
    x = models.FloatField()
    y = models.FloatField()
    radius = models.FloatField()
    seed = models.IntegerField()


class Antlion(models.Model):
    """A pit of sand, and whoever waits at the bottom: the ants that walk into it are devoured."""

    instance = models.ForeignKey(Instance, models.CASCADE, related_name='antlions')
    x = models.FloatField()
    y = models.FloatField()
    radius = models.FloatField()
    seed = models.IntegerField()


class ItemType(models.Model):
    """Seeds, pieces of leaf, and the bits carried around by neutral tasks."""

    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=40)

    def __str__(self):
        return self.name

    @property
    def loot(self):
        return PARAMS['thief']['loot'].get(self.slug)

    @property
    def body(self):
        """Half length and half width of a seed or a clod, None for the rest."""
        return PARAMS['building']['clod_body'] if self.slug == 'soil' else PARAMS['mill'].get(self.slug, {}).get('body')


class Item(Remembered):
    type = KindField(ItemType, models.PROTECT)
    instance = LinkField(Instance, models.CASCADE, related_name='items')
    x = models.FloatField()
    y = models.FloatField()
    rotation = models.FloatField()
    room = LinkField('Room', models.SET_NULL, null=True, related_name='+')
    carrier = SingleLinkField('Unit', models.SET_NULL, null=True, related_name='+')
    work = models.FloatField(default=0)   # seconds of milling or digestion already done
    proteins = models.FloatField(default=0)   # left on a dead insect
    whole = models.PositiveSmallIntegerField(default=0)      # proteins it had at first
    fades_at = models.FloatField(null=True)                  # when a dead insect disappears
    size = models.FloatField(default=1)                      # of a dead insect that had not finished growing


class Plant(models.Model):
    """A plant standing in the exterior, whose inside is its own instance.

    A rosette has a single branch, its bare stem, and all its leaves lie at the foot: they feed the whole plant.
    """

    class Kind(models.TextChoices):
        BUSH = 'bush'
        DAISY = 'daisy'
        DANDELION = 'dandelion'

    kind = models.CharField(max_length=10, choices=Kind, default=Kind.BUSH)

    instance = models.OneToOneField(Instance, models.CASCADE, related_name='plant')
    exterior = models.ForeignKey(Instance, models.CASCADE, related_name='plants')
    x = models.FloatField()
    y = models.FloatField()
    radius = models.FloatField()
    seed = models.IntegerField()
    stem_x = models.FloatField()
    stem_top = models.FloatField()
    stem_foot = models.FloatField()
    flowers_at = models.FloatField(default=0)   # a rosette cannot be climbed before

    def stage_at(self, now):
        """Of a rosette: 0 for seed leaves, 1 small, 2 large, 3 once it flowers."""
        return 3 - min(3, math.ceil(max(0, self.flowers_at - now) / PARAMS['population']['rosette_stage_days'] / 86400))

    @property
    def summit(self):
        """Where the zombie fungus blooms."""
        return self.stem_x, self.stem_top + 160   # under the last branches


class Branch(models.Model):
    """Quadratic curve growing from the stem, or from another branch."""

    plant = models.ForeignKey(Plant, models.CASCADE, related_name='branches')
    x0 = models.FloatField()
    y0 = models.FloatField()
    cx = models.FloatField()
    cy = models.FloatField()
    x1 = models.FloatField()
    y1 = models.FloatField()


class Leaf(models.Model):
    branch = models.ForeignKey(Branch, models.CASCADE, related_name='leaves')
    x = models.FloatField()
    y = models.FloatField()
    angle = models.FloatField()
    length = models.FloatField()
    tone = models.FloatField()     # from 0, deep shade, to 4, full light
    fold = models.FloatField()
    pieces = models.PositiveSmallIntegerField(default=PARAMS['plants']['pieces_per_leaf'])
    whole = models.PositiveSmallIntegerField(default=PARAMS['plants']['pieces_per_leaf'])   # pieces it had at first

    @property
    def lies(self):
        """Whether it is a large leaf of a rosette, on which ants walk."""
        return self.whole > PARAMS['plants']['pieces_per_leaf']

    @property
    def end(self):
        """Where it is gnawed: the tip of what is left of a large leaf."""
        left = self.length * (.2 + .75 * self.pieces / self.whole) if self.lies else 0
        return self.x + math.cos(self.angle) * left, self.y + math.sin(self.angle) * left


# ---------------------------------------------------------------- interior

class RoomType(models.Model):
    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=40)
    # Side-view rooms are walked along their walls, not across their floor.
    side_view = models.BooleanField(default=False)
    # Stairs and crossings: no wider than the galleries that they end or link.
    passage = models.BooleanField(default=False)

    @property
    def stairs(self):
        return self.slug.startswith('stairs')

    def radii(self, size):
        half = GALLERY * TINY if size == 'tiny' else GALLERY
        return (half, half) if self.passage else PARAMS['building']['sizes'][size]

    def __str__(self):
        return self.name


GALLERY = 37   # half width of a gallery


def cut(path, distance):
    """The beginning of a path."""
    for i, (a, b) in enumerate(zip(path, path[1:])):
        step = math.dist(a, b)
        if distance < step:
            k = distance / step
            return [*path[:i + 1], (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)]
        distance -= step
    return path


class Site(models.Model):
    """A hollow of the ground. While not `done`, it is a sketch dug by `work` seconds of one ant.

    `filling` it in is digging it backwards: `work` goes down to nothing.
    """

    owner = LinkField('Player', models.CASCADE, null=True, related_name='+')
    work = models.FloatField(default=0)
    done = models.BooleanField(default=True)
    filling = models.BooleanField(default=False)   # being filled in with earth
    visited_at = models.FloatField(null=True)      # last time an ant was there, within an hour. None for what does not age

    class Meta:
        abstract = True


class Room(Site):
    class Size(models.TextChoices):
        TINY = 'tiny'   # of thief ants
        SMALL = 'small'
        MEDIUM = 'medium'
        BIG = 'big'

    type = KindField(RoomType, models.PROTECT)
    instance = LinkField(Instance, models.CASCADE, related_name='rooms')
    size = models.CharField(max_length=6, choices=Size, default=Size.MEDIUM)   # without effect on stairs and crossings, unless they are tiny
    x = models.FloatField()
    y = models.FloatField()
    rx = models.FloatField()
    ry = models.FloatField()
    seed = models.IntegerField()
    becomes = KindField(RoomType, models.PROTECT, null=True, related_name='+')   # use it is being cleared for
    mouth = models.JSONField(null=True)   # where the first gallery came in, from which it is cleared

    def __str__(self):
        return self.type.name

    @property
    def tiny(self):
        return self.size == self.Size.TINY

    @property
    def half(self):
        """Half width of its galleries."""
        return GALLERY * TINY if self.tiny else GALLERY

    @property
    def entrance(self):
        """Whether it is a way into the ground, still to dig from the garden."""
        return self.type.slug == 'stairs_up' and not self.done and bool(self.mouth)

    @property
    def labour(self):
        rules = PARAMS['building']
        if self.type.passage:   # an entrance
            return 3600 * rules['hours_per_100_px_of_gallery']
        return 3600 * rules['hours_to_fit_out'] + (0 if self.done else self.rubble)

    @property
    def rubble(self):
        """Seconds it takes to clear the fallen earth that fills a new room."""
        return 3600 * PARAMS['building']['hours_per_room'][self.size]

    @property
    def progress(self):
        if self.filling:
            return 0 if self.done else 1 - self.work / self.rubble
        return self.work / self.labour

    @property
    def hollow(self):
        """Whether all the rubble is out: what is left is to fit it out."""
        return self.done or not self.type.passage and self.work >= self.rubble

    @property
    def cavity(self):
        """(x, y, rx, ry) of what is clear. It swells from the mouth."""
        if self.hollow:
            return self.x, self.y, self.rx, self.ry
        least = min(1, self.half / min(self.rx, self.ry))
        share = least + (1 - least) * self.work / self.rubble
        x, y = self.mouth or (self.x, self.y)
        return x + (self.x - x) * share, y + (self.y - y) * share, self.rx * share, self.ry * share

    @property
    def side_view(self):
        return self.type.side_view and self.done


class Tunnel(Site):
    """Gallery between two rooms, along a line. Ants dig it from both ends: `work` from the first, `far_work` from the other."""

    room_a = LinkField(Room, models.CASCADE, related_name='+')
    room_b = LinkField(Room, models.CASCADE, related_name='+')
    line = models.JSONField()
    far_work = models.FloatField(default=0)
    tiny = models.BooleanField(default=False)   # dug by thief ants: nobody else sees it nor fits in

    @property
    def half(self):
        return GALLERY * TINY if self.tiny else GALLERY

    @property
    def instance(self):
        return self.room_a.instance

    @property
    def labour(self):
        length = sum(math.dist(a, b) for a, b in zip(self.course, self.course[1:]))
        return 36 * length * PARAMS['building']['hours_per_100_px_of_gallery']

    @property
    def course(self):
        """Its line from wall to wall, without what lies in its rooms."""
        ends = self.room_a, self.room_b
        return [tuple(p) for p in self.line if not any(
            math.hypot((p[0] - room.x) / room.rx, (p[1] - room.y) / room.ry) < 1 for room in ends)] or self.line

    @property
    def progress(self):
        return (self.work + self.far_work) / self.labour

    @property
    def ways(self):
        """What is already dug from each end, up to the heap."""
        course, seconds = self.course, self.labour
        length = sum(math.dist(a, b) for a, b in zip(course, course[1:]))
        return [cut(way, work / seconds * length) for way, work in ((course, self.work), (course[::-1], self.far_work))]


# ---------------------------------------------------------------- units

class UnitType(models.Model):
    class Category(models.TextChoices):
        ANT = 'ant'
        BROOD = 'brood'
        APHID = 'aphid'
        SPIDER = 'spider'
        INSECT = 'insect'
        FUNGUS = 'fungus'

    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=40)
    category = models.CharField(max_length=10, choices=Category)
    wanders = models.BooleanField(default=False)
    can_carry = models.BooleanField(default=False)
    carriable = models.BooleanField(default=False)

    def __str__(self):
        return self.name

    @cached_property
    def amazon(self):
        return self.slug.startswith('amazon_')

    @cached_property
    def thief(self):
        return self.slug.startswith('thief_')

    @cached_property
    def mealybug(self):
        return self.slug.endswith('mealybug')

    @cached_property
    def slight(self):
        """Whether it fits in the nests of thief ants."""
        return self.thief or self.slug == 'springtail' or self.mealybug

    @property
    def race(self):
        """How the names of the units of its species begin."""
        return 'amazon_' if self.amazon else 'thief_' if self.thief else ''

    @property
    def loot(self):
        """What it is worth to thief ants, and how it slows them down. None for what they do not eat."""
        return PARAMS['thief']['loot'].get(self.slug.removeprefix('amazon_'))

    @property
    def speed(self):
        return PARAMS['units'][self.slug]['speed']

    @property
    def reach(self):
        """Distance from the centre of an ant to its mandibles."""
        return PARAMS['units'][self.slug]['reach']

    @property
    def body(self):
        """Half length and half width."""
        return PARAMS['units'][self.slug]['body']

    @property
    def life(self):
        return PARAMS['units'][self.slug]['life']

    @property
    def melee(self):
        """Damage of a bite, 0 for the harmless."""
        return PARAMS['units'][self.slug].get('melee', 0)

    @property
    def blows(self):
        """How many per second."""
        return PARAMS['units'][self.slug].get('blows_per_second', 1)

    @property
    def acid(self):
        return PARAMS['units'][self.slug].get('acid', 0)


class Quest(models.Model):
    """Work shared by the ants that follow an example, or neutral work."""

    class Kind(models.TextChoices):
        HONEYDEW = 'honeydew'
        SEEDS = 'seeds'
        LEAVES = 'leaves'
        CHAIN = 'chain'
        BREAD = 'bread'
        FUNGUS = 'fungus'
        SOIL = 'soil'
        CLODS = 'clods'   # earth left about, to take outside
        HUSKS = 'husks'
        TEND = 'tend'
        MILL = 'mill'
        CARCASS = 'carcass'
        DIG = 'dig'
        LOOT = 'loot'   # what lies in a room of others: brood, and crumbs for thief ants

    kind = models.CharField(max_length=10, choices=Kind)
    # Where the player gave the example; neutral work has no site.
    instance = LinkField(Instance, models.CASCADE, null=True, related_name='+')
    branch = models.ForeignKey(Branch, models.CASCADE, null=True, related_name='+')
    room = LinkField(Room, models.SET_NULL, null=True, related_name='+')               # to dig, to clear or to plunder; that of the mealybugs to milk, or the mill
    tunnel = LinkField(Tunnel, models.SET_NULL, null=True, related_name='+')           # to dig
    far = models.BooleanField(default=False)   # the gallery is dug from its second end
    x = models.FloatField(null=True)
    y = models.FloatField(null=True)

    @property
    def neutral(self):
        return self.instance_id is None


class Unit(Remembered):
    """A unit is either carried, idle at (x, y), or following `path` since `departed_at`.

    An idle unit with an `action` is in the middle of a trophallaxis with `target_unit`,
    until `idle_until`. While it fights, `target_unit` is its enemy and `idle_until` its next blow.
    """

    class Action(models.TextChoices):
        GRAB = 'grab'
        DROP = 'drop'
        SIP = 'sip'
        CUT = 'cut'         # a piece of leaf
        HUNT = 'hunt'       # fight ordered by the player
        FIGHT = 'fight'     # fight it was drawn into
        CARVE = 'carve'     # take a protein from a dead insect
        DIG = 'dig'
        MASH = 'mash'       # a piece of leaf, for the fungus
        GATHER = 'gather'   # what its neutral work is about
        LOOT = 'loot'       # a crumb, from the granary of others
        EAT = 'eat'         # a caterpillar, a piece of leaf
        FEED = 'feed'       # trophallaxis it walked to
        MEET = 'meet'       # trophallaxis on the way

    WAY = ('type', 'x', 'y', 'path', 'path_speed', 'departed_at', 'arrives_at')   # all it takes to tell where it is

    sha = models.CharField(max_length=12, unique=True, default=new_sha)
    type = KindField(UnitType, models.PROTECT)
    instance = LinkField(Instance, models.CASCADE, related_name='units')
    owner = LinkField(Player, models.CASCADE, null=True, related_name='units')   # its faction. That of a brood is the last to have carried or fed it
    x = models.FloatField()
    y = models.FloatField()
    heading = models.FloatField(default=0)

    path = models.JSONField(default=list)
    path_speed = models.FloatField(default=0)
    spurred = models.BooleanField(default=False)   # whether that speed is the one of a selected ant
    departed_at = models.FloatField(default=0)
    arrives_at = models.FloatField(null=True, db_index=True)
    destination = LinkField(Portal, models.SET_NULL, null=True, related_name='+')
    idle_until = models.FloatField(default=0)

    # What the unit does on arrival, and to what.
    action = models.CharField(max_length=6, choices=Action, blank=True, default='')
    target_unit = LinkField('self', models.SET_NULL, null=True, related_name='+')
    target_item = LinkField(Item, models.SET_NULL, null=True, related_name='+')
    target_leaf = LinkField(Leaf, models.SET_NULL, null=True, related_name='+')

    carrier = SingleLinkField('self', models.SET_NULL, null=True, related_name='+')
    room = LinkField(Room, models.SET_NULL, null=True, related_name='units')   # null on the road

    # The unit had `wounds` at `wounded_at`, and heals since.
    wounds = models.FloatField(default=0)
    wounded_at = models.FloatField(default=0)

    # Ants
    honeydew = models.PositiveSmallIntegerField(default=0)   # drops held in the abdomen
    held_until = models.FloatField(default=0)                # selected by the player until then
    shortcut = models.PositiveSmallIntegerField(null=True)   # digit that selects it
    quest = LinkField(Quest, models.SET_NULL, null=True, related_name='units')
    stage = models.PositiveSmallIntegerField(default=0)      # visits already made in a chain, or aphids eaten since the last rest of a ladybird
    strays = models.BooleanField(default=False)              # about to give up on the way back
    pending = models.JSONField(null=True)                    # order interrupted by a meeting
    met = models.JSONField(default=dict)                     # unit id -> time of the last meeting
    sociable_at = models.FloatField(default=0)               # no meeting before then

    winged = models.BooleanField(default=False)              # the winged castes, and a queen until she lays her first egg
    hangs = models.BooleanField(default=False)               # from a stalactite: a honeypot, or a worker about to be one

    # Aphids: the drop was `drop` grown at `drop_at`, and grows by `drop_rate` per second.
    branch = LinkField(Branch, models.SET_NULL, null=True, related_name='aphids')
    drop = models.FloatField(default=0)
    drop_at = models.FloatField(default=0)
    drop_rate = models.FloatField(default=0)
    grows_at = models.FloatField(null=True, db_index=True)   # next stage, or next birth for an adult. Also the next stage of wild insects, and when the zombie fungus takes over an ant
    leaves_at = models.FloatField(null=True)   # when a ladybird or a mantis goes away, or a larva without any aphid starves

    # Wild insects
    food = models.FloatField(default=0)          # eaten so far, by those that grow with it
    flies = models.BooleanField(default=False)   # out of reach

    # Brood: `growth` seconds into its stage, which stops at `fed_until` without another meal.
    caste = KindField(UnitType, models.PROTECT, null=True, related_name='+')
    growth = models.FloatField(default=0)
    fed_until = models.FloatField(default=0)

    def __str__(self):
        return f'{self.type} #{self.pk}'

    @property
    def speed(self):
        """Whoever has wings is as fast as a worker of its size. Loot slows a thief ant down."""
        loot = self.type.thief and (cargo := self.cargo) and cargo.type.loot
        return PARAMS['units']['thief_worker' if self.type.thief else 'worker']['speed'] if self.winged else self.type.speed * (loot['speed'] if loot else 1)

    @property
    def grain(self):
        """Its scale, compared with dark ants."""
        return TINY if self.type.thief else 1

    @property
    def slight(self):
        return self.type.slight

    @property
    def sick(self):
        """Whether the zombie fungus grows in this ant."""
        return self.type.category == 'ant' and self.grows_at is not None

    @property
    def grown(self):
        """How much it has eaten of what it takes to change shape, from 0 to 1."""
        return min(1, self.food / PARAMS['growth'][self.type.slug]['meals'])

    def trait(self, name, usual):
        """A number that follows its growth, if it is among those that grow: evenly, or by steps."""
        growth = PARAMS['growth'].get(self.type.slug, {})
        if name not in growth:
            return usual
        (low, high), k = growth[name], self.grown
        if 'steps' in growth and name != 'size':
            k = min(1, int(k * growth['steps']) / (growth['steps'] - 1))
        return low + (high - low) * k

    @property
    def size(self):
        return self.trait('size', 1)

    @property
    def life(self):
        return self.trait('life', self.type.life)

    @property
    def melee(self):
        return self.trait('melee', self.type.melee)

    @property
    def protein(self):
        return round(self.trait('protein', PARAMS['prey'][self.type.slug]['protein']))

    @property
    def reach(self):
        return self.type.reach * self.size

    @property
    def cargo(self):
        return memory.first(Unit, 'carrier', self.pk) or memory.first(Item, 'carrier', self.pk)

    def ripeness(self, now):
        """Growth of the honeydew drop, from 0 to 1."""
        ripe = self.drop + (now - self.drop_at) * self.drop_rate
        return 1 if ripe > .9999 else ripe

    def wounds_at(self, now):
        return max(0, self.wounds - (now - self.wounded_at) / 60 * PARAMS['combat']['healing_per_minute'])

    def position(self, now):
        if self.arrives_at is None:
            return self.x, self.y
        left = max(0, now - self.departed_at) * self.path_speed
        for (ax, ay), (bx, by) in zip(self.path, self.path[1:]):
            length = math.dist((ax, ay), (bx, by))
            if left < length:
                k = left / length
                return ax + (bx - ax) * k, ay + (by - ay) * k
            left -= length
        return tuple(self.path[-1])

    def follow(self, path, speed, now, destination=None, action='', target_unit=None, target_item=None,
               target_leaf=None, stays=False):
        """Walk along the path; `stays` when it remains in the same room."""
        length = sum(math.dist(a, b) for a, b in zip(path, path[1:]))
        self.x, self.y = path[0]
        self.path = [[round(x, 1), round(y, 1)] for x, y in path]
        self.spurred = self.held_until > now
        self.path_speed = speed * (PARAMS['selection']['speed_factor'] if self.spurred else 1)
        self.departed_at = now
        self.arrives_at = now + length / self.path_speed
        self.destination = destination
        self.action, self.target_unit = action, target_unit
        self.target_item, self.target_leaf = target_item, target_leaf
        self.hangs = False
        if not stays:
            self.room = None
        self.save()

    def change_pace(self, now):
        """It was just selected, or let go: it goes on from where it is, faster or slower."""
        factor = PARAMS['selection']['speed_factor'] ** (-1 if self.spurred else 1)
        start = max(now, self.departed_at) - max(0, now - self.departed_at) / factor
        self.arrives_at = start + (self.arrives_at - self.departed_at) / factor
        self.departed_at, self.path_speed, self.spurred = start, self.path_speed * factor, not self.spurred
        self.save(update_fields=('arrives_at', 'departed_at', 'path_speed', 'spurred'))

    def stop(self, idle_until):
        (ax, ay), (self.x, self.y) = self.path[-2:]
        if (ax, ay) != (self.x, self.y):
            self.heading = math.atan2(self.y - ay, self.x - ax)
        self.path = []
        self.arrives_at = None
        self.destination = None
        self.action, self.target_unit, self.target_item, self.target_leaf = '', None, None, None
        self.idle_until = idle_until


class Laying(models.Model):
    """How often a queen lays, and how many of her eggs are majors."""

    queen = SingleLinkField(Unit, models.CASCADE)
    minutes = models.FloatField(null=True)   # between two eggs, or None when she does not lay
    next_at = models.FloatField(default=0)
    majors = models.PositiveSmallIntegerField(default=0)   # percentage of the eggs
    eggs = models.PositiveIntegerField(default=0)   # of a thief queen: how many she has laid in a royal chamber


memory.remember(Unit, 'sha', 'type', 'instance', 'owner', 'room', 'carrier', 'target_unit', 'target_item', 'quest')
memory.remember(Item, 'type', 'instance', 'room', 'carrier')
