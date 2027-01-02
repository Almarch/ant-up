# Interface

It stays minimal: a status bar, a few round buttons, **no text of help, no tooltip at the bottom, no name over the plants**. An order that is impossible is ignored, and a red ring
shows where it was given.

## Selection

- One unit is selected at a time, and shown by a pale ring.
- **To deselect**: the large X in a circle at the bottom of the screen, Escape, or a click on the ant itself. There is no double click.
- **The view follows the selected ant** through any opening, from the garden to a plant or a floor. Everything happens in one tab.
- The page tells the server who is selected at each poll. An ant that is no longer selected carries on alone within 3 s.
- **A selected ant walks <b data-p="selection.speed_factor">1.5</b> times faster**, whatever its caste and whatever it does, as long as it is selected. It changes pace at once, even halfway.
- **Shortcuts**: Ctrl + a digit from 0 to 9 gives that digit to the selected ant; the digit alone selects it again, in any map, and the view goes there. With no ant selected, Ctrl + a digit selects
  too. A digit belongs to one ant, an ant has one digit, shown beside it. They are stored in the database (`Unit.shortcut`), and go with the ant when it dies. What counts is the place of the key:
  no Shift is needed on a French keyboard, and the numeric pad works too.

## Friend or foe

As soon as ants of two colonies are on the screen, **a green disc floats over each of yours, a red triangle over each of the others**, slaves included: they belong to whoever raised them. Nothing otherwise.
The marks have the same size at any zoom, and differ by their shape as well as their colour.

## Mouse

Left click goes and collects, right click acts.

