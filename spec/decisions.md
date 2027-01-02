# Decisions

Rules that were changed or dropped along the way. What replaced them is in the other pages: do not bring these back by mistake.

## World and maps

| Before | Now | Why |
| --- | --- | --- |
| Each map in its own browser tab | one tab, the view follows the selected ant | simpler to play |
| One underground map | three floors, joined by stairs | rooms get a reason to be deep or shallow |
| A hollow dug through a nest of thief ants made all that was linked to it collapse | only what is in its way goes, from 1/3 of a room on | one gallery razed a whole colony, and so did a mere sketch |
| Thief ants lived on a tenth of what dark ants do | on a quarter | their hosts hardly noticed what was missing |
| A slider set the share of the eggs of thief ants that are queens | one egg out of 200 laid in a royal chamber | as many queens as wished was far too strong |
| A new game started in a ready-made anthill | one queen with a baby aphid, that has to found | the official starter pack |
| The first room of the founder became a royal chamber | it stays a spider lair until ants convert it | dreadful, and a first goal |
| Every opening was called a spider's nest | only when its first room is a lair | clearer |
| A ×60 button for what only takes time, in development | +1 hour and +1 day, where the whole game runs by itself | more useful |
| World 10 times the show room | 20 times, with larger plants, further apart | plants have to dwarf ants |
| Wild aphids | none: the herd descends from the queen's | the aphid matters |

## Movement and controls

| Before | Now | Why |
| --- | --- | --- |
| Queens and honeypots could not climb | every ant climbs | no reason to forbid it |
| Honeydew by right click | by left click; right click takes the aphid | right click is for picking up |
| Double click to deselect | the large X, Escape, or a click on the ant | it did not work |
| Lines of help, tooltips, names over the plants | none | outdated, noisy |
| Limits shown beside the stocks | totals only | superfluous |
| Units pushed each other away | they do not; bushes turn see-through instead | one can see underneath |
| Two ants could pass a major in a gallery | a major blocks it | gives galleries and majors a role |

## Colony and economy

| Before | Now | Why |
| --- | --- | --- |
| Aphids strolled | they are static | the player spreads them |
| Babies made no honeydew | they do | |
| Aphids grew by drops collected (20 to breed, 50 to grow) | by time only, 30 min | the herd grows during the founding |
| Honeydew 1 drop per minute per aphid | photosynthesis shared by the branch | spreading and leaves matter |
| Bunches of leaves at the end of branches | one single leaf | leaves are counted |
| Queen 200 of storage, honeypot 200, granary 1000 | 100, 20, and 50 / 100 / 150 by size | strong nerf |
| Honeypots laid by the queen (80 min) | workers that specialise on a stalactite | |
| One interval of laying per caste | one pace, and a share of majors | |
| A slider for the share of winged ants, 1 % at first | tests at 50, 60, 70, 80 and 90 ants, then the due of 1 per 100 | the exact strategy of the winged ants |
| The queen never starved | she dies last, after the winged ants | |
| Dead ants left nothing | they are carved like insects, unless a predator ate them | |
| Slider of majors by 5 % | by 1 % | fine tuning |
| Nursery for all the brood | nursery for eggs and larvae, hatchery for cocoons | |
| 1 chance in 10 to stop after a delivery, then 1 in 5 | 1 in 10 again, mostly to neutral tasks | at 1 in 5, they gave up too soon |
| Leaves and seeds just dropped in the room | chewed, and set into the fungus or the bread | |
| Pistachio, sunflower and berry seeds | daisy, clover, birch, spruce | an ant can carry them |
| Trophallaxis is a mere greeting | it still is between ants; but feeding a larva adopts it | raids |

## Building

| Before | Now | Why |
| --- | --- | --- |
| Rooms progressed by a gauge alone | rubble goes back clod after clod | one sees the work |
| Ants dug and dropped the earth inside | each clod is taken outside | the exit matters |
| A gallery dug from one end | from both | recruiting works at each end |
| Filling in as a quick order | exactly the reverse of digging | |
| Rooms of the amazons in their own style | ordinary rooms | |
| One size per type, three for granaries | three standard sizes for every room, lairs included | places for brood and honeypots |
| A room much too small could not change its use | it always can, and keeps its size | sizes are the same for all |

