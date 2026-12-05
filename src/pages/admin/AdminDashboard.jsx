import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Loader2, Newspaper, Users, CalendarClock, History, Mail, Inbox, ArrowRight, Send, CheckCircle2 } from 'lucide-react';

const SECTIONS = [
  { key: 'articles', to: '/admin/articulos', label: 'Artículos', Icon: Newspaper, hint: 'Publica y edita noticias' },
  { key: 'artists', to: '/admin/artistas', label: 'Artistas', Icon: Users, hint: 'Perfiles destacados' },
  { key: 'programs', to: '/admin/programacion', label: 'Programación', Icon: CalendarClock, hint: 'Parrilla semanal' },
  { key: 'tracks', to: '/admin/historial', label: 'Historial', Icon: History, hint: 'Temas emitidos' },
  { key: 'messages', to: '/admin/mensajes', label: 'Mensajes', Icon: Mail, hint: 'Contacto recibido' },
  { key: 'submissions', to: '/admin/envios', label: 'Envíos', Icon: Inbox, hint: 'Canciones pendientes' },
];

export default function AdminDashboard() {
  const { user } = useAuth();
  const [counts, setCounts] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState(null);

  const notifyAbandoned = async () => {
    setSending(true);
    setSendResult(null);
    try {
      const res = await base44.functions.invoke('notifyAbandonedCheckouts', {});
      setSendResult(res.data);
    } catch (e) {
      setSendResult({ error: e?.response?.data?.error || 'No se pudo enviar el aviso.' });
    } finally {
      setSending(false);
    }
  };

  // Campaña de Navidad: correo personalizado con la oferta de artista destacado.
  const [xmas, setXmas] = useState({ busy: false, list: null, msg: '', error: '' });
  const [fn, setFn] = useState('sendRegalaCampaign');
  const xmasPreview = async () => {
    setXmas((s) => ({ ...s, busy: true, msg: '', error: '' }));
    try {
      const res = await base44.functions.invoke(fn, { dry_run: true });
      setXmas((s) => ({ ...s, busy: false, list: res.data.recipients || [] }));
    } catch (e) {
      setXmas((s) => ({ ...s, busy: false, error: e?.response?.data?.error || 'No se pudo cargar la lista.' }));
    }
  };
  const xmasTest = async () => {
    setXmas((s) => ({ ...s, busy: true, msg: '', error: '' }));
    try {
      await base44.functions.invoke(fn, { test_to: user?.email, test_name: user?.full_name?.split(' ')[0] });
      setXmas((s) => ({ ...s, busy: false, msg: `Prueba enviada a ${user?.email}.` }));
    } catch (e) {
      setXmas((s) => ({ ...s, busy: false, error: e?.response?.data?.error || 'No se pudo enviar la prueba.' }));
    }
  };
  const xmasSendAll = async () => {
    if (!window.confirm('¿Enviar esta campaña a todos? Cada uno recibe su correo personalizado.')) return;
    setXmas((s) => ({ ...s, busy: true, msg: 'Enviando…', error: '' }));
    const sent = [];
    const failed = [];
    try {
      for (let round = 0; round < 6; round++) {
        const res = await base44.functions.invoke(fn, { skip: sent });
        const d = res.data || {};
        sent.push(...(d.sentTo || []));
        const pending = (d.failed || []).filter((f) => f.endsWith('sin tiempo'));
        failed.push(...(d.failed || []).filter((f) => !f.endsWith('sin tiempo')));
        setXmas((s) => ({ ...s, msg: `Enviados ${sent.length}…` }));
        if (!pending.length) break;
      }
      setXmas((s) => ({ ...s, busy: false, msg: `Listo: ${sent.length} correos enviados.${failed.length ? ` Fallaron ${failed.length}.` : ''}` }));
    } catch (e) {
      setXmas((s) => ({ ...s, busy: false, error: `Se enviaron ${sent.length}. Error: ${e?.response?.data?.error || e.message}` }));
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [articles, artists, programs, tracks, messages, submissions] = await Promise.all([
          base44.entities.Article.count(),
          base44.entities.Artist.count(),
          base44.entities.Program.count(),
          base44.entities.Track.count(),
          base44.entities.ContactMessage.count(),
          base44.entities.Submission.count({ status: 'pending' }),
        ]);
        if (active) setCounts({ articles, artists, programs, tracks, messages, submissions });
      } catch {
        if (active) setCounts({});
      }
    })();
    return () => { active = false; };
  }, []);

  return (
    <div>
      <h1 className="font-heading text-2xl font-bold">
        Hola{user?.full_name ? `, ${user.full_name.split(' ')[0]}` : ''}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Gestiona el contenido de SONORIA FM: publica artículos y actualiza artistas, programación e historial.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map(({ key, to, label, Icon, hint }) => (
          <Link
            key={key}
            to={to}
            className="group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 ring-1 ring-primary/40">
                <Icon className="h-5 w-5 text-primary" />
              </span>
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
            </div>
            <p className="mt-4 font-heading text-lg font-bold">{label}</p>
            <p className="text-sm text-muted-foreground">{hint}</p>
            <p className="mt-3 text-2xl font-extrabold">
              {counts === null ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              ) : (
                counts[key] ?? '—'
              )}
            </p>
          </Link>
        ))}
      </div>

      <div className="mt-6 rounded-2xl border border-primary/50 bg-card p-5">
        <p className="font-heading text-lg font-bold">🎄 Campañas de Navidad</p>
        <p className="text-sm text-muted-foreground">Correo personalizado con el nombre de cada uno. Elige la campaña, envíate una prueba y después envíala a todos.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[['sendRegalaCampaign', '🎁 Regala una canción (todos los servicios)'], ['sendNavidadOferta', '⭐ Artista destacado a 9,99 €']].map(([id, label]) =>
          <button key={id} type="button" disabled={xmas.busy} onClick={() => {setFn(id);setXmas({ busy: false, list: null, msg: '', error: '' });}} className={`rounded-full px-4 py-2 text-sm font-semibold ${fn === id ? 'bg-primary text-primary-foreground' : 'border border-border'}`}>{label}</button>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={xmasPreview} disabled={xmas.busy} className="rounded-full border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50">Ver destinatarios</button>
          <button type="button" onClick={xmasTest} disabled={xmas.busy} className="rounded-full border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50">Enviarme una prueba</button>
          <button type="button" onClick={xmasSendAll} disabled={xmas.busy} className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {xmas.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar a todos
          </button>
        </div>
        {xmas.msg && <p className="mt-3 text-sm text-primary">{xmas.msg}</p>}
        {xmas.error && <p className="mt-3 text-sm text-destructive">{xmas.error}</p>}
        {xmas.list && (
          <div className="mt-3 max-h-60 overflow-auto rounded-xl border border-border p-3 text-sm">
            <p className="mb-2 font-semibold">{xmas.list.length} destinatarios</p>
            {xmas.list.map((r) => (
              <p key={r.email}><span className="font-medium">{r.name ? `¡Hola, ${r.name}!` : '¡Hola!'}</span> <span className="text-muted-foreground">— {r.email}</span></p>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-heading text-lg font-bold">Reenviar aviso a pagos incompletos</p>
            <p className="text-sm text-muted-foreground">
              Envía un correo a quienes iniciaron una donación o servicio y no terminaron el pago, para avisarles de que la pasarela ya funciona.
            </p>
          </div>
          <button
            type="button"
            onClick={notifyAbandoned}
            disabled={sending}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending ? 'Enviando…' : 'Enviar aviso'}
          </button>
        </div>
        {sendResult && !sendResult.error && (
          <p className="mt-3 flex items-center gap-2 text-sm text-primary">
            <CheckCircle2 className="h-4 w-4" />
            {sendResult.sent
              ? `Aviso enviado a ${sendResult.sent} ${sendResult.sent === 1 ? 'destinatario' : 'destinatarios'}.`
              : 'No hay pagos incompletos con email conocido para avisar.'}
          </p>
        )}
        {sendResult?.error && (
          <p className="mt-3 text-sm text-destructive">{sendResult.error}</p>
        )}
      </div>
    </div>
  );
}