# World repop

Core idea: the game is made for multiplayer. An authenticated player connects whenever, and play with the game that is tracked server side.

The game is not a classical RTS, the goal is not to conquer and fight but merely to survive. Build a sustainable economy in an hostile and unpredictable environment is challenging. At the end, there is no winning condition.

The scale is the one of hours and days, a bit like the tamagotchi, requiring checks from time to time. On the other hand, all action, like exploration and figthing, is up to the player.

The core idea is: the map regenerates randomly. Leave it for 2 weeks and all that the players have build would have collapsed, and it would be fresh new.

## General rules

### Initialization

At initialization, each creature or plant has a random timer attached to it so they don't all pop and depop at the same time at midnight.

### Scale

2 arbitrary scales are used: very dezoomed or normal (medium) zoom map size. It's the size of the screen with a given zoom, ok it's vague but it may be tuned later. Define it such as normal zoom is about 4* the size of very dezoomed size.

## Meat depop
All dead animals depop after 24h.

## Seed repop
Seed pop every 24h with a low probability, say around 2-3 seeds on a full screen with medium zoom. If the density is met already, they don't pop further.

## Plants repop

### Bushes

The bushes stay where there are and the leaves repop. 

Bush leaves repop: each branch repops 3 lost leaves every 24h.

### Rosette repop

The daisies and dandelions pass and pop elswhere.

Daisy and dandelions have 3 stages:
- cotyledons : 2 days
- small rosette: 2 days
- large rosette: 2 days
- flower: it's the only stage that the user can interact with it. It remains until all leaves disappear.

If it losts all leaves (caterpillar or mushroom), it disappears. All aphids are lost.

The cotyledon stage pop is the same strategy as the seeds: 4-5 plants (of any rosette species) on a medium zoom map size, if the density (of rosette of any stage) is met already, they don't pop further.

## Anthill decline

If the colony collapse, the anthill fades as such:
- after 24h a room has not been visited by a single ant, it de-specializes. It can be re-specialized by "building" over it.
- after 24h, it collapses but remains as a "work to do" with a progression bar at 0.
- ater 24h, it disappears completely.
- a corridor that connects to a room that has disappeared then vanhsishes in 24.

At the end of the day, the first room after an (dark and / amazon ant) entrance always remains and turns into a spider lair. 24 hours later, it has 1/3 chances of being occupied by a spider, otherwise, occupied with woodlouse depending on the room size.

## Fungus repop

Only cordyceps is concerned. Any dark ant worker has 1 chance over 2000 to turn into a cordyceps every 24h. We can tune that later.

## Creatures repop

### Farmed insects

Aphids and mealybugs don't repop. They only pop with new players.

### Plant intruders

Ladybird, caterpillars and praying mantis pop in plants, the first 2 as eggs.

- ladybird: egg pop with a proba 1/10
- caterpillars: egg pop with a proba 1/10
- praying mantis: pop as an adult with a proba 1/20

The adult butterfly wanders for 2 days and depops.
The adult caterpillars goes from plant to plant killing all aphids and depops after 2 days.
The praying mantis depops after 2 days.

### Grass insects

Groups of firebug, grasshoppers, and antlion, each pop so that there is a optimal number.

In an very unzoomed map, there should be 1 grasshopper, 2 groups of firebug, and about 5 antlions.

This is about 1 antlion in a normally zoomed map to compare with the rosette flower poping strategy.

Antlions are randomly depoped and repoped every 6 days.

grasshopper pop every week, if the density is too low.

Firebugs groups pop about 1 per group (random size, 3/6 proba of being big, 2/6 of being juvenile and 1/6 of being baby) every 24h, so the group recomposes slowly.

### Ground insects

We already discussed spider and woolouse.

### silverfish

To keep going with the "dezoomed density", there should be about 2 silverfishes on the unzoom map. They repop every 24 hours.

### springtails

Springtails only pop in dark ant and amazon anthill rooms. The optimal density is about 1 in a small room, 2 in a medium one, 3 in a big one. They wander across rooms and corridors but never get out.

They pop at 1 every 3 days in all rooms.