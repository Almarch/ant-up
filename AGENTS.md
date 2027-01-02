# Instructions for agents

## Working rules

- Discuss in French, develop in English: code, comments, docs and in-game text.
- Do not overthink. On an ambiguity, take a decision, say it out loud, and stick to it.
- Stay within the agreed scope. Report anything else you notice instead of fixing it.
- Never run a git command that modifies anything, install a package, or erase a database
  that may hold a real game, without explicit approval.

## Where things are

| Need | File |
| --- | --- |
| Specifications | [spec/](spec/README.md), by theme: every rule, number, special case. Rules that were dropped are in [decisions](spec/decisions.md) |
| Wiki for players | [doc/](doc/index.html). Friendly, short, without any hidden note: see [its rules](spec/wiki.md) |
| Art direction | [spec/art.md](spec/art.md) |
| Numbers to tune | [params.json](params.json) |
| Version, written nowhere else | [game/_version.py](game/_version.py) |
| Architecture, constraints | [spec/architecture.md](spec/architecture.md) |
| Relational model | [spec/database.md](spec/database.md), generated |
| Upcoming work | [spec/roadmap.md](spec/roadmap.md) |

Keep these documents and the [README](README.md) up to date **in the same change** as the code.
In the specifications, a number of `params.json` is written `<b data-p="units.worker.speed">85</b>`. `python manage.py build_wiki` updates
them, with the diagrams of the database and the drawings that the wiki takes from the game. Run it after a change of `params.json`, of the models or of a
drawing: a test checks it.

## Before you change something

- Every behaviour must respect the three golden rules of [the specifications](spec/README.md#the-three-golden-rules).
- The server is authoritative: rules live in `game/world.py`, `game/economy.py`, `game/wildlife.py` and `game/collective.py`,
  shapes and path finding in `game/geometry.py`, and what is computed for thousands of ants in `game/engine.cpp`, which knows no rule. Numbers go to `params.json`, never in the code. The browser only draws and sends orders.
- The exterior and the interior share one coordinate system. Never move one end of an
  opening without the other.
- After a change of the models, run `makemigrations game -n what_it_does` and commit the new file. Never touch the migrations that are already there: the online game keeps its world from one version to the next.
- Read [the art direction](spec/art.md) before drawing.
- Do not paste photographs into the game: draw.

## Check your work

```sh
P="$(conda info --base)/envs/ants/bin/python"
$P manage.py test
$P manage.py makemigrations --check --dry-run
```

Tests do not cover the rendering. After a visual change, look at the exterior, the interior
and a plant in a real browser, zoomed in and out, with the console open.
