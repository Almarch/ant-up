# The wiki

`doc/`, a static site **for players**. The specifications are for whoever makes the game: the two never mix.

## What it says

- It presents the rules, the creatures, the plants and the mechanisms, by theme, in a menu of sections: Introduction; *How to play* (Controls, Collective intelligence, Combat); *Ant species* (Dark ant,
  Amazon ant, Thief ant); *Your nest* (Economy, Anthill); *Nature* (Creatures, Plants, Fungi); *About* (License).
- **Friendly and short.** No table of stats, no formula, no number unless it helps to play. Captions make one smile or want to play ("Nice sand, isn't it?"), they do not describe the
  picture nor explain the mechanism.
- **No hidden note**: no HTML comment in the pages. What is too technical goes to these specifications.
- The introduction makes one want to start: a queen alone, a baby aphid, a whole world. It does not list the rules.
- The three golden rules are visible, and explained in *Collective intelligence*, right after a trophallaxis between two workers.
- *Ant species* has a page for each [species](colony.md#species): the real ants it comes from, then how it lives in the game. The dark ant is the basic species, and the whole wiki is built around it: the other pages only tell what differs. The amazon ant follows its page section by section, with the same framing: castes, brood, winged ants, then its survival strategy instead of honeypots. It has no *Right of way*, and leaves the mechanics of raids to Combat. The page of the dark ant holds all that is about the colony: castes, the right of way of majors, brood, winged ants, honeypots. That of the thief ant goes castes, brood, mealybug room, survival strategy; it tells the plan, although only the drawings exist.
- *Fungi* takes the point of view of the fungus, as *Creatures* does for the aphids: what it is and how it lives. What the colony gets from it is in *Economy*. It holds the farmed fungus, and the zombie fungus (*Cordyceps*), in two pictures, infected and in bloom.
- **All three species are meant to be played**: no page takes for granted that the player leads dark ants, unless it says so.
- The wiki never tells that amazons live in a given place.
- Nothing tells how to start a game as an amazon: `make` is a tool of the developers, never mentioned to players.
- The license page says kindly, in two lists, what is okay and what is not, without the word "steal", and ends with an invitation to ask.

## Its illustrations

- **They are drawn by the code of the game**, animated, and never copied by hand: when a drawing changes in the game, it changes in the wiki.
- **One idea per picture, and no picture twice.** The same scene does not illustrate two sections.
- They show what the text says: a caterpillar devours leaves, three workers dig a gallery, two files of ants cross on a stem.
- Rooms are inhabited: workers wander, the queen is in her chamber, brood in the rooms made for it, majors grind in the mill.
- Speeds are those of the game.
- Mouse gestures are shown by pictures of a mouse.
- **The logo**: with its head at the top of the menu, where it leads back to the introduction, and in the README; without it as the title of the introduction and of the first screen of the game. Its size is written on the image itself: a browser may still hold the style sheet of the last version. Its head alone is the icon of every page, wiki and game (`favicon.png`). All three are in `doc/`.
- **Computer or phone**: the page of controls has two tabs. The first visit opens that of the device, and the choice holds for the whole wiki: whatever depends on it is written twice, in `on-computer` and `on-phone`.

## How it is built

- It stands alone: open `doc/index.html` in a browser, or put the folder on any web server (each release publishes it on GitHub Pages). The game also serves it at `/doc/`, and the open book of the game
  opens it in a tab.
- `python manage.py build_wiki` copies in there what it takes from the game: `game.js` (the drawing modules in one classic script, since browsers do not load modules from plain files, one medium room
  of each type, and the icons of the page) and `fungus.css`. It also updates the numbers of the pages and of these specifications, and the diagrams of [Database](database.md).
  `make run` does it at each start, and a test checks that it was done.
- `wiki.js` builds the menu, switches between computer and phone, and centres the last row of a gallery when it is not full.
- `scenes.js` draws the creatures, plants and rooms: `data-scene`, `data-item`, `data-plant`, `data-icon` and `data-room` on a figure say what. `INHABITANTS` lists who lives in the rooms. On a narrow page, a scene is seen from further away rather than cut.
  `data-leads` puts a second room at the other end of a gallery. `data-roots` shows the mealybug room. `data-perches` shows two stalactites of the honeypot hall from close up, and `data-close` the middle of a room, still.

## License

© Alexandre Marchal, GNU GPL version 3; the full text is in `LICENSE`. There is no bank of photographs in the project.
