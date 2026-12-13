import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// COLA DE EMISIÓN de SONORIA FM (ver comentarios en el repositorio).

const FALLBACK_DURATION = 240;
const HORIZON_MS = 2 * 3600 * 1000;
const KEEP_PAST_MS = 3 * 3600 * 1000;
const MAX_NEW = 80;

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Clave de una entrada de la vuelta: las copias extra de una canción votada llevan _copy > 0.
const entryKey = (t) => (t._copy ? `${t.id}#${t._copy}` : String(t.id));

function seededShuffle(list, seed) {
  const arr = [...list].sort((a, b) => hashStr(entryKey(a)) - hashStr(entryKey(b)));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = hashStr(entryKey(arr[i]) + ':' + seed) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Tope por artista en cada vuelta: como mucho tantas canciones distintas como le tocarían en un
// reparto equitativo (mínimo 2). Las que no entran rotan a la vuelta siguiente (la semilla cambia).
// Las copias extra por votos se conservan: los votos siguen dando más reproducciones.
function capPerArtist(list, seed) {
  const base = list.filter((t) => !t._copy);
  const max = Math.max(2, Math.ceil(base.length / Math.max(1, new Set(base.map((t) => t.artist)).size)));
  const ids = new Map();
  seededShuffle(base, seed).forEach((t) => {
    if (!ids.has(t.artist)) ids.set(t.artist, []);
    const a = ids.get(t.artist);
    if (a.length < max) a.push(String(t.id));
  });
  const keep = new Set([...ids.values()].flat());
  const out = list.filter((t) => keep.has(String(t.id)));
  return out.length ? out : list;
}

// prevIds: últimas canciones de la vuelta anterior, para no repetir un tema justo al cambiar de vuelta.
function interleaveArtists(order, prevArtist, prevIds = []) {
  const groups = new Map();
  order.forEach((t) => {
    if (!groups.has(t.artist)) groups.set(t.artist, []);
    groups.get(t.artist).push(t);
  });
  const out = [];
  let prev = prevArtist || null;
  while (out.length < order.length) {
    // Una canción votada tiene varias copias en la vuelta: no repetirla hasta que hayan sonado otras 4.
    const recent = new Set([...prevIds, ...out.map((t) => String(t.id))].slice(-4));
    const fresh = (g) => g.findIndex((x) => !recent.has(String(x.id)));
    let candidates = [...groups.entries()].filter(([, g]) => g.length > 0 && g[0].artist !== prev && fresh(g) >= 0);
    if (!candidates.length) candidates = [...groups.entries()].filter(([, g]) => g.length > 0 && g[0].artist !== prev);
    if (!candidates.length) candidates = [...groups.entries()].filter(([, g]) => g.length > 0);
    candidates.sort((a, b) => b[1].length - a[1].length);
    const g0 = candidates[0][1];
    const fi = fresh(g0);
    const pick = g0.splice(fi >= 0 ? fi : 0, 1)[0];
    prev = pick.artist;
    out.push(pick);
  }
  return out;
}

function parseDuration(d) {
  if (!d || typeof d !== 'string') return 0;
  const parts = d.split(':').map((p) => parseInt(p, 10));
  if (parts.some((p) => isNaN(p))) return 0;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

// Zonas de emisión: cada una sigue la misma parrilla pero en su hora local, para que nadie oiga
// los programas de madrugada en pleno día. El cliente elige su zona según el huso horario del dispositivo.
const ZONES = {
  eu: 'Europe/Madrid',
  sa: 'America/Argentina/Buenos_Aires',
  co: 'America/Bogota',
  mx: 'America/Mexico_City',
};
const SLOTS = [
  { id: 0, start: 0, kind: 'todo' },
  { id: 7, start: 2 * 3600, kind: 'latino' },
  { id: 1, start: 5 * 3600, kind: 'poprock' },
  { id: 4, start: 10 * 3600, kind: 'top' },
  { id: 2, start: 16 * 3600, kind: 'latino' },
  { id: 5, start: 20 * 3600, kind: 'todo' },
  { id: 3, start: 22 * 3600, kind: 'todo' },
];
const ELECTRONIC_GENRES = new Set(['electrónica']);
const LATINO_GENRES = new Set(['pop latino', 'pop rock latino', 'urbano/reguetón', 'regional mexicano']);
const BALADAS_GENRES = new Set(['baladas']);
const POPROCK_GENRES = new Set(['pop rock', 'pop rock latino']);
const TOP_SIZE = 10;
const TODO_RULE_FROM = '2026-11-24T23:24:00';
const MAX_CYCLES_PER_DAY = 500;

const fmtCache = {};
const fmtFor = (zone) =>
  (fmtCache[zone] ||= new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONES[zone],
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }));
let CURRENT_ZONE = 'eu';

