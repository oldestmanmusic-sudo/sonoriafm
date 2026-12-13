import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Limpieza de votos antiguos. SOLO ADMINISTRADORES (la tarea programada corre como administrador).
// El cierre semanal borra los votos uno a uno y puede cortarse por tiempo: aquí se borra de una vez
// lo que quede de semanas anteriores. Los votos de la semana en curso (desde el lunes) no se tocan.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const me = await base44.auth.me().catch(() => null);
    if (!me || me.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const monday = d.toISOString().slice(0, 10);

    const r = await base44.asServiceRole.entities.TrackLike.deleteMany({ day: { $lt: monday } });
    return Response.json({ before: monday, removed: r?.deleted ?? null });
  } catch (error) {
    console.error('cleanupVotes:', error?.message);
    return Response.json({ error: error?.message || 'Error' }, { status: 500 });
  }
}
