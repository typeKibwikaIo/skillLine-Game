# Silkline: Night Shift

A 3D third-person web-swinging action game in JavaScript (Three.js). A prologue and six-mission story campaign (the Arachne Initiative conspiracy) ending in a three-phase final boss. Runs in the browser; packages for Android and iOS with Capacitor.

**Visuals:** every character is a real human model with a face (Microsoft Rocketbox avatars with normal and gloss maps), including the hero (Theo in his teal silk suit) and the Mantis (Kael, in black armour). Faces blink, glance around, raise their brows, smile and lip-sync while talking. The city is a rainy neon megacity: Japanese and English neon signs, blade signs, LED screens and tickers, lit shopfronts, coloured light spill on wet streets, fire escapes, rooftop pipes and sign scaffolds, cables with lanterns, haze, birds and a distant megatower skyline. Also bloom, a film-lens finish (vignette, grain, edge fringe), moonlight shadows, an HDR environment and reflective harbour water. The title screen shows Silkline on a rooftop ledge over the rain. Asset sources and licences are in [CREDITS.md](CREDITS.md).

> **Original IP.** The hero, villains, city and story are original. They stand in for the Marvel/Sony characters in the requirements spec, which can't be used without a licence. The game systems follow the spec, so licensed assets could be swapped in later.

## Run it

```bash
npm start            # serves www/ at http://localhost:8123
```

