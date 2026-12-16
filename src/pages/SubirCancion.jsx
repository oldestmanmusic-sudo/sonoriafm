import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { normalizeTrackTitle } from '@/lib/trackUtils';
import { uploadToCloudinary, checkAudioFile, checkImageFile, MAX_AUDIO_MB } from '@/lib/cloudinary';
import SongLinkField from '@/components/SongLinkField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LANGUAGES } from '@/lib/brand';
import { useGenreOptions, resolveGenre } from '@/lib/useGenres';
import { AI_TOOLS } from '@/lib/aiTools';
import { Loader2, Send, CheckCircle2, UserRound, Upload } from 'lucide-react';

const Req = () => <span className="text-primary">*</span>;

// Subida rápida para artistas ya registrados: título, portada y canción.
// El resto de datos (nombre artístico, foto, biografía) se reutilizan
// del primer envío del artista. La canción entra como "pendiente" y solo suena
// en la radio cuando el equipo la aprueba (en ese momento se crea la pista).
export default function SubirCancion() {
  // loading | anon | noprofile | error | ready
  const [view, setView] = useState('loading');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [genreOther, setGenreOther] = useState('');
  const { options: genreOptions } = useGenreOptions();
  const [language, setLanguage] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [story, setStory] = useState('');
  const [song, setSong] = useState(null);
  const [audioFile, setAudioFile] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [progress, setProgress] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [aiTool, setAiTool] = useState('');
  const [aiToolOther, setAiToolOther] = useState('');
  const [aiDeclared, setAiDeclared] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const ok = await base44.auth.isAuthenticated();
        if (!ok) { if (active) setView('anon'); return; }
        const me = await base44.auth.me();
        const { items } = await base44.entities.Submission.filter(
          { $or: [{ created_by_id: me.id }, { email: me.email }] },
          { sort: '-created_date', limit: 1 }
        );
        if (!active) return;
        setUser(me);
        if (items.length) {
          setProfile(items[0]);
          setView('ready');
        } else {
          setView('noprofile');
        }
      } catch {
        if (active) setView('error');
      }
    })();
    return () => { active = false; };
  }, []);

  const reset = () => {
    setTitle('');
    setGenre('');
    setGenreOther('');
    setLanguage('');
    setLyrics('');
    setStory('');
    setSong(null);
    setAudioFile(null);
    setCoverFile(null);
    setAccepted(false);
    setAiTool('');
    setAiToolOther('');
    setAiDeclared(false);
    setError('');
    setSent(false);
    setFormKey((k) => k + 1); // vacía el formulario
  };

  // La plataforma del enlace ya dice con qué está hecha: se propone y el artista puede cambiarla.
  const onSong = (s) => {
    setSong(s);
    if (s && !aiTool && (s.platform === 'Suno' || s.platform === 'Udio')) setAiTool(s.platform);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const missing = [];
    if (!title.trim()) missing.push('título');
    if (!genre) missing.push('tipo de música');
    if (genre === 'Otros' && !genreOther.trim()) missing.push('qué género o tipo de música es');
    if (!language) missing.push('idioma');
    if (!lyrics.trim()) missing.push('letra');
    if (!aiTool) missing.push('herramienta de IA');
    if (aiTool === 'Otra' && !aiToolOther.trim()) missing.push('qué herramienta de IA has usado');
    if (!song) missing.push('enlace de la canción (pulsa «Comprobar»)');
    if (!audioFile) missing.push('archivo MP3 de la canción');
    if (song && !song.cover_url && !coverFile) missing.push('imagen de portada');
    if (missing.length) {
      setError(`Todos los campos son obligatorios. Falta: ${missing.join(', ')}.`);
      return;
    }
    const fileError = checkAudioFile(audioFile) || checkImageFile(coverFile, 'La portada');
    if (fileError) {
      setError(fileError);
      return;
    }
    if (!aiDeclared) {
      setError('En SONORIA solo emitimos música hecha con IA');
      return;
    }
    if (!accepted) {
      setError('Debes confirmar los derechos y aceptar los Términos para Artistas.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      // Anti-duplicados: mismo artista y título equivalente (ignora mayúsculas
      // y paréntesis como "(Remastered)"), tanto en la radio como en envíos propios.
      const wanted = normalizeTrackTitle(title);
      const esc = profile.artist_name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      try {
        const { items: tracks } = await base44.entities.Track.filter(
          { artist: { $regex: `^${esc}$`, $options: 'i' } },
          { limit: 500, fields: ['title'] }
        );
        if (tracks.some((t) => normalizeTrackTitle(t.title) === wanted)) {
          setError('Esa canción ya está en SONORIA FM.');
          return;
        }
        const { items: mine } = await base44.entities.Submission.filter(
          { $or: [{ created_by_id: user.id }, { email: user.email }] },
          { limit: 500, fields: ['song_title', 'status', 'audio_link'] }
        );
        if (mine.some((s) => s.status !== 'rejected' && s.audio_link && normalizeTrackTitle(s.song_title) === wanted)) {
          setError('Ya nos enviaste una canción con ese título.');
          return;
        }
      } catch { /* si la comprobación falla, seguimos con el envío normal */ }

      // El MP3 (y la portada si hace falta) van a Cloudinary: no gasta créditos de Base44.
      let audioUrl = '';
      let coverUrl = song.cover_url || '';
      try {
        audioUrl = await uploadToCloudinary(audioFile, 'audio', (p) => setProgress(`Subiendo canción… ${p}%`));
        if (coverFile) { setProgress('Subiendo portada…'); coverUrl = await uploadToCloudinary(coverFile, 'image'); }
      } catch (err) {
        setError(err?.message || 'No se pudo subir el archivo. Inténtalo de nuevo.');
        return;
      } finally {
        setProgress('');
      }

      await base44.entities.Submission.create({
        artist_name: profile.artist_name,
        email: user.email,
        song_title: title.trim(),
        ...resolveGenre(genre, genreOther),
        language,
        audio_link: audioUrl,
        song_page_url: song.page_url,
        cover_url: coverUrl,
        artist_image_url: profile.artist_image_url || '',
        artist_bio: profile.artist_bio || '',
        tool: aiTool === 'Otra' ? aiToolOther.trim() : aiTool,
        ai_declared: true,
        ai_declared_at: new Date().toISOString(),
        description: story.trim(),
        lyrics: lyrics.trim(),
        confirmed: true,
        terms_accepted: true,
        terms_accepted_at: new Date().toISOString(),
        // status queda en "pending" (valor por defecto): no suena hasta aprobarse.
      });
      setSent(true);
    } catch {
      setError('No se pudo enviar la canción. Inténtalo de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  if (view === 'loading') {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Sin sesión: el formulario completo se rellena libremente y el registro se pide al final.
  if (view === 'anon') return <Navigate to="/envia-tu-cancion" replace />;

  if (view === 'error') {
    return (
      <section className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-heading text-3xl font-extrabold">Sube tu canción</h1>
        <p className="mt-3 text-muted-foreground">No pudimos cargar tu perfil de artista. Recarga la página e inténtalo de nuevo.</p>
        <Button className="mt-6 rounded-full" onClick={() => window.location.reload()}>Recargar</Button>
      </section>
    );
  }

  if (view === 'noprofile') {
    return (
      <section className="mx-auto max-w-2xl px-4 py-20 text-center">
        <UserRound className="mx-auto h-12 w-12 text-primary" />
        <h1 className="mt-4 font-heading text-3xl font-extrabold">Primero, tu primera canción</h1>
        <p className="mt-3 text-muted-foreground">
          Todavía no tenemos tu ficha de artista. Envía tu primera canción con el formulario completo (nombre artístico, foto y
          descripción) y, a partir de ahí, podrás subir más con solo el título y el enlace de tu canción.
        </p>
        <Link to="/envia-tu-cancion" className="mt-8 inline-block">
          <Button className="rounded-full">Enviar mi primera canción</Button>
        </Link>
      </section>
    );
  }

  if (sent) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-20 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
        <h1 className="mt-4 font-heading text-3xl font-extrabold">¡Canción recibida!</h1>
        <p className="mt-3 text-muted-foreground">
          Tu canción está pendiente de aprobación. En cuanto el equipo de SONORIA FM la revise y la apruebe, empezará a sonar en la radio.
          Te avisaremos por email.
        </p>
        <Button className="mt-8 rounded-full" onClick={reset}>
          <Upload className="h-4 w-4" /> Subir otra canción
        </Button>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="font-heading text-3xl font-extrabold tracking-tight sm:text-4xl">Sube tu canción</h1>
      <p className="mt-2 text-muted-foreground">
        Subes como <strong className="text-foreground">{profile.artist_name}</strong>. Tu canción quedará pendiente de aprobación y
        solo sonará en la radio cuando el equipo la apruebe.
      </p>

      <form key={formKey} onSubmit={handleSubmit} className="mt-8 space-y-5 rounded-3xl border border-border bg-card p-6 sm:p-8">
        <div className="space-y-2">
          <Label htmlFor="title">Título de la canción <Req /></Label>
          <Input id="title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título" />
        </div>

        <div className="space-y-2">
          <Label>Tipo de música <Req /></Label>
          <Select value={genre} onValueChange={setGenre}>
            <SelectTrigger><SelectValue placeholder="Elige el tipo de música" /></SelectTrigger>
            <SelectContent>
              {genreOptions.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
            </SelectContent>
          </Select>
          {genre === 'Otros' && (
            <Input
              required
              value={genreOther}
              onChange={(e) => setGenreOther(e.target.value)}
              maxLength={60}
              placeholder="Escribe el género o tipo de música"
            />
          )}
        </div>

        <div className="space-y-2">
          <Label>Idioma de la canción <Req /></Label>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger><SelectValue placeholder="Elige el idioma" /></SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="story">Presentación / historia de la canción</Label>
          <Textarea
            id="story"
            rows={5}
            value={story}
            onChange={(e) => setStory(e.target.value)}
            placeholder="De qué va, cómo nació… Aparecerá en su página y se respetan los párrafos."
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="lyrics">Letra <Req /></Label>
          <Textarea id="lyrics" rows={4} required value={lyrics} onChange={(e) => setLyrics(e.target.value)} placeholder="Letra de la canción…" />
        </div>

        <SongLinkField value={song} onChange={onSong} />

        <div className="space-y-2">
          <Label>Herramienta de IA con la que está hecha <Req /></Label>
          <Select value={aiTool} onValueChange={setAiTool}>
            <SelectTrigger><SelectValue placeholder="Elige la herramienta" /></SelectTrigger>
            <SelectContent>
              {AI_TOOLS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          {aiTool === 'Otra' && (
            <Input
              required
              value={aiToolOther}
              onChange={(e) => setAiToolOther(e.target.value)}
              maxLength={60}
              placeholder="Escribe qué herramienta has usado"
            />
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="audio">Archivo de la canción (MP3 o WAV, máx. {MAX_AUDIO_MB} MB) <Req /></Label>
          <Input id="audio" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)} />
          <p className="text-xs text-muted-foreground">En Suno: en tu canción pulsa los tres puntos → Descargar → MP3.</p>
          {audioFile && <p className="text-xs text-muted-foreground">Archivo: {audioFile.name}</p>}
        </div>

        {song && (
          <div className="space-y-2">
            <Label htmlFor="cover">{song.cover_url ? '¿No es tu carátula? Sube la tuya (opcional)' : <>Carátula de la canción <span className="text-primary">*</span></>}</Label>
            <Input id="cover" type="file" accept="image/*" onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)} />
            {coverFile && <img src={URL.createObjectURL(coverFile)} alt="Portada" className="h-24 w-24 rounded-xl object-cover" />}
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-4 text-sm">
          <input
            type="checkbox"
            checked={aiDeclared}
            onChange={(e) => setAiDeclared(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
          />
          <span>
            Declaro que esta canción está hecha con inteligencia artificial y que controlo los derechos para emitirla
            en SONORIA
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-4 text-sm">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
          />
          <span>
            Declaro que soy el artista o titular de los derechos de esta música, generada con IA bajo mi dirección creativa, y
            acepto los{' '}
            <Link to="/terminos" target="_blank" className="font-medium text-primary hover:underline">
              Términos para Artistas
            </Link>
            : concedo a SONORIA FM una licencia no exclusiva para emitirla, almacenarla y promocionarla.
          </span>
        </label>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button type="submit" disabled={submitting} className="w-full rounded-full">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {submitting ? (progress || 'Subiendo…') : 'Subir canción'}
        </Button>
      </form>
    </section>
  );
}