// ---------------------------------------------------------------
// main.js  -  wires every module together and runs the game loop
// ---------------------------------------------------------------
import * as THREE from 'three';
import { CFG, TEAM, DEFAULT_BINDS, BIND_LABELS } from './config.js';
import { loadStore, saveStore } from './store.js';
import { buildWarehouse } from './layout_cqb.js';
import { buildLayout } from './layout.js';
import { buildShipyard } from './layout_ship.js';
import { NavGrid } from './nav.js';
import { World } from './world.js';
import { Effects } from './effects.js';
import { AudioSys } from './audio.js';
import { ViewModel } from './viewmodel.js';
import { Player } from './player.js';
import { Bot } from './bots.js';
import { BotView } from './botview.js';
import { Match } from './match.js';
import { HUD } from './hud.js';
import { Bodycam } from './bodycam.js';
import { Grenades } from './grenades.js';
import { Weather } from './weather.js';
import { Streaks } from './streaks.js';
import { losClear } from './combat.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const params = new URLSearchParams(location.search);

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens in the bodycam shader
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CFG.player.fov, 1, 0.05, 250);
scene.add(camera);

const MAPS = {
  yard: { name: 'FACTORY YARD', blurb: 'Daylight · warehouse, side buildings, crates', build: buildLayout },
  cqb: { name: 'WAREHOUSE', blurb: 'Night · close quarters: big warehouse, racks, tight doors, street ring', build: buildWarehouse },
  ship: { name: 'NIGHT SHIPYARD', blurb: 'Night · containers, gantry crane, quay. Bring a flashlight (L)', build: buildShipyard },
};
let layout = buildLayout();
let world = new World(scene, layout);
let nav = new NavGrid(layout.boxes, layout.size, CFG.world.cell);
let mapId = 'yard';

// swap the whole map (menu only, before a match starts)
function loadMap(id) {
  if (id === mapId || !MAPS[id]) return;
  mapId = id;
  world.dispose();
  layout = MAPS[id].build();
  world = new World(scene, layout);
  nav = new NavGrid(layout.boxes, layout.size, CFG.world.cell);
  ctx.world = layout;
  ctx.nav = nav;
  ctx.grenades?.clear();
  ctx.streaks?.reset();
  effects.night = !!layout.theme?.night;
  weather.attach(world);
}
const bodycam = new Bodycam(renderer);

function resize() {
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  bodycam.resize(window.innerWidth, window.innerHeight, pr);
}
window.addEventListener('resize', resize);
resize();

// ---------- game objects ----------
const audio = new AudioSys();
const effects = new Effects(scene);
const hud = new HUD();
const ctx = {
  time: 0, actors: [], world: layout, nav, effects, audio,
  match: null, player: null, difficulty: 'normal', mode: { id: 'tdm' },
};

effects.night = !!layout.theme?.night;
const weather = new Weather(scene, ctx);
weather.attach(world);

const vm = new ViewModel(camera);
const player = new Player(camera, ctx, vm, hud);
player.bind(canvas);
ctx.player = player;
ctx.actors.push(player);
ctx.grenades = new Grenades(scene, ctx);
ctx.streaks = new Streaks(scene, ctx, hud);
// team radio: only your own team's callouts are heard
ctx.callout = (bot, text) => {
  if (bot.team !== player.team || !player.alive) return;
  hud.radio(bot.name, text);
  audio.radio();
};

const NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'Indigo', 'Juliet'];
const bots = [];
const views = [];
for (let i = 0; i < CFG.match.teamSize * 2 - 1; i++) {
  const team = i < CFG.match.teamSize - 1 ? TEAM.BLUE : TEAM.RED;
  const bot = new Bot(team, `${team === TEAM.BLUE ? 'B' : 'R'}-${NAMES[i % NAMES.length]}`, ctx);
  bots.push(bot);
  ctx.actors.push(bot);
  views.push(new BotView(scene, bot));
}

