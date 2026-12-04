import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Image } from '@/components/ui/image';
import { useGenreOptions } from '@/lib/useGenres';
import { DEFAULT_COVER } from '@/lib/brand';
import { Loader2, Search, ChevronDown, ChevronUp, Check, AlertCircle, ExternalLink } from 'lucide-react';

const ALL = '__all__';
const STATUS = [
  { value: 'published', label: 'Activa (suena y se ve)' },
  { value: 'hidden', label: 'Oculta (no suena ni se ve)' },
];
const plain = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Editor de una canción: cada cambio se guarda solo.
function SongEditor({ track, genres, onSaved }) {
  const [title, setTitle] = useState(track.title || '');
  const [text, setText] = useState(track.description || '');
  const [state, setState] = useState(''); // '' | saving | saved | error
  const saved = useRef({ title: track.title || '', description: track.description || '' });
  const queue = useRef(Promise.resolve());
  const latest = useRef({ title, text });
  latest.current = { title, text };

  const save = useCallback(
    (patch) => {
      setState('saving');
      queue.current = queue.current.then(async () => {
        try {
          await base44.entities.Track.update(track.id, patch);
          onSaved(track.id, patch);
          setState('saved');
        } catch {
          if ('title' in patch) saved.current.title = null;
          if ('description' in patch) saved.current.description = null;
          setState('error');
        }
      });
    },
    [track.id, onSaved]
  );

  const flush = useCallback(() => {
    const patch = {};
    const t = latest.current.title.trim();
    const d = latest.current.text.trim();
    if (t && t !== saved.current.title) patch.title = t;
    if (d !== saved.current.description) patch.description = d;
    if (!Object.keys(patch).length) return;
    Object.assign(saved.current, patch);
    save(patch);
  }, [save]);

  // Guarda al dejar de escribir y también al cerrar la ficha.
  useEffect(() => {
    const timer = setTimeout(flush, 1500);
    return () => clearTimeout(timer);
  }, [title, text, flush]);
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  const genreList = track.genre && !genres.includes(track.genre) ? [track.genre, ...genres] : genres;

  return (
    <div className="space-y-4 border-t border-border p-4">
      <div className="space-y-2">
        <Label htmlFor={`title-${track.id}`}>Título</Label>
        <Input id={`title-${track.id}`} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={flush} />
        {!title.trim() && <p className="text-xs text-destructive">El título no puede quedar vacío.</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Género / estilo</Label>
          <Select value={track.genre || 'Otros'} onValueChange={(v) => v && save({ genre: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {genreList.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Estado</Label>
          <Select value={track.status || 'published'} onValueChange={(v) => v && save({ status: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`desc-${track.id}`}>Presentación / historia de la canción</Label>
        <Textarea
          id={`desc-${track.id}`}
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={flush}
          placeholder="De qué va, cómo nació… Los párrafos y saltos de línea se respetan en la web."
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-1 text-muted-foreground" aria-live="polite">
          {state === 'saving' && <><Loader2 className="h-4 w-4 animate-spin" /> Guardando…</>}
          {state === 'saved' && <><Check className="h-4 w-4 text-primary" /> Guardado</>}
          {state === 'error' && (
            <>
              <AlertCircle className="h-4 w-4 text-destructive" /> No se pudo guardar.
              <Button variant="link" className="h-auto p-0" onClick={() => { flush(); }}>Reintentar</Button>
            </>
          )}
          {!state && 'Los cambios se guardan solos.'}
        </span>
        <Link to={`/cancion/${track.id}`} target="_blank" className="inline-flex items-center gap-1 text-primary hover:underline">
          Ver ficha <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

export default function AdminSongs() {
  const [tracks, setTracks] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [artist, setArtist] = useState(ALL);
  const [genre, setGenre] = useState(ALL);
  const [openId, setOpenId] = useState(null);
  const { options } = useGenreOptions();

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const { items } = await base44.entities.Track.filter({}, { sort: '-created_date', limit: 1000 });
      setTracks(items);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onSaved = useCallback((id, patch) => {
    setTracks((prev) => prev && prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const artists = useMemo(
    () => [...new Set((tracks || []).map((t) => t.artist).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [tracks]
  );
  const genres = useMemo(() => {
    const used = (tracks || []).map((t) => t.genre).filter((g) => g && !options.includes(g));
    return [...options.filter((g) => g !== 'Otros'), ...new Set(used.filter((g) => g !== 'Otros')), 'Otros'];
  }, [tracks, options]);

  const term = plain(search.trim());
  const shown = (tracks || []).filter(
    (t) =>
      t.id === openId ||
      ((artist === ALL || t.artist === artist) &&
        (genre === ALL || (t.genre || 'Otros') === genre) &&
        (!term || plain(`${t.title} ${t.artist}`).includes(term)))
  );

  return (
    <div>
      <h1 className="font-heading text-2xl font-bold">Canciones</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Edita título, género, presentación y estado. En la emisión ya programada los cambios pueden tardar hasta un par de horas.
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar título o artista…" className="pl-9" />
        </div>
        <Select value={artist} onValueChange={setArtist}>
          <SelectTrigger aria-label="Filtrar por artista"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los artistas</SelectItem>
            {artists.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={genre} onValueChange={setGenre}>
          <SelectTrigger aria-label="Filtrar por género"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los géneros</SelectItem>
            {genres.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {loadError ? (
        <div className="mt-6 rounded-2xl border border-border p-6 text-center">
          <p className="text-sm text-destructive">No se pudieron cargar las canciones.</p>
          <Button variant="outline" className="mt-3" onClick={load}>Reintentar</Button>
        </div>
      ) : tracks === null ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <p className="mt-4 text-xs text-muted-foreground">{shown.length} de {tracks.length} canciones</p>
          <ul className="mt-2 space-y-2">
            {shown.map((t) => {
              const open = openId === t.id;
              return (
                <li key={t.id} className="overflow-hidden rounded-2xl border border-border bg-card">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : t.id)}
                    aria-expanded={open}
                    className="flex w-full items-center gap-3 p-3 text-left hover:bg-secondary/50"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-secondary">
                      <Image src={t.cover_url || DEFAULT_COVER} alt="" className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{t.title}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {t.artist} · {t.genre || 'Otros'}
                        {!t.description && ' · sin presentación'}
                      </p>
                    </div>
                    {t.status === 'hidden' && (
                      <span className="shrink-0 rounded-full border border-destructive/40 px-2 py-0.5 text-xs text-destructive">Oculta</span>
                    )}
                    {open ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
                  </button>
                  {open && <SongEditor key={t.id} track={t} genres={genres} onSaved={onSaved} />}
                </li>
              );
            })}
          </ul>
          {shown.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Ninguna canción coincide.</p>}
        </>
      )}
    </div>
  );
}
