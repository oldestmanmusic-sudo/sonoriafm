import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
// TEMPORAL: sonda. Deja una marca en GenreOption con lo que ve; se borra al terminar.
export default async function(req) {
  const base44 = createClientFromRequest(req);
  let me = null;
  try { me = await base44.auth.me(); } catch (e) { me = null; }
  const tag = me ? 'ZZPROBE-IDENTIFICADO-role-' + (me.role ?? 'none') : 'ZZPROBE-ANONIMO';
  await base44.asServiceRole.entities.GenreOption.create({ name: tag });
  return Response.json({ tag });
}