const match = new Match(ctx);
ctx.match = match;
match.on('kill', (e) => hud.addKill(e));
match.on('kill', ({ killer, victim }) => {
  if (killer === player && victim !== player) ctx.streaks.onKill(player.streak);
  if (killer && !killer.isPlayer && killer.say && victim !== killer) killer.say(victim.isPlayer ? 'Got him!' : 'Target down!', 4);
});
// ---------- medals ----------
let lastKillT = -99, multi = 0;
match.on('kill', ({ killer, victim, head, weapon }) => {
  if (!killer || !killer.isPlayer || victim === killer) return;
  const t = ctx.time, out = [];
  multi = t - lastKillT < 4 ? multi + 1 : 1;
  lastKillT = t;
  const d = Math.round(Math.hypot(victim.pos.x - player.pos.x, victim.pos.z - player.pos.z));
  if (weapon === 'KARAMBIT' || weapon === 'BALISONG') out.push(player.lastBackstab ? ['BACKSTAB', 'silent and instant'] : ['KNIFE KILL', 'up close']);
  else if (head) out.push(['HEADSHOT', weapon || '']);
  if (d >= 45 && weapon !== 'KARAMBIT' && weapon !== 'BALISONG') out.push(['LONGSHOT', d + ' m']);
  if (multi === 2) out.push(['DOUBLE KILL', '']);
  else if (multi === 3) out.push(['TRIPLE KILL', '']);
  else if (multi >= 4) out.push(['MULTI KILL', 'x' + multi]);
  if (player.health < 25) out.push(['CLUTCH', 'barely alive']);
  if (player.distress > 0.6) out.push(['NERVES OF STEEL', 'shaking, but on target']);
  else if (player.distress < 0.1 && out.length === 0 && player.distressPreset !== 'off') out.push(['CALM KILL', '']);
  if (player.lastKiller === victim) out.push(['REVENGE', victim.name]);
  if (player.streak === 5) out.push(['ON A ROLL', '5 kill streak']);
  if (player.streak === 10) out.push(['UNSTOPPABLE', '10 kill streak']);
  if (!out.length) return;
  player.stats.medals = (player.stats.medals || 0) + out.length;
  out.slice(0, 3).forEach(([a, b], i) => setTimeout(() => { hud.medal(a, b); audio.medal(); }, i * 250));
});
match.on('hit', (e) => { hud.hitMarker(e.head, e.kill); audio.hitTick(e.head); });
match.on('end', ({ winner }) => endMatch(winner));
match.on('wave', ({ wave }) => { hud.message(`WAVE ${wave}`, 2.5); audio.beep(); });
match.on('clear', ({ wave }) => { hud.message(`WAVE ${wave} CLEARED`, 2.5); audio.jingle(true); });
match.on('level', ({ actor }) => {
  if (!actor.isPlayer) return;
  const L = CFG.modes.gungame.ladder;
  hud.message(`LEVEL ${actor.level + 1}  ·  ${CFG.weapons[L[actor.level]].name}`, 2);
  audio.medal();
});

// ---------- flow ----------
let running = false;
let started = false;
let countdown = 0; // seconds of 'deploying' countdown before control is handed over

function show(id, on) { $(id).classList.toggle('hidden', !on); }

function startMatch() {
  if (!started) {
    started = true;
    match.start();
    ctx.streaks.reset();
    document.body.classList.toggle('hardcore', ctx.mode.id === 'hardcore');
    audio.beep();
    countdown = 1.6;
    hud.message('DEPLOYING', 1);
    if (layout.theme?.night) setTimeout(() => hud.message('NIGHT OPS · L = FLASHLIGHT', 3), 1900);
  }
  running = true;
  player.enabled = countdown <= 0;
  show('start-screen', false);
  show('pause-screen', false);
}

// MVP score: kills and headshots up, deaths down, a little bonus for the winners
function perf(a, winner) {
  return (a.kills || 0) * 3 + (a.headshots || 0) * 1.5 + (a.bestStreak || 0) - (a.deaths || 0) * 1.5 + (a.team === winner ? 3 : 0);
}
function countUp(el, to, fmt, delay, dur = 900) {
  el.textContent = fmt(0);
  setTimeout(() => {
    const t0 = performance.now();
    const f = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }, delay);
}

