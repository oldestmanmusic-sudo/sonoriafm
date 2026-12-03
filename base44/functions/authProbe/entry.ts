import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
// TEMPORAL: sonda. Responde 200 si quien llama es un usuario identificado y 401 si es anónimo.
export default async function(req) {
  const base44 = createClientFromRequest(req);
  let me = null;
  try { me = await base44.auth.me(); } catch (e) { me = null; }
  if (me) return Response.json({ ok: true, role: me.role ?? null, msg: 'IDENTIFICADO role=' + (me.role ?? 'none') }, { status: 200 });
  return Response.json({ ok: false, msg: 'ANONIMO sin usuario', hasSvc: req.headers.has('base44-service-authorization') }, { status: 401 });
}
