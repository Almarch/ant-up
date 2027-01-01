# Specifications

Everything the game does, and why it looks and feels as it does. These pages are for those who make the game; players read [the wiki](../doc/index.html).

| Theme | What is in there |
| --- | --- |
| [World](world.md) | maps, how a game starts, what the garden holds, fog of war, time |
| [Colony](colony.md) | castes, queens, brood, laying, winged ants and the princely chamber, honeypots, how ants walk |
| [Factions](factions.md) | who belongs to whom, raids, amazons, thief ants |
| [Collective intelligence](intelligence.md) | the three golden rules, quests, neutral tasks, recruiting, trophallaxis |
| [Economy](economy.md) | sugar, proteins, honeydew, aphids, mill, fungus, hunger, stores |
| [Anthill](anthill.md) | rooms, floors, founding, right of way, building, digging, filling in |
| [Combat](combat.md) | life, blows, places, who attacks whom, healing, dead insects |
| [Creatures](creatures.md) | every wild insect: numbers, cycle, behaviour |
| [Population](population.md) | how the world renews itself: densities, what comes back, what leaves, how an empty anthill falls into ruin |
| [Plants](plants.md) | bushes, rosettes, leaves, seeds |
| [Players](players.md) | the first screen, places, tokens, where a colony starts and how it is lost |
| [Simulated players](ai.md) | colonies led by an AI: what it knows, what it builds, where it stops |
| [Interface](interface.md) | selection, mouse, buttons, icons, view, development tools, `run.sh` |
| [Art direction](art.md) | what things look like, scale, light |
| [Architecture](architecture.md) | constraints, server, client, performance, tests |
| [Database](database.md) | the relational model, drawn from the Django models |
| [The wiki](wiki.md) | who it is for, its tone, its illustrations, how it is built |
| [Decisions](decisions.md) | rules that were changed or dropped, so that nobody brings them back by mistake |
| [Roadmap](roadmap.md) | what to watch in play, what comes later |

## The game in a few lines

An ant colony game played in the browser. The player leads one queen, then a few ants, by example; the colony does the rest.
It is a client - server game: up to 20 colonies, players and AIs, share one garden.

## The three golden rules

Every behaviour of the game follows from them.

1. **Exploration**: only the player explores, human or [simulated](ai.md). The collective intelligence never explores by itself.
2. **Example**: the collective intelligence follows the player by example. Once an exploration is started, other ants may follow the example.
3. **Chance**: ants are never fully predictable. They sometimes stop working, or go about something else.

Together they give the game a **Brownian motion** of its own, unique as gameplay. Details in [Collective intelligence](intelligence.md).

## How to keep these pages

- They change **in the same change** as the code. When the code and the specs disagree, one of the two is a bug.
- A number that can be tuned is a setting of [params.json](../params.json), which wins over the text. It is written
  `<b data-p="units.worker.speed">85</b>` (`data-as="%"` for a share): `python manage.py build_wiki` updates these numbers and the diagrams of
  [Database](database.md), and a test checks that it was done.
- Distances are in pixels of the world (px): a worker is about 45 px long.
