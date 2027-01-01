# Creatures

Wild insects, by where they live. Aphids are in [Economy](economy.md#aphids), amazons in [Factions](factions.md#amazons).

| Creature | Lives | Speed (px/s) | Life | Bite | Proteins |
| --- | --- | --- | --- | --- | --- |
| Ladybird larva | plants | <b data-p="units.ladybird_larva.speed">40</b> | <b data-p="growth.ladybird_larva.life.0">8</b> to <b data-p="growth.ladybird_larva.life.1">50</b> | <b data-p="growth.ladybird_larva.melee.0">0.5</b> to <b data-p="growth.ladybird_larva.melee.1">2</b> | <b data-p="growth.ladybird_larva.protein.0">2</b> to <b data-p="growth.ladybird_larva.protein.1">8</b> |
| Ladybird pupa | plants | – | <b data-p="units.ladybird_pupa.life">40</b> | – | <b data-p="prey.ladybird_pupa.protein">8</b> |
| Ladybird | plants, garden | <b data-p="units.ladybird.speed">60</b>, flying <b data-p="units.ladybird.flight">260</b> | <b data-p="units.ladybird.life">60</b> | <b data-p="units.ladybird.melee">2.5</b> | <b data-p="prey.ladybird.protein">10</b> |
| Caterpillar | bushes, garden | <b data-p="units.caterpillar.speed">25</b> | <b data-p="growth.caterpillar.life.0">5</b> to <b data-p="growth.caterpillar.life.1">60</b> | – | <b data-p="growth.caterpillar.protein.0">1</b> to <b data-p="growth.caterpillar.protein.1">20</b> |
| Chrysalis | bushes | – | <b data-p="units.caterpillar_pupa.life">40</b> | – | <b data-p="prey.caterpillar_pupa.protein">20</b> |
| Butterfly | in the air | <b data-p="units.butterfly.flight">120</b> | out of reach | – | – |
| Praying mantis | bushes | <b data-p="units.mantis.speed">110</b> | <b data-p="units.mantis.life">500</b> | <b data-p="units.mantis.melee">20</b> | <b data-p="prey.mantis.protein">150</b> |
| Firebug, young, baby | garden | <b data-p="units.firebug.speed">40</b> | <b data-p="units.firebug.life">6</b>, <b data-p="units.young_firebug.life">4</b>, <b data-p="units.baby_firebug.life">2</b> | – | <b data-p="prey.firebug.protein">3</b>, <b data-p="prey.young_firebug.protein">2</b>, <b data-p="prey.baby_firebug.protein">1</b> |
| Grasshopper | garden | <b data-p="units.grasshopper.speed">400</b> | <b data-p="units.grasshopper.life">40</b> | – | <b data-p="prey.grasshopper.protein">15</b> |
| Antlion | garden | – | cannot be fought | deadly | – |
| Springtail | in the anthill | <b data-p="units.springtail.speed">50</b> | <b data-p="units.springtail.life">2</b> | – | <b data-p="prey.springtail.protein">1</b> |
| Silverfish | garden, anthills | <b data-p="units.silverfish.speed">220</b> | <b data-p="units.silverfish.life">10</b> | – | <b data-p="prey.silverfish.protein">5</b> |
| Woodlouse, small | empty lairs | <b data-p="units.small_woodlouse.speed">55</b> | <b data-p="units.small_woodlouse.life">20</b> | – | <b data-p="prey.small_woodlouse.protein">4</b> |
| Woodlouse, medium | empty lairs | <b data-p="units.woodlouse.speed">45</b> | <b data-p="units.woodlouse.life">40</b> | – | <b data-p="prey.woodlouse.protein">8</b> |
| Woodlouse, big | big empty lairs | <b data-p="units.big_woodlouse.speed">35</b> | <b data-p="units.big_woodlouse.life">80</b> | – | <b data-p="prey.big_woodlouse.protein">14</b> |
| Spider | lairs | <b data-p="units.spider.speed">135</b> | <b data-p="units.spider.life">200</b> | <b data-p="units.spider.melee">34</b> | <b data-p="prey.spider.protein">40</b> |

Next to a worker, most insects are giants: sizes are in [Art direction](art.md#scale).

## On the plants

### Ladybird

Egg, larva, pupa, adult.

- **Eggs appear on any plant**: see [Population](population.md#creatures). They hatch in <b data-p="stages.ladybird_egg">30</b> min.
- **The larva has to eat <b data-p="growth.ladybird_larva.meals">30</b> adult aphids.** A big baby counts for a half, a small one for a third. Without any aphid, it waits, and starves after <b data-p="population.days_to_stay.ladybird_larva">2</b> days.
- **It grows in proportion to what it ate.** Its life, its bite and its proteins rise in <b data-p="growth.ladybird_larva.steps">4</b> steps: the later, the harder to fight and the more it is worth.
- Once full, it turns into a pupa, still for <b data-p="stages.ladybird_pupa">60</b> min, then into an adult.
- **Larva and adult eat in frenzies**: <b data-p="wild.ladybird.feast">10</b> aphids in a row, whatever their age, each killed with one bite. **They stop for
  <b data-p="wild.ladybird.bite_seconds">1</b> s at each aphid** to devour it. They then rest for <b data-p="wild.ladybird.rest_minutes">60</b> min.
- The adult is never full. Once the plant has no aphid left, it stays <b data-p="wild.ladybird.stay_minutes">5</b> min, then flies to one of the five nearest plants, and so on: it explores
  actively, and wipes out herd after herd. It leaves for good after <b data-p="population.days_to_stay.ladybird">2</b> days.
- They live in any plant, do not attack ants, but strike back. Nobody can reach one in flight.

### Caterpillar

Egg, caterpillar, chrysalis, butterfly.

- **Eggs appear on any plant**: see [Population](population.md#creatures). They hatch in <b data-p="stages.caterpillar_egg">30</b> min.
- **It devours the plant**, slowly but without any pause: one piece of leaf every <b data-p="wild.caterpillar.seconds_per_piece">600</b> s. A bush recovers slowly, a
  rosette does not, and wilts.
- **It grows in proportion to what it ate**: from 90 px long, twice a worker, with <b data-p="growth.caterpillar.life.0">5</b> life and <b data-p="growth.caterpillar.protein.0">1</b> protein, to 440 px, ten times a
  worker, with <b data-p="growth.caterpillar.life.1">60</b> life and <b data-p="growth.caterpillar.protein.1">20</b> proteins.
- When a plant is bare, it walks to the next one.
- **After <b data-p="growth.caterpillar.meals">300</b> pieces, that is 100 leaves, it turns into a chrysalis**, which hangs from the branch, still and defenceless, for
  <b data-p="stages.caterpillar_pupa">60</b> min. Ants may hunt it.
- **A butterfly comes out of it**, and flies away. It wanders over the garden, out of reach of any fight, but pretty, and leaves after <b data-p="stages.butterfly">2880</b> min, that is two days.

### Praying mantis

**The queen of the bushes, and the biggest boss of the garden.**

- A new world holds <b data-p="new_world.insects_in_plants.mantis">3</b> of them, each in its own bush. Others come, and each leaves after two days: see [Population](population.md#creatures).
- She attacks any ant within <b data-p="wild.mantis.sight">550</b> px of her in her plant, faster than a worker. One blow kills a worker, two kill a major. She does not care about aphids
  nor other insects.
- She never leaves her plant: her prey is safe as soon as it is back in the garden.
- She is worth an army: <b data-p="prey.mantis.protein">150</b> proteins.

### Zombie fungus

Inspired by *Ophiocordyceps unilateralis*, formerly *Cordyceps*. For the player: [its page](../doc/fungus.html).

1. **Contagion**: an ant that **climbs onto** a plant in bloom has <b data-p="wild.zombie_fungus.chance" data-as="%">20 %</b> chance of being infected, drawn at each visit. Walking under the plant
   in the garden is harmless. Every caste of every species that goes out is exposed, queens and amazons included. A sick ant is not infected twice.
2. **Infected**: she lives, works and greets as usual for <b data-p="wild.zombie_fungus.incubation_hours">24</b> h, with a greenish swarm around her, which everybody sees.
3. **Climbing**: then she drops her load and her quest, obeys nobody any more, and goes to the top of the closest plant without a husk; her own if she is already in one.
   A fight only delays her.
4. **In bloom**: she dies there. What is left is a `zombie_worker`, whatever her caste: a charred husk, not an ant any more, that belongs to nobody and cannot be attacked, eaten or moved. Spores drift all over
   the view of the plant. It disappears after <b data-p="wild.zombie_fungus.bloom_hours">24</b> h, and the plant is healthy again. There is never more than one husk per plant, unless all of them are taken.

**The answer of the player** is to get rid of the sick: an infected ant can be attacked by her own colony, with a right click. See [Combat](combat.md#who-attacks-whom). There is no cure.

**First cases**: a new world holds <b data-p="new_world.insects_in_plants.zombie_worker">6</b> bushes in bloom, and the show room three plants and a worker about to
climb. Later, a worker falls ill out of nowhere once in a while: see [Population](population.md#creatures).

## In the garden

### Firebug

- **They wander in groups** of <b data-p="wild.firebug.group.0">5</b> to <b data-p="wild.firebug.group.1">8</b>: one strolls, within <b data-p="wild.firebug.near">600</b> px, the others stay within
  <b data-p="wild.firebug.spread">130</b> px of it.
- Each group has a young one, two thirds as long, and a baby, less than half as long. They do not grow up. Others join them little by little.
- The easiest prey of the garden: harmless, frail, and slower than any worker even when they run away.

### Grasshopper

It travels by leaps, and always lands at the end of its path. Harmless, but hard to catch.

### Antlion

A pit of sand, and whoever waits at the bottom. Not a unit but an obstacle: no evolution, no fight.

- **An ant that steps into the pit never gets out**: it slides to the middle, however fast it scrambles up, and is devoured with what it was carrying.
- An antlion leaves its pit for another place about every <b data-p="population.antlion_days">6</b> days. Pits are <b data-p="wild.antlion.radius.0">110</b> to <b data-p="wild.antlion.radius.1">150</b> px in radius, never close to the start, a burrow or a plant.
- **Each time an ant sets off, even on an order of the player, it notices each pit with <b data-p="wild.antlion.avoided" data-as="%">90 %</b> chance**, and walks around it. Otherwise it goes
  straight on, and dies if the pit is on its way.
- Only ants are devoured, amazons included. A queen gets out of it: losing the only one would end the game. Other creatures walk through unharmed.
- No stairs can come out next to a pit.

## Underground

### Springtail

- They **only exist underground**, in the finished rooms and galleries of the anthill, and appear by themselves.
- They come in the rooms, the more the larger the nest: see [Population](population.md#creatures). None ever appears at [thief ants'](factions.md#their-nest).
- They wander through the rooms and galleries of their floor, and never go out. Ants do not attack them on their own.

### Root mealybug

The aphid of the [thief ants](factions.md#thief-ants), and of them alone: nobody else can milk nor carry it. The size of a thief ant.

- **The same life as an [aphid](economy.md#aphids)**, in three stages: `small_baby_mealybug`, `baby_mealybug` ("young"), `mealybug`, after <b data-p="aphids.minutes.small_baby_mealybug">30</b> and
  <b data-p="aphids.minutes.baby_mealybug">30</b> min. An adult lays a baby every <b data-p="aphids.minutes.mealybug">30</b> min, on the closest free spot of the roots of its room.
- It only makes honeydew **on the roots of a finished [mealybug room](anthill.md#rooms)**, which gives <b data-p="thief.photosynthesis_per_room">100</b> units of photosynthesis, shared by all the herd, by the rule of the
  aphids. Put down in that room, it takes the closest spot of a root.

### Silverfish

- **Very fast**, they run all over the garden, by legs of <b data-p="wild.silverfish.leg.0">500</b> to <b data-p="wild.silverfish.leg.1">1500</b> px, and pause between two of them.
- **They look for anthills.** Within <b data-p="wild.silverfish.scent">1500</b> px of an entrance, they go in <b data-p="wild.silverfish.enter_chance" data-as="%">50 %</b> of the time. They then visit its rooms, on every
  floor, and leave with <b data-p="wild.silverfish.leave_chance" data-as="%">10 %</b> chance after each. Never more than <b data-p="wild.silverfish.most">6</b> underground at the same time.
- They jostle the ants they run into, see [Bodies take room](world.md#bodies-take-room).
- They are tolerated there. Harmless and frail, but only caught while they pause.

### Woodlouse

Harmless, in three sizes: about 85, 140 and 200 px long. In a new world, a small group lives in each empty spider lair; big ones only live in the big lairs. They are tolerated in an anthill, and do not prevent a queen from
founding.

### Spider

A boss, confined to its lair as long as nobody goes in. It kills a worker with one bite, but not a major, and a queen with three. It strikes <b data-p="units.spider.blows_per_second">2</b> times per second, and outruns any ant:
whoever enters its chamber is attacked wherever it stands, and a queen never gets out. It bites on the run, and chases its prey into the gallery, its legs folded along its body, but never goes out in the open.
