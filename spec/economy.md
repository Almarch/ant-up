# Economy

Two stocks: **sugar** feeds the adults, **proteins** feed the brood. A new colony starts with <b data-p="start.sugar">100</b> sugars and <b data-p="start.protein">100</b> proteins. Totals are always on
screen, without their limits, which would be superfluous.

## Stores

| Room for | Sugar | Proteins |
| --- | --- | --- |
| Queen | <b data-p="storage.sugar.queen">100</b> | <b data-p="storage.protein.queen">100</b> |
| Each honeypot **hanging in the honeypot hall** | <b data-p="storage.sugar.honeypot">20</b> | – |
| Small, medium, big granary | – | <b data-p="storage.protein.small">50</b>, <b data-p="storage.protein.medium">100</b>, <b data-p="storage.protein.big">150</b> |

What does not fit is lost. Thief ants have [their own economy](factions.md#their-economy), four times smaller.

## Photosynthesis

- Each piece of leaf makes <b data-p="plants.photosynthesis_per_piece">1</b> unit of photosynthesis. Leaves are counted: see [Plants](plants.md).
- **In a bush, each branch counts for itself**: its aphids share its photosynthesis equally, whatever their age. **In a rosette, all the aphids of the stem share that
  of the whole plant.**
- **<b data-p="plants.photosynthesis_per_drop_per_minute">10</b> units of photosynthesis make 1 drop of honeydew per minute.** For each aphid:

      minutes per drop = 10 × aphids / photosynthesis

| On a branch of 30 leaves (90 units, 9 drops/min) | Time per drop |
| --- | --- |
| 1 aphid | 7 s |
| 4 aphids | 27 s |
| 9 aphids | 60 s |

## Honeydew

- Aphids only make it **on a side branch of a bush**, or **along the stem of a rosette**. Elsewhere (ground, anthill, stem of a bush), and while carried, their drop stops
  growing, but is not lost.
- An aphid holds one drop at most. Once it is complete, the share of that aphid is **lost** until the drop is collected. Hence the game: spread the aphids, and collect
  often.
- Click an aphid to collect its ripe drop. An ant that carries something cannot collect.
- An ant is full with <b data-p="honeydew.drops_per_ant">10</b> drops. Its abdomen swells by 5 % per drop, up to 1.5 times its size, and turns amber.
- **<b data-p="honeydew.drops_per_sugar">10</b> drops make 1 sugar.** Right click a honeypot or the queen to give her the honeydew, all at once. Without a hanging honeypot,
  the queen takes it.

## Aphids

The herd. They are static: they only move when an ant carries them.

| Stage | Look | Next step |
| --- | --- | --- |
| Small baby | pinkish | big baby after <b data-p="aphids.minutes.small_baby_aphid">30</b> min |
| Big baby | yellow | adult after <b data-p="aphids.minutes.baby_aphid">30</b> more minutes |
| Adult | green | lays a small baby every <b data-p="aphids.minutes.aphid">30</b> min |

- **They only grow and breed where they feed**: on a side branch or the stem of a rosette, and root mealybugs in their [room](anthill.md#rooms). In mandibles, on the ground or in any other room, the time left waits.
- Whether they are milked or not changes nothing.
- A small baby is laid on the closest free spot of its mother's branch, or of the stem of a rosette. An aphid does not breed when there is no room left (one every 28 px),
  nor anywhere else.
- **An aphid cannot be put down on the stem of a bush, nor on the leaves of a rosette**: it would make nothing there, and the player would not know why.
- Life: <b data-p="units.aphid.life">10</b> for an adult, <b data-p="units.baby_aphid.life">2</b> for a baby.

## Eating

- Each ant, queen and winged ants included, eats 1 sugar every <b data-p="food.hours_per_sugar_per_ant">5</b> hours. Turned round, the colony eats one sugar every
  5 h / number of ants: 30 minutes for 10 ants, 3 minutes for 100.
- **No sugar left**: each sugar that is missing kills one ant. **Order of death**: everybody else first, at random; then the winged ants, once nobody else is left; then the queen, last of all.
- **No protein left**: each meal that is missing kills one larva or cocoon at random. No egg is laid.
- What the brood costs is in [Colony](colony.md#brood).

## Mill

- **Right click a seed lying in the mill with a major selected**: it goes and grinds that seed, which turns over in its mandibles and shrinks into a paste. One clicks the
  seed, not the room nor the bread. The heap of seeds at the front is scenery.
- Seeds are ground one at a time in a colony, the one shown first, then the closest to it: twice the majors at work, half the time. Proteins come in gradually.
- **Once a seed is chewed, a major sets the paste into the heap of ant bread**, where it disappears.

| Seed | Hours of one major | Proteins |
| --- | --- | --- |
| Dandelion | <b data-p="mill.dandelion.major_hours">4</b> | <b data-p="mill.dandelion.protein">3</b> |
| Grass | <b data-p="mill.grass.major_hours">5</b> | <b data-p="mill.grass.protein">5</b> |
| Clover | <b data-p="mill.clover.major_hours">6</b> | <b data-p="mill.clover.protein">8</b> |
| Birch | <b data-p="mill.birch.major_hours">7</b> | <b data-p="mill.birch.protein">8</b> |
| Daisy | <b data-p="mill.daisy.major_hours">10</b> | <b data-p="mill.daisy.protein">10</b> |
| Spruce | <b data-p="mill.spruce.major_hours">16</b> | <b data-p="mill.spruce.protein">20</b> |

## Fungus

- A piece of leaf is not just left there: **the ant chews it into a paste for <b data-p="fungus.mash_seconds">60</b> s, and sets it into the fungus**, where it disappears, before it goes
  back to work.
- Each piece then yields <b data-p="fungus.protein_per_leaf_piece">5</b> proteins in <b data-p="fungus.hours_per_leaf_piece">10</b> hours, gradually, and faster
  [on the deep floors](anthill.md#floors). All are digested at the same time, without any worker.

## Hunting

Dead insects and dead ants are carved, and their proteins carried one by one to the granary. See [Combat](combat.md#dead-insects); what each is worth is in
[Creatures](creatures.md).
