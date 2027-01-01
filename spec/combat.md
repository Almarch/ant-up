# Combat

Every creature strikes **once per second**.

| Yours | Life | Bite | Acid |
| --- | --- | --- | --- |
| Worker | <b data-p="units.worker.life">10</b> | <b data-p="units.worker.melee">1.5</b> | <b data-p="units.worker.acid">0.4</b> |
| Major | <b data-p="units.major.life">35</b> | <b data-p="units.major.melee">2</b> | – |
| Honeypot | <b data-p="units.honeypot.life">10</b> | – | – |
| Queen | <b data-p="units.queen.life">100</b> | – | – |
| Princess, prince | <b data-p="units.princess.life">60</b>, <b data-p="units.prince.life">10</b> | – | – |
| Brood | <b data-p="units.larva.life">1</b> | – | – |
| Aphid, baby | <b data-p="units.aphid.life">10</b>, <b data-p="units.baby_aphid.life">2</b> | – | – |

Wild creatures are in [Creatures](creatures.md), amazons in [Factions](factions.md#amazons).

- **Strength**, measured in simulation: 3 workers lose to a ladybird, 4 or 5 win; about 14 workers and 4 majors kill a spider, and lose ten or more.
- **The major tanks**: the spider, the mantis and the amazons kill a worker at once, but not a major. Workers prefer to fight from a distance.

## A fight

- **Right click** an enemy with an ant that bites to attack it.
- **<b data-p="combat.melee_places">2</b> ants at most bite the same enemy**, on the ground as on a branch, as far from each other as they can. When one dies, another takes its
  place. Majors go first. The other workers spray formic acid from <b data-p="combat.acid_range">120</b> px.
- On a branch, an ant gets to the other side under the branch; on the stem, by the side.
- Ants of the colony within <b data-p="combat.help">300</b> px come to help, and an ant that is struck strikes back. It resumes its order afterwards.
- An ant that fights drops its load.
- A fight that nobody ordered ends when the enemy is out of sight, <b data-p="combat.sight">300</b> px twice over.
- **Healing**: <b data-p="combat.healing_per_minute">1</b> life per minute, for ants and insects alike. A small bar shows the life of whoever is hurt, and disappears once it is full.

## Who attacks whom

- **An anthill attacks its intruders on sight**: any creature within <b data-p="combat.help">300</b> px of its ants, in its rooms and galleries, except springtails, silverfish and woodlice, which are
  tolerated. This holds for every faction, against ants of the others too. Ants that are selected, loaded or hanging do not join.
- **Thief ants are not noticed** by dark ants nor amazons, only by other thief ants, and one visit out of three by colonies led by an AI: see [Factions](factions.md#discretion).
- **Brood of another faction is not attacked but grabbed**, or destroyed if it is that of thief ants: see [Raids](factions.md#raids).
- The spider attacks any ant in its lair, however far. The praying mantis attacks ants of its plant, within <b data-p="wild.mantis.sight">550</b> px.
- Ladybirds and their larvae attack aphids, not ants, and devour them with one bite. They strike back.
- **A harmless insect that is struck runs away**, <b data-p="combat.flight">260</b> px at a time, at full speed. Aphids do not move.
- **An ant infected by the [zombie fungus](creatures.md#zombie-fungus) can be attacked by her own colony**, by right click only. She strikes back, but her sisters around help against her, never for her. She
  leaves no carcass. Husks in bloom cannot be attacked.
- Whatever flies is out of reach. Nobody fights an antlion.

## Dead insects

- **A dead insect stays where it fell**, on its back, and shrinks as it is carved. An ant takes **one protein at a time** to the granary, the hunter first.
- Right click a dead insect to carve it. **Carving is an example that others follow, a fight is not**: it ends with the enemy.
- **Dead ants are eaten in the same way**, of any faction, when they were killed by other ants or by hunger.

| Dead ant | Proteins |
| --- | --- |
| Worker, honeypot | <b data-p="prey.worker.protein">2</b> |
| Major, princess, prince | <b data-p="prey.major.protein">4</b> |
| Amazon worker, princess, prince | <b data-p="prey.amazon_worker.protein">4</b> |
| Queen of either race | <b data-p="prey.queen.protein">10</b> |

- A honeypot that dies on its stalactite falls to the floor.
- **A predator eats the ants it kills**: nothing is left of a victim of the spider, the praying mantis, a ladybird that strikes back, or an antlion.
- Brood and aphids leave nothing.
