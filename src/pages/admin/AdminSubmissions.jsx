import { Fragment, useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { normalizeTrackTitle, safeAudioUrl } from '@/lib/trackUtils';
import { registerGenre } from '@/lib/useGenres';
import { Loader2, Inbox, Check, X, ExternalLink, Sparkles, BadgeCheck, AlertTriangle } from 'lucide-react';
import { hasDeclaredTool } from '@/lib/aiTools';
import { SunoPlayer, sunoClipId } from '@/components/SongLinkField';
import { uploadToCloudinary, checkAudioFile, MAX_AUDIO_MB } from '@/lib/cloudinary';

const TABS = [
  { key: 'pending', label: 'Pendientes' },
  { key: 'approved', label: 'Aprobadas' },
  { key: 'rejected', label: 'Rechazadas' },
];

export default function AdminSubmissions() {
  const [status, setStatus] = useState('pending');
  const [items, setItems] = useState(null);
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [audioUrls, setAudioUrls] = useState({});
  const [aiOpinions, setAiOpinions] = useState({});
  const [aiBusyId, setAiBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [fixBusy, setFixBusy] = useState({});
  // Envíos hechos sin cuenta cuyo artista no terminó de registrarse (o el servidor no los pasó).
  const [unfinished, setUnfinished] = useState([]);
  const [moveBusy, setMoveBusy] = useState(null);

  const loadUnfinished = useCallback(async () => {
    try {
      const { items: rows } = await base44.entities.PendingSubmission.filter({}, { sort: '-created_date', limit: 100 });
      setUnfinished(rows.filter((r) => r.song_title && r.email && !/example\.com$/i.test(r.email)));
    } catch {
      setUnfinished([]);
    }
  }, []);

  const moveToPending = async (p) => {
    setMoveBusy(p.id);
    setActionError('');
    try {
      const FIELDS = ['artist_name','email','song_title','genre','genre_other','language','audio_link','song_page_url','cover_url','artist_image_url','artist_bio','description','tool','ai_declared','ai_declared_at','lyrics','confirmed','terms_accepted','terms_accepted_at'];
      const fields = Object.fromEntries(FIELDS.map((k) => [k, p[k]]).filter(([, v]) => v !== undefined && v !== null));
      const { items: dup } = await base44.entities.Submission.filter({ email: p.email, song_title: p.song_title }, { limit: 1 });
      if (!dup.length) await base44.entities.Submission.create({ ...fields, confirmed: true });
      await base44.entities.PendingSubmission.delete(p.id);
      await Promise.all([loadUnfinished(), load()]);
    } catch (e) {
      setActionError(e?.message || 'No se pudo pasar el envío.');
    } finally {
      setMoveBusy(null);
    }
  };

  // Envíos sin audio: el equipo sube aquí el MP3 (a Cloudinary, sin créditos de Base44).
  const uploadFix = async (item, file) => {
    const bad = checkAudioFile(file);
    if (bad) { setActionError(bad); return; }
    setActionError('');
    try {
      const url = await uploadToCloudinary(file, 'audio', (pct) => setFixBusy((prev) => ({ ...prev, [item.id]: `Subiendo… ${pct}%` })));
      await base44.entities.Submission.update(item.id, { audio_link: url });
      await load();
    } catch (e) {
      setActionError(e?.message || 'No se pudo subir el MP3.');
    } finally {
      setFixBusy((prev) => { const n = { ...prev }; delete n[item.id]; return n; });
    }
  };

  const getOpinion = async (item) => {
    if (aiBusyId) return;
    setAiBusyId(item.id);
    try {
      const res = await base44.functions.invoke('aiSubmissionOpinion', { submission_id: item.id });
      if (res.data?.opinion) setAiOpinions((prev) => ({ ...prev, [item.id]: res.data.opinion }));
    } finally {
      setAiBusyId(null);
    }
  };

  const load = useCallback(async () => {
    setItems(null);
    setActionError('');
    try {
      const { items: rows } = await base44.entities.Submission.filter({ status }, { sort: '-created_date', limit: 100 });
      setItems(rows);
      const signed = {};
      for (const r of rows) {
        if (r.audio_file_uri) {
          try {
            const res = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: r.audio_file_uri, expires_in: 3600 });
            signed[r.id] = res.signed_url;
          } catch { /* ignore */ }
        }
      }
      setAudioUrls(signed);
    } catch {
      setItems([]);
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadUnfinished(); }, [loadUnfinished]);

  const decide = async (item, decision) => {
    setBusyId(item.id);
    setActionError('');
    try {
      if (decision === 'approve') {
        if (!item.audio_link) {
          setActionError('Este envío no tiene audio adjunto: no se puede crear la canción.');
          return;
        }
        const safeAudio = safeAudioUrl(item.audio_link);
        if (!safeAudio) {
          setActionError('El enlace del audio no es una URL http(s) válida: no se puede crear la canción. Rechaza el envío o pide al artista que lo reenvíe.');
          return;
        }
        const esc = item.artist_name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const { items: candidates } = await base44.entities.Track.filter(
          { artist: { $regex: `^${esc}$`, $options: 'i' } },
          { limit: 500, fields: ['title'] }
        );
        const wanted = normalizeTrackTitle(item.song_title);
        if (candidates.some((t) => normalizeTrackTitle(t.title) === wanted)) {
          setActionError('Esa canción ya está en SONORIA FM');
          return;
        }
        const { items: existing } = await base44.entities.Artist.filter({ name: item.artist_name }, { limit: 1 });
        let artistId = existing.length ? existing[0].id : null;
        if (!artistId) {
          const created = await base44.entities.Artist.create({
            name: item.artist_name,
            genre: item.genre,
            bio: item.artist_bio || '',
            image_url: item.artist_image_url || '',
            likes: 0,
          });
          artistId = created.id;
        } else if (item.artist_bio || item.artist_image_url) {
          // Si el artista ya tenia ficha, completamos solo lo que le falte.
          const patch = {};
          if (item.artist_bio && !existing[0].bio) patch.bio = item.artist_bio;
          if (item.artist_image_url && !existing[0].image_url) patch.image_url = item.artist_image_url;
          if (Object.keys(patch).length) await base44.entities.Artist.update(artistId, patch);
        }
        // Duración real del audio: la radio programa la emisión con ella, y sin
        // duración supone 4:00 y las canciones se cortan o se solapan.
        const duration = await new Promise((resolve) => {
          try {
            const probe = new Audio();
            probe.preload = 'metadata';
            const done = (v) => { clearTimeout(timer); probe.src = ''; resolve(v); };
            const timer = setTimeout(() => done(''), 15000);
            probe.onloadedmetadata = () => {
              const s = Math.ceil(probe.duration || 0);
              done(Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
            };
            probe.onerror = () => done('');
            probe.src = safeAudio;
          } catch {
            resolve('');
          }
        });
        await base44.entities.Track.create({
          duration: duration || undefined,
          title: item.song_title,
          artist: item.artist_name,
          artist_id: artistId,
          genre: item.genre || 'Otros',
          language: item.language || 'Español',
          cover_url: item.cover_url || '',
          description: item.description || '',
          audio_url: safeAudio,
          played_at: new Date().toISOString(),
        });
        if (item.genre_other) await registerGenre(item.genre_other);
        await base44.entities.Submission.update(item.id, {
          status: 'approved',
          admin_note: notes[item.id] ?? item.admin_note ?? '',
        });
        // El correo al artista no bloquea la decisión (si el servidor no responde, la decisión queda guardada).
        await base44.functions.invoke('notifySubmissionDecision', { submission_id: item.id, decision: 'approved' }).catch(() => {});
      } else if (decision === 'reject') {
        await base44.entities.Submission.update(item.id, {
          status: 'rejected',
          admin_note: notes[item.id] ?? item.admin_note ?? '',
        });
        // El correo al artista no bloquea la decisión (si el servidor no responde, la decisión queda guardada).
        await base44.functions.invoke('notifySubmissionDecision', { submission_id: item.id, decision: 'rejected' }).catch(() => {});
      }
      await load();
    } finally {
      setBusyId(null);
    }
  };

  // Envíos sin herramienta de IA declarada (o con «Otra» a secas): van primero y en rojo,
  // para no publicarlos por error sin comprobar que la canción está hecha con IA.
  const flagged = (items || []).filter((s) => !hasDeclaredTool(s.tool));
  const ordered = [...flagged, ...(items || []).filter((s) => hasDeclaredTool(s.tool))];

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 ring-1 ring-primary/40">
          <Inbox className="h-5 w-5 text-primary" />
        </span>
        <div>
          <h1 className="font-heading text-2xl font-bold">Envíos</h1>
          <p className="text-sm text-muted-foreground">Canciones enviadas por los artistas. Aprueba las que quieras emitir.</p>
        </div>
      </div>

      <div className="mt-5 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setStatus(t.key)}
            className={cn(
              'shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors',
              status === t.key
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border text-muted-foreground hover:bg-secondary hover:text-foreground'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {status === 'pending' && unfinished.length > 0 && (
        <div className="mt-5 rounded-2xl border border-primary/40 bg-primary/5 p-4">
          <p className="font-heading font-bold">Sin terminar el registro ({unfinished.length})</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Enviaron su canción pero no llegaron a tu bandeja (no terminaron de registrarse o el servidor no la pasó).
            Puedes pasarlas a Pendientes para revisarlas.
          </p>
          <ul className="mt-3 space-y-2">
            {unfinished.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{p.song_title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.artist_name} · {p.email} · {String(p.created_date || '').slice(0, 10)}{!p.audio_link && ' · sin audio'}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="rounded-full" disabled={moveBusy === p.id} onClick={() => moveToPending(p)}>
                  {moveBusy === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Inbox className="h-4 w-4" />} Pasar a pendientes
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {flagged.length > 0 && (
        <div className="mt-5 rounded-2xl border-2 border-destructive bg-destructive/10 p-4">
          <p className="flex items-center gap-2 font-heading font-bold text-destructive">
            <AlertTriangle className="h-4 w-4" /> SIN HERRAMIENTA IA - REVISAR ({flagged.length})
          </p>
          <p className="mt-1 text-xs font-medium text-destructive">
            Van primero y separados del resto. No los publiques hasta comprobar con qué herramienta están hechas.
          </p>
        </div>
      )}

      <div className="mt-5 space-y-3">
        {items === null ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
            No hay envíos en esta bandeja.
          </p>
        ) : (
          <>
          {actionError && <p className="mb-3 text-sm font-medium text-destructive">{actionError}</p>}
          {ordered.map((s, i) => {
            const safeLink = safeAudioUrl(s.audio_link);
            const audioSrc = audioUrls[s.id] || safeLink || null;
            const badTool = !hasDeclaredTool(s.tool);
            return (
              <Fragment key={s.id}>
              {!badTool && i > 0 && (
                <p className="pt-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Resto de envíos</p>
              )}
              <article className={cn('rounded-2xl border bg-card p-4 sm:p-5', badTool ? 'border-destructive ring-2 ring-destructive/30' : 'border-border')}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    {badTool && (
                      <p className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-destructive px-3 py-1 text-xs font-bold text-destructive-foreground">
                        <AlertTriangle className="h-3.5 w-3.5" /> SIN HERRAMIENTA IA - REVISAR
                      </p>
                    )}
                    <p className="truncate font-heading text-lg font-bold">{s.song_title}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {s.artist_name} · {s.email}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {[s.genre_other ? `${s.genre} (género nuevo: se añade a la lista al aprobar)` : s.genre, s.language && `Idioma: ${s.language}`, `Herramienta: ${badTool ? 'sin declarar' : s.tool}`].filter(Boolean).join(' · ')}
                    </p>
                    {s.song_page_url && safeAudioUrl(s.song_page_url) && (
                      <a
                        href={safeAudioUrl(s.song_page_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <BadgeCheck className="h-3.5 w-3.5" />
                        {s.tool && s.tool !== 'Otra' ? `Ver en ${s.tool} (comprueba que es suya y hecha con IA)` : 'Ver enlace original'}
                      </a>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      className="rounded-full"
                      disabled={busyId === s.id}
                      onClick={() => decide(s, 'approve')}
                    >
                      {busyId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Aprobar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full text-destructive hover:text-destructive"
                      disabled={busyId === s.id}
                      onClick={() => decide(s, 'reject')}
                    >
                      <X className="h-4 w-4" /> Rechazar
                    </Button>
                  </div>
                </div>

                {safeLink && (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Abrir enlace del audio
                  </a>
                )}
                {audioSrc && (
                  <audio controls src={audioSrc} className="mt-3 w-full max-w-xl">
                    Tu navegador no soporta audio.
                  </audio>
                )}
                {s.audio_link && !safeLink && (
                  <p className="mt-3 text-xs font-medium text-destructive">Enlace de audio no válido (no es http/https): bloqueado.</p>
                )}
                {sunoClipId(s.song_page_url) && (
                  <details className="mt-3" open={!audioSrc}>
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Escuchar en el reproductor de Suno</summary>
                    <SunoPlayer clipId={sunoClipId(s.song_page_url)} className="mt-2 max-w-xl" />
                  </details>
                )}
                {!audioSrc && !s.audio_link && (
                  <div className="mt-3 space-y-2 rounded-2xl border border-dashed border-border p-3">
                    <p className="text-xs text-muted-foreground">
                      Sin audio para la radio. Sube aquí el MP3 (máx. {MAX_AUDIO_MB} MB) para poder aprobarla:
                    </p>
                    {fixBusy[s.id] ? (
                      <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> {fixBusy[s.id]}</p>
                    ) : (
                      <input
                        type="file"
                        accept=".mp3,.wav,audio/mpeg,audio/wav"
                        className="block w-full text-sm"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFix(s, f); }}
                      />
                    )}
                  </div>
                )}

                {s.lyrics && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Ver letra</summary>
                    <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{s.lyrics}</p>
                  </details>
                )}

                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    disabled={aiBusyId === s.id}
                    onClick={() => getOpinion(s)}
                  >
                    {aiBusyId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-primary" />}
                    {(s.ai_opinion || aiOpinions[s.id]) ? 'Renovar consejo de IA' : 'Consejo de IA'}
                  </Button>
                  {(aiOpinions[s.id] || s.ai_opinion) && (
                    <p className="mt-2 rounded-2xl border border-primary/30 bg-primary/5 p-3 text-sm leading-relaxed">
                      <span className="font-semibold text-primary">Consejo de IA: </span>
                      {aiOpinions[s.id] || s.ai_opinion}
                    </p>
                  )}
                </div>

                <div className="mt-3">
                  <Textarea
                    rows={2}
                    placeholder="Nota para el artista: se envía como motivo en el correo de rechazo…"
                    value={notes[s.id] ?? s.admin_note ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                    onBlur={() => {
                      const value = notes[s.id];
                      if (value !== undefined && value !== (s.admin_note ?? '')) {
                        base44.entities.Submission.update(s.id, { admin_note: value }).catch(() => {});
                      }
                    }}
                  />
                </div>
              </article>
              </Fragment>
            );
          })}
          </>
        )}
      </div>
    </div>
  );
}