# Patico Desktop - Character Catalog

Version: 0.1.0

## 1. Initial collections

| ID | Collection | Character 1 | Character 2 | Character 3 |
|---|---|---|---|---|
| C01 | Classic | Yellow Duck | White Duck | Black Duck |
| C02 | Japanese | Ninja | Samurai | Ronin |
| C03 | Space | Astronaut | Pilot | Explorer |
| C04 | Medieval | Knight | Wizard | Archer |
| C05 | Urban | Student | Programmer | Office Worker |
| C06 | Fantasy | Dragon | Fairy | Winged Creature |
| C07 | Natural | Goose | Mallard | Duckling |
| C08 | Technology | Robot | Android | Cyborg |
| C09 | Human | Doctor | Engineer | Construction Worker |

Total collections: 9
Total character variants: 27

## 2. Graphical standards

- Original pixel-art sprites.
- Base sprite dimensions: 32x32 or 48x48 pixels.
- Sharp pixel edges.
- Nearest-neighbor texture filtering.
- No graphical smoothing.
- Consistent lighting and color palettes.
- Distinct animation frames.
- Transparent sprite backgrounds.
- Recognizable character silhouettes.
- Consistent proportions within each collection.

## 3. Movement capabilities

Only ducks and geese may have aerial movement.

Adult ducks and geese:

- Idle.
- Walk.
- Run.
- Observe.
- Wing flap.
- Takeoff.
- Fly.
- Land.
- Enter screen.
- Leave screen.

Ducklings remain terrestrial by default.

All other characters:

- Idle.
- Walk.
- Run.
- Observe.
- React.
- Turn.
- Enter screen.
- Leave screen.

Fantasy characters remain terrestrial even when their
visual design includes wings.

Humans and other terrestrial characters must remain
within the lower desktop movement area.

## 4. Autonomous behavior

Characters must:

- Enter naturally through screen boundaries.
- Explore their environment autonomously.
- React to supported desktop window events.
- Observe application windows.
- Change direction naturally.
- Avoid abrupt position changes.
- Leave naturally through screen boundaries.

No mandatory user interaction.

## 5. Preliminary movement targets

| Movement | Target |
|---|---|
| Walking | 100-160 logical pixels per second |
| Running | 180-260 logical pixels per second |
| Flying | 220-360 logical pixels per second |
| Sprite animation | 16-24 frames per second |
| Physics simulation | 60 updates per second |

These values are preliminary engineering targets.

Final values require visual and performance validation.

## 6. Environmental interaction

- Dynamic wind.
- Falling leaves.
- Environmental particles.
- Wind-dependent aerial movement.
- Natural flight transitions.
- Bounded particle lifetimes.

## 7. Character restrictions

- No unrestricted flight.
- No abrupt teleportation during normal behavior.
- No mandatory interaction controls.
- No interference with desktop input.
- No opaque application background in native desktop mode.
- No access to private application contents.

## 8. Asset ownership

Production sprites must be original or legally licensed.

External visual references are not production assets.

All approved assets must be versioned in the repository.