function endMatch(winner) {
  running = false;
  player.enabled = false;
  player.releaseInput();
  if (document.pointerLockElement) document.exitPointerLock();
  const won = winner === player.team, draw = winner === -1;
  $('end-title').textContent = draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
  $('end-title').className = draw ? 'draw' : won ? 'win' : 'lose';
  $('end-sub').textContent = match.endText();

  // MVP across everyone on the field
  const ranked = [...ctx.actors].sort((a, b) => perf(b, winner) - perf(a, winner));
  const mvp = ranked[0];
  const mn = $('mvp-name');
  mn.textContent = mvp.isPlayer ? 'YOU' : mvp.name;
  mn.className = mvp.team === TEAM.BLUE ? 'blue' : 'red';
  // secret: if YOU are the match MVP but are down when it ends, the soldier salutes
  const sal = $('mvp-salute');
  const doSalute = mvp.isPlayer && !player.alive;
  sal.classList.toggle('hidden', !doSalute);
  if (doSalute) {
    const up = $('sal-upper'), fo = $('sal-fore');
    let k = 0;
    const step = () => {          // arm rises: upper arm out, forearm up to the brim
      k = Math.min(1, k + 0.035);
      const e = 1 - Math.pow(1 - k, 3);
      up.setAttribute('transform', `rotate(${(-105 * e).toFixed(1)} 52 40)`);
      fo.setAttribute('transform', `rotate(${(-92 * e).toFixed(1)} 55 58)`);
      if (k < 1) requestAnimationFrame(step);
    };
    setTimeout(() => requestAnimationFrame(step), 1500);
  }
  $('mvp-stats').innerHTML = `${mvp.kills} KILLS &middot; ${mvp.deaths} DEATHS<br>${mvp.headshots || 0} HEADSHOTS &middot; STREAK ${mvp.bestStreak || 0}`;

  // your card
  const s = player.stats, k = player.kills, d = player.deaths;
  const acc = s.shots ? Math.round((s.hitShots / s.shots) * 100) : 0;
  const rows = [
    ['KILLS', k, (v) => Math.round(v)], ['DEATHS', d, (v) => Math.round(v)],
    ['K/D', d ? k / d : k, (v) => v.toFixed(2)], ['HEADSHOTS', player.headshots || 0, (v) => Math.round(v)],
    ['ACCURACY', acc, (v) => Math.round(v) + '%'], ['DAMAGE', s.damage, (v) => Math.round(v)],
    ['BEST STREAK', player.bestStreak || 0, (v) => Math.round(v)], ['MEDALS', s.medals || 0, (v) => Math.round(v)],
  ];
  $('you-rows').innerHTML = rows.map((r, i) => `<div class="row"><span>${r[0]}</span><b id="yr${i}">0</b></div>`).join('');
  rows.forEach((r, i) => countUp($('yr' + i), r[1], r[2], 1900 + i * 140));
  recordStats(won);
  $('you-rank').textContent = `#${ranked.indexOf(player) + 1} OF ${ranked.length}`;
  const p = perf(player, winner);
  const grade = p >= 40 ? 'S' : p >= 28 ? 'A' : p >= 18 ? 'B' : p >= 8 ? 'C' : 'D';
  const g = $('you-grade');
  g.textContent = grade;
  g.classList.remove('stamp'); void g.offsetWidth; g.classList.add('stamp');

  // confetti for a win
  const cf = $('end-confetti');
  cf.innerHTML = '';
  if (won) {
    const cols = ['#ffd24a', '#6f9bff', '#fff', '#ff6b5a', '#7fe8a8'];
    for (let i = 0; i < 70; i++) {
      const e = document.createElement('i');
      e.style.left = Math.random() * 100 + 'vw';
      e.style.background = cols[i % cols.length];
      e.style.animationDuration = 2.5 + Math.random() * 3 + 's';
      e.style.animationDelay = Math.random() * 1.5 + 's';
      cf.appendChild(e);
    }
  }
  audio.jingle(won);
  show('end-screen', true);
}