You need a local server for the ES modules (opening `index.html` straight from disk won't work). There is no build step. Three.js r160 and the addons it uses are vendored in `www/vendor/`. The 3D assets (~17 MB) are in `www/assets/`. If they fail to load, the game falls back to the built-in procedural characters.

## Controls

| Action | Keyboard / mouse | Gamepad | Touch |
|---|---|---|---|
| Move / climb | WASD (push into a wall to climb) | Left stick | Left thumb |
| Look | Mouse (click to lock) · arrow keys | Right stick | Drag right side |
| Jump / wall-jump | Space | A | JUMP |
| Web-swing | Hold Shift mid-air (or tap jump again) | RT / LT | SWING |
| Strike (auto-lunge, 3-hit combo) | Left click / J | X | HIT |
| Web shot | Right click / F | Y | WEB |
| Dodge | Q | B | DODGE |
| Sense pulse | E | LB / RB | SENSE |
| Map | M | Back/Select | tap minimap |
| Pause | Esc / P | Start | ❚❚ |

## Campaign

New Game opens with an illustrated prologue (the Arachne lab disaster), then:

| # | Mission | Where | What happens |
|---|---|---|---|
| 1 | First Contact | Downtown, storm | Transport attack, timed street rescue, courier chase, data module |
| 2 | Ghosts in the Network | Station 9 (abandoned lab) | Stealth past guards and cameras, research logs, relay puzzle with a decoy, the Warden clash |
| 3 | The Mantis Protocol | Shipping yard | Guards, Mantis boss (cuts your web lines), then choose: chase him or save the workers |
| 4 | No Clean Hands | Warehouse Row | Web the cameras, free the couriers, the Warden's story, a non-lethal duel, evidence choice, raid |
| 5 | Changing Silk | Dr. Osei's reactor lab | Resonance samples, unstable-node test, Osei's confession, the blackout |
| 6 | The Last Thread | Industrial power complex | Bulwark: survive, rescue workers, tether pylons, stabilise the core in the teal window; ending |

**Living city:** pedestrians walk the sidewalks and react to you. Pairs of people chat about what's happening in the story, spoken aloud (speech synthesis) with moving jaws. Everyone flees from fights. Rain, lightning, neon signs and billboards.
**Map:** a rotating minimap (top-left) and a full labelled city map (M, or tap the minimap).
**Voices:** dialogue is spoken through the browser's built-in voices, each character with their own voice. Turn it off under Settings → Spoken dialogue.

## Spec coverage

| Spec item | Where |
|---|---|
| SP-001 movement / camera | `player.js` `groundMove`, `camera.js` (collision-aware orbit) |
| SP-002 jumping | `player.js` (fixed impulse, consistent arc) |
| SP-003 web-swinging | `player.js` `startSwing/swingMove/applyRope`, anchors from `world.js` `findAnchor` |
| SP-004 wall climbing | `player.js` `startWall/wallMove` (vault onto roofs, wall-jump, wall-run) |
| SP-005 spider-sense | Amber edge flash + direction arrow on every enemy wind-up; sense pulse reveals enemies/items |
| SP-006 web combat | Web shots pin enemies (3 s), take down unaware enemies, slow Mantis |
| SP-007 damage / recovery | Knockback, i-frames, regen after 4 s, safe landings, harbour fall respawn |
| SP-008 animation | Procedural pose blending for run / air / swing / climb / dodge / hit states |
| Enemy AI / telegraphs | `enemies.js` (thug, gunner, brute, attack-token limit, ground telegraphs) |
| Checkpoints & retry | Checkpoint steps in `missions.js`; retry from death or pause menu |
| Configurable difficulty | Easy (ages 5+) / Normal / Hard: damage, wind-up length, enemy HP, timers, regen |
| Subtitles & accessibility | All story dialogue as subtitles, large-text option, invert-Y, sensitivity, visual cues |
| Save system | `localStorage` (unlocks, completions, settings), fails safe if storage is blocked |
| Mobile | Touch stick + buttons, safe-area insets, battery-saver mode (no bloom, shadows or water reflections; lower pixel ratio), merged city geometry |
| Child safety | Single-player, no accounts, no chat, no data collection; non-lethal "webbed up" knockouts |

## Build for Android / iOS

```bash
npm install
npm run android      # adds the platform, syncs www/, opens Android Studio
npm run ios          # macOS + Xcode only
```

After adding a platform, lock it to landscape:
- **Android:** `android:screenOrientation="sensorLandscape"` on the main activity in `AndroidManifest.xml`.
- **iOS:** Info.plist `UISupportedInterfaceOrientations` → landscape left/right.

Run `npm run cap:sync` again after any change in `www/`. Profile the game on a baseline phone early. Battery saver in Settings drops the pixel ratio and view distance.

## Tests

```bash
npm start &          # server on :8123
npm test             # auto-plays all six missions, fails on any JS error
npm run test:mechanics   # swinging, climbing, combat, boss phases, touch/death/pause flows
```

Screenshots go to `test/shots/`.

## Project structure

```
www/
  index.html        HUD, menus, touch controls, styles
  assets/           hero rig, people/ (realistic avatars), art/ + story/ (your images), HDRI, textures
  vendor/           three.module.min.js (r160) + addons (GLTF, bloom, water…)
  js/assets.js      asset loading + animation retargeting
  js/rig.js         rigged characters: mocap clips + bone-aim action layers
  js/render.js      HDR environment, bloom, shadows, quality tiers
  js/textures.js    painted PBR facades, asphalt, containers
  js/crowd.js       pedestrians, street conversations, reactions
  js/voice.js       spoken dialogue (speech synthesis) + lip sync
  js/map.js         minimap and full city map
  js/weather.js     rain, lightning
  js/main.js        boot, loop, mission runner, game flow
  js/world.js       procedural city, harbour arena, lab, collision queries
  js/neon.js        neon signs, LED screens, shopfronts, fire escapes, skyline, haze, birds
  js/player.js      hero controller (move, swing, climb, combat)
  js/enemies.js     enemies, Mantis, Bulwark, NPCs, projectiles
  js/missions.js    the six missions (steps, dialogue, checkpoints)
  js/camera.js      third-person and cutscene camera
  js/models.js      procedural character models and pose animation
  js/ui.js, input.js, audio.js, fx.js, state.js
```

## Next steps

- Add dedicated mocap clips (jump, punch, climb, swing) from Mixamo. `rig.js` currently layers these actions onto the run and idle clips by aiming bones.
- Commission a unique hero model; any Mixamo-rigged glTF drops in through `makeRig`.
- Move saves to IndexedDB if cloud sync is added (validate on the server, per the spec).
- Add music and voice-over; the dialogue system already times lines and shows subtitles.