## Combat and creatures

| Before | Now | Why |
| --- | --- | --- |
| Insects were harmless scenery | they fight, flee, feed the colony | |
| Major 25 life | <b data-p="units.major.life">35</b> | she is the tank |
| Amazons 10 damage | <b data-p="units.amazon_worker.melee">15</b>, workers and queen | one bite for a worker, three for a major |
| An ant faster than the mantis could not escape her | safe once back in the garden | |
| Every intruder was attacked | springtails, silverfish and woodlice are tolerated | |
| Springtails in the garden | only underground, by themselves | |
| Ladybirds rested 5 minutes after each aphid | a frenzy of <b data-p="wild.ladybird.feast">10</b>, then an hour | violent cycles |
| The head of the antlion was visible | only the tips of its mandibles, barely | |
| Amazon brood could not be taken | any brood can, and changes sides | raids |
| A room full of brood refused any more, and the queen waited | no limit: the bonus of the room is shared | the player decides |
| Ants, brood and seeds overlapped | they have bodies, and step aside or roll away | |
| The amazon queen started with the cocoon of a worker | with nothing | killing the queen next door gives her ten |
| Queens only carried aphids | any brood too, anywhere | she starts alone, and can always help |
| Brood only changed sides one by one | all of it does when its queen is killed | |
| Each game had its own world, for one player and one species (`--reset amazon`, `--ai N`) | one world that lasts, where players land | |
| A dead AI was not replaced | there are always 10 colonies | the garden must stay alive |
| A small colony waited next to the start of amazons and thief ants | nothing does | they have to find one |
| A player without any royal watched an AI play | the token dies, back to the first screen | |
| Amazons were a legend in the wiki, among the creatures | a species like the others, described at length | the wiki presents each species |
| Leaves, seeds and insects were not renewed | everything is, by [density](population.md) | the world must last for weeks |
| The world rested when nobody watched | it goes on | it is shared by all players |
| Some colonies were played by nobody: no economy, endless stores | every ant belongs to a player or to an AI | |
| The crown counted winged ants only | it counts the queen too | she is the royal that leads a colony to 100 ants; what the queen lays has not changed |
| A colony without a queen stayed in the hands of its player | no royal, no player: an AI takes over | |
| A spider killed a queen in 10 s, and was slow | three bites, and nobody outruns it | walking into the wrong lair is the end |
| What ants do alone was called AI | collective intelligence (`collective.py`) | an AI now [plays](ai.md) like a human |
| The mill, the fungus and the litter were common to the whole map | each colony has its own | several colonies |
| The basic ant had no name | the dark ant | other species come |

## Drawing

- Photographs of reference were used at first, then removed from the project (`res/`): this text is now the reference.
- The shadows of the brood underground were removed, then all shadows came back there, heavier than outside.
- Stings of amazons, tentacles and coloured scraps of the fungus, liquid around the eggs of the royal chamber, literal clouds, sweets of the granary, the tube on the head of majors, and shoes of aphids: all removed on
  purpose.

## Choices made while implementing

They were not asked for word by word; change them here if they do not suit.

- **One winged ant per full hundred of ants**; the pace of the queen stays adjustable while the share of majors is locked.
- Beyond the places of a nursery or a hatchery, the bonus is shared, and the brood that gets none there takes no share.
- Ctrl + digit gives the digit, and the digit alone selects.
- A ladybird that kills an ant to defend itself eats it too, like any predator.
- Winged ants walk to their chamber by themselves, cost as much as a major, and do nothing else. They do not fly away nor found anything yet.
- The queen gets out of antlion pits alive.
- The amazon queen carries by herself, and takes over the anthill she has emptied as a whole.
- Brood of another faction is grabbed, never killed.
- A larva of ladybird that finds no aphid starves, or they would pile up.
- The way to the first room of an anthill never falls in, even in a living colony: nobody is walled in.
- A gallery disappears only if no ant uses it, even when the room at its end is gone.
