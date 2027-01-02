# Database

The relational model of the game, drawn from the Django models (`game/models.py`). **Do not edit the diagrams**: `python manage.py build_wiki` writes them, and a test checks that they are up to date.
They are [Mermaid](https://mermaid.js.org) diagrams: GitHub shows them, and so does the Markdown preview of VS Code (Ctrl+Shift+V).

How to read a link: `||` exactly one, `o|` none or one, `o{` any number. The label is the name of the foreign key.

- Everything that lives is a `Unit`: ants, brood, aphids, wild insects. Its `type` says what it is, its `owner` which faction it belongs to.
- Positions are pixels of the `Instance` where one is; dates are seconds of game time, those of `Clock`.
- Numbers to tune are not in the database but in `params.json`, by the slug of the types.

<!-- diagrams -->

## Overview

```mermaid
erDiagram
    Exploration |o--|| Player : player
    Portal }o--|| Instance : instance
    Portal }o--|| Instance : target
    Rock }o--|| Instance : instance
    Antlion }o--|| Instance : instance
    Item }o--|| ItemType : type
    Item }o--|| Instance : instance
    Item }o--o| Room : room
    Item |o--o| Unit : carrier
    Plant |o--|| Instance : instance
    Plant }o--|| Instance : exterior
    Branch }o--|| Plant : plant
    Leaf }o--|| Branch : branch
    Room }o--o| Player : owner
    Room }o--|| RoomType : type
    Room }o--|| Instance : instance
    Room }o--o| RoomType : becomes
    Tunnel }o--o| Player : owner
    Tunnel }o--|| Room : room_a
    Tunnel }o--|| Room : room_b
    Quest }o--o| Instance : instance
    Quest }o--o| Branch : branch
    Quest }o--o| Room : room
    Quest }o--o| Tunnel : tunnel
    Unit }o--|| UnitType : type
    Unit }o--|| Instance : instance
    Unit }o--o| Player : owner
    Unit }o--o| Portal : destination
    Unit }o--o| Unit : target_unit
    Unit }o--o| Item : target_item
    Unit }o--o| Leaf : target_leaf
    Unit |o--o| Unit : carrier
    Unit }o--o| Room : room
    Unit }o--o| Quest : quest
    Unit }o--o| Branch : branch
    Unit }o--o| UnitType : caste
    Laying |o--|| Unit : queen
```

## Maps and plants

```mermaid
erDiagram
    Instance {
        BigAutoField id PK
        CharField sha UK
        CharField kind
        CharField name
        SmallIntegerField level
        IntegerField width
        IntegerField height
    }
    Portal {
        BigAutoField id PK
        ForeignKey instance_id FK
        FloatField x
        FloatField y
        FloatField radius
        CharField label
        ForeignKey target_id FK
        FloatField target_x
        FloatField target_y
        BooleanField tiny
    }
    Portal }o--|| Instance : instance
    Portal }o--|| Instance : target
    Rock {
        BigAutoField id PK
        ForeignKey instance_id FK
        FloatField x
        FloatField y
        FloatField radius
        IntegerField seed
    }
    Rock }o--|| Instance : instance
    Antlion {
        BigAutoField id PK
        ForeignKey instance_id FK
        FloatField x
        FloatField y
        FloatField radius
        IntegerField seed
    }
    Antlion }o--|| Instance : instance
    Plant {
        BigAutoField id PK
        CharField kind
        OneToOneField instance_id FK
        ForeignKey exterior_id FK
        FloatField x
        FloatField y
        FloatField radius
        IntegerField seed
        FloatField stem_x
        FloatField stem_top
        FloatField stem_foot
        FloatField flowers_at
    }
    Plant |o--|| Instance : instance
    Plant }o--|| Instance : exterior
    Branch {
        BigAutoField id PK
        ForeignKey plant_id FK
        FloatField x0
        FloatField y0
        FloatField cx
        FloatField cy
        FloatField x1
        FloatField y1
    }
    Branch }o--|| Plant : plant
    Leaf {
        BigAutoField id PK
        ForeignKey branch_id FK
        FloatField x
        FloatField y
        FloatField angle
        FloatField length
        FloatField tone
        FloatField fold
        PositiveSmallIntegerField pieces
        PositiveSmallIntegerField whole
    }
    Leaf }o--|| Branch : branch
```

## Anthill

```mermaid
erDiagram
    RoomType {
        BigAutoField id PK
        SlugField slug UK
        CharField name
        BooleanField side_view
        BooleanField passage
    }
    Room {
        BigAutoField id PK
        ForeignKey owner_id FK "or null"
        FloatField work
        BooleanField done
        BooleanField filling
        FloatField visited_at "or null"
        ForeignKey type_id FK
        ForeignKey instance_id FK
        CharField size
        FloatField x
        FloatField y
        FloatField rx
        FloatField ry
        IntegerField seed
        ForeignKey becomes_id FK "or null"
        JSONField mouth "or null"
    }
    Room }o--o| Player : owner
    Room }o--|| RoomType : type
    Room }o--|| Instance : instance
    Room }o--o| RoomType : becomes
    Tunnel {
        BigAutoField id PK
        ForeignKey owner_id FK "or null"
        FloatField work
        BooleanField done
        BooleanField filling
        FloatField visited_at "or null"
        ForeignKey room_a_id FK
        ForeignKey room_b_id FK
        JSONField line
        FloatField far_work
        BooleanField tiny
    }
    Tunnel }o--o| Player : owner
    Tunnel }o--|| Room : room_a
    Tunnel }o--|| Room : room_b
```

## Units and items

```mermaid
erDiagram
    UnitType {
        BigAutoField id PK
        SlugField slug UK
        CharField name
        CharField category
        BooleanField wanders
        BooleanField can_carry
        BooleanField carriable
    }
    Unit {
        BigAutoField id PK
        CharField sha UK
        ForeignKey type_id FK
        ForeignKey instance_id FK
        ForeignKey owner_id FK "or null"
        FloatField x
        FloatField y
        FloatField heading
        JSONField path
        FloatField path_speed
        BooleanField spurred
        FloatField departed_at
        FloatField arrives_at "or null"
        ForeignKey destination_id FK "or null"
        FloatField idle_until
        CharField action
        ForeignKey target_unit_id FK "or null"
        ForeignKey target_item_id FK "or null"
        ForeignKey target_leaf_id FK "or null"
        OneToOneField carrier_id FK "or null"
        ForeignKey room_id FK "or null"
        FloatField wounds
        FloatField wounded_at
        PositiveSmallIntegerField honeydew
        FloatField held_until
        PositiveSmallIntegerField shortcut "or null"
        ForeignKey quest_id FK "or null"
        PositiveSmallIntegerField stage
        BooleanField strays
        JSONField pending "or null"
        JSONField met
        FloatField sociable_at
        BooleanField winged
        BooleanField hangs
        ForeignKey branch_id FK "or null"
        FloatField drop
        FloatField drop_at
        FloatField drop_rate
        FloatField grows_at "or null"
        FloatField leaves_at "or null"
        FloatField food
        BooleanField flies
        ForeignKey caste_id FK "or null"
        FloatField growth
        FloatField fed_until
    }
    Unit }o--|| UnitType : type
    Unit }o--|| Instance : instance
    Unit }o--o| Player : owner
    Unit }o--o| Portal : destination
    Unit }o--o| Unit : target_unit
    Unit }o--o| Item : target_item
    Unit }o--o| Leaf : target_leaf
    Unit |o--o| Unit : carrier
    Unit }o--o| Room : room
    Unit }o--o| Quest : quest
    Unit }o--o| Branch : branch
    Unit }o--o| UnitType : caste
    ItemType {
        BigAutoField id PK
        SlugField slug UK
        CharField name
    }
    Item {
        BigAutoField id PK
        ForeignKey type_id FK
        ForeignKey instance_id FK
        FloatField x
        FloatField y
        FloatField rotation
        ForeignKey room_id FK "or null"
        OneToOneField carrier_id FK "or null"
        FloatField work
        FloatField proteins
        PositiveSmallIntegerField whole
        FloatField fades_at "or null"
        FloatField size
    }
    Item }o--|| ItemType : type
    Item }o--|| Instance : instance
    Item }o--o| Room : room
    Item |o--o| Unit : carrier
    Quest {
        BigAutoField id PK
        CharField kind
        ForeignKey instance_id FK "or null"
        ForeignKey branch_id FK "or null"
        ForeignKey room_id FK "or null"
        ForeignKey tunnel_id FK "or null"
        BooleanField far
        FloatField x "or null"
        FloatField y "or null"
    }
    Quest }o--o| Instance : instance
    Quest }o--o| Branch : branch
    Quest }o--o| Room : room
    Quest }o--o| Tunnel : tunnel
    Laying {
        BigAutoField id PK
        OneToOneField queen_id FK
        FloatField minutes "or null"
        FloatField next_at
        PositiveSmallIntegerField majors
        PositiveIntegerField eggs
    }
    Laying |o--|| Unit : queen
```

## Factions and time

```mermaid
erDiagram
    Player {
        BigAutoField id PK
        CharField name UK
        BooleanField ai
        CharField token
        FloatField arrived_at
        FloatField seen_at
        FloatField trial_until "or null"
        BooleanField amazon
        BooleanField thief
        FloatField sugar
        FloatField protein
        FloatField hunger
        FloatField settled_at "or null"
        BooleanField no_fog
        PositiveIntegerField tested_at
    }
    Exploration {
        BigAutoField id PK
        OneToOneField player_id FK
        BinaryField cells
        PositiveIntegerField version
        JSONField rooms
        JSONField tunnels
    }
    Exploration |o--|| Player : player
    Magic {
        BigAutoField id PK
        CharField token UK
        CharField species
    }
    Epitaph {
        BigAutoField id PK
        CharField token UK
        CharField text
    }
    Clock {
        BigAutoField id PK
        FloatField time
        FloatField seen_at
        FloatField renewed_at
        FloatField ruined_at
        BooleanField open
    }
```