function requestLock() {
  if (params.has('debug')) { startMatch(); return; }
  audio.init();
  if (audio.master && ctx.volume != null) audio.master.gain.value = ctx.volume;
  const p = canvas.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}

$('deploy').addEventListener('click', requestLock);
$('resume').addEventListener('click', requestLock);
$('again').addEventListener('click', () => location.reload());
document.querySelectorAll('[data-diff]').forEach((b) => {
  b.addEventListener('click', () => {
    ctx.difficulty = b.dataset.diff;
    document.querySelectorAll('[data-diff]').forEach((x) => x.classList.toggle('active', x === b));
    refreshMenu();
  });
});

document.querySelectorAll('[data-weather]').forEach((b) => {
  b.addEventListener('click', () => {
    weather.setMode(b.dataset.weather);
    document.querySelectorAll('[data-weather]').forEach((x) => x.classList.toggle('active', x === b));
    refreshMenu();
  });
});
document.querySelectorAll('[data-fx]').forEach((b) => {
  b.addEventListener('click', () => {
    bodycam.fx = b.dataset.fx === 'on';
    persist();
    document.querySelectorAll('[data-fx]').forEach((x) => x.classList.toggle('active', x === b));
  });
});

let menuReady = false;
function applyView(v) {
  player.setView(v);
  bodycam.setFirstPerson(v === 'fp');
  document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x.dataset.view === v));
  if (menuReady) refreshMenu();
}
player.onViewChange = (v) => {
  applyView(v);
  hud.message(v === 'fp' ? 'FIRST PERSON' : `BODYCAM · ${v.toUpperCase()} SIDE`, 1.2);
};
document.querySelectorAll('[data-view]').forEach((b) => {
  b.addEventListener('click', () => applyView(b.dataset.view));
});
applyView('right');

// ---------- menu: panels, loadout cards, settings ----------
const PRIMARIES = ['rifle', 'ak', 'val', 'smg', 'shotgun', 'dmr', 'lmg'];
const SIDEARMS = ['pistol', 'deagle', 'revolver'];
const MELEES = ['knife', 'balisong'];
const sel = { primary: 'rifle', side: 'pistol', melee: 'knife' };

function statBars(c) {
  const dmg = Math.min(1, c.damage * (c.pellets > 1 ? c.pellets * 0.45 : 1) / 85);
  const rows = [['DMG', dmg], ['RATE', Math.min(1, c.rpm / 850)], ['RANGE', Math.min(1, c.range / 200)], ['MAG', Math.min(1, c.mag / 60)]];
  return rows.map(([n, v]) => `<span>${n}</span><span class="bar"><i style="width:${Math.round(v * 100)}%"></i></span>`).join('');
}
function buildCards(gridId, ids, kind) {
  const grid = $(gridId);
  for (const id of ids) {
    const c = CFG.weapons[id];
    const b = document.createElement('button');
    b.dataset.pick = kind; b.dataset.id = id;
    b.innerHTML = `<b>${c.name}</b><small>${c.blurb || ''}</small><div class="stats">${statBars(c)}</div>`;
    b.addEventListener('click', () => {
      sel[kind] = id;
      if (kind === 'primary') player.setPrimary(id); else if (kind === 'melee') player.setKnife(id); else player.setSidearm(id);
      refreshMenu();
    });
    grid.appendChild(b);
  }
}
buildCards('primary-grid', PRIMARIES, 'primary');
buildCards('side-grid', SIDEARMS, 'side');
buildCards('melee-grid', MELEES, 'melee');

// attachments toggle
const attOn = new Set();
for (const [id, a] of Object.entries(CFG.attachments)) {
  const b = document.createElement('button');
  b.className = 'att-btn'; b.dataset.att = id;
  b.innerHTML = `${a.name}<small>${a.blurb}</small>`;
  b.addEventListener('click', () => {
    if (attOn.has(id)) attOn.delete(id); else {
      attOn.add(id);
      if (id === 'reddot') attOn.delete('thermal'); if (id === 'thermal') attOn.delete('reddot');   // one optic at a time
    }
    player.setAttachments([...attOn]);
    refreshMenu();
  });
  $('att-row').appendChild(b);
}

