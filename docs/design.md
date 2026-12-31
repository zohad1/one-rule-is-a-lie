# Design notes

## What the interface should do

It should be part of the building, and leave the middle of the screen free. So the HUD has four corners and nothing else, the lobby is the lift itself, and the cameras are real monitors that you walk to.

| Taken from | What |
| --- | --- |
| [Dead Space](https://www.thegamer.com/dead-space-horror-ui/) | Information on things in the world, not over them |
| [Awards Racing](https://rickcreates.com/design/r/2026-09-09-awards-racing) | One very big, narrow typeface that carries the page |
| [Messenger](https://messenger.abeto.co/) | You start in the scene, not in a menu in front of it |
| [Igloo](https://www.igloo.inc/) | Small mono text as labels |
| [Threejs-Punk](https://andersonmancini.dev/blog/threejs-punk-fwa-site-of-the-day) | Post-processing as one look, adjusted together |
| [Lacoste Ace Breaker](https://www.utsubo.com/blog/best-threejs-websites-2026) | Few buttons, one of them clearly the main one |

Typefaces: Sofia Sans Extra Condensed for everything loud, Spline Sans Mono for values, Special Elite for the typed rule sheet. Colours: bone, ink, one signal red, amber for what you found, mint for the screens.

## Light

After [How to Light a Level](https://www.blog.radiator.debacle.us/2018/03/gdc-2018-how-to-light-level-slides-and.html) and [this guide for small horror games](https://www.positioniseverything.net/make-a-convincing-horror-game-on-a-small-budget-lighting-fog-and-smart-asset-choices/):

- Every light has a visible source. There is only a faint cold fill, so that a black room keeps a shape.
- Lamps lead the way. Red means the lift, flickering means a corridor that you should cross quickly.
- Your torch is warm and small. It shows a place, and hides everything next to it.
- Materials are wet or glossy where light should run along them.

## Building rules

- Corridors are 2.75 m wide and 2.9 m high, doors 2.12 m.
- Doors open into the room, as in real hospitals. So no open door hides a corridor from a camera. A test checks it.
- The camera room is as far away from the lift as possible.
- Every room can be left, every fuse can be reached, and nothing stands in front of a door. Tests check that for many floors.

## Scares

A scare follows a mistake. It never comes by chance, and not in the first half minute. In the settings you can take the loud part away.
