# Slingshot

A ten-kilometer time trial through a shipyard, a fleet battle and a collapsing road. You pedal. The ship steers itself.

This is a single-player game built with [@arcady/sdk](https://arcady.app/develop#files) and Three.js. [Ride Slingshot before you build it](https://arcady.app/develop#first-game).

## Build and ride

Slingshot uses the [Arcady SDK](https://github.com/lionpal/arcady-sdk). Use Node 22 or later. You can build and test locally. Sign in to ride your own build on the web for free. 250 MB free for everyone. An Arcady Pass gets you 10 GB.

```sh
git clone https://github.com/lionpal/slingshot.git
cd slingshot
npm ci
npm run check
```

That checks formatting, runs the tests, type-checks the game and builds `world.zip`. For a quick rebuild, use `npm run pack`.

1. Sign in to [Developer Mode](https://arcady.app/develop/dashboard) and turn on **Show My Worlds on Home**.
2. Upload `world.zip` with the game ID `slingshot` and a version such as `1.0.0`.
3. Open [My Worlds](https://arcady.app/my-worlds) and choose **Ride**. Your versions are private to your account. To go back, pick an earlier version.

### What goes in the ZIP

[build.mjs](build.mjs) fetches the example models, sound effects and voice lines from Arcady at build time. It verifies them against [media.json](media.json) and reuses matching local files. Set `SLINGSHOT_MEDIA` to a local folder containing `models/slingshot` and `sounds/slingshot` to build offline after installing dependencies.

The ZIP contains the code and media. At ride time, [the model loader](src/assets/catalog.ts) requests four models through the SDK. The rest stream from your private build once the first frame is on screen. If a model fails to load, the game substitutes a related ship or rock from the same build.

The default build has no music. To include your own soundtrack, set `SLINGSHOT_SOUNDTRACK` to a folder containing `music-ride.mp3`, `music-dive.mp3` and `music-horizon.mp3`, then run `npm run pack:soundtrack`. Use tracks you have permission to include.

## Follow one ride

Start in [main.ts](src/main.ts). It connects to the host and checks that the [manifest](src/manifest.ts) got a race session.

1. [Session](src/game/session.ts) listens for host events. Each frame it advances the SDK clock before reading the bike. It tells the host the game is ready once it has drawn the first picture.
2. [Loop](src/game/loop.ts) puts one frame together. Route progress comes from the SDK. [Motion](src/game/motion.ts) lets the camera slow down during a near miss without changing the rider's time.
3. [Departure](src/gameplay/departure.ts) opens the first choice after ten seconds if there's room for the maneuver. Keep pedaling to take Beacon Rings, or pick Cargo Tug Draft to try the timed hold. [Departure view](src/rendering/departure-view.ts) draws the beam and ships.
4. [Milestones](src/game/milestones.ts) handles announcements, awards and film markers. In Chrome, pause and choose **Save clip** for the last few seconds. At the finish, the same button saves the highest-scoring moment as a silent MP4.
5. At `distanceReached`, the session submits the [score](src/game/scoring.ts) once. **Ride again** reuses the scene and starts a fresh round.

The only opponent is your [previous ride](src/ships/ghost.ts), if one exists. Bump the manifest edition if you change the course or physics enough to make old times unfair.

## Make a small change

Try changing `STYLE.tug` in [rendezvous.ts](src/gameplay/rendezvous.ts). The choice card, effort prompt and score all use that value. Run `npm test` and update the expected reward in [the ride test](tests/ride.test.mjs) to match your new rule.

| To change | Start here |
| --- | --- |
| Choice text and pictures | [Cards](src/gameplay/cards.ts) |
| Effort targets and time limits | [Rendezvous](src/gameplay/rendezvous.ts) |
| Moon routes and overdrive points | [Flight rules](src/gameplay/flight-rules.ts) |
| Turns, climbs and loops | [Track](src/course/track.ts) |
| Where encounters happen | [Course plan](src/course/plan.ts) |
| What happens during an encounter | [Director](src/encounters/director.ts) and [battle](src/encounters/battle/battle.ts) |
| Camera and scenery | [Chase camera](src/rendering/camera.ts) and [environment](src/rendering/environment.ts) |
| Voice timing and sound levels | [Commentary](src/audio/commentary.ts) and [mix](src/audio/mix.ts) |
| The scene after the finish | [Ending](src/ending/sequence.ts) |

Slingshot uses the SDK's lower-level choice and hold controls so it can restore a partially completed challenge. For a simple fork in the road, `await world.choose(...)` is enough.

## Deploy on push

Use your own private copy and enable GitHub Actions. In Developer Mode, create an upload token. In your copy, go to **Settings → Secrets and variables → Actions** and create the repository secret **ARCADY_TOKEN**. Optionally set the Actions variable **ARCADY_WORLD_ID** to your own ID. It defaults to `slingshot`.

Push to main or run **Deploy a private Arcady world** manually. The included workflow uses the Git commit SHA for the version. A repeat upload of that SHA is rejected to protect your existing build. With no token the workflow only builds. The token can upload new versions but cannot read, delete or share them. Revoke it in Developer Mode. Keep secrets out of game code and never deploy untrusted pull requests.

Your uploads stay private even if you publish the source. The SDK supplies both `arcady-pack` and `arcady-upload`. [Adapt the workflow](https://arcady.app/develop#deploy) for your own project.

## License

The MIT license covers the code in this repository. The example models, audio and Arcady branding are excluded. Dependencies retain their own licenses.

## Timing and checkpoints

Overdrive advances in 1/60-second steps. The camera and particle effects can skip time on a slow frame without changing the score. A checkpoint keeps the current charge, time above the threshold, total overdrive and style points. Earlier checkpoints keep their style points and start with an empty charge.

Slingshot submits the result as soon as you cross the line. The host then gives the ship 40 seconds to coast and play the ending. You can leave during the scene without losing the finish.
