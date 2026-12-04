'use strict';
/* Road Trip 389 — PWA hors ligne (vanilla JS). Tout est local : IndexedDB + service worker. */
const VERSION = '1.0.0';
const PING_URL = 'https://api.open-meteo.com/v1/forecast?latitude=50.6&longitude=-68.7&current=temperature_2m';
const WX_URL = 'https://api.open-meteo.com/v1/forecast';
const SYNC_EVERY = 15 * 60 * 1000;

/* ---------- utilitaires ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const fmtT = d => { if (d == null) return '—'; d = new Date(d); return isNaN(d) ? '—' : `${d.getHours()} h ${pad(d.getMinutes())}`; };
const fmtDur = m => m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${pad(Math.round(m % 60))}`;
const ymd = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MIN = 60000;

function hav(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const navUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
const vibrate = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

/* ---------- IndexedDB ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('roadtrip389', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  get(k) {
    return new Promise((res, rej) => {
      const q = this.db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  },
  set(k, v) {
    return new Promise((res, rej) => {
      const t = this.db.transaction('kv', 'readwrite');
      t.objectStore('kv').put(v, k);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
};

/* ---------- données préchargées : stations (partagées entre voyages) ---------- */
// km = distance cumulée le long de la route (Baie-Comeau = 0 → Goose Bay). Coordonnées : voir README.
const STATIONS = [
  { id: 'bc', name: 'Baie-Comeau', route: '389', km: 0, lat: 49.2210, lng: -68.1500, approx: true },
  { id: 'm5', name: "Motel de l'Énergie, Manic-5", route: '389', km: 211, lat: 50.625545, lng: -68.714386 },
  { id: 'rg', name: 'Relais Gabriel', route: '389', km: 316, lat: 51.32603, lng: -68.12242 },
  { id: 'fe', name: 'Fermont', route: '389', km: 564, lat: 52.7833, lng: -67.0833, approx: true },
  { id: 'lc', name: 'Labrador City / Wabush', route: '500', km: 594, lat: 52.9400, lng: -66.9100, approx: true },
  { id: 'cf', name: 'Churchill Falls', route: '500', km: 837, lat: 53.5317, lng: -64.0083, approx: true },
  { id: 'hv', name: 'Happy Valley-Goose Bay', route: '500', km: 1123, lat: 53.3017, lng: -60.3261, approx: true }
];
const PREFS = { any: 'Peu importe', sunrise: 'Lever du soleil', sunset: 'Heure dorée du soir', blue_am: 'Heure bleue du matin', blue_pm: 'Heure bleue du soir', night: 'Nuit / aurores' };

/* ---------- état ---------- */
let S, METEO = {}, META = { lastSync: 0, lastAttempt: 0, lastFailed: false }, POS = null, GPSERR = '';
let tab = 'today', syncing = false, WL = null, gpsTimer = null, seenAlerts = new Set(), persisted = null;

function defaults() {
  return {
    v: 1,
    trips: [
      { id: uid(), name: 'Manic-5', start: '', end: '', spots: [] },
      { id: uid(), name: 'Labrador', start: '', end: '', spots: [] }
    ],
    activeTrip: null,
    settings: { speed: 70, tank: 500, margin: 20, dir: 'N', night: false, dim: false },
    fuel: { value: null, atKm: null, at: 0 },
    roadNotes: { qc: { text: '', at: 0 }, nl: { text: '', at: 0 } },
    itin: { active: false, startedAt: 0 },
    plan: { start: '' }, pendingExport: false, changes: 0
  };
}
const save = () => DB.set('state', S);
function touch(important) {
  S.changes++;
  if (important || S.changes % 5 === 0) S.pendingExport = true;
  save();
}
const trip = () => S.trips.find(t => t.id === S.activeTrip) || S.trips[0];

/* ---------- soleil / météo / score ---------- */
function sunTimes(spot, date) { return SunCalc.getTimes(date, spot.lat, spot.lng); }
function lightWindow(spot, t) {
  const pref = spot.pref || 'any';
  if (pref === 'any') return null;
  const T = sunTimes(spot, new Date(t));
  const v = (a, b) => (a == null || b == null || isNaN(a) || isNaN(b)) ? null : { start: +a, end: +b };
  switch (pref) {
    case 'sunrise': return v(T.sunrise, T.goldenHourEnd);
    case 'sunset': return v(T.goldenHour, T.sunset);
    case 'blue_am': return v(T.dawn, T.sunrise);
    case 'blue_pm': return v(T.sunset, T.dusk);
    case 'night': return v(T.night, +T.night + 4 * 3600000);
  }
  return null;
}
function lightScore(spot, t) {
  const win = lightWindow(spot, t);
  if (win) {
    if (t >= win.start && t <= win.end) return 100;
    const off = t < win.start ? (win.start - t) / MIN : (t - win.end) / MIN;
    return Math.max(15, Math.round(100 - off * 1.2));
  }
  const alt = SunCalc.getPosition(new Date(t), spot.lat, spot.lng).altitude * 180 / Math.PI;
  if (alt >= -4 && alt <= 6) return 100;
  if (alt < -4 && alt >= -8) return 85;
  if (alt > 6 && alt <= 15) return 70;
  if (alt > 15) return 40;
  return 20;
}
const cloudScore = c => c == null ? 60 : c <= 10 ? 65 : c <= 60 ? 100 : c <= 85 ? 70 : 40;
const windScore = w => w == null ? 70 : w <= 15 ? 100 : w >= 45 ? 20 : Math.round(100 - (w - 15) * 80 / 30);
function photoScore(spot, t, wx) {
  const L = lightScore(spot, t), C = cloudScore(wx && wx.cloud), W = windScore(wx && wx.wind);
  return Math.round(L * 0.5 + C * 0.3 + W * 0.2);
}
const wxKey = s => `${s.lat.toFixed(3)},${s.lng.toFixed(3)}`;
function wxAt(spot, t) {
  const m = METEO[wxKey(spot)];
  if (!m) return null;
  let best = -1, bd = Infinity;
  for (let i = 0; i < m.time.length; i++) { const d = Math.abs(m.time[i] - t); if (d < bd) { bd = d; best = i; } }
  if (best < 0 || bd > 90 * MIN) return null;
  return { temp: m.t[best], cloud: m.c[best], wind: m.w[best], snow: m.s[best], vis: m.v[best], at: m.time[best] };
}
function wxLine(wx) {
  if (!wx) return '🌫️ Météo : pas de données (synchronise une fois avec du réseau)';
  const f = (v, u, d = 0) => v == null ? '—' : `${(+v).toFixed(d)}${u}`;
  return `🌡️ <b>${f(wx.temp, ' °C')}</b> · ☁️ ${f(wx.cloud, ' %')} · 💨 ${f(wx.wind, ' km/h')} · ❄️ ${f(wx.snow, ' cm', 1)} · 👁️ ${wx.vis == null ? '—' : (wx.vis / 1000).toFixed(0) + ' km'}`;
}

