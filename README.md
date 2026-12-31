# One Rule Is a Lie

**Co-op horror for 1 to 4 players, in the browser.** You get four rules about the thing on this floor. Three keep you alive. One is a lie. Only the cameras can see it.

[![CI](https://github.com/zohad1/one-rule-is-a-lie/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zohad1/one-rule-is-a-lie/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-ff4b33)](LICENSE)

![The title over a hospital wall. A lift mechanic with a gas mask stands in an open lift](docs/images/title.webp)

**[Play it](https://one-rule-is-a-lie.vercel.app)** in Chrome or Edge on a computer with keyboard and mouse. Wear headphones. To play together, one of you opens a room and sends the link.

## A round

1. **The lift stops on the wrong floor.** It needs fuses. They are somewhere in the dark.
2. **Read your rules.** "It hears you run." "It cannot open doors." With friends, everybody holds different ones, so you have to talk.
3. **Go to the camera room.** Anybody can. It is the only place where you see what walks behind your friends. The cameras use power, and it comes there too.
4. **Find the lie.** Watch what it does, and compare it with the rules.
5. **Vote in the lift.** Right, and the doors close. Wrong, and they open once more.

| The camera room | A flash shows it for a second |
| --- | --- |
| ![Seven monitors. On the biggest one a thin figure stands in a corridor](docs/images/cameras.webp) | ![A bandaged figure without eyes in a doorway](docs/images/flash.webp) |
| **The lobby is the lift** | **Every fuse brings light back** |
| ![Four players in different clothes in the lift, with a room code](docs/images/lobby.webp) | ![Three glowing fuses in a rusty panel](docs/images/panel.webp) |

## What is in it

- **Two monsters.** The Follower walks when you walk. The Caller calls you, and it may use a voice that you know.
- **Your own voice against you.** In the lobby you can record six short lines. They go only to the browsers of your friends, and are deleted after the round.
- **Live voices at a place in the building.** Sound goes around corners and is dull behind doors. The monster hears you talk as well.
- **A new floor every time.** Rooms, doors, lamps, furniture and hiding places come from one number.
- **Levels, 5 abilities, 6 sets of clothes.** They stay in the storage of your browser.
- **Settings** for graphics, brightness, mouse, field of view, and scares without the loud part.

## How it is drawn

No model, texture or sound was downloaded. Code makes all of them.

| | |
| --- | --- |
| Materials | 13 procedural PBR sets with albedo, normal, roughness, metalness and ambient occlusion maps, from noise. Rust, dirt and tint are added in the shader |
| Lighting | Baked irradiance volumes, one PCF soft shadow map for your torch with a light cookie, emissive lamps |
| Skin | Subsurface scattering, triplanar mapping. Bodies are signed distance fields, turned into skinned meshes |
| Floors | Planar reflections, blurred by the roughness map. Puddles bend them with a normal map |
| Furniture | Procedural instancing, one draw call for all beds |
| Post | GTAO, volumetric light with mist, motion blur, emissive bloom, ACES tone mapping, color grading, chromatic aberration, FXAA, film grain |
| Sound | Synthesised at the start, with a convolution reverb and paths through the building |

At 1920 × 1080, in a corridor:

| Graphics chip | Low | Medium | High |
| --- | --- | --- | --- |
| Built into a laptop (AMD Ryzen 9 5900HX) | 109 to 143 fps | 57 to 65 fps | 32 to 41 fps |
| NVIDIA RTX 3070 Laptop | | | 206 to 240 fps |

The whole game is a download of 3.7 MB.

## Run it

You need Node 22.18 or newer, and a browser with WebGPU. Others get WebGL 2.

```bash
git clone https://github.com/zohad1/one-rule-is-a-lie.git
cd one-rule-is-a-lie
npm install
npm run dev        # http://localhost:5173
```

To play with friends on other computers, copy `.env.example` to `apps/web/.env.local` and fill in a free Supabase project. For a try with two tabs, add `?tabs` to the address in both.

| Command | What it does |
| --- | --- |
| `npm test` | Bots play whole rounds. Also tests the network with lost packets, the models, the baked light and the sound paths |
| `npm run build && npm run test:e2e` | Plays in Chrome, alone and with two friends |
| `npm run forge` | Makes the textures and bodies again |

`W A S D` walk, `Shift` run, `C` crouch, `E` use, `F` torch, `Q` ability, `Tab` rules, `V` talk.

## More

- [Architecture](docs/architecture.md)
- [Design notes and references](docs/design.md)
- Decisions: [renderer and baked light](docs/adr/0001-webgpu-and-a-baked-light-volume.md), [assets from code](docs/adr/0002-assets-from-code.md), [network](docs/adr/0003-one-friend-is-the-host.md), [own path finding](docs/adr/0004-own-grid-instead-of-recast-and-jolt.md)

## Limits

- There is one map, the hospital. More maps and monsters are next.
- The rules run in the browser of the host. That friend could cheat, and the round ends when they leave.
- Some home networks do not allow direct connections. Then the game goes through Supabase, and live voices do not work for that friend.
- It needs a keyboard and a mouse.
- The voice of the monster was tested with recorded computer voices, not with many real microphones.
