// ---------------------------------------------------------------
// hud.js  -  DOM overlay: bodycam burn-in text, score, ammo, kill feed...
// ---------------------------------------------------------------
import { CFG } from './config.js';
import { pad2 } from './utils.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.el = {
      time: $('bc-time'), cam: $('bc-cam'), unit: $('bc-unit'), rec: $('bc-rec'),
      blue: $('score-blue'), red: $('score-red'), clock: $('score-clock'),
      mag: $('ammo-mag'), res: $('ammo-res'), wname: $('ammo-name'),
      health: $('health-fill'), hval: $('health-val'),
      feed: $('killfeed'), hit: $('hitmarker'), ring: $('dmg-ring'),
      msg: $('center-msg'), death: $('death-screen'), deathBy: $('death-by'), deathT: $('death-timer'),
      board: $('scoreboard'), boardBody: $('board-body'),
      cross: $('crosshair'),
      nType: $('nade-type'), nCount: $('nade-count'), nAll: $('nade-all'), bleed: $('bleed'), bandCount: $('band-count'),
      act: $('act'), actLabel: $('act-label'), actFill: $('act-fill'), radio: $('radio'), suppress: $('suppress'), flashbang: $('flashbang'),
      modebox: $('modebox'),
      stress: $('stress-fill'), stressLabel: $('stress-label'), stressBox: $('stress'), scope: $('scope'),
    };
    this.hitT = 0;
    this.msgT = 0;
    this.el.cam.textContent = CFG.cam.cameraName;
    this.el.unit.textContent = CFG.cam.unitId;
    this.fakeOffset = CFG.cam.fakeStart ? new Date(CFG.cam.fakeStart).getTime() - Date.now() : 0;
  }

  message(text, secs = 1.5) {
    this.el.msg.textContent = text;
    this.el.msg.style.opacity = 1;
    this.msgT = secs;
  }

  // team radio line (fades after a few seconds)
  radio(name, text) {
    const r = this.el.radio;
    const d = document.createElement('div');
    d.innerHTML = `<b></b><span></span>`;
    d.firstChild.textContent = name; d.lastChild.textContent = text;
    r.appendChild(d);
    while (r.children.length > 4) r.removeChild(r.firstChild);
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 1100); }, 4500);
  }

  hitMarker(head, kill) {
    this.el.hit.className = 'show' + (kill ? ' kill' : head ? ' head' : '');
    this.hitT = 0.18;
  }

  damageFrom(rel) {
    const a = document.createElement('div');
    a.className = 'dmg-arrow';
    a.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
    this.el.ring.appendChild(a);
    setTimeout(() => a.remove(), 1300);
  }

  showDeath(show, by = '') {
    this.deathShown = show;
    this.el.death.classList.toggle('hidden', !show);
    if (show) this.el.deathBy.textContent = by;
  }

  // medal pop-ups (headshot, double kill, ...)
  medal(title, sub = '') {
    const box = document.getElementById('medals');
    if (!box) return;
    const m = document.createElement('div');
    m.className = 'medal';
    m.innerHTML = `<b>${title}</b>${sub ? `<small>${sub}</small>` : ''}`;
    box.appendChild(m);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => m.remove(), 2600);
  }

  addKill({ killer, victim, head, weapon }) {
    const row = document.createElement('div');
    row.className = 'kf-row';
    const cls = (a) => (a.team === 0 ? 'blue' : 'red');
    const k = killer ? `<b class="${cls(killer)}">${killer.name}</b>` : '<b>—</b>';
    row.innerHTML = `${k} <i>${weapon || ''}${head ? ' ⌖' : ''}</i> <b class="${cls(victim)}">${victim.name}</b>`;
    if (killer?.isPlayer || victim.isPlayer) row.classList.add('mine');
    this.el.feed.prepend(row);
    while (this.el.feed.children.length > 6) this.el.feed.lastChild.remove();
    setTimeout(() => row.remove(), 6000);
  }

  update(dt, { player, match, actors, time }) {
    // bodycam timestamp
    const d = new Date(Date.now() + this.fakeOffset);
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? '+' : '-';
    const ts = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} T ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${sign}${pad2(Math.floor(Math.abs(off) / 60))}${pad2(Math.abs(off) % 60)}`;
    if (this.el.time.textContent !== ts) this.el.time.textContent = ts;
    this.el.rec.style.opacity = Math.floor(time * 1.2) % 2 ? 0.15 : 1;

    // score
    this.el.blue.textContent = match.score[0];
    this.el.red.textContent = match.score[1];
    const t = Math.max(0, Math.ceil(match.timeLeft));
    this.el.clock.textContent = `${Math.floor(t / 60)}:${pad2(t % 60)}`;

    // ammo + health
    const w = player.weapon;
    this.el.mag.textContent = w.cfg.melee ? '--' : pad2(w.mag);
    this.el.res.textContent = w.cfg.melee ? '' : w.reserve === Infinity ? '∞' : w.reserve;
    this.el.wname.textContent = w.cfg.name + (w.reloading ? '  RELOADING' : '');
    this.el.mag.classList.toggle('low', w.mag <= w.cfg.mag * 0.25);
    const hp = Math.max(0, Math.round(player.health));
    this.el.health.style.width = `${hp}%`;
    this.el.health.classList.toggle('low', hp < 35);
    this.el.hval.textContent = hp;
    this.el.cross.style.opacity = player.side === 0 || !player.alive || player.scoped ? 0 : 0.85;
    this.el.stress.style.width = `${Math.round(player.distress * 100)}%`;
    this.el.stressBox.classList.toggle('high', player.distress > 0.6);
    this.el.stressBox.classList.toggle('hidden-calm', !!player.concealed && player.distress > 0.02);
    this.el.stressLabel.textContent = player.concealed && player.distress > 0.02 ? 'CONCEALED · CALMING' : 'DISTRESS';
    this.el.scope.classList.toggle('hidden', !player.scoped);

    const ms = match.status(player);
    if (this.el.modebox.textContent !== ms) this.el.modebox.textContent = ms;

    // grenades, bleeding, bandaging, flash / suppression overlays
    const nm = { frag: 'FRAG', flash: 'FLASH', smoke: 'SMOKE' };
    const pb = player.binds, kn = (c) => c.replace(/^Key|^Digit/, '');
    this.el.nType.textContent = `${kn(pb.nadeFrag)} FRAG ${player.nades.frag}   ${kn(pb.nadeFlash)} FLASH ${player.nades.flash}   ${kn(pb.nadeSmoke)} SMOKE ${player.nades.smoke}`;
    this.el.nCount.textContent = '';
    this.el.nAll.textContent = '';
    this.el.bleed.classList.toggle('hidden', !(player.bleeding && player.alive));
    this.el.bandCount.textContent = player.bandages;
    const act = player.alive && player.act && player.act.kind === 'bandage' ? player.act : null;
    this.el.act.classList.toggle('hidden', !act);
    if (act) this.el.actFill.style.width = `${Math.min(100, (act.t / act.total) * 100)}%`;
    this.el.suppress.style.opacity = Math.min(1, player.suppressVis + (player.distress > 0.7 ? (player.distress - 0.7) * 0.8 : 0));
    this.el.flashbang.style.opacity = player.alive ? (player.flashHold > 0 ? Math.min(1, player.flashK * 1.4) : player.flashK) : 0;
    this.el.flashbang.style.backdropFilter = player.flashK > 0.05 ? `blur(${(player.flashK * 6).toFixed(1)}px)` : '';

    // timers
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.el.hit.className = ''; }
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.el.msg.style.opacity = 0; }
    // killer's bodycam: replaces the KIA screen once the feed switches over
    const kc = document.getElementById('killcam');
    if (kc) {
      const on = !player.alive && player.killcam;
      kc.classList.toggle('hidden', !on);
      if (on && !this.kcText) {
        const d = player.deathInfo;
        this.kcText = true;
        document.getElementById('kc-name').textContent = d.name;
        document.getElementById('kc-info').textContent = `${d.weapon || 'unknown weapon'} · ${d.dist} m${d.head ? ' · HEADSHOT' : ''}`;
      }
      if (!on) this.kcText = false;
      this.el.death.classList.toggle('hidden', !this.deathShown || on);
    }
    if (!player.alive) {
      this.el.deathT.textContent = Math.max(0, Math.ceil(player.respawnAt - time));
    }
  }

  scoreboard(show, actors, match) {
    this.el.board.classList.toggle('hidden', !show);
    if (!show) return;
    const rows = [...actors].sort((a, b) => b.kills - a.kills);
    const html = (team) => rows.filter((a) => a.team === team)
      .map((a) => `<tr class="${a.isPlayer ? 'me' : ''}"><td>${a.name}</td><td>${a.kills}</td><td>${a.deaths}</td></tr>`).join('');
    this.el.boardBody.innerHTML =
      `<tr class="th blue"><th>BLUE — ${match.score[0]}</th><th>K</th><th>D</th></tr>${html(0)}` +
      `<tr class="th red"><th>RED — ${match.score[1]}</th><th>K</th><th>D</th></tr>${html(1)}`;
  }
}
