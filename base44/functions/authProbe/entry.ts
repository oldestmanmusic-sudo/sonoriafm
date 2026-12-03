export default async function(req) {
  return Response.json({ error: 'No autorizado (prueba)' }, { status: 401 });
}
