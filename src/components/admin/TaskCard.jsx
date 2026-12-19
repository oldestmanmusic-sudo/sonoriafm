import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Loader2, Play, Check, AlertTriangle } from 'lucide-react';

// Una tarea del panel: qué hacía la automatización y un botón para lanzarla a mano.
export default function TaskCard({ task, busy, result, onRun }) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-heading font-bold">{task.label}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{task.desc}</p>
        {result && (
          <p
            className={cn(
              'mt-2 flex items-start gap-1.5 text-sm font-medium',
              result.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
            )}
          >
            {result.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
            {result.text}
          </p>
        )}
      </div>
      <Button size="sm" className="shrink-0 rounded-full" disabled={busy} onClick={() => onRun(task)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Ejecutar
      </Button>
    </article>
  );
}