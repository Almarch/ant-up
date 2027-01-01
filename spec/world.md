# World

## Maps

There are **4 + n** maps (`Instance`), shown one at a time in a single browser tab.

| Map | View | Content |
| --- | --- | --- |
| Garden | from above | rocks, seeds, plants, burrows, pits of antlions, insects |
| Floors −1, −2, −3 | from above, roof removed | the anthill; on floor −1 also spider lairs, other colonies |
| Plant, one per bush or rosette | from the side | stem, branches, leaves, aphids, ladybirds, caterpillars, mantis |

- **The garden and the floors are superimposed**: stairs at (x, y) lead to (x, y) on the next floor. The garden is a floor like the others.
- Spider lairs and other colonies belong to floor −1, but lie apart from the anthill. No gallery links them: the only way in is
  their burrow in the garden.
- Openings are one-way portals in pairs. Both ends must always be moved together.
- Maps and units are known by a random hexadecimal **sha**, never by a number: addresses, API, names of the plants (`Plant 6a62795`).

## How a game starts

- **One queen that holds a small baby aphid**, in the middle of the garden, with <b data-p="start.sugar">100</b> sugars, <b data-p="start.protein">100</b> proteins and
  **no anthill**. This is the official starter pack of every new player who leads dark ants.
- **She founds her anthill in an empty spider lair**, by walking into its chamber. See [Anthill](anthill.md#founding).
- **She has wings until her first egg**, and then walks as fast as a worker. She does not fly.
- She can climb, so she may leave her aphid on a plant before founding: it grows meanwhile. She can pick it up again at any time.
- She may lay at any time, even in the garden: it is up to the player. Only workers outside a royal chamber.
- Nothing tells an empty lair from an inhabited one in the garden, and a spider kills a queen for sure, with three bites. **At least three lairs surround her start**, 35 to 50 s away,
  <b data-p="players.lairs_within.0">3000</b> to <b data-p="players.lairs_within.1">4200</b> px: one of them at least is empty, and most often one holds a spider.
- **There is no wild aphid**: every aphid of the garden descends from that of a queen.
- [Amazons](factions.md#how-amazons-start) and [thief ants](factions.md#how-they-start) start differently. Who may land, and where: see [Players](players.md).

## What the garden holds

**Everything is drawn at random**, over 57000 × 33000 px, then renews itself by the rules of [Population](population.md). A new world (`new_world`) starts with what follows. Big insects are rare, and lairs mostly empty.

| | How many |
| --- | --- |
| Bushes | <b data-p="new_world.plants">140</b> |
| Daisies and dandelions | by their [density](population.md#densities), half of them in flower |
| Rocks | <b data-p="new_world.rocks">160</b> |
| Seeds, silverfish, grasshoppers | by their density |
| Antlions | by their density |
| Spider lairs | by their density, a third of them with a spider; more around the first queens |
| [Players](players.md) | <b data-p="players.least">10</b> AIs, each in its corner |
| Woodlice | a group of <b data-p="new_world.woodlice.0">3</b> to <b data-p="new_world.woodlice.1">6</b> in each empty lair, the big ones in big lairs only |
| Firebugs | groups by their density, each with a young one and a baby |
| Caterpillars | <b data-p="new_world.caterpillars">2</b> in the garden, <b data-p="new_world.insects_in_plants.caterpillar">5</b> in bushes |
| Plants with a [zombie fungus](creatures.md#zombie-fungus) in bloom | <b data-p="new_world.insects_in_plants.zombie_worker">6</b>, in bushes |
| Praying mantises | <b data-p="new_world.insects_in_plants.mantis">3</b>, in bushes |
| Amazon anthill | one, in the far south east |

- A bush is 1160 to 1400 px across, a rosette 840 to 1040: 20 to 30 workers in a row. At least 800 px separate a bush from the next plant, 600 px a
  rosette.
- There is no ladybird at first.
- Springtails only live underground.
- Then the garden renews itself: see [Population](population.md).
- The **show room** is another world, much smaller, with every room, caste, plant and insect, and the three species: for tests and development.

## Fog of war

**Black**: never seen. **Grey**: explored, but nobody is there now. **Clear**: in sight of an ant. The same goes underground, room by room.

### In the garden

- **Every ant sees as far**: <b data-p="fog.sight">1000</b> px. An ant in a plant looks out of it, around that plant.
- In the grey, the ground, the plants, the burrows, the pits, the seeds and the dead insects are remembered; whoever moves is hidden.
- An ant can be sent into the black, but plants and burrows that nobody has seen cannot be clicked.
- An ant that slides into a pit still sees until its end.
- What is explored is kept by cells of <b data-p="fog.cell">100</b> px.

### Underground

- **A room is in sight while an ant of the colony is in it.** So is a gallery that holds an ant or leads to a room or a gallery in sight. Light goes through crossings and stairs, not through a room.
- **What was seen once stays, in grey**: rooms, galleries and openings, as they are now. Whoever and whatever lies there is hidden. It is kept with the game.
- **All that the colony owns is known**, even if no ant ever went back there.
- What is known can be clicked, grey or not: a gallery can be planned to a grey room, and a thief ant sent to a grey granary. What was never seen stays in the earth.
- Hence spiders are only found by going in.
- An ant only sees its own floor.

## Time

- **The world lives as long as the server runs**, whether anybody plays or not: an absent player finds a colony that worked, ate, and may have starved.
- It stands still while the server is stopped, and does not catch up with more than <b data-p="clock.rest_after_seconds">120</b> s: a breakdown starves nobody.
- `clock.speed` makes the whole game run faster. In development, an hour or a day can be skipped: see
  [Interface](interface.md#development-tools).

## Bodies take room

- **Ants do not overlap**: their body counts, without the legs. Two ants that meet each keep to their right, so that two of them cross in a gallery. A third one has to squeeze through. At rest,
  they stand side by side. A [major](anthill.md#right-of-way) still blocks a gallery.
- **Brood, seeds and clods of earth do not overlap either**, in both species. Whatever is put down or laid takes the closest free spot of the same room.
- **They are jostled** by the ants that walk through them: pushed aside, they roll, then slowly come back to their place. They also rock a little when they are put down.
- On a plant, nothing changes: ants use its top, and both sides of the wood.
- Whoever fights, feeds or grinds stays where it is. The dead, loose pieces and the other insects do not count.
- **Silverfish do**: they step aside for nobody, and shove ants, brood, seeds and clods out of their way, in a gallery above all.
- This is for the eye: the shifts are drawn by the page, and the server knows nothing of them, except for the free spots. A click follows what is seen.