/* ---------- position sur la route & carburant ---------- */
function routePos(p) {
  if (!p) return null;
  const k = Math.cos(p.lat * Math.PI / 180), best = { off: Infinity, km: 0 };
  for (let i = 0; i < STATIONS.length - 1; i++) {
    const a = STATIONS[i], b = STATIONS[i + 1];
    const ax = a.lng * k, ay = a.lat, bx = b.lng * k, by = b.lat, px = p.lng * k, py = p.lat;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
    const off = hav(p, { lat: ay + t * dy, lng: (ax + t * dx) / k });
    if (off < best.off) { best.off = off; best.km = a.km + t * (b.km - a.km); }
  }
  return best;
}
function fuelInfo() {
  const pr = routePos(POS);
  const fw = S.settings.dir === 'N';
  const info = { pr, rem: null, usable: null, next: null, after: null, dNext: null, gap: null, level: null, msg: '' };
  if (S.fuel.value != null) {
    const used = (S.fuel.atKm != null && pr) ? Math.abs(pr.km - S.fuel.atKm) : 0;
    info.rem = Math.max(0, S.fuel.value - used);
    info.usable = info.rem * (1 - S.settings.margin / 100);
  }
  if (!pr || pr.off > 80) return info;
  const list = fw ? STATIONS.filter(s => s.km > pr.km + 0.3) : STATIONS.filter(s => s.km < pr.km - 0.3).reverse();
  info.next = list[0] || null; info.after = list[1] || null;
  if (info.next) info.dNext = Math.abs(info.next.km - pr.km);
  if (info.next && info.after) info.gap = Math.abs(info.after.km - info.next.km);
  if (info.usable != null && info.next) {
    if (info.usable < info.dNext) {
      info.level = 'red';
      info.msg = `⛽ AUTONOMIE INSUFFISANTE : ${info.next.name} à ${Math.round(info.dNext)} km, il te reste ~${Math.round(info.usable)} km utilisables (marge ${S.settings.margin} %).`;
    } else if (info.gap != null && info.usable < info.dNext + info.gap) {
      info.level = 'red';
      info.msg = `⛽ FAIS LE PLEIN à ${info.next.name} (${Math.round(info.dNext)} km) : la station d'après est à ${Math.round(info.gap)} km et l’autonomie utilisable est de ~${Math.round(info.usable)} km.`;
    }
  }
  return info;
}

/* ---------- plan d'itinéraire ---------- */
function activeList() {
  const t = trip(), today = ymd(Date.now());
  const day = t.spots.filter(s => !s.date || s.date === today);
  const todo = day.filter(s => s.status === 'todo').sort((a, b) => a.order - b.order);
  const later = day.filter(s => s.status === 'later').sort((a, b) => a.order - b.order);
  const closed = day.filter(s => s.status === 'done' || s.status === 'skipped');
  return { todo, later, closed, queue: todo.concat(later) };
}
function buildPlan(spots, from, t0) {
  const speed = Math.max(10, +S.settings.speed || 70);
  let t = t0, pos = from;
  return spots.map(s => {
    const km = pos ? hav(pos, s) * 1.3 : 0;
    const travel = km / speed * 60;
    const arrive = t + travel * MIN;
    const dwell = s.dwell || 30;
    const win = lightWindow(s, arrive);
    const wx = wxAt(s, arrive);
    const r = {
      spot: s, km, travel, arrive, dwell, leave: arrive + dwell * MIN, win, wx,
      score: photoScore(s, arrive, wx),
      late: win ? Math.round((arrive - win.end) / MIN) : null,
      early: win ? Math.round((win.start - arrive) / MIN) : null
    };
    t = r.leave; pos = s;
    return r;
  });
}
function startTime() {
  if (S.itin.active || !S.plan || !S.plan.start) return Date.now();
  const t = Date.parse(S.plan.start);
  return isFinite(t) && t > Date.now() ? t : Date.now();
}
const nowPlan = q => buildPlan(q, POS, startTime());
function suggestion(plan) {
  const q = plan.map(p => p.spot);
  for (let i = 0; i < Math.min(plan.length, 4); i++) {
    const p = plan[i];
    if (p.win && p.late > 5) {
      const rest = q.filter((_, j) => j !== i);
      const alt = nowPlan(rest);
      const j = alt.findIndex(a => a.win && a.arrive >= a.win.start - 5 * MIN && a.arrive <= a.win.end);
      if (j >= 0) return `Saute « ${p.spot.name} » (en retard de ${p.late} min), vise « ${alt[j].spot.name} » pour ${fmtT(alt[j].arrive)}.`;
      return `Tu arriveras ${p.late} min après la meilleure lumière à « ${p.spot.name} » : accélère ou garde-le comme spot de repli.`;
    }
  }
  const p0 = plan[0];
  if (p0 && p0.win && p0.early > 15) return `Tu es en avance de ${p0.early} min pour « ${p0.spot.name} » : prends le temps de photographier en route.`;
  if (plan.length) return 'Tout est dans la bonne lumière ✅';
  return '';
}
function lightStatus(p) {
  if (!p.win) return `Lumière libre · score photo ${p.score}`;
  if (p.late > 5) return `⏱️ En retard de ${p.late} min sur la meilleure lumière`;
  if (p.early > 5) return `⏳ En avance de ${p.early} min (lumière dès ${fmtT(p.win.start)})`;
  return '✅ Dans la meilleure lumière';
}