const modeGrid = $('mode-grid');
for (const [id, md] of Object.entries(CFG.modes)) {
  const b = document.createElement('button');
  b.dataset.mode = id;
  b.innerHTML = `<b>${md.name}</b><small>${md.blurb}</small>`;
  b.addEventListener('click', () => { ctx.mode.id = id; refreshMenu(); });
  modeGrid.appendChild(b);
}

const mapGrid = $('map-grid');
for (const id of Object.keys(MAPS)) {
  const b = document.createElement('button');
  b.dataset.map = id;
  b.innerHTML = `<b>${MAPS[id].name}</b><small>${MAPS[id].blurb}</small>`;
  b.addEventListener('click', () => { loadMap(id); refreshMenu(); });
  mapGrid.appendChild(b);
}

const VIEW_NAMES = { right: 'BODYCAM RIGHT', left: 'BODYCAM LEFT', fp: 'FIRST PERSON' };
function refreshMenu() {
  document.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x.dataset.mode === ctx.mode.id));
  document.querySelectorAll('[data-map]').forEach((x) => x.classList.toggle('active', x.dataset.map === mapId));
  document.querySelectorAll('[data-att]').forEach((x) => {
    const a = CFG.attachments[x.dataset.att];
    x.classList.toggle('on', attOn.has(x.dataset.att));
    x.classList.toggle('off', !a.guns.includes(sel.primary) && !a.guns.includes(sel.side));
  });
  document.querySelectorAll('[data-pick]').forEach((x) => x.classList.toggle('active', sel[x.dataset.pick] === x.dataset.id));
  persist();
  $('menu-summary').textContent = `${CFG.weapons[sel.primary].name} · ${CFG.weapons[sel.side].name} · ${CFG.weapons[sel.melee].name}  |  ${CFG.modes[ctx.mode.id].name}  |  ${MAPS[mapId].name}  |  ${weather.mode.toUpperCase()}  |  ${ctx.difficulty.toUpperCase()}  |  ${VIEW_NAMES[player.view]}`;
}
function openPanel(name) {
  for (const p of ['main', 'loadout', 'settings', 'controls', 'stats']) $('menu-' + p).classList.toggle('hidden', p !== name);
  if (name === 'stats') renderStats();
  refreshMenu();
}
document.querySelectorAll('[data-panel]').forEach((b) => b.addEventListener('click', () => openPanel(b.dataset.panel)));

let storeLoaded = false;
const saved = loadStore();
const base = { sens: CFG.player.sensitivity };
// one slider can live in several places (settings panel + pause menu); they stay in sync
function slider(ids, fmt, apply) {
  const els = ids.map($), outs = ids.map((i) => $(i + '-v'));
  const f = (v) => { els.forEach((e, i) => { e.value = v; outs[i].textContent = fmt(+v); }); apply(+v); persist(); };
  els.forEach((e) => e.addEventListener('input', () => f(e.value)));
  f(els[0].value);
}
const DIST_DESC = {
  off: 'No distress: steady hands all game.',
  mild: 'Gentle: hits and shooting rattle you a little. Easy to calm down.',
  realistic: 'As designed: sustained fire and hits make your hands shake and reloads clumsy.',
  brutal: 'Panics fast. Slips and missed mags everywhere. Hide to recover.',
};
document.querySelectorAll('[data-dist]').forEach((b) => b.addEventListener('click', () => {
  player.setDistressPreset(b.dataset.dist);
  document.querySelectorAll('[data-dist]').forEach((x) => x.classList.toggle('active', x === b));
  $('dist-desc').textContent = DIST_DESC[b.dataset.dist];
  persist();
}));
$('dist-desc').textContent = DIST_DESC.mild;
slider(['set-sens', 'p-sens'], (v) => v.toFixed(1) + 'x', (v) => { CFG.player.sensitivity = base.sens * v; });
slider(['set-vol', 'p-vol'], (v) => Math.round(v * 100) + '%', (v) => { ctx.volume = v; if (audio.master) audio.master.gain.value = v; });
slider(['set-bright', 'p-bright'], (v) => v.toFixed(2), (v) => { bodycam.bright = v; });
slider(['set-fov', 'p-fov'], (v) => String(v), (v) => { CFG.player.fov = v; });

