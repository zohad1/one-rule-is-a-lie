# 4. An own grid instead of Recast and Jolt

**Status:** accepted, December 2026

## The question

The monster has to find its way, players must not walk through walls, and sound should go around corners. [Recast Navigation](https://github.com/recastnavigation/recastnavigation) and [Jolt Physics](https://github.com/jrouwe/JoltPhysics) are what big games use, and both exist for the browser.

## Why not

The floor is flat, and it is built from cells of 25 cm. So the grid that builds the walls already knows where one can walk. A navigation mesh would be made from the same cells again. Nothing falls, rolls or breaks, so a physics engine would only push capsules out of walls.

Both are also WebAssembly files that would have to run in the tests and give the same result on every computer.

## Decision

One grid is used for everything:

- walls, doors and furniture block cells
- players and the monster slide along blocked cells
- the monster finds its way with a distance field, and the path is then straightened by lines of sight
- the same field, started from the ear, gives the way of a sound, how loud it is, and how dull

## Consequences

- Bots can play whole rounds in the tests, without a browser.
- Stairs, slopes and thrown things need more than this. If a map has them, Recast is the first thing to try.
