import { createContext, useContext, useRef, useState, useCallback, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

// PARRILLA SONORIA FM (en la hora local de la zona de cada oyente; abajo, horas locales):
//   00:00-02:00  Todo SONORIA      -> todo el catálogo (pocas canciones electrónicas: se repetían mucho)
//   02:00-05:00  Latino Total       -> pop, rock, urbano/reguetón latino y regional mexicano
//   05:00-10:00  Pop Rock           -> pop y rock
//   10:00-16:00  Top Sonoria        -> Top 10 por "me gusta" y variedad de todo el catálogo
//   16:00-20:00  Latino Total       -> pop, rock, urbano/reguetón latino y regional mexicano
//   20:00-22:00  Todo SONORIA      -> todo el catálogo (pocas baladas: se repetían mucho)
//   22:00-24:00  Todo SONORIA      -> todo el catálogo, incluidas las canciones en inglés / otros idiomas
// Es la misma parrilla todos los días de la semana (hoja "Parrilla Sonoria FM").
// Dentro de cada franja, la rotación funciona como se explica a continuación.
//
// RADIO 24H ALEATORIA: la emisión sigue anclada al reloj (hora de Madrid)
// para que todo el mundo conecte en el mismo punto de la emisión, pero el orden
// de cada vuelta completa es un barajado aleatorio (determinista por vuelta:
// la vuelta es la semilla) que intercala artistas, sin dos canciones seguidas
// del mismo artista. Al agotarse la lista, la siguiente vuelta se baraja de
// nuevo con otra semilla: mezcla distinta y emisión 24/7 en bucle infinito.
// Las canciones se saltan solo si su fuente de audio no funciona.

const RadioContext = createContext(null);

const FALLBACK_DURATION = 240; // 4 min si falta la duración declarada

// Medio segundo de silencio (WAV de 8 kHz) para "desbloquear" el segundo reproductor con el
// primer gesto del oyente: así puede arrancar solo, sin gesto, al acabar cada pieza.
let silentUrl = null;
function getSilentUrl() {
  if (silentUrl) return silentUrl;
  const n = 4000;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentUrl;
}

// Contador anónimo de escucha: código aleatorio que vive solo en memoria (no se guarda
// en el dispositivo ni identifica a nadie).
const LISTEN_SID = (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 32);

// Hash determinista: todo el mundo calcula la misma emisión.
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Barajado aleatorio determinista (Fisher-Yates con semilla): cada vuelta usa
// su propio número de vuelta como semilla, así la mezcla cambia en cada vuelta
// pero es idéntica para todos los oyentes.
function seededShuffle(list, seed) {
  const arr = [...list].sort((a, b) => hashStr(String(a.id)) - hashStr(String(b.id)));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = hashStr(String(arr[i].id) + ':' + seed) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Reparte las canciones alternando artistas: en cada paso se elige del grupo
// (artista) con más canciones pendientes que no sea el artista anterior. Solo
// si un artista concentra todas las restantes se fuerza la repetición.
function interleaveArtists(order, prevArtist) {
  const groups = new Map();
  order.forEach((t) => {
    if (!groups.has(t.artist)) groups.set(t.artist, []);
    groups.get(t.artist).push(t);
  });
  const out = [];
  let prev = prevArtist || null;
  while (out.length < order.length) {
    let candidates = [...groups.entries()].filter(([, g]) => g.length > 0 && g[0].artist !== prev);
    if (!candidates.length) candidates = [...groups.entries()].filter(([, g]) => g.length > 0);
    candidates.sort((a, b) => b[1].length - a[1].length);
    const pick = candidates[0][1].shift();
    prev = pick.artist;
    out.push(pick);
  }
  return out;
}

// Orden de una vuelta completa: barajado con la semilla de la vuelta y artistas
// intercalados; la primera pista no repite el artista con la última de la
// vuelta anterior (así el borde entre vueltas tampoco junta artistas).
const cycleCache = new Map();
function buildCycle(list, cycle, prevList) {
  if (cycle < 0) cycle = 0;
  const cached = cycleCache.get(cycle);
  if (cached && cached.list === list && cached.prevList === prevList) return cached.schedule;
  const wrap = (t, fallback) => ({ track: t, dur: parseDuration(t.duration) || fallback });
  // El motor de emisión consume {track, dur}: envolvemos las canciones del
  // barajado con su duración real (o el respaldo de 4 minutos).
  const base = seededShuffle(list, cycle);
  const prevLast = prevList
    ? interleaveArtists(seededShuffle(prevList, cycle - 1)).slice(-1)[0].artist
    : null;
  const schedule = interleaveArtists(base, prevLast).map((t) => wrap(t, FALLBACK_DURATION));
  if (cycleCache.size > 500) cycleCache.clear();
  cycleCache.set(cycle, { list, prevList, schedule });
  return schedule;
}

function parseDuration(d) {
  if (!d || typeof d !== 'string') return 0;
  const parts = d.split(':').map((p) => parseInt(p, 10));
  if (parts.some((p) => isNaN(p))) return 0;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

// Punto de la emisión que toca "ahora": vuelta (barajado) actual, índice de
// canción dentro de esa vuelta y desfase en segundos. Las vueltas no duran
// todas lo mismo, así que el tiempo del día se reparte recorriendo las vueltas
// reales una a una: el punto de conexión es exacto y determinista, igual para
// todos los oyentes.
// El índice de vuelta se ancla al día y a la franja (base 100000 por día, 1000 por franja), así el borde entre
// vueltas siempre conecta dos barajados distintos y el bucle es infinito.
const MAX_CYCLES_PER_DAY = 500;

// --- Parrilla por franjas ------------------------------------------------
// La parrilla es la misma en todo el mundo pero en la hora local de cada zona (así nadie oye los
// programas de madrugada en pleno día). La zona se deduce del huso horario del dispositivo:
//   eu: España/Europa · sa: Argentina/Chile/Uruguay (UTC-3/-4) · co: Colombia/Perú/Ecuador/EE. UU. este (UTC-5)
//   mx: México/Centroamérica/EE. UU. centro y oeste (UTC-6 o menos)
export const ZONE_TZ = {
  eu: 'Europe/Madrid',
  sa: 'America/Argentina/Buenos_Aires',
  co: 'America/Bogota',
  mx: 'America/Mexico_City',
};
export function detectZone() {
  try {
    const off = -new Date().getTimezoneOffset(); // minutos al este de UTC
    if (off >= -60) return 'eu';
    if (off > -300) return 'sa';
    if (off === -300) return 'co';
    return 'mx';
  } catch {
    return 'eu';
  }
}
const ZONE = detectZone();
// Franjas del día (el id solo sirve de semilla del barajado; no cambiarlo).
const SLOTS = [
  { id: 0, start: 0, kind: 'todo' },              // Todo SONORIA 00-02
  { id: 7, start: 2 * 3600, kind: 'latino' },     // Latino Total 02-05
  { id: 1, start: 5 * 3600, kind: 'poprock' },    // Pop Rock 05-10
  { id: 4, start: 10 * 3600, kind: 'top' },       // Top Sonoria 10-16
  { id: 2, start: 16 * 3600, kind: 'latino' },    // Latino Total 16-20
  { id: 5, start: 20 * 3600, kind: 'todo' },      // Todo SONORIA 20-22
  { id: 3, start: 22 * 3600, kind: 'todo' },      // Todo SONORIA 22-24 (todo el catálogo, con las de inglés)
];
const ELECTRONIC_GENRES = new Set(['electrónica']);
const LATINO_GENRES = new Set(['pop latino', 'pop rock latino', 'urbano/reguetón', 'regional mexicano']);
const BALADAS_GENRES = new Set(['baladas']);
const POPROCK_GENRES = new Set(['pop rock', 'pop rock latino']);
const TOP_SIZE = 10;
// Los géneros añadidos por los artistas (en español) no tienen franja propia: suenan en el Top
// Sonoria (12-16 h), que mezcla todo el catálogo.

const madridFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE_TZ[ZONE],
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

// Día y segundo del día según el reloj de Madrid (no el del navegador).
function madridClock(nowMs) {
  const p = {};
  for (const part of madridFmt.formatToParts(new Date(nowMs))) p[part.type] = part.value;
  const dayIndex = Math.floor(Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000);
  const frac = (((nowMs % 1000) + 1000) % 1000) / 1000;
  const secondsOfDay = (+p.hour % 24) * 3600 + +p.minute * 60 + +p.second + frac;
  return { dayIndex, secondsOfDay };
}

// Momento (ms) en que se añadió una canción al catálogo (la fecha viene en UTC sin zona).
const createdMs = (t) => {
  const s = String((t && t.created_date) || '');
  if (!s) return 0;
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isFinite(ms) ? ms : 0;
};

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

// Listas de canciones de cada franja (memoizadas por catálogo). Si una franja
// se queda sin canciones de su estilo, suena todo el catálogo en lugar de silencio.
const slotMemo = new WeakMap();
function slotLists(list) {
  let memo = slotMemo.get(list);
  if (memo) return memo;
  const full = list;
  const xmas = full.filter(isXmas);
  const season = xmasSeason(Date.now());
  // Sin villancicos en el resto de franjas (salvo que no hubiera otra cosa).
  list = xmas.length && xmas.length < full.length ? full.filter((t) => !isXmas(t)) : full;
  const electronic = list.filter((t) => ELECTRONIC_GENRES.has(normGenre(t.genre)));
  const latino = list.filter((t) => LATINO_GENRES.has(normGenre(t.genre)));
  const poprockOnly = list.filter((t) => POPROCK_GENRES.has(normGenre(t.genre)));
  const poprock = poprockOnly;
  const baladas = list.filter((t) => BALADAS_GENRES.has(normGenre(t.genre)));
  const idiomas = list.filter((t) => normGenre(t.language) === 'otros idiomas');
  // Otros idiomas suena solo en su franja: no entra en el Top Sonoria (salvo que no haya otras).
  const topPool = list.filter((t) => normGenre(t.language) !== 'otros idiomas');
  const pool = topPool.length ? topPool : list;
  const byLikes = [...pool].sort(
    (a, b) => (b.likes || 0) - (a.likes || 0) || String(a.id).localeCompare(String(b.id))
  );
  const top = byLikes.slice(0, TOP_SIZE);
  const topIds = new Set(top.map((t) => t.id));
  const rest = pool.filter((t) => !topIds.has(t.id));
  memo = {
    electronic: electronic.length ? electronic : list,
    latino: latino.length ? latino : list,
    poprock, // si no hay pop rock, la franja sigue como Top Sonoria
    baladas, // si no hay baladas, la franja sigue como Top Sonoria
    idiomas,
    todo: list, // Todo SONORIA: todo el catálogo, incluidas las canciones en otros idiomas
    // Villancicos en temporada: entran en todas las vueltas del Top Sonoria (10-16 h).
    top: season && xmas.length ? [...top, ...xmas] : top,
    rest: season && xmas.length ? [...rest, ...xmas] : rest,
  };
  slotMemo.set(full, memo);
  return memo;
}

// Lista que se baraja en la vuelta k de una franja. Top Sonoria alterna:
// Top 10, resto del catálogo (variedad), Top 10... así los 10 éxitos suenan el doble.
function cycleList(lists, slot, k) {
  if (slot.kind === 'electronic') return lists.electronic;
  if (slot.kind === 'latino') return lists.latino;
  if (slot.kind === 'poprock' && lists.poprock.length) return lists.poprock;
  if (slot.kind === 'baladas' && lists.baladas.length) return lists.baladas;
  if (slot.kind === 'todo' && lists.todo.length) return lists.todo;
  if (!lists.rest.length) return lists.top;
  return k % 3 === 1 ? lists.rest : lists.top;
}
function legacyFindPosition(list, nowMs) {
  const { dayIndex, secondsOfDay } = madridClock(nowMs);
  const slot = [...SLOTS].reverse().find((sl) => secondsOfDay >= sl.start) || SLOTS[0];
  const secondsInSlot = secondsOfDay - slot.start;
  const lists = slotLists(list);
  // Las canciones nuevas entran en la emisión al EMPEZAR la siguiente vuelta: cada vuelta
  // solo incluye las canciones que ya existían cuando empezó. Así, aprobar una canción
  // no recoloca la emisión que ya está sonando ni corta a nadie a mitad de tema.
  const slotStartMs = nowMs - secondsOfDay * 1000 + slot.start * 1000;
  const cycleFor = (k, acc, prevList) => {
    const raw = cycleList(lists, slot, k);
    const startMs = slotStartMs + acc * 1000;
    let cl = raw.filter((t) => createdMs(t) <= startMs);
    if (!cl.length) cl = raw;
    return { cl, schedule: buildCycle(cl, dayIndex * 100000 + slot.id * 1000 + k, prevList) };
  };
  let acc = 0;
  let prevList = null;
  for (let k = 0; k < MAX_CYCLES_PER_DAY; k++) {
    const built = cycleFor(k, acc, prevList);
    const schedule = built.schedule;
    prevList = built.cl;
    const len = schedule.reduce((sum, item) => sum + item.dur, 0) || FALLBACK_DURATION;
    if (secondsInSlot < acc + len) {
      let t = secondsInSlot - acc;
      for (let i = 0; i < schedule.length; i++) {
        if (t < schedule[i].dur) return { schedule, index: i, offset: t };
        t -= schedule[i].dur;
      }
      return { schedule, index: 0, offset: 0 };
    }
    acc += len;
  }
  return { schedule: cycleFor(0, 0, null).schedule, index: 0, offset: 0 };
}

// --- Cola de emisión del servidor (RadioQueue) ---------------------------
// El servidor mantiene la lista de canciones con su inicio y fin exactos: cada una empieza
// cuando acaba la anterior y el cambio de franja ocurre al terminar la canción en curso
// (nunca se corta ni se solapa nada). Si la cola no está disponible, se usa el cálculo
// antiguo por reloj.
const queueState = { entries: [], clockOffset: 0, version: 0, mapped: null, mappedVersion: -1, loadedAt: 0 };

async function loadQueue() {
  try {
    const t0 = Date.now();
    const res = await base44.functions.invoke('radioNow', { count: 40, backMs: 10 * 60 * 1000, zone: ZONE });
    const t1 = Date.now();
    const data = res && res.data ? res.data : res;
    const tracks = data && Array.isArray(data.tracks) ? data.tracks : [];
    if (!tracks.length || !data.serverTime) return false;
    queueState.clockOffset = data.serverTime - (t0 + t1) / 2;
    queueState.entries = tracks.filter((e) => e && e.audio_url && e.endsAt > e.startsAt);
    queueState.version += 1;
    queueState.loadedAt = Date.now();
    return queueState.entries.length > 0;
  } catch {
    return false;
  }
}

function findPosition(list, nowMs) {
  const q = queueState.entries;
  if (q.length) {
    const t = nowMs + queueState.clockOffset;
    let i = q.findIndex((e) => t >= e.startsAt && t < e.endsAt);
    if (i >= 0) {
      if (queueState.mappedVersion !== queueState.version || queueState.mappedList !== list) {
        const byId = new Map((list || []).map((tr) => [String(tr.id), tr]));
        queueState.mapped = q.map((e) => ({
          track: byId.get(String(e.id)) || { ...e, id: e.id },
          dur: (e.endsAt - e.startsAt) / 1000,
        }));
        queueState.mappedVersion = queueState.version;
        queueState.mappedList = list;
      }
      return { schedule: queueState.mapped, index: i, offset: (t - q[i].startsAt) / 1000 };
    }
  }
  return legacyFindPosition(list, nowMs);
}

export function RadioProvider({ children, playlist = [] }) {
  const audioRef = useRef(null);
  const playlistRef = useRef([]);
  const currentRef = useRef(null);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [scheduledTrack, setScheduledTrack] = useState(null);
  // Modo "a la carta": una canción elegida por el usuario sustituye a la
  // emisión en vivo hasta que termina o hasta que el usuario vuelve a la radio.
  const [onDemandTrack, setOnDemandTrack] = useState(null);
  const onDemandRef = useRef(null);
  const epochRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [volume, setVol] = useState(0.75);
  const [error, setError] = useState(false);
  const inFlightRef = useRef(false);
  // Distingue la pausa que ordena el usuario (botón) de la que provoca el
  // sistema al ceder el audio a otra app con la pestaña oculta.
  const pausedByUserRef = useRef(false);
  // Solo UNA pestaña del navegador suena a la vez: cada reproducción anuncia
  // su arranque y las demás se silencian (evita dos radios superpuestas).
  const channelRef = useRef(null);
  const tabIdRef = useRef(Math.random().toString(36).slice(2));
  const lastStartRef = useRef(0);
  // RELEVO SIN HUECO: hay dos reproductores. Mientras suena uno, el otro (spare) ya tiene
  // cargada la pieza siguiente (canción o cuña); al acabar la actual arranca al instante y
  // los dos intercambian el papel. Antes se cambiaba el archivo del único reproductor y la
  // descarga de la siguiente dejaba un corte de silencio entre canciones y con las cuñas.
  const spareRef = useRef(null);
  const spareTrackRef = useRef(null);
  const spareUnlockedRef = useRef(false);
  const volumeRef = useRef(0.75);

  const clearSpare = useCallback(() => {
    spareTrackRef.current = null;
    const s = spareRef.current;
    if (!s) return;
    try { s.pause(); s.removeAttribute('src'); s.load(); } catch { /* ya libre */ }
  }, []);

  // Carga en el segundo reproductor la pieza que sigue a la del índice idx.
  const primeNext = useCallback((schedule, idx) => {
    const spare = spareRef.current;
    if (!spare || !schedule.length) return;
    try {
      const cur = schedule[idx];
      const nx = schedule[(idx + 1) % schedule.length];
      const nxUrl = nx && nx.track && nx.track.audio_url;
      if (!nxUrl || (cur && String(nx.track.id) === String(cur.track.id))) { clearSpare(); return; }
      if (spareTrackRef.current && String(spareTrackRef.current.id) === String(nx.track.id) && spare.getAttribute('src') === nxUrl) return;
      spare.preload = 'auto';
      spare.src = nxUrl;
      spare.load();
      spareTrackRef.current = nx.track;
    } catch { /* la precarga es opcional */ }
  }, [clearSpare]);

  // Con el gesto del oyente, el segundo reproductor suena un instante en silencio: los
  // navegadores móviles solo dejan arrancar solo a un reproductor que ya ha sonado así.
  const unlockSpare = useCallback(() => {
    const s = spareRef.current;
    if (!s || spareUnlockedRef.current) return Promise.resolve();
    spareUnlockedRef.current = true;
    try {
      s.muted = true;
      s.src = getSilentUrl();
      return s.play()
        .then(() => { s.pause(); })
        .catch(() => { spareUnlockedRef.current = false; })
        .then(() => { s.muted = false; });
    } catch {
      spareUnlockedRef.current = false;
      return Promise.resolve();
    }
  }, []);

  const announcePlay = useCallback(() => {
    lastStartRef.current = Date.now();
    const ch = channelRef.current;
    if (ch) ch.postMessage({ id: tabIdRef.current, ts: lastStartRef.current });
  }, []);

  // Carga una canción y se coloca en el punto indicado cuando hay metadatos.
  // Si la fuente no responde (enlace roto o no directo), un temporizador
  // resuelve a los 8 s: el motor nunca se queda bloqueado esperando.
  const startAt = useCallback((track, offset) => {
    return new Promise((resolve) => {
      const audio = audioRef.current;
      if (!audio) { resolve(); return; }
      // Entrada desde el principio (relevo natural entre canciones): se asigna la
      // fuente y se arranca de inmediato, sin esperar a los metadatos. Con el móvil
      // bloqueado o la app en segundo plano, cada segundo sin audio es una
      // oportunidad para que el sistema suspenda la página y la radio se corte.
      if (offset <= 2) {
        audio.src = track.audio_url;
        resolve();
        return;
      }
      let settled = false;
      // Si mientras carga se elige otra canción (a la carta) o se cambia de modo,
      // este arranque ya no es válido: no debe tocar la posición del audio nuevo.
      const ep = epochRef.current;
      const settle = (applyOffset) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        audio.removeEventListener('loadedmetadata', onMeta);
        if (applyOffset && epochRef.current === ep) {
          try {
            const max = audio.duration && audio.duration > 0 ? audio.duration - 1 : offset;
            audio.currentTime = Math.max(0, Math.min(offset, max));
          } catch {
            /* sin metadatos de duración: empieza donde pueda */
          }
        }
        resolve();
      };
      const onMeta = () => settle(true);
      const timer = setTimeout(() => settle(false), 8000);
      audio.addEventListener('loadedmetadata', onMeta);
      audio.src = track.audio_url;
      audio.load();
    });
  }, []);

  // Entra en la emisión en la canción y desfase indicados. Si la fuente de una
  // canción no funciona, prueba la siguiente del barajado (y así sucesivamente).
  const enter = useCallback(async (schedule, index, offset) => {
    const audio = audioRef.current;
    if (!audio || !schedule.length) {
      setIsLoading(false);
      setError(true);
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    pausedByUserRef.current = false;
    const myEpoch = epochRef.current;
    setIsLoading(true);
    setError(false);
    for (let step = 0; step < schedule.length; step++) {
      if (epochRef.current !== myEpoch) { inFlightRef.current = false; return; }
      const item = schedule[(index + step) % schedule.length];
      await startAt(item.track, step === 0 ? offset : 0);
      // Otra reproducción (canción a la carta, volver a la radio) tomó el audio
      // mientras cargaba esta: se abandona sin tocar nada para no pisarla.
      if (epochRef.current !== myEpoch) { inFlightRef.current = false; return; }
      try {
        await audio.play();
        if (epochRef.current !== myEpoch) { inFlightRef.current = false; return; }
        currentRef.current = item.track;
        setCurrentTrack(item.track);
        announcePlay();
        setIsLoading(false);
        inFlightRef.current = false;
        const playedIdx = (index + step) % schedule.length;
        unlockSpare().then(() => {
          if (epochRef.current === myEpoch) primeNext(schedule, playedIdx);
        });
        return;
      } catch (e) {
        // El navegador pide interacción previa (autoplay bloqueado): ni error ni salto.
        if (e && e.name === 'NotAllowedError') {
          setIsLoading(false);
          inFlightRef.current = false;
          return;
        }
        // Esta fuente no funciona: prueba la siguiente canción del barajado.
      }
    }
    setIsLoading(false);
    inFlightRef.current = false;
    // Si ya está sonando algo (otra carga lo arrancó mientras se probaban fuentes),
    // no se marca error: un aviso de fallo con la radio sonando es falso.
    if (audio.paused) setError(true);
  }, [startAt, announcePlay, unlockSpare, primeNext]);

  // Entra en la emisión exactamente donde toca según la hora (y vuelta actual).
  const playScheduled = useCallback(async () => {
    if (!playlistRef.current.length) {
      setIsLoading(false);
      setError(true);
      return;
    }
    // Cola del servidor al día (máx. 4 s de espera; si falla, reloj local).
    if (Date.now() - queueState.loadedAt > 30000) {
      await Promise.race([loadQueue(), new Promise((r) => setTimeout(r, 4000))]);
    }
    const { schedule, index, offset } = findPosition(playlistRef.current, Date.now());
    enter(schedule, index, offset);
  }, [enter]);

  // Refresco de la cola cada minuto (siempre hay ~2 h por delante en el servidor).
  useEffect(() => {
    loadQueue();
    const timer = setInterval(loadQueue, 60000);
    return () => clearInterval(timer);
  }, []);

  // La canción a la carta terminó (o su fuente falló): reconecta con la
  // emisión en vivo exactamente donde esté la rotación en ese momento.
  const onDemandFinished = useCallback(() => {
    onDemandRef.current = null;
    setOnDemandTrack(null);
    playScheduled();
  }, [playScheduled]);

  // Reproduce una canción "a la carta": corta la emisión en vivo y suena solo
  // esta canción. Solo un audio a la vez: la radio queda en pausa.
  const playOnDemand = useCallback(async (track) => {
    const audio = audioRef.current;
    if (!audio || !track || !track.audio_url) return;
    epochRef.current += 1;
    inFlightRef.current = false;
    setError(false);
    setIsLoading(true);
    pausedByUserRef.current = false;
    clearSpare();
    onDemandRef.current = track;
    setOnDemandTrack(track);
    try {
      audio.src = track.audio_url;
      await audio.play();
      announcePlay();
    } catch (e) {
      // Autoplay bloqueado: queda preparada para reanudar con el botón.
      // Si la fuente no carga (no es autoplay), se descarta y vuelve a la radio.
      if (!e || e.name !== 'NotAllowedError') onDemandFinished();
    } finally {
      setIsLoading(false);
    }
  }, [onDemandFinished]);

  // Vuelve a la radio en vivo: corta la canción a la carta y conecta donde
  // toque la rotación aleatoria en este momento.
  const resumeLive = useCallback(() => {
    if (!onDemandRef.current) return;
    epochRef.current += 1;
    inFlightRef.current = false;
    onDemandRef.current = null;
    setOnDemandTrack(null);
    pausedByUserRef.current = false;
    setIsLoading(true);
    setError(false);
    playScheduled();
  }, [playScheduled]);

  // Relevo: arranca ya la pieza precargada en el segundo reproductor y los intercambia.
  // Si no puede arrancar, se deshace y se entra por la vía normal (cargando el archivo).
  const swapToSpare = useCallback((schedule, idx) => {
    const spare = spareRef.current;
    const old = audioRef.current;
    const item = schedule[idx];
    if (!spare || !old || !item || inFlightRef.current) return false;
    inFlightRef.current = true;
    const myEpoch = epochRef.current;
    audioRef.current = spare;
    spareRef.current = old;
    spareTrackRef.current = null;
    let p;
    try {
      spare.volume = volumeRef.current;
      try { spare.currentTime = 0; } catch { /* sin metadatos aún */ }
      p = spare.play();
    } catch (e) {
      p = Promise.reject(e);
    }
    Promise.resolve(p).then(() => {
      if (epochRef.current !== myEpoch) { inFlightRef.current = false; return; }
      currentRef.current = item.track;
      setCurrentTrack(item.track);
      announcePlay();
      setIsLoading(false);
      inFlightRef.current = false;
      try { old.pause(); old.removeAttribute('src'); old.load(); } catch { /* ya libre */ }
      primeNext(schedule, idx);
    }).catch(() => {
      // Otra reproducción (a la carta) tomó el audio mientras tanto: no se toca nada.
      if (epochRef.current !== myEpoch) { inFlightRef.current = false; return; }
      audioRef.current = old;
      spareRef.current = spare;
      try { spare.pause(); spare.removeAttribute('src'); spare.load(); } catch { /* ya libre */ }
      inFlightRef.current = false;
      setIsPlaying(false);
      enter(schedule, idx, 0);
    });
    return true;
  }, [enter, primeNext, announcePlay]);

  // Al terminar una canción (o si su fuente falla): si el reloj aún apunta a la
  // pista que acaba de sonar, pasa a la siguiente del barajado; si ya empezó la
  // siguiente, conecta donde está la emisión.
  // Devuelve true si el relevo se hizo con la pieza ya precargada.
  const advance = useCallback(() => {
    if (!playlistRef.current.length || inFlightRef.current) return false;
    const { schedule, index, offset } = findPosition(playlistRef.current, Date.now());
    // Si el reloj ya avanzó (p. ej. la escucha se colgó con el móvil
    // bloqueado), conectamos en el punto exacto de la emisión, no al inicio
    // de la canción: así no salta al centro de otro tema.
    let start = index;
    let startOffset = offset;
    const curId = currentRef.current?.id;
    if (schedule[start] && schedule[start].track.id === curId) {
      start = (start + 1) % schedule.length;
      startOffset = 0;
    } else if (curId && offset > 0 && offset <= 20) {
      // La canción terminó de forma natural y el reloj ya entró unos segundos en la
      // siguiente (la carga de cada tema retrasa al oyente). Si esa siguiente es la
      // que viene justo después de la que sonaba, se empieza desde el principio:
      // así no se come la intro. El control de sincronía de 20 s tolera este desfase.
      const before = findPosition(playlistRef.current, Date.now() - (offset + 0.5) * 1000);
      if (before.schedule[before.index] && before.schedule[before.index].track.id === curId) {
        startOffset = 0;
      }
    }
    const target = schedule[start];
    if (startOffset === 0 && target && spareRef.current && spareTrackRef.current &&
        String(spareTrackRef.current.id) === String(target.track.id)) {
      return swapToSpare(schedule, start);
    }
    enter(schedule, start, startOffset);
    return false;
  }, [enter, swapToSpare]);

  useEffect(() => {
    // Dos reproductores que se turnan (ver RELEVO SIN HUECO): los avisos solo cuentan si
    // vienen del que suena ahora.
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = 0.75;
    const spare = new Audio();
    spare.preload = 'auto';
    spare.volume = 0.75;
    audioRef.current = audio;
    spareRef.current = spare;
    spareTrackRef.current = null;
    spareUnlockedRef.current = false;

    const onPlaying = () => { setIsPlaying(true); setIsLoading(false); setError(false); };
    const onPause = () => { setIsPlaying(false); setIsLoading(false); };
    const onWaiting = () => setIsLoading(true);
    const onCanPlay = () => setIsLoading(false);
    const onEnded = () => {
      if (onDemandRef.current) { setIsPlaying(false); onDemandFinished(); return; }
      // Con el relevo precargado no hay parada: no se marca pausa entre canciones.
      if (!advance()) setIsPlaying(false);
    };
    const onError = () => {
      if (onDemandRef.current) onDemandFinished(); else advance();
    };
    const onStalled = () => {
      // Sin audio.load(): resetearía la posición al inicio y la canción
      // se reiniciaría de cero (un salto audible). Solo reanudamos.
      const a = audioRef.current;
      if (a && !a.paused) a.play().catch(() => {});
    };
    // Al volver a la pestaña: si el sistema pausó la radio mientras estaba
    // oculta (p. ej. para dar el audio a otra app), reanuda donde toque la
    // emisión. No aplica si la pausa la puso el usuario.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const a = audioRef.current;
      if (!a || !currentRef.current || !playlistRef.current.length) return;
      // La canción a la carta y la pausa del usuario se quedan como están.
      if (onDemandRef.current || pausedByUserRef.current || inFlightRef.current) return;
      const { schedule, index, offset } = findPosition(playlistRef.current, Date.now());
      const item = schedule[index];
      const stale = item.track.id !== currentRef.current.id || Math.abs(a.currentTime - offset) > 30;
      if (!a.paused) {
        // Sigue sonando tras el bloqueo: solo recoloca si quedó descolgada
        // de la emisión (quedarse con la canción anterior provoca saltos).
        if (stale) {
          if (item.track.id === currentRef.current.id) {
            try { a.currentTime = offset; } catch { /* aún sin metadatos */ }
          } else {
            enter(schedule, index, offset);
          }
        }
        return;
      }
      // Quedó en pausa o colgada en CONECTANDO: reconecta exactamente donde
      // está la emisión en vivo en este momento.
      playScheduled();
    };
    document.addEventListener('visibilitychange', onVisible);

    // Minutos escuchados de verdad: solo suma mientras el audio avanza y se oye. Va con
    // los avisos del propio reproductor, así también cuenta con la pantalla bloqueada.
    let lastTick = 0;
    let heard = 0; // segundos pendientes de apuntar
    const onTime = () => {
      const now = Date.now();
      const delta = (now - lastTick) / 1000;
      lastTick = now;
      const a = audioRef.current;
      if (!a || a.paused || a.muted || a.volume === 0 || delta <= 0 || delta > 5) return;
      heard += delta;
      if (heard < 60) return;
      heard -= 60;
      const t = onDemandRef.current || currentRef.current || {};
      base44.functions.invoke('listenPing', {
        sid: LISTEN_SID,
        mode: onDemandRef.current ? 'cancion' : 'directo',
        zone: ZONE,
        track_id: t.id || '',
        title: t.title || '',
        artist: t.artist || '',
      }).catch(() => { /* el contador nunca debe afectar a la radio */ });
    };
    const handlers = {
      timeupdate: onTime,
      playing: onPlaying,
      pause: onPause,
      waiting: onWaiting,
      canplay: onCanPlay,
      stalled: onStalled,
      ended: onEnded,
      error: onError,
    };
    const wrapped = {};
    Object.keys(handlers).forEach((k) => {
      wrapped[k] = (e) => { if (e.target === audioRef.current) handlers[k](e); };
    });
    [audio, spare].forEach((el) => {
      Object.keys(wrapped).forEach((k) => el.addEventListener(k, wrapped[k]));
    });

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      [audio, spare].forEach((el) => {
        el.pause();
        Object.keys(wrapped).forEach((k) => el.removeEventListener(k, wrapped[k]));
      });
    };
  }, [advance, onDemandFinished, playScheduled]);

  // La emisión se reconstruye cuando cambia la lista de canciones.
  useEffect(() => {
    // Las cuñas ya no forman parte de la emisión: se excluyen del catálogo.
    playlistRef.current = (playlist || []).filter((t) => t && t.audio_url && t.genre !== 'Cuña');
  }, [playlist]);

  // Arbitraje entre pestañas: gana la reproducción más reciente (desempate
  // estable por id); la pestaña perdedora se calla, y al volver a ella
  // retoma la emisión en el punto exacto.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('sonoria-radio');
    channelRef.current = ch;
    ch.onmessage = (e) => {
      const msg = e.data || {};
      if (msg.id === tabIdRef.current) return;
      const otherWins = (msg.ts || 0) > lastStartRef.current ||
        ((msg.ts || 0) === lastStartRef.current && String(msg.id) > tabIdRef.current);
      if (otherWins) {
        const a = audioRef.current;
        if (a && !a.paused) a.pause();
      } else {
        const a = audioRef.current;
        if (a && !a.paused) ch.postMessage({ id: tabIdRef.current, ts: lastStartRef.current });
      }
    };
    return () => {
      ch.close();
      if (channelRef.current === ch) channelRef.current = null;
    };
  }, []);

  // "Sonando ahora" según el reloj: qué canción del barajado de la vuelta
  // actual toca en este momento, aunque nadie esté escuchando. Cada 15 s.
  useEffect(() => {
    const update = () => {
      if (!playlistRef.current.length) return;
      const { schedule, index } = findPosition(playlistRef.current, Date.now());
      setScheduledTrack(schedule[index].track);
    };
    update();
    const timer = setInterval(update, 15000);
    return () => clearInterval(timer);
  }, [playlist]);

  // Arranque automático: se intenta cuando ya hay canciones cargadas y, si el
  // navegador lo bloquea, se conecta con la primera interacción del visitante.
  useEffect(() => {
    if (!playlist || !playlist.some((t) => t && t.audio_url)) return;
    const start = () => {
      if (!currentRef.current && !onDemandRef.current) playScheduled();
    };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    if (!currentRef.current) playScheduled();
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
  }, [playlist, playScheduled]);

  // Sincronización con la emisión: cada 20 s se comprueba qué toca y, si alguien
  // lleva la escucha descolgada (pausas, fuente lenta), se recoloca en el punto exacto.
  useEffect(() => {
    const timer = setInterval(() => {
      const audio = audioRef.current;
      if (!audio || audio.paused || !currentRef.current) return;
      if (onDemandRef.current) return;
      if (!playlistRef.current.length) return;
      const now = Date.now();
      const { schedule, index, offset } = findPosition(playlistRef.current, now);
      const item = schedule[index];
      const curId = currentRef.current.id;
      // Cada canción dura en el reloj unos decimales más de lo que suena de verdad
      // (la duración se guarda redondeada hacia arriba), así que el oyente va
      // siempre unos segundos por delante del reloj. Antes, en cuanto el reloj
      // seguía en la canción anterior, se le devolvía al final de esa canción
      // (se enganchaban el final de una y el principio de la siguiente). Ahora
      // se busca si lo que suena corresponde a la emisión con un desfase
      // razonable (hasta 90 s por delante o 45 s por detrás) y solo se corta
      // si de verdad está descolgado.
      const cur = audio.currentTime;
      for (let dt = -45; dt <= 90; dt += 3) {
        const p = findPosition(playlistRef.current, now + dt * 1000);
        if (p.schedule[p.index].track.id === curId && Math.abs(p.offset - cur) <= 4) return;
      }
      if (item.track.id !== curId) {
        enter(schedule, index, offset);
        return;
      }
      if (Math.abs(cur - offset) > 45) {
        try { audio.currentTime = offset; } catch { /* aún sin metadatos */ }
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [enter]);

  // Si la conexión falla y no suena nada, reintenta sola cada 10 s en vez de
  // pedir al oyente que recargue la página. Se para en cuanto suena o hay pausa.
  useEffect(() => {
    if (!error || isPlaying) return undefined;
    const timer = setInterval(() => {
      if (pausedByUserRef.current || onDemandRef.current || inFlightRef.current) return;
      playScheduled();
    }, 10000);
    return () => clearInterval(timer);
  }, [error, isPlaying, playScheduled]);

  // Con la radio sonando nunca debe verse un error de conexión.
  useEffect(() => {
    if (isPlaying && error) setError(false);
  }, [isPlaying, error]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      pausedByUserRef.current = true;
      return;
    }
    // Reanudar: si hay una canción a la carta, continúa donde estaba; si no,
    // entra en la emisión donde toca en este momento.
    pausedByUserRef.current = false;
    setIsLoading(true);
    setError(false);
    if (onDemandRef.current) {
      audio.play().then(announcePlay).catch(() => {
        // La canción a la carta no se puede reproducir (fuente rota): se
        // descarta y el motor reconecta con la emisión en vivo.
        onDemandFinished();
      });
      return;
    }
    playScheduled();
  }, [playScheduled, announcePlay]);

  const setVolume = useCallback((v) => {
    volumeRef.current = v;
    if (audioRef.current) audioRef.current.volume = v;
    if (spareRef.current) spareRef.current.volume = v;
    setVol(v);
  }, []);

  // Controles multimedia del sistema (Android/iOS): notificación y pantalla de
  // bloqueo con título, artista, carátula y botones de reproducir/pausar.
  useEffect(() => {
    if (typeof navigator.mediaSession === 'undefined' || typeof MediaMetadata === 'undefined') return;
    const track = onDemandTrack || currentTrack || scheduledTrack;
    if (track) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title || 'Radio en vivo',
        artist: track.artist || 'SONORIA FM',
        album: 'SONORIA FM',
        artwork: track.cover_url ? [{ src: track.cover_url, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    }
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', () => toggle());
    navigator.mediaSession.setActionHandler('pause', () => toggle());
  }, [currentTrack, scheduledTrack, onDemandTrack, isPlaying, toggle]);

  // Solo al salir de la web se libera la sesión multimedia: entre canciones debe
  // seguir activa para que el sistema no dé por terminada la radio en segundo plano.
  useEffect(() => () => {
    if (typeof navigator.mediaSession !== 'undefined') navigator.mediaSession.playbackState = 'none';
  }, []);

  return (
    <RadioContext.Provider value={{ isPlaying, isLoading, error, toggle, volume, setVolume, currentTrack, scheduledTrack, onDemandTrack, playOnDemand, resumeLive }}>
      {children}
    </RadioContext.Provider>
  );
}

export function useRadio() {
  const ctx = useContext(RadioContext);
  if (!ctx) throw new Error('useRadio must be used within RadioProvider');
  return ctx;
}