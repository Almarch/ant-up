# Collective intelligence

The [three golden rules](README.md#the-three-golden-rules) come first: only the player explores (rule 1), ants follow the example (rule 2), and chance has its say
(rule 3).

## Quests

What an ant was ordered to do becomes its quest. **While selected, it only obeys.** Once deselected, it finishes its order, then works alone.

| Example given by the player | Quest | A round |
| --- | --- | --- |
| Collect a drop | honeydew of **that plant** | ripe drops until full (<b data-p="honeydew.drops_per_ant">10</b>), or until none is left; then a worker that waits to become a honeypot, the closest honeypot, or the queen |
| Pick up a seed in the garden | seeds **around that seed** (<b data-p="quests.seed_radius">600</b> px) | one seed to the mill |
| Pick up a clod left underground | clods **around that clod**, same distance | one clod outside |
| Cut a leaf | leaves of **that branch**, those already gnawed first | one piece to the fungus |
| Send a major to grind a seed | that seed, then the others of the mill; it waits there for more | one seed ground |
| Carve a dead insect, or kill it | **that insect** | one protein to the granary |
| Steal from a granary, or brood (thief ants) | **that room** of another colony | one crumb, or one brood, to their granary |
| Take brood (dark ants, amazons) | **that room** of another colony | one brood, next to their queen |
| Dig a sketch | **that sketch**, and what it needs | one clod outside |

- **The site is the limit** (rule 1): an ant never looks for another plant, branch or place by itself. When nothing is left there, it becomes idle.
- A new example replaces the quest. A plain order does not: the ant obeys, then resumes its quest.
- With an empty abdomen and no ripe drop, a collector waits on the plant.
- Ants go through as many floors as their work needs, and prefer the rooms of their own floor.

### Giving up (rule 3)

After each delivery, an ant has **<b data-p="quests.stop_chance" data-as="%">10 %</b> chance to stop**. If it stops:

- most of the time, it goes for a neutral task;
- <b data-p="quests.idle_share_of_stops" data-as="%">10 %</b> of the time, it stops at a random point of the way back, and is idle.

## Neutral tasks

They bring nothing to the stocks, but keep the colony busy, and those who do them recruit like the others.

| Task | A round | Weight |
| --- | --- | --- |
| Chain of trophallaxis | the queen, a larva, a honeypot. The larva that is fed [changes sides](factions.md#brood-changes-sides) if it was not of the colony | <b data-p="quests.neutral_weights.chain">4</b> |
| Ant bread | a bit from the mill to the granary | <b data-p="quests.neutral_weights.bread">2.5</b> |
| Fungus | a bit from the fungus garden to the granary | <b data-p="quests.neutral_weights.fungus">2.5</b> |
| Tending | a bit of the fungus set back further round it, just to walk it a little | <b data-p="quests.neutral_weights.tend">2.5</b> |
| Husks | a seed husk from the mill to the garden, where it disappears; the mill never runs out of them | <b data-p="quests.neutral_weights.husks">2.5</b> |
| Soil | a clod moved from one room to another, <b data-p="quests.max_soil_clods">20</b> in all; rarer | <b data-p="quests.neutral_weights.soil">1</b> |

After each round, <b data-p="quests.neutral_stop_chance" data-as="%">20 %</b> chance to become idle. An order of the player ends a neutral task. Amazons and thief ants only do the chain.

## Recruiting (rule 2)

When an idle ant meets one on a quest or a neutral task, it has **<b data-p="quests.recruit_chance" data-as="%">90 %</b> chance**, after the trophallaxis, to join it: same place, same work.
Only workers and majors can be recruited, only majors to grind, amazons only to carve, to raid and for the chain, and thief ants only for honeydew, carcasses, digging, stealing and the chain.

## Trophallaxis

- **Two ants of the same colony whose paths come close always stop to greet each other**, even when busy: they step aside to meet, then resume their orders.
  Nothing is exchanged.
- They do so when they are less than <b data-p="trophallaxis.detour">90</b> px apart, along the way they can walk.
- **A selected ant never makes a detour.** It only stops for an ant it walks right over: less than <b data-p="trophallaxis.detour_when_selected">20</b> px.
- It takes <b data-p="trophallaxis.seconds">1.2</b> s: face to face, mandibles joined, antennae stroking the head of the other.
- The same two ants do not start again for <b data-p="trophallaxis.same_pair_rest_seconds">10</b> s, and an ant greets nobody for <b data-p="trophallaxis.rest_seconds">2</b> s after a
  meeting, so that a crowd does not stop everything.
- An ant that carries something does not take part, nor do honeypots, which are only visited.

## Danger

- Ants know antlions and walk around them, with <b data-p="wild.antlion.avoided" data-as="%">90 %</b> success. See [Creatures](creatures.md#antlion).
- They defend their anthill on sight, and help each other in a fight. See [Combat](combat.md).