/* ---------- alertes (dans l'app, sans notifications) ---------- */
function computeAlerts() {
  const A = [], fi = fuelInfo();
  if (S.pendingExport) A.push({ key: 'exp' + S.changes, level: 'blue', text: '💾 Données modifiées : sauvegarde-les dans Fichiers.', action: 'exportfile', label: 'Exporter vers Fichiers', quiet: true });
  if (fi.level) A.push({ key: 'fuel' + fi.level + (fi.next && fi.next.id), level: 'red', text: fi.msg });
  if (fi.next && fi.dNext != null && fi.dNext <= 15) {
    const g = fi.gap != null ? ` Prochaine station à ${Math.round(fi.gap)} km` + (fi.gap >= 200 ? ' (longue distance sans essence !)' : '') : '';
    A.push({ key: 'rem' + fi.next.id, level: 'orange', text: `⛽ Fais le plein ici (${fi.next.name}).${g ? g + '.' : ''}` });
  }
  if (S.itin.active) {
    const L = activeList();
    if (L.queue.length) {
      const p = nowPlan(L.queue)[0], dmin = (p.arrive - Date.now()) / MIN;
      if (POS && dmin <= 10) A.push({ key: 'next' + p.spot.id, level: 'blue', text: `📍 Prochain spot dans ${Math.max(0, Math.round(dmin))} min : ${p.spot.name}` });
      if (p.win && p.late > 5) A.push({ key: 'late' + p.spot.id, level: 'orange', text: `🌅 En retard de ${p.late} min pour la lumière à ${p.spot.name}` });
      else if (p.win && Date.now() >= p.win.start - 25 * MIN && Date.now() <= p.win.end) A.push({ key: 'light' + p.spot.id, level: 'blue', text: `🌅 Belle lumière autour de ${fmtT(p.win.start)} – ${fmtT(p.win.end)} (${p.spot.name})` });
    }
    if (!WL && !('wakeLock' in navigator)) A.push({ key: 'nowl', level: 'orange', text: '🔆 Écran non maintenu allumé : Réglages iPhone → Affichage → Verrouillage auto → Jamais.' });
  }
  return A;
}
function renderAlerts() {
  const A = computeAlerts();
  $('#alerts').innerHTML = A.map(a => `<div class="alert ${a.level}">${esc(a.text)}${a.action ? `<br><button data-act="${a.action}">${esc(a.label)}</button>` : ''}</div>`).join('');
  let buzz = false;
  A.forEach(a => { if (!a.quiet && !seenAlerts.has(a.key)) { seenAlerts.add(a.key); buzz = true; } });
  if (buzz) vibrate([250, 120, 250]);
}

/* ---------- en-tête : synchro + carburant ---------- */
function syncLabel() {
  if (syncing) return '🔄 Synchro en cours…';
  if (!META.lastSync) return navigator.onLine && !META.lastFailed ? '⏳ Pas encore synchronisé' : 'Hors ligne, aucune donnée';
  if (!navigator.onLine || META.lastFailed) return `Hors ligne, données de ${fmtT(META.lastSync)}`;
  const m = Math.max(0, Math.round((Date.now() - META.lastSync) / MIN));
  return `Synchro il y a ${m} min ✅`;
}
function renderTop() {
  $('#syncstatus').textContent = syncLabel();
  $('#btnNight').textContent = S.settings.night ? '☀️' : '🌙';
  const fi = fuelInfo();
  const inp = $('#autonomy');
  const focus = inp && document.activeElement === inp;
  let h = '';
  if (!POS) h += `<span>📡 Position GPS en attente${GPSERR ? ' (' + esc(GPSERR) + ')' : ''}</span>`;
  else if (!fi.pr || fi.pr.off > 80) h += '<span>⛽ Hors de la 389 / route 500</span>';
  else if (fi.next) h += `<span>⛽ <b>${esc(fi.next.name)}</b> dans <b>${Math.round(fi.dNext)} km</b>${fi.gap != null ? ` · puis ${Math.round(fi.gap)} km` : ''}</span>`;
  else h += '<span>⛽ Plus de station sur ta route</span>';
  h += `<span>Autonomie <input id="autonomy" type="number" inputmode="numeric" min="0" max="2000" placeholder="km" value="${fi.rem != null ? Math.round(fi.rem) : ''}" data-chg="autonomy"> km</span>`;
  h += `<button class="mini" data-act="fill">Plein fait (${S.settings.tank})</button>`;
  if (!focus) $('#fuelbar').innerHTML = h;
  renderAlerts();
}

