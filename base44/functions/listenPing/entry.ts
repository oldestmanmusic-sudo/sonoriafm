import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// PÚBLICA. Apunta un minuto de escucha real de la radio. La web la llama cada vez que ha sonado
// un minuto completo. Es anónima: no guarda usuario ni IP; "sid" es un código aleatorio que solo
// vive en memoria mientras la página está abierta.
//
// Uso: POST .../functions/listenPing  { sid, mode, zone, track_id, title, artist }

const ZONES = ['eu', 'sa', 'co', 'mx'];
const text = (v, max) => String(v ?? '').slice(0, max);
const madridDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Topes anti-abuso en memoria (no se guarda nada ni la IP): la web manda un ping por minuto escuchado.
const MIN_GAP_MS = 45_000; // mismo sid: como mucho un ping cada 45 s
const MAX_PER_HOUR = 600; // misma conexión: tope por hora (varios oyentes tras la misma IP)
const lastBySid = new Map<string, number>();
const hitsByNet = new Map<string, { start: number; n: number }>();
function tooMany(req: Request, sid: string): boolean {
  const now = Date.now();
  if (lastBySid.size > 20000) lastBySid.clear();
  if (hitsByNet.size > 20000) hitsByNet.clear();
  const last = lastBySid.get(sid);
  if (last && now - last < MIN_GAP_MS) return true;
  lastBySid.set(sid, now);
  const h = ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'].find((n) => req.headers.get(n));
  const ip = h ? String(req.headers.get(h)).split(',')[0].trim() : '';
  if (!ip) return false;
  const rec = hitsByNet.get(ip);
  if (!rec || now - rec.start > 3_600_000) { hitsByNet.set(ip, { start: now, n: 1 }); return false; }
  rec.n++;
  return rec.n > MAX_PER_HOUR;
}

export default async function(req) {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'Método no permitido' }, { status: 405 });
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const sid = text(body.sid, 40);
    if (!/^[a-z0-9]{8,40}$/.test(sid)) return Response.json({ error: 'sid no válido' }, { status: 400 });
    if (tooMany(req, sid)) return Response.json({ ok: true, skipped: true }); // se ignora sin avisar

    // Las escuchas de los administradores se marcan para no inflar las cifras.
    let own = false;
    try {
      const user = await base44.auth.me();
      own = user?.role === 'admin';
    } catch (_) { /* oyente sin sesión */ }

    await base44.asServiceRole.entities.ListenStat.create({
      sid,
      date: madridDay.format(new Date()),
      mode: body.mode === 'cancion' ? 'cancion' : 'directo',
      zone: ZONES.includes(body.zone) ? body.zone : 'eu',
      track_id: text(body.track_id, 40),
      title: text(body.title, 160),
      artist: text(body.artist, 120),
      own,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
