# Players

One garden, shared by everybody and made to last. Colonies come and go; the world never starts again. The code is in `game/players.py`.

## Places

- **There are always at least <b data-p="players.least">10</b> colonies.** When one is missing, an [AI](ai.md) lands at once: a dark ant queen, somewhere at random.
- **There are never more than <b data-p="players.most">20</b>**, AIs included. AIs do not make room for anybody: a place opens when a colony falls.
- **One parasite for <b data-p="players.dark_ants_per_parasite">4</b> colonies of dark ants at most**, amazons and thief ants together: two when ten AIs are alone, four in a full garden. Those that are already there stay, even when dark ants fall.
- Only colonies that somebody leads, a player or an AI, and that have a [royal](colony.md#royals) left are counted.

## The first screen

Black, with the heads of the three species, seen from the front, in a pyramid: the dark ant at the top, the two parasites below.

- Pointing at a head shows a title, the idea of that life in a few lines, and two or three skills with their icons, under the pyramid. It never is a list of things to do.
- **A species without any place left is grey**, and says why.
- The logo is at the very top, without its head: three others are right below. At the bottom right, two icons open the source code on GitHub and the wiki, each in another tab: nobody loses a token that is being shown.
- Above the heads, a token opens the colony that goes with it.
- Whoever already has a colony in this browser finds a link to it. Once it is lost, the page says [why](#how-it-ends) until another one is started.

## Tokens

There are no accounts, no names, no addresses: **whoever holds the token leads the colony**.

- It is given once, just after the choice of a species, with a button to copy it. **It is never shown again**, and nobody can find it back: the database only keeps its digest (`Player.token`).
- The browser keeps it in a cookie that scripts cannot read. It is only asked for in another browser, or after another colony was started in this one.
- The same page warns that **<b data-p="players.days_away">3</b> days without coming back lose the colony**.

**Magic tokens** start a game with a given species whatever the places, beyond 20 colonies and with any number of parasites:

```sh
make token sp=dark      # or thief, or amazon
```

It prints a token, to paste on the first screen. The queen lands when it is used, not before; from then on it is the ordinary token of that colony. The server may be running meanwhile, or not.

## Where a colony starts

| | Dark ant | Amazon | Thief ant |
| --- | --- | --- | --- |
| Who lands | a queen, a small baby aphid in her mandibles | a queen, alone | a queen, a small baby mealybug in her mandibles, <b data-p="thief.start_workers">2</b> workers |
| Stores | <b data-p="start.sugar">100</b> sugars, <b data-p="start.protein">100</b> proteins | the same | <b data-p="thief.start_sugar">50</b> sugars, no protein |
| Where | at random, <b data-p="players.gap">6000</b> px from any other colony if there is such a place, otherwise as far as possible; a bush within <b data-p="players.bush_within">2500</b> px | at random, anywhere | at random, anywhere |
| Lairs | <b data-p="players.lairs">3</b> at least within <b data-p="players.lairs_within.1">4200</b> px, one of them empty: those that are missing are dug for her | those of the garden | those of the garden, and she can [dig](anthill.md#digging-from-the-garden) |

- Always out of sight of the other players, and <b data-p="players.pit_gap">1500</b> px from any antlion.
- **Parasites get no help**: no colony is placed next to them. They have to find one in the fog, and fast.

## The first order

Places are few, and a script could take them all. **A new player has <b data-p="players.order_within_seconds">60</b> s to give a first order**, counted from the first look at the garden. Otherwise the token dies, and the queen disappears with all that she brought.

- Any order that is not refused will do. A countdown at the top of the garden asks for it, and the page of the token warns about it.
- A colony whose garden is never opened goes away after <b data-p="players.enter_within_seconds">600</b> s.
- `make check` tells who is still on trial.
- Magic tokens are not on trial.

**Robots** are stopped before that, by [Turnstile](https://developers.cloudflare.com/turnstile/), from Cloudflare. It looks at the browser as soon as the first screen opens, most often without asking for anything, and the server has the proof verified when a species is chosen (`game/humans.py`). Coming back with a token asks for no proof. Without its two keys, as in development, nobody is checked.

## How it ends

**A player without any royal, or who stays away for <b data-p="players.days_away">3</b> days, loses the colony for good.** The token dies with it, the place is free, and the browser goes back to the first screen.

- **Dark ants**: an AI leads what remains. Without any queen, nobody is born any more, and the colony slowly dies out. Whoever only stayed away leaves a queen: the AI then goes on with a living colony, that counts like any other.
- **Amazons and thief ants**: nobody leads them any more. They only do what they do by themselves, and do not count.
- Once the last ant is dead, the anthill [falls into ruin](population.md#ruins). A colony that has nothing left is erased.

**The player is told why.** The digest of a dead token is kept with what ended its colony (`Epitaph`). The first screen says it, in the browser of the player as to whoever logs in with that token:

- `Your last royal has been killed by` famine, the zombie fungus, a spider, a worker of another colony, its sister… Only the last one counts: a queen whose princess still holds the court is not the end.
- Or the last royal has fled (a winged ant that left the princely chamber), nobody has come for <b data-p="players.days_away">3</b> days, or the first order never came.
- A colony that fell before this was written down has no known cause.

The days are those of the game: they stand still while the server is stopped.
