// ---------------------------------------------------------------
// config.js  -  every tunable number in one place
// ---------------------------------------------------------------

export const CFG = {
  // ---- match rules ----
  match: {
    killLimit: 30,          // first team to this many kills wins
    timeLimit: 8 * 60,      // seconds
    teamSize: 5,            // per side (player counts as one of BLUE)
    respawnDelay: 4,        // seconds (bots)
    playerRespawnDelay: 5,  // seconds
  },

  // ---- player ----
  player: {
    height: 1.7,
    crouchHeight: 1.1,
    radius: 0.35,
    walkSpeed: 3.6,
    sprintSpeed: 6.2,
    crouchSpeed: 1.8,
    jumpSpeed: 4.6,
    gravity: 14,
    accel: 38,
    friction: 10,
    maxHealth: 100,
    regenDelay: 8,          // seconds without damage before regen starts
    regenRate: 6,           // hp per second
    sensitivity: 0.0022,    // radians per pixel
    fov: 78,
    // ---- distress: rises when you get hit / are badly hurt ----
    stressPerDamage: 1 / 110,   // damage taken raises the distress TARGET (110 dmg in a short time = full panic)
    stressRiseRate: 0.18,       // how fast actual distress climbs toward the target, per second (lower = slower build-up)
    stressCalmDelay: 5,         // seconds after the last hit before you start calming down
    stressCalmRate: 0.06,       // per second
    stressReloadPenalty: 0.9,   // reload takes up to +90% longer at full distress
    stressFumbleChance: 0.55,   // chance (scaled by distress) of a fumbled mag
    stressFumbleTime: 0.6,      // extra seconds for a fumble
    // ---- passive distress: firing builds it, staying out of sight calms it ----
    stressPerShot: 0.012,       // each shot raises the distress target by this (x weapon factor, see stressShot in weapon cfg)
    stressShotCap: 0.6,         // shooting alone can't push the target above this (taking hits can)
    concealTime: 2.5,           // seconds no enemy has had line of sight to you before you count as hidden
    stressHideRate: 0.2,        // calm-down per second while hidden (normal calm is stressCalmRate, after stressCalmDelay)
    stressHideCrouch: 1.5,      // multiplier when hidden AND crouching
    stressSpread: 1.6,          // extra aim spread at full distress
    stressTremor: 1.0,          // weapon shake multiplier
    // ---- stressed reloads: the new mag misses the magwell, or slips out of your hand ----
    stressMissFrom: 0.2,        // distress below this never causes a missed insertion
    stressMissScale: 3.5,       // bigger = more misses as distress climbs (max 3 per reload)
    stressMissTime: 0.4,        // seconds each missed attempt adds
    stressSlipFrom: 0.5,        // distress needed before a mag can slip out of your hand
    stressSlipChance: 0.6,      // slip chance at full distress
    stressSlipTime: 0.85,       // seconds lost fetching a fresh mag after a slip
    stressShellFumble: 0.6,     // shotgun: chance (scaled by distress) a shell fumbles
  },

  // ---- bots ----
  bot: {
    radius: 0.35,
    speed: 3.2,
    runSpeed: 5.2,
    sightRange: 55,
    fovDeg: 130,
    reactionTime: 0.45,     // seconds before a bot starts shooting once it sees you
    aimError: 0.055,        // radians of base inaccuracy
    aimErrorMoving: 0.03,   // extra error while moving
    burstMin: 3,
    burstMax: 7,
    health: 100,
    hearingRange: 28,
  },

  // ---- weapons ----
  weapons: {
    rifle: {
      name: 'M4A1',
      adsFov: 58,
      auto: true,
      damage: 27,
      headMult: 2.4,
      rpm: 760,
      mag: 30,
      reserve: 150,
      reload: 2.3,
      spread: 0.004,        // radians, standing still hip/ads mix
      spreadMove: 0.018,
      spreadMax: 0.05,
      spreadPerShot: 0.004,
      recoilPitch: 0.011,
      recoilYaw: 0.004,
      range: 120,
      falloffStart: 35,
      falloffMin: 0.6,
      pellets: 1,
      sound: 'rifle',
    },
    pistol: {
      name: 'M9', blurb: 'Pistol · 15 rounds, quick reload',
      adsFov: 64,
      auto: false,
      damage: 24,
      headMult: 2.5,
      rpm: 400,
      mag: 15,
      reserve: 75,
      reload: 1.7,
      spread: 0.005,
      spreadMove: 0.016,
      spreadMax: 0.04,
      spreadPerShot: 0.009,
      recoilPitch: 0.018,
      recoilYaw: 0.005,
      range: 80,
      falloffStart: 20,
      falloffMin: 0.55,
      pellets: 1,
      sound: 'pistol',
    },
    smg: {
      name: 'UMP45', blurb: 'SMG · .45 ACP, hits harder than most SMGs up close',
      auto: true, damage: 24, headMult: 2.1, rpm: 620, mag: 25, reserve: 125, reload: 2.1,
      spread: 0.005, spreadMove: 0.016, spreadMax: 0.05, spreadPerShot: 0.004,
      recoilPitch: 0.0085, recoilYaw: 0.004,
      range: 85, falloffStart: 20, falloffMin: 0.45, pellets: 1, sound: 'smg',
    },
    shotgun: {
      name: 'DBS', blurb: 'Double-barrel · 2 shells, one-shot kill up close',
      // break action: both shells go in one at a time, then it snaps shut
      auto: false, damage: 13, headMult: 1.5, rpm: 170, mag: 2, reserve: 24, reload: 0.6,
      perShell: true, shellTime: 0.6,
      spread: 0.04, spreadMove: 0.05, spreadMax: 0.075, spreadPerShot: 0.0,
      recoilPitch: 0.07, recoilYaw: 0.015,
      range: 45, falloffStart: 8, falloffMin: 0.2, pellets: 10, sound: 'shotgun',
    },
    ak: {
      name: 'AK-74', blurb: 'Assault rifle · hits harder, kicks harder',
      auto: true, damage: 31, headMult: 2.3, rpm: 650, mag: 30, reserve: 150, reload: 2.5, adsFov: 58,
      spread: 0.005, spreadMove: 0.02, spreadMax: 0.055, spreadPerShot: 0.0045,
      recoilPitch: 0.015, recoilYaw: 0.007,
      range: 110, falloffStart: 32, falloffMin: 0.55, pellets: 1, sound: 'ak',
    },
    val: {
      name: 'AS VAL', blurb: 'Integrally suppressed · silent, no muzzle flash, fast',
      auto: true, damage: 26, headMult: 2.2, rpm: 880, mag: 20, reserve: 100, reload: 2.2, adsFov: 60,
      spread: 0.005, spreadMove: 0.019, spreadMax: 0.05, spreadPerShot: 0.0032,
      recoilPitch: 0.0085, recoilYaw: 0.0045,
      range: 70, falloffStart: 22, falloffMin: 0.45, pellets: 1, sound: 'smg', suppressed: true,
    },
    lmg: {
      name: 'M249', blurb: 'Light machine gun · 100 rounds, slow reload',
      auto: true, damage: 25, headMult: 2.0, rpm: 700, mag: 100, reserve: 200, reload: 5.4, adsFov: 62,
      spread: 0.007, spreadMove: 0.03, spreadMax: 0.065, spreadPerShot: 0.0028,
      recoilPitch: 0.0085, recoilYaw: 0.005,
      range: 110, falloffStart: 35, falloffMin: 0.55, pellets: 1, sound: 'lmg',
    },
    deagle: {
      name: 'DESERT EAGLE', blurb: 'Hand cannon · .50 AE, 7 rounds, 2-shot kills',
      auto: false, damage: 52, headMult: 2.3, rpm: 190, mag: 7, reserve: 35, reload: 2.0, adsFov: 64,
      spread: 0.004, spreadMove: 0.018, spreadMax: 0.045, spreadPerShot: 0.022,
      recoilPitch: 0.05, recoilYaw: 0.012,
      range: 90, falloffStart: 28, falloffMin: 0.6, pellets: 1, sound: 'deagle',
    },
    revolver: {
      name: 'M66 .357', blurb: 'Revolver · 3-shot body kill, loads round by round',
      // loaded one round at a time with the cylinder swung out (fumbles badly under stress)
      auto: false, damage: 45, headMult: 2.5, rpm: 150, mag: 6, reserve: 36, reload: 0.5, perShell: true, shellTime: 0.5, adsFov: 64,
      spread: 0.004, spreadMove: 0.016, spreadMax: 0.04, spreadPerShot: 0.02,
      recoilPitch: 0.045, recoilYaw: 0.01,
      range: 90, falloffStart: 25, falloffMin: 0.6, pellets: 1, sound: 'revolver',
    },
    knife: {
      name: 'KARAMBIT', blurb: 'Melee · silent, backstab = instant kill',
      melee: true, auto: false, damage: 50, backstab: 100, headMult: 1, rpm: 95, mag: 1, reserve: 0, reload: 1,
      spread: 0, spreadMove: 0, spreadMax: 0, spreadPerShot: 0, recoilPitch: 0, recoilYaw: 0,
      range: 1.9, falloffStart: 99, falloffMin: 1, pellets: 1, sound: 'knife', adsFov: 78,
    },
    balisong: {
      name: 'BALISONG', blurb: 'Melee · butterfly knife, faster swings, backstab = instant kill',
      melee: true, auto: false, damage: 45, backstab: 100, headMult: 1, rpm: 120, mag: 1, reserve: 0, reload: 1,
      spread: 0, spreadMove: 0, spreadMax: 0, spreadPerShot: 0, recoilPitch: 0, recoilYaw: 0,
      range: 1.8, falloffStart: 99, falloffMin: 1, pellets: 1, sound: 'knife', adsFov: 78,
    },
    dmr: {
      name: 'SR-25', blurb: 'Marksman rifle · scoped, 2-shot kills',
      // rpm 60 = one shot per second: you have to cycle the bolt before the next shot
      auto: false, damage: 85, headMult: 2.6, rpm: 60, mag: 10, reserve: 50, reload: 2.6,
      spread: 0.0015, spreadMove: 0.02, spreadMax: 0.04, spreadPerShot: 0.006,
      recoilPitch: 0.045, recoilYaw: 0.008, cycle: true,
      range: 200, falloffStart: 80, falloffMin: 0.8, pellets: 1, sound: 'dmr',
      scope: true, adsFov: 20,
    },
  },

  // ---- game modes (picked in the main menu) ----
  modes: {
    tdm:       { name: 'TEAM DEATHMATCH', blurb: 'First team to 30 kills' },
    gungame:   { name: 'GUN GAME', blurb: 'Every kill upgrades your gun. Finish with a knife kill',
                 ladder: ['shotgun', 'smg', 'ak', 'rifle', 'revolver', 'pistol', 'dmr', 'lmg', 'knife'] },
    hardcore:  { name: 'HARDCORE', blurb: 'No HUD, no crosshair, 2.5x damage', dmgMult: 2.5, killLimit: 20 },
    laststand: { name: 'LAST STAND', blurb: 'You + 4 allies vs. endless waves. No respawns mid-wave', maxWave: 10, intermission: 7 },
  },

  // ---- grenades (G throws, Q cycles type) ----
  grenades: {
    frag:  { name: 'FRAG',  fuse: 2.4, radius: 8,  damage: 170 },
    flash: { name: 'FLASH', fuse: 1.7, radius: 16 },
    smoke: { name: 'SMOKE', fuse: 1.3, radius: 4.8, life: 16 },
    throwSpeed: 15,
    start: { frag: 2, flash: 2, smoke: 1 },
  },

  // ---- bleeding (a hard hit can open a wound; B bandages it) ----
  bleed: {
    chance: 0.5, minDamage: 18, rate: 2.0, floor: 10,      // hp/s lost, never bleeds you below `floor`
    bandageTime: 3.0, bandages: 3, heal: 20, relief: 0.2,
  },

  // ---- weapon attachments (toggled in the Loadout menu) ----
  attachments: {
    suppressor: {
      name: 'SUPPRESSOR', blurb: 'quiet, no flash, bots hear you less; -6% damage',
      guns: ['rifle', 'smg', 'ak', 'dmr', 'lmg', 'pistol', 'deagle'],
      mods: (c) => ({ ...c, damage: c.damage * 0.94, recoilPitch: c.recoilPitch * 0.85, recoilYaw: c.recoilYaw * 0.85, suppressed: true }),
    },
    extmag: {
      name: 'EXT MAG', blurb: '+50% rounds, 15% slower reload',
      guns: ['rifle', 'smg', 'ak', 'dmr', 'pistol', 'deagle'],
      mods: (c) => ({ ...c, mag: Math.round(c.mag * 1.5), reserve: Math.round(c.reserve * 1.2), reload: c.reload * 1.15 }),
    },
    nvg: {
      name: 'NIGHT VISION', blurb: 'N toggles green night vision (flashes blind it)',
      guns: ['rifle', 'smg', 'ak', 'lmg', 'pistol', 'revolver', 'shotgun', 'dmr', 'deagle'],
      mods: (c) => c,
    },
    thermal: {
      name: 'THERMAL SCOPE', blurb: 'aim down sights: heat signatures, sees through smoke',
      guns: ['rifle', 'ak', 'lmg', 'dmr'],
      mods: (c) => ({ ...c, adsFov: Math.min(c.adsFov || 60, 46), thermal: true }),
    },
    reddot: {
      name: 'RED DOT', blurb: 'reflex sight: clear view, faster aim, a little less recoil',
      guns: ['rifle', 'smg', 'ak', 'val', 'lmg', 'pistol', 'revolver', 'deagle', 'shotgun'],
      mods: (c) => ({ ...c, recoilPitch: c.recoilPitch * 0.92, reddot: true }),
    },
    laser: {
      name: 'LASER', blurb: 'visible red dot; much tighter hip fire',
      guns: ['rifle', 'smg', 'ak', 'val', 'lmg', 'pistol', 'revolver', 'shotgun', 'deagle'],
      mods: (c) => ({ ...c, spread: c.spread * 0.7, spreadMove: c.spreadMove * 0.65, laser: true }),
    },
  },

  // ---- killstreak rewards (press the streak key to use the oldest one) ----
  streaks: {
    uav:       { name: 'UAV',         at: 3, dur: 25 },
    supply:    { name: 'SUPPLY DROP', at: 5 },
    airstrike: { name: 'AIRSTRIKE',   at: 7, radius: 7.5, damage: 220, bombs: 7, spacing: 4.5, delay: 3.5 },
  },

  // ---- bodycam look ----
  cam: {
    fisheye: 0.22,          // barrel distortion strength
    chroma: 0.0028,         // chromatic aberration
    grain: 0.09,
    vignette: 0.55,
    saturation: 0.82,
    contrast: 1.12,
    scanlines: 0.05,
    pixelate: 0.0,          // 0 = off. e.g. 0.6 for a compressed look
    bobAmount: 0.045,       // camera head-bob (bodycams bounce a lot)
    bobSpeed: 9.5,
    sway: 0.012,
    cameraName: 'AXON BODY 4',
    unitId: 'X81039472',
    // fake clock start (set to null to use real clock)
    fakeStart: null,
  },

  // ---- world ----
  world: {
    size: 90,               // map is size x size metres, centred on origin
    cell: 1,                // nav grid cell size
    fogDensity: 0.012,
    sunColor: 0xffe2b0,
    skyColor: 0x9db4c8,
    groundColor: 0x6b6a62,
  },

  teams: {
    BLUE: { id: 0, name: 'BLUE', color: 0x2a6bff },
    RED:  { id: 1, name: 'RED',  color: 0xff3b2a },
  },
};

export const TEAM = { BLUE: 0, RED: 1 };

// ---- key bindings (rebindable in Controls / pause menu) ----
export const DEFAULT_BINDS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', crouch: 'KeyC',
  nvg: 'KeyN', streak: 'KeyX', reload: 'KeyR', slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3', knife: 'KeyF', torch: 'KeyL',
  nadeFrag: 'KeyG', nadeFlash: 'KeyH', nadeSmoke: 'KeyJ', bandage: 'KeyB', inspect: 'KeyT', view: 'KeyV',
};
export const BIND_LABELS = {
  forward: 'Move forward', back: 'Move back', left: 'Strafe left', right: 'Strafe right', jump: 'Jump / vault', sprint: 'Sprint',
  nvg: 'Night vision', streak: 'Use killstreak', crouch: 'Crouch', reload: 'Reload', slot1: 'Primary', slot2: 'Sidearm', slot3: 'Knife', knife: 'Quick knife', torch: 'Flashlight',
  nadeFrag: 'Throw FRAG', nadeFlash: 'Throw FLASH', nadeSmoke: 'Throw SMOKE', bandage: 'Bandage', inspect: 'Inspect weapon', view: 'Switch camera',
};