/* ---------- vues ---------- */
function sunTable(spot) {
  const t = trip();
  let days = [];
  const base = new Date(); base.setHours(12, 0, 0, 0);
  if (t.start && t.end) {
    const a = new Date(t.start + 'T12:00:00'), b = new Date(t.end + 'T12:00:00');
    for (let d = new Date(a); d <= b && days.length < 10; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  }
  if (!days.length) for (let i = 0; i < 3; i++) days.push(new Date(base.getTime() + i * 86400000));
  const rows = days.map(d => {
    const T = sunTimes(spot, d);
    return `<tr><td>${pad(d.getMonth() + 1)}/${pad(d.getDate())}</td><td>${fmtT(T.dawn)}</td><td>${fmtT(T.sunrise)}</td><td>${fmtT(T.goldenHourEnd)}</td><td>${fmtT(T.goldenHour)}</td><td>${fmtT(T.sunset)}</td><td>${fmtT(T.dusk)}</td></tr>`;
  }).join('');
  return `<table><tr><th>Jour</th><th>Aube</th><th>Lever</th><th>Fin dorée matin</th><th>Début dorée soir</th><th>Coucher</th><th>Fin bleue</th></tr>${rows}</table>
  <div class="small">Heure bleue du matin : aube → lever. Heure bleue du soir : coucher → fin bleue. Heures de l'appareil.</div>`;
}
function spotCard(s, i, p, kind) {
  const closed = kind === 'closed';
  let h = `<article class="card ${closed ? 'done' : ''}"><div class="row"><b>${closed ? '' : '#' + (i + 1) + ' '}${esc(s.name)}</b>`;
  if (p) h += `<span class="score ${p.score >= 70 ? 'g' : p.score >= 45 ? 'm' : 'b'}">${p.score}</span>`;
  else h += `<span class="tag">${s.status === 'done' ? 'Fait ✅' : 'Sauté'}</span>`;
  h += '</div>';
  if (kind === 'later') h += '<div class="meta"><span class="tag">Plus tard</span></div>';
  if (p) {
    h += `<div class="meta">📍 <b>${p.km ? Math.round(p.km) + ' km' : '—'}</b> · 🕒 <b>${p.km ? fmtDur(p.travel) : '—'}</b> · arrivée <b>${fmtT(p.arrive)}</b> · sur place ${s.dwell || 30} min</div>`;
    h += `<div class="meta">${wxLine(p.wx)}</div>`;
    h += `<div class="meta">☀️ ${esc(PREFS[s.pref || 'any'])} · ${lightStatus(p)}</div>`;
  }
  if (s.note) h += `<div class="note">${esc(s.note)}</div>`;
  h += `<div class="btns"><a class="btn pri full" href="${navUrl(s)}" target="_blank" rel="noopener">🧭 Y aller</a>`;
  if (!closed) h += `<button class="ok" data-act="done" data-id="${s.id}">Fait ✅</button><button data-act="skip" data-id="${s.id}">Sauter</button><button data-act="later" data-id="${s.id}" class="full">Plus tard</button>`;
  else h += `<button data-act="reopen" data-id="${s.id}" class="full">Remettre dans la liste</button>`;
  h += `<button data-act="editspot" data-id="${s.id}" class="full">✎ Modifier</button></div>`;
  h += `<details><summary>☀️ Soleil (aube, lever, dorée, coucher, bleue)</summary>${sunTable(s)}</details></article>`;
  return h;
}
function startPanel() {
  const t = (S.plan && S.plan.start) || '', fut = t && Date.parse(t) > Date.now();
  return `<div class="panel"><label for="startat">🕒 Heure de départ (pour comparer)</label><input id="startat" type="datetime-local" value="${esc(t)}" data-chg="start"><div class="btns"><button data-act="startnow" class="full">Départ maintenant</button></div><div class="small">${fut ? 'Plan calculé pour un départ le ' + new Date(t).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + fmtT(Date.parse(t)) + '. Météo et lumière suivent ce départ.' : 'Départ maintenant. Choisis une heure pour voir arrivées, météo et lumière à ce moment.'}</div></div>`;
}
function viewToday() {
  const t = trip(), L = activeList();
  const plan = nowPlan(L.queue);
  let h = `<div class="row"><h2>${esc(t.name)}</h2><span class="small">${new Date().toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>`;
  if (S.itin.active) {
    const p = plan[0];
    h += `<div class="panel"><b>🚗 Itinéraire en cours</b> <span class="small">GPS ${POS ? 'à ' + fmtT(POS.t) + ' (±' + Math.round(POS.acc) + ' m)' : 'en attente'} · écran ${WL ? 'maintenu allumé ✅' : 'non verrouillé ⚠️'}</span>`;
    if (p) {
      h += `<div class="sugg">Prochain : ${esc(p.spot.name)}</div>
        <div>Arrivée <b>${fmtT(p.arrive)}</b> · sur place <b>${p.dwell} min</b> (jusqu'à ${fmtT(p.leave)})</div>
        <div>${lightStatus(p)}</div><div class="sugg">💡 ${esc(suggestion(plan))}</div>`;
    } else h += '<div class="sugg">Plus aucun spot dans la liste du jour 🎉</div>';
    h += '<button class="big bad" data-act="stopitin">⏹ Arrêter l\'itinéraire</button></div>';
  } else {
    h += startPanel();
    h += `<button class="big pri" data-act="startitin">🚗 On commence l'itinéraire</button>`;
  }
  if (!t.spots.length) h += `<div class="card">Aucun spot dans « ${esc(t.name)} ». Va dans <b>Voyages</b> pour importer un fichier KML, ou ajoute un spot ici avec le GPS.</div>`;
  else if (!L.queue.length && !L.closed.length) h += '<div class="card">Aucun spot prévu aujourd\'hui (les spots ont une autre date).</div>';
  plan.forEach((p, i) => { h += spotCard(p.spot, i, p, p.spot.status === 'later' ? 'later' : 'todo'); });
  if (L.closed.length) h += `<h2>Terminés (${L.closed.length})</h2>` + L.closed.map(s => spotCard(s, 0, null, 'closed')).join('');
  h += '<button class="big" data-act="addhere">➕ Ajouter un spot ici</button>';
  return h;
}
function viewRoute() {
  const fi = fuelInfo(), fw = S.settings.dir === 'N';
  let h = '<h2>⛽ Stations d\'essence</h2><div class="small">Horaires d\'hiver à vérifier avant de compter sur une station. Coordonnées marquées ≈ : centre du lieu, à confirmer.</div>';
  const list = fw ? STATIONS : STATIONS.slice().reverse();
  let passed = '';
  list.forEach((s, i) => {
    const before = h;
    h = '';
    const behind = fi.pr && fi.pr.off <= 80 && (fw ? s.km < fi.pr.km - 5 : s.km > fi.pr.km + 5);
    const nx = list[i + 1];
    const gap = nx ? Math.abs(nx.km - s.km) : null;
    const d = POS ? Math.round(hav(POS, s) * 1.3) : null;
    const isNext = fi.next && fi.next.id === s.id;
    h += `<div class="card" ${isNext ? 'style="border-width:5px"' : ''}><div class="row"><b>${esc(s.name)}</b><span class="tag">km ${s.km}</span></div>
      <div class="meta">Route ${s.route === '389' ? '389' : '500 (Trans-Labrador)'}${s.approx ? ' · coordonnées ≈' : ''}${d != null ? ` · ~${d} km d'ici` : ''}</div>
      <div class="meta">⚠️ Horaires d'hiver à vérifier</div>`;
    if (gap != null) h += `<div class="meta">Prochaine station : <b>${gap} km</b>${gap >= 200 ? ' <b>⚠️ LONGUE DISTANCE SANS ESSENCE</b>' : ''}</div>`;
    if (s.id === 'fe' && fw) h += '<div class="meta"><b>⚠️ ~248 km sans essence entre Relais Gabriel et Fermont : le plus long tronçon de la 389.</b></div>';
    if (s.id === 'm5') h += '<div class="meta">Prochaine station à ~104 km (Relais Gabriel).</div>';
    h += `<div class="btns"><a class="btn pri full" href="${navUrl(s)}" target="_blank" rel="noopener">🧭 Y aller</a></div></div>`;
    if (behind) { passed += h; h = before; } else h = before + h;
  });
  if (passed) h += `<details><summary>Stations déjà passées</summary>${passed}</details>`;
  h += `<h2>🛣️ État des routes</h2>
    <a class="link" href="https://www.quebec511.info/fr/" target="_blank" rel="noopener">Québec 511 — route 389 ↗</a>
    <a class="link" href="https://511nl.ca/" target="_blank" rel="noopener">511 Terre-Neuve-et-Labrador ↗</a>
    <div class="small">Ces liens demandent du réseau. Note ici l'état de la route à la main :</div>
    <label for="noteqc">Route 389 (Québec)${S.roadNotes.qc.at ? ' — noté à ' + fmtT(S.roadNotes.qc.at) : ''}</label>
    <textarea id="noteqc" data-chg="roadnote" data-k="qc">${esc(S.roadNotes.qc.text)}</textarea>
    <label for="notenl">Trans-Labrador (Terre-Neuve-et-Labrador)${S.roadNotes.nl.at ? ' — noté à ' + fmtT(S.roadNotes.nl.at) : ''}</label>
    <textarea id="notenl" data-chg="roadnote" data-k="nl">${esc(S.roadNotes.nl.text)}</textarea>`;
  return h;
}
function viewTrips() {
  const t = trip();
  let h = '<h2>🗺️ Voyages</h2>';
  S.trips.forEach(x => {
    h += `<div class="card" ${x.id === t.id ? 'style="border-width:5px"' : ''}><div class="row"><b>${esc(x.name)}</b><span class="tag">${x.spots.length} spots</span></div>
      <div class="meta">${x.start || '—'} → ${x.end || '—'}</div>
      <div class="btns three"><button data-act="picktrip" data-id="${x.id}" class="${x.id === t.id ? 'pri' : ''}">${x.id === t.id ? 'Actif ✓' : 'Activer'}</button><button data-act="edittrip" data-id="${x.id}">✎ Modifier</button><button data-act="deltrip" data-id="${x.id}">🗑️</button></div></div>`;
  });
  h += '<button class="big" data-act="newtrip">➕ Nouveau voyage</button>';
  h += `<h2>Spots de « ${esc(t.name)} »</h2>
    <label for="kmlfile">📥 Importer un fichier KML (Google My Maps)</label>
    <input id="kmlfile" type="file" accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/xml,text/xml" data-chg="kml">
    <div class="small">Dans My Maps : ⋮ → Exporter en KML/KMZ (coche « Exporter en KML »). Sur iPhone, choisis le fichier dans l'app Fichiers.</div>
    <button class="big" data-act="addhere">➕ Ajouter un spot ici (GPS)</button>`;
  t.spots.slice().sort((a, b) => a.order - b.order).forEach(s => {
    h += `<div class="card"><div class="row"><b>${esc(s.name)}</b><span class="tag">${{ todo: 'À faire', done: 'Fait', skipped: 'Sauté', later: 'Plus tard' }[s.status]}</span></div>
      <div class="meta">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}${s.date ? ' · ' + s.date : ''} · ${esc(PREFS[s.pref || 'any'])}</div>
      <div class="btns three"><button data-act="up" data-id="${s.id}">▲</button><button data-act="down" data-id="${s.id}">▼</button><button data-act="editspot" data-id="${s.id}">✎</button></div></div>`;
  });
  return h;
}
function viewSettings() {
  const st = S.settings;
  return `<h2>⚙️ Réglages</h2>
    <label for="set-speed">Vitesse moyenne (km/h)</label><input id="set-speed" type="number" inputmode="numeric" value="${st.speed}" data-chg="set" data-k="speed">
    <label for="set-tank">Réservoir plein = autonomie (km)</label><input id="set-tank" type="number" inputmode="numeric" value="${st.tank}" data-chg="set" data-k="tank">
    <label for="set-margin">Marge de sécurité carburant (%)</label><input id="set-margin" type="number" inputmode="numeric" value="${st.margin}" data-chg="set" data-k="margin">
    <label for="set-dir">Sens du trajet</label><select id="set-dir" data-chg="set" data-k="dir"><option value="N" ${st.dir === 'N' ? 'selected' : ''}>Aller : Baie-Comeau → Goose Bay</option><option value="S" ${st.dir === 'S' ? 'selected' : ''}>Retour : Goose Bay → Baie-Comeau</option></select>
    <label class="inline"><input type="checkbox" data-chg="night" ${st.night ? 'checked' : ''}> Mode nuit (rouge sombre)</label>
    <label class="inline"><input type="checkbox" data-chg="dim" ${st.dim ? 'checked' : ''}> Luminosité minimale (fond très sombre, ménage la batterie)</label>
    <h2>💾 Données</h2>
    <div class="btns"><button data-act="exportfile" class="full pri">Exporter vers Fichiers (JSON)</button><button data-act="exportdl" class="full">Télécharger le JSON</button></div>
    <label for="jsonfile">Importer un JSON</label><input id="jsonfile" type="file" accept=".json,application/json" data-chg="json">
    <h2>ℹ️ État</h2>
    <div class="meta">Version ${VERSION} · stockage persistant : ${persisted == null ? '?' : persisted ? 'oui ✅' : 'non (iOS peut le vider si tu n\'ouvres pas l\'app)'}</div>
    <div class="meta">Dernière synchro : ${META.lastSync ? new Date(META.lastSync).toLocaleString('fr-CA') : 'jamais'}${META.lastFailed ? ' · dernière tentative échouée (' + esc(META.lastError || '') + ')' : ''}</div>
    <div class="meta">Écran maintenu allumé : ${'wakeLock' in navigator ? 'disponible' : 'non disponible sur ce navigateur'}</div>
    <button class="big" data-act="sync">🔄 Synchroniser maintenant</button>`;
}
function render() {
  document.body.classList.toggle('night', !!S.settings.night);
  document.body.classList.toggle('dim', !!S.settings.dim);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && $('#view').contains(a)) { renderTop(); return; }
  const sc = window.scrollY;
  $('#view').innerHTML = { today: viewToday, route: viewRoute, trips: viewTrips, settings: viewSettings }[tab]();
  window.scrollTo(0, sc);
  renderTop();
}