function madridClock(nowMs) {
  const p = {};
  for (const part of fmtFor(CURRENT_ZONE).formatToParts(new Date(nowMs))) p[part.type] = part.value;
  const dayIndex = Math.floor(Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000);
  const frac = (((nowMs % 1000) + 1000) % 1000) / 1000;
  const secondsOfDay = (+p.hour % 24) * 3600 + +p.minute * 60 + +p.second + frac;
  return { dayIndex, secondsOfDay };
}

const createdMs = (t) => {
  const s = String((t && t.created_date) || '');
  if (!s) return 0;
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isFinite(ms) ? ms : 0;
};

// Canciones retiradas definitivamente de la emisión (id de Track).
const BLOCKED_TRACK_IDS = new Set(['6addbec396cb6a05e3141c27']);

const normGenre = (g) => (g || '').toString().trim().toLowerCase();

// VILLANCICOS: las canciones navideñas (género con «navid», «villanc» o «christmas») suenan solo
// desde las 10 de la mañana en el Top Sonoria (10-16 h, hora de cada zona) del 1 de diciembre al 6 de enero.
// Fuera de esas fechas no suenan.
const XMAS_RE = /navid|villanc|christmas|xmas/i;
const isXmas = (t) => XMAS_RE.test(String((t && t.genre) || ''));
function xmasSeason(nowMs) {
  const p = {};
  for (const part of new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', month: 'numeric', day: 'numeric' }).formatToParts(new Date(nowMs))) p[part.type] = part.value;
  const m = +p.month;
  const d = +p.day;
  return m === 12 || (m === 1 && d <= 6);
}

// ESTILOS DE NOCHE: rock, hard rock, metal, punk, grunge… (el pop rock NO cuenta: sigue en su franja de
// mañana) y las canciones en otros idiomas solo suenan en las franjas de noche (Todo SONORIA, 20-02 h).
const isHeavy = (t) => {
  const g = normGenre(t && t.genre);
  return /rock|metal|punk|grunge|hardcore/.test(g) && !g.includes('pop');
};
const isNightOnly = (t) => isHeavy(t) || normGenre(t && t.language) === 'otros idiomas';

// CUÑAS Y ANUNCIO de SONORIA FM. No se emiten entre todas las canciones: solo en horas punta,
// con un mínimo de separación entre una y otra y rotando entre las disponibles.
// Una cuña sin url todavía no se emite.
const MEDIA = 'https://media.base44.com/files/public/6ace0c27732bbb0f4d7504e1/';
const SPOTS = [
  { id: 'cuna-anuncio', title: 'Anuncio de SONORIA FM', url: MEDIA + '46901995f_anuncio-sonoria-fm.mp3', duration: '0:37' },
  { id: 'cuna-votar', title: 'Vota tu canción favorita', url: MEDIA + '4b6294f07_cuna-votar.mp3', duration: '0:09' },
  { id: 'cuna-compartir', title: 'Comparte SONORIA FM', url: MEDIA + 'fcdf9b4d6_cuna-compartir.mp3', duration: '0:09' },
  // Campaña de Navidad "Regala una canción": se deja de emitir sola después de Reyes.
  { id: 'cuna-regala', title: 'Regala una canción', url: MEDIA + 'e3630baa67afcf2cb86a3bba73b548db_cuna_regala.mp3', duration: '0:37', until: '2027-01-06T23:59:59+01:00' },
];
// Horas punta (hora de Madrid, en segundos desde las 0:00): mañana, mediodía y tarde-noche.
const PEAK_WINDOWS = [
  [8 * 3600, 10 * 3600],
  [13 * 3600, 15 * 3600],
  [18 * 3600, 21 * 3600 + 1800],
];

function maybeSpot(last, lastSpot) {
  if (!last || (last.kind && last.kind !== 'song')) return null;
  const start = last.ends_at;
  const spots = SPOTS.filter((s) => s.url && (!s.until || start <= Date.parse(s.until)));
  if (!spots.length) return null;
  const { secondsOfDay, slotKey } = slotAt(start);
  if (slotKey !== last.slot_key) return null; // nunca en un cambio de franja
  if (!PEAK_WINDOWS.some(([a, b]) => secondsOfDay >= a && secondsOfDay < b)) return null;
  // Separación mínima: con pocas piezas, más espacio para no cansar; más un margen de hasta 15 min.
  const minGap = (spots.length >= 3 ? 40 : spots.length === 2 ? 60 : 90) * 60000 + (hashStr(String(Math.floor(start / 60000))) % 15) * 60000;
  if (lastSpot && start - lastSpot.ends_at < minGap) return null;
  const order = spots.map((s) => s.id);
  const prevIdx = lastSpot ? order.indexOf(lastSpot.track_id) : -1;
  const spot = spots[(prevIdx + 1) % spots.length];
  const dur = parseDuration(spot.duration) || 30;
  const s = Math.round(start);
  return {
    seq: last.seq + 1,
    kind: 'cuna',
    track_id: spot.id,
    title: spot.title,
    artist: 'SONORIA FM',
    genre: 'Cuña',
    language: '',
    audio_url: spot.url,
    cover_url: '',
    duration: spot.duration,
    starts_at: s,
    ends_at: s + dur * 1000,
    // Conserva el punto de la vuelta para que la canción siguiente continúe donde iba.
    slot_key: last.slot_key,
    k: last.k,
    pos: last.pos,
    order: last.order,
  };
}

function slotLists(full) {
  const xmas = full.filter(isXmas);
  const season = xmasSeason(Date.now());
  // Sin villancicos en el resto de franjas (salvo que no hubiera otra cosa).
  const list = xmas.length && xmas.length < full.length ? full.filter((t) => !isXmas(t)) : full;
  const dayOnly = list.filter((t) => !isNightOnly(t));
  const electronic = dayOnly.filter((t) => ELECTRONIC_GENRES.has(normGenre(t.genre)));
  const latino = dayOnly.filter((t) => LATINO_GENRES.has(normGenre(t.genre)));
  const poprockOnly = dayOnly.filter((t) => POPROCK_GENRES.has(normGenre(t.genre)));
  const poprock = poprockOnly;
  const baladas = dayOnly.filter((t) => BALADAS_GENRES.has(normGenre(t.genre)));
  const idiomas = list.filter((t) => normGenre(t.language) === 'otros idiomas');
  // Las canciones en otros idiomas suenan solo en su franja: no entran en el Top Sonoria
  // (salvo que no exista ninguna otra canción).
  const topPool = list.filter((t) => normGenre(t.language) !== 'otros idiomas');
  const pool = topPool.length ? topPool : list;
  const byLikes = [...pool].sort(
    (a, b) => (b.likes || 0) - (a.likes || 0) || String(a.id).localeCompare(String(b.id))
  );
  const top = byLikes.slice(0, TOP_SIZE);
  const topIds = new Set(top.map((t) => t.id));
  const rest = pool.filter((t) => !topIds.has(t.id));
  // El TOP 10 marca las reproducciones: cada canción votada del TOP suena más veces por vuelta
  // cuantos más votos tiene (sin votos: 1 vez; 1 voto: 2; 2 votos: 3; 3 votos: 4; 4 o más: 5).
  // Con los mismos votos suenan lo mismo. Vale en todas las franjas.
  const MAX_EXTRA_PLAYS = 4;
  const plays = new Map();
  top.forEach((t) => {
    const likes = Math.max(0, Math.floor(Number(t.likes) || 0));
    if (likes > 0) plays.set(t.id, 1 + Math.min(likes, MAX_EXTRA_PLAYS));
  });
  const weighted = (arr) =>
    arr.flatMap((t) => Array.from({ length: plays.get(t.id) || 1 }, (_, c) => (c ? { ...t, _copy: c } : t)));
  const electronicL = electronic.length ? electronic : dayOnly.length ? dayOnly : list;
  const latinoL = latino.length ? latino : dayOnly.length ? dayOnly : list;
  // Top Sonoria (10-16 h): sin rock duro (solo suena de noche). El TOP sigue dando más reproducciones
  // a las votadas, también de noche.
  const dayTop = top.filter((t) => !isHeavy(t));
  const dayRest = rest.filter((t) => !isHeavy(t));
  return {
    electronic: weighted(electronicL),
    latino: weighted(latinoL),
    poprock: weighted(poprock),
    baladas: weighted(baladas),
    idiomas: weighted(idiomas),
    // Todo SONORIA (22-24 h): todo el catálogo, incluidas las canciones en otros idiomas (inglés).
    todo: weighted(list),
    // Villancicos en temporada: entran en todas las vueltas del Top Sonoria (10-16 h).
    top: [...weighted(dayTop.length ? dayTop : top), ...(season ? weighted(xmas) : [])],
    rest: [...(dayTop.length ? dayRest : rest), ...(season ? xmas : [])],
  };
}

function cycleList(lists, slot, k) {
  if (slot.kind === 'electronic') return lists.electronic;
  if (slot.kind === 'latino') return lists.latino;
  if (slot.kind === 'poprock' && lists.poprock.length) return lists.poprock;
  if (slot.kind === 'baladas' && lists.baladas.length) return lists.baladas;
  if (slot.kind === 'todo' && lists.todo.length) return lists.todo;
  if (!lists.rest.length) return lists.top;
  return k % 3 === 1 ? lists.rest : lists.top;
}

function slotAt(ms) {
  const { dayIndex, secondsOfDay } = madridClock(ms);
  const slot = [...SLOTS].reverse().find((sl) => secondsOfDay >= sl.start) || SLOTS[0];
  return { slot, dayIndex, secondsOfDay, slotKey: dayIndex * 100000 + slot.id * 1000 };
}

function legacyPosition(list, nowMs, lists) {
  const { slot, dayIndex, secondsOfDay, slotKey } = slotAt(nowMs);
  const secondsInSlot = secondsOfDay - slot.start;
  const slotStartMs = nowMs - secondsOfDay * 1000 + slot.start * 1000;
  const cycleFor = (k, acc, prevLast) => {
    const raw = cycleList(lists, slot, k);
    const startMs = slotStartMs + acc * 1000;
    let cl = raw.filter((t) => createdMs(t) <= startMs);
    if (!cl.length) cl = raw;
    cl = capPerArtist(cl, slotKey + k);
    const sched = interleaveArtists(seededShuffle(cl, slotKey + k), prevLast);
    return { cl, sched };
  };
  const durOf = (t) => parseDuration(t.duration) || FALLBACK_DURATION;
  let acc = 0;
  let prevList = null;
  for (let k = 0; k < MAX_CYCLES_PER_DAY; k++) {
    const prevLast = prevList
      ? interleaveArtists(seededShuffle(prevList, slotKey + k - 1)).slice(-1)[0].artist
      : null;
    const { cl, sched } = cycleFor(k, acc, prevLast);
    prevList = cl;
    const len = sched.reduce((s, t) => s + durOf(t), 0) || FALLBACK_DURATION;
    if (secondsInSlot < acc + len) {
      let t = secondsInSlot - acc;
      for (let i = 0; i < sched.length; i++) {
        if (t < durOf(sched[i])) return { sched, index: i, offset: t, k, slotKey };
        t -= durOf(sched[i]);
      }
      return { sched, index: 0, offset: 0, k, slotKey };
    }
    acc += len;
  }
  const { sched } = cycleFor(0, 0, null);
  return { sched, index: 0, offset: 0, k: 0, slotKey };
}

function entryFor(track, startsAt, meta) {
  const dur = parseDuration(track.duration) || FALLBACK_DURATION;
  const s = Math.round(startsAt);
  return {
    seq: meta.seq,
    kind: 'song',
    track_id: track.id,
    title: track.title || '',
    artist: track.artist || '',
    genre: track.genre || '',
    language: track.language || '',
    audio_url: track.audio_url || '',
    cover_url: track.cover_url || '',
    duration: track.duration || '',
    starts_at: s,
    ends_at: s + dur * 1000,
    slot_key: meta.slotKey,
    k: meta.k,
    pos: meta.pos,
    order: meta.order,
  };
}

function nextEntry(last, lists, byId) {
  const start = last.ends_at;
  const { slot, slotKey } = slotAt(start);
  let k = 0;
  if (last.slot_key === slotKey && last.order) {
    const ids = String(last.order).split(',');
    let pos = (last.pos || 0) + 1;
    // Solo continuamos con canciones que sigan siendo válidas para esta franja.
    const allowed = new Set(cycleList(lists, slot, last.k || 0).map((t) => String(t.id)));
    while (pos < ids.length && (!byId.has(ids[pos]) || !allowed.has(ids[pos]))) pos++;
    if (pos < ids.length) {
      return entryFor(byId.get(ids[pos]), start, {
        seq: last.seq + 1, slotKey, k: last.k, pos, order: last.order,
      });
    }
    k = (last.k || 0) + 1;
  }
  const raw = cycleList(lists, slot, k);
  let cl = raw.filter((t) => createdMs(t) <= start);
  if (!cl.length) cl = raw;
  cl = capPerArtist(cl, slotKey + k);
  const prevIds = last.order
    ? String(last.order).split(',').slice(0, (last.pos || 0) + 1).slice(-4)
    : [String(last.track_id)];
  const sched = interleaveArtists(seededShuffle(cl, slotKey + k), last.artist, prevIds);
  return entryFor(sched[0], start, {
    seq: last.seq + 1, slotKey, k, pos: 0, order: sched.map((t) => t.id).join(','),
  });
}

const toList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));

