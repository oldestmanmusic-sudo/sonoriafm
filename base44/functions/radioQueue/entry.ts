import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { processZone, ZONES } from '../../shared/radioQueueCore.ts';

// COLA DE EMISIÓN de SONORIA FM (mantenimiento). El motor vive en base44/shared/radioQueueCore.ts,
// que también usa radioNow para rellenar la cola cuando un oyente entra.
//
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
  const db = createClientFromRequest(req).asServiceRole.entities;
  const out = {};
  for (const z of only) {
    out[z] = await processZone(db, z);
  }
  return Response.json({ ok: true, zones: out });
}