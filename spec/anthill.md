# Anthill

Rooms and galleries on three floors, −1 to −3, right below the garden. They form one continuous hollow: no border nor partition at the junctions.

## Rooms

| Room | What it is for |
| --- | --- |
| Royal chamber | required for the queen to lay majors |
| Nursery | eggs and larvae grow faster |
| Hatchery | cocoons grow faster |
| Princely chamber | where [winged ants](colony.md#winged-ants) live and count |
| Granary | stores proteins |
| Honeypot hall | where workers become [honeypots](colony.md#honeypots); seen from the side, with stalactites |
| Mealybug room | [thief ants](factions.md#thief-ants) only: [root mealybugs](creatures.md#root-mealybug) live on the roots that hang from its ceiling; seen from the side, like the honeypot hall. Its roots give <b data-p="thief.photosynthesis_per_room">100</b> units of [photosynthesis](economy.md#photosynthesis), shared by the herd |
| Fungus garden | turns leaves into proteins |
| Mill | majors grind seeds there |
| Stairs, up or down | link two floors, or the first floor and the garden |
| Crossing | where a gallery starts from the middle of another; not a choice of the player |
| Spider lair | wild; where a colony is founded |

A room serves only once it is finished. What it looks like is in [Art direction](art.md#rooms).

### Sizes

**Every room exists in three standard sizes only, spider lairs included.** They are the same for all types. Stairs and crossings have none: they are as wide as a gallery.
**Thief ants have a fourth one, and only that one**: `tiny`, 1/3 of a small room, with galleries 1/3 as wide: see [Factions](factions.md#their-nest).

| | Small | Medium | Big |
| --- | --- | --- | --- |
| Half width × half height (px) | <b data-p="building.sizes.small.0">230</b> × <b data-p="building.sizes.small.1">158</b> | <b data-p="building.sizes.medium.0">320</b> × <b data-p="building.sizes.medium.1">220</b> | <b data-p="building.sizes.big.0">430</b> × <b data-p="building.sizes.big.1">296</b> |
| Brood at full bonus, in a nursery or a hatchery | <b data-p="brood.places.small">20</b> | <b data-p="brood.places.medium">30</b> | <b data-p="brood.places.big">40</b> |
| Honeypots, in the honeypot hall | <b data-p="storage.honeypots.small">6</b> | <b data-p="storage.honeypots.medium">9</b> | <b data-p="storage.honeypots.big">12</b> |
| Proteins, in the granary | <b data-p="storage.protein.small">50</b> | <b data-p="storage.protein.medium">100</b> | <b data-p="storage.protein.big">150</b> |
| Hours of one ant to clear it | <b data-p="building.hours_per_room.small">2</b> | <b data-p="building.hours_per_room.medium">3</b> | <b data-p="building.hours_per_room.big">5</b> |

- **Brood**: no room is ever full. A nursery or a hatchery gives its whole [bonus](#floors) up to that number, then **shares it**: in a room of 20 places, 30 cocoons each get 20/30 of the bonus.
  A hatchery that makes cocoons grow twice as fast (+100 %) then gives +67 %. Only the brood that the room is made for counts, whatever its faction: eggs and larvae in a nursery, cocoons in a hatchery.
- **Honeypots**: there are as many stalactites as places, every other one longer.
- A small granary has fewer heaps. The props of the other rooms grow with them.
- The size of the other rooms changes nothing else.
- In a new world, the size of each spider lair is drawn at random.

## Floors

Speed of what grows there:

| | Floor −1 | Floor −2 | Floor −3 |
| --- | --- | --- | --- |
| Hatchery | × <b data-p="speed_by_depth.hatchery.0">2</b> | × <b data-p="speed_by_depth.hatchery.1">1.75</b> | × <b data-p="speed_by_depth.hatchery.2">1.5</b> |
| Nursery | × <b data-p="speed_by_depth.nursery.0">1.5</b> | × <b data-p="speed_by_depth.nursery.1">1.75</b> | × <b data-p="speed_by_depth.nursery.2">2</b> |
| Fungus garden | × <b data-p="speed_by_depth.fungus_garden.0">1</b> | × <b data-p="speed_by_depth.fungus_garden.1">1.25</b> | × <b data-p="speed_by_depth.fungus_garden.2">1.5</b> |

The hatchery is at its best near the surface, the nursery and the fungus in the depths. Other rooms do not care.

## Founding

- A queen without any anthill settles **in an empty spider lair** by walking into its chamber: the lair, its burrow and its gallery are hers. Woodlice do not
  prevent it, a spider does. She settles only once.
- A room that no ant visits [falls into ruin](population.md#ruins), and a dead anthill ends up as a lair again.
- **The chamber stays a dreadful spider lair**, webs and wrapped prey included, until ants change its use into a royal chamber.
- She also **takes over the whole anthill of a colony whose ants are all dead**, by walking into one of its rooms.
- An opening is called a spider lair as long as the first room behind it is one, even once founded.

## Right of way

- **Nothing gets past a major in a gallery**, friend or foe: her legs touch both walls.
- **She has the right of way.** Whatever comes the other way goes back to the room behind it, and waits there until she is out. Whatever goes the same way walks
  behind her.
- Whoever attacks her still comes close enough to bite, however long its own body is.
- Rooms, crossings and stairs are wide enough to let her through.
- When two majors meet, one goes back: never the selected one.
- **A major posted in a gallery is a cork.** Send her there and deselect her: neither ants nor intruders get through until she leaves. She also stops her own
  colony, which waits rather than looking for another way. A major that works never stays in a gallery by herself.
- **Neither does a queen**: when a fight or an order leaves her there, she walks back to the royal chamber of the floor, or else to the closest room of her colony.
- A gallery that is still being dug, filled in, or stopped by rubble is a site: everybody works there side by side.

## Building

Four round buttons, underground: rooms, galleries, stairs, filling in. **What is planned is a dotted sketch**: nothing exists yet. A plan that breaks a rule flashes red.

- **A room**: pick a type and its size in the menu at the side, and place it, or stairs (up, down) with their own button. It then has to be linked by a gallery, unless stairs are placed in one. Over a room that is already dug, the type
  **changes its use**: the room keeps its size, whatever the size picked.
- **A gallery**: click a room, stairs or another gallery, then the earth for each bend, as winding as one likes, then another place to end it. Right click takes the last
  bend back. **Double click in the earth: a dead end**, from which the gallery can go on later.
- **Fill in**: click a room or a gallery, finished or not.
- Hollows never touch: 45 px of earth between two of them, and no bend tighter than the gallery is wide (74 px).

### Stairs

- **Stairs open anywhere in a gallery of the colony**, planned or dug, at its dead end or at a crossing, and ants still walk past them. They can also be placed in the earth first, then
  linked. Never in a room, nor within a gallery's width of its end, nor in a gallery that ants are digging.
- In a planned gallery, they open when it is dug up to there. In one that is dug, ants fit them out on the spot, in <b data-p="building.hours_per_100_px_of_gallery">0.25</b> hours of one ant.
- Filling in a gallery closes the stairs that no other gallery reaches. Giving up a gallery never does: they stay open, ready for another one.
- **They come out on a landing of the next floor**, from which galleries can start. The earth has to be free there too.
- Up from floor −1, they are an exit: nothing may stand above in the garden, neither rock, plant, burrow nor pit.
- The spider's burrow follows the same rule: its gallery confines it, as long as nobody goes in.

## Digging

- **Click a heap of loose earth** (left or right), or right click the sketch, with a worker or a major selected. It leaves what it was carrying. If ants cannot get there
  yet, they first dig what leads there. **Digging is an example that others follow**, from the same end. Amazons do not dig.
- A gallery between two places has **a heap at each end that ants can reach**: it is dug from both ends, and the two parts meet.
- **Each clod moves the heap** back by 5 px, about 1 mm at the scale of a worker: the gallery is its own progress bar.
- **An ant digs for <b data-p="building.seconds_to_dig_a_clod">5</b> s, and then holds a clod, which it can only leave outside.** It goes out, puts it down in the garden, where
  it disappears, and comes back. This walk is 3/4 of the work or more: an exit close to the site makes it faster. [Thief ants](factions.md#their-nest) can be told to leave it at their hosts'. After each clod, it may give up like after any delivery.
- **A new room is full of rubble.** The gallery stops at its wall; from there, ants clear it clod after clod. All the rubble can be clicked. The other galleries of the room
  open once it is all out.
- The bare room is then **fitted out**, by moving earth within it. It is of no use before that.

| Work | Hours of one ant |
| --- | --- |
| Gallery, per 100 px | <b data-p="building.hours_per_100_px_of_gallery">0.25</b> |
| Small, medium, big room | <b data-p="building.hours_per_room.small">2</b>, <b data-p="building.hours_per_room.medium">3</b>, <b data-p="building.hours_per_room.big">5</b> |
| Fitting out, or changing the use of a room | <b data-p="building.hours_to_fit_out">1</b> |
| Entrance dug from the garden | as 100 px of gallery |
| Room of thief ants | <b data-p="building.hours_per_room.tiny">2</b>. Everything else takes them as long as the others |

- **A small cross below each site gives it up**, from the garden too for an entrance. Whoever worked there is free again.
  - **A gallery stays as it is**, dug or filled in: each part that is open ends in a dead end, from which it can go on later. Two parts that touch are one gallery, and a start shorter than it is wide disappears.
  - A room to change, or whose filling in has not begun, stays what it was. One that was partly filled in is to dig again.
  - A room still to dig or to fit out is lost, with the work done in it. Its galleries stay.
- A clod is worth <b data-p="building.stint_seconds">45</b> s of this labour, about the time of a round. A hundred ants go a hundred times faster: one hour of one ant is one second of 3600.
- Only rooms have a gauge.

### Digging from the garden

**Stairs down are the only thing that can be built in the garden**, with the button of stairs, the only one there, anywhere, by any colony with workers. They are ordinary [stairs](#stairs), only dug from above: place them, then click their heap of
earth with a worker selected. Galleries start from them, before or after. This is how thief ants begin. A dark queen cannot dig and has no worker yet, hence the spider lair.

## Filling in

- **Exactly the reverse of digging**: ants take a clod outside, bring it to the heap, and pack it for the same time, for the same labour.
- **A gallery** closes from its middle to both ends; from its far end when nothing else leads there.
- **A room** fills up with rubble from the back to its gallery, which then stops at the wall. With several galleries, the rubble closes in on its middle, where they
  still meet: nobody is cut off.
- A hollow is of no use from the first clod on. Clicking again changes one's mind: what was filled in is to dig again. A sketch without any work is given up at once.
- What lies there is buried little by little. A room where one of the queen, honeypots or brood of the colony stays cannot be filled in, nor a gallery that is the only way of a room
  to the garden. A springtail does not prevent it.
- Stairs close when no gallery leads to either end, and never if a floor would be cut off.
