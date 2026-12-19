import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Wrench } from 'lucide-react';
import TaskCard from '@/components/admin/TaskCard';

// Tareas que hacía el servidor solo (automatizaciones). Mientras el saldo de créditos esté a cero
// no se ejecutan, así que aquí se pueden lanzar a mano con un botón.
const GROUPS = [
  {
    title: 'Radio y votos',
    tasks: [
      {
        fn: 'radioQueue',
        label: 'Rellenar la parrilla',
        desc: 'Prepara las próximas canciones de las cuatro zonas. Antes: cada 15 minutos.',
      },
      {
        fn: 'voteWatch',
        label: 'Revisar los votos',
        desc: 'Busca votos raros y te avisa por email si ve algo serio. Antes: cada noche a las 21:00.',
      },
      {
        fn: 'cleanupVotes',
        label: 'Limpiar votos antiguos',
        desc: 'Borra los votos de semanas anteriores. No cambia los contadores de las canciones.',
        confirm: 'Se borrarán los votos anteriores al lunes de esta semana. ¿Seguir?',
      },
    ],
  },
  {
    title: 'TOP de la semana',
    tasks: [
      {
        fn: 'closeWeeklyTop',
        label: 'Cerrar el TOP',
        desc: 'Guarda el TOP 3 con los votos de ahora mismo. Antes: los lunes a las 00:00. Si ya está cerrado, no hace nada.',
        confirm: 'Se cerrará el TOP de esta semana con los votos actuales. ¿Seguir?',
      },
    ],
  },
  {
    title: 'Correos',
    tasks: [
      {
        fn: 'remindPendingSubmissions',
        label: 'Recordatorios de envíos a medias',
        desc: 'Escribe a quien dejó una canción sin terminar el registro. Antes: cada día a las 10:07.',
      },
      {
        fn: 'reviewMarketingInbox',
        label: 'Revisar el buzón',
        desc: 'Lee las respuestas de los correos de promoción y actualiza su estado. Antes: cada día a las 8:30.',
      },
      {
        fn: 'weeklyGrowthReport',
        label: 'Informe semanal',
        desc: 'Te manda por email el resumen de crecimiento de la semana. Antes: los lunes a las 9:00.',
      },
    ],
  },
];

// Resumen corto y en castellano de lo que ha respondido cada tarea.
function describe(fn, d) {
  if (!d) return 'Hecho.';
  if (d.error) return d.error;
  if (fn === 'radioQueue') {
    const parts = Object.entries(d.zones || {}).map(
      ([z, r]) => `${z.toUpperCase()}: ${r?.ok ? `${r.aheadMinutes} min preparados` : r?.reason || r?.error || 'sin datos'}`
    );
    return parts.length ? `Parrilla revisada (${parts.join(' · ')}).` : 'Parrilla revisada.';
  }
  if (d.skipped) return `No hacía falta: ${d.reason || 'ya estaba hecho'}.`;
  if (fn === 'cleanupVotes') return `Votos borrados: ${d.removed ?? 0} (anteriores al ${d.before}).`;
  if (fn === 'remindPendingSubmissions') {
    if (!d.candidates) return 'No había a quién recordárselo.';
    return `Recordatorios enviados: ${d.sent}${d.errors ? `, ${d.errors} con error` : ''}.`;
  }
  if (fn === 'reviewMarketingInbox') {
    return `Revisado: ${d.scanned_replies || 0} respuestas y ${d.scanned_bounces || 0} rebotes, ${d.changed || 0} cambios.`;
  }
  if (d.week_date) return `TOP cerrado con los votos de la semana del ${d.week_date}.`;
  if (d.sent === true) return `Enviado${d.alerts !== undefined ? ` (${d.alerts} avisos)` : ''}.`;
  if (d.sent === false) return `No se envió nada: ${d.reason || 'no hacía falta'}.`;
  return 'Hecho.';
}

export default function AdminTareas() {
  const [busy, setBusy] = useState(null);
  const [results, setResults] = useState({});

  const run = async (task) => {
    if (task.confirm && !window.confirm(task.confirm)) return;
    setBusy(task.fn);
    setResults((prev) => ({ ...prev, [task.fn]: null }));
    try {
      const payload = task.fn === 'weeklyGrowthReport' ? { force: true } : {};
      const res = await base44.functions.invoke(task.fn, payload);
      setResults((prev) => ({ ...prev, [task.fn]: { ok: true, text: describe(task.fn, res.data) } }));
    } catch (e) {
      setResults((prev) => ({
        ...prev,
        [task.fn]: { ok: false, text: e?.response?.data?.error || e?.message || 'No se pudo ejecutar.' },
      }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 ring-1 ring-primary/40">
          <Wrench className="h-5 w-5 text-primary" />
        </span>
        <div>
          <h1 className="font-heading text-2xl font-bold">Tareas</h1>
          <p className="text-sm text-muted-foreground">
            Lo que antes hacía el servidor solo. Mientras no haya créditos de integración, lánzalo desde aquí.
          </p>
        </div>
      </div>

      {GROUPS.map((group) => (
        <section key={group.title} className="mt-6">
          <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-muted-foreground">{group.title}</h2>
          <div className="mt-3 space-y-3">
            {group.tasks.map((task) => (
              <TaskCard
                key={task.fn}
                task={task}
                busy={busy === task.fn}
                result={results[task.fn]}
                onRun={run}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}