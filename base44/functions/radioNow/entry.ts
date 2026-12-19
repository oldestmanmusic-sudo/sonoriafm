import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { processZone } from '../../shared/radioQueueCore.ts';

// PÚBLICA. Devuelve qué suena ahora en SONORIA FM y las siguientes canciones, con su hora de
// inicio y fin exactas (ms desde 1970). Lee la cola de emisión (entidad RadioQueue) que mantiene
// la función radioQueue: cada canción empieza justo cuando acaba la anterior, así que no hay
// cortes ni solapes, y el cambio de franja de la parrilla ocurre al terminar la canción en curso.
//
// Uso: POST/GET .../functions/radioNow   (opcional: { "count": 12, "at": 1700000000000, "backMs": 0 })
//   count  -> cuántas canciones devolver (1-60, por defecto 12)
//   at     -> instante a partir del cual se devuelve (por defecto, ahora; como mucho, 30 min adelante)
//   zone   -> zona de emisión: eu (por defecto), sa, co o mx (parrilla en la hora local de cada una)
//   backMs -> empezar esos ms ANTES de "at" (la web pide algo de historial para no perder la actual)
// Respuesta: { serverTime, tracks: [{ id, kind, title, artist, genre, language, audio_url,
//   cover_url, duration, startsAt, endsAt }] }. tracks[0] es la que cubre "at" (o "at - backMs").
// Hay que reproducirla desde (serverTime - startsAt) ms.

const MIN_AHEAD_MS = 8 * 60 * 1000;
// Rellenos en curso por zona: si varios oyentes entran a la vez, no se repite el trabajo.
const inflight = {};
// Nadie puede pedir la parrilla con una fecha muy lejana: así una llamada externa no obliga a
// regenerar la cola una y otra vez.
const MAX_AHEAD_MS = 30 * 60 * 1000;
const toList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));

const ZONE_KEYS = ['eu', 'sa', 'co', 'mx'];

async function loadQueue(db, zone) {
  const rows = toList(await db.RadioQueue.filter({}, { sort: '-seq', limit: 900 })).filter((e) => (e.zone || 'eu') === zone);
  const seen = new Set();
  return rows
    .sort((a, b) => a.seq - b.seq || String(a.created_date).localeCompare(String(b.created_date)))
    .filter((e) => (seen.has(e.seq) ? false : (seen.add(e.seq), true)));
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    let params = {};
    if (req.method === 'GET') {
      params = Object.fromEntries(new URL(req.url).searchParams.entries());
    } else {
      params = await req.json().catch(() => ({}));
    }
    const count = Math.max(1, Math.min(60, parseInt(params.count, 10) || 12));
    const at = Number(params.at);
    const backMs = Math.max(0, Number(params.backMs) || 0);
    const t = Math.min(Number.isFinite(at) && at > 0 ? at : Date.now(), Date.now() + MAX_AHEAD_MS) - backMs;
    const db = base44.asServiceRole.entities;
    const zone = ZONE_KEYS.includes(params.zone) ? params.zone : 'eu';

    let queue = await loadQueue(db, zone);
    let last = queue[queue.length - 1];
    // Si la cola se queda corta (la tarea programada no ha corrido), se rellena aquí mismo con el
    // mismo motor que radioQueue. Sin llamar a otra función: no depende de automatizaciones ni
    // consume créditos, así que la radio sigue sonando aunque el saldo esté a cero.
    if (!last || last.ends_at < Date.now() + MIN_AHEAD_MS) {
      try {
        if (!inflight[zone]) inflight[zone] = processZone(db, zone).finally(() => { inflight[zone] = null; });
        await inflight[zone];
        queue = await loadQueue(db, zone);
      } catch (e) {
        // Se responde con lo que haya, pero dejamos rastro del fallo en los registros.
        console.error('No se pudo rellenar la cola:', e?.message || e);
      }
    }

    const from = queue.findIndex((e) => e.ends_at > t);
    const slice = from < 0 ? [] : queue.slice(from, from + count);
    return Response.json(
      {
        serverTime: Date.now(),
        tracks: slice.map((e) => ({
          id: e.track_id,
          kind: e.kind || 'song',
          title: e.title,
          artist: e.artist,
          genre: e.genre || '',
          language: e.language || '',
          audio_url: e.audio_url,
          cover_url: e.cover_url || '',
          duration: e.duration || '',
          startsAt: e.starts_at,
          endsAt: e.ends_at,
        })),
      },
      { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}