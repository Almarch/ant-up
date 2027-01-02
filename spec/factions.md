# Factions

**Every ant and every brood has a faction** (`Unit.owner`, a `Player`). So do rooms and galleries. Wild creatures and aphids have none.

| Faction | Who |
| --- | --- |
| a [player](players.md) | whoever holds its token (`Player.token`) |
| an [AI](ai.md) | `Player.ai` |
| `player1`, `amazons`, `thieves` | the three colonies of the show room. The first one is played with the token `showroom` |

- **Every ant has an owner, a player or an AI**, and every faction lives by the same rules: it eats, lays, stores and starves. None has endless stores.
- **A player without any [royal](colony.md#royals) loses the colony**: see [Players](players.md#how-it-ends).
- Only one's own ants can be selected and given orders.
- Ants of two factions do not greet each other. At home, they attack each other on sight: see [Combat](combat.md#who-attacks-whom).

## Brood changes sides

**The last ant that interacts with an egg, a larva or a cocoon gives it its faction.**

- **Carrying** counts, however short: picking it up is enough.
- **Feeding** counts too: the "neutral" chain of trophallaxis is not that neutral. An ant that feeds a larva adopts it.
- The adult belongs to the faction that its cocoon had when it hatched. Its species and its caste do not change: the cocoon of a dark ant raised by amazons becomes a dark
  worker, that works for the amazons.
- **Thief ants are left out of all this**: see [Raids](#raids).
- **Killing a queen takes all the brood of her faction**, wherever it is, even in mandibles: it goes to the faction of the ant that gave the last blow. If a wild creature killed her,
  or hunger, nothing changes.
- Brood grows and eats at the expense of its current faction.

## Raids

This is how one steals an army, for the dark ants as for the amazons: each can make slaves of both species. Thief ants have none, and are nobody's.

| Brood | Taken by dark ants or amazons | Taken by thief ants |
| --- | --- | --- |
| of dark ants, of amazons | raised: slaves | eaten |
| of other thief ants | destroyed on the spot, by right click | eaten |

- **Brood of another faction cannot be attacked, only grabbed**: right click it with an ant that carries. For that of thief ants, the same click destroys it.
- Aphids belong to nobody: anyone may take them away, except [thief ants](#their-economy).
- The defenders attack at once whoever comes into their rooms. An ant that fights drops its load, and brood that was dropped keeps the
  faction of its last carrier.
- **Raiding is an example that others follow**, for dark ants as for amazons: the brood of **that room**, one at a time, until none is left or the room becomes theirs. That of thief ants is left alone.
- **By default, a worker or a major takes the brood it holds next to its queen**, wherever it comes from: to put it elsewhere, drop it there. Without a queen, it keeps it. The colonies of [AIs](ai.md) sort their brood themselves.

## Amazons

**Slave-making ants.** They cannot feed themselves: they hunt, raid, and depend on the ants that hatch from stolen cocoons.

| | Speed (px/s) | Life | Bite |
| --- | --- | --- | --- |
| Worker | <b data-p="units.amazon_worker.speed">100</b> | <b data-p="units.amazon_worker.life">15</b> | <b data-p="units.amazon_worker.melee">15</b> |
| Queen | <b data-p="units.amazon_queen.speed">35</b>, <b data-p="units.worker.speed">85</b> with her wings | <b data-p="units.amazon_queen.life">150</b> | <b data-p="units.amazon_queen.melee">15</b> |
| Princess | <b data-p="units.worker.speed">85</b>, winged | <b data-p="units.amazon_princess.life">90</b> | – |
| Prince | <b data-p="units.amazon_prince.speed">85</b>, winged | <b data-p="units.amazon_prince.life">15</b> | – |

- **They kill a worker with one bite, and a major with three**: that is what majors are for.
- **No artillery**, only melee: their weak point.
- **They only carry brood and pieces of dead insects.** No leaves, no seeds, no aphids, no honeydew, no bread, no fungus, no earth. They do not dig.
- Of the neutral tasks, they only do the chain of trophallaxis. The only examples they follow are the carving of an insect and the [raids](#raids).
- Their queen can carry too, brood and pieces of insects, since she starts alone. She never gets recruited, and **never makes a job of it**: she carries one load home when she is told to, then stops. A kill does not put her to work either.
- They have **neither majors nor honeypots**. Their queen lays workers, and winged ants of their species under exactly the same [rules](colony.md#which-eggs-are-winged).
- They use the ordinary rooms: there is no room of their own. Their slaves build and run them.
- Slaves are dark ants of the faction: they work, follow examples, and obey the player.
- **Princesses and princes born of stolen brood are killed on sight**, by amazons and slaves alike. They never count among the [winged ants](colony.md#winged-ants) of the colony, even in its princely chamber. Their carcass is food like any other.
- Their eggs, larvae and cocoons are larger, with an orange tinge, and grow at their own pace.

### The anthill of the south east

An anthill like any other, with the same rooms under the same rules: only its ants and their brood differ. A queen and her workers live there, in a royal chamber, a nursery and a princely chamber. Like the spiders, they are a boss. In the show room, nobody controls them;
[the wiki](wiki.md) does not mention this anthill.

## Thief ants

**Underground parasites.** They live in the walls of other colonies, steal their brood and their stores to eat them, and raise root mealybugs for sugar. A faction that plays them has `Player.thief`.

| | Speed (px/s) | Life | Bite |
| --- | --- | --- | --- |
| Worker, `thief_worker` | <b data-p="units.thief_worker.speed">60</b> | <b data-p="units.thief_worker.life">2</b> | <b data-p="units.thief_worker.melee">0.5</b> |
| Queen, `thief_queen` | <b data-p="units.thief_queen.speed">30</b> | <b data-p="units.thief_queen.life">10</b> | – |

- **Three times smaller** than dark ants. At best, they beat a springtail. They leave no carcass.
- **Two castes**: no major, no honeypot, no winged ant. **Every queen is born with wings**, and tears them off at her first egg; until then, she walks as fast as a worker. They can go out and climb like any ant, although they are not meant to.
- **Several queens**, without any limit. Each lays at her own pace. **One egg out of <b data-p="thief.eggs_per_queen">200</b> is a queen**, the last of each <b data-p="thief.eggs_per_queen">200</b> that she lays in a royal chamber: no luck, no slider. What she lays elsewhere does not count, and does not
  start the count again. Each queen has her own, that the player does not see. The crown of the status bar counts queens.
  Killing one gives no brood to anybody.
- **No cocoon**: `thief_egg`, `thief_larva`, then `thief_pupa`, a naked pupa, cared for in the hatchery.

### Their nest

- **Rooms and galleries three times smaller**: galleries 1/3 as wide, and rooms of a single size, `tiny`, 1/3 of a small one. Only thief ants and their herds live there. Every other unit ignores them, silverfish
  included.
- **It is invisible to every other faction**: rooms, galleries and openings, in the garden as in the middle of their own rooms. Whoever is in there is not seen either.
- **They dig into the nests of others**: their galleries may end in a room or a gallery of anybody, once it was seen. An ant that walks in by the front door is enough for that.
- **They can leave their earth at their hosts'**, when told to: right click anywhere in a room or a gallery of others, with a clod in the mandibles. In a granary, it comes before stealing. By themselves, they always take
  it outside, like dark ants. **Their own nest stays clean**: no clod is ever left there. Only the last <b data-p="thief.max_clods">30</b> clods remain, the oldest crumble away.
- **No springtail ever appears in their rooms and galleries**: those to eat live at their hosts'.
- **They dig at the same pace as dark ants**: a clod takes as long, and their rooms as much work as small ones.
- Their rooms: royal chamber, nursery, hatchery, granary, stairs, and the [mealybug room](anthill.md#rooms). No princely chamber, honeypot hall, fungus garden nor mill.
- They may also use larger rooms that they find, a spider lair for example. Those follow the ordinary rules, and everybody sees them.
- **Whoever digs over their nest destroys what is in the way**, without knowing beforehand, and nothing more: each room that is touched, as a whole, and the stretch of gallery that is crossed. Stairs go on both floors.
  - **A new room** destroys all that it covers at once, when **1/3 of its rubble is cleared**, and not before: a site given up earlier does no harm. **A new gallery** destroys as it goes forward.
  - **Nobody dies and nothing is lost**: ants, queens, brood, herd, loose pieces, all end up in the new gallery, or in the third of the new room that is clear. Only the stock of a granary that fits nowhere else is.
  - **What is left of a cut gallery opens on the new hollow.** Thief ants walk through; the others still see nothing. One that touches nothing any more is a dead end.
  - Thief ants do not destroy each other's nests. They see those that they have visited, may dig a gallery to them, and cannot build across.
- **They see the building sites of their hosts**, once they have been in a room or a gallery that leads there: in red dotted lines, over their own nest. They can only watch, or move out.

### Discretion

- **Dark ants and amazons do not react to thief ants in their nest.** They strike back when they are attacked, and the player can attack them by right click.
- **Colonies led by an [AI](ai.md) notice them, <b data-p="thief.noticed_by_ai" data-as="%">10 %</b> of the time**, and hunt them down: players are safer hosts. The chance is drawn once, when she comes into their rooms or galleries, and holds
  until she leaves. They give up once she is back in her own galleries, and she takes her chance again at the next visit.
- **Thief ants attack other thief ants on sight**, in their own nest.
- In their own rooms, they attack intruders by the same rules as dark ants: see [Combat](combat.md#who-attacks-whom).
- A major in a gallery does not stop them: they pass between her legs.

### Their economy

**The economy of the dark ants, divided by four** (<b data-p="thief.economy">0.25</b>): what they eat, what an egg and a meal cost, what a drop is worth, what they take from a carcass. Stocks are shown with one decimal.

- **Sugar**: <b data-p="honeydew.drops_per_ant">10</b> drops of a mealybug make <b data-p="thief.economy">0.25</b> sugar, once given to a queen. Each queen holds <b data-p="storage.sugar.thief_queen">50</b>, and is born empty.
- **Proteins**: each granary holds <b data-p="storage.protein.thief_granary">50</b>, queens hold none. **Without a granary, nothing can be stored, and no egg is laid.**
- **To each her own cattle**: thief ants neither collect from aphids nor carry them, and nobody else touches root mealybugs.

| Loot, once in their granary | Proteins | Speed of the carrier |
| --- | --- | --- |
| Crumb | <b data-p="thief.loot.crumb.protein">0.25</b> | <b data-p="thief.loot.crumb.speed" data-as="%">100 %</b> |
| Egg | <b data-p="thief.loot.egg.protein">0.75</b> | <b data-p="thief.loot.egg.speed" data-as="%">100 %</b> |
| Larva | <b data-p="thief.loot.larva.protein">2.5</b> | <b data-p="thief.loot.larva.speed" data-as="%">80 %</b> |
| Cocoon | <b data-p="thief.loot.cocoon.protein">5</b> | <b data-p="thief.loot.cocoon.speed" data-as="%">60 %</b> |
| Egg, larva, pupa of other thief ants | <b data-p="thief.loot.thief_egg.protein">0.25</b>, <b data-p="thief.loot.thief_larva.protein">0.75</b>, <b data-p="thief.loot.thief_pupa.protein">1.25</b> | <b data-p="thief.loot.thief_egg.speed" data-as="%">100 %</b> |
| Dead springtail | <b data-p="thief.loot.dead_springtail.protein">2.5</b> | <b data-p="thief.loot.dead_springtail.speed" data-as="%">80 %</b> |

- **A crumb** is taken from the granary of another faction, whose stock goes down by as much. A crumb dropped anywhere but in their granary is lost.
  It looks like ant bread, fungus, or a bit of insect (rings, wing, wing case, leg), at random: it is the same everywhere else.
  A larger carcass is carved into crumbs too.
- **All the brood that is not theirs is food**, that of other thief ants included. What they have taken neither grows nor eats. A dark ant that feeds or takes back her own brood saves it.
- **Stealing is an example that others follow**, like the [raids](#raids) of larger ants: from a granary, crumb after crumb; from any other room, the brood that lies there. They take it to their closest granary.
- They carry nothing else but earth: neither seeds, leaves, nor whole pieces of insects.

### How they start

- **A queen with a small baby mealybug in her mandibles, and <b data-p="thief.start_workers">2</b> workers**, somewhere in the garden: see [Players](players.md#where-a-colony-starts). She has her wings, and is full: <b data-p="thief.start_sugar">50</b> sugars. No protein.
- The idea: find a colony, dig [stairs down](anthill.md#digging-from-the-garden) next to it, then **a granary first**, a mealybug room, and a gallery into its rooms.
- The show room holds a colony of thief ants in the walls of the anthill. **No fog** shows it.

## How amazons start

- **One amazon queen, alone**, with her wings and nothing in her mandibles, somewhere in the garden. **Founding is very hard**: she has to find a colony in the fog before her stores run out.
- **She has to kill the queen, the workers and the majors.** The brood is hers all at once when she kills the queen, or one by one if she grabs it before. What hatches works for her: these are her first slaves.
- The colonies of the garden grow: the longer she waits, the harder it gets.
- **Once all its ants are dead, the anthill is hers** as a whole, when she walks into one of its rooms. Its herd comes with it, since aphids belong to nobody.
- She can also found in an empty spider lair, like any queen.
- In simulations where she always goes for the closest enemy, she beats 8 workers and 2 majors about 9 times out of 10, with 50 to 120 life left out of
  <b data-p="units.amazon_queen.life">150</b>.