// ---------- saved settings + lifetime stats ----------
function persist() {
  if (!storeLoaded) return;
  saved.settings = {
    sens: +$('set-sens').value, vol: +$('set-vol').value, bright: +$('set-bright').value, fov: +$('set-fov').value,
    diff: ctx.difficulty, view: player.view, dist: document.querySelector('[data-dist].active')?.dataset.dist || 'mild',
    weather: weather.mode, fx: bodycam.fx, map: mapId, mode: ctx.mode.id,
    primary: sel.primary, side: sel.side, melee: sel.melee, att: [...attOn], binds: player.binds,
  };
  saveStore(saved);
}

// ---------- key rebinding ----------
const KEY_NAMES = { Space: 'SPACE', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL',
  AltLeft: 'L-ALT', AltRight: 'R-ALT', Tab: 'TAB', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Backquote: '`' };
const keyName = (c) => KEY_NAMES[c] || c.replace(/^Key|^Digit/, '').replace('Numpad', 'NUM ').toUpperCase();
let waiting = false;
function renderBinds() {
  for (const id of ['bind-list', 'bind-list-p']) {
    const box = $(id);
    box.innerHTML = '';
    for (const a of Object.keys(DEFAULT_BINDS)) {
      const row = document.createElement('div');
      row.className = 'bind';
      const lab = document.createElement('span');
      lab.textContent = BIND_LABELS[a];
      const btn = document.createElement('button');
      btn.textContent = keyName(player.binds[a]);
      btn.addEventListener('click', () => waitKey(a, btn));
      row.append(lab, btn);
      box.appendChild(row);
    }
  }
}
function waitKey(action, btn) {
  if (waiting) return;
  waiting = true;
  btn.classList.add('wait');
  btn.textContent = 'PRESS KEY';
  const h = (e) => {
    e.preventDefault(); e.stopPropagation();
    window.removeEventListener('keydown', h, true);
    waiting = false;
    if (e.code !== 'Escape') {
      // a key can only do one thing: if it's taken, the other action gets this action's old key
      const other = Object.keys(player.binds).find((k) => k !== action && player.binds[k] === e.code);
      if (other) player.binds[other] = player.binds[action];
      player.binds[action] = e.code;
      persist();
    }
    renderBinds();
  };
  window.addEventListener('keydown', h, true);
}
$('bind-reset').addEventListener('click', () => { Object.assign(player.binds, DEFAULT_BINDS); persist(); renderBinds(); });
$('quit').addEventListener('click', () => location.reload());

