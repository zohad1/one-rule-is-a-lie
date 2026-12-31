# 3. One friend is the host

**Status:** accepted, December 2026

## The question

Four friends share one round. There should be no server that costs money. Who decides what happens?

## Options

| | Cost | Cheating | If the connection is bad |
| --- | --- | --- | --- |
| A game server | A computer that always runs | hard | Everybody depends on the distance to it |
| Lockstep, everybody calculates everything | none | possible | All wait for the slowest |
| **The browser of one friend runs the rules** | none | the host can | Only that friend's connection suffers |

## Measured

- Direct connections do not always work. Some home routers give every connection a new port. Two friends behind such routers cannot find each other.
- Over Supabase Realtime, 300 of 300 packets arrived, half of them within 101 ms. So it can carry a whole round.
- Its free plan has a limit for messages. One friend who needs it for a round of ten minutes, 80 times a month, is about what fits.

## Decision

- The host runs `World`. Guests send commands and draw what comes back.
- Game data goes in a star over the host. Voices go directly between all friends.
- Everybody starts over Supabase and moves to WebRTC as soon as it works. Nobody waits for a connection that may never come.
- Over Supabase there is less motion data and no live voice.

## Consequences

- When the host leaves, the round is over. Moving a round to another friend is possible later, because the whole state is one small object.
- The game is for friends, not for strangers. So the host is trusted.
- A TURN server would also carry voices. It was not added, because it is one more service that can start to cost money.
