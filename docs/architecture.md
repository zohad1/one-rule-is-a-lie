# Architecture

```text
packages/forge ── textures, bodies ──► apps/web/public      (made once, on a developer's computer)

packages/sim   ── the rules of the game, no browser needed
      │
packages/net   ── rooms, WebRTC, what is sent and when
      │
apps/web       ── engine (picture), audio, light, kit (models), game, ui
```

There is no game server. The site is static files. Supabase Realtime is only the meeting point where friends exchange connection data.

## Folders

```text
packages/sim/       World: players, monster, doors, fuses, vote. The same seed gives the same round
packages/forge/     Noise to PBR textures, distance fields to skinned bodies
packages/net/
  signal            The meeting point: Supabase, or other tabs of the same browser
  peer              One WebRTC connection with a fast and a sure channel, and a voice
  order             Numbers messages, so that nothing is lost or doubled
  room              Who is here, who is the host
  wire              Splits the state of the round into motion and facts
apps/web/src/
  engine/           Renderer, post-processing, materials, floor, bodies
  kit/              Building, furniture, signs, gear. Geometry from code
  light/            Bakes the lamps into a volume, in a worker
  audio/            Synthesis, sound paths, microphone
  game/             A round on the screen: input, cameras, footprints, lobby, friends, profile
  ui/               React: screens and the HUD
```

## One frame

1. `Session.tick` runs the rules (alone or as the host) or moves the clock on (as a guest).
2. `Play.frame` moves bodies, doors, torches and sounds to what the snapshot says.
3. The cameras draw. One or two monitors get a new picture in each frame, because real ones are slow too.
4. The scene is drawn with colour, normals, emission and velocity in one pass. Then the post chain follows: GTAO, mist, motion blur, bloom, grading, FXAA, grain.

**Layers decide who sees what.** The monster is on the layer of the cameras only. Your own body is there too, so you find yourself on a monitor. A flash puts the monster on all layers for one second.

## A round with friends

1. The host opens a room. The code has five letters without the ones that look alike.
2. Everybody starts over the meeting point, so nobody waits. In the background each pair tries to connect directly, and moves over when it works.
3. The host sends the seed. Every browser builds the same floor and says when it is ready.
4. Guests send where they stand and what they press. The host decides.
5. **Motion** (places, directions) goes out 20 times a second and may be lost. **Facts** (doors, fuses, votes) are sent only when they change, and always arrive in order.
6. If the host's tab is hidden, a worker keeps the clock running.
7. If a friend leaves, their fuses go back to where they were found, and their rules go to the others.

## Privacy

- The microphone is asked for after a click, never at the start.
- Recorded lines are sent to the friends in the room over the same connection as the game. They are kept in memory and dropped after the round.
- Name, level and clothes are in the storage of your browser. There is no account.
