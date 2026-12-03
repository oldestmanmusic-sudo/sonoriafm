import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
// TEMPORAL: sonda de identidad del que llama. Se borra al terminar.
export default async function(req) {
  const base44 = createClientFromRequest(req);
  let me = null; let err = null;
  try { me = await base44.auth.me(); } catch (e) { err = String(e?.message || e).slice(0, 120); }
  const out = {
    me: me ? { role: me.role ?? null, hasEmail: !!me.email } : null,
    err,
    headerNames: [...req.headers.keys()].filter((h) => !/cookie|authorization|cf-|x-datadog|render|rndr/i.test(h)),
    hasAuthHeader: req.headers.has('authorization'),
    hasServiceHeader: req.headers.has('base44-service-authorization'),
    ua: req.headers.get('user-agent'),
    caller: req.headers.get('x-base44-caller-user-agent'),
    fn: req.headers.get('base44-function-name'),
  };
  console.log('PROBE ' + JSON.stringify(out));
  return Response.json(out);
}
