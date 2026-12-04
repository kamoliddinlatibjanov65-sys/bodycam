# BODYCAM TDM

First-person 5v5 team deathmatch rendered like chest-mounted bodycam footage
(fisheye lens, chromatic aberration, grain, scanlines, REC overlay, camera bounce).
Built with three.js. No build step and no `npm install`.

## Run it in VS Code

**Option A: Live Server (easiest)**
1. Open this folder in VS Code (`File > Open Folder`).
2. Install the recommended extension **Live Server** (VS Code will suggest it).
3. Right-click `index.html` > **Open with Live Server**.

**Option B: Node**
```
node serve.js        # or: npm start
```
Then open http://localhost:8080

An internet connection is needed the first time because three.js loads from a CDN (see the `importmap` in `index.html`).
Opening `index.html` by double-click will NOT work, since ES modules need a web server.

## Controls
| Key | Action |
|---|---|
| WASD | Move |
| Mouse / LMB | Look / fire |
| RMB | Aim down sights |
| Shift | Sprint |
| C | Crouch |
| Space | Jump (can vault ~1 m cover) |
| R | Reload |
| 1 / 2 / 3 | Primary / pistol / karambit |
| F | Quick knife (press again to go back) |
| L | Flashlight (weapon-mounted) |
| G / H / J | Throw frag / flash / smoke grenade (one press each) |
| B | Bandage (stops bleeding, +20 HP) |
| T | Inspect weapon (knife flips); firing, aiming, sprinting or reloading cancels |
| V | Switch camera: bodycam right / bodycam left / first person |
| Tab | Scoreboard |

You are on BLUE (south). First team to 30 kills, or the higher score at 8:00, wins.
Pick Easy / Normal / Hard on the start screen (changes bot aim and reaction time).

## Menu
The start screen is a menu: **Deploy**, **Loadout** (primary + sidearm cards with stat bars), **Settings** (difficulty, camera, mouse sensitivity, volume, field of view) and **Controls**.

## Weapons (pick your primary and sidearm in the Loadout menu)
| Weapon | Role |
|---|---|
| M4A1 | Balanced assault rifle with a red-dot sight |
| UMP45 | .45 ACP SMG, hits hard up close, 25 rounds |
| DBS | Double-barrel shotgun: 2 shells, 10 pellets, one-shot kill up close; break-open reload, shell by shell |
| SR-25 | Scoped marksman rifle, bolt-action: one shot per second, 2-shot body kill / 1-shot headshot |
| Karambit | Melee (slot 3 or F). Slash hits in a forgiving arc for 50, a hit in the back kills instantly. Silent. |
| AK-74 | Assault rifle, hits harder (31) but kicks harder than the M4A1, iron sights |
| M249 | Light machine gun: 100-round belt in an ammo box, very long reload, wide spread when moving |
| M9 | Default sidearm (slot 2) |
| M66 .357 | Revolver sidearm: 3-shot body kill, one-shot headshot. Cylinder swings out and you load round by round (fumbles under distress) |