// ---------- lifetime stats ----------
function renderStats() {
  const s = saved.stats || {};
  const n = (k) => s[k] || 0;
  const rows = [
    ['MATCHES', n('matches')], ['WINS', n('wins')], ['KILLS', n('kills')], ['DEATHS', n('deaths')],
    ['K/D', n('deaths') ? (n('kills') / n('deaths')).toFixed(2) : n('kills')], ['HEADSHOTS', n('headshots')],
    ['ACCURACY', (n('shots') ? Math.round((n('hitShots') / n('shots')) * 100) : 0) + '%'], ['DAMAGE DEALT', Math.round(n('damage'))],
    ['BEST KILLSTREAK', n('bestStreak')], ['MEDALS', n('medals')], ['LAST STAND BEST WAVE', n('bestWave')], ['GUN GAME WINS', n('ggWins')],
  ];
  $('stats-rows').innerHTML = rows.map((r) => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
}
function recordStats(won) {
  const s = (saved.stats ||= {}), ps = player.stats;
  const add = (k, v) => { s[k] = (s[k] || 0) + (v || 0); };
  add('matches', 1); add('wins', won ? 1 : 0); add('kills', player.kills); add('deaths', player.deaths);
  add('headshots', player.headshots); add('shots', ps.shots); add('hitShots', ps.hitShots); add('damage', ps.damage); add('medals', ps.medals);
  s.bestStreak = Math.max(s.bestStreak || 0, player.bestStreak || 0);
  if (match.mode === 'laststand') s.bestWave = Math.max(s.bestWave || 0, match.wave);
  if (match.mode === 'gungame' && match.champ === player) add('ggWins', 1);
  saveStore(saved);
}
$('stats-reset').addEventListener('click', () => { saved.stats = {}; saveStore(saved); renderStats(); });

(function applySaved() {
  const st = saved.settings || {};
  const setSlider = (id, v) => { if (typeof v === 'number') { $(id).value = v; $(id).dispatchEvent(new Event('input')); } };
  const clickBtn = (q) => document.querySelector(q)?.click();
  setSlider('set-sens', st.sens); setSlider('set-vol', st.vol); setSlider('set-bright', st.bright); setSlider('set-fov', st.fov);
  if (st.diff) clickBtn(`[data-diff="${st.diff}"]`);
  if (st.view) clickBtn(`[data-view="${st.view}"]`);
  if (st.dist) clickBtn(`[data-dist="${st.dist}"]`);
  if (st.weather) clickBtn(`[data-weather="${st.weather}"]`);
  if (st.fx === false) clickBtn('[data-fx="off"]');
  if (st.map && MAPS[st.map]) loadMap(st.map);
  if (st.mode && CFG.modes[st.mode]) ctx.mode.id = st.mode;
  for (const kind of ['primary', 'side', 'melee']) {
    const id = st[kind];
    if (id && document.querySelector(`[data-pick="${kind}"][data-id="${id}"]`)) {
      sel[kind] = id;
      if (kind === 'primary') player.setPrimary(id); else if (kind === 'melee') player.setKnife(id); else player.setSidearm(id);
    }
  }
  for (const id of st.att || []) if (CFG.attachments[id]) attOn.add(id);
  if (attOn.size) player.setAttachments([...attOn]);
  if (st.binds) for (const a of Object.keys(DEFAULT_BINDS)) if (typeof st.binds[a] === 'string') player.binds[a] = st.binds[a];
  storeLoaded = true;
})();
renderBinds();

openPanel('main');
menuReady = true;

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    startMatch();
  } else if (started && match.state === 'playing') {
    running = false;
    player.enabled = false;
    player.releaseInput();
    show('pause-screen', true);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && running) { e.preventDefault(); }
  // Esc = back out of a menu panel
  if (e.code === 'Escape' && !running && !waiting && $('menu-main').classList.contains('hidden')) openPanel('main');
});

