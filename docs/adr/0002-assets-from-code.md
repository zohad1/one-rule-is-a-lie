# 2. Textures, bodies and sounds come from code

**Status:** accepted, December 2026

## The question

Free asset packs would be quicker. But their styles do not match, every file has its own licence, and a browser game has to be small.

## Options

| | Size | One style | Licences |
| --- | --- | --- | --- |
| Asset packs with HDRIs, scans and recordings | large, and needs work to become small | no | one per file |
| Made with an AI service | medium | partly | unclear, and costs money |
| **Made by code when we build** | **2.2 MB** for 13 materials and 3 bodies | yes | ours |

## Decision

`packages/forge` makes tiling noise (Perlin, fBm, cells) into height, and height into normal, roughness and ambient occlusion maps, 1024 pixels wide. That is the way [Material Maker](https://github.com/RodZill4/material-maker) works, but as a program without a window. Bodies are signed distance fields. A surface mesh is taken from them, with bones and weights.

The results are files in `apps/web/public`, so a player does not wait for them. Furniture and rooms are made in the browser, because they differ on every floor. Sounds are synthesised at the start.

## Consequences

- Every change to a texture is a change in code that can be reviewed.
- Faces do not look like scans. The masks and the bandages are there for a reason.