/* ---------- modales ---------- */
function openModal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet">${html}</div>`; m.hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function spotForm(s, isNew) {
  openModal(`<h2>${isNew ? 'Nouveau spot' : 'Modifier le spot'}</h2>
    <label for="f-name">Nom</label><input id="f-name" type="text" value="${esc(s.name)}">
    <label for="f-note">Note</label><textarea id="f-note">${esc(s.note || '')}</textarea>
    <label for="f-pref">Meilleure lumière</label><select id="f-pref">${Object.entries(PREFS).map(([k, v]) => `<option value="${k}" ${(s.pref || 'any') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label for="f-dwell">Temps sur place (min)</label><input id="f-dwell" type="number" inputmode="numeric" value="${s.dwell || 30}">
    <label for="f-date">Date (vide = tous les jours)</label><input id="f-date" type="date" value="${esc(s.date || '')}">
    <div class="small">Position : ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}</div>
    <div class="btns"><button class="ok" data-act="savespot" data-id="${s.id}" data-new="${isNew ? 1 : 0}">Enregistrer</button><button data-act="closemodal">Annuler</button>
    ${isNew ? '' : `<button class="bad full" data-act="delspot" data-id="${s.id}">Supprimer ce spot</button>`}</div>`);
  window.__editSpot = s;
}

/* ---------- KML / KMZ ---------- */
function parseKML(text) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('KML illisible');
  const out = [];
  doc.querySelectorAll('Placemark').forEach(pm => {
    const c = pm.querySelector('Point > coordinates');
    if (!c) return;
    const [lng, lat] = c.textContent.trim().split(/[,\s]+/).map(Number);
    if (!isFinite(lat) || !isFinite(lng)) return;
    const name = (pm.querySelector('name')?.textContent || 'Spot').trim();
    let note = pm.querySelector('description')?.textContent || '';
    note = new DOMParser().parseFromString(note, 'text/html').body.textContent.trim().slice(0, 400);
    out.push({ name, lat, lng, note });
  });
  return out;
}
async function kmzToKml(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = u8.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('KMZ invalide');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (/\.kml$/i.test(name)) {
      const lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true), start = off + 30 + lnl + lxl;
      const data = u8.subarray(start, start + csize);
      if (method === 0) return new TextDecoder().decode(data);
      if (typeof DecompressionStream === 'undefined') throw new Error('KMZ non supporté ici : exporte en KML');
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(ds).text();
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error('Aucun .kml dans le KMZ');
}
async function importKML(file) {
  let text;
  if (/\.kmz$/i.test(file.name)) text = await kmzToKml(await file.arrayBuffer()); else text = await file.text();
  const found = parseKML(text), t = trip();
  let added = 0, max = t.spots.reduce((m, s) => Math.max(m, s.order), 0);
  found.forEach(f => {
    if (t.spots.some(s => s.name === f.name && Math.abs(s.lat - f.lat) < 1e-5 && Math.abs(s.lng - f.lng) < 1e-5)) return;
    t.spots.push({ id: uid(), name: f.name, lat: f.lat, lng: f.lng, note: f.note, status: 'todo', order: ++max, pref: 'any', dwell: 30, date: '' }); added++;
  });
  touch(true); render();
  toast(`${added} spot(s) importé(s) dans « ${t.name} » (${found.length - added} déjà présents)`);
  sync('kml');
}
function toast(msg) {
  const d = document.createElement('div');
  d.className = 'alert blue'; d.textContent = msg; d.style.cssText = 'position:fixed;left:0;right:0;bottom:calc(80px + env(safe-area-inset-bottom));z-index:60;text-align:center';
  document.body.appendChild(d); setTimeout(() => d.remove(), 4000);
}

/* ---------- export / import JSON ---------- */
function exportBlob() { return new Blob([JSON.stringify({ app: 'roadtrip389', v: 1, exportedAt: Date.now(), state: S }, null, 1)], { type: 'application/json' }); }
async function exportFile(share) {
  const name = `roadtrip389-${ymd(Date.now())}.json`, blob = exportBlob();
  const file = new File([blob], name, { type: 'application/json' });
  if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Sauvegarde Road Trip 389' }); S.pendingExport = false; save(); render(); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  S.pendingExport = false; save(); render();
}
async function importJSON(file) {
  const j = JSON.parse(await file.text());
  const st = j.state || j;
  if (!st || !Array.isArray(st.trips)) throw new Error('Fichier non reconnu');
  S = Object.assign(defaults(), st); S.settings = Object.assign(defaults().settings, st.settings);
  await save(); render(); toast('Données importées ✅'); sync('json');
}

/* ---------- synchro ---------- */
async function ping() {
  const c = new AbortController(), to = setTimeout(() => c.abort(), 5000);
  try { const r = await fetch(PING_URL + '&_=' + Date.now(), { signal: c.signal, cache: 'no-store' }); return r.ok; }
  catch (e) { return false; } finally { clearTimeout(to); }
}
async function fetchWeather() {
  const seen = new Map();
  S.trips.forEach(t => t.spots.forEach(s => { if (s.status !== 'done' && s.status !== 'skipped') seen.set(wxKey(s), s); }));
  const spots = [...seen.values()];
  for (let i = 0; i < spots.length; i += 20) {
    const chunk = spots.slice(i, i + 20);
    const url = `${WX_URL}?latitude=${chunk.map(s => s.lat.toFixed(4)).join(',')}&longitude=${chunk.map(s => s.lng.toFixed(4)).join(',')}&hourly=temperature_2m,cloud_cover,wind_speed_10m,snowfall,visibility&forecast_days=3&timezone=GMT&wind_speed_unit=kmh`;
    const c = new AbortController(), to = setTimeout(() => c.abort(), 20000);
    let r;
    try { r = await fetch(url, { signal: c.signal, cache: 'no-store' }); } finally { clearTimeout(to); }
    if (!r.ok) throw new Error('météo HTTP ' + r.status);
    const j = await r.json(), arr = Array.isArray(j) ? j : [j];
    arr.forEach((o, k) => {
      const h = o.hourly; if (!h) return;
      METEO[wxKey(chunk[k])] = { fetchedAt: Date.now(), time: h.time.map(x => Date.parse(x + 'Z')), t: h.temperature_2m, c: h.cloud_cover, w: h.wind_speed_10m, s: h.snowfall, v: h.visibility };
    });
  }
  await DB.set('meteo', METEO);
}
async function sync(reason) {
  if (syncing) return;
  syncing = true; renderTop();
  getFix(true).then(render);   // actualise aussi la position GPS (marche sans réseau)
  try {
    META.lastAttempt = Date.now();
    if (!await ping()) throw new Error('pas de réseau');
    await fetchWeather();
    try { const r = await navigator.serviceWorker?.getRegistration(); if (r) r.update().catch(() => {}); } catch (e) {}
    META.lastSync = Date.now(); META.lastFailed = false; META.lastError = '';
  } catch (e) {
    META.lastFailed = true; META.lastError = String(e.message || e);   // on garde le cache existant
  } finally {
    syncing = false; META.lastReason = reason;
    DB.set('meta', META); render();
  }
}

/* ---------- GPS / écran allumé ---------- */
function getFix(fresh) {
  return new Promise(res => {
    if (!navigator.geolocation) { GPSERR = 'GPS indisponible'; return res(null); }
    navigator.geolocation.getCurrentPosition(p => {
      POS = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
      GPSERR = ''; DB.set('pos', POS); res(POS);
    }, e => { GPSERR = e.code === 1 ? 'accès refusé' : 'pas de signal'; res(null); },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: fresh ? 0 : 60000 });
  });
}
async function wakeLock(on) {
  if (on) {
    if ('wakeLock' in navigator && !WL) {
      try { WL = await navigator.wakeLock.request('screen'); WL.addEventListener('release', () => { WL = null; }); } catch (e) { WL = null; }
    }
  } else if (WL) { try { await WL.release(); } catch (e) {} WL = null; }
}
function startTracking() {
  clearInterval(gpsTimer);
  gpsTimer = setInterval(async () => { if (S.itin.active && !document.hidden) { await getFix(); render(); } }, 90 * 1000);   // 1,5 min : économise la batterie
}
async function startItin() {
  S.itin = { active: true, startedAt: Date.now() }; save();
  await wakeLock(true); startTracking(); await getFix(); render();
}
async function stopItin() { S.itin.active = false; save(); clearInterval(gpsTimer); await wakeLock(false); render(); }
async function onForeground() {
  if (S.itin.active) { await wakeLock(true); }
  await getFix(); render();
  if (navigator.onLine) sync('foreground');
}

/* ---------- événements ---------- */
const ACT = {
  sync: () => sync('manuel'),
  night: () => { S.settings.night = !S.settings.night; save(); render(); },
  fill: () => { S.fuel = { value: +S.settings.tank, atKm: routePos(POS)?.km ?? null, at: Date.now() }; save(); render(); },
  startitin: startItin, stopitin: stopItin,
  done: el => setStatus(el.dataset.id, 'done'), skip: el => setStatus(el.dataset.id, 'skipped'),
  later: el => { const t = trip(), s = t.spots.find(x => x.id === el.dataset.id); s.status = 'later'; s.order = t.spots.reduce((m, x) => Math.max(m, x.order), 0) + 1; touch(); render(); },
  reopen: el => setStatus(el.dataset.id, 'todo'),
  addhere: async () => {
    const p = POS || await getFix();
    if (!p) { toast('Pas de position GPS : active la localisation'); return; }
    spotForm({ id: uid(), name: '', lat: p.lat, lng: p.lng, note: '', status: 'todo', pref: 'any', dwell: 30, date: '' }, true);
  },
  editspot: el => spotForm(trip().spots.find(s => s.id === el.dataset.id), false),
  savespot: el => {
    const s = window.__editSpot, t = trip();
    s.name = $('#f-name').value.trim() || 'Spot'; s.note = $('#f-note').value; s.pref = $('#f-pref').value;
    s.dwell = Math.max(5, +$('#f-dwell').value || 30); s.date = $('#f-date').value;
    if (el.dataset.new === '1') { s.order = t.spots.reduce((m, x) => Math.max(m, x.order), 0) + 1; t.spots.push(s); }
    touch(true); closeModal(); render(); sync('spot');
  },
  delspot: el => { if (!confirm('Supprimer ce spot ?')) return; const t = trip(); t.spots = t.spots.filter(s => s.id !== el.dataset.id); touch(true); closeModal(); render(); },
  closemodal: closeModal,
  up: el => moveSpot(el.dataset.id, -1), down: el => moveSpot(el.dataset.id, 1),
  picktrip: el => { S.activeTrip = el.dataset.id; touch(); render(); sync('trip'); },
  newtrip: () => openModal(`<h2>Nouveau voyage</h2><label for="t-name">Nom</label><input id="t-name" type="text"><label for="t-start">Début</label><input id="t-start" type="date"><label for="t-end">Fin</label><input id="t-end" type="date"><div class="btns"><button class="ok" data-act="savetrip" data-id="">Créer</button><button data-act="closemodal">Annuler</button></div>`),
  edittrip: el => { const t = S.trips.find(x => x.id === el.dataset.id); openModal(`<h2>Modifier le voyage</h2><label for="t-name">Nom</label><input id="t-name" type="text" value="${esc(t.name)}"><label for="t-start">Début</label><input id="t-start" type="date" value="${esc(t.start)}"><label for="t-end">Fin</label><input id="t-end" type="date" value="${esc(t.end)}"><div class="btns"><button class="ok" data-act="savetrip" data-id="${t.id}">Enregistrer</button><button data-act="closemodal">Annuler</button></div>`); },
  savetrip: el => {
    const v = { name: $('#t-name').value.trim() || 'Voyage', start: $('#t-start').value, end: $('#t-end').value };
    if (el.dataset.id) Object.assign(S.trips.find(x => x.id === el.dataset.id), v);
    else { const t = Object.assign({ id: uid(), spots: [] }, v); S.trips.push(t); S.activeTrip = t.id; }
    touch(true); closeModal(); render();
  },
  deltrip: el => {
    if (S.trips.length < 2) { toast('Garde au moins un voyage'); return; }
    if (!confirm('Supprimer ce voyage et ses spots ?')) return;
    S.trips = S.trips.filter(t => t.id !== el.dataset.id); if (S.activeTrip === el.dataset.id) S.activeTrip = S.trips[0].id; touch(true); render();
  },
  startnow: () => { S.plan = { start: '' }; save(); render(); },
  exportfile: () => exportFile(true), exportdl: () => exportFile(false)
};
function setStatus(id, st) { const s = trip().spots.find(x => x.id === id); s.status = st; touch(); render(); }
function moveSpot(id, d) {
  const L = trip().spots.slice().sort((a, b) => a.order - b.order), i = L.findIndex(s => s.id === id), j = i + d;
  if (j < 0 || j >= L.length) return;
  [L[i].order, L[j].order] = [L[j].order, L[i].order]; touch(); render();
}
document.addEventListener('click', e => {
  const tb = e.target.closest('[data-tab]');
  if (tb) { tab = tb.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) { e.preventDefault(); Promise.resolve(ACT[el.dataset.act](el)).catch(err => toast('Erreur : ' + err.message)); }
});
document.addEventListener('change', async e => {
  const el = e.target, k = el.dataset.chg;
  if (!k) return;
  try {
    if (k === 'autonomy') { const v = parseFloat(el.value); S.fuel = { value: isNaN(v) ? null : v, atKm: routePos(POS)?.km ?? null, at: Date.now() }; save(); }
    else if (k === 'set') { S.settings[el.dataset.k] = el.dataset.k === 'dir' ? el.value : (parseFloat(el.value) || 0); save(); }
    else if (k === 'night' || k === 'dim') { S.settings[k] = el.checked; save(); }
    else if (k === 'start') { S.plan = { start: el.value }; el.blur(); save(); }
    else if (k === 'roadnote') { S.roadNotes[el.dataset.k] = { text: el.value, at: Date.now() }; save(); }
    else if (k === 'kml' && el.files[0]) await importKML(el.files[0]);
    else if (k === 'json' && el.files[0]) await importJSON(el.files[0]);
    render();
  } catch (err) { toast('Erreur : ' + err.message); }
});
addEventListener('online', () => sync('online'));
addEventListener('offline', renderTop);
document.addEventListener('visibilitychange', () => { if (!document.hidden) onForeground(); });
addEventListener('pageshow', e => { if (e.persisted) onForeground(); });
setInterval(() => { if (navigator.onLine && !document.hidden) sync('15 min'); }, SYNC_EVERY);
setInterval(() => { if (navigator.onLine && !document.hidden && META.lastFailed) sync('retry'); }, 3 * MIN);   // réessai doux après un échec
setInterval(() => { if (!document.hidden) renderTop(); }, 30000);

/* ---------- démarrage ---------- */
function seedSpots() {   // charge les spots préchargés une seule fois (sans doublon)
  if (S.seedV || typeof SEED_SPOTS === 'undefined') return;
  const t = trip(), all = S.trips.flatMap(x => x.spots);
  let max = t.spots.reduce((m, s) => Math.max(m, s.order), 0);
  SEED_SPOTS.forEach(f => {
    if (all.some(s => s.name === f.name && Math.abs(s.lat - f.lat) < 1e-5 && Math.abs(s.lng - f.lng) < 1e-5)) return;
    t.spots.push({ id: uid(), name: f.name, lat: f.lat, lng: f.lng, note: f.note, status: 'todo', order: ++max, pref: 'any', dwell: 30, date: '' });
  });
  S.seedV = 1; save();
}
(async function init() {
  await DB.open();
  S = (await DB.get('state')) || defaults();
  S.settings = Object.assign(defaults().settings, S.settings);
  S.plan = S.plan || { start: '' };
  if (!S.activeTrip || !S.trips.find(t => t.id === S.activeTrip)) S.activeTrip = S.trips[0].id;
  seedSpots();
  METEO = (await DB.get('meteo')) || {};
  META = Object.assign(META, (await DB.get('meta')) || {});
  POS = (await DB.get('pos')) || null;
  render();
  if (navigator.storage && navigator.storage.persist) {   // 1er lancement : demande le stockage persistant
    try { persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (e) {}
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (S.itin.active) { await wakeLock(true); startTracking(); }
  getFix().then(render);
  if (navigator.onLine) sync('ouverture');
  window.__rt = { get S() { return S; }, sync, getFix, render };
})();
