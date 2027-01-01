# Ant up! 🐜

An ant colony game played in the browser, served by Django: [ant-up.fr](https://ant-up.fr).

The basic species is the dark ant, inspired by *Lasius niger* and a few others; amazon ants and thief ants can be played too. Your colony lives across several maps, visited one at a time:

- **Exterior**: the garden seen from above, with bushes, rocks, seeds, burrows, and the deadly sand pits of antlions.
- **Interior**: the anthill, right below the garden. An opening at some place above
  leads to the very same place below. Spiders nest underground, far from the colony. Rooms without any of your ants stay dark.
- **Plants**: every bush, daisy and dandelion is a world of its own, for the aphids you bring there. Ladybirds and caterpillars come too, and some bushes belong to a praying mantis.

The game starts with a single queen, holding a baby aphid, in a vast garden. Lead her into a burrow: she founds her anthill
in an (hopefully) abandonned lair. Or play the other side: an amazon, or a thief ant.

## Play

```sh
conda env create -f environment.yml   # once
make run                              # or make run port=8001
```

It prepares the database on first launch, and serves the game at http://localhost:8000. **Choose a species, and keep the token you are given**: it is
the only way back to your colony from another browser, and it is never shown again. Stay away for 3 days, or lose your last royal, and the colony is lost.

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
- Underground, four buttons **build a room, dig a gallery** (one click per bend, double click to end it in the earth), **build stairs and fill in**. Then **click a heap of
  loose earth** with an ant selected to put it to work. A new room is full of rubble, to clear and then to fit out.
- With a major selected, **right click a seed lying in the mill** to have it ground into bread.
- **Select the queen** to choose how often she lays, and how many of her eggs are majors. From 100 ants on, a colony owes **one winged ant per hundred ants**,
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

`make reset` makes a new world. For development, `make showroom` starts instead in a small one with every room, caste and insect: its token is `showroom`.
The world it replaces is kept in `db.sqlite3.before-reset`, until the next reset.

`make token sp=dark` (or `amazon`, or `thief`) prints a token that starts a game even when there is no place left: paste it on the first screen.

## Documentation

- [doc/](doc/index.html): the wiki, for players. The open book opens it from the game, but it stands alone: open `doc/index.html` in a browser
- [spec/](spec/README.md): the specifications, for those who make the game. Every rule and number, art direction, architecture, database, roadmap
- [params.json](params.json): every number to tune; saving it restarts the server
- [AGENTS.md](AGENTS.md): instructions for coding agents
