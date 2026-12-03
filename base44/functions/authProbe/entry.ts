import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
// TEMPORAL: sonda para saber cómo llega la identidad del que llama. Se borra al terminar.
export default async function(req) {
  const base44 = createClientFromRequest(req);
  let me = null; let err = null;
  try { me = await base44.auth.me(); } catch (e) { err = String(e?.message || e).slice(0, 120); }
  return Response.json({
    me: me ? { role: me.role ?? null, hasEmail: !!me.email, keys: Object.keys(me).slice(0, 12) } : null,
    err,
    headerNames: [...req.headers.keys()].filter((h) => !/cookie|authorization/i.test(h)),
    hasAuthHeader: req.headers.has('authorization'),
    hasServiceHeader: req.headers.has('base44-service-authorization'),
  });
}
