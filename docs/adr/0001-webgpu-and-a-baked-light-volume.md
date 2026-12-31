# 1. WebGPU, and lamps baked into a volume

**Status:** accepted, December 2026

## The question

A dark hospital with 19 to 31 working lamps needs indirect light, and seven cameras draw the same place again. It should run on a laptop without a graphics card. How is the light calculated?

## Options

| | Good | Bad |
| --- | --- | --- |
| Every lamp as a real-time light with a shadow map | Exact, moves | Each lamp draws the scene again. Impossible with the cameras on top |
| Lightmaps | Fine detail | Need a second UV set and a bake for every floor, but floors are made in the browser when a round starts |
| Screen-space or ray-traced light | Also moves | Too slow for a built-in chip |
| **A volume of irradiance with a main direction** | One texture for everything, also for moving bodies. Baked in a worker for every seed | Soft. Fine shadows are missing |

## Decision

- Lamps are baked into 3D textures with one voxel per 25 cm, in a worker. A voxel holds the colour and the main direction of the light, so normal maps and roughness still work.
- Flickering lamps are in a second volume, so they can flicker without a new bake.
- Only the four torches are real-time lights. Yours has a PCF soft shadow map.
- Small shadows come from GTAO and a contact shadow below each body.
- The renderer is `WebGPURenderer` of three.js with shaders in TSL. The same shaders also run on WebGL 2.

## Results

1920 × 1080 on the graphics chip inside an AMD Ryzen 9 5900HX, in a corridor: 109 to 143 fps on Low, 57 to 65 on Medium, 32 to 41 on High. Six rounds in a row leave the number of textures and geometries unchanged. With WebGPU switched off, the same scenes were drawn over WebGL 2.

## Consequences

- Light goes through thin walls if a voxel is on both sides. So the lookup is moved half a voxel along the normal.
- A lamp that moves is not possible.