| Gesture | With an ant selected | With none |
| --- | --- | --- |
| Left click the ground | go there | – |
| Left click an ant | select it; the selected one is deselected | select it |
| Left click an opening | go through it | – |
| Left click a plant | go under it, or climb by its middle | look inside |
| Left click an aphid | collect its ripe drop | – |
| Left click a heap of loose earth | dig there | – |
| Right click a seed, brood of any faction, an aphid, a loose piece | pick it up | – |
| Right click the brood of thief ants, with another species | [destroy it](factions.md#raids) | – |
| Right click anywhere, once loaded | drop it there | – |
| Right click a leaf | cut a piece | – |
| Right click an enemy, a dead insect | attack it, carve it | – |
| Right click a seed in the mill | grind it (majors) | – |
| Right click the floor of a granary of others | steal a crumb ([thief ants](factions.md#their-economy)) | – |
| Right click a honeypot, the queen, a worker that hangs | give the honeydew | – |
| Drag, wheel | move the view, zoom | the same |
| Space | centre the view on it, at the same zoom | – |
| Escape | deselect, or put a tool away | leave a plant |

- **Openings are only crossed on request.** Walking over one is not enough.
- A click away from any floor sends the ant to the closest reachable spot.
- Whatever lies on a dead insect or a dead ant is clicked first: brood among the corpses of a raid stays easy to grab.
- One object per ant, held in the mandibles; it follows its carrier through the openings. If two ants want the same object, the first to arrive gets it.
- Workers and majors pick up seeds, brood, aphids of any age and loose pieces, and cut leaves. **Queens pick up any brood, anywhere**, and aphids of any age, or root mealybugs for thief ants. Honeypots and winged ants carry nothing.
  [Amazons](factions.md#amazons) only brood and pieces of insects: for them, the page only offers what they can do.
- The wheel zooms in up to 12 times, close enough to play thief ants.
- A bush turns see-through when it hides the selected ant, and gradually when zooming in (from zoom 0.8 to 1.2), so that nothing gets lost underneath. From zoom 1, a click on a bush
  sends the ant under it, and a click on its middle makes it climb; further away, the whole bush does.

## Fingers

The same page, in the browser of a phone or a tablet. **Nothing is added for the mouse**: what follows only shows for fingers (`pointer: coarse`), and on small screens (760 px wide or 500 px high at most).

- **A touch is a left click.** What is under a finger is looked for a little further around than under a pointer.
- **The target is the right click**, whatever it does: grab, drop, attack, carve, cut, dig. It sits beside the X as long as an ant is selected: both are large, in the lower third of the screen, where the thumb falls. Press it, and the next touch acts; it then goes off, so that no leaf is cut by mistake.
  Where there is nothing to act on, a red ring shows, and it stays on.
- **A long press** (450 ms) acts at once, without the target.
- One finger moves the view, two fingers zoom. With a tool, one finger moves the sketch, two fingers the map, and the target turns into an arrow that takes the last bend back.
- **An eye** comes beside the X when the selected ant is out of sight, and brings the view back to it. There are no shortcuts with digits.

On a small screen, each button keeps its place, and **the floors are folded too**, behind the current one. A cross at the end of the row of tools folds them.
The status bar shrinks as much as needed to stay clear of the floors, however large the stocks. The first screen spreads over the whole height, with the two links at the very bottom; the heads stand in a pyramid from 620 px high, in a row below, the dark ant first. A first touch on a head tells about the species, and a button starts the game.

## Status bar

Five icons sum up the colony, without any limit.

| Icon | Stock |
| --- | --- |
| yellow drop | sugar |
| piece of insect, as carved from prey: three grey rings | proteins |
| ant head | adult ants |
| egg and larva | brood of every stage |
| crown with a small ruby | [royals](colony.md#royals): the queen, and the winged ants that are in the princely chamber; **for thief ants, the number of queens**, without any quota |

Thief ants count sugar and proteins with one decimal. A stock turns red at zero; the crown also does when the colony [lacks winged ants](colony.md#when-they-are-missing).

**Without any royal, the colony is [lost](players.md#how-it-ends)**, and the page goes back to the [first screen](players.md#the-first-screen).

## Buttons

| Button | What it does |
| --- | --- |
| A meadow with a flower, then −1, −2, −3 on darker and darker earth, one above the other at the top right | switch between the garden and the floors |
| An ant looking up at a red question mark | selects a worker or a major at rest (no quest, no order, no load), wherever it is, and goes to it. Again for the next one. Hidden while there is none |
| The queen from the side, looking at her egg | selects the queen, and goes to her. Again for the next one, if there are several |
| An open book, with an ant on its page, at the bottom right | opens the wiki in a tab beside the game |
| A shovel, underground | unfolds the four building tools. Green while one is held: it then puts it away |
| The same shovel, first of the four | builds a room, or changes the use of one |
| A dotted path | digs a gallery |
| Steps with an arrow | builds stairs, up or down. The only building button in the garden, where they [only go down](anthill.md#digging-from-the-garden) |
| A heap with an arrow | fills in a room or a gallery |
| An egg with its dark spot, under the shovel or the stairs | opens the panel of the selected queen. Red when she lacks winged ants |
| The large X at the bottom | deselects the ant, or puts the tool away |

**Tools and sliders stay folded** until their button is pressed, one at a time. A tool chosen, or a click on the map, folds them again. The floors always show, but on [small screens](#fingers).

**The queen's panel** opens with the egg: eggs, majors. It says in red when she is stuck: full room, or missing winged ants. See [Laying](colony.md#laying). Amazons have no slider for majors, and that of thief ants sets the share of queens.

## Development tools

**Off by default**, on the server too: `DEV_TOOLS = True` in `config/settings.py` brings them back. A menu of their own, "Dev", stands at the top centre.

- **No fog**: shows the whole garden, and underground every room, spiders included. What it shows is not explored for all that.
- **+1 min, +1 hour, +1 day**: **the game runs by itself through that time, then hands back**. The ant is let go, and no command works meanwhile: one watches, behind a bar that shows how far it is.
  - Nothing is estimated: ants harvest, dig, carry, give up, recruit; brood grows, insects breed, fights are fought.
  - Ants at work act every second, as usual, and so does any fight. Meetings and accounts only come every <b data-p="clock.skip_step_seconds.meetings">20</b> s, strolls every
    <b data-p="clock.skip_step_seconds.strolls">60</b> s: this is what makes it fast.
  - "Stop here", or Escape, hands back at once, with the time that has passed so far.

## Starting the game

| Command | What it does |
| --- | --- |
| `make run`, `make run port=8001` | goes on with the current world, or makes one if there is none; the [first screen](players.md#the-first-screen) is at `http://localhost:8000`. It opens no browser |
| `make reset` | makes a new world, drawn at random |
| `make showroom` | starts in the show room, a small world where nobody lands: its colony opens with the token `showroom` |
| `make token sp=dark` | prints a [token](players.md#tokens) that starts a game with `dark`, `amazon` or `thief`, even in a full garden |

A world that is replaced is kept in `db.sqlite3.before-reset`, until the next reset.