// ---------- main loop ----------
const sunV = new THREE.Vector3(), heatA = new THREE.Vector3(), heatB = new THREE.Vector3();
let nvK = 0, thK = 0;
let last = performance.now();
const fwd = new THREE.Vector3();
let tabHeld = false;
window.addEventListener('keydown', (e) => { if (e.code === 'Tab') tabHeld = true; });
window.addEventListener('keyup', (e) => { if (e.code === 'Tab') tabHeld = false; });

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (running && match.state === 'playing' && countdown > 0) {
    // deploy countdown: world is frozen, camera sits at the spawn point
    const before = Math.ceil(countdown);
    countdown -= dt;
    player.update(0);
    const after = Math.ceil(countdown);
    if (countdown <= 0) { player.enabled = true; hud.message('GO', 1); audio.beep(); }
    else if (after !== before) { hud.message(`DEPLOYING  ${after}`, 1); audio.click('in'); }
  } else if (running && match.state === 'playing') {
    ctx.time += dt;
    player.update(dt);
    ctx.grenades.update(dt);
    ctx.streaks.update(dt, camera);
    for (const b of bots) b.update(dt);
    match.update(dt);
  } else if (!started) {
    // idle pre-game: slow orbit so the start screen has a background
    const t = now / 1000 * 0.08;
    camera.position.set(Math.sin(t) * 38, 9, Math.cos(t) * 38);
    camera.lookAt(0, 1.5, 0);
  }
  effects.update(dt);
  for (const v of views) v.update(dt);

  if (started) {
    camera.getWorldDirection(fwd);
    audio.setListener(camera.position, fwd);
    audio.update(dt, player.alive ? player.health : 100, player.alive ? player.distress : 0);
  }
  world.update(camera.position.x, camera.position.z, ctx.time);

  hud.update(dt, { player, match, actors: ctx.actors, time: ctx.time });
  hud.scoreboard(tabHeld && started && running, ctx.actors, match);

  weather.update(dt, camera.position, audio);
  // night vision / thermal scope
  nvK += ((player.nvgOn && player.alive ? 1 : 0) - nvK) * Math.min(1, dt * 10);
  thK += ((player.thermalActive ? 1 : 0) - thK) * Math.min(1, dt * 12);
  bodycam.setNV(nvK);
  const heat = [];
  if (thK > 0.02) {
    // every ~4 s the sensor pings: enemies behind cover (within 45 m) show up dimly for ~1.4 s, then vanish again
    const ph = ctx.time % 4, ping = ph < 1.4 ? Math.sin((Math.PI * ph) / 1.4) : 0;
    for (const a of ctx.actors) {
      if (a === player || !a.alive) continue;
      const dist = Math.hypot(a.pos.x - camera.position.x, a.pos.z - camera.position.z);
      if (dist > 90) continue;
      const enemy = a.team !== player.team;
      const head = heatA.set(a.pos.x, a.pos.y + a.height - 0.1, a.pos.z), foot = heatB.set(a.pos.x, a.pos.y + 0.15, a.pos.z);
      let k = 0;
      if (losClear(ctx.world.boxes, camera.position, { x: head.x, y: head.y, z: head.z })) k = 1;
      else if (enemy && dist < 45) k = 0.7 * ping;
      if (k < 0.03) continue;
      head.project(camera); foot.project(camera);
      if (head.z >= 1 || foot.z >= 1) continue;
      const hy = head.y * 0.5 + 0.5, fy = foot.y * 0.5 + 0.5;
      heat.push({ fx: foot.x * 0.5 + 0.5, fy, hx: head.x * 0.5 + 0.5, hy, w: Math.abs(hy - fy) * 0.15, e: enemy, k, d: dist });
    }
    heat.sort((p, q) => q.k - p.k || p.d - q.d);
    heat.length = Math.min(heat.length, 10);
  }
  bodycam.setThermal(thK, heat, player.scoped ? 0.36 : 0.2);
  bodycam.setRain(weather.k);
  // sun lens flare (day maps only; hidden by walls and by rain)
  let sunK = 0, sx = 0.5, sy = 0.5;
  if (!layout.theme?.night && weather.k < 0.6) {
    sunV.set(camera.position.x + 35 * 3, camera.position.y + 60 * 3, camera.position.z + 22 * 3);
    const o = camera.position, tp = { x: sunV.x, y: sunV.y, z: sunV.z };
    sunV.project(camera);
    if (sunV.z < 1 && Math.abs(sunV.x) < 1.25 && Math.abs(sunV.y) < 1.25 && losClear(ctx.world.boxes, o, tp)) {
      sunK = (1 - Math.max(0, Math.max(Math.abs(sunV.x), Math.abs(sunV.y)) - 0.85) / 0.4) * (1 - weather.k * 1.4);
      sx = sunV.x * 0.5 + 0.5; sy = sunV.y * 0.5 + 0.5;
    }
  }
  bodycam.setSun(sx, sy, Math.max(0, sunK));
  const flash = Math.min(1, (vm.flashT > 0 ? 1 : 0) + weather.pulse * 0.8);
  bodycam.render(scene, camera, now / 1000, started ? player.hurtAmount() : 0, flash,
    started ? player.distress : 0, started ? player.glitch : 0);
}
requestAnimationFrame(frame);

window.__bootReady = true; // lets the boot screen finish

if (params.has('debug')) {
  window.__game = { ctx, bots, player, match, startMatch };
  startMatch();
}
