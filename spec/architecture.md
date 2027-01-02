# Architecture

A server that decides, a browser that draws, and nothing in between.

## Constraints

- Python 3.13, Django 6.1, SQLite, in the `ants` conda environment (`environment.yml`).
- No other dependency but a C++ compiler, for [the engine](#the-engine): vanilla ES modules and canvas 2D, no build step for the page, no external request.
- Up to 20 colonies in one world, each led by who holds its [token](players.md#tokens). The development server only listens on `localhost`.
- Code, comments, docs and in-game text are in English.

## Architecture

```
browser tab ── GET  /api/instances/<id>/state/  (every 400 ms) ──► views ──► world.visit
            ── POST /api/units/<id>/order/                      ──► views ──► world.order
            ── POST /api/units/<id>/laying/                     ──► views ──► world.set_laying
            ── POST /api/units/<id>/shortcut/                   ──► views ──► world.set_shortcut
            ── POST /api/plans/                                 ──► views ──► world.sketch
            ── POST /api/skip/                                  ──► views ──► world.skip
            ── GET  /api/instances/<id>/underground/            ──► rooms and galleries in sight
```

**The server is authoritative.** An order is stored once, as a dated path (`path`, `path_speed`, `departed_at`, `arrives_at`), with what to do on arrival (`destination`, or `action` and its target). Every tab replays the same path on the server's clock, so all clients agree and motion stays smooth between two polls. `world.visit` brings the world up to date whenever a tab asks for the state, and a thread does it about every second when none does (`world.go_on`, started by `config/wsgi.py`), by steps of one second at most 40 at a time, and not twice within 0.35 s however many tabs ask. In a large world this wait grows up to a second (three times what the last step took): a step costs the same however short it is. `world.advance` settles the economy, what came due (arrivals, thoughts of idle units), then the meetings.

`world.skip` runs the same engine through some time at once, when `DEV_TOOLS` is on (`config/settings.py`): units at work (`BUSY`) act every second, the rest by longer steps (`clock.skip_step_seconds`). Steps of a minute for everybody were tried: collectors brought nothing back. The page asks for one minute at a time, as requests are answered one at a time.

**All dates are in game time**, kept by the single `Clock` row. It stands still while the server is stopped, and runs `clock.speed` times faster than real time. On a desktop computer, a step costs about 0.08 s with twenty colonies of 100 ants, 0.15 to 0.25 s with twenty of 250, and 0.35 s (0.65 s at worst) with twenty of 500 or ten of 1000, AIs included. Each page that looks at the garden adds 6 to 9 ms to every poll. `clock.speed` must leave time for all that.

**The world lives in memory** (`memory.py`). Units, items and quests are read once, then `Unit.objects.filter(...)` and the like are answered without SQL. The database is where they are saved: every `clock.save_every_seconds`, and when the server stops. A server that is killed loses that much.

- Code is written as if everything were in the database. A query that is too clever for the memory goes to SQL, once what changed has been saved: correct, but slow. Keep such queries out of `world.advance`.
- The other tables stay in SQL, but what is read at each step is kept until one of them is written: `memory.find` for a row, `memory.kept` for anything worked out from some tables. Do not change what they return without saving it.
- Any SQL of the server that mentions these tables is noticed, and so is another world put in the database (`make reset`). Rows changed by hand from outside are not: stop the server first.
- **A single process** holds the world: never run two servers on the same database. Requests take turns, in the order they came (`one_at_a_time`).
- `ANTS_CHECK=1 python manage.py test` compares each answer of the memory with that of the database.

**Only what changed is sent.** A page gives its random number (`page`) and the number of the last answer it received (`got`). The server remembers what it sent last to each page, and answers with the units and items that differ (`units`, `items`) and those that left (`gone`), or with `now` alone when nothing happened. When an answer was lost, or the server has started again, the state is `whole`.

### The engine

`game/engine.cpp` computes what is asked for thousands of ants at each step: where they are, in which room or gallery, who is close to whom, who meets whom in a gallery, what a colony sees. Everything else stays in Python and in the ORM.

- **It knows no rule and remembers nothing** from one step to the next: Python gives it units, rooms and lines, and reads its answers. There is a single truth, the world in memory.
- **It gives exactly what plain Python would**, to the last bit: a change there must leave the same world from the same seed.
- **`manage.py` compiles it** at each start if its source has changed (`build.py`): nothing to remember, for `make run` as for the tests. It only needs a C++ compiler, and no library. The result, `game/_engine.*`, is not committed.
- The image of Docker is made in two stages: the compiler stays in the first one.
- Worth moving there: a loop over many units, whole. Calling it once for each small thing gains little.

### Server (`game/`)

| File | Role |
| --- | --- |
| `models.py` | the tables: see [Database](database.md) |
| `engine.cpp` | the heavy computing, in C++: see [The engine](#the-engine). `build.py` compiles it |
| `geometry.py` | shapes of rooms, galleries and branches; path finding |
| `memory.py` | the world in memory, its saves, and the turns of the requests |
| `world.py` | clock, orders, arrivals, portals |
| `collective.py` | what units do alone: strolls, quests, recruiting, trophallaxis |
| `ai.py` | simulated players: every few seconds, each looks at its colony as a whole (`Mind`), and gives examples and plans. Its errands live in memory only |
| `combat.py` | fights: places, blows, flight, calls for help |
| `traffic.py` | who gives way to a major in a gallery: at each step, after the fights and the meetings |
| `building.py` | sketches, digging, and what the colony sees underground |
| `wildlife.py` | how wild insects appear, grow, change shape, eat and fly; antlions; zombie fungus |
| `population.py` | what comes back, what leaves, ruins |
| `economy.py` | honeydew, leaves, stocks, mill, fungus, laying, brood, winged ants, hunger |
| `fog.py` | what the player has seen of the garden |
| `moves.py` | reaching a target, travelling between instances |
| `params.py` | loads `params.json` |
| `serializers.py` | static layout (embedded in the page) and live state |
| `views.py` | pages and JSON API; the first screen and the tokens; `current_player` tells whose token the browser holds, and answers 403 to anybody else |
| `management/commands/new_world.py` | builds a new random world, where the first AIs land (`--if-empty`, `--reset`) |
| `players.py` | places, tokens, arrivals, and how a colony is lost |
| `humans.py` | keeps robots out, with Turnstile, before a colony starts |
| `management/commands/magic_token.py` | writes a [magic token](players.md#tokens) (`make token`). It only adds a row (`Magic`): units live in the memory of the server, where no other process can add a queen |
| `management/commands/check_players.py`, `backup.py` | for whoever looks after the server: the list of the colonies, and a copy of the database while the game goes on |
| `management/commands/seed_showroom.py` | what it derives from: the show room, a small world for tests and development |

Path finding, by kind of instance:

- **Interior**: elliptic floors (`Zone`) linked by gallery polylines, and Dijkstra in between. Props are elliptic footprints (`PROPS`) with stakes planted around them: a zone links the stakes and openings in plain sight of each other. Rooms flagged `side_view` are a closed line along their walls.
- **Plant**: the same network, made only of lines (stem, branches, and large leaves of a rosette).
- **Floors**: `Instance.level` is 1 for plants, 0 for the garden, and −1 to −3 underground. Stairs are a room on each floor (`building.twin`), linked by two portals. `moves.way_to` finds the openings to cross, through any number of floors.
- **Exterior**: one large zone (`Field`) whose props are the rocks; bushes are walked under. A route only links the rocks close to it (`Garden`), and the pits of antlions that the ant notices, drawn at random for each route. `wildlife.trap` looks at the way walked since the last step.

A carried `Unit` or `Item` points to its `carrier`; its own position is stale until it is dropped, and clients draw it in the carrier's mandibles. Its `instance` does follow the carrier. Abilities are data on `UnitType` (`can_carry`, `carriable`); speeds come from `params.json`.

- **Honeydew** is computed on read from `drop`, `drop_at` and `drop_rate`. `economy.share_out` must be called whenever an aphid or a leaf of a branch comes or goes.
- **`Unit.grows_at`** is the next stage of an aphid, or the next birth of an adult (`economy.age_aphids`).
- **Growing insects**: `Unit.food` counts the meals, and `Unit.grown` turns it into size, life, bite and proteins (`growth` in `params.json`). For them, `grows_at` is the next stage, or the departure of a butterfly; `leaves_at` is that of a ladybird or a mantis.
- **`Unit.flies`**: out of reach, over everything. Reset on landing in a plant.
- **`Unit.owner`** is the faction. `world.take` and `collective.end_trophallaxis` change that of brood. `Player.ai` tells who is led by an AI, from the start or since `players.keep` took the colony from its player.
- **`Plant.kind`** is bush, daisy or dandelion. A rosette has no portal before `flowers_at`: `wildlife.open_plants` are those that can be climbed. In a rosette, the stem is the only branch that counts, and the leaves belong to it.
- **Quests** are planned one step at a time by `collective.work`, from where the ant is and what it holds: nothing to remember, so any interruption is harmless. Recruits share the same `Quest` row.
- **Meetings** park the current order in `Unit.pending`, resumed by `collective.resume`.
- **Selection**: the page sends the selected unit at each poll, which holds it for 3 s (`held_until`). `Unit.follow` makes a selected ant faster, and `Unit.change_pace` corrects a walk under way when it is selected or let go: `spurred` tells which pace is stored.
- **`Unit.room`** is null on the road. It tells who grinds, which honeypots hang, what grows faster.
- **`sha`** is the public id of units and instances. The primary keys never leave the server, except those of items, leaves and portals.
- **Fog of war**: `Exploration` holds one bit per cell of 100 px. `fog.explore` updates it at each step, and the page gets it again when its `version` changes. The server leaves out whoever is out of sight; the page paints the fog. `Player.sees_all` lifts it. It also holds the ids of the rooms and galleries seen once
  underground: `building.watch` tells what ants see, `building.sight` adds the lifted fog, and `building.remembered` all that is known, which the page paints in grey.
- **`Unit.hangs`**: from a stalactite. Any move resets it. A hanging unit never wakes.
- **`Room.size`** is small, medium or big; `RoomType.radii` gives the dimensions. The page and `building.design` name a room to build by both: `nursery_big`.
- **Fights** do not go through arrivals: `combat.advance` moves every fighter at each step. `target_unit` is the enemy, and `idle_until` the time of the next blow. Wounds heal on read (`wounds_at`).
- **Sites**: `Room` and `Tunnel` share `done` and `work` (seconds of labour so far). A `Quest` of kind `dig` points to one of them. A gallery is a stored polyline, cut in two at a `crossing` when another one starts from its middle, or when stairs open there. A dead end is a `crossing` with a single gallery. While it is dug, it has a dead end on each side (`work`, `far_work`; `Quest.far` tells the end), whose lengths (`Tunnel.ways`) are measured from wall to wall. A room is first cleared (`Room.cavity` swells from its `mouth`), then `hollow` and fitted out, then `done`. A `filling` site is one that was just dug, whose work goes down to nothing; `building.settle` closes it.
- **Ruins**: `visited_at` of rooms and galleries is written once an hour (`population.decay`), null for what does not age. A room that lost its use is `hollow` but not `done`; one that fell in has no `work` left.
- **The garden changes**: `garden` in the state tells when plants, pits or openings did, and the page asks for them again (`/api/instances/<id>/garden/`).
- **Sight** is computed by `building.sight` at each poll: units, items and rooms that are not seen never reach the browser.

Networks are cached per process and per instance id; `geometry.forget()` clears them when something is dug. Changing rocks or branches by hand while the server runs requires a restart.

### Client (`game/static/game/js/`)

| File | Role |
| --- | --- |
| `main.js` | polling, orders, camera, input, frame loop |
| `crowd.js` | how bodies step aside, jostle and roll. In the page only |
| `ants.js`, `critters.js`, `insects.js` | ants; brood, aphids, spider; garden insects |
| `plants.js`, `garden.js`, `seeds.js` | leaves, bushes and inside of plants; ground; seeds and husks |
| `units.js` | picks the drawing of any unit or item; the wiki uses it too |
| `anthill.js` | carved rooms, galleries and their decor |
| `fungus.js` + `css/fungus.css` | the fungus, a DOM element styled in CSS with an SVG grain filter |
| `util.js` | seeded random generator, shaded ellipsoid (`ball`), limbs, paths |

Three layers share one camera: `#ground` (canvas, redrawn only when the camera moves), `#props` (DOM, the CSS fungus), `#stage` (canvas, units, redrawn every frame).

The garden is painted by tiles of 1000 px, a few per frame, in two sizes; the least recently seen are dropped. Each nest is carved into its own canvas, then masked to what is in sight.

Other heavy scenery is rendered once into off-screen canvases. Apply `ctx.filter` to a whole layer, never shape by shape: blurring leaves one by one made a plant take 12 s to open.

Scenery is drawn from integer seeds stored in the database, so it is the same everywhere. Shapes that matter to movement (outlines, props, galleries, stalactites, branches) are computed by the server and sent to the client: never compute them twice.

`window.ants` exposes `camera`, `units` and `frameRegion` for debugging.

### Wiki and specifications

The wiki (`doc/`) is a static site that stands alone: see [The wiki](wiki.md). `management/commands/build_wiki.py` writes what it takes from the game, the numbers of the wiki and of the specifications, and the diagrams of [Database](database.md).

## Known limits

- Ten colonies of 1000 ants fill about three quarters of one processor core, which is all that a Python process uses.
- Units do not avoid each other.

## Toward deployment

On a server with Docker and `make`, whose ports 80 and 443 are open and to which the domain points:

```sh
git clone https://github.com/Almarch/ant-up.git && cd ant-up/deploy
# the domain, ant-up.fr, is at the top of compose.yml
make .env     # once: then add TURNSTILE_SITE_KEY=… and TURNSTILE_SECRET=… in there, from Cloudflare, to keep robots away
make cert     # once: the certificate, renewed by itself afterwards
make up
```

Then `make update` for the last release, `make check` to see who plays, `make token sp=dark` for a [magic token](players.md#tokens), `make backup` and `make logs`.

- `config/settings.py` is made for development, and reads `DEBUG`, `SECRET_KEY`, `HOSTS` (separated by commas) and `DATABASE` (path of the file) from the environment. The `Dockerfile` sets `DEBUG=0`: the server then refuses to start without a `SECRET_KEY`.
- The image runs gunicorn with one worker, and keeps the world in the volume `/data`. Without `DEBUG`, Django serves the static files itself (`config/urls.py`).
- **Continuous integration** (`.github/workflows/ci.yml`): every pull request to `main` runs the tests, looks for a missing migration and builds the image.
- **Releases** (`release.yml`): a push to `main` with a new number in `game/_version.py` publishes the image to `ghcr.io/almarch/ant-up`, then creates the tag and the GitHub release, which Zenodo archives with `.zenodo.json`. The wiki goes to GitHub Pages.
- The world lives in the memory of one process: there can only be one server, with a single worker.
- Without `DEBUG`, the cookies are marked `Secure`: the game has to be behind HTTPS.
- **`deploy/`** holds all that the server needs: `compose.yml` (the published image, nginx, certbot), `nginx.conf` and a `Makefile`, that only calls Docker and the commands of Django. The `Makefile` at the root is for development. Nginx is the only one in sight. It caches the files, so that they do not wait for the world, and limits each address to 30 requests per second and 2 new colonies per minute, after a burst of 3.
- **The certificate** comes from Let's Encrypt. Certbot looks twice a day whether it has to be renewed; nginx passes the questions of Let's Encrypt on to it, and reads the certificate again twice a day.

## Tests

`python manage.py test` covers the show room, the superimposed openings, path finding, orders, carrying, fights, building, sight, the economy, the brood, quests, meetings, wild insects, rosettes, the clock, the HTTP API, players and their tokens, factions, amazons, winged ants, and what `build_wiki` writes. Rendering is checked by eye: after a visual change, look at the garden, the anthill and a plant in a real browser, zoomed in and out, with the console open.