// Solo pueden regenerar la cola: un administrador (la tarea programada «Mantener parrilla» y el panel
// corren como administrador) o la propia radio (radioNow) con la clave interna RADIO_INTERNAL_KEY.
async function authorized(req, body) {
  try {
    const me = await createClientFromRequest(req).auth.me();
    if (me && me.role === 'admin') return true;
  } catch { /* sin sesión */ }
  const key = Deno.env.get('RADIO_INTERNAL_KEY');
  return !!key && !!body && typeof body.k === 'string' && body.k === key;
}

export default async function(req) {
  const body = await req.json().catch(() => ({}));
  if (!(await authorized(req, body))) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const only = body && ZONES[body.zone] ? [body.zone] : Object.keys(ZONES);
  const out = {};
  for (const z of only) {
    CURRENT_ZONE = z;
    const r = await processZone(req, z);
    out[z] = await r.json();
  }
  CURRENT_ZONE = 'eu';
  return Response.json({ ok: true, zones: out });
}

async function processZone(req, zone) {
  try {
    const base44 = createClientFromRequest(req);
    const db = base44.asServiceRole.entities;
    const now = Date.now();

    const all = toList(await db.Track.filter({}, { limit: 500 }));
    // Canciones retiradas de la radio por decisión del propietario: se borran y nunca suenan.
    for (const t of all) {
      if (t && BLOCKED_TRACK_IDS.has(String(t.id))) {
        try { await db.Track.delete(t.id); } catch { /* se reintenta en el próximo ciclo */ }
      }
    }
    const list = all.filter((t) => t && t.audio_url && t.genre !== 'Cuña' && t.status !== 'hidden' && !BLOCKED_TRACK_IDS.has(String(t.id)));
    if (!list.length) return Response.json({ ok: false, reason: 'sin canciones' });
    const byId = new Map(list.map((t) => [String(t.id), t]));
    const lists = slotLists(list);

    const rows = toList(await db.RadioQueue.filter({}, { sort: '-seq', limit: 900 })).filter((e) => (e.zone || 'eu') === zone);
    const seen = new Set();
    const entries = rows
      .sort((a, b) => a.seq - b.seq || String(a.created_date).localeCompare(String(b.created_date)))
      .filter((e) => (seen.has(e.seq) ? false : (seen.add(e.seq), true)));

    {
      // Si se borra algo futuro (o hay un hueco), todo lo posterior se regenera para que la cola sea continua.
      let purgeRest = false;
      let prevEnd = 0;
      for (const e of [...entries]) {
        if (e.starts_at > now && (purgeRest || (prevEnd && e.starts_at - prevEnd > 30000))) {
          purgeRest = true;
          await db.RadioQueue.delete(e.id);
          entries.splice(entries.indexOf(e), 1);
          continue;
        }
        prevEnd = e.ends_at;
        // Autocorrección: lo futuro cuya franja ya no coincide con la parrilla actual se regenera.
        const sa = e.starts_at > now ? slotAt(e.starts_at) : null;
        const isSong = !e.kind || e.kind === 'song';
        const entryTrack = isSong ? byId.get(String(e.track_id)) : null;
        const wrongLang = isSong && sa && sa.slot.kind === 'top' && normGenre(e.language) === 'otros idiomas';
        // Rock duro / metal / otros idiomas: solo de noche. Si ya hay cola futura de día con ellos, se regenera.
        const wrongNight = !!(entryTrack && sa && sa.slot.kind !== 'todo' && isNightOnly(entryTrack) && lists.todo.length > 0);
        const removed = isSong && sa && (BLOCKED_TRACK_IDS.has(String(e.track_id)) || !byId.has(String(e.track_id)));
        // Franja 22-24 h pasa a ser "Todo SONORIA": lo futuro generado con la regla anterior (solo otros idiomas) se regenera.
        const oldTodo = sa && sa.slot.kind === 'todo' && String(e.created_date || '') < TODO_RULE_FROM;
        if (sa && (e.slot_key !== sa.slotKey || wrongLang || wrongNight || removed || oldTodo)) {
          purgeRest = true;
          await db.RadioQueue.delete(e.id);
          entries.splice(entries.indexOf(e), 1);
        }
      }
    }

    let last = entries[entries.length - 1];
    const created = [];
    let seeded = false;

    if (!last || last.ends_at < now) {
      const pos = legacyPosition(list, now, lists);
      const track = pos.sched[pos.index];
      const startsAt = Math.round(now - pos.offset * 1000);
      if (last && last.ends_at > startsAt) {
        await db.RadioQueue.update(last.id, { ends_at: startsAt });
      }
      const first = entryFor(track, startsAt, {
        seq: (last ? last.seq : 0) + 1,
        slotKey: pos.slotKey,
        k: pos.k,
        pos: pos.index,
        order: pos.sched.map((t) => t.id).join(','),
      });
      created.push(first);
      last = first;
      seeded = true;
    }

    let lastSpot = [...entries, ...created].reverse().find((e) => e.kind === 'cuna') || null;
    while (last.ends_at < now + HORIZON_MS && created.length < MAX_NEW) {
      const spot = maybeSpot(last, lastSpot);
      if (spot) {
        created.push(spot);
        last = spot;
        lastSpot = spot;
        continue;
      }
      const next = nextEntry(last, lists, byId);
      created.push(next);
      last = next;
    }

    if (created.length) await db.RadioQueue.bulkCreate(created.map((e) => ({ ...e, zone })));

    let pruned = 0;
    for (const e of entries) {
      if (e.ends_at < now - KEEP_PAST_MS) {
        try { await db.RadioQueue.delete(e.id); pruned++; } catch { /* se reintenta en la próxima */ }
      }
    }

    return Response.json({
      ok: true,
      seeded,
      created: created.length,
      pruned,
      lastEndsAt: last.ends_at,
      aheadMinutes: Math.round((last.ends_at - now) / 60000),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
