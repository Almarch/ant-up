<h1 align="center"><img src="doc/logo_head.webp" alt="Ant up!" width="420"></h1>

An ant colony game played in the browser, served by Django: [ant-up.fr](https://ant-up.fr).

The basic species is the dark ant, inspired by *Lasius niger* and a few others; amazon ants and thief ants can be played too. Your colony lives across several maps, visited one at a time:

- **Exterior**: the garden seen from above, with bushes, rocks, seeds, burrows, and the deadly sand pits of antlions.
- **Interior**: the anthill, right below the garden. An opening at some place above
  leads to the very same place below. Spiders nest underground, far from the colony. Rooms without any of your ants stay dark.
- **Plants**: every bush, daisy and dandelion is a world of its own, for the aphids you bring there. Ladybirds and caterpillars come too, and some bushes belong to a praying mantis.

The game starts with a single queen, holding a baby aphid, in a vast garden. Lead her into a burrow: she founds her anthill
in an (hopefully) abandonned lair. Or play the other side: an amazon, or a thief ant.

## Play alone, on your computer

You need [conda](https://conda-forge.org/download/), `make` and a C++ compiler: `sudo apt install build-essential` on Ubuntu or Debian, `xcode-select --install` on a Mac. About ten simulated colonies share the garden with yours.

```sh
git clone https://github.com/almarch/ant-up.git && cd ant-up
conda env create -f environment.yml   # once
make run                              # or make run port=8001. The first time, it compiles the engine: a few seconds
```

Then open http://localhost:8000, and choose a species.

- **Stop**: Ctrl + C in the terminal. The world is saved, and time stands still until the next start: nobody starves, and the days away do not count.
  Closing the tab is not enough: the world goes on without you as long as the server runs.
- **Go on**: `make run` again. The same browser finds your colony by itself; another one asks for the token you were given at the start. It is never shown again, so keep it.
- **Start over**: stop, then `make reset`. It draws a new world, and starts it. The old one is kept in `db.sqlite3.before-reset`, until the next reset:
  to get it back, stop the game and rename that file to `db.sqlite3`.
- **No place left for an amazon or a thief ant?** `make token sp=amazon` (or `thief`, or `dark`) prints a token that starts a game anyway: paste it on the first screen.

If you lose your last royal, or stay away for 3 days while the server runs, the colony is lost: choose a species again, in the same world.

## How to play

- **Click an ant** to select it, then **click where it should go**.
- **Click an opening** (burrow, bush, foot of a stem) to send the selected ant through.
- **Click a bush** with no ant selected to look inside.
- **Drag** to move the view, **wheel** to zoom, **Space** to centre on the selected ant, **Escape** to deselect. Bushes turn
  see-through when zoomed in; an ant can then be sent under them, and climbs by the middle.
- With a worker or a major selected, **right click a seed, an egg, a larva, a cocoon or an
  aphid** to pick it up, then **right click anywhere** to drop it. Brood belongs to the last ant that touched it: steal that of others.
- **Click an aphid with a drop of honeydew** to collect it (10 at most). **Right click a honeypot** to
  give it.
- **Right click a leaf** to cut a piece of it. Drop leaves in the fungus garden, seeds in the mill.
- **Right click an insect** to attack it, then to carve it, dead ants included: its proteins are carried one by one to the granary. Start with
  springtails and small woodlice; a ladybird takes 4 or 5 workers, a spider nearly the whole colony.
- In the garden, **the steps** build stairs down, anywhere: place them, then click their heap of earth with a worker selected.
- Underground, the shovel unfolds four buttons: they **build a room, dig a gallery** (one click per bend, double click to end it in the earth), **build stairs and fill in**. Then **click a heap of
  loose earth** with an ant selected to put it to work. A new room is full of rubble, to clear and then to fit out.
- With a major selected, **right click a seed lying in the mill** to have it ground into bread.
- **Select the queen, then press the egg** to choose how often she lays, and how many of her eggs are majors. From 100 ants on, a colony owes **one winged ant per hundred ants**,
  in a princely chamber: otherwise she lays nothing else.
- **Ctrl + a digit** gives that digit to the selected ant; the digit alone selects it again, wherever it is. A selected ant walks 1.5 times faster.
- Underground, **stairs** lead to the next floor, down to −3. **Send a worker onto a stalactite** of the honeypot hall: the first ant that
  feeds it turns it into a honeypot.
- **The crown counts your royals**: the queen, and the winged ants in the princely chamber. Without any, you lose your colony.
- The garden is hidden by a **fog of war**: only your ants clear it.
- **Dev**, at the top centre, holds the development tools, once `DEV_TOOLS` is `True` in `config/settings.py`: **No fog** lifts it, **+1 min**, **+1 hour** and **+1 day** let the game run by itself through that time.
- **The large X**, at the bottom, deselects the ant; so do Escape and a click on the ant itself. It then carries on alone with what
  you showed it.
- **The ant with a red question mark** selects a worker or a major at rest, wherever it is; press again for the next one.
- **The queen with an egg**, next to it, selects the queen and goes to her. **The open book**, at the bottom right, opens the wiki.

The view follows the selected ant when it goes through an opening. The round buttons on the right switch
between the garden and the three floors, and **Escape** leaves a plant.

## Deploy

On a server with Docker and `make`, whose ports 80 and 443 are open and to which the domain points:

```sh
git clone https://github.com/almarch/ant-up.git && cd ant-up/deploy
# the domain, ant-up.fr, is at the top of compose.yml
make .env     # once: then add TURNSTILE_SITE_KEY=… and TURNSTILE_SECRET=… in there, from Cloudflare, to keep robots away
make cert     # once: the certificate, renewed by itself afterwards
make up
```

Then `make update` for the last release, `make check` to see who plays, `make token sp=dark` for a [magic token](spec/players.md#tokens), `make backup` and `make logs`.

All players share one garden, drawn at random: 20 colonies at most, and one parasite for four colonies of dark ants. Simulated players make up for the missing ones, so that there are always 10.

## Develop

`make showroom` starts in a small world with every room, caste and insect: its token is `showroom`. As with `make reset`, the world it replaces is kept in `db.sqlite3.before-reset`.

## Documentation

- [doc/](doc/index.html): the wiki, for players. The open book opens it from the game, but it stands alone: open `doc/index.html` in a browser
- [spec/](spec/README.md): the specifications, for those who make the game. Every rule and number, art direction, architecture, database, roadmap
- [params.json](params.json): every number to tune; saving it restarts the server
- [AGENTS.md](AGENTS.md): instructions for coding agents
