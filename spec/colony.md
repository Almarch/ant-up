# Colony

Ants belong to a [faction](factions.md). The castes below are those of the dark ant; amazons are in [Factions](factions.md#amazons).

## Species

| Species | Inspired by | In the game |
| --- | --- | --- |
| Dark ant | *Lasius niger* at first, with the majors of *Messor barbarus* and *Pheidole pallidula*, the ant bread of *Messor barbarus*, the aggressiveness of *Pheidole pallidula*, the fungus of *Atta cephalotes*, the honeypots of *Camponotus inflatus*, and the artillery of *Formica rufa* | the basic species: `worker`, `major`, `queen`… |
| Amazon ant | *Polyergus rufescens*, and nothing else | `amazon_worker`, `amazon_queen`…, see [Factions](factions.md#amazons) |
| Thief ant | *Solenopsis fugax*, and nothing else | `thief_worker`, `thief_queen`…, see [Factions](factions.md#thief-ants) |

All three can be played: see [Players](players.md).

## Castes

| Caste | Speed (px/s) | Life | Carries | Role |
| --- | --- | --- | --- | --- |
| Worker (minor) | <b data-p="units.worker.speed">85</b> | <b data-p="units.worker.life">10</b> | yes | does everything but grind; sprays formic acid |
| Major | <b data-p="units.major.speed">50</b> | <b data-p="units.major.life">35</b> | yes | grinds seeds, tanks the fights, blocks galleries |
| Honeypot | <b data-p="units.honeypot.speed">10</b> | <b data-p="units.honeypot.life">10</b> | no | stores sugar while it hangs |
| Queen | <b data-p="units.queen.speed">30</b>, <b data-p="units.worker.speed">85</b> with her wings | <b data-p="units.queen.life">100</b> | brood and aphids | lays, and stores food |
| Princess | <b data-p="units.worker.speed">85</b>, winged | <b data-p="units.princess.life">60</b> | no | winged ant, no work |
| Prince | <b data-p="units.prince.speed">85</b>, winged | <b data-p="units.prince.life">10</b> | no | winged ant, no work |

- The player can select and send every one of them, and **every ant can climb plants**, queens and honeypots included, even if it is absurd.
- A colony has a single queen, except that of thief ants. If she dies, nobody replaces her.
- **Queen's wings**: four of them, hinged on the thorax. She tears them off at her first egg. As long as she has them, she walks as fast as a worker.
- Whoever has wings walks as fast as a worker of its size. Nobody flies.

## Brood

Egg, larva, cocoon, adult. All of them are units: they can be picked up, moved, and change [faction](factions.md#brood-changes-sides).

- An egg costs <b data-p="brood.egg_protein">1</b> protein and hatches in <b data-p="brood.egg_minutes">10</b> minutes.
- A larva then eats <b data-p="brood.meal_protein">1</b> protein every <b data-p="brood.meal_minutes">10</b> minutes. It spends its last <b data-p="brood.cocoon_minutes">10</b> minutes as a cocoon, for
  the same cost.

| Caste | As a larva | Proteins, egg included |
| --- | --- | --- |
| Worker | <b data-p="brood.larva_minutes.worker">50</b> min | 6 |
| Major | <b data-p="brood.larva_minutes.major">110</b> min | 12 |
| Princess, prince | <b data-p="brood.larva_minutes.princess">110</b> min | 12 |
| Amazon worker | <b data-p="brood.larva_minutes.amazon_worker">80</b> min | 9 |
| Amazon princess, prince | <b data-p="brood.larva_minutes.amazon_princess">110</b> min | 12 |
| Thief worker | <b data-p="brood.larva_minutes.thief_worker">50</b> min | 0.6 |
| Thief queen | <b data-p="brood.larva_minutes.thief_queen">110</b> min | 1.2 |

- **The nursery is for eggs and larvae, the hatchery for cocoons**: they grow up to twice as fast there, depending on the
  [floor](anthill.md#floors), for the same cost. A larva also eats faster. Elsewhere, brood grows at its normal pace.
  Beyond the places of the room, this bonus is [shared](anthill.md#sizes).
- An adult appears where its cocoon was.
- What an egg will become is decided when it is laid, and never changes.
- The masses of eggs of the royal chamber are scenery; the eggs that count are the individual ones.

## Laying

Select the queen, then press the egg to open her panel.

- **Pace**: a logarithmic slider from 1 to <b data-p="laying.max_minutes_between_eggs">300</b> minutes between two eggs, where <b data-p="laying.max_minutes_between_eggs">300</b>
  means never. She may lay anywhere.
- **Share of majors**, from 0 % (at first) to 100 %, by 1 %: each egg is drawn at random.
- This share can only be changed, and only counts, **in a finished royal chamber**. Elsewhere, it is greyed out and she lays workers only.
- Each egg is either a **normal egg**, a worker or a major by that share, or a **winged egg**. This is not a choice of the player: see [Winged ants](#which-eggs-are-winged).
- Without any protein, she waits.

## Royals

**Queens, and the winged ants in the princely chamber**: what the crown of the status bar counts.

- The queen is the first one: she leads the colony from 1 to <b data-p="laying.ants_per_winged">100</b> ants. Each hundred ants then takes one more, a winged ant: two royals from 100, three from 200, and so on.
- **Without any, the player [loses the colony](players.md#how-it-ends).** As long as a winged ant lives in the princely chamber, a colony that has lost its queen is still in the game, although nobody is born there any more.

## Winged ants

They bring nothing by themselves, and cost as much as a major. **They are the due of a large colony.**

- **The population** is every adult ant: workers, majors, honeypots, queens and the winged ants themselves. Brood does not count.
- **They only count once they are in a finished princely chamber** of their colony. The crown of the status bar counts them, with the queen. Those that are elsewhere
  do not count, neither in the bar nor for the due.
- They go to the princely chamber **by themselves** as soon as they are idle, through any number of floors, and stroll in there.
- **Princess or prince, one chance in two each.** A princess is the living image of the founding queen, but another unit: she neither lays nor founds
  nor stores anything. A prince is a worker in the colours of the queen, under the same wings.
- They keep their wings, eat sugar like everyone, do not work, carry nor fight, and cannot be recruited.

### Which eggs are winged

The same rule holds for the dark ants and for the amazons, whose queen lays princesses and princes of her own species.

| Population | Egg |
| --- | --- |
| exactly <b data-p="laying.first_winged_at.0">50</b>, <b data-p="laying.first_winged_at.1">60</b>, <b data-p="laying.first_winged_at.2">70</b>, <b data-p="laying.first_winged_at.3">80</b> or <b data-p="laying.first_winged_at.4">90</b> | the **first** egg laid at that population is tested: winged if nobody lives in the princely chamber, normal otherwise. The next ones are normal, until the population changes |
| <b data-p="laying.ants_per_winged">100</b> or more | **one winged ant per <b data-p="laying.ants_per_winged">100</b> ants** is due: one from 100, two from 200, and so on. Winged as long as some are missing, normal otherwise |
| any other | normal |

- The test is passed again each time the population comes back to one of these numbers (`Player.tested_at`).
- Only winged ants that are in the princely chamber count, for the test as for the due. Without that room, each of the five tests gives a winged egg.

### When they are missing

- Below the due, **the queen lays nothing but winged ants**, wherever she is. This kills the economy: no worker replaces the dead, and each egg costs as much as a major.
- Her panel is then locked and says why in red; the egg that opens it and the crown turn red. Only the pace stays adjustable, since a queen set to never lay would otherwise be stuck for good.
- It ends as soon as enough of them have reached the princely chamber. Without such a room it never ends: build it before the
  <b data-p="laying.ants_per_winged">100</b>th ant.

## Honeypots

**A honeypot is a worker that specialised**; none is born.

- **Send a worker onto a free stalactite** of the honeypot hall. It hangs there and waits: it does not stroll, meet nor work any more, until the player
  sends it elsewhere.
- **It becomes a honeypot, for good, as soon as another ant brings it honeydew**: room for <b data-p="storage.sugar.honeypot">20</b> more sugars.
- **Collectors go to a waiting worker first**, so that the room grows quickly, then to a honeypot, then to the queen. The player can also feed it with a
  right click.
- A honeypot sent to the hall hangs from the closest free stalactite. It can be sent anywhere else, but holds sugar only while it hangs.
- Its size never changes: what it holds is a share of the total of the colony.

## Walking and strolling

- Outside, ants walk around rocks and antlions, and under bushes. Underground, they follow the galleries. In a plant, they follow the stem, the branches and the
  large leaves of rosettes.
- **Props cannot be crossed**: masses of eggs, fungus, ant bread, heaps of seeds and of food. Ants walk around them, and every remaining spot stays
  reachable, in the granary too.
- **The masses of eggs and the heaps of a granary stand against the walls**. They make way for the galleries, and move aside when a new one opens there; one that no longer fits is gone.
- Nobody stays under a plant for ever: one walks there, or climbs.
- Idle ants stroll at <b data-p="stroll.speed_factor" data-as="%">40 %</b> of their speed, within <b data-p="stroll.reach.ant">190</b> px, with pauses of <b data-p="stroll.pause_seconds.0">2</b> to
  <b data-p="stroll.pause_seconds.1">9</b> s, without leaving their room, branch or surroundings. They never stroll in a gallery or over a burrow.
- In the honeypot hall, seen from the side, ants walk along the walls, ceiling included.
- Units do not push each other away, except majors in galleries: see [Right of way](anthill.md#right-of-way).
