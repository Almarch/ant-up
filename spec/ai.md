# Simulated players

An AI plays like a human: it leads a colony of its own, from a lone queen to a stable anthill. It is not to be mistaken for the [collective intelligence](intelligence.md), which is what the ants of
any colony do by themselves. The code is in `game/ai.py`.

- **Dark ants only**: neither amazons nor thief ants. In a colony of amazons that it has taken over, it leads the slaves.
- **It takes over the dark ants of a player who has [lost them](players.md#how-it-ends)**, and runs them until the last ant dies.
- There are always enough AIs for the garden to hold <b data-p="players.least">10</b> colonies: **one that falls is replaced at once**, somewhere else, by a new queen. Its anthill [falls into ruin](population.md#ruins) like any other, and ends up as a lair.

## It does not cheat

- It starts like the player: a queen, a baby aphid, <b data-p="start.sugar">100</b> sugars, <b data-p="start.protein">100</b> proteins, a bush, and three lairs around her.
- It has its own fog, and only goes where its ants have seen something. **It does not know which lair is inhabited**: about one queen out of three dies there.
- It gives the example, sets the pace of its queen and draws plans, under the same rules. Ants then recruit each other, dig, carry and give up as usual.
- It thinks every <b data-p="ai.think_seconds">5</b> s. Its only comfort is to lead an ant through several openings with a single order.

## What it does

1. **The aphid first**: the queen looks for a bush, and leaves it there.
2. **Then a lair**, the closest she has seen. She founds her anthill there and lays at once.
3. **The first proteins come from hunting**: woodlice of the lair, then firebugs, woodlice and caterpillars within <b data-p="ai.hunting_ground">3000</b> px. The first room is a granary, without which nothing can be brought back.
4. **Then it digs**, each room where it [works best](anthill.md#floors):

| Room | From this many ants | Floor |
| --- | --- | --- |
| Small granary | <b data-p="ai.rooms.granary">3</b> | −1 |
| Hatchery, in the lair | <b data-p="ai.rooms.hatchery">6</b> | −1 |
| Small honeypot hall | <b data-p="ai.rooms.honeypot_hall">9</b> | −1 |
| Fungus garden | <b data-p="ai.rooms.fungus_garden">12</b> | −3 |
| Nursery | <b data-p="ai.rooms.nursery">15</b> | −3 |
| Royal chamber | <b data-p="ai.rooms.royal_chamber">20</b> | −2 or −3, at random |
| Mill | <b data-p="ai.rooms.mill">28</b> | −1 |
| Princely chamber | <b data-p="ai.rooms.princely_chamber">34</b> | −2 or −3, at random |
| Big granaries | later, when the others are full | −2 or −3, at random |
| Big honeypot halls, nurseries and hatcheries, exits and stairs | later, as the colony outgrows them | the same as the first ones |

- **Every gallery has one or two bends.** Between two sites, it adds galleries that link rooms in another way: there are about <b data-p="ai.galleries_per_room">1.4</b> per room.
- **The herd** is spread over new branches, and over at least <b data-p="ai.least_bushes">3</b> bushes, so as to outlive a ladybird. Leaves are cut on other bushes, and never below half.
- It carries eggs, larvae and cocoons to the rooms made for them.
- It hunts ladybirds and caterpillars on its plants, and kills its own ants that the zombie fungus has caught.

## A stable colony

- The queen stops laying at <b data-p="ai.population">500</b> ants, brood included, and starts again <b data-p="ai.slack">50</b> below. She also stops whenever proteins would not last until all her brood has grown, or when
  sugar would not last an hour.
- It keeps to its corner: nobody is sent further than <b data-p="ai.territory">6000</b> px from home. It is smaller than what a player may reach, since the server has to bear twenty colonies.
- **It makes no war.** It defends its anthill, as any colony does by itself. Its ants are only warier of [thief ants](factions.md#discretion): they notice <b data-p="thief.noticed_by_ai" data-as="%">33 %</b> of their visits.
- It only uses bushes: daisies and dandelions come and go too fast.
