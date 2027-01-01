# Population

How the world renews itself. The game is made to last: players come and go, and the garden lives without them. **Leave it alone for two weeks, and all that was built has fallen in; the garden is as fresh as new.**
There is no end and no victory: one survives, on the scale of hours and days.

## Time and chance

- **The world goes on even when nobody plays**: see [Time](world.md#time).
- Everything below is drawn at random, about every <b data-p="population.every_seconds">60</b> s, in proportion to the time elapsed: nothing ever comes or goes all at once at midnight.
- **Nothing appears under the eyes of a player**: a place that one of them has on the screen, out of the fog, has to wait. The same goes for a praying mantis or an antlion that leaves.

## Densities

The garden fills up to a density, and no further. What is missing comes back in about a day. Counts are given for a **very wide view**, <b data-p="population.view.0">30000</b> × <b data-p="population.view.1">17000</b> px: the garden
holds 3.7 of them. A new world starts with these numbers.

| | Per wide view | In the garden | Comes back |
| --- | --- | --- | --- |
| Daisies and dandelions, of any stage | <b data-p="population.per_view.rosettes">18</b> | 66 | in a day |
| Seeds | <b data-p="population.per_view.seeds">293</b> | 1081 | in a day |
| Antlions | <b data-p="population.per_view.antlions">5</b> | 18 | in a day |
| Groups of firebugs | <b data-p="population.per_view.firebug_groups">2</b> | 7 | in a day |
| Silverfish | <b data-p="population.per_view.silverfish">2</b> | 7 | in a day |
| Grasshoppers | <b data-p="population.per_view.grasshopper">1</b> | 4 | in a week |
| Free [spider lairs](#lairs) | <b data-p="population.per_view.lairs">8</b> | 30 | in a day |

Seeds are ten times denser than what was first planned, or the mills would stand idle.

## Dead insects

They disappear after <b data-p="population.carcass_hours">24</b> h, dead ants included.

## Plants

- **Bushes stay where they are**, and each branch gets <b data-p="population.leaves_per_branch_per_day">3</b> of its lost leaves back a day, the most gnawed first. Their photosynthesis comes back with them.
- **Daisies and dandelions come and go.** Seed leaves, small rosette, large rosette: <b data-p="population.rosette_stage_days">2</b> days each. Then the **flower**, the only stage that can be climbed, where insects
  lay and aphids are raised.
- Their leaves never grow back. **Once the last one is gone, the plant wilts**: its aphids and its eggs are lost. Ants find themselves at its foot with what they carry, and so do ladybirds and caterpillars.

## Creatures

| | Comes | Leaves |
| --- | --- | --- |
| Ladybird | as an egg, <b data-p="population.per_plant_per_day.ladybird_egg" data-as="%">10 %</b> chance per plant and per day | <b data-p="population.days_to_stay.ladybird">2</b> days after it became an adult. A larva that eats nothing for <b data-p="population.days_to_stay.ladybird_larva">2</b> days starves |
| Caterpillar | as an egg, <b data-p="population.per_plant_per_day.caterpillar_egg" data-as="%">10 %</b> | as a butterfly, after <b data-p="stages.butterfly">2880</b> min |
| Praying mantis | as an adult, <b data-p="population.per_plant_per_day.mantis" data-as="%">5 %</b>, one per plant at most | after <b data-p="population.days_to_stay.mantis">2</b> days |
| Antlion | see above | moves about every <b data-p="population.antlion_days">6</b> days |
| Firebug | one a day in each group, up to <b data-p="wild.firebug.group.1">8</b>: grown, young or baby, with <b data-p="population.firebugs.firebug">3</b>, <b data-p="population.firebugs.young_firebug">2</b> and <b data-p="population.firebugs.baby_firebug">1</b> chances out of six | – |
| Springtail | one every <b data-p="population.springtail_days">3</b> days per room of dark ants and amazons, up to <b data-p="population.springtails.small">1</b>, <b data-p="population.springtails.medium">2</b> or <b data-p="population.springtails.big">3</b> per small, medium or big room of the nest | – |
| [Zombie fungus](creatures.md#zombie-fungus) | a dark worker is infected out of nowhere: each has one chance out of <b data-p="population.worker_days_per_fungus">2000</b> a day | – |

"Plant" means a bush, or a rosette in flower. **Aphids and root mealybugs never come back by themselves**: they only come with a new player. Spiders and woodlice come with the [lairs](#lairs).

## Lairs

**New burrows open at random**, out of sight and <b data-p="population.lair_gap">1500</b> px at least from any other hollow, as long as the garden lacks free lairs. A spider lives there with <b data-p="population.spider_chance" data-as="%">33 %</b>
chance, otherwise woodlice. Dead anthills give more of them, and so does the arrival of a [dark ant queen](players.md#where-a-colony-starts). None ever closes by itself: each one that is founded in leaves the count.

## Ruins

A place ages while **no ant** visits it. Any ant will do, even a thief.

| Without a visit for | |
| --- | --- |
| <b data-p="population.ruin_hours.bare">24</b> h | the room loses its use: bare walls, that ants can fit out again, for the same use or another |
| <b data-p="population.ruin_hours.fallen">48</b> h | it falls in, **and all that it holds is lost**, brood included. It is still to dig, from the beginning |
| <b data-p="population.ruin_hours.gone">72</b> h | it disappears |
| <b data-p="population.ruin_hours.galleries">96</b> h | so do the galleries and the stairs that lead nowhere any more |

- This holds for living colonies too: a forgotten room is lost in the same way. A plan that nobody has started to dig does not age.
- **The first room behind an entrance never falls in**, nor the way to it, except in the nests of thief ants, which vanish altogether.
- **Once the colony is dead, it turns into a spider lair**, that belongs to nobody, after <b data-p="population.ruin_hours.fallen">48</b> h. <b data-p="population.lair_hours">24</b> h later somebody moves in: a spider with
  <b data-p="population.spider_chance" data-as="%">33 %</b> chance, otherwise woodlice, big ones in a big room only. A queen may found there, like in any other.