## Grenades, bleeding, attachments
- **Grenades** (per life: 2 frag, 2 flash, 1 smoke). Frag: LOS-checked blast with falloff. Flash: blinds you / bots depending on distance and where they look, and rings your ears. Smoke: 16 s cloud bots can't see through. Bots throw frags and flashes too.
- **Bleeding**: a hit of 18+ damage can open a wound (HP drains to a floor of 10, no regen, distress floor). **B** bandages it; it takes longer and can be fumbled under distress.
- **Suppression**: near-miss bullets darken the edges of your view, shake you and nudge distress up.
- **Attachments** (Loadout menu): suppressor (quiet, no flash, bots hear less), extended mag, laser (visible beam + dot, tighter hip fire).
- **Radio**: bots call out contacts, reloads, grenades and kills (your team's lines show top-left) and share enemy positions with nearby teammates.

## Game modes (pick on the main menu)
- **Team Deathmatch**: first team to 30 kills.
- **Gun Game**: every kill moves you up a ladder (shotgun, SMG, AK, M4, revolver, pistol, SR-25, M249, karambit). Getting knifed drops you a level. First to land the knife kill wins; bots climb a ladder too.
- **Hardcore**: no HUD or crosshair, 2.5x damage, first to 20.
- **Last Stand**: you and four allies against up to 10 waves. No respawns mid-wave; downed allies (and you) return between waves with a resupply. Each wave is bigger, tougher and more accurate, and bots start throwing grenades from wave 3.

## Bodycam realism, night FX and weather
- **Bodycam glitches** (Settings, on by default): the feed occasionally drops frames and tears (more often when hurt or in distress), the auto-exposure closes on bright flashes and slowly recovers, and day maps get a sun lens flare (hidden behind walls and in rain).
- **Night FX**: enemy gunfire and metal sparks briefly light up nearby walls, and low mist drifts over the water on the shipyard.
- **Weather** (Settings): CLEAR / RAIN / STORM. Rain streaks, heavier fog, wet and darker surfaces, rain drops refracting on the lens, a rain sound bed; storms add lightning flashes and delayed thunder.

## Settings, key rebinding and stats
- **Rebind keys**: Main menu -> CONTROLS (or the pause menu -> KEY BINDINGS). Click an action, press the new key (Esc cancels). If the key is already used, the two actions swap.
- **Pause menu** (Esc in a match): sensitivity / volume / FOV sliders, key bindings, LEAVE MATCH.
- **Saved automatically** (browser localStorage): sliders, difficulty, camera, distress preset, weather, glitches, map, mode, loadout, attachments and key bindings.
- **Career stats** (Main menu -> STATS): matches, wins, kills, deaths, K/D, headshots, accuracy, damage, best streak, medals, best Last Stand wave, Gun Game wins.

## Killstreaks and vision attachments
- **Killstreaks** (your current streak resets when you die, earned rewards are kept; press **X** to use the oldest): 3 kills = **UAV** (25 s, red markers on every enemy through walls), 5 = **Supply drop** (crate parachutes in nearby, walk over it for full ammo, grenades, bandages and health), 7 = **Airstrike** (marks where you aim; a jet drops a line of bombs along your line of sight after ~3.5 s; allies are spared, you are not, so keep your distance).
- **Night vision** attachment (Loadout): **N** toggles a green phosphor view for the dark maps. Flashbangs hit much harder while it is on.
- **Thermal scope** attachment (M4, AK, M249, SR-25): aim down sights: a round thermal lens in the middle of the screen (the rest stays normal) shows enemies glowing orange and allies cool white, through smoke but not walls.

## Maps (pick on the main menu)
- **WAREHOUSE** (new): 60 x 60 m night close-quarters map: a big warehouse with racks, a central block and four wide doors, ringed by a street with cars and barriers.
- **Factory yard** (day): central warehouse, two side buildings, crates.
- **Night shipyard**: dark container yard lit by floodlight pools, gantry crane over the centre lane, two offices, quay edges with moored ships and water on both sides. Point-symmetric, so both teams get the same map. Press **L** for your weapon flashlight.
Map data lives in `js/layout.js` (yard) and `js/layout_ship.js, js/layout_cqb.js (warehouse)` (shipyard); `js/world.js` builds either one.

## Distress presets
Settings > DISTRESS: **Off**, **Mild** (default), **Realistic**, **Brutal**. They scale how much hits, shooting and low health push your distress up.

## Medals and killcam
Kills pop medals: HEADSHOT, BACKSTAB, LONGSHOT, DOUBLE/TRIPLE/MULTI KILL, CLUTCH, CALM KILL, NERVES OF STEEL (kill while distress is high), REVENGE, streaks. When you die, the feed drops (SIGNAL LOST) and then switches to the killer's bodycam with their name, weapon, distance and headshot flag. Red arrows around the screen show which direction you were hit from.

## Camera modes
Pick on the start screen, switch any time with **V**:
- **Bodycam · right / left**: the camera sits on the side of the helmet (you can see the helmet edge), crosshair on. The gun is held in front of your body so it appears off to one side; shots go where the crosshair points.
- **First person**: eye-level centred camera, no crosshair, lens distortion eased off. Sights line up with the screen centre so aiming down sights is the way to hit things.

## Distress
The DISTRESS bar fills when you take hits and when your health is low. The higher it is:
the more your weapon and view tremble, the wider your shots spread, the slower you reload
(and you can fumble the magazine), and the more tunnel vision, heartbeat and heavy breathing you get.
Firing adds a little distress with every shot (up to a cap, shotguns add more), so long spray-and-pray makes your hands shake. It calms down slowly once nobody is hitting you, and **much faster while you are hidden**: no enemy has had eyes on you for 2.5 s and you aren't shooting (crouch for even faster calming; the bar turns green and reads CONCEALED · CALMING). Tune it in `js/config.js` (`player.stress*`).

### Stressed reloads
A reload is a sequence you can watch your support hand perform: it leaves the handguard and closes on the
magazine, pulls it out and lets it fall (it clatters on the floor), dips away to the pouch, brings up a fresh
mag, seats it with a palm slap, and returns to the handguard as the bolt is released.
When you are calm it takes the normal time. When your distress is high:
- every step is slower (up to ~90% longer)
- the new mag can **miss the magwell**: the hand jabs it in beside the well, it strikes the side, the gun jolts and the mag bounces off, up to 3 times ("CAN'T SEAT THE MAG")
- above ~50% distress it can **slip out of your fingers**: the mag drops, your hand snatches at it, then goes back to the pouch for another ("MAG SLIPPED!")
- your hands shake much harder while you fiddle with it
- shotgun: each shell can fumble and cost extra time

Distress builds up gradually: hits raise a target level and your actual distress climbs toward it at
`player.stressRiseRate` per second (lower = slower build-up; `stressPerDamage` sets how much each hit adds).
Tune reloads with `player.stressMiss*`, `stressSlip*` and `stressShellFumble` in `js/config.js`.

## Bots
Camo uniforms, plate carrier with pouches, helmet with goggles / NVG mount, headset, gloves, knee pads, packs, radio and a chest bodycam with a blinking REC light. Each weapon has its own model. Bots track your height with head and gun, kick on recoil, flinch when hit, cant the gun while reloading and breathe when idle.

## End of match
Victory / defeat banner with confetti on a win, a MATCH MVP card (best performer on the field), and a counting-up performance card with accuracy, headshots, damage, best streak, rank and an S–D grade.

## Death
Bots fall away from the shot (backwards, face-down or sideways), headshots snap the head back,
some crumple at the knees first, and they leave a blood pool. When you die your camera falls
and the bodycam feed tears into static: SIGNAL LOST.

## Project layout
```
index.html          page + HUD markup + three.js import map
css/style.css       HUD / menus
js/config.js        ALL tunables: weapons, bot skill, bodycam look, match rules
js/main.js          wires everything together, game loop
js/layout.js        yard map as pure data (walls, cover, spawns, waypoints)
js/layout_ship.js   night shipyard map as pure data
js/world.js         builds meshes, procedural textures, lights, shadows
js/nav.js           grid + A* pathfinding for bots
js/bots.js          bot AI (patrol, hear gunfire, chase, strafe, burst fire)
js/botview.js       soldier 3D model + animation
js/player.js        input, movement, collision, shooting, camera bob
js/viewmodel.js     first-person weapon + hands
js/weapons.js       ammo / fire rate / reload state
js/combat.js        hitscan, line of sight, damage falloff, headshots
js/match.js         scoring, timer, respawns
js/effects.js       tracers, muzzle flash, impacts, blood, bullet holes
js/audio.js         procedural sound (no audio files)
js/bodycam.js       post-process shader: the bodycam look
js/hud.js           DOM overlay
serve.js            optional tiny static server
```

## Tweaking
Everything you will want to change is in `js/config.js`: damage, fire rate, recoil,
bot accuracy, kill limit, and the bodycam look (`cam.fisheye`, `cam.grain`,
`cam.pixelate` for a compressed-video feel, camera name / unit ID text).
Add `?debug` to the URL to skip the menu (exposes `window.__game` in the console).


## Files added in the last stages
`js/grenades.js` (grenades + smoke), `js/weather.js`, `js/store.js` (saved settings/stats), `js/layout_cqb.js` (warehouse map).

## Latest changes
- Faster start: boot screen ~1 s, deploy countdown 1.6 s.
- Every menu panel has a BACK button at the top-left (Esc also goes back).
- Grenades are one press each: G frag, H flash, J smoke (rebindable). No switching.
- SMG is now the UMP45 (.45 ACP, polymer body, rail, skeletal stock); the shotgun is the DBS double-barrel (2 shells, barrels break open to reload).
- Killstreaks (UAV / supply drop / airstrike, key X) and night vision (N) + thermal scope attachments. See "Killstreaks and vision attachments" above.
- **Wallbang**: your bullets punch through thin cover (up to 2 walls/crates/barriers, each up to ~0.4-1.2 m thick depending on the gun) and lose 45% damage per surface. Shotguns, melee and bots don't penetrate.
- **Laser** now follows the barrel (not the crosshair). Attachments are listed at the top of the Loadout menu.
- **Desert Eagle** (sidearm): .50 AE, 7 rounds, two-shot body kill, big recoil. Thermal scope is now a lens-only effect (enemies orange, allies white).
- **Secret**: if you finish the match as MVP but are down when it ends, a little soldier in the MVP card salutes.
- **Thermal scope**: only the sight circle is thermal; enemies orange, allies white. Every ~4 s a sensor ping shows enemies within 45 m through walls for ~1.4 s.
- New weapon: **AS VAL** (integrally suppressed carbine: silent, no muzzle flash, 880 rpm, 20 rounds).
- The MVP **salute** secret was already in: finish the match as MVP while you're down and the MVP card shows the soldier saluting ("o7").

## Latest: Desert Eagle kit + balisong
- Desert Eagle takes SUPPRESSOR, LASER, EXT MAG and the new RED DOT sight (reflex optic; red dot sits on the sight line; also fits rifles, SMG, pistols, revolver, shotgun, AS VAL). RED DOT and THERMAL are mutually exclusive.
- New melee: BALISONG (butterfly knife, faster swings). Pick KARAMBIT or BALISONG in Loadout > MELEE (saved). Works with F / 3, Gun Game humiliation, backstabs.
- Visuals (optic, blade/handle animation) are unverified in a real browser.

## Sliding
Sprint forward, then press crouch (C / Ctrl): you skid low along the ground, speed bleeds off over ~0.9 s, then you stand. Jump cancels the slide. 1.4 s cooldown. Untested in a real browser.
